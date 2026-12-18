begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@example.com', '{"username":"test_d1"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@example.com', '{"username":"test_d2"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@example.com', '{"username":"test_d3"}');
insert into public.user_roles values ('00000000-0000-0000-0000-0000000000d3', 'admin');
insert into public.cafeterias (strava_id, name) values ('998', 'Testovací');
create function pg_temp.login(who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000' || who, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
create function pg_temp.meal(n int, d date, title text) returns void language sql as $$
  insert into public.meals (id, cafeteria_id, date, slot, kind, number, name, original_name, category)
  select ('30000000-0000-0000-0000-00000000000' || n)::uuid, id, d, 'main-1', 'main', 1, title, title, 'Oběd 1' from public.cafeterias where strava_id = '998'
$$;
create function pg_temp.dish(n int) returns uuid language sql as $$ select dish_id from public.meals where id = ('30000000-0000-0000-0000-00000000000' || n)::uuid $$;

select is(private.fold('Kuřecí ŘÍZEK,  brambory'), 'kureci rizek brambory', 'název bez diakritiky');
select pg_temp.meal(1, '2026-01-05', 'kuřecí řízek, brambory');
select pg_temp.meal(2, '2026-02-05', 'Kuřecí řízek,brambory');
select pg_temp.meal(3, '2026-03-05', 'kuřecí řízek, bramborová kaše');
select is(pg_temp.dish(1), pg_temp.dish(2), 'shodný název se spojí');
select isnt(pg_temp.dish(1), pg_temp.dish(3), 'podobný název se sám nespojí');

select pg_temp.meal(4, '2026-04-05', 'rýžový nákyb s ovocm');
create temp table before as select pg_temp.dish(4) as id;
update public.meals set name = 'rýžový nákyp s ovocem' where id = '30000000-0000-0000-0000-000000000004';
select is(pg_temp.dish(4), (select id from before), 'oprava překlepu zachová jídlo');
select is((select name from public.dishes where id = pg_temp.dish(4)), 'rýžový nákyp s ovocem', 'a opraví jeho název');
update public.meals set name = 'čočka' where id = '30000000-0000-0000-0000-000000000002';
select isnt(pg_temp.dish(1), pg_temp.dish(2), 'jiný název se od vícekrát vařeného jídla oddělí');
update public.meals set name = 'kuřecí řízek, brambory' where id = '30000000-0000-0000-0000-000000000002';
select is(pg_temp.dish(1), pg_temp.dish(2), 'a po návratu se zase spojí');

-- Statistiky: jídlo 1+2 má 5, 5, 4; jídlo 3 má 2, 1, 3; jídlo 4 jen jedno hodnocení
insert into public.reviews (user_id, meal_id, stars) select ('00000000-0000-0000-0000-0000000000' || u)::uuid, ('30000000-0000-0000-0000-00000000000' || m)::uuid, s
from (values ('d1', 1, 5), ('d2', 1, 5), ('d1', 2, 4), ('d1', 3, 2), ('d2', 3, 1), ('d3', 3, 3), ('d1', 4, 5)) v(u, m, s);
create function pg_temp.stats() returns jsonb language sql as $$ select public.cafeteria_stats('998') $$;
grant execute on function pg_temp.stats() to anon, authenticated;
set local role anon;
select is(pg_temp.stats() -> 'count', '7', 'počet hodnocení');
select is(pg_temp.stats() -> 'distribution', '[1, 1, 1, 1, 3]', 'rozložení hvězdiček');
select is(pg_temp.stats() #>> '{best,0,average}', '4.67', 'nejlepší přes více dnů');
select is(pg_temp.stats() #>> '{best,0,meal_id}', '30000000-0000-0000-0000-000000000002', 'odkaz na poslední uvaření');
select is(jsonb_array_length(pg_temp.stats() -> 'best'), 1, 'jídlo s jedním hodnocením do žebříčku nepatří');
select is(pg_temp.stats() #>> '{worst,0,average}', '2.00', 'horší jídlo je jen mezi nejhoršími');
select is(jsonb_array_length(pg_temp.stats() -> 'months'), 4, 'měsíce');
select is(public.cafeteria_stats('997') -> 'average', 'null', 'bez hodnocení není průměr nula');
select throws_ok('select * from public.dish_aliases', '42501', null, 'aliasy nejsou veřejné');
select throws_ok('select * from public.admin_similar_dishes()', '42501', null, 'návrhy nejsou pro nepřihlášené');
reset role;
update public.reviews set hidden_at = now() where meal_id = '30000000-0000-0000-0000-000000000003';
select is(pg_temp.stats() -> 'count', '4', 'skrytá recenze se do statistik nepočítá');

-- Správce
create temp table pair as select pg_temp.dish(3) as a, pg_temp.dish(1) as b;
grant select on pair to authenticated;
select pg_temp.login('d1');
select throws_ok('select public.admin_merge_dishes(a, b) from pair', '42501', null, 'uživatel nespojuje jídla');
select pg_temp.login('d3');
select isnt_empty($$select * from public.admin_similar_dishes() where a_name like 'kuřecí řízek%' and b_name like 'kuřecí řízek%'$$, 'podobná jídla se navrhnou');
select public.admin_merge_dishes(a, b) from pair;
reset role;
select is(pg_temp.dish(3), pg_temp.dish(1), 'správce jídla spojí');
select pg_temp.login('d3');
select public.admin_detach_meal('30000000-0000-0000-0000-000000000003');
reset role;
update public.meals set name = 'kuřecí řízek, brambory' where id = '30000000-0000-0000-0000-000000000003';
select isnt(pg_temp.dish(3), pg_temp.dish(1), 'ruční oddělení automatika nezmění');

select * from finish();
rollback;
