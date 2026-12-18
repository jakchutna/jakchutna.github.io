# JakChutná

Česká webová aplikace pro hodnocení obědů ve školní jídelně (strava.cz, zařízení 3198).
Cílová adresa: https://jakchutna.github.io

**Stav:** fáze 2 (import jídelníčku). Web zatím běží na ukázkových datech a není nasazený.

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

## Struktura

- `importer/`: stažení (`fetch.py`), pravidla (`parse.py`), slučování bez duplicit (`merge.py`)

- `index.html`, `archiv/`, `statistiky/`, `prihlaseni/`, `hodnoceni/`, `404.html`: stránky
- `src/partials/`: společná hlavička, patička a metadata, vkládají se při sestavení
- `src/data/source.ts`: jediné místo, odkud web bere data; je tu i název jídelny
- `src/lib/`: datumy, jídelníček, hodnocení
- `public/brand/`: loga v SVG
- `brand/build_logo.py`: skript, který loga sestaví
- `importer/tests/fixtures/`: uložené skutečné XML ze strava.cz

## Nasazení

Nasazení na GitHub Pages se nastaví ve fázi 7. Přihlašovací údaje patří jen do GitHub Secrets, nikdy do repozitáře.

Písma Gabarito a Schibsted Grotesk mají licenci SIL OFL.
