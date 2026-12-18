"""Spuštění: python -m importer [--state SOUBOR] [--raw SLOŽKA]

Do fáze 3 ukládá stav do JSON; potom ho nahradí zápis do Supabase.
"""
import argparse
import json
import logging
import os
import sys
from pathlib import Path

from .fetch import FetchError, fetch_xml
from .merge import merge
from .parse import ParseError, parse_menu, today_in_prague

log = logging.getLogger("importer")
CONFIG = Path(__file__).with_name("cafeterias.json")


def load_state(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def save_state(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


def main(argv: list[str] | None = None, fetch=fetch_xml) -> int:
    parser = argparse.ArgumentParser(prog="importer", description="Import jídelníčků ze strava.cz")
    parser.add_argument("--state", type=Path, default=Path("data/menu.json"))
    parser.add_argument("--raw", type=Path, help="složka pro uložení staženého XML")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    today = today_in_prague().isoformat()
    records = load_state(args.state)
    summary, failed = [f"## Import jídelníčků {today}"], False
    for cafeteria in json.loads(CONFIG.read_text(encoding="utf-8")):
        strava_id, name = cafeteria["stravaId"], cafeteria["name"]
        try:
            data = fetch(strava_id)
            if args.raw:
                args.raw.mkdir(parents=True, exist_ok=True)
                (args.raw / f"{strava_id}-{today}.xml").write_bytes(data)
            menu = parse_menu(data)
        except (FetchError, ParseError) as error:
            # Chyba jedné jídelny nesmí zastavit ostatní ani smazat stará data.
            log.error("%s (%s): %s", name, strava_id, error)
            summary.append(f"- **{name}: import selhal.** {error}")
            failed = True
            continue
        records, changes = merge(records, menu, strava_id, today)
        issues = menu.issues + changes.issues
        counts = {day: menu.main_count(day) for day in sorted(menu.days)}
        line = (f"{name}: dní {len(menu.days)}, s hlavním jídlem {sum(1 for c in counts.values() if c)}, "
                f"s výběrem {sum(1 for c in counts.values() if c > 1)}; nových {len(changes.added)}, "
                f"upravených {len(changes.updated)}, stažených {len(changes.withdrawn)}, "
                f"obnovených {len(changes.restored)}, beze změny {changes.unchanged}")
        log.info(line)
        summary.append(f"- {line}")
        for title, entries in (("nové", changes.added), ("upravené", changes.updated),
                               ("stažené", changes.withdrawn), ("obnovené", changes.restored)):
            for entry in entries:
                log.info("%s %s", title, entry)
        for issue in issues:
            log.warning(issue)
            summary.append(f"  - Pozor: {issue}")
    save_state(args.state, records)
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as file:
            file.write("\n".join(summary) + "\n")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
