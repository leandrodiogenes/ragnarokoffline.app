"""Mapas nativos no servidor: cada patches/mapas/<mapa>/ entra na tabela base do rAthena.

    python apply-mapas-server.py <raiz-do-app> <checkout-do-rathena>

O app monta db/import/map_cache.dat a cada start só com os mapas dos mods (stack/src/mapcache.rs).
Um mapa nativo vai para as tabelas base, que o import não apaga:
  - db/re/map_cache.dat   a grade do mapa (.gat, com a água do .rsw), no formato do mapcache.cpp
  - db/map_index.txt      o nome, sem índice (o rAthena continua a numeração)
  - conf/maps_athena.conf "map: <mapa>"
patches/mapas/cidades_normais.dat (#1750): o chão das cidades sem a decoração de Natal, igual ao do client; gerado por scripts/cidades-normais.py.
Uma pasta de mapa com o mesmo nome vence.
patches/mapas/removidos.json (lista de nomes, escrita pela tela Importar mapa, #1054): mapa removido sai das três tabelas; se é um nome
oficial, volta a grade oficial (vendor/rathena). Precisa ser explícito porque a camada de baixo da imagem pode já ter o mapa.
Idempotente: rodar de novo troca o mapa pela versão atual. Chamado pelo bake-bounty-image.py.
Pasta de um mapa: mapa.json (nome, céu, nuvens, música, efeito) + data/<mapa>.gat/.gnd/.rsw e o minimapa.
O lado do client é o scripts/mapas-client.py. Doc: ro-source/docs/eventos/GUIA.md.
"""
from pathlib import Path
import json
import struct
import sys
import zlib

NO_WATER = 1_000_000
NAME_LEN = 12


def water_level(rsw: bytes) -> int:
    if len(rsw) < 6 or rsw[:4] != b'GRSW':
        return NO_WATER
    version = (rsw[4] << 8) | rsw[5]
    if not 0x104 <= version <= 0x205:
        return NO_WATER
    at = 171 if version >= 0x205 else 167 if version >= 0x202 else 166
    if len(rsw) < at + 4:
        return NO_WATER
    value = struct.unpack_from('<f', rsw, at)[0]
    return int(value) if value == value and abs(value) != float('inf') else NO_WATER


def cells(name: str, gat: bytes, water: int):
    if len(gat) < 14 or gat[:4] != b'GRAT':
        sys.exit(f'{name}.gat não é um GAT')
    xs, ys = struct.unpack_from('<II', gat, 6)
    if len(gat) < 14 + xs * ys * 20:
        sys.exit(f'{name}.gat cortado')
    out = bytearray(xs * ys)
    for i in range(xs * ys):
        off = 14 + i * 20
        height = struct.unpack_from('<f', gat, off)[0]
        kind = struct.unpack_from('<I', gat, off + 16)[0]
        if kind == 0 and water != NO_WATER and height > water:
            kind = 3
        out[i] = kind & 0xFF
    return xs, ys, bytes(out)


def read_cache(data: bytes):
    """[(nome, xs, ys, bloco comprimido)] de um map_cache.dat."""
    if len(data) < 8:
        return []
    count = struct.unpack_from('<H', data, 4)[0]
    maps, at = [], 8
    for _ in range(count):
        name = data[at:at + NAME_LEN].split(b'\0', 1)[0].decode('latin-1')
        xs, ys, size = struct.unpack_from('<hhi', data, at + NAME_LEN)
        body = data[at + NAME_LEN + 8:at + NAME_LEN + 8 + size]
        maps.append((name, xs, ys, body))
        at += NAME_LEN + 8 + size
    return maps


def write_cache(maps) -> bytes:
    out = bytearray(8)
    for name, xs, ys, body in maps:
        out += name.encode('latin-1')[:NAME_LEN - 1].ljust(NAME_LEN, b'\0')
        out += struct.pack('<hhi', xs, ys, len(body)) + body
    struct.pack_into('<IH', out, 0, len(out), len(maps))
    return bytes(out)


def main():
    root, server = map(Path, sys.argv[1:3])
    folders = sorted(p.parent for p in (root / 'patches/mapas').glob('*/mapa.json'))
    gone_path = root / 'patches/mapas/removidos.json'
    gone = json.loads(gone_path.read_text(encoding='utf-8')) if gone_path.is_file() else []
    gone = [name for name in gone if not (root / 'patches/mapas' / name / 'mapa.json').is_file()]
    towns_path = root / 'patches/mapas/cidades_normais.dat'
    towns = read_cache(towns_path.read_bytes()) if towns_path.is_file() else []
    if not folders and not gone and not towns:
        print('no native maps')
        return
    cache_path = server / 'db/re/map_cache.dat'
    index_path = server / 'db/map_index.txt'
    conf_path = server / 'conf/maps_athena.conf'
    for path in (cache_path, index_path, conf_path):
        if not path.is_file():
            sys.exit(f'arquivo do rAthena ausente: {path}')
    maps = read_cache(cache_path.read_bytes())
    index = index_path.read_text(encoding='utf-8')
    conf = conf_path.read_text(encoding='utf-8')
    names = []
    if gone:
        stock = root / 'vendor/rathena/db'
        stock_maps = {m[0]: m for m in read_cache((stock / 're/map_cache.dat').read_bytes())}
        stock_index = {line.split()[0] for line in (stock / 'map_index.txt').read_text(encoding='utf-8').splitlines() if line.split() and not line.startswith('//')}
        for name in gone:
            maps = [m for m in maps if m[0] != name] + ([stock_maps[name]] if name in stock_maps else [])
            if name not in stock_index:
                index = ''.join(line for line in index.splitlines(True) if line.startswith('//') or line.split()[:1] != [name])
                conf = ''.join(line for line in conf.splitlines(True) if line.split() != ['map:', name])
        print('removed native maps:', ', '.join(gone))
    if towns:
        ours = {m[0] for m in towns}
        maps = [m for m in maps if m[0] not in ours] + towns
        print('installed towns without seasonal decoration:', ', '.join(sorted(ours)))
    for folder in folders:
        name = json.loads((folder / 'mapa.json').read_text(encoding='utf-8'))['nome']
        if len(name) >= NAME_LEN:
            sys.exit(f'nome de mapa longo demais (máx. 11): {name}')
        data = folder / 'data'
        xs, ys, grid = cells(name, (data / f'{name}.gat').read_bytes(), water_level((data / f'{name}.rsw').read_bytes()))
        maps = [m for m in maps if m[0] != name] + [(name, xs, ys, zlib.compress(grid, 9))]
        if not any(line.split()[:1] == [name] for line in index.splitlines() if not line.startswith('//')):
            index = index.rstrip('\n') + f'\n{name}\n'
        if f'map: {name}\n' not in conf:
            conf = conf.rstrip('\n') + f'\nmap: {name}\n'
        names.append(name)
    cache_path.write_bytes(write_cache(maps))
    index_path.write_text(index, encoding='utf-8', newline='\n')
    conf_path.write_text(conf, encoding='utf-8', newline='\n')
    print('installed native maps:', ', '.join(names))


if __name__ == '__main__':
    main()
