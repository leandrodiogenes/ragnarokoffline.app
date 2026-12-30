"""Gera patches/ItemMeta.json: dados de item que o client não tem (#169).

    py -3 scripts/mochila/item_meta_gen.py [checkout-do-rathena]   (padrão: vendor/rathena)

Rodar de novo quando o banco de itens do servidor ou os mods ligados mudarem.
O resultado é versionado e copiado para o client pelo item_slot.py.

Fontes, na ordem em que o map-server carrega:
  1. db/re/item_db.yml do checkout do rAthena (com os Imports do Footer), mais os
     itens nativos de patches/*/server/db/item_db.yml e item_db_nativo.yml (o build.sh gera de novo sozinho quando falta um, #1627);
  2. db/item_db.yml de cada mod listado em state/mods/enabled.txt (vão para o
     db/import a cada start e sobrescrevem campo a campo, como o rAthena faz).

Classes: a regra de equipar é a do próprio rAthena (pc_job_can_use_item +
pc_isItemClass, renewal). Para o client não precisar repetir a conta de bits do
servidor, o gerador lê do source:
  - MAPID_* e JOBL_* (map.hpp), EAJ_* (script_constants.hpp) e ITEMJ_* (itemdb.hpp);
  - o enum e_job (mmo.hpp) e o pc_jobid2mapid (pc.cpp): id de classe do client -> mapid.
O JSON leva class_base[3] e class_upper por item (deduplicados em `sets`) e a
tabela `jobs` (id do client -> mapid); o ItemMeta.js aplica as mesmas condições.

Efeitos de chapéu (#913): item cujo Script/EquipScript liga `hateffect(HAT_EF_X, true)` (aura, efeito no pé...) vai
em `fx` {id: número do efeito} (enum e_hat_effects do script.hpp). O ItemVisual conta esses itens como "com visual".
O View do item_db (visual que o servidor manda para chapéu, capa e escudo) vai em `vw` {id: View}: o ClassNum do
itemInfo do client falta em parte dos costumes novos (ex.: 480288 tem ClassNum 0 e View 164).

Formato (compacto):
  { v, jobs: {jobId: mapid}, sets: [[b0, b1, b2, upper]], loc: [nomes],
    i: { id: [sell, weight10, type, subtype, elvMin, elvMax, locMask, set, gender, flags] }, fx: { id: hatEffect }, vw: { id: View } }
  - type/subtype: índices em `types`/`subtypes`;
  - set: índice em `sets` (-1 = não é equipamento);
  - gender: 0 feminino, 1 masculino, 2 ambos; flags: 1 = NoSell.
"""
import json
import re
import sys
from pathlib import Path

import yaml

try:
    Loader = yaml.CSafeLoader
except AttributeError:  # pragma: no cover
    Loader = yaml.SafeLoader

APP = Path(__file__).resolve().parents[2]
# Padrão: o checkout que o build-server.sh compila (vendor/rathena, dentro deste repo), para o JSON
# descrever o servidor que roda. Sem caminho fora do projeto: renomear ou apagar outro clone não quebra isto.
RATHENA = Path(sys.argv[1]) if len(sys.argv) > 1 else APP / "vendor/rathena"
if not (RATHENA / "db/re/item_db.yml").is_file():
    sys.exit(f"rAthena não encontrado em {RATHENA}. Rode scripts/vendor-fetch.sh rathena vendor/rathena "
             "ou passe o checkout como argumento.")
MODS = Path("J:/Games/Ragnarok/dados/state/mods")
OUT = APP / "patches/ItemMeta.json"


# --------------------------------------------------------------------------- source do rAthena
def read(rel):
    return (RATHENA / rel).read_text(encoding="utf-8", errors="replace")


def strip_comments(src):
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return re.sub(r"//[^\n]*", "", src)


def parse_enum(body, env, prefix):
    """Avalia um corpo de enum C (NOME [= expr],) acumulando em env."""
    last = -1
    for part in strip_comments(body).split(","):
        part = part.strip()
        if not part or part.startswith("#"):
            continue
        m = re.match(r"([A-Za-z_]\w*)\s*(?:=\s*(.+))?$", part, re.S)
        if not m:
            continue
        name, expr = m.group(1), m.group(2)
        if expr is not None:
            expr = re.sub(r"\b(\d+)(?:ULL|LL|UL|U|L)\b", r"\1", expr.strip())
            value = eval(expr, {"__builtins__": {}}, env)  # só constantes já conhecidas
        else:
            value = last + 1
        env[name] = value
        last = value
    return env


env = {"UINT64_MAX": (1 << 64) - 1}
map_hpp = read("src/map/map.hpp")
for name, value in re.findall(r"#define\s+(JOBL_\w+|MAPID_\w+MASK)\s+(0x[0-9a-fA-F]+|\d+)", map_hpp):
    env[name] = int(value, 0)
