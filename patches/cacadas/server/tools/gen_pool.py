"""Gera npc/cacadas_pool.txt a partir do mob-index.tsv do app.

Uso (de qualquer pasta):
    python tools/gen_pool.py [caminho/do/mob-index.tsv]

O mob-index.tsv vem do mod oficial navigation-server-monsters e lista os
spawns REAIS do rAthena fixado (com os mods do app aplicados) e o nível/MVP de
cada monstro. Daqui sai, por mapa de campo/caverna, a lista de monstros que
podem virar alvo de caçada.

Regras (o que fica de fora):
  - só scripts carregados na era renewal e só campos/cavernas
    (npc/re/mobs/fields|dungeons, alguns mapas soltos de campo e o
    npc/re/world_sync/spawns.txt menos quest/PvP/evento/interiores: MAP_SKIP);
  - MVPs, spawns com nome/nível trocado (eventos, variações) e monstros raros
    no mapa (menos de MIN_AMOUNT no total daquele mapa);
  - spawns que renascem devagar (mais de MAX_DELAY ms no rAthena, ex.: os 3 de
    cada monstro do bl_depth2 voltam em 30-40 min): a caçada pede no mínimo 5
    abates e não daria para terminar (#1038). O tempo vem do npc/ do
    vendor/rathena (o mob-index não traz); spawn de mod fora dele conta como rápido;
  - mapas com menos de MIN_MAP_TOTAL monstros no total.
O NPC ainda descarta, ao carregar, monstros que não dão EXP (plantas etc.)
e mapas que o servidor não carregou (getmapusers < 0).

Saída: uma function F_CC_Pool que preenche os arrays globais temporários
  $@cc_pmap$[]  nome do mapa
  $@cc_pmin[]   menor nível dos monstros do mapa
  $@cc_pmax[]   maior nível
  $@cc_ptot[]   total de monstros do mapa (soma dos spawns)
  $@cc_pmob$[]  "id:qtd,id:qtd,..." (ordenado por qtd, maior primeiro)
"""
from collections import defaultdict
import os
from pathlib import Path
import re
import sys

RATHENA = Path(__file__).resolve().parents[4] / "vendor" / "rathena"
DEFAULT_INDEX = Path(os.environ.get("RAGNAROK_RAIZ", "J:/Games/Ragnarok"), "app/resources/payload/mods/navigation-server-monsters/mob-index.tsv")
OUT = Path(__file__).resolve().parent.parent / "npc" / "cacadas_pool.txt"
ERA = "renewal"
FILE_OK = re.compile(r"^npc/re/mobs/(fields|dungeons)/|^npc/re/custom/lasagna/|^npc/re/mobs/(tra_fild_123|verus|int_land)\.txt$"
                     r"|^npc/re/world_sync/spawns\.txt$")
# world_sync copia os spawns das tabelas oficiais: inclui mapas de quest, teste de
# classe, PvP, evento e interiores. Esses ficam fora (#193).
MAP_SKIP = re.compile(r"^(que_|job_|job\d|pvp_|bossnia|evt_|iz_ac01|iz_dun0\dt|jor_que|mosk_que|ch1_que|new_\d"
                      r"|sec_in|prt_cas|jawaii|ver_tunn|ygg_roots|alb_ship|tur_dun05)|_in\d*$")
MIN_AMOUNT = 3      # monstro com menos que isso no mapa = raro/chefe local
MIN_MAP_TOTAL = 15  # mapa quase vazio não serve pra caçada
MAX_MOBS_PER_MAP = 16
MAX_DELAY = 600000  # renasce em mais de 10 min = fora (#1038)
SPAWN_RX = re.compile(r"^([A-Za-z0-9_@-]+),\d+,\d+(?:,\d+,\d+)?	(?:boss_)?monster	[^	]*	([A-Za-z0-9_]+),(\d+)(?:,(\d+))?")
CHUNK = 40


def load_delays(aegis):
    """(arquivo, mapa, id, qtd) -> lista de tempos de renascimento, na ordem do arquivo."""
    delays, cache = defaultdict(list), set()
    def read(rel):
        if rel in cache:
            return
        cache.add(rel)
        f = RATHENA / rel
        if not f.is_file():
            return
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            m = SPAWN_RX.match(line)
            if not m:
                continue
            who = m.group(2)
            mid = int(who) if who.isdigit() else aegis.get(who)
            delays[(rel, m.group(1), mid, int(m.group(3)))].append(int(m.group(4) or 0))
    return delays, read


