# JakChutná

Česká webová aplikace pro hodnocení obědů ve školní jídelně (strava.cz, zařízení 3198).
Cílová adresa: https://jakchutna.github.io

**Stav:** fáze 7 (spuštění a závěrečné testy).

## Spuštění

Potřebuješ Node.js 24 nebo novější.

```sh
npm install
npm run dev      # vývojový server
npm test         # testy
npm run build    # kontrola typů a sestavení do dist/
```

Při vývoji lze předstírat dnešní datum: `/?dnes=2027-01-05`. V sestaveném webu tento parametr nefunguje.

## Import jídelníčku

Potřebuješ Python 3.14, žádné další balíčky.

```sh
python3 -m unittest discover -s importer/tests -t .   # testy
python3 -m importer --raw data/raw                    # skutečný import do data/menu.json
```

Na GitHubu běží denně v 6:17 a 14:43 pražského času (`.github/workflows/import-menu.yml`); ručně ho spustíš v záložce Actions.
Každý běh uloží výsledek i původní XML jako artefakt na 90 dní. Další jídelnu přidáš do `importer/cafeterias.json`.

## Místní databáze

Potřebuješ spuštěný Docker.

```sh
npm run db:start   # databáze, přihlašování a testovací pošta (http://127.0.0.1:54324)
npm run db:test    # testy přístupových práv
npm run db:stop
```

Zkopíruj `.env.example` do `.env.local` a doplň `API_URL` a `PUBLISHABLE_KEY`, které vypíše `db:start`. Bez nich web ukazuje ukázková data.

## Připojení skutečné Supabase

1. Založ projekt zdarma v regionu Central EU (Frankfurt).
2. Nahraj schéma (`npx supabase@3.7.0 login`, pak `link` a `db push --remote`).
3. V nastavení přihlašování zapni potvrzování e-mailu, nastav nejméně 8 znaků hesla, Site URL `https://jakchutna.github.io` a povolenou adresu `https://jakchutna.github.io/**`.
4. Vlož české texty e-mailů ze `supabase/templates/` a nastav vlastní SMTP. Vestavěná pošta posílá jen členům projektu, dva e-maily za hodinu.
5. Na GitHubu v Settings > Secrets and variables > Actions přidej proměnnou `SUPABASE_URL` a tajný údaj `SUPABASE_SECRET` (klíč `sb_secret_…`). Importér pak začne zapisovat do databáze.
6. Dřívější jídla doplníš jednou příkazem `python3 -m importer --backfill data/menu.json` s proměnnými `SUPABASE_URL` a `SUPABASE_SECRET_KEY` v prostředí.

Soubor `supabase/config.jsonc` je nastavený pro místní vývoj. Do skutečného projektu ho nenahrávej.

## Správa

Stránka `/sprava/` je jen pro správce; práva hlídá databáze. Správce se nejdřív normálně zaregistruje a provozovatel mu pak v Supabase (SQL Editor) přidá roli:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'sem@patri.email';
```

Roli odebereš příkazem `delete from public.user_roles where user_id = …`. Web žádný výchozí účet ani heslo správce nemá.

## Struktura

- `supabase/`: schéma databáze, testy práv a české e-maily

- `importer/`: stažení (`fetch.py`), pravidla (`parse.py`), slučování bez duplicit (`merge.py`)

- `index.html`, `archiv/`, `statistiky/`, `hodnoceni/`, `jidlo/`, `soukromi/`, stránky účtu a `404.html`
- `src/partials/`: společná hlavička, patička a metadata, vkládají se při sestavení
- `src/data/`: data pro úvodní stránku a název jídelny
- `src/lib/`: datumy, jídelníček, hodnocení
- `public/brand/`: loga v SVG
- `brand/build_logo.py`: skript, který loga sestaví
- `importer/tests/fixtures/`: uložené skutečné XML ze strava.cz

## Nasazení

Každé nahrání do větve `main` spustí testy webu, importéru a databáze. Když projdou, web se sám zveřejní na GitHub Pages (`.github/workflows/ci.yml`).

V Settings > Secrets and variables > Actions musí být:

- proměnná `SUPABASE_URL`
- proměnná `SUPABASE_PUBLISHABLE_KEY` (veřejný klíč `sb_publishable_…`)
- tajný údaj `SUPABASE_SECRET` (klíč `sb_secret_…`, používá ho jen import)

V Settings > Pages musí být zdroj „GitHub Actions“.

## Údržba

- **Změna databáze:** přidej nový soubor do `supabase/migrations/`, vyzkoušej `npm run db:test` a nahraj ho příkazem `npx supabase@3.7.0 db push --remote`. Už nahrané soubory neupravuj.
- **Import se zastavil:** správa na to upozorní po 36 hodinách. GitHub vypíná plánované běhy po 60 dnech bez aktivity v repozitáři; znovu je zapneš v záložce Actions.
- **Databáze usnula:** bezplatný projekt se může po týdnu bez provozu pozastavit. Obnovíš ho v administraci Supabase.
- **Záloha:** bezplatný tarif ji nedělá za tebe. Jednou za měsíc spusť `npx supabase@3.7.0 db dump --remote --data-only -f zaloha.sql` a soubor ulož mimo repozitář, obsahuje e-maily uživatelů.

Písma Gabarito a Schibsted Grotesk mají licenci SIL OFL.
