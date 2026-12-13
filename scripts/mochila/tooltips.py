"""Tooltips de monstro e de mapa (#371, #375, épico 25) e a janela Esc → Tooltips.

Copia para src/UI/Components/Tooltips/: HoverPlace e TooltipPrefs (também pelo tooltip.py, que o ItemTooltip usa),
HoverCard (caixa comum, fixar), WorldData (dados), MobTooltip, MapTooltip e TooltipConfig (janela do menu Esc).
Quem mostra (Atlas, Caçadas, Bestiário, Bossnia) importa direto; aqui só a janela de configuração entra no jogo:
MapEngine (prepare), UIScale e o botão "Tooltips" no menu Esc, depois de "Caixa de Itens" (caixa.py). Idempotente.
Tooltip de habilidade (#553, épico 38): SkillTooltip; liga na árvore de habilidades (no lugar da caixa antiga no hover,
seguindo o "view skill info") e na barra de atalhos (slot de habilidade ganha data-tip-skill). O Auto Caça liga sozinho.
"""
from pathlib import Path
import shutil
from selo import add_after, add_before

FILES = ("HoverPlace.js", "TooltipPrefs.js", "HoverCard.js", "WorldData.js", "MobTooltip.js", "MapTooltip.js", "TooltipConfig.js",
         "SkillTooltip.js", "SkillDescPT.json")

# Árvore de habilidades: a caixa antiga do hover sai (o SkillTooltip mostra no lugar; o clique direito continua abrindo a antiga).
OLD_SKILL_HOVER = ("\t\t\t\t\t\tif (SkillDescription.uid !== skillID) {\n"
                   "\t\t\t\t\t\t\tSkillDescription.append();\n"
                   "\t\t\t\t\t\t\tSkillDescription.setSkill(skillID);\n"
                   "\t\t\t\t\t\t}\n")
NEW_SKILL_HOVER = "\t\t\t\t\t\tvoid skillID; // #553: o SkillTooltip mostra a descrição no hover (no lugar da caixa antiga)\n"


def skill_hover(s, path):
    if NEW_SKILL_HOVER in s:
        return s
    if s.count(OLD_SKILL_HOVER) != 1:
        raise SystemExit(f'tooltips: hover antigo da árvore não achado em {path}')
    return s.replace(OLD_SKILL_HOVER, NEW_SKILL_HOVER)


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/Tooltips'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches' / name, dst / name)
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import AtlasWindow, { atlasIcon, atlasQuick } from 'UI/Components/AtlasWindow/AtlasWindow.js';",
             "\nimport TooltipConfig from 'UI/Components/Tooltips/TooltipConfig.js';", 'UI/Components/Tooltips/TooltipConfig.js'),
            (add_after, '\t\t\tatlasQuick.prepare();', '\n\t\t\tTooltipConfig.prepare();', 'TooltipConfig.prepare();'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tAtlasWindow: TOP_LEFT,', '\n\tTooltipConfig: TOP_LEFT,', 'TooltipConfig: TOP_LEFT'),
        ],
        'src/UI/Components/Escape/Escape.html': [
            (add_after, '<button class="caixa-cfg" title="Preço da Caixa de Itens no Vendedor de Caixas (Prontera)">Caixa de Itens</button>',
             '\n\t\t<button class="tooltips-cfg" title="Tooltips de item, monstro e mapa: o que mostram e como fixar">Tooltips</button>',
             'class="tooltips-cfg"'),
        ],
        'src/UI/Components/Escape/Escape.js': [
            (add_after, "UIManager.getComponent('CaixaConfig').open();\n\t});",
             "\n\troot.querySelector('.tooltips-cfg').addEventListener('click', function () {\n"
             "\t\tEscape._host.style.display = 'none';\n"
             "\t\tUIManager.getComponent('TooltipConfig').open();\n\t});",
             "UIManager.getComponent('TooltipConfig').open()"),
        ],
        # #553: árvore de habilidades mostra o SkillTooltip (com "view skill info" ligado, como a caixa antiga)
        'src/UI/Components/SkillList/SkillListCommon.js': [
            (add_after, "import SkillDescription from 'UI/Components/SkillDescription/SkillDescription.js';",
             "\nimport SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js'; // #553",
             "import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js'"),
            (add_before, "\t\tcontainer.addEventListener('contextmenu', e => {\n",
             "\t\t// #553: tooltip de habilidade no padrão no hover (\"view skill info\" liga/desliga, como a caixa antiga)\n"
             "\t\tSkillTooltip.delegate(container, '.skill[data-index], tr[data-index]', el =>\n"
             "\t\t\t_preferences.skillInfo || (showDescOnMiniHover && _preferences.mini) ? parseInt(el.getAttribute('data-index'), 10) : null);\n",
             "SkillTooltip.delegate(container"),
        ],
        # #553: barra de atalhos: slot de habilidade ganha o id (data-tip-skill) e mostra o SkillTooltip
        'src/UI/Components/ShortCut/ShortCut.js': [
            (add_after, "import SkillDescription from 'UI/Components/SkillDescription/SkillDescription.js';",
             "\nimport SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js'; // #553",
             "import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js'"),
            (add_after, "\t_list[index].isSkill = isSkill;\n\t_list[index].ID = ID;\n",
             "\tif (isSkill) ui.setAttribute('data-tip-skill', ID); else ui.removeAttribute('data-tip-skill'); // #553\n",
             "ui.setAttribute('data-tip-skill', ID)"),
            (add_after, "ShortCut.init = function init() {\n\tconst root = ShortCut.getRoot();\n",
             "\tSkillTooltip.delegate(root, '[data-tip-skill]', el => parseInt(el.getAttribute('data-tip-skill'), 10)); // #553\n",
             "SkillTooltip.delegate(root, '[data-tip-skill]'"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        if file.endswith('SkillListCommon.js'):
            s = skill_hover(s, path)
        if file.endswith('Escape.js'):  # o botão novo esconde/mostra junto com os outros
            s = s.replace('.hotkey, .hud-layout, .caixa-cfg, .hooked', '.hotkey, .hud-layout, .caixa-cfg, .tooltips-cfg, .hooked')
        path.write_bytes(s.encode('utf-8'))
    css = rb / 'src/UI/Components/Escape/Escape.css'
    c = css.read_text(encoding='utf-8')
    if '#Escape .container .tooltips-cfg' not in c:
        c += ('\n#Escape .container .tooltips-cfg { border: 1px solid #8f7748; border-radius: 4px; background: linear-gradient(#59482b,#2e2a24);'
              ' color: #fff0c8; font: bold 12px Arial; cursor: pointer; }\n')
        css.write_text(c, encoding='utf-8', newline='\n')
    print('tooltips: MobTooltip, MapTooltip and Esc > Tooltips installed')
