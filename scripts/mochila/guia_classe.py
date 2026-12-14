"""Instala o Guia de Classe (épico 46, #608/#609/#615) depois de habilidades.py: janela do guia, widget na HUD, botão da HUD
(só para classes com ficha), ponte @classeui e os pacotes do Feeling/Hatred (0x253 e 0x20e) no Skill.js."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/GuiaClasse'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('GuiaClasse.js', 'GuiaClasse.css', 'GuiaClasseWidget.css', 'GuiaFichas.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = "import GuiaClasse, { guiaClasseIcon, guiaClasseWidget, temFicha } from 'UI/Components/GuiaClasse/GuiaClasse.js';"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import DpsWindow, { dpsIcon, dpsStrip } from 'UI/Components/DpsWindow/DpsWindow.js';", '\n' + imp, imp),
            ('\t\t\tdpsStrip.prepare();', '\n\t\t\tGuiaClasse.prepare();\n\t\t\tguiaClasseWidget.prepare();\n\t\t\tguiaClasseIcon.prepare();', 'GuiaClasse.prepare();'),
            ('\t\tdpsIcon.append();', '\n\t\tguiaClasseWidget.append();\n\t\tguiaClasseIcon.append();', 'guiaClasseIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: dpsIcon, label: 'Medidor de DPS', rank: 22 });",
             "\n\t\t\tHudButtonDock.register({ icon: guiaClasseIcon, label: 'Guia da classe', rank: 23, when: temFicha });",
             "HudButtonDock.register({ icon: guiaClasseIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('DpsWindow')" + request, "\n    component('GuiaClasseWindow')" + request, "component('GuiaClasseWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tDpsWindow: TOP_LEFT,', '\n\tGuiaClasseIcon: TOP_RIGHT,\n\tGuiaClasseWindow: TOP_LEFT,\n\tGuiaClasseWidget: TOP_LEFT,', 'GuiaClasseWindow: TOP_LEFT'),
        ],
        # #615: 0x253 (perguntar o mapa do Feeling) não tinha dono; 0x20e só falava da Taekwon Mission.
        'src/Engine/MapEngine/Skill.js': [
            ("import CartDecoration from 'UI/Components/CartDecoration/CartDecoration.js';",
             "\nimport { classeStar } from 'UI/Components/GuiaClasse/GuiaClasse.js';", 'classeStar } from'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    # Troca o dono do 0x20e (a Mission, resultado 20, continua no onTaekwonMission) e liga o 0x253.
    path = rb / 'src/Engine/MapEngine/Skill.js'
    s = path.read_text(encoding='utf-8')
    old = '\tNetwork.hookPacket(PACKET.ZC.STARSKILL, onTaekwonMission);\n'
    new = ('\tNetwork.hookPacket(PACKET.ZC.STARSKILL, pkt => (pkt.result === 20 ? onTaekwonMission(pkt) : classeStar.skill(pkt)));   // Guia de Classe (#615)\n'
           '\tNetwork.hookPacket(PACKET.ZC.STARPLACE, pkt => classeStar.place(pkt));   // Feeling: confirmar o mapa (#615)\n')
    if 'classeStar.skill(pkt)' not in s:
        if s.count(old) != 1:
            raise SystemExit(f'guia_classe: anchor not unique in {path}: {old!r}')
        s = s.replace(old, new, 1)
        path.write_bytes(s.encode('utf-8'))
    print('installed Guia de Classe window, HUD widget and Feeling/Hatred packets')
