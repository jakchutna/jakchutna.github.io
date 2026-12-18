begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- Příprava: dva uživatelé, správce, dnešní a budoucí jídlo
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com', '{"username":"Řízek_fan"}'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com', '{"username":"řízek_FAN"}'),
  ('00000000-0000-0000-0000-00000000000c', 'c@example.com', '{"username":"admin"}');
insert into public.user_roles values ('00000000-0000-0000-0000-00000000000c', 'admin');
insert into public.cafeterias (strava_id, name) values ('999', 'Testovací');
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Prague')::date $$;
insert into public.meals (id, cafeteria_id, date, slot, kind, number, name, original_name, category)
select v.id::uuid, c.id, pg_temp.today() + v.days, v.slot, v.kind, 1, v.name, v.name, 'x'
from public.cafeterias c, (values
  ('10000000-0000-0000-0000-000000000001', 0, 'main-1', 'main', 'guláš'),
  ('10000000-0000-0000-0000-000000000002', 1, 'main-1', 'main', 'rizoto'),
  ('10000000-0000-0000-0000-000000000003', 0, 'soup-1', 'soup', 'čočková')) v(id, days, slot, kind, name)
where c.strava_id = '999';

create function pg_temp.login(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', case when who = '' then '' else
    json_build_object('sub', '00000000-0000-0000-0000-00000000000' || who, 'role', 'authenticated')::text end, true);
  perform set_config('role', case when who = '' then 'anon' else 'authenticated' end, true);
end $$;

grant execute on function pg_temp.login(text) to anon, authenticated;

