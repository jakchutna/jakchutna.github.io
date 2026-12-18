begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000e1', 'e1@example.com', '{"username":"test_e1"}'),
  ('00000000-0000-0000-0000-0000000000e2', 'e2@example.com', '{"username":"test_e2"}'),
  ('00000000-0000-0000-0000-0000000000e3', 'e3@example.com', '{"username":"test_e3"}');
insert into public.user_roles values ('00000000-0000-0000-0000-0000000000e3', 'admin');
insert into public.cafeterias (strava_id, name) values ('996', 'Testovací');
insert into public.meals (id, cafeteria_id, date, slot, kind, number, name, original_name, category)
select ('40000000-0000-0000-0000-00000000000' || n)::uuid, c.id, d::date, 'main-1', 'main', 1, t, t, 'Oběd 1'
from public.cafeterias c, (values (1, '2026-01-05', 'zkušební guláš, knedlík'), (2, '2026-01-06', 'zkušební guláš, knedlíky'), (3, '2026-01-07', 'zkušební guláš, knedlík')) v(n, d, t)
where c.strava_id = '996';
create function pg_temp.login(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to anon, authenticated;
insert into public.reviews (id, user_id, meal_id, stars, body) values
  ('41000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000e1', '40000000-0000-0000-0000-000000000001', 1, 'Zkušební urážka.');

-- Nikdo kromě správce nesmí nic z administrace
create temp table calls (q text);
insert into calls values ('select public.admin_reviews(''reported'')'), ('select public.admin_moderate_review(''41000000-0000-0000-0000-000000000001'', true)'),
  ('select public.admin_save_cafeteria(null, ''995'', ''x'', true)'), ('select public.admin_mark_distinct(gen_random_uuid(), gen_random_uuid())'),
  ('select * from public.admin_similar_dishes()'), ('select public.admin_linked_dishes('''')'), ('select public.admin_usage()');
grant select on calls to anon, authenticated;
set local role anon;
select throws_ok(q, '42501', null, 'anon: ' || q) from calls;
select pg_temp.login('e1');
select throws_ok(q, '42501', null, 'uživatel: ' || q) from calls;
select throws_ok('select * from private.distinct_dishes', '42501', null, 'vnitřní tabulka není dostupná');

-- Nahlášení
select pg_temp.login('e2');
select lives_ok($$insert into public.reports (review_id, reason, note) values ('41000000-0000-0000-0000-000000000001', 'personal_attack', 'Uráží kuchařku.')$$, 'nahlášení');
select throws_ok($$insert into public.reports (review_id, reason) values ('41000000-0000-0000-0000-000000000001', 'spam')$$, '23505', null, 'stejnou recenzi jen jednou');
select throws_ok($$insert into public.reports (review_id, reason) values ('41000000-0000-0000-0000-000000000001', 'nesmysl')$$, '23514', null, 'jen známé důvody');
select throws_ok($$update public.reports set resolved_at = now()$$, '42501', null, 'uživatel nahlášení nevyřídí');

select pg_temp.login('e3');
select is((select count(*)::int from jsonb_array_elements(public.admin_reviews('reported')) e where e ->> 'id' = '41000000-0000-0000-0000-000000000001' and e #>> '{reports,0,note}' = 'Uráží kuchařku.'), 1, 'správce vidí nahlášenou recenzi i důvod');
select lives_ok($$select public.admin_moderate_review('41000000-0000-0000-0000-000000000001', true)$$, 'správce recenzi skryje');
select is((select count(*)::int from jsonb_array_elements(public.admin_reviews('reported')) e where e ->> 'id' = '41000000-0000-0000-0000-000000000001'), 0, 'nahlášení je vyřízené');
select is((select count(*)::int from jsonb_array_elements(public.admin_reviews('hidden')) e where e ->> 'id' = '41000000-0000-0000-0000-000000000001'), 1, 'recenze je mezi skrytými');

-- Autor skrytou recenzi nesmaže ani nenapíše znovu
select pg_temp.login('e1');
delete from public.reviews where id = '41000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.reviews where id = '41000000-0000-0000-0000-000000000001'), 1, 'skrytou recenzi autor nesmaže');
select throws_ok($$insert into public.reviews (meal_id, stars) values ('40000000-0000-0000-0000-000000000001', 1)$$, '23505', null, 'a nenapíše ji znovu');

select pg_temp.login('e3');
select public.admin_moderate_review('41000000-0000-0000-0000-000000000001', false);
set local role anon;
select isnt_empty($$select 1 from public.reviews where id = '41000000-0000-0000-0000-000000000001'$$, 'obnovená recenze je zase veřejná');

-- Párování
select pg_temp.login('e3');
create temp table pair as select a, b from public.admin_similar_dishes() where a_name like 'zkušební guláš%' and b_name like 'zkušební guláš%';
select is((select count(*)::int from pair), 1, 'podobná jídla se navrhnou');
select public.admin_mark_distinct(a, b) from pair;
select is_empty($$select * from public.admin_similar_dishes() where a_name like 'zkušební guláš%' and b_name like 'zkušební guláš%'$$, 'odmítnutý návrh se nevrací');
select is(jsonb_array_length(public.admin_linked_dishes('GULAS, knedlik') #> '{0,meals}'), 2, 'jídla vařená víckrát');

-- Jídelny
select throws_ok($$select public.admin_save_cafeteria(null, 'abc', 'x', true)$$, '23514', null, 'neplatné číslo jídelny');
select public.admin_save_cafeteria((select id from public.cafeterias where strava_id = '996'), 'ignorováno', 'Nový název', false);
select is((select strava_id || name || active from public.cafeterias where name = 'Nový název'), '996Nový názevfalse', 'úprava jídelny nemění její číslo');

select * from finish();
rollback;
