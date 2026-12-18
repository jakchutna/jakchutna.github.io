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

## Rozhodnutí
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
- GitHub po prvním nahrání sám zapnul Pages ze zdrojových souborů větve main. Web takto nefunguje, správné nasazení (sestavený `dist/`) patří do fáze 7.
- Plánované spuštění podle času zatím neproběhlo, ověřeno je jen ruční.
- Hodnocení a recenze jsou vymyšlené a web to uvádí. Před spuštěním se musí odstranit.
- Mezipaměť GitHubu i artefakty jsou dočasné (artefakty 90 dní). Trvalá historie začne až s databází ve fázi 3.
- GitHub vypne plánované běhy po 60 dnech bez aktivity v repozitáři.
- `sample-menu.json` vznikl jednorázovým skriptem. Web se na importovaná data napojí ve fázi 3.
- `apple-touch-icon.png` a `og.png` jsou vykreslené z SVG jednorázově; po změně loga je nutné je obnovit.
- Zkoušeno jen v Chromu.

## Zbývá
- Fáze 3 databáze a účty, 4 hodnocení, 5 archiv a statistiky, 6 administrace, 7 testy a spuštění.
- Vyřešit: e-maily pro registraci, stránka o soukromí, souhlas nezletilých.
