"""Instala o Atlas de mapas (épico 22) depois de bossnia.py: janela, ícone da HUD, teleporte rápido,
balões dos favoritos no mapa-múndi do jogo e o clique no quadro abrindo a ficha (Ctrl+clique = rota do jogo)."""
from pathlib import Path
import shutil
from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/AtlasWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('AtlasWindow.js', 'AtlasWindow.html', 'AtlasWindow.css', 'AtlasMundo.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import BossniaWindow, { bossniaIcon } from 'UI/Components/BossniaWindow/BossniaWindow.js';",
             "\nimport AtlasWindow, { atlasIcon, atlasQuick } from 'UI/Components/AtlasWindow/AtlasWindow.js';", 'UI/Components/AtlasWindow/AtlasWindow.js'),
            (add_after, '\t\t\tbossniaIcon.prepare();', '\n\t\t\tAtlasWindow.prepare();\n\t\t\tatlasIcon.prepare();\n\t\t\tatlasQuick.prepare();', 'AtlasWindow.prepare();'),
            (add_after, '\t\tbossniaIcon.append();', '\n\t\tatlasIcon.append();', 'atlasIcon.append();'),
            (add_after, "HudButtonDock.register({ icon: bossniaIcon, label: 'Bossnia', rank: 20 });",
             "\n\t\t\tHudButtonDock.register({ icon: atlasIcon, label: 'Atlas de mapas', rank: 21 });", "HudButtonDock.register({ icon: atlasIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('BossniaWindow')" + request,
             "\n    component('AtlasWindow')" + request, "component('AtlasWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tBossniaWindow: TOP_LEFT,', '\n\tAtlasIcon: TOP_RIGHT,\n\tAtlasWindow: TOP_LEFT,\n\tAtlasRapido: TOP_CENTER,', 'AtlasWindow: TOP_LEFT'),
        ],
        'src/UI/Components/WorldMap/WorldMap.js': [
            (add_after, "\tcontainer.innerHTML = '';\n\tcontainer.appendChild(worldmap);",
             "\n\tglobalThis.__atlasWorld?.(mapView, map); // Atlas: balões dos favoritos", '__atlasWorld'),
            (add_after, "\tconst section = e.target.closest('.section');\n\tif (!section) return;\n",
             "\t// Atlas: o quadro abre a ficha do mapa; Ctrl+clique mantém a rota do jogo.\n\tif (!e.ctrlKey && globalThis.__atlasSection?.(section)) return;\n", '__atlasSection'),
            # #375: o quadro mostra o tooltip de mapa do jogo (MapTooltip) no lugar do nativo, com o Atlas ligado
            (add_after, "function showTooltip(section) {\n",
             "\tif (globalThis.__atlasTooltip?.()) return; // Atlas: tooltip de mapa novo (#375)\n", '__atlasTooltip'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Atlas window, HUD icon, quick teleport and world map marks')