m = re.search(r"enum e_mapid\s*:\s*\w+\s*\{(.*?)\};", map_hpp, re.S)
parse_enum(m.group(1), env, "MAPID_")

itemdb_hpp = read("src/map/itemdb.hpp")
m = re.search(r"enum e_item_job\s*:?\s*\w*\s*\{(.*?)\};", itemdb_hpp, re.S)
body = m.group(1)
# o ITEMJ_ALL tem duas definições (#ifdef RENEWAL): fica a de renewal (a primeira)
body = re.sub(r"#else.*?#endif", "", body, flags=re.S)
parse_enum(re.sub(r"#\w+[^\n]*", "", body), env, "ITEMJ_")

consts = read("src/map/script_constants.hpp")
EAJ = {}
for name, target in re.findall(r'export_constant2\("EAJ_(\w+)",\s*(MAPID_\w+)\)', consts):
    EAJ[name.upper()] = env[target]
EAJ.pop("BASEMASK", None); EAJ.pop("UPPERMASK", None); EAJ.pop("THIRDMASK", None); EAJ.pop("FOURTHMASK", None)

mmo = read("src/common/mmo.hpp")
m = re.search(r"enum e_job\s*:?\s*\w*\s*\{(.*?)\};", mmo, re.S)
jobenv = parse_enum(m.group(1), {}, "JOB_")

pc_cpp = read("src/map/pc.cpp")
m = re.search(r"uint64 pc_jobid2mapid\(uint16 b_class\)\s*\{(.*?)\n\}", pc_cpp, re.S)
JOBS = {}
pending = []
for line in strip_comments(m.group(1)).splitlines():
    for case in re.findall(r"case\s+(JOB_\w+)\s*:", line):
        pending.append(case)
    r = re.search(r"return\s+(MAPID_\w+)\s*;", line)
    if r and pending:
        for case in pending:
            if case in jobenv:
                JOBS[jobenv[case]] = env[r.group(1)]
        pending = []

ALL_MAPID = env["MAPID_ALL"]
FIRSTMASK, J21, J22 = env["MAPID_FIRSTMASK"], env["JOBL_2_1"], env["JOBL_2_2"]


def jobid2mask(bclass, jobmask, active):
    temp = [0, 0, 0]
    if jobmask != ALL_MAPID:
        job = 1 << (jobmask & FIRSTMASK)
        if jobmask & J21:
            temp[1] |= job
        elif jobmask & J22:
            temp[2] |= job
        else:
            temp[0] |= job
    else:
        temp = [ALL_MAPID, ALL_MAPID, ALL_MAPID]
    for i in range(3):
        if temp[i]:
            bclass[i] = bclass[i] | temp[i] if active else bclass[i] & ~temp[i]


# --------------------------------------------------------------------------- item_db
def load_yaml(path):
    data = yaml.load(path.read_text(encoding="utf-8", errors="replace"), Loader=Loader) or {}
    return data


def db_files():
    base = RATHENA / "db/re/item_db.yml"
    files = [base]
    data = load_yaml(base)
    for imp in ((data.get("Footer") or {}).get("Imports") or []):
        files.append(RATHENA / imp["Path"])
    # Itens nativos que a imagem põe na tabela base (Bounty Marker, Caixa de Itens #187).
    files.extend(sorted(APP.glob("patches/*/server/db/item_db.yml")))
    files.extend(sorted(APP.glob("patches/*/server/db/item_db_nativo.yml")))   # Dungeons, Halloween: importados depois da base
    enabled =[l.strip() for l in (MODS / "enabled.txt").read_text(encoding="utf-8").splitlines()
               if l.strip() and not l.startswith("#")]
    for mod in enabled:
        p = MODS / mod / "db/item_db.yml"
        if p.exists():
            files.append(p)
    return files


items = {}
for path in db_files():
    doc = load_yaml(path)
    for node in (doc if isinstance(doc, list) else doc.get("Body") or []):   # item_db_nativo.yml é só a lista
        iid = node.get("Id")
        if iid is None:
            continue
        cur = items.get(iid)
        if cur is None:
            if not node.get("AegisName"):
                continue
            # como o itemdb.cpp: item novo começa em class_upper 0 e o "Classes" só soma; sem "Classes" vale ITEMJ_ALL
            cur = {"jobs": [ALL_MAPID, ALL_MAPID, ALL_MAPID], "upper": 0 if "Classes" in node else env["ITEMJ_ALL"]}
            items[iid] = cur
        for k, v in node.items():
            if k == "Jobs":
                b = [0, 0, 0]
                v = v or {}
                if "All" in v:
                    jobid2mask(b, ALL_MAPID, bool(v["All"]))
                for name, active in v.items():
                    if name == "All":
                        continue
                    mapid = EAJ.get(name.upper())
                    if mapid is None:
                        jobid2mask(b, ALL_MAPID, True)
                        break
                    jobid2mask(b, mapid, bool(active))
                cur["jobs"] = b
            elif k == "Classes":
                up = cur["upper"]
                v = v or {}
                if "All" in v:
                    up = up | env["ITEMJ_ALL"] if v["All"] else up & ~env["ITEMJ_ALL"]
                for name, active in v.items():
                    if name == "All":
                        continue
                    c = env.get("ITEMJ_" + name.upper())
                    if c is None:
                        up |= env["ITEMJ_ALL"]
                        break
                    up = up | c if active else up & ~c
                cur["upper"] = up
            else:
                cur[k] = v