select is((select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity), 0, 'RLS je zapnuté všude');
select is((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 'Řízek_fan', 'přezdívka z registrace');
select is((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000b'), null, 'obsazená přezdívka (i s háčky) registraci neshodí');
select is((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000c'), null, 'vyhrazená přezdívka se nepřidělí');

-- Nepřihlášený
select pg_temp.login('');
select isnt_empty('select id, username from public.profiles', 'anon vidí přezdívky');
select throws_ok('select created_at from public.profiles', '42501', null, 'anon nevidí další údaje profilu');
select throws_ok('select * from auth.users', '42501', null, 'anon nevidí e-maily');
select isnt_empty('select * from public.meals', 'anon vidí jídla');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('10000000-0000-0000-0000-000000000001', 5)$$, '42501', null, 'anon nehodnotí');
select throws_ok($$update public.meals set name = 'x'$$, '42501', null, 'anon nemění jídla');
select throws_ok('select * from public.user_roles', '42501', null, 'anon nevidí role');
select throws_ok('select * from public.reports', '42501', null, 'anon nevidí nahlášení');
select throws_ok($$select public.apply_import(1, '[]', '[]', '{}')$$, '42501', null, 'anon nespustí import');
select is(public.username_available('řÍZEK_fan'), false, 'obsazenost nezávisí na velikosti písmen');
select is(public.username_available('novy_uzivatel'), true, 'volná přezdívka');
select throws_ok('select public.delete_my_account()', '42501', null, 'anon nemaže účty');

-- Uživatel B bez přezdívky
select pg_temp.login('b');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('10000000-0000-0000-0000-000000000001', 5)$$, '42501', null, 'bez přezdívky nelze hodnotit');
select lives_ok($$update public.profiles set username = 'bramborak' where id = '00000000-0000-0000-0000-00000000000b'$$, 'první volba přezdívky');
select lives_ok($$update public.profiles set username = 'bramboracek' where id = '00000000-0000-0000-0000-00000000000b'$$, 'změna přezdívky');
select throws_ok($$update public.profiles set username = 'bramboraky' where id = '00000000-0000-0000-0000-00000000000b'$$, 'P0001', 'username_too_soon', 'další změna až za den');
select throws_ok($$update public.profiles set username_changed_at = null$$, '42501', null, 'limit nejde obejít');
select throws_ok($$insert into public.user_roles values ('00000000-0000-0000-0000-00000000000b', 'admin')$$, '42501', null, 'nikdo se nepovýší na správce');
select throws_ok($$select public.apply_import(1, '[]', '[]', '{}')$$, '42501', null, 'uživatel nespustí import');

-- Uživatel A
select pg_temp.login('a');
update public.profiles set username = 'ukradeno' where id = '00000000-0000-0000-0000-00000000000b';
select is((select username from public.profiles where id = '00000000-0000-0000-0000-00000000000b'), 'bramboracek', 'cizí přezdívku nelze změnit');
select throws_ok($$update public.profiles set username = 'x y' where id = '00000000-0000-0000-0000-00000000000a'$$, '23514', null, 'neplatná přezdívka');
select throws_ok($$update public.profiles set username = 'BRAMBORACEK' where id = '00000000-0000-0000-0000-00000000000a'$$, '23505', null, 'obsazená přezdívka');
select lives_ok($$insert into public.reviews (meal_id, stars, body) values ('10000000-0000-0000-0000-000000000001', 4, 'Dobré.')$$, 'hodnocení dnešního jídla');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('10000000-0000-0000-0000-000000000001', 1)$$, '23505', null, 'jedna recenze na jídlo');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('10000000-0000-0000-0000-000000000002', 5)$$, '42501', null, 'budoucí jídlo nelze hodnotit');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('10000000-0000-0000-0000-000000000003', 5)$$, '42501', null, 'polévka se nehodnotí');
select throws_ok($$insert into public.reviews (meal_id, stars, user_id) values ('10000000-0000-0000-0000-000000000001', 5, '00000000-0000-0000-0000-00000000000b')$$, '42501', null, 'nelze psát za jiného');
select throws_ok($$update public.reviews set stars = 6$$, '23514', null, 'nejvýš 5 hvězd');
select throws_ok($$update public.reviews set hidden_at = now()$$, '42501', null, 'uživatel neskrývá recenze');
select throws_ok($$insert into public.reports (review_id, reason) select id, 'spam' from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'$$, '42501', null, 'vlastní recenzi nelze nahlásit');

-- B nesmí měnit ani mazat cizí, smí nahlásit
select pg_temp.login('b');
update public.reviews set stars = 1 where meal_id = '10000000-0000-0000-0000-000000000001'; delete from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001';
select is((select stars::int from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'), 4, 'cizí recenze zůstala beze změny');
select lives_ok($$insert into public.reports (review_id, reason) select id, 'spam' from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'$$, 'nahlášení cizí recenze');
select is_empty('select * from public.import_runs', 'uživatel nevidí importy');

-- Skrytá recenze
reset role;
insert into public.import_runs (cafeteria_id, ok) select id, true from public.cafeterias;
update public.reviews set hidden_at = now() where meal_id = '10000000-0000-0000-0000-000000000001';
select pg_temp.login('');
select is_empty($$select * from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'$$, 'skrytá recenze není veřejná');
select is_empty($$select * from public.meal_ratings where meal_id = '10000000-0000-0000-0000-000000000001'$$, 'skrytá recenze se nepočítá');
select pg_temp.login('c');
select isnt_empty($$select * from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'$$, 'správce vidí skrytou recenzi');
select isnt_empty('select * from public.import_runs', 'správce vidí importy');
select isnt_empty('select * from public.reports', 'správce vidí nahlášení');

-- Smazání účtu odnese jen vlastní data
select pg_temp.login('a');
select lives_ok('select public.delete_my_account()', 'uživatel smaže svůj účet');
reset role;
select is_empty($$select * from auth.users where id = '00000000-0000-0000-0000-00000000000a'$$, 'účet je pryč');
select is_empty($$select * from public.reviews where meal_id = '10000000-0000-0000-0000-000000000001'$$, 'recenze jsou pryč');
select is((select count(*)::int from public.profiles where id in ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c')), 2, 'cizí účty zůstaly');

select * from finish();
rollback;
