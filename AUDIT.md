# AUDIT

## Hotovo
### Fáze 0: plán (18. 12. 2026)
- Prověřeno prostředí, organizace na GitHubu (repozitář je prázdný) a skutečné XML.

### Fáze 1: značka a základ webu (18. 12. 2026)
- Logo v SVG: symbol, vodorovné logo (tmavé a světlé), jednobarevná verze, avatar, favicon.
- Úvodní stránka se stavy: jedno jídlo, dvě jídla, budoucí den, den bez jídelníčku.
- Stránky Archiv, Statistiky, Přihlášení a Hodnocení jsou jen oznámení, že se připravují.

### Fáze 2: import jídelníčku (18. 12. 2026)
- Importér v Pythonu bez závislostí, 18 testů včetně uloženého skutečného XML.
- Živý import: 20 dní, 6 s hlavním jídlem, 4 s výběrem, 21 záznamů. Opakovaný import nepřidal žádný duplikát.
- Automatické spouštění dvakrát denně a kontrola testů při každém nahrání.
- Ověřeno na GitHubu: strava.cz ze serverů GitHubu odpovídá; druhý ruční běh načetl stav z prvního a všech 21 záznamů nechal beze změny.

### Fáze 3: databáze a účty (18. 12. 2026, zatím jen místně)
- Schéma s RLS na všech tabulkách a 41 testů přístupových práv.
- Registrace s potvrzením e-mailu, přihlášení, odhlášení, obnova hesla, změna přezdívky. Celý postup vyzkoušen v Chromu s místní Supabase.
- Importér zapisuje do databáze v jedné transakci. Vyzkoušeno: opakování bez duplicit, výměna jídla a jeho návrat se stejným id, zápis chyby.
- Úvodní stránka čte jídelníček z databáze. Bez nastavení ukazuje označenou ukázku.

### Fáze 4: hodnocení (18. 12. 2026, zatím jen místně)
- Formulář s otázkou na výběr jídla (jen když byla aspoň dvě), hvězdičkami a nepovinným textem.
- Úprava a smazání vlastního hodnocení, přehled „Moje hodnocení“ v účtu.
- Průměry a počty na úvodní stránce, stránka jídla se čtyřmi druhy řazení.
- Smazání vlastního účtu po zadání hesla a stránka Soukromí.
- 46 testů přístupových práv, 13 testů webu, celý postup vyzkoušen v Chromu se dvěma uživateli.

### Připojení skutečné databáze (18. 12. 2026)
- Schéma fází 3 a 4 je nahrané, import z GitHubu zapsal 21 jídel včetně dnešního a druhý běh nic nezdvojil.
- Provozovatel nastavil vlastní SMTP, adresy webu a české texty e-mailů. Doručení e-mailu zatím není vyzkoušené.

### Fáze 5: archiv, statistiky a opakovaná jídla (18. 12. 2026)
- Archiv s hledáním bez ohledu na diakritiku a procházením podle dne.
- Statistiky: celkový průměr, rozložení hvězdiček, tři žebříčky, vývoj po měsících s tabulkou.
- Stránka jídla ukazuje všechny dny, kdy se vařilo, a společný průměr. Hodnocení jednotlivých dnů zůstávají oddělená.
- Opravy párování (spojit, oddělit, navrhnout podobná) jsou v databázi a smí je jen správce. Rozhraní je ve správě.

### Fáze 6: správa (18. 12. 2026)
- Nahlášení recenze s důvodem, na úvodní stránce i u jídla.
- Správa: nahlášené a skryté recenze, import a jeho chyby, provozní čísla, párování jídel, jídelny.
- Upozornění, když poslední úspěšný import je starší než 36 hodin.
- 99 testů databáze; nahlášení a správa vyzkoušené v Chromu se čtyřmi různými pohledy (nepřihlášený, autor, čtenář, správce).

### Fáze 7: spuštění (18. 12. 2026)
- Web je zveřejněný na https://jakchutna.github.io. Nasazuje se sám, ale jen když projdou testy webu, importéru i databáze.
- Na skutečné adrese prošlo 39 kontrol (13 stránek, 3 šířky): obsah, přetékání, přístupnost, chyby, patička.
- Stejné sestavení vyzkoušeno ve Firefoxu, WebKitu (jádro Safari) a v napodobeném iPhonu.
- Skutečná databáze odmítla nepřihlášenému všechny zápisy, neveřejné tabulky i funkce správy.
- Stránky mají bezpečnostní pravidla (CSP): vlastní skripty a spojení jen s naší databází.

