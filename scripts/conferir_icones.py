#!/usr/bin/env python3
"""Mede a regra do Conferir em lote do Editor de itens (#939) nos dados reais, com o MESMO código da tela.

    py -3 scripts/conferir_icones.py              # contagem por motivo e quantos têm correção pronta
    py -3 scripts/conferir_icones.py --amostra 25 # mais exemplos de cada motivo (para contar falso positivo)
    py -3 scripts/conferir_icones.py --id 400166  # um item: motivo e sugestões

Monta o que o client vê (itemInfo na ordem do Config.local.js + o ItemTable compilado; View do item_db; AccNameTable e
RobeNameTable do client + as tabelas do roBrowser) e roda patches/editor-itens/IconCheck.js no Node. Os recursos vão em
latin-1 (bytes CP949), como no client. "Ícone com o nome do desenho existe?" é conferido nos GRFs e em state/assets.
Dependências: as do scripts/item_catalog.py (lupa, pillow, pyyaml) e o node.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

APP = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("item_catalog", APP / "scripts/item_catalog.py")
ic = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ic)


def latin(s: str) -> str:
    """Hangul -> bytes CP949 lidos em latin-1 (a forma do client)."""
    try:
        return s.encode("cp949").decode("latin1")
    except UnicodeError:
        return s


def js_table(path: Path) -> dict[int, str]:
    out = {}
    for m in re.finditer(r"(\d+): '((?:[^'\\]|\\.)*)'", path.read_text(encoding="utf-8")):
        out[int(m.group(1))] = re.sub(r"\\x([0-9a-fA-F]{2})", lambda x: chr(int(x.group(1), 16)), m.group(2))
    return out


def load() -> tuple[dict, dict, dict, set]:
    """items {id: [recurso, parte, View, nome, tipo, efeito]}, hat {View: sprite}, robe, nomes de arquivo dos GRFs/assets."""
    config = (ic.STATE / "assets/Config.local.js").read_text(encoding="utf-8")
    order = [Path(x).name for x in re.findall(r"'([^']+)'", re.search(r"customItemInfo: \[(.*?)\]", config).group(1))]
    shown: dict[int, dict] = {}
    for file in order:
        path = ic.STATE / "assets/System" / file
        if not path.is_file():
            continue
        if file == "itemInfo.lua":
            path = ic.DATA / "runtime/vendor/ROenglishRE/Translation/Renewal/SystemEN/LuaFiles514/itemInfo.lua"
        for k, v in ic.load_items(path).items():
            shown.setdefault(k, v)
    for k, e in ic.compiled_items().items():
        shown.setdefault(k, e)
    db = ic.server_items()

    tables = ic.DATA / "runtime/client-tables"
    hat, robe = js_table(tables / "HatTable.js"), js_table(tables / "RobeTable.js")
    from lupa.lua51 import LuaRuntime
    info = ic.STATE / "assets/data/luafiles514/lua files/datainfo"
    lua = LuaRuntime(encoding=None, register_eval=False)
    for f in ("accessoryid.lub", "accname.lub", "spriterobeid.lub", "spriterobename.lub"):
        lua.execute(ic.lua_bytecode_64((info / f).read_bytes()))
    for name, dst in ((b"AccNameTable", hat), (b"RobeNameTable", robe)):
        for k, v in lua.globals()[name].items():
            if isinstance(k, (int, float)) and isinstance(v, bytes):
                dst[int(k)] = v.decode("latin1")

    fx = json.loads((APP / "patches/ItemMeta.json").read_text(encoding="utf-8")).get("fx", {})
    head = {"Head_Top": "accessory2", "Head_Mid": "accessory3", "Head_Low": "accessory"}
    items = {}
    for k, d in db.items():
        e = shown.get(k) or {}
        locs = {l.replace("Costume_", "") for l in (d.get("Locations") or {})}
        part = next((head[l] for l in ("Head_Top", "Head_Mid", "Head_Low") if l in locs), "robe" if "Garment" in locs else "")
        view = int(d.get("View") or e.get("cls") or 0) if d.get("Type") not in ("Weapon", "Shadowgear") and "Left_Hand" not in locs else 0
        items[k] = [latin(e.get("res", "")), part if view else "", view, d.get("Name", ""), d.get("Type", ""), int(str(k) in fx)]

    ini = (ic.STATE / "asset-config/DATA.INI").read_text(encoding="utf-8")
    names = set().union(*(ic.Grf(p).files for p in re.findall(r"^\d+=(?:\\\\\?\\)?(.+?)\s*$", ini, re.M)))
    for f in (ic.STATE / "assets/data").rglob("*"):
        if f.is_file():
            names.add("/".join(ic.korean(p) for p in f.relative_to(ic.STATE / "assets").parts).lower())
    return items, hat, robe, names


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--amostra", type=int, default=8)
    ap.add_argument("--id", type=int, default=0)
    args = ap.parse_args()
    items, hat, robe, names = load()

    with tempfile.TemporaryDirectory() as tmp:
        data = Path(tmp) / "dados.json"
        data.write_text(json.dumps({"items": items, "hat": hat, "robe": robe}), encoding="utf-8")
        out = subprocess.run(["node", "--input-type=module", "-e", f"""
import fs from 'fs';
import IC from {json.dumps((APP / 'patches/editor-itens/IconCheck.js').as_uri())};
const D = JSON.parse(fs.readFileSync({json.dumps(str(data))}, 'utf8'));
const ids = Object.keys(D.items).map(Number);
const r = IC.scan({{ ids, look: id => D.items[id][1] ? {{ part: D.items[id][1], v: D.items[id][2], fx: D.items[id][5] }} : null,
  res: id => D.items[id][0], sprite: (k, v) => (k === 'robe' ? D.robe : D.hat)[v] || '' }});
console.log(JSON.stringify({{ universe: r.universe, counts: r.counts, generic: [...r.generic], list: r.list }}));
"""], capture_output=True, text=True, encoding="utf-8")
    if out.returncode:
        print(out.stderr)
        return 1
    r = json.loads(out.stdout)
    ko = lambda s: ic.korean(s)
    icon = lambda res: f"{ic.UI}item/{ko(res)}.bmp".lower() in names
    print(f"{r['universe']} chapéus e capas com desenho; genéricos: {', '.join(ko(g) for g in r['generic'])}")
    for kind in ("gen", "other", "type", "nodraw"):
        lst = [e for e in r["list"] if e["kind"] == kind]
        fix = sum(1 for e in lst if any(s["how"] != "nome" or icon(s["res"]) for s in e["sug"]))
        print(f"\n{kind}: {len(lst)} suspeitos, {fix} com correção pronta")
        for e in lst[:: max(1, len(lst) // args.amostra)][: args.amostra]:
            sug = next((s for s in e["sug"] if s["how"] != "nome" or icon(s["res"])), None)
            dono = f" (de #{e['other']} {items[e['other']][3]})" if e["other"] else ""
            print(f"  #{e['id']} {items[e['id']][3]}: ícone {ko(e['res'])}{dono} | desenho {ko(e['spr'])} | "
                  f"sugestão {ko(sug['res']) + ' (' + sug['how'] + ')' if sug else '-'}")
    if args.id:
        e = next((x for x in r["list"] if x["id"] == args.id), None)
        print(f"\n#{args.id}:", json.dumps({**e, "res": ko(e["res"]), "spr": ko(e["spr"]),
              "sug": [{**s, "res": ko(s["res"]), "existe": icon(s["res"])} for s in e["sug"]]}, ensure_ascii=False) if e else "não é suspeito")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
