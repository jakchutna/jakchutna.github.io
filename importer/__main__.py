"""Spuštění: python -m importer [--state SOUBOR] [--raw SLOŽKA] [--backfill SOUBOR]

S proměnnými SUPABASE_URL a SUPABASE_SECRET_KEY zapisuje do databáze,
bez nich do souboru JSON (vývoj a doba před založením projektu).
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
from .supabase import StoreError, Supabase, changed_records

log = logging.getLogger("importer")
CONFIG = Path(__file__).with_name("cafeterias.json")


def load_state(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def save_state(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporary.replace(path)


class FileStore:
    def __init__(self, path: Path):
        self.path = path

    def cafeterias(self) -> list[dict]:
        return json.loads(CONFIG.read_text(encoding="utf-8"))

    def load(self, cafeteria: dict, since: str) -> list[dict]:
        return [r for r in load_state(self.path) if r["cafeteria"] == cafeteria["stravaId"] and r["date"] >= since]

    def save(self, cafeteria: dict, changed: list[dict], issues: list[str], summary: dict) -> None:
        records = {r["id"]: r for r in load_state(self.path)} | {r["id"]: r for r in changed}
        save_state(self.path, sorted(records.values(), key=lambda r: (r["cafeteria"], r["date"], r["slot"], r["id"])))

    def save_failure(self, cafeteria: dict, error: str) -> None:
        pass


def backfill(store, path: Path) -> None:
    """Doplní do databáze jídla ze staršího souboru, která v ní ještě nejsou."""
    saved = load_state(path)
    for cafeteria in store.cafeterias():
        records = [r for r in saved if r["cafeteria"] == cafeteria["stravaId"]]
        if not records:
            continue
        existing = store.load(cafeteria, min(r["date"] for r in records))
        known = {r["id"] for r in existing}
        taken = {(r["date"], r["slot"]) for r in existing if r["active"]}
        missing = [r for r in records if r["id"] not in known and not (r["active"] and (r["date"], r["slot"]) in taken)]
        store.save(cafeteria, missing, [], {"backfill": len(missing)})
        log.info("%s: doplněno %d starších záznamů", cafeteria["name"], len(missing))


def main(argv: list[str] | None = None, fetch=fetch_xml) -> int:
    parser = argparse.ArgumentParser(prog="importer", description="Import jídelníčků ze strava.cz")
    parser.add_argument("--state", type=Path, default=Path("data/menu.json"))
    parser.add_argument("--raw", type=Path, help="složka pro uložení staženého XML")
    parser.add_argument("--backfill", type=Path, help="jen doplnit databázi ze souboru JSON")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    today = today_in_prague().isoformat()
    summary, failed = [f"## Import jídelníčků {today}"], False
    try:
        store = Supabase.from_env() or FileStore(args.state)
        if args.backfill:
            if not args.backfill.is_file():
                raise StoreError(f"Soubor {args.backfill} neexistuje.")
            backfill(store, args.backfill)
            return 0
        cafeterias = store.cafeterias()
    except StoreError as error:
        log.error(error)
        return 1
    log.info("Ukládám do %s", "databáze" if isinstance(store, Supabase) else args.state)
    for cafeteria in cafeterias:
        strava_id, name = cafeteria["stravaId"], cafeteria["name"]
        try:
            data = fetch(strava_id)
            if args.raw:
                args.raw.mkdir(parents=True, exist_ok=True)
                (args.raw / f"{strava_id}-{today}.xml").write_bytes(data)
            menu = parse_menu(data)
            before = store.load(cafeteria, today)
            records, changes = merge(before, menu, strava_id, today)
            store.save(cafeteria, changed_records(before, records), menu.issues + changes.issues, {
                "days": len(menu.days), "added": len(changes.added), "updated": len(changes.updated),
                "withdrawn": len(changes.withdrawn), "restored": len(changes.restored), "unchanged": changes.unchanged})
        except (FetchError, ParseError, StoreError) as error:
            # Chyba jedné jídelny nesmí zastavit ostatní ani smazat stará data.
            log.error("%s (%s): %s", name, strava_id, error)
            summary.append(f"- **{name}: import selhal.** {error}")
            failed = True
            try:
                store.save_failure(cafeteria, str(error))
            except StoreError as second:
                log.error("Chybu se nepodařilo zapsat: %s", second)
            continue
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
    if path := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path, "a", encoding="utf-8") as file:
            file.write("\n".join(summary) + "\n")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
