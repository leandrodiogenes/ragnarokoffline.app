"""Instala o Modo descanso (#1915, patches/descanso): tela preta com relógio, um quadro a cada 2 s, som próprio, quadro do grupo e resumo na volta.
Aplicado depois de grupo.py, resumo_caca.py e tudo.py (usa o GrupoWidget, o ResumoCaca e a linha do Tudo como âncora) e antes do menu_esc.py.
Servidor: `@grupoui caca` (grupo.cpp, autocaca::resumo_curto). Plano e prévia: ro-source/docs/descanso/. Teste: scripts/ambiente-harness/."""
from pathlib import Path
import shutil
import sys

from selo import add_after

FILES = ('Descanso.js', 'Descanso.css', 'DescansoResumo.js', 'ResumoGrupo.js')
RAF = 'this.updateId = _requestAnimationFrame(this._renderBound);'


def troca(path, pares):
    s = path.read_text(encoding='utf-8')
    for antes, depois, vezes in pares:
        if depois in s:
            continue
        if s.count(antes) != vezes:
            sys.exit(f'descanso: {path.name}: esperava {vezes} de {antes!r}, achei {s.count(antes)}')
        s = s.replace(antes, depois)
    path.write_text(s, encoding='utf-8', newline='\n')


def apply(root: Path, rb: Path):
    src = rb / 'src'
    dst = src / 'UI/Components/Descanso'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/descanso' / name, dst / name)
    shutil.copyfile(root / 'patches/descanso/Ritmo.js', src / 'Renderer/Ritmo.js')

    troca(src / 'Renderer/Renderer.js', [
        ("import FramePacer from 'Renderer/FramePacer.js';\n", "import FramePacer from 'Renderer/FramePacer.js';\nimport Ritmo from 'Renderer/Ritmo.js'; // descanso (#1915)\n", 1),
        (RAF, 'this.updateId = Ritmo.agenda(this._renderBound, cb => _requestAnimationFrame(cb)); // descanso (#1915)', 3),
        ('\t\t\tThread.setBudgeted(true);\n', '\t\t\tRitmo.cancela();\n\t\t\tThread.setBudgeted(!Ritmo.cada); // descansando, os sprites entram na hora (#1915)\n', 1),
        ('\t\t\tThread.setBudgeted(false);\n', '\t\t\tThread.setBudgeted(false);\n\t\t\tRitmo.cancela(); // descanso (#1915)\n', 1),
    ])
    rain = src / 'Renderer/Effects/RainWeather.js'
    s = rain.read_text(encoding='utf-8')
    if '__descansoClima' not in s:
        if s.count('Preferences.Sound.volume') != 4:
            sys.exit('descanso: RainWeather.js mudou (esperava 4 volumes)')
        s = s.replace('0.005 * Preferences.Sound.volume', 'Math.max(1e-6, 0.005 * (globalThis.__descansoClima ?? Preferences.Sound.volume))')
        s = s.replace('* Preferences.Sound.volume;', '* (globalThis.__descansoClima ?? Preferences.Sound.volume); // descanso (#1915)')
        rain.write_text(s, encoding='utf-8', newline='\n')
    for file, edits in {
        'Engine/MapEngine.js': [
            ("import TudoWindow, { tudoIcon } from 'UI/Components/TudoWindow/TudoWindow.js';",
             "\nimport { descansoIcon } from 'UI/Components/Descanso/Descanso.js';\nimport DescansoResumo from 'UI/Components/Descanso/DescansoResumo.js';", 'UI/Components/Descanso/Descanso.js'),
            ('\t\t\ttudoIcon.prepare();', '\n\t\t\tdescansoIcon.prepare();\n\t\t\tDescansoResumo.prepare();', 'descansoIcon.prepare();'),
            ('\t\ttudoIcon.append();', '\n\t\tdescansoIcon.append();', 'descansoIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: tudoIcon, label: 'Tudo que eu tenho', rank: 9.5 });",
             "\n\t\t\tHudButtonDock.register({ icon: descansoIcon, label: 'Modo descanso', rank: 30 });", 'HudButtonDock.register({ icon: descansoIcon'),
        ],
        'UI/UIScale.js': [('\tTudoIcon: TOP_RIGHT,', '\n\tDescansoIcon: TOP_RIGHT,\n\tDescansoResumo: TOP_LEFT,', 'DescansoIcon: TOP_RIGHT')],
    }.items():
        path = src / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Modo descanso (tela, ritmo, som, grupo e resumo)')
