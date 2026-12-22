"""Les stars de chaque équipe et leur moyenne de points (v2/stars.json), pour l'info clé « Grosse absence ».

ESPN retire un joueur blessé des meneurs de son équipe : le jour où il est absent, le site ne sait plus que c'était la star.
On garde donc la dernière moyenne connue de chaque meneur, lue dans les photos d'avant-match du téléphone (v2/avant/), avec
son équipe (retrouvée par les chapitres du résumé de la nuit, v2/nuit/ : « Knicks at Timberwolves »).

Usage : python scripts/stars.py <dossier v2>
"""
import glob
import json
import os
import sys

SIGLES = {
    "Hawks": "ATL", "Celtics": "BOS", "Pelicans": "NOP", "Bulls": "CHI", "Cavaliers": "CLE", "Mavericks": "DAL", "Nuggets": "DEN",
    "Pistons": "DET", "Warriors": "GSW", "Rockets": "HOU", "Pacers": "IND", "Clippers": "LAC", "Lakers": "LAL", "Heat": "MIA",
    "Bucks": "MIL", "Timberwolves": "MIN", "Nets": "BKN", "Knicks": "NYK", "Magic": "ORL", "76ers": "PHI", "Sixers": "PHI",
    "Suns": "PHX", "Trail Blazers": "POR", "Blazers": "POR", "Kings": "SAC", "Spurs": "SAS", "Thunder": "OKC", "Jazz": "UTA",
    "Wizards": "WAS", "Raptors": "TOR", "Grizzlies": "MEM", "Hornets": "CHA",
}


def lire(f):
    with open(f, encoding="utf-8") as x:
        return json.load(x)


def stars(v2):
    equipes = {}  # match -> (sigle visiteurs, sigle domicile)
    for f in glob.glob(os.path.join(v2, "nuit", "*.json")):
        for c in lire(f).get("ch", []):
            a, _, h = c.get("t", "").partition(" at ")
            if c.get("gid") and a in SIGLES and h in SIGLES:
                equipes[c["gid"]] = (SIGLES[a], SIGLES[h])
    out = {}
    for f in sorted(glob.glob(os.path.join(v2, "avant", "*.json"))):  # du plus ancien au plus récent : la dernière moyenne gagne
        for gid, m in lire(f).items():
            for cote, k in (("a", 0), ("h", 1)):
                top = (m.get(cote) or {}).get("top") if isinstance(m, dict) else None
                if gid in equipes and top and top.get("n"):
                    out[top["n"]] = {"t": equipes[gid][k], "p": round(top.get("ppg") or 0, 1)}
    return out


if __name__ == "__main__":
    s = stars(sys.argv[1])
    with open(os.path.join(sys.argv[1], "stars.json"), "w", encoding="utf-8") as x:
        json.dump(s, x, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    print(len(s), "stars")
