"""Arquivos de client dos mapas e eventos nativos (épico 39) no client-assets.

    py -3 scripts/mapas-client.py [destino ...]

Copia, mantendo o caminho dentro de data/:
  patches/mapas/<mapa>/data/**        o mapa (.gat, .gnd, .rsw) e o minimapa (texture/ui/map/<mapa>.bmp)
  patches/<evento>/client-data/**     retratos e arte do evento (texture/ui/illust/...)
para <destino>/data/. Sem destino: o client-assets do runtime (%APPDATA%/Ragnarok Offline/runtime) e do payload
(J:/Games/Ragnarok Offline/resources/payload), como os do item_catalog.py (ITENS-GUIA.md).
"texture/ui" é o atalho do app para a pasta coreana da interface (stack/src/assets.rs, copy_data_aliased).
O app remonta os assets ao Reiniciar; depois disso, recarregar o client. Doc: ro-source/docs/eventos/GUIA.md.
"""
from pathlib import Path
import os
import shutil
import sys

root = Path(__file__).resolve().parent.parent
sources = sorted((root / 'patches/mapas').glob('*/data')) + sorted(root.glob('patches/*/client-data'))
targets = [Path(p) for p in sys.argv[1:]] or [
    Path(os.environ['APPDATA']) / 'Ragnarok Offline/runtime/client-assets',
    root.parent.parent / 'resources/payload/client-assets',
]
for target in targets:
    if not target.is_dir():
        print(f'skip (no such folder): {target}')
        continue
    count = 0
    for src in sources:
        for path in src.rglob('*'):
            if path.is_file():
                out = target / 'data' / path.relative_to(src)
                out.parent.mkdir(parents=True, exist_ok=True)
                if not out.is_file() or out.read_bytes() != path.read_bytes():
                    shutil.copyfile(path, out)
                    count += 1
    print(f'{target}: {count} file(s) updated')
