"""Arquivos de client dos mapas e eventos nativos (épico 39) no client-assets.

    py -3 scripts/mapas-client.py [--mapa <mapa>] [destino ...]      --mapa: só esse mapa (editor de mapas, #1053)
    py -3 scripts/mapas-client.py --remover <mapa> <pasta do mapa removido> [destino ...]      tira do client (#1054)

Copia, mantendo o caminho dentro de data/:
  patches/mapas/<mapa>/data/**        o mapa (.gat, .gnd, .rsw) e o minimapa (texture/ui/map/<mapa>.bmp)
  patches/<evento>/client-data/**     retratos e arte do evento (texture/ui/illust/...)
para <destino>/data/. Sem destino: o client-assets do runtime (<pasta do jogo>/dados/runtime) e do payload
(<pasta do jogo>/app/resources/payload), como os do item_catalog.py (ITENS-GUIA.md).
E escreve <destino>/data/mapas_nativos.json ({ "<mapa>": "<titulo>" }), que o client lê ao entrar no jogo (MapasNativos.js): mapa novo
aparece com nome no Atlas sem recompilar (#1054).
"texture/ui" é o atalho do app para a pasta coreana da interface (stack/src/assets.rs, copy_data_aliased).
O app remonta os assets ao Reiniciar; depois disso, recarregar o client. Doc: ro-source/docs/eventos/GUIA.md.
"""
from pathlib import Path
import json
import os
import shutil
import sys

root = Path(__file__).resolve().parent.parent
sources = sorted((root / 'patches/mapas').glob('*/data')) + sorted(root.glob('patches/*/client-data'))
args = sys.argv[1:]
if args[:1] == ['--mapa']:
    if len(args) < 2 or not (root / 'patches/mapas' / args[1] / 'data').is_dir():
        sys.exit('--mapa: não existe patches/mapas/' + (args[1] if len(args) > 1 else ''))
    sources, args = [root / 'patches/mapas' / args[1] / 'data'], args[2:]
removed = None
if args[:1] == ['--remover']:
    if len(args) < 3 or not (Path(args[2]) / 'data' / f'{args[1]}.gnd').is_file():
        sys.exit('--remover: <mapa> <pasta do mapa removido>')
    removed, sources, args = (args[1], Path(args[2])), [], args[3:]
game = Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok'))   # a pasta do jogo (#1674)
targets = [Path(p) for p in args] or [
    game / 'dados/runtime/client-assets',
    game / 'app/resources/payload/client-assets',
]


def remove(target, name, folder):
    """Tira do client o que veio com o mapa. Fica o que outro mapa ou evento também usa; mapa oficial volta ao original."""
    others = [p for p in list((root / 'patches/mapas').glob('*/data')) + list(root.glob('patches/*/client-data'))]
    index = (root / 'vendor/rathena/db/map_index.txt').read_text(encoding='utf-8').splitlines()
    official = any(line.split()[:1] == [name] for line in index)
    own = {f'{name}.gat', f'{name}.gnd', f'{name}.rsw', f'texture/ui/map/{name}.bmp'}
    count = 0
    for path in (folder / 'data').rglob('*'):
        rel = path.relative_to(folder / 'data')
        out = target / 'data' / rel
        if not path.is_file() or not out.is_file() or any((o / rel).is_file() for o in others):
            continue
        if rel.as_posix() in own:
            original = folder / 'original' / rel
            if official and original.is_file():
                shutil.copyfile(original, out)
            else:
                out.unlink()
        elif out.read_bytes() == path.read_bytes():
            out.unlink()
        else:
            continue  # outro arquivo com o mesmo nome: não é deste mapa
        count += 1
        folder_out = out.parent
        while folder_out != target / 'data' and not any(folder_out.iterdir()):
            folder_out.rmdir()
            folder_out = folder_out.parent
    return count


titles = {}
for path in sorted((root / 'patches/mapas').glob('*/mapa.json')):
    m = json.loads(path.read_text(encoding='utf-8'))
    if m.get('titulo') and m['titulo'] != m['nome']:
        titles[m['nome']] = m['titulo']
for target in targets:
    if not target.is_dir():
        print(f'skip (no such folder): {target}')
        continue
    count = remove(target, *removed) if removed else 0
    for src in sources:
        for path in src.rglob('*'):
            if path.is_file():
                out = target / 'data' / path.relative_to(src)
                out.parent.mkdir(parents=True, exist_ok=True)
                if not out.is_file() or out.read_bytes() != path.read_bytes():
                    shutil.copyfile(path, out)
                    count += 1
    if target.joinpath('data').is_dir():
        (target / 'data/mapas_nativos.json').write_text(json.dumps(titles, ensure_ascii=False), encoding='utf-8', newline='\n')
    print(f'{target}: {count} file(s) updated')
