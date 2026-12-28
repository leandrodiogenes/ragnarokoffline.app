"""Editor de NPCs (épico 80, #1205) e registro único de janelas (#1206) no client. Roda depois do mapa_monstros.py e antes do menu_esc.py.

- UI/Components/NpcEditor/: a janela (só GM 99), de patches/editor-npcs/.
- UI/Components/JanelaHub/: abre qualquer janela pelo nome, de patches/JanelaHub.js. O Menu Esc usa a mesma abertura.
- Engine/MapEngine/NPC.js: a arte de canto do centro ficava torta quando a imagem ainda não tinha tamanho (#1209).
- Controls/MapControl.js: o botão direito num NPC pergunta ao NpcMenu (#1513).
- DB/System/SystemDatabase.js: missão criada no editor tem título e texto no diário do jogo.
- MapEngine: prepara a janela e a reabre a cada mapa pronto. ExtensionBridge: transporte @npcedui e "@@event janela <nome>".
Servidor: módulo Midgard `npcedit` (third-party/midgard/.../npcedit.hpp). Telas: ro-source/docs/editor-npcs/tela-*.jpg.
"""
from pathlib import Path
import shutil

from selo import add_after, add_before

# Largura lida antes de a imagem carregar dava 0: a arte do centro começava no meio da tela. O transform não depende dela.
CENTER = "img.style.marginLeft = '-' + Math.floor(img.width / 2) + 'px';"
MIDDLE = "img.style.marginTop = '-' + Math.floor(img.height / 2) + 'px';"

FILES = ('NpcEditorWindow.js', 'NpcTexto.js', 'NpcDesenho.js', 'NpcArte.js', 'NpcConversa.js', 'NpcSprite.js', 'NpcLive.js', 'NpcCabelo.js',
         'NpcPose.js', 'NpcGesto.js', 'NpcModelos.js', 'NpcVida.js', 'NpcPacote.js', 'NpcAnim.js', 'NpcSom.js', 'NpcStudio.js', 'NpcMenu.js',
         'NpcPecas.js', 'NpcCampos.js', 'NpcMapa.js', 'NpcResumo.js', 'NpcTeste.js', 'NpcMarcas.js', 'NpcReceitas.js', 'NpcVisto.js', 'NpcMissoes.js', 'NpcMigra.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/NpcEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-npcs' / name, dst / name)
    hub = rb / 'src/UI/Components/JanelaHub'
    hub.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/JanelaHub.js', hub / 'JanelaHub.js')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import MapaMonstrosWindow from 'UI/Components/MapaMonstros/MapaMonstrosWindow.js'; // monstros do mapa (#1055)",
             "\nimport NpcEditorWindow from 'UI/Components/NpcEditor/NpcEditorWindow.js'; // editor de NPCs (#1205)", 'NpcEditor/NpcEditorWindow.js'),
            (add_after, '\t\t\tMapaMonstrosWindow.prepare();', '\n\t\t\tNpcEditorWindow.prepare();', 'NpcEditorWindow.prepare();'),
            (add_after, '\t\tMapaMonstrosWindow.mapReady?.(); // monstros do mapa (#1055)', '\n\t\tNpcEditorWindow.mapReady?.(); // editor de NPCs (#1205)', 'NpcEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('MapaMonstrosWindow')" + request, "\n    component('NpcEditorWindow')" + request, "component('NpcEditorWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'janela') globalThis.__janelaHub?.serverEvent?.(text); // NPC abre janela pelo nome (#1206)\n", "command === 'janela'"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'npcvisual') component('NpcEditorWindow')?.serverEvent?.(text); // desenho próprio de NPC (#1210)\n", "command === 'npcvisual'"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'npcpose') component('NpcEditorWindow')?.poseEvent?.(text); // gesto de NPC (#1213)\n", "command === 'npcpose'"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'npcmissao') component('NpcEditorWindow')?.missionEvent?.(); // missões do Editor de NPCs (#1545)\n", "command === 'npcmissao'"),
        ],
        'src/Controls/MapControl.js': [   # antes do atalho de skill no botão direito, que senão comeria o clique
            (add_after, "\t\t\tif (_rightClickPosition[0] === Mouse.screen.x && _rightClickPosition[1] === Mouse.screen.y) {",
             "\n\t\t\t\tif (!cancelledSkill && !KEYS.SHIFT && globalThis.__npcMenu?.(EntityManager.getOverEntity(), Mouse.screen.x, Mouse.screen.y)) break; // menu do NPC (#1513)",
             '__npcMenu'),
        ],
        'src/DB/System/SystemDatabase.js': [   # o diário do jogo mostra as missões criadas no editor (#1545)
            (add_after, "\t\t\t\tQuestInfo[questID] ||", " globalThis.__missaoNpc?.(questID) ||", '__missaoNpc'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tMapaMonstrosWindow: TOP_LEFT,', '\n\tNpcEditorWindow: TOP_LEFT,', 'NpcEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        raw = path.read_bytes().decode('utf-8')
        crlf, s = '\r\n' in raw, raw.replace('\r\n', '\n')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes((s.replace('\n', '\r\n') if crlf else s).encode('utf-8'))
    # NPC sem som (#1239) ou com alguns sons calados (#1255): o NpcPose diz quem e quais.
    path = rb / 'src/Renderer/Entity/EntitySound.js'
    raw = path.read_bytes().decode('utf-8')
    nl = '\r\n' if '\r\n' in raw else '\n'
    raw = raw.replace(f'\t\tif (globalThis.__npcMudo?.has(this.entity.GID)) return; // NPC sem som (#1239){nl}', '')   # gancho de antes da #1255
    if '__npcMudo' not in raw:
        old = 'SoundManager.playPosition(fileName, this.entity.position);'
        if raw.count(old) != 2:
            raise RuntimeError(f'editor_npcs: play e playRange não encontrados em {path}')
        raw = raw.replace(old, f'if (!globalThis.__npcMudo?.(this.entity.GID, fileName)) {old} // som calado de NPC (#1255)')
    path.write_bytes(raw.encode('utf-8'))
    path = rb / 'src/Engine/MapEngine/NPC.js'
    s = path.read_bytes().decode('utf-8')
    if 'translate(-50%, -50%)' not in s:
        if s.count(CENTER) != 2 or s.count(MIDDLE) != 1:
            raise RuntimeError(f'editor_npcs: arte de canto não encontrada em {path}')
        s = s.replace(CENTER, "img.style.transform = 'translateX(-50%)';").replace(MIDDLE, "img.style.transform = 'translate(-50%, -50%)';")
        path.write_bytes(s.encode('utf-8'))
    print('installed Editor de NPCs (#1205) e JanelaHub (#1206)')