def main():
    index = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_INDEX
    loaded, mobs, aegis = set(), {}, {}
    spawns = defaultdict(lambda: defaultdict(int))  # map -> mob id -> amount
    current = None
    slow = defaultdict(int)  # map -> monstros descartados por renascer devagar
    delays, read_delays = load_delays(aegis)
    renamed = defaultdict(int)
    mvp_spawns = defaultdict(lambda: defaultdict(int))  # mvp id -> map -> amount
    for raw in index.read_text(encoding="utf-8").splitlines():
        if not raw or raw.startswith("#"):
            continue
        f = raw.split("\t")
        kind = f[0]
        if kind == "load" and f[1] == ERA:
            loaded.add(f[2])
        elif kind == "mob" and f[1] == ERA:
            mid = int(f[2])
            mobs[mid] = {"level": int(f[4]), "mvp": f[9] == "1", "name": f[10] if len(f) > 10 else f[3]}
            aegis[f[3]] = mid
        elif kind == "file":
            current = f[1]
        elif kind == "spawn":
            if current not in loaded:
                continue
            mapname, who, amount = f[1], f[2], int(f[3])
            level = int(f[4]) if len(f) > 4 and f[4] else 0
            name = f[5] if len(f) > 5 else ""
            mid = int(who) if who.isdigit() else aegis.get(who)
            # MVPs ficam fora do pool de caça, mas guardamos ONDE nascem (Painel
            # Admin: "Onde nasce" e chefe final). Qualquer script carregado.
            if mid and mid in mobs and mobs[mid]["mvp"] and not level:
                mvp_spawns[mid][mapname] += amount
                continue
            if not FILE_OK.search(current or "") or MAP_SKIP.search(mapname):
                continue
            if not mid or mid not in mobs or mobs[mid]["mvp"]:
                continue
            if level or (name and name.casefold() != mobs[mid]["name"].casefold() and name != "--ja--"):
                renamed[(name, mobs[mid]["name"])] += 1
                continue  # variação de evento / nível ou nome trocado
            read_delays(current)
            dl = delays.get((current, mapname, mid, amount))
            if dl and dl.pop(0) > MAX_DELAY:
                slow[mapname] += amount
                continue  # renasce devagar: não dá para terminar a caçada (#1038)
            spawns[mapname][mid] += amount

    rows = []
    for mapname in sorted(spawns):
        entries = sorted(((a, m) for m, a in spawns[mapname].items() if a >= MIN_AMOUNT), reverse=True)
        entries = entries[:MAX_MOBS_PER_MAP]
        total = sum(a for a, _ in entries)
        if not entries or total < MIN_MAP_TOTAL:
            continue
        levels = [mobs[m]["level"] for _, m in entries]
        rows.append((mapname, min(levels), max(levels), total, ",".join(f"{m}:{a}" for a, m in entries)))

    out = [
        "// GERADO por tools/gen_pool.py a partir do mob-index.tsv -- NAO EDITAR A MAO.",
        f"// {len(rows)} mapas. Regenere quando o rAthena/mods mudarem os spawns.",
        "function\tscript\tF_CC_Pool\t{",
        "\tdeletearray $@cc_pmap$;",
        "\tdeletearray $@cc_pmin;",
        "\tdeletearray $@cc_pmax;",
        "\tdeletearray $@cc_ptot;",
        "\tdeletearray $@cc_pmob$;",
    ]
    for start in range(0, len(rows), CHUNK):
        part = rows[start:start + CHUNK]
        out.append(f"\tsetarray $@cc_pmap$[{start}], " + ", ".join(f'"{r[0]}"' for r in part) + ";")
        out.append(f"\tsetarray $@cc_pmin[{start}], " + ", ".join(str(r[1]) for r in part) + ";")
        out.append(f"\tsetarray $@cc_pmax[{start}], " + ", ".join(str(r[2]) for r in part) + ";")
        out.append(f"\tsetarray $@cc_ptot[{start}], " + ", ".join(str(r[3]) for r in part) + ";")
        out.append(f"\tsetarray $@cc_pmob$[{start}], " + ", ".join(f'"{r[4]}"' for r in part) + ";")
    # MVPs da era (para o filtro "Só MVPs" do Painel Admin): $@cc_mvp[]
    mvps = sorted(m for m, info in mobs.items() if info["mvp"])
    out.append("\tdeletearray $@cc_mvp;")
    out.append("\tdeletearray $@cc_mvpsp$;")
    # $@cc_mvpsp$[i] = onde o MVP $@cc_mvp[i] nasce: "mapa:qtd,mapa:qtd" ("" = só invocado/evento)
    sp = [",".join(f"{mp}:{a}" for mp, a in sorted(mvp_spawns[m].items(), key=lambda kv: -kv[1])) for m in mvps]
    for start in range(0, len(mvps), CHUNK):
        out.append(f"\tsetarray $@cc_mvp[{start}], " + ", ".join(str(m) for m in mvps[start:start + CHUNK]) + ";")
        out.append(f"\tsetarray $@cc_mvpsp$[{start}], " + ", ".join(f'"{x}"' for x in sp[start:start + CHUNK]) + ";")
    print(f"{len(mvps)} MVPs, {sum(1 for x in sp if x)} nascem em algum mapa")
    out += ["\treturn;", "}", ""]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(out), encoding="utf-8", newline="\n")
    print(f"{len(rows)} mapas -> {OUT}")
    print("monstros descartados por renascer devagar:", sum(slow.values()), "em", len(slow), "mapas:",
          ", ".join(sorted(slow)))
    print("spawns descartados por nome/nivel trocado:", sum(renamed.values()), sorted(renamed.items(), key=lambda kv: -kv[1])[:15])


if __name__ == "__main__":
    main()
