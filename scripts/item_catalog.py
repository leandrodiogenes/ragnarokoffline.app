#!/usr/bin/env python3
"""Catálogo de itens: garante nome, ícone, arte, descrição e ilustração para TODO item do servidor (#268).

    py -3 scripts/item_catalog.py --check    # só relatório: o que está faltando no jogo hoje
    py -3 scripts/item_catalog.py            # gera o complemento em client-assets/

Cruza o item_db do servidor com as tabelas que o cliente carrega (tradução, cliente, mods) e com os
arquivos que existem nos GRFs, e escreve:

  client-assets/System/itemInfo_fix.lua     itens cadastrados, mas com arte ou descrição quebrada
                                            (carregado depois dos mods e antes da tradução)
  client-assets/System/itemInfo_server.lua  itens sem cadastro nenhum (carregado por último)
  client-assets/data/num2cardillustnametable.txt   ilustração das cartas
  client-assets/data/sprite/item/ro_*.spr|act      sprite de chão das artes de client-assets/item-art/
  client-assets/data/luafiles514/lua files/hateffectinfo/   efeitos de costume e pegadas: a tabela do client principal
                                            mais as entradas que só o client reserva tem (#1685)

Arte que não existe em GRF nenhum: ponha um PNG de 75x100 em client-assets/item-art/<id>.png e o ícone
de 24x24 em client-assets/item-art/<id>.icon.png; a próxima execução converte e liga ao item.

Dependências: py -3 -m pip install lupa pillow pyyaml
"""
from __future__ import annotations

import argparse
import collections
import glob
import io
import json
import os
import re
import struct
import subprocess
import sys
import zlib
from pathlib import Path

try:
    import yaml
    from lupa.lua51 import LuaRuntime
    from PIL import Image
except ImportError as exc:
    raise SystemExit("Dependências: py -3 -m pip install lupa pillow pyyaml") from exc

APP = Path(__file__).resolve().parents[1]
# A pasta do jogo (#1674): programa em app/, dados em dados/, GRFs em grf/.
GAME = Path(os.environ.get("RAGNAROK_RAIZ", "J:/Games/Ragnarok"))
DATA = GAME / "dados"
STATE = DATA / "state"
OUT = APP / "client-assets"
ROCK = Path(r"J:/Games/Ragnarok Offline/Setup/Rock-extract/clients/rockmmo/textos/iteminfo_eng.lua")
# Nomes de arte dos outros servidores, do nosso extras.grf (ro-source/tools/extras_grf.py, #1673).
EXTRAS = APP.parent / "extras/itens.json"
# Carta -> ilustração conferida a olho, pelo nome impresso na arte: nenhuma tabela de client as liga (#1675).
EXTRA_CARDS = APP.parent / "extras/cartas.json"
# Item -> arte que o usuário preferiu manter quando um client novo trouxe outra (#1675).
KEEP_ART = APP.parent / "extras/manter.json"
# Item -> desenho que está nos nossos GRFs, mas que nenhuma tabela nossa liga a ele (#1722): achado pela tabela de Taiwan
# e da Tailândia ou comparando o ícone oficial com os nossos, pixel a pixel. Só vale para quem cairia no ícone genérico.
LINKED = APP.parent / "extras/icones.json"
UI = "data/texture/유저인터페이스/"
DROP = "data/sprite/아이템/"
OURS = {"itemInfo_fix.lua", "itemInfo_server.lua"}
BLANK = "Item details are unavailable"
LINE = "_______________________"

# Ícone do jogo usado quando o item não tem arte própria em lugar nenhum (melhor que a maçã).
GENERIC = {
    "Dagger": "나이프", "1hSword": "소드", "2hSword": "카타나", "1hSpear": "쟈벨린", "2hSpear": "귀삼", "Bow": "보우",
    "Staff": "롯드", "2hStaff": "스태프오브소울", "Mace": "클럽", "2hMace": "클럽", "1hAxe": "액스", "2hAxe": "배틀액스",
    "Katar": "쥬르", "Book": "바이블", "Knuckle": "바그낙", "Musical": "바이올린", "Whip": "로프", "Revolver": "식스슈터",
    "Rifle": "라이플", "Shotgun": "싱글샷건", "Gatling": "드리프터", "Grenade": "디스트로이어", "Huuma": "풍마_편익",
    "Card": "이름없는카드", "Petegg": "수속성알", "Petarmor": "동물의머리뼈", "Ammo": "화살", "Shadowgear": "낡은웨폰쉐도우",
    "Healing": "빨간포션", "Usable": "오래된파란상자", "Delayconsume": "오래된파란상자", "Cash": "오래된파란상자",
    "Etc": "오래된보라상자", "Armor": "코튼셔츠", "Weapon": "나이프",
    "Head_Top": "햇", "Head_Mid": "글래스", "Head_Low": "마스크", "Left_Hand": "가드", "Garment": "후드", "Shoes": "샌들",
    "Right_Accessory": "링", "Left_Accessory": "링", "Both_Accessory": "링",
    "Costume_Head_Top": "햇", "Costume_Head_Mid": "글래스", "Costume_Head_Low": "마스크", "Costume_Garment": "후드",
}
# ClassNum de arma no cliente: o tipo da arma, quando o item não tem visual próprio (View).
WEAPON_CLASS = {n: i for i, n in enumerate(
    ["Dagger", "1hSword", "2hSword", "1hSpear", "2hSpear", "1hAxe", "2hAxe", "Mace", "2hMace", "Staff", "Bow", "Knuckle", "Musical",
     "Whip", "Book", "Katar", "Revolver", "Rifle", "Gatling", "Shotgun", "Grenade", "Huuma", "2hStaff"], 1)}
PLACES = {"Head_Top": "Upper", "Head_Mid": "Mid", "Head_Low": "Lower", "Armor": "Armor", "Right_Hand": "Weapon", "Left_Hand": "Shield",
          "Garment": "Garment", "Shoes": "Shoes", "Right_Accessory": "Accessory (right)", "Left_Accessory": "Accessory (left)",
          "Both_Accessory": "Accessory", "Both_Hand": "Two-handed", "Costume_Head_Top": "Costume Upper", "Costume_Head_Mid": "Costume Mid",
          "Costume_Head_Low": "Costume Lower", "Costume_Garment": "Costume Garment", "Ammo": "Ammunition"}
PREFIX = re.compile(r"^(?:\[[^\]]*\]|Sealed|Costume:?|Illusion|E|OS|Half BF|Half|C|Event)\s+", re.I)
VARIANT = re.compile(r"^(?:Sealed|Labyrinth|Enhanced|Upgrade|Upd|Powerful|Abyssal|S|SLD)\b[ _]*|\([^)]*\)|\[[^\]]*\]|\bBoss\b", re.I)  # variantes de carta
SUFFIX = re.compile(r"\s*(?:\[[^\]]*\]|\([^)]*\)|\s[CEJ]|\s?Box\s?\d*)$")


# ---------------------------------------------------------------- GRF

