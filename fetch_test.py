import urllib.request
import xml.etree.ElementTree as ET

cislo_jidelny = "3198"  # Nahraď reálným číslem vaší jídelny

domena = "https://strava.cz"
cesta = "/strava5/Jidelnicky/XML"
url = domena + cesta + "?zarizeni=" + cislo_jidelny

print("Stahuji z:", url)

xml_data = urllib.request.urlopen(url).read()
root = ET.fromstring(xml_data)

for den in root.findall("den"):
    datum = den.get("datum")
    for jidlo in den.findall("jidlo"):
        print(datum, jidlo.get("druh"), jidlo.get("nazev"))
