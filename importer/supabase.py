"""Čtení a zápis jídelníčku v Supabase přes REST API."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

PAGE = 1000  # nejvyšší počet řádků, který API vrátí najednou


class StoreError(Exception):
    """Databáze import nepřijala."""


class Supabase:
    def __init__(self, url: str, secret_key: str, opener=urllib.request.urlopen):
        self.base, self.key, self.opener = url.rstrip("/") + "/rest/v1/", secret_key, opener

    @classmethod
    def from_env(cls) -> "Supabase | None":
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
        if bool(url) != bool(key):
            raise StoreError("Nastav SUPABASE_URL i SUPABASE_SECRET_KEY, nebo ani jedno.")
        return cls(url, key) if url and key else None

    def _call(self, method: str, path: str, body=None):
        request = urllib.request.Request(
            self.base + path, method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"apikey": self.key, "Content-Type": "application/json", "User-Agent": "menu-importer/1.0"})
        try:
            with self.opener(request, timeout=30) as response:
                data = response.read()
        except urllib.error.HTTPError as error:
            raise StoreError(f"Databáze odpověděla {error.code}: {error.read(500).decode(errors='replace')}") from error
        except OSError as error:
            raise StoreError(f"Databáze není dostupná: {error}") from error
        return json.loads(data) if data else None

    def cafeterias(self) -> list[dict]:
        rows = self._call("GET", "cafeterias?select=id,strava_id,name&active=is.true&order=id")
        return [{"id": r["id"], "stravaId": r["strava_id"], "name": r["name"]} for r in rows]

    def load(self, cafeteria: dict, since: str) -> list[dict]:
        query = urllib.parse.urlencode({
            "select": "id,date,slot,kind,number,name,originalName:original_name,category,allergens,active",
            "cafeteria_id": f"eq.{cafeteria['id']}", "date": f"gte.{since}", "order": "id"})
        rows = self._call("GET", f"meals?{query}")
        if len(rows) >= PAGE:
            raise StoreError("Příliš mnoho jídel najednou, hrozí neúplná data.")
        return [{**row, "cafeteria": cafeteria["stravaId"]} for row in rows]

    def save(self, cafeteria: dict, changed: list[dict], issues: list[str], summary: dict) -> None:
        records = [{("original_name" if k == "originalName" else k): v for k, v in r.items() if k != "cafeteria"}
                   for r in changed]
        self._call("POST", "rpc/apply_import", {"p_cafeteria_id": cafeteria["id"], "p_records": records,
                                                "p_issues": issues, "p_summary": summary})

    def save_failure(self, cafeteria: dict, error: str) -> None:
        self._call("POST", "import_runs", {"cafeteria_id": cafeteria["id"], "ok": False, "error": error[:1000]})


def changed_records(before: list[dict], after: list[dict]) -> list[dict]:
    old = {r["id"]: r for r in before}
    return [r for r in after if old.get(r["id"]) != r]
