"""Instala a janela Proteções (#1885, patches/protecoes): a mesma para a Reciclagem, o Auto Sell e o Filtro de Loot.
Aplicado depois de lootfiltro.py (usa as linhas dele como âncora). Quem abre é o ItemGuard.openPanel (item_slot.py), que também tem o transporte
(@guardui); por isso não há linha na ponte. Prévia: ro-source/docs/protecoes/preview.html."""
from pathlib import Path
import shutil

from selo import add_after

FILES = ('ProtecoesWindow.js', 'ProtecoesWindow.html', 'ProtecoesWindow.css', 'ProtecoesAfixos.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/Protecoes'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/protecoes' / name, dst / name)
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import LootFiltroWindow from 'UI/Components/LootFiltro/LootFiltroWindow.js';", "\nimport ProtecoesWindow from 'UI/Components/Protecoes/ProtecoesWindow.js';", 'Protecoes/ProtecoesWindow.js'),
            ('\t\t\tLootFiltroWindow.prepare();', '\n\t\t\tProtecoesWindow.prepare();', 'ProtecoesWindow.prepare();'),
            ('\t\tLootFiltro.append();', '\n\t\tProtecoesWindow.volta();', 'ProtecoesWindow.volta();'),
        ],
        'src/UI/UIScale.js': [('\tLootFiltroWindow: TOP_LEFT,', '\n\tProtecoesWindow: TOP_LEFT,', 'ProtecoesWindow: TOP_LEFT')],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Proteções (janela)')
