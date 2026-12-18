"""Převod XML ze strava.cz na jídla podle výslovných pravidel.

Pravidla vycházejí ze skutečných dat zařízení 3198 (viz tests/fixtures).
Co neznáme, nehádáme: uloží se jako „unknown“ a zapíše se mezi problémy.
"""
import re
import unicodedata
import xml.etree.ElementTree as ET
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, datetime

KINDS = (
    ("main", re.compile(r"oběd(?:\s*č\.?)?\s*(\d+)?", re.I)),
    ("soup", re.compile(r"polévka\s*(\d+)?", re.I)),
    ("supplement", re.compile(r"doplněk\s*(\d+)?", re.I)),
    # V datech zařízení 3198 se neobjevuje; připraveno pro další jídelny.
    ("dessert", re.compile(r"(?:moučník|dezert)\s*(\d+)?", re.I)),
)
# Vše se porovnává s CELÝM názvem, aby nezmizelo jídlo, které slovo jen obsahuje.
PLACEHOLDER = re.compile(r"(?:oběd\s*č\.?\s*\d+|oběd\s*\d*|polévka|doplněk|moučník|dezert|[-–.\s]*)", re.I)
NOTICE = re.compile(
    r"(?:vaří se (?:pouze|jen)\b.*|(?:dnes )?se nevaří\b.*|nevaří se\b.*"
    r"|.*\bpřej(?:í|eme)\b.*\b(?:svátky|prázdniny|vánoce|velikonoce)\b.*"
    r"|(?:\w+ )?(?:prázdniny|svátek)|ředitelské volno)[.!\s]*", re.I)
SERVING = re.compile(r"\s*\bvýdej\s+\d{1,2}[.:]\d{2}.*$", re.I)


class ParseError(Exception):
    """Odpověď není použitelný jídelníček."""


@dataclass(frozen=True)
class Item:
    date: str
    kind: str
    number: int
    name: str
    original_name: str
    category: str
    allergens: tuple[tuple[int, str], ...] = ()

    @property
    def slot(self) -> str:
        return f"{self.kind}-{self.number}"


@dataclass
class Menu:
    items: list[Item] = field(default_factory=list)
    days: set[str] = field(default_factory=set)
    # (datum, slot), kde jídelna výslovně uvádí oznámení, nebo jen prázdnou šablonu
    notices: set[tuple[str, str]] = field(default_factory=set)
    placeholders: set[tuple[str, str]] = field(default_factory=set)
    issues: list[str] = field(default_factory=list)

    def main_count(self, day: str) -> int:
        return sum(1 for i in self.items if i.date == day and i.kind == "main")


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", text)).strip()


def clean_name(original: str) -> str:
    name = SERVING.sub("", squash(original))
    return re.sub(r"(?<=[^\W\d]),(?=[^\W\d])", ", ", name).strip(" ,")


def classify(category: str) -> tuple[str, int | None]:
    for kind, pattern in KINDS:
        match = pattern.fullmatch(squash(category))
        if match:
            return kind, int(match[1]) if match[1] else None
    return "unknown", None


def parse_allergens(text: str) -> tuple[tuple[int, str], ...]:
    result = []
    for part in re.split(r",(?=\s*\d{1,2}\s*-)", text or ""):
        match = re.fullmatch(r"\s*(\d{1,2})\s*-\s*(.+?)\s*", part)
        if match:
            result.append((int(match[1]), match[2]))
    return tuple(result)


def parse_date(text: str | None) -> str:
    return datetime.strptime((text or "").strip(), "%d-%m-%Y").date().isoformat()


def parse_menu(data: bytes) -> Menu:
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise ParseError("XML obsahuje nečekanou deklaraci DOCTYPE.")
    try:
        root = ET.fromstring(data)
    except (ET.ParseError, LookupError, ValueError) as error:
        raise ParseError(f"Neplatné XML: {error}") from error
    if root.tag != "jidelnicky":
        raise ParseError(f"Nečekaný kořenový prvek „{root.tag}“.")

    menu = Menu()
    for day in root.findall("den"):
        try:
            iso = parse_date(day.get("datum"))
        except ValueError:
            menu.issues.append(f"Neplatné datum „{day.get('datum')}“, den přeskočen.")
            continue
        menu.days.add(iso)
        unnumbered: Counter[str] = Counter()
        seen: set[str] = {i.slot for i in menu.items if i.date == iso}
        for element in day.findall("jidlo"):
            category, original = element.get("druh"), element.get("nazev")
            if category is None or original is None:
                menu.issues.append(f"{iso}: záznamu chybí druh nebo název.")
                continue
            kind, number = classify(category)
            if number is None:
                unnumbered[kind] += 1
                number = unnumbered[kind]
            slot = f"{kind}-{number}"
            name = clean_name(original)
            if PLACEHOLDER.fullmatch(name):
                menu.placeholders.add((iso, slot))
                continue
            if NOTICE.fullmatch(name):
                menu.notices.add((iso, slot))
                continue
            if kind == "unknown":
                menu.issues.append(f"{iso}: neznámý druh „{category}“ ({name}).")
            if slot in seen:
                menu.issues.append(f"{iso}: {slot} je v datech dvakrát, druhý záznam přeskočen ({name}).")
                continue
            seen.add(slot)
            menu.items.append(Item(iso, kind, number, name, original, squash(category),
                                   parse_allergens(element.get("alergeny") or "")))
    if not menu.days:
        raise ParseError("Jídelníček neobsahuje žádný platný den.")
    return menu


def today_in_prague() -> date:
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("Europe/Prague")).date()