class Grf:
    """Índice de um GRF 0x200/0x300 (nomes em minúsculas) e leitura dos arquivos sem criptografia."""

    def __init__(self, path: str):
        f = self.f = open(path, "rb")
        head = f.read(46)
        low, high, _, version = struct.unpack("<IIII", head[30:46])
        size = f.seek(0, 2)
        table = None
        for at, wide in ((low + 46, False), ((high << 32) + low + 50, True), ((high << 32) + low + 46, False)):
            if at + 8 > size:
                continue
            f.seek(at)
            packed, plain = struct.unpack("<II", f.read(8))
            try:
                table = zlib.decompress(f.read(packed))
            except (zlib.error, MemoryError, OverflowError):
                continue
            if len(table) == plain:
                break
            table = None
        if table is None:
            raise SystemExit(f"GRF ilegível: {path} (versão {version:#x})")
        self.files: dict[str, tuple] = {}
        i, tail = 0, 21 if wide else 17
        while i < len(table):
            end = table.index(b"\0", i)
            name = table[i:end].decode("cp949", "replace").replace(chr(92), "/").lower()
            packed, aligned, real, flags = struct.unpack_from("<IIIB", table, end + 1)
            offset, = struct.unpack_from("<Q" if wide else "<I", table, end + 14)
            if flags & 1:
                self.files[name] = (packed, aligned, real, flags, offset)
            i = end + 1 + tail

    def read(self, name: str) -> bytes | None:
        packed, aligned, _, flags, offset = self.files[name]
        if flags & 6:
            return None
        self.f.seek(offset + 46)
        return zlib.decompress(self.f.read(aligned)[:packed])


# ---------------------------------------------------------------- tabelas Lua do cliente

def lua_bytecode_64(d: bytes) -> bytes:
    """Converte bytecode Lua 5.1 de 32 bits (o dos clientes) para o size_t de 64 bits do lupa."""
    if d[:4] != b"\x1bLua" or d[8] != 4:
        return d
    out, p = bytearray(d[:12]), 12
    out[8] = 8

    def take(n):
        nonlocal p
        out.extend(d[p:p + n])
        p += n

    def number():
        v, = struct.unpack_from("<i", d, p)
        take(4)
        return v

    def string():
        nonlocal p
        n, = struct.unpack_from("<I", d, p)
        p += 4
        out.extend(struct.pack("<Q", n))
        take(n)

    def function():
        string(); take(12); take(4 * number())
        for _ in range(number()):
            kind = d[p]
            take(1)
            if kind == 1: take(1)
            elif kind == 3: take(8)
            elif kind == 4: string()
        for _ in range(number()): function()
        take(4 * number())
        for _ in range(number()): string(); take(8)
        for _ in range(number()): string()

    function()
    return bytes(out)


def decode(b, *encodings) -> str:
    if not isinstance(b, bytes):
        return "" if b is None else str(b)
    for enc in encodings:
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            pass
    return b.decode("cp949", "replace")


def korean(name: str) -> str:
    """Nome de recurso escrito como bytes CP949 lidos em latin-1 (jeito das pastas em disco) -> hangul."""
    try:
        return name.encode("latin1").decode("cp949")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return name


def is_utf8(b: bytes) -> bool:
    try:
        return bool(b.decode("utf-8"))
    except UnicodeDecodeError:
        return False


def load_items(path: Path) -> dict[int, dict]:
    raw = path.read_bytes()
    # A tabela é código: roda sem acesso ao Python nem ao sistema.
    lua = LuaRuntime(encoding=None, register_eval=False, attribute_filter=lambda o, n, s: (_ for _ in ()).throw(AttributeError()))
    lua.execute(b"python=nil os=nil io=nil package=nil require=nil dofile=nil loadfile=nil debug=nil "
                b"tbl={} tbl_custom={} tbl_override={}")
    lua.execute(lua_bytecode_64(raw))
    encodings = ("utf-8", "cp949")
    if raw.startswith(b"\x1bLua"):   # compilada: a do iRO e a do kRO são CP949; a de Taiwan e a da Tailândia, UTF-8 (#1722)
        art = {v[b"identifiedResourceName"] for t in (b"tbl", b"tbl_custom") for v in (lua.globals()[t] or {}).values()}
        art = [a for a in art if isinstance(a, bytes) and not a.isascii()]
        if sum(is_utf8(a) for a in art) * 2 < len(art) or not art:
            encodings = ("cp949",)
    items: dict[int, dict] = {}
    for source in (b"tbl_override", b"tbl", b"tbl_custom"):
        table = lua.globals()[source]
        for key, v in (table.items() if table is not None else ()):
            if key in items:
                continue
            def text(field):
                d = v[field]
                return [decode(x, *encodings) for x in d.values()] if d is not None and not isinstance(d, bytes) else []
            entry = {
                "name": decode(v[b"identifiedDisplayName"], *encodings), "uname": decode(v[b"unidentifiedDisplayName"], *encodings),
                "res": korean(decode(v[b"identifiedResourceName"], *encodings)), "ures": korean(decode(v[b"unidentifiedResourceName"], *encodings)),
                "desc": text(b"identifiedDescriptionName"), "udesc": text(b"unidentifiedDescriptionName"),
                "slots": v[b"slotCount"] or 0, "cls": v[b"ClassNum"] or 0, "costume": bool(v[b"costume"]),
                "effect": v[b"EffectID"], "package": v[b"PackageID"],
            }
            if entry["desc"] or entry["name"]:
                items[key] = entry
    return items


COMPILED = APP / "vendor/roBrowserLegacy/src/DB/Items/ItemTable.js"
# Aspas simples (Caixa de Itens, caixas, Cartões de EXP) ou duplas (JSON: Cozinha, Dungeons, Ferreiro, Tecelão).
JS_STRING = r"""(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")"""


def compiled_items() -> dict[int, dict]:
    """Itens compilados no client (`ItemTable.js`: base do roBrowser + os que os patches põem, como as caixas do
    épico 50 e os Cartões de EXP). O client aplica as tabelas Lua POR CIMA deles, então uma linha gerada aqui
    para esses IDs apaga o ícone certo (#924)."""
    if not COMPILED.is_file():
        return {}
    def js(s: str) -> str:
        return re.sub(r"\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|.)", lambda m: chr(int(m.group(1)[1:], 16)) if len(m.group(1)) > 1
                      else {"n": "\n", "t": "\t"}.get(m.group(1), m.group(1)), s[1:-1])
    items = {}
    for line in COMPILED.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\s*(\d+): \{(.*)\}", line)
        if not m:
            continue
        body = m.group(2)
        def field(name):
            f = re.search(rf"\b{name}: ({JS_STRING})", body)
            return js(f.group(1)) if f else ""
        def rows(name):
            d = re.search(rf"\b{name}: \[((?:{JS_STRING}|[^\]'\"])*)\]", body)
            return [js(x) for x in re.findall(JS_STRING, d.group(1))] if d else []
        def number(name):
            n = re.search(rf"\b{name}: (\d+)", body)
            return int(n.group(1)) if n else 0
        items[int(m.group(1))] = {"name": field("identifiedDisplayName"), "uname": field("unidentifiedDisplayName"),
                                  "res": korean(field("identifiedResourceName")), "ures": korean(field("unidentifiedResourceName")),
                                  "desc": rows("identifiedDescriptionName"), "udesc": rows("unidentifiedDescriptionName"),
                                  "slots": number("slotCount"), "cls": number("ClassNum"), "costume": False, "illust": field("illustResourcesName"),
                                  "effect": None, "package": None}
    return items


def hash_table(raw: bytes) -> dict[int, str]:
    """Tabelas antigas `id#valor#`."""
    out = {}
    for line in decode(raw, "cp949").splitlines():
        m = re.match(r"(\d+)#([^#]*)#", line)
        if m:
            out[int(m.group(1))] = m.group(2)
    return out


