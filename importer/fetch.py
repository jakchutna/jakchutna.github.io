"""Stažení XML jídelníčku ze strava.cz."""
import logging
import time
import urllib.error
import urllib.parse
import urllib.request

URL = "https://strava.cz/strava5/Jidelnicky/XML"
MAX_BYTES = 5_000_000
log = logging.getLogger(__name__)


class FetchError(Exception):
    """Jídelníček se nepodařilo stáhnout."""


def fetch_xml(strava_id: str, attempts: int = 3, timeout: int = 30, opener=urllib.request.urlopen, sleep=time.sleep) -> bytes:
    url = f"{URL}?{urllib.parse.urlencode({'zarizeni': strava_id})}"
    request = urllib.request.Request(url, headers={"User-Agent": "menu-importer/1.0", "Accept": "text/xml"})
    last: Exception | None = None
    for attempt in range(1, attempts + 1):
        try:
            with opener(request, timeout=timeout) as response:
                content_type = response.headers.get("Content-Type", "")
                data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise FetchError("Odpověď je podezřele velká.")
            # Při údržbě nebo chybě vrací strava.cz HTML stránku.
            if "xml" not in content_type.lower():
                raise FetchError(f"Místo XML přišlo „{content_type}“.")
            return data
        except urllib.error.HTTPError as error:
            if error.code < 500 and error.code != 429:
                raise FetchError(f"Strava.cz odpověděla chybou {error.code}.") from error
            last = error
        except (OSError, FetchError) as error:  # URLError i vypršení času jsou OSError
            last = error
        log.warning("Pokus %d/%d pro zařízení %s selhal: %s", attempt, attempts, strava_id, last)
        if attempt < attempts:
            sleep(5 * attempt)
    raise FetchError(f"Stažení selhalo po {attempts} pokusech: {last}")
