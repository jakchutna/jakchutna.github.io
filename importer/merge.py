"""Promítnutí nového jídelníčku do uložených záznamů bez duplicit.

Záznam má stálé `id`. Drobná oprava názvu ho zachová; jiné jídlo na stejném
místě dostane nové a původní se jen označí jako stažené (active = false),
aby recenze nikdy nepřešly na jiné jídlo.
"""
import unicodedata
import uuid
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from .parse import Item, Menu

NAMESPACE = uuid.uuid5(uuid.NAMESPACE_URL, "https://jakchutna.github.io/meals")
SAME_DISH = 0.9


@dataclass
class Changes:
    added: list[str] = field(default_factory=list)
    updated: list[str] = field(default_factory=list)
    withdrawn: list[str] = field(default_factory=list)
    restored: list[str] = field(default_factory=list)
    unchanged: int = 0
    issues: list[str] = field(default_factory=list)


def normalize(name: str) -> str:
    plain = unicodedata.normalize("NFKD", name.casefold())
    plain = "".join(c if c.isalnum() else " " for c in plain if not unicodedata.combining(c))
    return " ".join(plain.split())


def meal_id(strava_id: str, item: Item) -> str:
    return str(uuid.uuid5(NAMESPACE, f"{strava_id}|{item.date}|{item.slot}|{normalize(item.name)}"))


def same_dish(a: str, b: str) -> bool:
    a, b = normalize(a), normalize(b)
    return a == b or SequenceMatcher(None, a, b, autojunk=False).ratio() >= SAME_DISH


def content(item: Item) -> dict:
    return {"name": item.name, "originalName": item.original_name, "category": item.category,
            "allergens": [{"code": code, "name": name} for code, name in item.allergens]}


def merge(records: list[dict], menu: Menu, strava_id: str, today: str) -> tuple[list[dict], Changes]:
    result = [dict(r) for r in records]
    by_id = {r["id"]: r for r in result}
    active = {(r["date"], r["slot"]): r for r in result if r["active"] and r["cafeteria"] == strava_id}
    changes = Changes()

    for item in menu.items:
        if item.date < today:  # minulost se nepřepisuje
            continue
        label = f"{item.date} {item.slot}: {item.name}"
        current = active.get((item.date, item.slot))
        if current and same_dish(current["name"], item.name):
            if all(current[k] == v for k, v in content(item).items()):
                changes.unchanged += 1
            else:
                current.update(content(item))
                changes.updated.append(label)
            continue
        if current:
            current["active"] = False
            changes.withdrawn.append(f"{item.date} {item.slot}: {current['name']}")
        new_id = meal_id(strava_id, item)
        if new_id in by_id:
            by_id[new_id].update(content(item), active=True)
            changes.restored.append(label)
            continue
        record = {"id": new_id, "cafeteria": strava_id, "date": item.date, "slot": item.slot,
                  "kind": item.kind, "number": item.number, **content(item), "active": True}
        result.append(record)
        by_id[new_id] = record
        changes.added.append(label)

    filled = {(i.date, i.slot) for i in menu.items}
    for key, record in active.items():
        if key in filled or key[0] < today:
            continue
        label = f"{key[0]} {key[1]}: {record['name']}"
        if key in menu.notices or (key in menu.placeholders and key[0] > today):
            record["active"] = False
            changes.withdrawn.append(label)
        else:
            # Neúplná odpověď nebo dnešní jídlo nahrazené šablonou: nic nemazat.
            changes.issues.append(f"V novém jídelníčku chybí, ponecháno: {label}")

    result.sort(key=lambda r: (r["cafeteria"], r["date"], r["slot"], not r["active"], r["id"]))
    return result, changes