def client_setup() -> tuple[list[str], Path | None]:
    """GRFs (na ordem de prioridade) e tabela de itens do client escolhido no app. Lê o client.json, e não o
    state/asset-config, para o catálogo sair certo logo depois de trocar o client, sem abrir o app antes (#1665)."""
    try:
        chosen = json.loads((DATA / "client.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        chosen = {}
    grfs = [chosen[k] for k in ("official_grf", "rdata_grf", "data_grf", "fallback_grf") if chosen.get(k) and Path(chosen[k]).is_file()]
    if not chosen.get("data_grf") or chosen["data_grf"] not in grfs:
        ini = (STATE / "asset-config/DATA.INI").read_text(encoding="utf-8")
        return re.findall(r"^\d+=(?:\\\\\?\\)?(.+?)\s*$", ini, re.M), None
    system = Path(chosen["data_grf"]).parent / "System"
    tables = {p.name.lower(): p for p in system.glob("*")} if system.is_dir() else {}
    return grfs, next((tables[n] for n in ("iteminfo.lub", "iteminfo.lua", "iteminfo_true.lub", "iteminfo_true.lua") if n in tables), None)


def look_names(grfs: list[Grf]) -> tuple[dict[int, str], dict[int, str]]:
    """View -> nome do desenho no personagem (chapéus e capas). O ícone de um item quase sempre usa o mesmo nome (#1666)."""
    base = "data/luafiles514/lua files/datainfo/"
    out = []
    for ids, names, table in (("accessoryid.lub", "accname.lub", b"AccNameTable"), ("spriterobeid.lub", "spriterobename.lub", b"RobeNameTable")):
        found: dict[int, str] = {}
        for g in grfs:
            raw = [g.read(base + f) if base + f in g.files else None for f in (ids, names)]
            if not all(raw):
                continue
            lua = LuaRuntime(encoding=None, register_eval=False, attribute_filter=lambda o, n, s: (_ for _ in ()).throw(AttributeError()))
            lua.execute(b"python=nil os=nil io=nil package=nil require=nil dofile=nil loadfile=nil debug=nil")
            for code in raw:
                lua.execute(lua_bytecode_64(code))
            for view, name in (lua.globals()[table] or {}).items():
                if isinstance(name, bytes):
                    found.setdefault(view, korean(decode(name, "cp949")).lstrip("_"))
        out.append(found)
    return out[0], out[1]


EFFECT_DIR = "data/luafiles514/lua files/hateffectinfo/"


def effect_tables(grfs: list[Grf], names: set[str]) -> dict[str, tuple[bytes, list[int]]]:
    """Efeitos de costume e pegadas (#1685): arquivo -> (tabela completa, números acrescentados).

    O client lê um arquivo só, o do primeiro GRF. Vale a entrada do primeiro GRF que tem o número; os seguintes só
    preenchem o que falta, e só se os arquivos do efeito existirem. As funções (hateffect_f.lub) ficam as do client."""
    out = {}
    for file, table in (("hateffectinfo.lub", b"hatEffectTable"), ("footprinteffectinfo.lub", b"FootPrintEffectTable")):
        merged: dict[int, dict[str, object]] = {}
        added: list[int] = []
        first = True
        for g in grfs:
            code = [g.read(EFFECT_DIR + f) if EFFECT_DIR + f in g.files else None for f in ("hateffectids.lub", file)]
            if not all(code):
                continue
            lua = LuaRuntime(encoding=None, register_eval=False, attribute_filter=lambda o, n, s: (_ for _ in ()).throw(AttributeError()))
            lua.execute(b"python=nil os=nil io=nil package=nil require=nil dofile=nil loadfile=nil debug=nil")
            for raw in code:
                lua.execute(lua_bytecode_64(raw))
            for number, entry in (lua.globals()[table] or {}).items():
                fields = {k.decode(): decode(v, "cp949") if isinstance(v, bytes) else v for k, v in entry.items()}
                if not fields or number in merged:
                    continue
                files = [v for v in fields.values() if isinstance(v, str) and v]
                if not first:
                    if any("data/texture/effect/" + f.replace("\\", "/").lower() not in names for f in files):
                        continue
                    added.append(number)
                merged[number] = fields
            first = False
        if added:
            def value(v): return quote(v) if isinstance(v, str) else str(v).lower() if isinstance(v, bool) else repr(v)
            rows = (f"\t[{n}] = {{ " + ", ".join(f"{k} = {value(v)}" for k, v in sorted(e.items())) + " }," for n, e in sorted(merged.items()))
            text = f"-- Gerado por scripts/item_catalog.py (nao editar).\n{table.decode()} = {{\n" + "\n".join(rows) + "\n}\n"
            out[file] = (text.encode("cp949"), sorted(added))
    return out


# ---------------------------------------------------------------- servidor

def server_items() -> dict[int, dict]:
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    items: dict[int, dict] = {}
    files = [f for era in ("pre-re", "re") for f in sorted(glob.glob(str(APP / f"vendor/rathena/db/{era}/item_db_*.yml")))]
    files += glob.glob(str(STATE / "modbuild/db/item_db*.yml"))
    # Itens nativos (camada de dados do bake: caixas, ARPG, Cartões de EXP, Caixa de Itens, eventos...).
    files += sorted(glob.glob(str(APP / "patches/*/server/db/item_db*.yml")))
    for f in files:
        with open(f, encoding="utf-8") as source:
            data = yaml.load(source, loader)
        body = data if isinstance(data, list) else (data or {}).get("Body") or []
        for item in body:
            items.setdefault(item["Id"], {}).update(item)
    return {k: v for k, v in items.items() if v.get("Name")}


def described(entry: dict | None) -> bool:
    return bool(entry) and any(x.strip() for x in entry["desc"]) and not any(BLANK in x for x in entry["desc"])


# ---- descrição gerada do Script e dos combos (#920): o texto vem do ScriptDesc do Editor de itens, rodado no Node
EQI = {"Head_Top": ["EQI_HEAD_TOP"], "Head_Mid": ["EQI_HEAD_MID"], "Head_Low": ["EQI_HEAD_LOW"], "Armor": ["EQI_ARMOR"], "Right_Hand": ["EQI_HAND_R"],
       "Both_Hand": ["EQI_HAND_R"], "Left_Hand": ["EQI_HAND_L"], "Garment": ["EQI_GARMENT"], "Shoes": ["EQI_SHOES"], "Right_Accessory": ["EQI_ACC_R"],
       "Left_Accessory": ["EQI_ACC_L"], "Both_Accessory": ["EQI_ACC_R", "EQI_ACC_L"], "Costume_Head_Top": ["EQI_COSTUME_HEAD_TOP"],
       "Costume_Head_Mid": ["EQI_COSTUME_HEAD_MID"], "Costume_Head_Low": ["EQI_COSTUME_HEAD_LOW"], "Costume_Garment": ["EQI_COSTUME_GARMENT"],
       "Shadow_Armor": ["EQI_SHADOW_ARMOR"], "Shadow_Weapon": ["EQI_SHADOW_WEAPON"], "Shadow_Shield": ["EQI_SHADOW_SHIELD"],
       "Shadow_Shoes": ["EQI_SHADOW_SHOES"], "Shadow_Right_Accessory": ["EQI_SHADOW_ACC_R"], "Shadow_Left_Accessory": ["EQI_SHADOW_ACC_L"]}
# classe do item → nome para a linha "Requirement" (normal, 3ª, 4ª)
JOBS = {"Swordman": ("Swordman",) * 3, "Mage": ("Mage",) * 3, "Archer": ("Archer",) * 3, "Acolyte": ("Acolyte",) * 3, "Merchant": ("Merchant",) * 3,
        "Thief": ("Thief",) * 3, "Novice": ("Novice",) * 3, "Knight": ("Knight", "Rune Knight", "Dragon Knight"),
        "Crusader": ("Crusader", "Royal Guard", "Imperial Guard"), "Wizard": ("Wizard", "Warlock", "Arch Mage"),
        "Sage": ("Sage", "Sorcerer", "Elemental Master"), "Hunter": ("Hunter", "Ranger", "Windhawk"),
        "BardDancer": ("Bard and Dancer", "Minstrel and Wanderer", "Troubadour and Trouvere"), "Priest": ("Priest", "Arch Bishop", "Cardinal"),
        "Monk": ("Monk", "Sura", "Inquisitor"), "Blacksmith": ("Blacksmith", "Mechanic", "Meister"), "Alchemist": ("Alchemist", "Genetic", "Biolo"),
        "Assassin": ("Assassin", "Guillotine Cross", "Shadow Cross"), "Rogue": ("Rogue", "Shadow Chaser", "Abyss Chaser"),
        "Gunslinger": ("Gunslinger",) * 3, "Rebellion": ("Rebellion", "Rebellion", "Night Watch"), "Ninja": ("Ninja",) * 3,
        "KagerouOboro": ("Kagerou and Oboro", "Kagerou and Oboro", "Shinkiro and Shiranui"), "Taekwon": ("Taekwon",) * 3,
        "StarGladiator": ("Star Gladiator", "Star Emperor", "Sky Emperor"), "SoulLinker": ("Soul Linker", "Soul Reaper", "Soul Ascetic"),
        "SuperNovice": ("Super Novice", "Super Novice", "Hyper Novice"), "Summoner": ("Summoner", "Summoner", "Spirit Handler"),
        "Spirit_Handler": ("Spirit Handler",) * 3}


def requirement(item: dict) -> list[str]:
    """Bloco "Requirement": nível e quem equipa, como nas descrições oficiais."""
    rows = []
    if (item.get("EquipLevelMin") or 0) > 1:
        rows.append(f"Base Level {item['EquipLevelMin']}")
    jobs = [j for j, on in (item.get("Jobs") or {}).items() if on]
    classes = {c for c, on in (item.get("Classes") or {}).items() if on}
    if jobs and "All" not in jobs:
        tier = 2 if classes == {"Fourth"} else 1 if classes and classes <= {"Third", "Third_Upper", "Third_Baby", "Fourth", "All_Third"} else 0
        rows.append(", ".join(dict.fromkeys(JOBS.get(j, (j,) * 3)[tier] for j in jobs)))
    elif classes == {"Fourth"}:
        rows.append("4th Job classes")
    elif classes and classes <= {"Third", "Third_Upper", "Third_Baby", "Fourth", "All_Third"}:
        rows.append("3rd Job classes and above")
    return [LINE, "^0000CCRequirement:^000000", *rows] if rows else []


def server_combos(db: dict[int, dict]) -> dict[int, list[tuple[list[int], str]]]:
    """item → [(outras peças do conjunto, script)], dos item_combos do servidor (renewal + mods)."""
    aegis = {v["AegisName"].lower(): k for k, v in db.items()}
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    out = collections.defaultdict(list)
    files = sorted(glob.glob(str(APP / "vendor/rathena/db/re/item_combos*.yml"))) + glob.glob(str(STATE / "modbuild/db/item_combos*.yml"))
    files += sorted(glob.glob(str(APP / "patches/*/server/db/item_combos*.yml")))
    for f in files:
        with open(f, encoding="utf-8") as source:
            data = yaml.load(source, loader)
        for entry in (data or {}).get("Body") or []:
            script = str(entry.get("Script") or "")
            for combo in entry.get("Combos") or []:
                ids = [aegis.get(str(a).lower()) for a in combo.get("Combo") or []]
                if script.strip() and all(ids):
                    for k in ids:
                        out[k].append(([i for i in ids if i != k], script))
    return out


def names_from(file: str, key: str, value: str) -> dict:
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    out = {}
    for era in ("pre-re", "re"):
        path = APP / f"vendor/rathena/db/{era}/{file}"
        if path.is_file():
            with open(path, encoding="utf-8") as source:
                for row in (yaml.load(source, loader) or {}).get("Body") or []:
                    if row.get(value):
                        out[str(row[key])] = str(row[value])
    return out


MAX_COMBOS = 12   # item que entra em dezenas de conjuntos (cartas, armas de evento): a descrição mostra os primeiros


def script_descriptions(ids: list[int], db: dict[int, dict], combos: dict, display) -> dict[int, tuple[list[str], int]]:
    """Para cada item: (linhas dos bônus e dos conjuntos, quantos comandos ficaram sem tradução). Uma chamada só ao Node."""
    jobs = []
    for k in ids:
        item = db[k]
        own = [e for p, on in (item.get("Locations") or {}).items() if on for e in EQI.get(p, [])]
        if str(item.get("Script") or "").strip():
            jobs.append({"id": f"{k}", "script": str(item["Script"]), "self": own})
        for n, (others, script) in enumerate(combos.get(k, [])[:MAX_COMBOS]):
            slots = {}
            for piece in [k, *others]:
                for p, on in (db[piece].get("Locations") or {}).items():
                    for e in EQI.get(p, []) if on else ():
                        slots.setdefault(e, display(piece))
            jobs.append({"id": f"{k}:{n}", "script": script, "slots": slots, "setSlots": len(others) + 1, "combo": [display(i) for i in others]})
    if not jobs:
        return {}
    request = {"skills": names_from("skill_db.yml", "Name", "Description"), "mobs": names_from("mob_db.yml", "Id", "Name"),
               "items": {**{str(k): display(k) for k in db}, **{v["AegisName"].upper(): display(k) for k, v in db.items()}}, "jobs": jobs}
    try:
        done = subprocess.run(["node", str(APP / "scripts/script_desc.mjs")], input=json.dumps(request).encode("utf-8"), capture_output=True, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f"aviso: não deu para gerar as descrições pelo script (Node): {getattr(exc, 'stderr', b'').decode('utf-8', 'replace')[:300] or exc}")
        return {}
    out: dict[int, tuple[list[str], int]] = {}
    for row in json.loads(done.stdout.decode("utf-8")):
        k = int(row["id"].split(":")[0])
        lines, skipped = out.get(k, ([], 0))
        if row["lines"]:
            lines = [*lines, *([LINE] if lines else []), *row["lines"]]
        out[k] = (lines, skipped + len(row["skipped"]))
    return out


IRO_STYLE = re.compile(r"^(?:-{4,}|set bonus\s*:.*)$", re.I)


def iro_style(lines: list[str]) -> bool:
    """Descrição escrita como no client iRO ("-----", "Set Bonus:"): o tooltip não acende nem calcula nada nela (#1892)."""
    return any(IRO_STYLE.match(re.sub(r"\^[0-9a-fA-F]{6}", "", x).strip()) for x in lines)


# Condição mal escrita numa descrição que já está no nosso formato (DescPadrao.consertar); a filtragem fina é lá.
BROKEN_LINE = re.compile(r"^(?:if refine to\b|every refine\b|for each refine level,|grade [a-d]\s*:$|when .+'s refine level \+|(?:when )?refine level of .+ \+\d)", re.I)


def plain_lines(lines: list[str]) -> list[str]:
    return [re.sub(r"\^[0-9a-fA-F]{6}", "", x).strip() for x in lines]


def standard_descriptions(texts: dict[int, list[str]], lines_only: set[int], db: dict[int, dict], combos: dict, display, client: dict[int, dict]) -> dict[int, dict]:
    """item → {lines, raw}: a mesma descrição no nosso padrão (patches/editor-itens/DescPadrao.js, uma chamada só ao Node).
    `raw` são as linhas com cara de condição que ele não entendeu e deixou como estavam."""
    if not texts:
        return {}
    def key(name): return re.sub(r"[^a-z0-9]", "", re.sub(r"\s*\[\d+\]\s*$", "", name.lower()))
    def places(k): return [p for p, on in (db[k].get("Locations") or {}).items() if on]
    def iro(k): return (client.get(k) or {}).get("name") or ""
    # A descrição cita as peças pelo nome do iRO; o tooltip procura pelo nome que o jogo mostra.
    names = collections.defaultdict(list)
    for name in (iro, display, lambda k: db[k]["Name"]):
        for k in db:
            n = key(name(k))
            if n and k not in names[n]:
                names[n].append(k)
    items = {k: {"name": display(k), "iro": iro(k), "card": v.get("Type") == "Card" and v.get("SubType") != "Enchant", "locs": places(k)} for k, v in db.items()}
    gear = ("Armor", "Weapon", "Card", "Shadowgear", "Ammo")
    jobs = [{"id": k, "lines": lines, "self": [iro(k), display(k), db[k]["Name"]], "card": db[k].get("Type") == "Card", "slots": db[k].get("Slots", 0),
             "locs": places(k), "near": [i for others, _ in combos.get(k, []) for i in others],
             "only": "linhas" if k in lines_only else "", "gear": db[k].get("Type", "Etc").capitalize() in gear} for k, lines in texts.items()]
    request = {"skills": sorted(set(names_from("skill_db.yml", "Name", "Description").values())), "items": items, "names": names, "jobs": jobs}
    try:
        done = subprocess.run(["node", str(APP / "scripts/desc_padrao.mjs")], input=json.dumps(request).encode("utf-8"), capture_output=True, check=True)
    except (OSError, subprocess.CalledProcessError) as exc:
        print(f"aviso: descrições do iRO ficaram fora do padrão (Node): {getattr(exc, 'stderr', b'').decode('utf-8', 'replace')[:300] or exc}")
        return {}
    return {row["id"]: row for row in json.loads(done.stdout.decode("utf-8"))}


def generated_description(item: dict, bonus: list[str] | None = None) -> list[str]:
    places = [PLACES[p] for p, on in (item.get("Locations") or {}).items() if on and p in PLACES]
    lines = [*bonus, LINE] if bonus else []
    def add(label, value):
        lines.append(f"^0000CC{label}:^000000 {value}")
    kind = item.get("Type", "Etc")
    worn = next((p for p, on in (item.get("Locations") or {}).items() if on), "")
    piece = ("Accessory" if "Accessory" in worn else "Headgear" if worn.startswith("Head_") else "Costume" if worn.startswith("Costume_") else
             "Shield" if worn == "Left_Hand" else worn if worn in ("Garment", "Shoes") else "") if kind == "Armor" else ""
    add("Type", piece or {"Etc": "Miscellaneous", "Petegg": "Pet Egg", "Petarmor": "Pet Equipment", "Delayconsume": "Usable",
                          "Cash": "Usable", "Shadowgear": "Shadow Equipment"}.get(kind.capitalize(), kind.capitalize()))
    if item.get("SubType"):
        add("Class", item["SubType"])
    if kind == "Card":
        add("Compound on", ", ".join(places) or "Any")
    elif places:
        add("Position", ", ".join(places))
    for field, label in (("Attack", "Attack"), ("MagicAttack", "Magic Attack"), ("Defense", "Defense"), ("WeaponLevel", "Weapon Level"),
                         ("ArmorLevel", "Armor Level")):
        if item.get(field):
            add(label, item[field])
    add("Weight", f"{item.get('Weight', 0) / 10:g}")
    return lines + requirement(item)


def clean_text(lines: list[str]) -> list[str]:
    """Descrição de outro servidor: tira os links dele."""
    return [re.sub(r"<ITEM>(.*?)<INFO>.*?</ITEM>", r"\1", x) for x in lines if "<URL>" not in x and "rockragnarok" not in x.lower()]


def plain_name(name: str) -> str:
    previous = None
    while previous != name:
        previous = name
        name = SUFFIX.sub("", PREFIX.sub("", name.strip())).strip()
    return re.sub(r"[^a-z0-9]", "", name.lower())


# ---------------------------------------------------------------- arte local

def sprite_from_icon(icon: Image.Image) -> bytes:
    """SPR 2.0 de um quadro, com o magenta (índice 0) transparente."""
    indexed = icon.convert("RGB").quantize(255)
    palette = (indexed.getpalette() or [])[:765]
    palette += [0] * (765 - len(palette))
    magenta = {i for i in range(255) if palette[i * 3] > 240 and palette[i * 3 + 1] < 16 and palette[i * 3 + 2] > 240}
    pixels = bytes(0 if b in magenta else b + 1 for b in indexed.tobytes())
    table = bytes([255, 0, 255, 0]) + b"".join(bytes(palette[i * 3:i * 3 + 3]) + b"\0" for i in range(255))
    return b"SP\0\2" + struct.pack("<HHHH", 1, 0, icon.width, icon.height) + pixels + table


def bitmap(path: Path, transparent: bool) -> Image.Image:
    rgba = Image.open(path).convert("RGBA")
    base = Image.new("RGB", rgba.size, (255, 0, 255) if transparent else (255, 255, 255))
    alpha = rgba.getchannel("A")
    base.paste(rgba.convert("RGB"), mask=alpha.point(lambda a: 255 if a >= 128 else 0) if transparent else alpha)
    return base


def local_art(write: bool, act: bytes | None) -> set[int]:
    ids = set()
    for png in (OUT / "item-art").glob("*.icon.png"):
        item_id = int(png.name.split(".")[0])
        ids.add(item_id)
        if not write:
            continue
        icon, art = bitmap(png, True), bitmap(png.with_name(f"{item_id}.png"), False)
        for kind, image in (("item", icon), ("collection", art)):
            dest = OUT / f"data/texture/ui/{kind}/ro_{item_id}.bmp"
            dest.parent.mkdir(parents=True, exist_ok=True)
            image.save(dest, "BMP")
        if act:
            dest = OUT / f"data/sprite/item/ro_{item_id}.spr"
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(sprite_from_icon(icon))
            dest.with_suffix(".act").write_bytes(act)
    for png in (OUT / "item-art/cards").glob("*.png"):
        if write:
            dest = OUT / f"data/texture/ui/cardbmp/ro_{png.stem}.bmp"
            dest.parent.mkdir(parents=True, exist_ok=True)
            bitmap(png, False).quantize(256).save(dest, "BMP")
    return ids


# ---------------------------------------------------------------- saída

def quote(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("\r", "").replace("\n", " ") + '"'


def lua_entry(key: int, e: dict) -> str:
    def rows(x): return "{ " + ", ".join(map(quote, x)) + " }"
    out = (f"tbl[{key}] = {{ unidentifiedDisplayName = {quote(e['uname'])}, unidentifiedResourceName = {quote(e['ures'])}, "
           f"unidentifiedDescriptionName = {rows(e['udesc'])}, identifiedDisplayName = {quote(e['name'])}, "
           f"identifiedResourceName = {quote(e['res'])}, identifiedDescriptionName = {rows(e['desc'])}, "
           f"slotCount = {e['slots']}, ClassNum = {e['cls']}")
    if e.get("costume"): out += ", costume = true"
    for field, name in (("effect", "EffectID"), ("package", "PackageID")):
        if e.get(field) is not None: out += f", {name} = {e[field]}"
    return out + " }"


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--check", action="store_true", help="só mostra o relatório, sem gerar nada")
    parser.add_argument("--list", action="store_true", help="no relatório, lista item por item")
    args = parser.parse_args()

    grf_paths, client_table = client_setup()
    grfs = [Grf(p) for p in grf_paths]
    names = set().union(*(g.files for g in grfs))
    served = STATE / "assets/data"
    ours = {p.name.lower() for p in (OUT / "data").rglob("ro_*")}
    for f in served.rglob("*") if served.is_dir() else ():
        if f.is_file() and f.name.lower() not in ours:
            rel = "/".join(korean(part) for part in f.relative_to(STATE / "assets").parts)
            names.add(rel.lower())

    def icon(res): return bool(res) and f"{UI}item/{res}.bmp".lower() in names
    def art(res): return bool(res) and f"{UI}collection/{res}.bmp".lower() in names
    def ground(res): return bool(res) and f"{DROP}{res}.spr".lower() in names
    def complete(res): return icon(res) and art(res) and ground(res)

    def legacy(file):
        out = {}
        for g in grfs:
            if file in g.files:
                for k, v in hash_table(g.read(file) or b"").items():
                    out.setdefault(k, v)
        return out

    db = server_items()
    manual_path = OUT / "item-art/overrides.json"
    manual = json.loads(manual_path.read_text(encoding="utf-8")) if manual_path.is_file() else {}
    config = (STATE / "assets/Config.local.js").read_text(encoding="utf-8")
    order = [Path(x).name for x in re.findall(r"'([^']+)'", re.search(r"customItemInfo: \[(.*?)\]", config).group(1))]
    # Mod desligado no disabled.txt não conta como fonte mesmo antes de o app remontar os assets (épico 50: o
    # cash-shop-extended saiu e os itens dele passam a vir de patches/caixas/itemInfo-loja.lua, abaixo).
    disabled = STATE / "mods/disabled.txt"
    off = {l.strip() for l in disabled.read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")} if disabled.is_file() else set()
    order = [f for f in order if not (f.startswith("itemInfo-") and re.sub(r"\.\d+$", "", f[len("itemInfo-"):-len(".lua")]) in off)]  # "itemInfo-<mod>.2.lua" também
    shown: dict[int, dict] = {}     # o que o jogo mostra hoje (sem contar os nossos complementos)
    mods: set[int] = set()          # definido por mod: não é nosso para consertar
    complement: dict[int, dict] = {}
    client: dict[int, dict] = {}    # a tabela do próprio client, mesmo dos itens que a tradução cadastra
    for file in order:
        if not (STATE / 'assets/System' / file).is_file(): continue
        path = STATE / "assets/System" / file
        if file == "itemInfo.lua":  # o da tradução instalada, para poder gerar antes de reiniciar o app
            path = DATA / "runtime/vendor/ROenglishRE/Translation/Renewal/SystemEN/LuaFiles514/itemInfo.lua"
        if file == "itemInfo_client.lub" and client_table:  # idem: a do client escolhido agora
            path = client_table
        table = load_items(path)
        if file == "itemInfo_client.lub":
            client = table
        for k, v in table.items():
            if file in OURS:
                complement.setdefault(k, v)
            elif k not in shown:
                shown[k] = v
                if file not in ("itemInfo.lua", "itemInfo_client.lub"):
                    mods.add(k)
    # Compilado no client com ícone e descrição: nenhuma tabela Lua cadastra, e gerar uma linha nossa passaria por
    # cima dele (as caixas e os Cartões de EXP viraram a caixa azul genérica, #924). Fica como está, igual a um mod,
    # a não ser que haja uma correção manual do editor de itens para ele (essa vence e parte do compilado).
    compiled = compiled_items()
    for k, e in compiled.items():
        if k not in shown and icon(e["res"]) and described(e):
            if str(k) in manual:
                shown[k] = e
                continue
            shown[k] = e
            mods.add(k)

    cards = {k for k, v in db.items() if v.get("Type") == "Card" and v.get("SubType") != "Enchant"}
    extra_illust = {}
    album = json.loads((APP / "patches/album/card_illust_extra.json").read_text(encoding="utf-8"))
    for group in ("manual", "auto"):
        extra_illust.update({int(k): v for k, v in album[group].items()})
    illust = legacy("data/num2cardillustnametable.txt")
    own_table = OUT / "data/num2cardillustnametable.txt"
    current_illust = {**(hash_table(own_table.read_bytes()) if args.check and own_table.is_file() else illust), **extra_illust}
    def has_illust(name): return bool(name) and name != "sorry" and (f"{UI}cardbmp/{name}.bmp".lower() in names or
                                                 (OUT / f"data/texture/ui/cardbmp/{name}.bmp").is_file())

    # ------- relatório
    problems: dict[int, list[str]] = {}
    own = local_art(False, None)
    for k in db:
        e = complement.get(k) if args.check and k not in mods and k in complement else shown.get(k)
        p = []
        if not e: p.append("cadastro")
        else:
            if not icon(e["res"]) and not (e["res"].startswith("ro_") and k in own): p.append("ícone")
            if not described(e): p.append("descrição")
        if k in cards and not has_illust(current_illust.get(k)): p.append("ilustração")
        if p: problems[k] = p
    print(f"{len(db)} itens no servidor, {len(problems)} com algo faltando:")
    for kind, n in collections.Counter(x for p in problems.values() for x in p).most_common():
        print(f"  {n:6} sem {kind}")
    if args.list:
        for k, p in sorted(problems.items()):
            print(f"  {k} {db[k]['Name']}: {', '.join(p)}")
    if args.check:
        return 0

    # ------- fontes
    other = load_items(ROCK) if ROCK.is_file() else {}
    # Tabelas de mods que viraram nativos (o mod foi desligado): valem antes da RockMMO.
    for native in (APP / "patches/caixas/itemInfo-loja.lua", APP / "patches/arpg/itemInfo-arpg.lua"):
        if native.is_file():
            other = {**other, **load_items(native)}
    old_res = legacy("data/idnum2itemresnametable.txt")
    by_name = collections.defaultdict(list)
    by_script = collections.defaultdict(list)
    combos = server_combos(db)
    def effect(k):
        """Dois itens só são "o mesmo efeito" se a descrição inteira de um serve ao outro: mesmo script, mesma ficha, mesmos
        requisitos, e nenhum dos dois em conjunto (o texto do gêmeo citaria as peças e a classe DELE: o 490909, do Meister,
        saía com o conjunto e a classe do anel de Shinkiro, #920)."""
        item = db[k]
        if not item.get("Script") or k in combos:
            return None
        return (item.get("Type"), item["Script"], item.get("Attack"), item.get("Defense"), item.get("Weight"), item.get("EquipLevelMin"),
                json.dumps([item.get("Jobs"), item.get("Classes"), item.get("Locations"), item.get("SubType")], sort_keys=True))
    for k, e in shown.items():
        if k in db:
            if icon(e["res"]):
                by_name[plain_name(db[k]["Name"])].append(k)
            if described(e) and effect(k):
                by_script[effect(k)].append(k)

    act = None
    for g in reversed(grfs):
        for res in ("빨간포션", "사과", "젤로피"):
            if f"{DROP}{res}.act" in g.files:
                act = act or g.read(f"{DROP}{res}.act")
    own = local_art(True, act)
    if own and not act:
        print("aviso: nenhum .act de item legível; as artes locais ficam sem sprite de chão")

    def slot(item):
        kind = item.get("Type", "Etc").capitalize()
        return kind if kind not in ("Armor", "Weapon") else next((p for p in item.get("Locations") or {} if p in GENERIC), kind)

    used = collections.Counter()
    hats, robes = look_names(grfs)
    extras = json.loads(EXTRAS.read_text(encoding="utf-8")) if EXTRAS.is_file() else {}
    other_art = {int(k): v[0] for k, v in extras.get("itens", {}).items()}
    for table, field in ((hats, "chapeus"), (robes, "capas")):
        for view, v in extras.get(field, {}).items():
            table.setdefault(int(view), v[0])
    generic = set(GENERIC.values())
    linked = json.loads(LINKED.read_text(encoding="utf-8")) if LINKED.is_file() else {}
    def look(item):
        """Nome do desenho que o item usa no personagem, se ele também existir como ícone."""
        places = [p for p, on in (item.get("Locations") or {}).items() if on]
        table = hats if any("Head" in p for p in places) else robes if any("Garment" in p for p in places) else {}
        name = table.get(item.get("View"), "")
        return "" if name in generic else name
    def resource(k, current):
        item = db[k]
        options = [("artes locais", f"ro_{k}" if k in own else "")]
        if current: options.append(("já cadastrada", current["res"]))
        if k in client: options.append(("tabela do client", client[k]["res"]))
        if k in other: options.append(("RockMMO", other[k]["res"]))
        options.append(("tabela antiga", old_res.get(k, "")))
        twins = [t for t in by_name.get(plain_name(item["Name"]), []) if slot(db[t]) == slot(item)]
        options += [("item de mesmo nome", shown[t]["res"]) for t in twins[:3]]
        options.append(("parecido com o nome", item["AegisName"]))
        if other_art.get(k) not in generic: options.append(("outro servidor (extras.grf)", other_art.get(k, "")))
        options += [("mesmo visual no personagem", look(item)), ("ligação conferida (extras/icones.json)", linked.get(str(k), ""))]
        for why, res in options:
            if res and (complete(res) or why == "artes locais"):
                used[why] += 1
                return res
        for why, res in options:
            if icon(res):
                used[why] += 1
                return res
        used["ícone genérico do tipo"] += 1
        kind = item.get("Type", "Etc").capitalize()
        # Carta primeiro: o lugar dela é onde se encaixa, não o que ela é (carta de acessório saía com desenho de anel, #1672).
        for key in ("Card",) if kind == "Card" else (item.get("SubType"), *(item.get("Locations") or {}), kind):
            if key in GENERIC:
                return GENERIC[key]
        return GENERIC["Etc"]

    told = collections.Counter()
    pending: list[int] = []   # descrição gerada do Script e dos combos: sai de uma chamada só, depois do laço (#920)
    borrowed_text: dict[int, list[str]] = {}   # texto de outro servidor (RockMMO): os bônus e conjuntos de lá podem não ser os daqui
    def description(k, current):
        item = db[k]
        if str(k) in manual and manual[str(k)].get("description"):
            return [line for line in manual[str(k)]["description"].splitlines() if line.strip()]
        if described(current): return current["desc"]
        # Outro servidor pode usar o mesmo ID para outro item (lá o 490909 é um anel de Shinkiro; aqui, do Meister):
        # o texto de lá só vale quando o nome é o mesmo.
        if k in other and described(other[k]) and plain_name(other[k]["name"]) in (plain_name(item["Name"]), plain_name((current or {}).get("name") or "")):
            text = clean_text(other[k]["desc"])
            if text:
                borrowed_text[k] = text
                return text
        twins = by_script.get(effect(k)) if effect(k) else None
        if twins:
            told["item com o mesmo efeito"] += 1
            return shown[twins[0]]["desc"]
        pending.append(k)
        return generated_description(item)

    # ------- tabelas
    keep = {int(k): v for k, v in json.loads(KEEP_ART.read_text(encoding="utf-8")).items()} if KEEP_ART.is_file() else {}
    fix, missing = {}, {}
    for k, item in sorted(db.items()):
        e = shown.get(k)
        if k in mods:
            continue
        if e is not None and icon(keep.get(k)) and k not in own:
            fix[k] = {**e, "res": keep[k], "ures": e["ures"] if icon(e["ures"]) else keep[k], "desc": description(k, e)}
            continue
        # A tabela do iRO traz alguns itens com o visual ou os slots zerados, ou com o nome em coreano: vale o do servidor (#1665).
        if e is not None and e is client.get(k):
            right = {**e, "cls": e["cls"] or item.get("View") or 0, "slots": max(int(e["slots"]), item.get("Slots", 0)),
                     "name": item["Name"] if re.search("[가-힣]", e["name"]) and not re.search("[가-힣]", item["Name"]) else e["name"]}
            if right != e and icon(e["res"]) and described(e) and k not in own and str(k) not in manual:
                fix[k] = right
                continue
            e = right
        if e and icon(e["res"]) and described(e) and k not in own and str(k) not in manual:
            continue
        res, desc = resource(k, e), description(k, e)
        if e:
            fix[k] = {**e, "name": manual.get(str(k), {}).get("name") or e["name"], "res": res,
                      "ures": e["ures"] if icon(e["ures"]) else res, "desc": desc}
            continue
        name = manual.get(str(k), {}).get("name") or (item["Name"] if item["Name"] != "(null)" else item["AegisName"])
        cls = item.get("View") or (WEAPON_CLASS.get(item.get("SubType"), 0) if item.get("Type") == "Weapon" else 0)
        missing[k] = {"name": name, "uname": name, "res": res, "ures": res, "desc": desc, "udesc": desc, "slots": item.get("Slots", 0),
                      "cls": cls, "costume": any(p.startswith("Costume") for p in item.get("Locations") or {}), "effect": None, "package": None}
    def display(k):
        e = shown.get(k) or fix.get(k) or missing.get(k)
        name = (e or {}).get("name") or db[k]["Name"]
        return re.sub(r"\s*\[\d+\]$", "", name)
    scripted = script_descriptions([*pending, *borrowed_text], db, combos, display)
    partial = []
    # Texto do RockMMO: fica só a frase de apresentação; bônus e conjuntos saem do script DESTE servidor, quando ele foi
    # traduzido inteiro (lá o 490910 fala de "Light Power Harp"; aqui o conjunto é com o Dim Glacier Violin).
    for k, text in borrowed_text.items():
        lines, skipped = scripted.get(k, ([], 0))
        if not lines:
            told["RockMMO"] += 1
            continue
        if skipped:
            partial.append(k)
        told["RockMMO (só a apresentação; bônus do script daqui)"] += 1
        cut = text.index(LINE) if LINE in text else 0
        flavor = [x for x in text[:cut] if x.strip()]
        if any(re.search(r"[+\-]\s?\d|\d\s?%", re.sub(r"\^[0-9a-fA-F]{6}", "", x)) for x in flavor):
            flavor = []
        table = fix if k in fix else missing
        table[k]["desc"] = [*flavor, *([LINE] if flavor else []), *generated_description(db[k], lines)]
        if k in missing:
            table[k]["udesc"] = table[k]["desc"]
    for k in pending:
        lines, skipped = scripted.get(k, ([], 0))
        has_script = bool(str(db[k].get("Script") or "").strip())
        told["gerada do script e dos conjuntos" if lines and not skipped else "gerada do script, com partes sem tradução" if lines else
             "só a ficha (script sem tradução)" if has_script else "só a ficha (item sem script)"] += 1
        if skipped or (has_script and not lines):
            partial.append(k)
        table = fix if k in fix else missing
        table[k]["desc"] = generated_description(db[k], lines)
        if k in missing:
            table[k]["udesc"] = table[k]["desc"]
    # ------- descrição no estilo do iRO → nosso padrão (#1892): por último, para pegar também as que vieram de outro item
    texts = {k: e["desc"] for k, e in shown.items() if k in db and k not in mods}
    texts.update({k: t[k]["desc"] for t in (fix, missing) for k in t})
    # o iRO tem também um formato mais antigo, sem separador nenhum (só linha em branco)
    styled = {k: d for k, d in texts.items() if iro_style(d) or (k in client and d == client[k]["desc"] and not any(re.match("_{4}", x) for x in plain_lines(d)))}
    broken = {k: d for k, d in texts.items() if k not in styled and any(BROKEN_LINE.match(x) for x in plain_lines(d))}
    standard = standard_descriptions({**styled, **broken}, set(broken), db, combos, display, client)
    standard = {k: row for k, row in standard.items() if row["lines"] != texts[k]}
    for k, row in standard.items():
        if k in missing:
            missing[k]["desc"] = missing[k]["udesc"] = row["lines"]
        else:
            fix[k] = {**(fix.get(k) or shown[k]), "desc": row["lines"]}
    system = OUT / "System"
    system.mkdir(parents=True, exist_ok=True)
    note = "-- Gerado por scripts/item_catalog.py (#268). Não edite: rode o script de novo.\ntbl = {}\n"
    for file, table in (("itemInfo_fix.lua", fix), ("itemInfo_server.lua", missing)):
        (system / file).write_text(note + "\n".join(lua_entry(k, e) for k, e in table.items()) + "\n", encoding="utf-8", newline="\n")

    # ------- ilustrações
    good = collections.defaultdict(list)
    for k in cards:
        pic = extra_illust.get(k) or illust.get(k)
        if has_illust(pic):
            good[plain_name(db[k]["Name"])].append(pic)
            good[plain_name(re.sub(r"_?card_?", " ", db[k]["AegisName"], flags=re.I))].append(pic)
    cardbmp = {n[len(UI) + 8:-4] for n in names if n.startswith(f"{UI}cardbmp/".lower()) and n.endswith(".bmp")}
    squeezed = {re.sub(r"[^a-z0-9가-힣]", "", n): n for n in cardbmp}
    table, lost, borrowed = dict(illust), [], []
    sealed_twin = {}
    by_hand = {int(k): v for k, v in json.loads(EXTRA_CARDS.read_text(encoding="utf-8")).items()} if EXTRA_CARDS.is_file() else {}
    for k in sorted(cards):
        pic = f"ro_{k}" if (OUT / f"item-art/cards/{k}.png").is_file() else extra_illust.get(k) or illust.get(k)
        if db[k]["Name"].startswith("Sealed") and has_illust(pic):
            sealed_twin.setdefault(plain_name(VARIANT.sub("", db[k]["Name"])), pic)
    for k in sorted(cards):
        if compiled.get(k, {}).get("illust"):  # carta nossa (dungeons): a ilustração vem compilada, e a tabela passaria por cima
            table.pop(k, None)
            continue
        if (OUT / f"data/texture/ui/cardbmp/ro_{k}.bmp").is_file():
            table[k] = f"ro_{k}"
            continue
        if has_illust(extra_illust.get(k) or illust.get(k)):
            continue
        if has_illust(by_hand.get(k)):
            table[k] = by_hand[k]
            continue
        item = db[k]
        # 4540 e 311440 são a mesma carta selada; a arte da carta comum também serve à selada.
        guesses = [item["AegisName"], item["Name"], re.sub(r"^(SLD|S|Sealed)_", "", item["AegisName"]), re.sub(r"_J$", "", item["AegisName"]),
                   VARIANT.sub("", item["Name"]), VARIANT.sub("", item["AegisName"])]
        pic = next((squeezed[q] for q in (re.sub(r"[^a-z0-9]", "", g.lower()) for g in guesses) if q in squeezed), None)
        if not pic:
            keys = [plain_name(item["Name"]), plain_name(VARIANT.sub("", item["Name"])), plain_name(re.sub(r"^SLD_|_J$|_?card_?", " ", item["AegisName"], flags=re.I))]
            pic = next((good[q][0] for q in keys if q and good.get(q)), None)
        if item["Name"].startswith("Sealed"):  # a selada tem arte própria (sépia): a do GRF, ou a da gêmea (4540 e 311440)
            twin = sealed_twin.get(plain_name(VARIANT.sub("", item["Name"])))
            pic = next((x for x in (f"봉인된{pic}", twin) if has_illust(x)), pic)
        if pic:
            table[k] = pic
            if pic.lower() not in squeezed.values() or VARIANT.sub("", item["Name"]) != item["Name"]: borrowed.append(k)
        else:
            lost.append(k)
            if "Card" in item["Name"]: table[k] = "sorry"  # a ilustração oficial de "ainda sem arte"
    own_table.parent.mkdir(parents=True, exist_ok=True)
    own_table.write_bytes("".join(f"{k}#{v}#\r\n" for k, v in sorted(table.items())).encode("cp949", "replace"))

    effects = effect_tables(grfs, names)
    for file in ("hateffectinfo.lub", "footprinteffectinfo.lub"):
        dest = OUT / EFFECT_DIR / file
        if file in effects:
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(effects[file][0])
        else:
            dest.unlink(missing_ok=True)

    print(f"\ngerado: {len(fix)} consertados, {len(missing)} cadastrados, {len(cards) - len(lost)}/{len(cards)} cartas com ilustração")
    print("  arte:", dict(used))
    print("  descrição:", dict(told))
    print(f"  descrições do iRO passadas para o nosso padrão: {len(standard)}")
    if args.list:
        for k, row in sorted(standard.items()):
            for line in row["raw"] if db[k].get("Type") in ("Armor", "Weapon", "Card", "ShadowGear") else ():
                print(f"    {k} condição que o tooltip não entende: {line}")
    print("  efeitos de costume acrescentados:", {file: added for file, (_, added) in effects.items()})
    if partial and args.list:
        print("  descrição incompleta (o script tem comandos sem tradução):", ", ".join(map(str, partial)))
    if borrowed and args.list:
        print("  cartas com a ilustração da carta original:", ", ".join(map(str, borrowed)))
    if lost:
        print("  cartas ainda sem ilustração:", ", ".join(f"{k} {db[k]['Name']}" for k in lost if "Card" in db[k]["Name"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
