"""Dados básicos com retrato (#1768, patches/dados): widget no canto, no lugar da Basic Information do jogo, que continua viva e escondida.
O BasicInfoCommon avisa cada número novo por globalThis.__dados. Depois de posicoes.py (WidgetSize), viagem.py, armario.py (Camadas) e hotbar.py (a versão na barra de atalhos, #1769)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/DadosBasicos'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('DadosBasicos.js', 'DadosBasicos.css', 'DadosClasse.js', 'DadosBarra.js', 'DadosBarra.css'):
        shutil.copyfile(root / 'patches/dados' / name, dst / name)
    for file, edits in {
        'src/UI/Components/BasicInfo/BasicInfoCommon.js': [
            ('\tComponent.update = function update(type, val1, val2) {\n', '\t\tglobalThis.__dados?.(type, val1, val2); // dados básicos com retrato (#1768)\n', 'globalThis.__dados?.('),
        ],
        'src/Engine/MapEngine.js': [
            ("import BasicInfo from 'UI/Components/BasicInfo/BasicInfo.js';", "\nimport DadosBasicos from 'UI/Components/DadosBasicos/DadosBasicos.js';", 'UI/Components/DadosBasicos/DadosBasicos.js'),
            ('\t\tBasicInfo.append();\n', '\t\tDadosBasicos.append();\n', 'DadosBasicos.append();'),
        ],
        'src/UI/UIScale.js': [('\tBasicInfo: TOP_LEFT,\n', '\tDadosBasicos: TOP_LEFT,\n', 'DadosBasicos: TOP_LEFT')],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Dados básicos com retrato')
