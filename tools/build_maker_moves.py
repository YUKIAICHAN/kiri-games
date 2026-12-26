"""maker/moves.js（技の一覧）を PokeAPI の公開データ（BSD-3-Clause）から作る。
python tools/build_maker_moves.py <CSVのフォルダー>   必要: moves.csv move_names.csv
https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv
"""
import csv, json, sys, unicodedata
from pathlib import Path
D = Path(sys.argv[1])
read = lambda f: list(csv.DictReader((D / f"{f}.csv").open(encoding="utf-8")))
T = "ノーマル かくとう ひこう どく じめん いわ むし ゴースト はがね ほのお みず くさ でんき エスパー こおり ドラゴン あく フェアリー".split()
names = {}
for r in read("move_names"):
    if r["local_language_id"] in ("1", "11"):
        names.setdefault(r["move_id"], {})[r["local_language_id"]] = r["name"]
OHKO = {"guillotine", "horn-drill", "fissure", "sheer-cold"}
out, skipped = {}, []
for m in read("moves"):
    if int(m["type_id"]) > 18:
        continue
    n = names[m["id"]]; name = unicodedata.normalize("NFKC", n.get("1") or n["11"]); i = m["identifier"]
    # Zワザ・ダイマックスわざは、覚えて選ぶ技ではないので除く
    if "--physical" in i or "--special" in i or i.startswith(("max-", "g-max-")) or 695 <= int(m["id"]) <= 703 or int(m["id"]) in (658, 719) or 723 <= int(m["id"]) <= 728 or name == "わるあがき":
        skipped.append(name); continue
    c = {"1": "変", "2": "物", "3": "特"}[m["damage_class_id"]]
    p = "" if c == "変" else "一撃必殺" if i in OHKO else m["power"] if m["power"] not in ("", "0", "1") else "変動"
    out[name] = [name, T[int(m["type_id"]) - 1], c, p]
rows = sorted(out.values(), key=lambda r: r[0])
Path(__file__).resolve().parents[1].joinpath("maker/moves.js").write_text(
    "// tools/build_maker_moves.py が PokeAPI のデータから作る。手で直さない。[名前, タイプ, 分類, 威力]\nexport const MOVES = [\n" + "".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + ",\n" for r in rows) + "];\n", encoding="utf-8", newline="\n")
sys.stdout.reconfigure(encoding="utf-8"); print(len(rows), "技 / 除外", len(skipped), skipped, "最長", max(rows, key=lambda r: len(r[0]))[0])
