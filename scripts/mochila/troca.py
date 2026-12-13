"""Troca rápida de personagem (épico 32: #433-#436). Prévia aprovada: docs/troca-personagem/prototipo.html.

Copia patches/TrocaPersonagem.js para src/UI/Components/TrocaPersonagem/ e liga:
- CharSelectCommon: getCharacters/getMaxSlots (a lista da seleção, lida na hora de escolher).
- CharEngine.onConnectRequest entrega a lista à janela (por nome do componente, sem import: evita ciclo de módulos).
- MapEngine: prepara a janela, avisa a resposta do pedido de troca (ZC_RESTART_ACK) e o mapa pronto (fim da troca direta).
- ExtensionBridge: transporte para pedir a lista da conta ao servidor (`legui chars`, do Legado).
- UIScale: a janela segue a escala da interface.
Roda depois de legado.py (usa as linhas dele como âncora) e antes de menu_esc.py. Idempotente.
"""
from pathlib import Path
import shutil

from selo import add_after


REQUEST = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/TrocaPersonagem'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches' / 'TrocaPersonagem.js', dst / 'TrocaPersonagem.js')
    for file, edits in {
        'src/UI/Components/CharSelect/CharSelectCommon.js': [
            ("\t\texit: () => cancel()\n\t};",
             "\n\t// Troca rápida de personagem (#433): a janela do jogo lê a lista que a seleção recebeu.\n"
             "\tComponent.getCharacters = () => _list.slice();\n\tComponent.getMaxSlots = () => _maxSlots;",
             "Component.getCharacters = () => _list.slice();"),
        ],
        'src/Engine/CharEngine.js': [
            ("function onConnectRequest(entity) {",
             "\n\ttry {\n\t\tUIManager.getComponent('TrocaPersonagem')?.setList?.(CharSelect.getCharacters?.(), CharSelect.getMaxSlots?.()); // troca rápida (#433)\n"
             "\t} catch (_e) {\n\t\t// sem a janela: segue normal\n\t}",
             "getComponent('TrocaPersonagem')?.setList"),
        ],
        'src/Engine/MapEngine.js': [
            ("import LegadoWindow, { legadoIcon } from 'UI/Components/LegadoWindow/LegadoWindow.js';",
             "\nimport TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "UI/Components/TrocaPersonagem/TrocaPersonagem.js"),
            ("\t\t\tLegadoWindow.prepare();", "\n\t\t\tTrocaPersonagem.prepare();", "TrocaPersonagem.prepare();"),
            ("function onRestartAnswer(pkt) {", "\n\tTrocaPersonagem.onRestartAnswer(Boolean(pkt.type)); // troca rápida (#435)",
             "TrocaPersonagem.onRestartAnswer("),
            ("\t\tEscape.append();", "\n\t\tTrocaPersonagem.onMapReady(); // fim de uma troca rápida (#435)", "TrocaPersonagem.onMapReady();"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            # Lista da conta pelo servidor (`legui chars`, do Legado): a da seleção chega incompleta com auto-login.
            ("    component('LegadoWindow')" + REQUEST, "\n    component('TrocaPersonagem')" + REQUEST, "component('TrocaPersonagem')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ("\tLegadoWindow: TOP_LEFT,", "\n\tTrocaPersonagem: TOP_LEFT,", "TrocaPersonagem: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('troca: janela Personagens e troca direta de personagem installed')
