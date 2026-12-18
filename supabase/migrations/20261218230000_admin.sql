-- Správa: nahlášené recenze, jídelny, párování jídel a provozní čísla.
-- Každá funkce si sama ověří správce; schovaná tlačítka na webu nejsou ochrana.

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'not_admin' using errcode = '42501'; end if;
end $$;
revoke execute on function private.require_admin() from public;

-- Skrytou recenzi nejde smazat a napsat znovu. Se smazáním účtu zmizí i ona.
drop policy "smazat vlastní recenzi" on public.reviews;
create policy "smazat vlastní recenzi" on public.reviews for delete to authenticated
  using (user_id = (select auth.uid()) and hidden_at is null);

alter table public.reports add column resolution text check (resolution in ('hidden', 'kept'));
alter table public.reports add constraint reports_resolved_together
  check ((resolved_at is null) = (resolution is null));

-- 'reported' = čekají na vyřízení, 'hidden' = skryté
create function public.admin_reviews(p_filter text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_filter not in ('reported', 'hidden') then raise exception 'invalid_filter'; end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.sort_at desc), '[]') from (
    select r.id, r.stars, r.body, r.created_at, r.hidden_at, p.username, m.id as meal_id, m.name as meal_name, m.date as meal_date,
      case p_filter when 'hidden' then r.hidden_at else open.newest end as sort_at,
      coalesce(open.items, '[]') as reports
    from public.reviews r
    join public.profiles p on p.id = r.user_id
    join public.meals m on m.id = r.meal_id
    left join lateral (
      select jsonb_agg(jsonb_build_object('reason', reason, 'note', note, 'created_at', created_at) order by created_at desc) as items,
        max(created_at) as newest
      from public.reports where review_id = r.id and resolved_at is null
    ) open on true
    where case p_filter when 'hidden' then r.hidden_at is not null else open.items is not null end
    order by sort_at desc limit 100) x);
end $$;

-- Rozhodnutí vyřídí i všechna otevřená nahlášení té recenze.
create function public.admin_moderate_review(p_review uuid, p_hide boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.reviews set hidden_at = case when p_hide then coalesce(hidden_at, now()) end where id = p_review;
  if not found then raise exception 'review_not_found'; end if;
  update public.reports set resolved_at = now(), resolved_by = auth.uid(), resolution = case when p_hide then 'hidden' else 'kept' end
  where review_id = p_review and resolved_at is null;
end $$;

create function public.admin_save_cafeteria(p_id integer, p_strava_id text, p_name text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if p_id is null then
    insert into public.cafeterias (strava_id, name, active) values (btrim(p_strava_id), btrim(p_name), p_active);
  else
    -- Číslo zařízení se nemění: patří k němu celá historie jídel.
    update public.cafeterias set name = btrim(p_name), active = p_active where id = p_id;
    if not found then raise exception 'cafeteria_not_found'; end if;
  end if;
end $$;

-- Dvojice, které správce označil za různá jídla, se už nenavrhují.
create table private.distinct_dishes (
  a uuid not null references public.dishes on delete cascade,
  b uuid not null references public.dishes on delete cascade,
  primary key (a, b), check (a < b)
);

create function public.admin_mark_distinct(p_a uuid, p_b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  insert into private.distinct_dishes values (least(p_a, p_b), greatest(p_a, p_b)) on conflict do nothing;
end $$;

drop function public.admin_similar_dishes();
create function public.admin_similar_dishes() returns table (a uuid, a_name text, b uuid, b_name text, similarity real)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select x.id, x.name, y.id, y.name, extensions.similarity(private.fold(x.name), private.fold(y.name)) as s
    from public.dishes x join public.dishes y on x.cafeteria_id = y.cafeteria_id and x.id < y.id
    where extensions.similarity(private.fold(x.name), private.fold(y.name)) >= 0.5
      and not exists (select 1 from private.distinct_dishes d where d.a = x.id and d.b = y.id)
      and exists (select 1 from public.meals m where m.dish_id = x.id)
      and exists (select 1 from public.meals m where m.dish_id = y.id)
    order by s desc limit 30;
end $$;

-- Jídla vařená víckrát, aby šlo oddělit chybně přiřazený den.
create function public.admin_linked_dishes(p_search text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.name), '[]') from (
    select d.id, d.name, jsonb_agg(jsonb_build_object('id', m.id, 'date', m.date, 'name', m.name) order by m.date desc) as meals
    from public.dishes d join public.meals m on m.dish_id = d.id
    where private.fold(d.name) like '%' || private.fold(coalesce(p_search, '')) || '%'
    group by d.id having count(*) > 1 order by d.name limit 30) x);
end $$;

create function public.admin_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'users_week', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'reviews', (select count(*) from public.reviews),
    'reviews_week', (select count(*) from public.reviews where created_at > now() - interval '7 days'),
    'reviewers_week', (select count(distinct user_id) from public.reviews where created_at > now() - interval '7 days'),
    'hidden', (select count(*) from public.reviews where hidden_at is not null),
    'reports_open', (select count(*) from public.reports where resolved_at is null),
    'meals', (select count(*) from public.meals where active));
end $$;

revoke execute on function public.admin_reviews(text), public.admin_moderate_review(uuid, boolean),
  public.admin_save_cafeteria(integer, text, text, boolean), public.admin_mark_distinct(uuid, uuid),
  public.admin_similar_dishes(), public.admin_linked_dishes(text), public.admin_usage()
  from public, anon, authenticated, service_role;
grant execute on function public.admin_reviews(text), public.admin_moderate_review(uuid, boolean),
  public.admin_save_cafeteria(integer, text, text, boolean), public.admin_mark_distinct(uuid, uuid),
  public.admin_similar_dishes(), public.admin_linked_dishes(text), public.admin_usage()
  to authenticated;
