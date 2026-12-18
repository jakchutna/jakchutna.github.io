import io
import json
import tempfile
import unittest
import urllib.error
from datetime import date
from email.message import Message
from pathlib import Path
from unittest.mock import patch

from importer import __main__ as cli
from importer.fetch import FetchError, fetch_xml
from importer.merge import merge
from importer.parse import ParseError, classify, clean_name, parse_allergens, parse_menu
from importer.supabase import StoreError, Supabase, changed_records

FIXTURE = (Path(__file__).parent / "fixtures/3198-2026-12-18.xml").read_bytes()


def xml(*days):
    body = "".join(f'<den datum="{d}">' + "".join(f'<jidlo druh="{k}" nazev="{n}" alergeny="" />' for k, n in items)
                   + "</den>" for d, items in days)
    return f"<jidelnicky>{body}</jidelnicky>".encode()


class Response(io.BytesIO):
    def __init__(self, data, content_type="text/xml; charset=utf-8"):
        super().__init__(data)
        self.headers = {"Content-Type": content_type}


class RealMenu(unittest.TestCase):
    def setUp(self):
        self.menu = parse_menu(FIXTURE)

    def test_counts(self):
        self.assertEqual(len(self.menu.days), 20)
        self.assertEqual(self.menu.issues, [])
        mains = {d: self.menu.main_count(d) for d in sorted(self.menu.days) if self.menu.main_count(d)}
        self.assertEqual(mains, {"2026-12-18": 1, "2027-01-04": 1, "2027-01-05": 2,
                                 "2027-01-06": 2, "2027-01-07": 2, "2027-01-08": 2})

    def test_notice_and_original_name(self):
        self.assertIn(("2026-12-18", "main-2"), self.menu.notices)
        meal = next(i for i in self.menu.items if i.date == "2026-12-18" and i.kind == "main")
        self.assertEqual(meal.name, "masová směs po dalmatinsku, těstoviny")
        self.assertTrue(meal.original_name.endswith("výdej 10.30-12.30 hod."))


class Rules(unittest.TestCase):
    def test_classify(self):
        self.assertEqual(classify("Oběd 2"), ("main", 2))
        self.assertEqual(classify("Polévka "), ("soup", None))
        self.assertEqual(classify("Doplněk "), ("supplement", None))
        self.assertEqual(classify("Večeře"), ("unknown", None))
        self.assertEqual(classify("Oběd dieta"), ("unknown", None))

    def test_dish_containing_keyword_is_kept(self):
        menu = parse_menu(xml(("05-01-2027", [("Oběd 1", "hustá polévka s masem"), ("Oběd 2", "sváteční řízek")])))
        self.assertEqual(menu.main_count("2027-01-05"), 2)

    def test_clean_name(self):
        self.assertEqual(clean_name(" brambory,ratatouille  s cizrnou "), "brambory, ratatouille s cizrnou")
        self.assertEqual(clean_name("mléko 1,5 %"), "mléko 1,5 %")

    def test_allergens(self):
        self.assertEqual(parse_allergens("01 -Obiloviny, lepek,07 -Mléko"), ((1, "Obiloviny, lepek"), (7, "Mléko")))
        self.assertEqual(parse_allergens(""), ())

    def test_bad_records_are_logged_and_skipped(self):
        data = ('<jidelnicky><den datum="99-99-2027"/><den/><den datum="05-01-2027"><jidlo nazev="x"/>'
                '<jidlo druh="Večeře" nazev="chléb"/><jidlo druh="Oběd 1" nazev="rýže"/>'
                '<jidlo druh="Oběd 1" nazev="guláš"/></den></jidelnicky>').encode()
        menu = parse_menu(data)
        self.assertEqual(len(menu.issues), 5)
        self.assertEqual([i.kind for i in menu.items], ["unknown", "main"])

    def test_unusable_documents(self):
        for data in (b"", b"<jidelnicky><den>", b"<html></html>", b"<jidelnicky/>",
                     b'<!DOCTYPE a [<!ENTITY b "c">]><jidelnicky/>'):
            with self.subTest(data=data), self.assertRaises(ParseError):
                parse_menu(data)