# efeitos de chapéu: nome -> número (o script do rAthena lê as constantes sem diferenciar maiúsculas)
m = re.search(r"enum e_hat_effects\s*:?\s*\w*\s*\{(.*?)\};", read("src/map/script.hpp"), re.S)
HAT = {k.upper(): v for k, v in parse_enum(m.group(1), {}, "HAT_EF_").items()}
# com ou sem parênteses: `hateffect(HAT_EF_X, true);` e `hateffect HAT_EF_X,true;` (os dois existem no item_db, #913);
# pegadas (FOOTPRINT_EF_*) ficam no mesmo enum e vão pelo mesmo comando
HATFX = re.compile(r"hateffect\s*\(?\s*((?:HAT|FOOTPRINT)_EF_\w+)\s*,\s*(?:true|1)\b", re.I)


def hat_effect(it):
    for key in ("Script", "EquipScript"):
        for name in HATFX.findall(str(it.get(key) or "")):
            if name.upper() in HAT:
                return HAT[name.upper()]
    return None


TYPES = ["Healing", "Usable", "Etc", "Armor", "Weapon", "Card", "Petegg", "Petarmor", "Ammo", "Delayconsume",
         "Shadowgear", "Cash"]
EQUIP_TYPES = {"Armor", "Weapon", "Ammo", "Shadowgear", "Petarmor"}
subtypes, locs, sets, set_index = [], [], [], {}


def idx(table, value):
    if value not in table:
        table.append(value)
    return table.index(value)


out, fx, vw = {}, {}, {}
for iid, it in sorted(items.items()):
    h = hat_effect(it)
    if h is not None:
        fx[str(iid)] = h
    if it.get("View"):  # visual que o servidor manda (chapéu, capa, escudo): o ClassNum do itemInfo do client às vezes falta ou difere
        vw[str(iid)] = int(it["View"])
    typ = str(it.get("Type") or "Etc").capitalize()
    buy = it.get("Buy")
    sell = it.get("Sell")
    if sell is None:
        sell = int(buy or 0) // 2
    flags = 1 if (it.get("Trade") or {}).get("NoSell") else 0
    loc_mask = 0
    for name, on in (it.get("Locations") or {}).items():
        if on:
            loc_mask |= 1 << idx(locs, name)
    st = it.get("SubType")
    row = [int(sell or 0), int(it.get("Weight") or 0), idx(TYPES, typ),
           idx(subtypes, str(st)) if st else -1]
    if typ in EQUIP_TYPES:
        key = (*(b & 0xFFFFFFFF for b in it["jobs"]), it["upper"])  # bits de família < 32 (bitwise do JS)
        if key not in set_index:
            set_index[key] = len(sets)
            sets.append(list(key))
        gender = {"Female": 0, "Male": 1}.get(str(it.get("Gender") or "Both").capitalize(), 2)
        row += [int(it.get("EquipLevelMin") or 0), int(it.get("EquipLevelMax") or 0), loc_mask,
                set_index[key], gender, flags]
    elif flags:
        row += [0, 0, 0, -1, 2, flags]
    out[str(iid)] = row

data = {
    "v": 1,
    "jobl": {k[5:]: env[k] for k in ("JOBL_2_1", "JOBL_2_2", "JOBL_THIRD", "JOBL_FOURTH", "JOBL_UPPER", "JOBL_BABY")},
    "itemj": {k[6:]: env[k] for k in ("ITEMJ_NORMAL", "ITEMJ_UPPER", "ITEMJ_BABY", "ITEMJ_THIRD", "ITEMJ_THIRD_UPPER",
                                      "ITEMJ_THIRD_BABY", "ITEMJ_FOURTH", "ITEMJ_ALL")},
    "mapid": {k[6:]: v for k, v in env.items() if k.startswith("MAPID_") and not k.endswith("MASK") and k != "MAPID_ALL"},
    "jobs": {str(k): v for k, v in sorted(JOBS.items())},
    "types": TYPES, "subtypes": subtypes, "loc": locs, "sets": sets, "i": out, "fx": fx, "vw": vw,
    "fp": sorted(v for k, v in HAT.items() if k.startswith("FOOTPRINT_EF_")),  # efeitos que são pegadas (#1719)
}
OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print(f"{len(out)} itens, {len(sets)} conjuntos de classe, {len(JOBS)} classes, {len(fx)} com efeito de chapéu, {len(vw)} com View -> {OUT} ({OUT.stat().st_size // 1024} KB)")
