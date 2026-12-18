-- JakChutná: základní schéma. Každá tabulka má RLS a práva se udělují výslovně.

create schema private;
revoke all on schema private from public;

-- Nic nového v public nesmí být dostupné přes API bez výslovného grantu.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;

-- Profily -------------------------------------------------------------------

create function private.username_ok(name text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(
    name ~ '^[A-Za-z0-9_ÁČĎÉĚÍŇÓŘŠŤÚŮÝŽáčďéěíňóřšťúůýž]{3,20}$'
    and lower(name) !~ '^(admin|administrator|moderator|moderátor|spravce|správce|jakchutna|jakchutná|jidelna|jídelna|kuchyne|kuchyně|reditel|ředitel)[0-9_]*$',
    false)
$$;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  -- null = přezdívka ještě není zvolená
  username text check (username is null or private.username_ok(username)),
  username_changed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

-- Neplatná nebo obsazená přezdívka nesmí zablokovat registraci; uživatel si ji zvolí v účtu.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare wanted text := new.raw_user_meta_data ->> 'username';
begin
  begin
    insert into public.profiles (id, username)
    values (new.id, case when private.username_ok(wanted) then wanted end);
  exception when unique_violation then
    insert into public.profiles (id) values (new.id);
  end;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.guard_username() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.username is not distinct from old.username then return new; end if;
  if new.username is null then raise exception 'username_required'; end if;
  if old.username is not null then
    if old.username_changed_at > now() - interval '1 day' then
      raise exception 'username_too_soon';
    end if;
    new.username_changed_at := now();
  end if;
  return new;
end $$;
create trigger guard_username before update on public.profiles
  for each row execute function private.guard_username();

create function public.username_available(name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.username_ok(name)
    and not exists (select 1 from public.profiles p where lower(p.username) = lower(name))
$$;

-- Role ----------------------------------------------------------------------

create table public.user_roles (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role = 'admin')
);

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'admin')
$$;

-- Jídelníček ----------------------------------------------------------------

create table public.cafeterias (
  id integer generated always as identity primary key,
  strava_id text not null unique check (strava_id ~ '^[0-9]{1,10}$'),
  name text not null check (length(name) between 1 and 100),
  active boolean not null default true
);
insert into public.cafeterias (strava_id, name) values ('3198', 'Gymnázium Turnov');

