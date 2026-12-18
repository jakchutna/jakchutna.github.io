-- Opakovaná jídla, hledání a statistiky.

create extension if not exists pg_trgm with schema extensions;

-- Malá písmena bez diakritiky, jen písmena a číslice. Stejně to dělá fold() na webu.
create function private.fold(value text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    translate(lower(value), 'áäčďéěëíĺľňóôöőřŕšťúůüűýžÁÄČĎÉĚËÍĹĽŇÓÔÖŐŘŔŠŤÚŮÜŰÝŽ', 'aacdeeeillnoooorrstuuuuyzaacdeeeillnoooorrstuuuuyz'),
    '[^a-z0-9]+', ' ', 'g'))
$$;
revoke execute on function private.fold(text) from public;

create table public.dishes (
  id uuid primary key default gen_random_uuid(),
  cafeteria_id integer not null references public.cafeterias,
  name text not null
);

-- Které názvy patří ke kterému jídlu. Automaticky se spojí jen shodný název.
create table public.dish_aliases (
  cafeteria_id integer not null references public.cafeterias,
  key text not null,
  dish_id uuid not null references public.dishes on delete cascade,
  primary key (cafeteria_id, key)
);
create index dish_aliases_dish on public.dish_aliases (dish_id);

alter table public.meals
  add column dish_id uuid references public.dishes on delete set null,
  -- true = zařazení opravil správce, automatika ho nemění
  add column dish_locked boolean not null default false,
  add column search text generated always as (private.fold(name)) stored;
create index meals_dish on public.meals (dish_id, date desc);

create function private.link_dish() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_key text := private.fold(new.name); v_dish uuid;
begin
  if new.kind <> 'main' or new.dish_locked or v_key = '' then return new; end if;
  if tg_op = 'UPDATE' and new.dish_id is not null and v_key = private.fold(old.name) then return new; end if;

  select dish_id into v_dish from public.dish_aliases where cafeteria_id = new.cafeteria_id and key = v_key;
  if v_dish is null and tg_op = 'UPDATE' and old.dish_id is not null
     and not exists (select 1 from public.meals where dish_id = old.dish_id and id <> old.id) then
    -- Opravený překlep u jídla, které se vařilo jen jednou: zůstává to stejné jídlo.
    v_dish := old.dish_id;
    update public.dishes set name = new.name where id = v_dish;
  elsif v_dish is null then
    insert into public.dishes (cafeteria_id, name) values (new.cafeteria_id, new.name) returning id into v_dish;
  end if;
  insert into public.dish_aliases values (new.cafeteria_id, v_key, v_dish) on conflict do nothing;
  new.dish_id := v_dish;
  return new;
end $$;
create trigger link_dish before insert or update of name on public.meals
  for each row execute function private.link_dish();
update public.meals set name = name where kind = 'main';

-- Opravy párování (rozhraní přibude v administraci) ---------------------------

create function public.admin_merge_dishes(p_from uuid, p_into uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  if p_from = p_into or (select count(distinct cafeteria_id) from public.dishes where id in (p_from, p_into)) <> 1
     or (select count(*) from public.dishes where id in (p_from, p_into)) <> 2 then
    raise exception 'invalid_dishes';
  end if;
  update public.dish_aliases set dish_id = p_into where dish_id = p_from;
  update public.meals set dish_id = p_into where dish_id = p_from;
  delete from public.dishes where id = p_from;
end $$;

create function public.admin_detach_meal(p_meal uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_dish uuid;
begin
  if not private.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  insert into public.dishes (cafeteria_id, name)
  select cafeteria_id, name from public.meals where id = p_meal and kind = 'main' returning id into v_dish;
  if v_dish is null then raise exception 'invalid_meal'; end if;
  update public.meals set dish_id = v_dish, dish_locked = true where id = p_meal;
  return v_dish;
end $$;

create function public.admin_similar_dishes() returns table (a uuid, a_name text, b uuid, b_name text, similarity real)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
  return query
    select x.id, x.name, y.id, y.name, extensions.similarity(private.fold(x.name), private.fold(y.name)) as s
    from public.dishes x join public.dishes y on x.cafeteria_id = y.cafeteria_id and x.id < y.id
    where extensions.similarity(private.fold(x.name), private.fold(y.name)) >= 0.5
    order by s desc limit 100;
end $$;

-- Statistiky ------------------------------------------------------------------

-- Jeden dotaz pro celou stránku. Bez hodnocení je průměr null, ne nula.
create function public.cafeteria_stats(p_strava_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with visible as (
    select r.stars, m.id as meal_id, m.date, m.dish_id
    from public.reviews r
    join public.meals m on m.id = r.meal_id
    join public.cafeterias c on c.id = m.cafeteria_id
    where r.hidden_at is null and c.strava_id = p_strava_id
  ), dish as (
    select d.id, d.name, round(avg(v.stars), 2) as average, count(*)::int as count,
      (array_agg(v.meal_id order by v.date desc))[1] as meal_id
    from visible v join public.dishes d on d.id = v.dish_id group by d.id
  ), ranked as (
    -- Žebříčky se dělí v půlce, aby při malém počtu jídel nebylo nejhorší jídlo mezi nejlepšími.
    select *, row_number() over (order by average desc, count desc, name) as place, ceil(count(*) over () / 2.0) as half
    from dish where count >= 3
  ), best as (
    select id, name, average, count, meal_id from ranked where place <= least(5, half)
  ), worst as (
    select id, name, average, count, meal_id from ranked where place > half order by place desc limit 5
  ), most as (
    select * from dish order by count desc, average desc, name limit 5
  ), months as (
    select to_char(date, 'YYYY-MM') as month, round(avg(stars), 2) as average, count(*)::int as count
    from visible group by 1
  )
  select jsonb_build_object(
    'average', (select round(avg(stars), 2) from visible),
    'count', (select count(*) from visible),
    'distribution', (select jsonb_agg((select count(*) from visible where stars = s) order by s) from generate_series(1, 5) s),
    'best', (select coalesce(jsonb_agg(to_jsonb(best) order by average desc, count desc, name), '[]') from best),
    'worst', (select coalesce(jsonb_agg(to_jsonb(worst) order by average, count desc, name), '[]') from worst),
    'most', (select coalesce(jsonb_agg(to_jsonb(most) order by count desc, average desc, name), '[]') from most),
    'months', (select coalesce(jsonb_agg(to_jsonb(months) order by month), '[]') from months))
$$;

-- Práva -----------------------------------------------------------------------

alter table public.dishes enable row level security;
alter table public.dish_aliases enable row level security;
revoke all on public.dishes, public.dish_aliases from anon, authenticated, service_role;
grant select on public.dishes to anon, authenticated;
create policy "opakovaná jídla jsou veřejná" on public.dishes for select to anon, authenticated using (true);

revoke execute on function public.admin_merge_dishes(uuid, uuid), public.admin_detach_meal(uuid),
  public.admin_similar_dishes(), public.cafeteria_stats(text) from public, anon, authenticated, service_role;
grant execute on function public.admin_merge_dishes(uuid, uuid), public.admin_detach_meal(uuid),
  public.admin_similar_dishes() to authenticated;
grant execute on function public.cafeteria_stats(text) to anon, authenticated;
