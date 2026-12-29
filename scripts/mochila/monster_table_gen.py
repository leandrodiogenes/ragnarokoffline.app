"""Gera patches/MonsterTableExtra.json: sprite dos monstros que o MonsterTable.js do client não tem (#1043).

    py -3 scripts/mochila/monster_table_gen.py            grava o JSON
    py -3 scripts/mochila/monster_table_gen.py --check    só confere (sai com erro se o JSON estiver desatualizado)

Monstro sem linha no MonsterTable.js aparece como escorpião (ActorResourcePaths cai no 1001). Os nomes certos estão nas
tabelas npcidentity.lub + jobname.lub dos GRFs do jogo. Rodar de novo quando o rAthena, os GRFs ou os mods mudarem.

- Monstros: db/re/mob_db*.yml do vendor/rathena, patches/*/server/db/mob_db*.yml e os mods ligados.
- GRFs: os do state/asset-config/DATA.INI. O nome vem do GRF com a tabela maior (o mais novo) e só entra com .spr E .act.
- A base é o MonsterTable.js do commit fixado do roBrowser (git show), não o arquivo já com patches.
O resultado é versionado e posto no client pelo monstros.py.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RATHENA = ROOT / 'vendor/rathena'
OUT = ROOT / 'patches/MonsterTableExtra.json'
STATE = Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok')) / 'dados/state'
TABLE = 'src/DB/Monsters/MonsterTable.js'
SPRITES = 'data\\sprite\\몬스터\\'
LUA = 'data\\luafiles514\\lua files\\datainfo\\'
# Sem nome nem sprite em nenhum GRF: usa o sprite de outro ID (as versões _MJ usam o do monstro comum)
SAME_AS = {20507: 20616, 20508: 20617}

sys.path[:0] = [str(RATHENA / 'tools/world_sync'), str(RATHENA / 'tools/regional_items')]
import luadata  # noqa: E402
from grf_reader import GRF  # noqa: E402

ENTRY = re.compile(r"^\s*(\d+):\s*'", re.M)


def client_ids() -> set[int]:
    pin = re.search(r'^roBrowserLegacy\s+\S+\s+(\w+)', (ROOT / 'config/VENDOR_PINS').read_text(encoding='utf-8'), re.M)[1]
    js = subprocess.run(['git', '-C', str(ROOT / 'vendor/roBrowserLegacy'), 'show', f'{pin}:{TABLE}'],
                        capture_output=True, check=True).stdout.decode('utf-8')
    return {int(i) for i in ENTRY.findall(js)}


def server_mobs() -> dict[int, str]:
    files = sorted((RATHENA / 'db/re').glob('mob_db*.yml')) + sorted(ROOT.glob('patches/*/server/db/mob_db*.yml'))
    enabled = STATE / 'mods/enabled.txt'
    for mod in enabled.read_text(encoding='utf-8').split() if enabled.exists() else []:
        files += sorted((STATE / 'mods' / mod).glob('db/**/mob_db*.yml'))
    mobs = {}
    for f in files:
        cur = None
        for line in f.read_text(encoding='utf-8', errors='replace').splitlines():
            if m := re.match(r'\s*- Id: (\d+)', line):
                cur = int(m[1])
                mobs.setdefault(cur, '?')
            elif cur and (m := re.match(r'\s+Name: (.+)', line)):
                mobs[cur] = m[1].strip().strip('"')
    return mobs


def grf_names():
    ini = (STATE / 'asset-config/DATA.INI').read_text(encoding='utf-8')
    files, tables = set(), []
    for path in re.findall(r'^\d+=(.+)$', ini, re.M):
        path = path.strip().removeprefix('\\\\?\\')
        grf = GRF(path)
        files.update(k.lower() for k in grf.index)
        env = {}
        for name in ('npcidentity.lub', 'jobname.lub'):
            if LUA + name in grf.index:
                luadata._run(luadata._load(grf.read(LUA + name), 'cp949'), env)
        names = {k: v for k, v in (env.get('JobNameTable') or {}).items() if isinstance(k, int) and isinstance(v, str)}
        if names:
            tables.append(names)
    return files, sorted(tables, key=len, reverse=True)


def main() -> int:
    have, mobs = client_ids(), server_mobs()
    files, tables = grf_names()

    def sprite(mob):
        for t in tables:
            n = t.get(mob, '').lower()
            if n and SPRITES + n + '.spr' in files and SPRITES + n + '.act' in files:
                return t[mob]
        return None

    extra, missing = {}, []
    for mob in sorted(set(mobs) - have):
        name = sprite(mob) or sprite(SAME_AS.get(mob, 0))
        if name and name.isascii() and "'" not in name and '\\' not in name:
            extra[mob] = name
        else:
            missing.append(mob)
    text = json.dumps(extra, indent='\t') + '\n'
    print(f'{len(mobs)} monstros no servidor, {len(extra)} completados, {len(missing)} sem sprite')
    for mob in missing:
        print(f'  sem sprite: {mob} {mobs[mob]}')
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding='utf-8') != text:
            print('MonsterTableExtra.json desatualizado: rode sem --check')
            return 1
        return 0
    OUT.write_text(text, encoding='utf-8', newline='\n')
    return 0


if __name__ == '__main__':
    sys.exit(main())