create table public.meals (
  id uuid primary key,
  cafeteria_id integer not null references public.cafeterias,
  date date not null,
  slot text not null,
  kind text not null check (kind in ('main', 'soup', 'supplement', 'dessert', 'unknown')),
  number integer not null,
  name text not null,
  original_name text not null,
  category text not null,
  allergens jsonb not null default '[]',
  -- false = jídelna jídlo stáhla nebo nahradila jiným; recenze zůstávají
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index meals_one_active_per_slot on public.meals (cafeteria_id, date, slot) where active;
create index meals_by_date on public.meals (cafeteria_id, date);

create table public.import_runs (
  id bigint generated always as identity primary key,
  cafeteria_id integer not null references public.cafeterias,
  created_at timestamptz not null default now(),
  ok boolean not null,
  error text,
  issues jsonb not null default '[]',
  summary jsonb not null default '{}'
);
create index import_runs_recent on public.import_runs (cafeteria_id, created_at desc);

create table public.meal_changes (
  id bigint generated always as identity primary key,
  run_id bigint not null references public.import_runs on delete cascade,
  meal_id uuid not null references public.meals,
  change text not null check (change in ('added', 'updated', 'withdrawn', 'restored')),
  old_name text,
  new_name text not null
);
create index meal_changes_run on public.meal_changes (run_id);
create index meal_changes_meal on public.meal_changes (meal_id);

-- Zapíše celý import najednou: buď projde všechno, nebo nic.
create function public.apply_import(p_cafeteria_id integer, p_records jsonb, p_issues jsonb, p_summary jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_run bigint;
begin
  insert into public.import_runs (cafeteria_id, ok, issues, summary)
  values (p_cafeteria_id, true, p_issues, p_summary) returning id into v_run;

  create temp table incoming on commit drop as
  select r.*, m.id is not null as existed, m.active as was_active, m.name as old_name
  from jsonb_to_recordset(p_records) as r(
    id uuid, date date, slot text, kind text, number integer, name text,
    original_name text, category text, allergens jsonb, active boolean)
  left join public.meals m on m.id = r.id;

  if exists (select 1 from pg_temp.incoming i join public.meals m using (id)
             where (m.cafeteria_id, m.date, m.slot) is distinct from (p_cafeteria_id, i.date, i.slot)) then
    raise exception 'meal_identity_mismatch';
  end if;

  -- Nejdřív uvolnit místa, potom zapsat nová jídla.
  update public.meals m set active = false, updated_at = now()
  from pg_temp.incoming i where m.id = i.id and m.active and not i.active;

  insert into public.meals as m (id, cafeteria_id, date, slot, kind, number, name, original_name, category, allergens, active)
  select id, p_cafeteria_id, date, slot, kind, number, name, original_name, category, allergens, active
  from pg_temp.incoming
  on conflict (id) do update set
    name = excluded.name, original_name = excluded.original_name, category = excluded.category,
    allergens = excluded.allergens, active = excluded.active, updated_at = now();

  insert into public.meal_changes (run_id, meal_id, change, old_name, new_name)
  select v_run, id,
    case when not existed then 'added' when was_active and not active then 'withdrawn'
         when not was_active and active then 'restored' else 'updated' end,
    old_name, name
  from pg_temp.incoming;

  drop table pg_temp.incoming;
  return v_run;
end $$;

-- Recenze -------------------------------------------------------------------

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  meal_id uuid not null references public.meals,
  stars smallint not null check (stars between 1 and 5),
  body text check (body is null or (length(body) <= 500 and body = btrim(body) and body <> '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  hidden_at timestamptz,
  unique (user_id, meal_id)
);
create index reviews_meal on public.reviews (meal_id, created_at desc);

create function private.guard_review() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.stars, new.body) is distinct from (old.stars, old.body) then new.updated_at := now(); end if;
    return new;
  end if;
  if (select count(*) from public.reviews where user_id = new.user_id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'review_rate_limit';
  end if;
  return new;
end $$;
create trigger guard_review before insert or update on public.reviews
  for each row execute function private.guard_review();

-- Jídlo bez recenzí tu nemá řádek: „bez hodnocení“ není nula.
create view public.meal_ratings with (security_invoker = true) as
  select meal_id, round(avg(stars), 2) as average, count(*)::integer as count
  from public.reviews where hidden_at is null group by meal_id;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.reviews on delete cascade,
  reporter_id uuid not null default auth.uid() references public.profiles on delete cascade,
  reason text not null check (reason in ('personal_attack', 'vulgar', 'spam', 'other')),
  note text check (length(note) <= 300),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users on delete set null,
  unique (review_id, reporter_id)
);
create index reports_open on public.reports (created_at) where resolved_at is null;

create function private.guard_report() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.reports where reporter_id = new.reporter_id and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'report_rate_limit';
  end if;
  return new;
end $$;
create trigger guard_report before insert on public.reports
  for each row execute function private.guard_report();

-- Práva ---------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated, service_role;
revoke execute on all functions in schema public from public, anon, authenticated, service_role;
revoke execute on all functions in schema private from public;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.cafeterias enable row level security;
alter table public.meals enable row level security;
alter table public.import_runs enable row level security;
alter table public.meal_changes enable row level security;
alter table public.reviews enable row level security;
alter table public.reports enable row level security;

grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
-- CHECK na profiles.username se vyhodnocuje pod rolí uživatele.
grant execute on function private.username_ok(text) to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;

grant select (id, username) on public.profiles to anon, authenticated;
grant update (username) on public.profiles to authenticated;
create policy "přezdívky jsou veřejné" on public.profiles for select to anon, authenticated using (true);
create policy "vlastní přezdívka" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select on public.user_roles to authenticated;
create policy "vlastní role" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

grant select on public.cafeterias, public.meals to anon, authenticated;
create policy "jídelny jsou veřejné" on public.cafeterias for select to anon, authenticated using (true);
create policy "jídla jsou veřejná" on public.meals for select to anon, authenticated using (true);

grant select on public.import_runs, public.meal_changes to authenticated;
create policy "importy vidí správce" on public.import_runs for select to authenticated using ((select private.is_admin()));
create policy "změny vidí správce" on public.meal_changes for select to authenticated using ((select private.is_admin()));

grant select on public.reviews, public.meal_ratings to anon, authenticated;
grant insert (meal_id, stars, body), update (stars, body), delete on public.reviews to authenticated;
create policy "viditelné recenze" on public.reviews for select to anon using (hidden_at is null);
create policy "viditelné a vlastní recenze" on public.reviews for select to authenticated
  using (hidden_at is null or user_id = (select auth.uid()) or (select private.is_admin()));
create policy "hodnotit hlavní jídlo, které se už vydávalo" on public.reviews for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = user_id and p.username is not null)
    and exists (select 1 from public.meals m where m.id = meal_id and m.kind = 'main' and m.active
                and m.date <= (now() at time zone 'Europe/Prague')::date));
create policy "upravit vlastní recenzi" on public.reviews for update to authenticated
  using (user_id = (select auth.uid()) and hidden_at is null) with check (user_id = (select auth.uid()));
create policy "smazat vlastní recenzi" on public.reviews for delete to authenticated
  using (user_id = (select auth.uid()));

grant select on public.reports to authenticated;
grant insert (review_id, reason, note) on public.reports to authenticated;
create policy "vlastní nahlášení, nebo správce" on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_admin()));
create policy "nahlásit cizí recenzi" on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid())
    and exists (select 1 from public.reviews r where r.id = review_id and r.user_id <> (select auth.uid())));

-- Importér (tajný klíč v GitHub Secrets) smí jen to, co potřebuje.
grant select on public.cafeterias, public.meals to service_role;
grant insert (cafeteria_id, ok, error) on public.import_runs to service_role;
grant execute on function public.apply_import(integer, jsonb, jsonb, jsonb) to service_role;
