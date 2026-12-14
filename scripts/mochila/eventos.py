"""Eventos nativos no client (épico 39). Doc: ro-source/docs/eventos/GUIA.md.

1. EventKit (patches/eventos/): rastreador, falas com Diário, minimapa e caminho, comuns a todo evento.
2. MapasNativos (patches/mapas/): céu, nuvens, música e efeito de tela de cada patches/mapas/<mapa>/mapa.json,
   lidos pelo DB/Map/CustomMaps.js antes do customMaps dos mods. Os arquivos do mapa vão para o client-assets
   pelo scripts/mapas-client.py (não passam pelo build).
3. Cada evento de EVENTOS: patches/<evento>/<Nome>Window.* + *.js, ícone na HUD, ponte @@event e @<cmd>ui.
Aplicado depois de bossnia.py (usa as linhas dele como âncora).
"""
from pathlib import Path
import json
import shutil

from selo import add_after as _after, add_before as _before


def add_after(source, anchor, addition, guard, path='eventos.py'):
    return _after(source, anchor, addition, guard, path)


def add_before(source, anchor, addition, guard, path='eventos.py'):
    return _before(source, anchor, addition, guard, path)

# evento -> (pasta do componente, arquivos, import do MapEngine, comando do @@event, nome no HudButtonDock, rank)
EVENTOS = {
    'halloween': ('HalloweenWindow', ['HalloweenWindow.js', 'HalloweenWindow.html', 'HalloweenWindow.css', 'HalloweenTexto.js'],
                  'HalloweenWindow, { halloweenIcon, halloweenTracker }', 'halloween', 'Halloween Town', 21),
}


def native_maps(root: Path) -> dict:
    out = {}
    for path in sorted((root / 'patches/mapas').glob('*/mapa.json')):
        m = json.loads(path.read_text(encoding='utf-8'))
        look = {}
        if m.get('ceu'):
            sky = list(m['ceu'])
            look['skyColor'] = sky + [1] if len(sky) == 3 else sky
        if m.get('nuvens'):
            look['cloudColor'] = list(m['nuvens'])
        if m.get('musica'):
            look['bgm'] = m['musica']
        if m.get('clima'):
            look['weather'] = m['clima']
        if m.get('efeito'):
            look['efeito'] = m['efeito']
        out[f"{m['nome']}.rsw"] = look
    return out


def apply(root: Path, rb: Path):
    comp = rb / 'src/UI/Components'
    # 1. EventKit
    kit = comp / 'EventKit'
    kit.mkdir(parents=True, exist_ok=True)
    for name in ('EventKit.js', 'EventSpeech.js', 'EventTracker.css'):
        shutil.copyfile(root / 'patches/eventos' / name, kit / name)
    # 2. MapasNativos
    maps = comp / 'MapasNativos'
    (maps / 'efeitos').mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/mapas/MapasNativos.js', maps / 'MapasNativos.js')
    for fx in (root / 'patches/mapas/efeitos').glob('*.js'):
        shutil.copyfile(fx, maps / 'efeitos' / fx.name)
    (maps / 'MapasNativos.json').write_text(json.dumps(native_maps(root), indent=1, ensure_ascii=False), encoding='utf-8', newline='\n')
    custom = rb / 'src/DB/Map/CustomMaps.js'
    s = custom.read_text(encoding='utf-8')
    s = add_before(s, '/**\n * Whether `color` is a list', "import NATIVOS from 'UI/Components/MapasNativos/MapasNativos.json';\n\n", 'MapasNativos.json', custom)
    s = add_after(s, 'function entries(config) {\n\tconst out = new Map();',
                  '\n\t// Mapas nativos (patches/mapas, épico 39) primeiro: o customMaps de um mod pode sobrescrever.\n'
                  '\tfor (const [key, entry] of Object.entries(NATIVOS)) out.set(key.toLowerCase(), entry);',
                  'Object.entries(NATIVOS)')
    s = s.replace("\tif (!config || typeof config !== 'object') {\n\t\treturn out;\n\t}\n\tfor (const [key, entry] of Object.entries(config)) {",
                  "\tfor (const [key, entry] of Object.entries(config && typeof config === 'object' ? config : {})) {", 1)
    custom.write_bytes(s.encode('utf-8'))

    # 3. eventos
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    engine = rb / 'src/Engine/MapEngine.js'
    bridge = rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs'
    scale = rb / 'src/UI/UIScale.js'
    e = engine.read_text(encoding='utf-8')
    b = bridge.read_text(encoding='utf-8')
    u = scale.read_text(encoding='utf-8')
    e = add_after(e, "import BossniaWindow, { bossniaIcon } from 'UI/Components/BossniaWindow/BossniaWindow.js';",
                  "\nimport MapasNativos from 'UI/Components/MapasNativos/MapasNativos.js';", 'MapasNativos.js')
    e = add_after(e, '\t\tbossniaIcon.append();', '\n\t\tMapasNativos.start();', 'MapasNativos.start();')
    for name, (folder, files, imports, cmd, label, rank) in EVENTOS.items():
        dst = comp / folder
        dst.mkdir(parents=True, exist_ok=True)
        for f in files:
            shutil.copyfile(root / 'patches' / name / f, dst / f)
        icon = imports.split('{ ')[1].split(',')[0].strip()
        track = imports.split(', ')[-1].rstrip(' }')
        e = add_after(e, "import BossniaWindow, { bossniaIcon } from 'UI/Components/BossniaWindow/BossniaWindow.js';",
                      f"\nimport {imports} from 'UI/Components/{folder}/{folder}.js';", f'UI/Components/{folder}/{folder}.js')
        e = add_after(e, '\t\t\tbossniaIcon.prepare();', f'\n\t\t\t{folder}.prepare();\n\t\t\t{icon}.prepare();\n\t\t\t{track}.prepare();', f'{folder}.prepare();')
        e = add_after(e, '\t\tbossniaIcon.append();', f'\n\t\t{track}.append();\n\t\t{icon}.append();', f'{icon}.append();')
        e = add_after(e, "HudButtonDock.register({ icon: bossniaIcon, label: 'Bossnia', rank: 20 });",
                      f"\n\t\t\tHudButtonDock.register({{ icon: {icon}, label: '{label}', rank: {rank} }});", f'HudButtonDock.register({{ icon: {icon}')
        b = add_after(b, "    component('BossniaWindow')" + request, f"\n    component('{folder}')" + request, f"component('{folder}')?.setTransport")
        b = add_before(b, '        Runtime.serverEvent(command, text);',
                       f"        if (command === '{cmd}') component('{folder}')?.serverEvent?.(text);\n", f"command === '{cmd}'")
        tracker = track[0].upper() + track[1:]
        u = add_after(u, '\tBossniaWindow: TOP_LEFT,', f'\n\t{folder}: TOP_LEFT,\n\t{tracker}: TOP_LEFT,\n\t{icon[0].upper() + icon[1:]}: TOP_RIGHT,', f'\t{folder}: TOP_LEFT,')
    engine.write_text(e, encoding='utf-8', newline='\n')
    bridge.write_text(b, encoding='utf-8', newline='\n')
    scale.write_text(u, encoding='utf-8', newline='\n')
    print('installed EventKit, native maps and events:', ', '.join(EVENTOS))
