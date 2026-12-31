"""Grupo de personagens da conta (épico 55). Estudo: ro-source/docs/grupo-personagens/ESTUDO.md.

Copia para src/UI/Components/:
- GrupoTroca/GrupoTroca.js (#786): troca o "eu" depois do `@grupo trocar` (aviso `@@event grupo troca`).
- GrupoWidget/GrupoDesenhos.{js,css}, GrupoMesa.js, GrupoBarraConfig.js e CharRetrato/ (#1749): desenhos da barra, comida dos membros, configuração e retratos.
- GrupoWindow/GrupoTelas.js e GrupoLounge/ (épico 95): telas novas da janela, lounge, conversa e menu do item.
- GrupoWidget/GrupoWidget.{js,css} (#799): widget de troca com um clique, pela ponte @grupoui (aviso `@@event grupoui`).
E liga:
- MapEngine: importa os dois, prepara e monta o widget a cada mapa, aplica a direção de antes da troca.
- ExtensionBridge: transporte do widget e os avisos `grupo` e `grupoui`.
- UIScale: o widget segue a escala da interface.
Roda depois de troca.py e de loot_counter.py (âncoras). Idempotente.
"""
from pathlib import Path
import shutil

from selo import add_after

REQUEST = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/GrupoTroca'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches' / 'GrupoTroca.js', dst / 'GrupoTroca.js')
    dst = rb / 'src/UI/Components/GrupoWidget'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('GrupoWidget.js', 'GrupoWidget.css', 'GrupoWidgetCard.js',   # cartões (#843), também usados pela prévia
                 'GrupoDesenhos.js', 'GrupoDesenhos.css', 'GrupoMesa.js', 'GrupoBarraConfig.js',   # desenhos, comida e configuração (#1749)
                 'MissaoParadas.js'):   # quando a missão para (#1819)
        shutil.copyfile(root / 'patches' / name, dst / name)
    dst = rb / 'src/UI/Components/CharRetrato'   # retrato parado de personagem, compartilhado (#1749)
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches' / 'CharRetrato.js', dst / 'CharRetrato.js')
    dst = rb / 'src/UI/Components/GrupoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('GrupoWindow.js', 'GrupoWindow.css', 'GrupoTelas.js'):   # telas de visão geral, missões e composições (épico 95)
        shutil.copyfile(root / 'patches' / name, dst / name)
    dst = rb / 'src/UI/Components/GrupoLounge'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('GrupoLounge.js', 'GrupoLounge.css'):   # descanso, conversa e menu do item (épico 95)
        shutil.copyfile(root / 'patches' / name, dst / name)
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "\nimport 'UI/Components/GrupoTroca/GrupoTroca.js'; // grupo de personagens (#786): registra o componente",
             "UI/Components/GrupoTroca/GrupoTroca.js"),
            ("import TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "\nimport GrupoWidget from 'UI/Components/GrupoWidget/GrupoWidget.js'; // barra do Grupo (#792, nasceu na #799)",
             "UI/Components/GrupoWidget/GrupoWidget.js"),
            ("import TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "\nimport 'UI/Components/GrupoWindow/GrupoWindow.js'; // janela do Grupo (#792): registra o componente",
             "UI/Components/GrupoWindow/GrupoWindow.js"),
            ("import TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "\nimport GrupoBarraConfig from 'UI/Components/GrupoWidget/GrupoBarraConfig.js'; // configurar a barra do Grupo (#1749)",
             "UI/Components/GrupoWidget/GrupoBarraConfig.js"),
            ("\t\t\tLootCounter.prepare();", "\n\t\t\tGrupoWidget.prepare();", "GrupoWidget.prepare();"),
            ("\t\t\tGrupoWidget.prepare();", "\n\t\t\tGrupoBarraConfig.prepare();", "GrupoBarraConfig.prepare();"),
            ("\t\tLootCounter.append();", "\n\t\tGrupoWidget.append();", "GrupoWidget.append();"),
            ("\t\tTrocaPersonagem.onMapReady(); // fim de uma troca rápida (#435)",
             "\n\t\tUIManager.getComponent('GrupoTroca')?.onMapReady?.(); // direção de antes da troca do grupo (#786)",
             "getComponent('GrupoTroca')?.onMapReady"),
            # #1010: todos os personagens da conta têm o mesmo ID no client. Os status guardados do anterior (o Sun Stance do
            # Sky Emperor) eram reaplicados no próximo a cada mapa. Personagem novo no map-server (seleção, troca rápida): zera.
            ("import { reapplyPlayerStatuses } from 'Renderer/Effects/RagEffect/StatusChange.js';",
             "\nimport { clearPlayerStatuses } from 'Renderer/Effects/RagEffect/StatusChange.js'; // #1010",
             "import { clearPlayerStatuses }"),
            ("\tGuildEngine.resetForNewCharacter();",
             "\n\tclearPlayerStatuses(); // #1010: os status do personagem anterior não vão para este",
             "clearPlayerStatuses(); // #1010"),
        ],
        # #1011: o campo objecttype do spawn refaz o EntityAction, que zera o relógio da animação. No STANDENTRY o `state`
        # chama setAction e o relógio volta; o NEWENTRY (quem aparece no mapa, como o membro que entra no grupo) não tem
        # `state`, e o relógio ficava em 0. O quadro dos chapéus e capas animados (syncedFrame) conta `now - tick` em
        # float32: com 0 só mudava a cada ~3 min e o costume parecia parado. Bug do upstream: levar ao fork no próximo merge.
        'src/Renderer/Entity/Entity.js': [
            ("\t\t\t\t\tthis.objecttype = unit.job === 45 ? Entity.TYPE_WARP : unit.objecttype;\n\t\t\t\t\tentityAction.call(this);",
             "\n\t\t\t\t\tthis.animation.tick = Date.now(); // #1011: nunca 0 (chapéus animados paravam)",
             "this.animation.tick = Date.now(); // #1011"),
        ],
        # #1567: clique em quem descansa no lounge abre a conversa (GrupoLounge.js); true = não anda nem mira.
        'src/Controls/EntityControl.js': [
            ("\tstatic onMouseDown() {\n\t\tconst Entity = this.constructor;",
             "\n\t\tif (this.objecttype === Entity.TYPE_PC && globalThis.__grupoClique?.(this)) return true; // lounge do Grupo (#1567)",
             "__grupoClique"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("        if (command === 'bountyui') component('BountyWindow')?.serverEvent?.(text);",
             "\n        if (command === 'grupo') component('GrupoTroca')?.serverEvent?.(text); // troca de personagem do grupo (#786)",
             "component('GrupoTroca')?.serverEvent"),
            ("        if (command === 'bountyui') component('BountyWindow')?.serverEvent?.(text);",
             "\n        if (command === 'grupoui') component('GrupoWidget')?.serverEvent?.(text); // widget do grupo (#799)",
             "component('GrupoWidget')?.serverEvent"),
            ("    component('LootCounter')" + REQUEST, "\n    component('GrupoWidget')" + REQUEST, "component('GrupoWidget')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tLootCounter: TOP_LEFT,', '\n\tGrupoWidget: TOP_LEFT,', 'GrupoWidget: TOP_LEFT'),
            ('\tLootCounter: TOP_LEFT,', '\n\tGrupoWindow: TOP_LEFT,', 'GrupoWindow: TOP_LEFT'),
            ('\tLootCounter: TOP_LEFT,', '\n\tGrupoBarraConfig: TOP_LEFT,', 'GrupoBarraConfig: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    # F5 (#791), troca sem piscar: no teleporte para o mesmo mapa durante uma troca do grupo, as entidades ficam e sai só a
    # cópia do personagem novo (ele vira o "eu"). A marca é posta pelo GrupoTroca e vale 5 s.
    path = rb / 'src/Renderer/MapRenderer.js'
    s = path.read_text(encoding='utf-8')
    if 'globalThis.__grupoTroca' not in s:
        old = '\t\tconst gl = Renderer.getContext();\n\t\tEntityManager.free();\n\t\tDamage.free(gl);'
        new = ('\t\tconst gl = Renderer.getContext();\n'
               '\t\tconst grupoTroca = globalThis.__grupoTroca; // grupo de personagens (#791): troca sem piscar\n'
               '\t\tif (grupoTroca && Date.now() < grupoTroca.until) {\n'
               '\t\t\tEntityManager.remove(grupoTroca.aid);\n'
               '\t\t} else {\n'
               '\t\t\tEntityManager.free();\n'
               '\t\t}\n'
               '\t\tDamage.free(gl);')
        if s.count(old) != 1:
            raise SystemExit(f'grupo: âncora do teleporte no mesmo mapa não encontrada ou repetida em {path}')
        s = s.replace(old, new, 1)
        path.write_bytes(s.encode('utf-8'))
    # #798: logo depois de abrir o app o servidor de mapas ainda carrega e o char-server responde "nenhum servidor de mapas"
    # (HC_NOTIFY_ACCESSIBLE_MAPNAME). A mensagem 1811 do msgstringtable aparecia com caracteres estranhos: vai em português, e
    # durante a entrada automática nem aparece (ela volta à seleção e tenta de novo sozinha).
    path = rb / 'src/Engine/CharEngine.js'
    s = path.read_text(encoding='utf-8')
    if '__entradaMapaIndisponivel' not in s:
        nl = '\r\n' if '\r\n' in s else '\n'
        old = nl.join(['function onMapUnavailable(pkt) {', '\t// no map server avaiable', '\tUIManager.showMessageBox(', '\t\tDB.getMessage(1811),'])
        new = nl.join(['function onMapUnavailable(pkt) {', '\t// no map server avaiable',
                       '\t// Entrada automática (#798): o servidor de mapas ainda carrega; ela volta à seleção e tenta de novo.',
                       '\tif (globalThis.__entradaMapaIndisponivel?.()) {',
                       "\t\tUIManager.getComponent('WinLoading')?.remove?.();",
                       '\t\tCharSelect.append();',
                       '\t\treturn;',
                       '\t}',
                       '\tUIManager.showMessageBox(',
                       "\t\t'O servidor de mapas ainda está carregando. Tente de novo em alguns segundos.',"])
        if s.count(old) != 1:
            raise SystemExit(f'grupo: âncora do onMapUnavailable não encontrada ou repetida em {path}')
        s = s.replace(old, new, 1)
        path.write_bytes(s.encode('utf-8'))
    print('grupo: troca do "eu", widget e voo de câmera do grupo de personagens installed')
