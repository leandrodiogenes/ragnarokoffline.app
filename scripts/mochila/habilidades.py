"""Instala a janela Habilidades (épico 43, ro-source/HABILIDADES-PROJECT.md) no lugar da árvore nativa SkillListV2. No celular continua a nativa.

A SkillListV2 segue viva e escondida (pacotes de skill, barra de atalhos, Auto Caça, SkillTooltip): os ganchos abaixo
 - mandam o Alt+S, o botão da BasicInfo e o botão de nível novo para a janela nova (toggle/abrir);
 - não deixam a nativa aparecer ao entrar no mapa;
 - expõem as skills e os pontos (ownedSkills/skillPoints) e avisam a janela a cada mudança (setSkills, addSkill, updateSkill,
   setPoints, onLevelUp), por globalThis.__habilidades.
Servidor: @skillui (third-party/midgard, skill_builds.hpp). Aplicado depois de dps.py."""
from pathlib import Path
import shutil

from selo import add_after, add_before

HOOK = "globalThis.__habilidades"


def note(fn):
    """Linha que avisa a janela nova no começo de uma função da SkillListCommon, e a marca que impede repetir."""
    return (f"\t\tif (name === 'SkillListV2') queueMicrotask(() => globalThis.__habilidades?.changed?.()); // habilidades: {fn}\n",
            f"// habilidades: {fn}\n")


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/HabilidadesWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('HabilidadesWindow.js', 'HabilidadesWindow.html', 'HabilidadesWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    mine = "name === 'SkillListV2' && globalThis.__habilidades?.handles?.()"
    for file, edits in {
        'src/UI/Components/SkillList/SkillListCommon.js': [
            (add_after, '\tComponent.toggle = function toggle() {\n',
             f'\t\tif ({mine}) {{ globalThis.__habilidades.toggle(); return; }} // habilidades: janela nova\n', 'globalThis.__habilidades.toggle()'),
            (add_after, '\tComponent.onAppend = function onAppend() {\n',
             f'\t\tif ({mine}) _preferences.show = false; // habilidades: a nativa fica escondida\n', 'a nativa fica escondida'),
            (add_before, '\t\t\t\tComponent.ui.show();\n\t\t\t});',
             f'\t\t\t\tif ({mine}) {{ globalThis.__habilidades.open(); return; }} // habilidades: botão de nível novo\n', 'botão de nível novo'),
            (add_after, '\tComponent.getSkillById = getSkillById;',
             '\n\tComponent.ownedSkills = () => hasSkills; // habilidades: skills que o servidor mandou (aprendidas e disponíveis)'
             '\n\tComponent.skillPoints = () => _points; // habilidades: pontos livres', 'Component.ownedSkills'),
            (add_after, '\tComponent.setPoints = function setPoints(amount) {\n', *note('setPoints')),
            (add_after, '\tComponent.updateSkill = function updateSkill(skill) {\n', *note('updateSkill')),
            (add_after, '\tComponent.addSkill = function addSkill(skill) {\n', *note('addSkill')),
            (add_after, '\tComponent.onLevelUp = function onLevelUp() {\n', *note('onLevelUp')),
            (add_after, '\tComponent.setSkills = function setSkills(skills) {\n', *note('setSkills')),
        ],
        'src/Engine/MapEngine.js': [
            (add_after, "import DpsWindow, { dpsIcon, dpsStrip } from 'UI/Components/DpsWindow/DpsWindow.js';",
             "\nimport HabilidadesWindow from 'UI/Components/HabilidadesWindow/HabilidadesWindow.js';", 'UI/Components/HabilidadesWindow/HabilidadesWindow.js'),
            (add_after, '\t\t\tDpsWindow.prepare();', '\n\t\t\tHabilidadesWindow.prepare();', 'HabilidadesWindow.prepare();'),
            # Teleporte desmonta as janelas: reabre se estava aberta; lê as builds uma vez (Aplicar sozinho vale com a janela fechada).
            (add_after, '\t\tdpsIcon.append();',
             '\n\t\tif (HabilidadesWindow.keepOpen?.() && !HabilidadesWindow.__active) HabilidadesWindow.append();\n\t\tHabilidadesWindow.prepareBuilds?.();',
             'HabilidadesWindow.prepareBuilds'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('DpsWindow')" + request, "\n    component('HabilidadesWindow')" + request, "component('HabilidadesWindow')?.setTransport"),
            (add_before, "        if (command === 'dps') component('DpsWindow')?.serverEvent?.(text);",
             "        if (command === 'skillb') component('HabilidadesWindow')?.serverEvent?.(text);\n", "command === 'skillb'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tDpsWindow: TOP_LEFT,', '\n\tHabilidadesWindow: TOP_LEFT,', 'HabilidadesWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    assert HOOK in (rb / 'src/UI/Components/SkillList/SkillListCommon.js').read_text(encoding='utf-8')
    print('installed Habilidades window (no lugar da SkillListV2)')