## Rozhodnutí
- Recenze se skrývají, nemažou. Skrytou recenzi autor nemůže smazat a napsat znovu; zmizí jen se smazáním účtu.
- Rozhodnutí správce vyřídí všechna otevřená nahlášení dané recenze.
- Nahlásit jde recenze s textem; samotné hvězdičky ne.
- Číslo jídelny na strava.cz nejde po založení změnit.
- Jídla se sama spojí jen při shodném názvu bez ohledu na velikost písmen, diakritiku a interpunkci. Podobné názvy se jen navrhnou.
- Do žebříčku nejlepších a nejhorších patří jídlo aspoň se 3 hodnoceními; stejné jídlo není v obou.
- Měsíc bez hodnocení graf přeruší, nekreslí se jako nula.
- Z tlačítka u konkrétního jídla je toto jídlo ve výběru předvybrané, ale jde změnit.
- Když se hodnocení nepodaří načíst, web to řekne. Neukáže „bez hodnocení“.
- Registrace e-mailem a heslem. Přihlášení přes Google zatím není.
- Přezdívka: 3 až 20 znaků, česká písmena povolená, změna nejvýš jednou za den, názvy jako „admin“ vyhrazené.
- Limity v databázi: 20 nových recenzí a 10 nahlášení za hodinu na uživatele. Hodnotit jde jen hlavní jídlo, které se už vydávalo.
- Chyby importu jsou ve sloupci `import_runs.issues`, samostatná tabulka nebyla potřeba.
- Nikdo zatím není správce. Prvního přidá provozovatel ručně v SQL.
- Neznámý druh jídla se uloží jako „unknown“ a zapíše mezi problémy; nikdy se nehádá.
- Šablony a oznámení se poznají podle celého názvu, ne podle části textu.
- Název podobný alespoň z 90 % je oprava a záznam si nechá id. Jinak jde o nové jídlo a staré se označí jako stažené.
- Minulé dny se nemění. Když v odpovědi den chybí, nic se nemaže, jen se to zapíše.
- Do fáze 3 se stav přenáší v mezipaměti GitHub Actions, záloha je v artefaktech.
- Vite a TypeScript bez UI frameworku; několik statických stránek.
- Jídelníček má podobu tácu z jídelny. Barvy: koprová zelená, rajská červená, hořčice.
- Písma jsou součástí webu, nic se nenačítá z Googlu.
- Chybějící hodnocení se zobrazuje textem, nikdy jako nula.
- Budoucí jídla nelze hodnotit.
- „Dnes“ se počítá podle pražského času.

## Známé problémy
- Urážlivou přezdívku správce zatím nezmění přes web, jen v databázi.
- Web zobrazuje jen jednu jídelnu; další jdou přidat a stahovat, ale ne prohlížet.
- Schéma je od 18. 12. 2026 ve skutečném projektu Supabase (region eu-west-1) a přístup bez přihlášení je ověřený. Přihlášené části jsou zatím vyzkoušené jen místně.
- Registrace na skutečném webu zatím nefunguje: poštovní server odmítá odesílatele (550 5.1.1). Je potřeba opravit přihlášení k SMTP a adresu webu v nastavení Supabase.
- Stránka Soukromí uvádí jako provozovatele Dominika (bez příjmení). Potvrzení věku podle rozhodnutí provozovatele není; pravidla pro nezletilé nejsou probraná se školou.
- Plánované spuštění podle času zatím neproběhlo, ověřeno je jen ruční.
- Ukázkový režim obsahuje vymyšlená hodnocení a web to uvádí. S připojenou databází se nepoužije.
- Artefakty importu na GitHubu vydrží 90 dní; trvalá historie je v databázi. Databáze na bezplatném tarifu zatím nemá vlastní zálohu.
- GitHub vypne plánované běhy po 60 dnech bez aktivity v repozitáři.
- `sample-menu.json` vznikl jednorázovým skriptem. Slouží jen ukázce.
- `apple-touch-icon.png` a `og.png` jsou vykreslené z SVG jednorázově; po změně loga je nutné je obnovit.
- Přihlášené části (účet, hodnocení, správa) jsou vyzkoušené jen v Chromu a s místní databází. Skutečný telefon zatím nikdo nezkusil.

## Zbývá
- Opravit odesílání e-mailů, pak vyzkoušet registraci, obnovu hesla, hodnocení a správu na skutečném webu.