class Merge(unittest.TestCase):
    TODAY = "2027-01-04"

    def run_merge(self, records, *items, day="05-01-2027", today=TODAY):
        return merge(records, parse_menu(xml((day, items))), "3198", today)

    def test_repeat_adds_nothing(self):
        first, changes = merge([], parse_menu(FIXTURE), "3198", "2026-12-18")
        self.assertEqual(len(changes.added), len(first))
        second, changes = merge(first, parse_menu(FIXTURE), "3198", "2026-12-18")
        self.assertEqual(second, first)
        self.assertEqual((changes.added, changes.updated, changes.withdrawn, changes.issues), ([], [], [], []))

    def test_typo_keeps_id(self):
        first, _ = self.run_merge([], ("Oběd 1", "holandský řízek, bramborová kaše"))
        second, changes = self.run_merge(first, ("Oběd 1", "holandský řízek, bramborová kaše "))
        self.assertEqual(len(changes.updated), 1)
        third, _ = self.run_merge(second, ("Oběd 1", "holandský řízek, bramborova kaše"))
        self.assertEqual([r["id"] for r in first], [r["id"] for r in third])

    def test_replacement_and_return(self):
        first, _ = self.run_merge([], ("Oběd 1", "svíčková"))
        second, changes = self.run_merge(first, ("Oběd 1", "čočka s vejcem"))
        self.assertEqual((len(second), len(changes.added), len(changes.withdrawn)), (2, 1, 1))
        third, changes = self.run_merge(second, ("Oběd 1", "svíčková"))
        self.assertEqual((len(third), len(changes.restored)), (2, 1))
        self.assertEqual([r["id"] for r in third if r["active"]], [first[0]["id"]])

    def test_cancelled_future_meal_is_withdrawn(self):
        first, _ = self.run_merge([], ("Oběd 1", "svíčková"), ("Oběd 2", "rizoto"))
        second, _ = self.run_merge(first, ("Oběd 1", "svíčková"), ("Oběd 2", "vaří se pouze oběd č.1"))
        self.assertEqual([r["name"] for r in second if r["active"]], ["svíčková"])

    def test_today_placeholder_and_missing_day_keep_meal(self):
        first, _ = self.run_merge([], ("Oběd 1", "svíčková"))
        second, changes = self.run_merge(first, ("Oběd 1", "Oběd č. 1"), today="2027-01-05")
        self.assertTrue(second[0]["active"] and changes.issues)
        third, changes = self.run_merge(first, ("Oběd 1", "rizoto"), day="06-01-2027")
        self.assertTrue(all(r["active"] for r in third) and changes.issues)

    def test_past_is_never_changed(self):
        first, _ = self.run_merge([], ("Oběd 1", "svíčková"))
        second, _ = self.run_merge(first, ("Oběd 1", "rizoto"), today="2027-01-06")
        self.assertEqual(second, first)

    def test_cafeterias_are_separate(self):
        menu = parse_menu(xml(("05-01-2027", [("Oběd 1", "rizoto")])))
        first, _ = merge([], menu, "3198", self.TODAY)
        second, _ = merge(first, menu, "1111", self.TODAY)
        self.assertEqual(len({r["id"] for r in second}), 2)


class Fetch(unittest.TestCase):
    def test_retries_then_succeeds(self):
        answers = [urllib.error.URLError("výpadek"), Response(b"<html>", "text/html"), Response(b"<ok/>")]

        def opener(*_, **__):
            answer = answers.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer
        self.assertEqual(fetch_xml("3198", opener=opener, sleep=lambda _: None), b"<ok/>")

    def test_server_error_retries_client_error_does_not(self):
        for code, expected in ((500, 3), (404, 1)):
            calls = []

            def opener(*_, **__):
                calls.append(1)
                raise urllib.error.HTTPError("u", code, "x", Message(), None)
            with self.subTest(code=code), self.assertRaises(FetchError):
                fetch_xml("3198", opener=opener, sleep=lambda _: None)
            self.assertEqual(len(calls), expected)


class Database(unittest.TestCase):
    def test_only_changes_are_sent(self):
        first, _ = merge([], parse_menu(FIXTURE), "3198", "2026-12-18")
        again, _ = merge(first, parse_menu(FIXTURE), "3198", "2026-12-18")
        self.assertEqual(changed_records(first, again), [])
        self.assertEqual(len(changed_records([], first)), len(first))

    def test_half_configuration_is_refused(self):
        with patch.dict("os.environ", {"SUPABASE_URL": "https://x", "SUPABASE_SECRET_KEY": ""}), self.assertRaises(StoreError):
            Supabase.from_env()

    def test_key_is_not_in_error(self):
        def refuse(*_, **__):
            raise urllib.error.HTTPError("u", 401, "x", Message(), io.BytesIO(b"nope"))
        with self.assertRaises(StoreError) as caught:
            Supabase("https://x", "sb_secret_abc", refuse).cafeterias()
        self.assertNotIn("sb_secret_abc", str(caught.exception))


class CommandLine(unittest.TestCase):
    def test_failure_keeps_saved_data(self):
        def broken(_):
            raise FetchError("výpadek")
        with tempfile.TemporaryDirectory() as folder, patch.object(cli, "today_in_prague", lambda: date(2026, 12, 18)), \
                patch.dict("os.environ", {"GITHUB_STEP_SUMMARY": "", "SUPABASE_URL": "", "SUPABASE_SECRET_KEY": ""}):
            state = Path(folder) / "menu.json"
            self.assertEqual(cli.main(["--state", str(state)], fetch=lambda _: FIXTURE), 0)
            before = json.loads(state.read_text(encoding="utf-8"))
            self.assertTrue(before)
            self.assertEqual(cli.main(["--state", str(state)], fetch=broken), 1)
            self.assertEqual(json.loads(state.read_text(encoding="utf-8")), before)


if __name__ == "__main__":
    unittest.main()
