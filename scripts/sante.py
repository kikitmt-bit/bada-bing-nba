"""Contrôle quotidien de Nocturne : ce qui est en panne sans que ça se voie (22/12 : la fin du résumé de la nuit était cassée
depuis 9 jours). Écrit la liste des problèmes (une ligne chacun, vide = tout va bien) dans le fichier donné ; le robot
.github/workflows/sante.yml en fait un ticket GitHub, refermé tout seul quand tout remarche.

Usage : python scripts/sante.py <dossier v2> <fichier de sortie> [--hors-ligne]
"""
import glob
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

SITE = "https://kikitmt-bit.github.io/bada-bing-nba/"
ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"


def lire(f):
    with open(f, encoding="utf-8") as x:
        return json.load(x)


def donnees(v2, now):
    pb = []
    v = lire(os.path.join(v2, "videos.json"))
    age = now - datetime.fromisoformat(v["updated"])
    if age > timedelta(hours=14):
        pb.append(f"La liste des vidéos n'est plus mise à jour (depuis {age.total_seconds() / 3600:.0f} h).")
    # chaque résumé de la nuit publié par la NBA depuis plus de 18 h doit avoir été analysé par le téléphone
    for x in v["videos"]:
        m = re.search(r"nightly recap \| (\w+ \d+, \d{4})", x["t"], re.I)
        pub = datetime.fromisoformat(x["p"])
        if not (x["c"] == "nba" and m and timedelta(hours=18) < now - pub < timedelta(days=4)):
            continue
        f = os.path.join(v2, "nuit", datetime.strptime(m.group(1), "%B %d, %Y").strftime("%Y%m%d") + ".json")
        if not os.path.exists(f) or not lire(f).get("fait"):
            pb.append(f"Résumé de la nuit + jamais terminé pour le {m.group(1)} : le téléphone-serveur est-il allumé ?")
    # les 4 dernières nuits analysées : une rubrique toujours vide = la reconnaissance d'image ne marche plus
    nuits = [n for n in map(lire, sorted(glob.glob(os.path.join(v2, "nuit", "*.json")))) if n.get("fait")][-4:]
    chap = lambda k: [c for n in nuits for c in n["ch"] if c["k"] == k]
    top, potn, ma = chap("top"), chap("potn"), chap("match")
    if len(top) >= 3 and not any(c.get("plays") for c in top):
        pb.append("Résumé de la nuit + : les plus belles actions ne sont plus repérées (`carton` dans scripts/telephone/nuit.py).")
    if len(potn) >= 3 and sum(bool(c.get("aid")) for c in potn) * 2 < len(potn):
        pb.append("Résumé de la nuit + : le joueur de la nuit n'est plus reconnu la plupart du temps (`plaque`, `nom_lu` dans scripts/telephone/nuit.py).")
    if ma and sum(bool(c.get("pts")) for c in ma) < len(ma) * .6:
        pb.append("Résumé de la nuit + : le chrono des matchs n'est plus lu (`chrono_video.py`).")
    if nuits and not os.path.exists(os.path.join(v2, "avant", nuits[-1]["nuit"] + ".json")):
        pb.append("Les photos d'avant-match (bilans, blessés) ne sont plus publiées par le téléphone.")
    return pb


def en_ligne():
    pb = []

    def get(url, **h):
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", **h}), timeout=30) as r:
            return r.read(), r.headers
    try:
        if b'id="main"' not in get(SITE)[0]:
            pb.append("Le site répond, mais la page n'est pas la bonne.")
    except Exception as e:
        pb.append(f"Le site ne répond pas ({e}).")
    try:
        corps, h = get(ESPN, Origin="https://kikitmt-bit.github.io")
        if "events" not in json.loads(corps):
            pb.append("ESPN a changé la forme de ses données (plus de liste de matchs).")
        if not h.get("Access-Control-Allow-Origin"):
            pb.append("ESPN n'autorise plus le site à lire ses données (CORS).")
    except Exception as e:
        pb.append(f"ESPN ne répond pas ({e}).")
    return pb


if __name__ == "__main__":
    pb = donnees(sys.argv[1], datetime.now(timezone.utc)) + ([] if "--hors-ligne" in sys.argv else en_ligne())
    with open(sys.argv[2], "w", encoding="utf-8") as x:
        x.write("".join(f"- {p}\n" for p in pb))
    print("\n".join(pb) or "Tout va bien.")
