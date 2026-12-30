"""Instala o Medidor de DPS nativo (épico 36, #598) depois de treino.py: motor, janela, faixa, ícone da HUD e ponte @dpsui."""
from pathlib import Path
import shutil
from selo import add_after, add_before


def skill_names_js(root: Path) -> str:
    """Golpes internos do servidor (WL_CHAINLIGHTNING_ATK, WL_TETRAVORTEX_FIRE...) não têm nome no client: o medidor mostrava
    "Skill #2215". PAIS leva cada um à skill de origem (nome do client); DESC é a descrição do rAthena, para o resto (#801)."""
    import json
    import re
    db = root / 'vendor/rathena/db/re/skill_db.yml'
    names, desc, cur = {}, {}, None
    if db.exists():
        for line in db.read_text(encoding='utf-8').splitlines():
            m = re.match(r'  - Id: (\d+)$', line)
            if m:
                cur = int(m.group(1))
                continue
            m = re.match(r'    Name: (\S+)$', line)
            if m and cur is not None:
                names[cur] = m.group(1)
                continue
            m = re.match(r'    Description: (.+)$', line)
            if m and cur is not None:
                desc[cur] = m.group(1).strip().strip('"')
                cur = None
    by_name = {v: k for k, v in names.items()}
    suf = re.compile(r'_(ATK\d?|ATTACK|FIRE|WATER|WIND|GROUND|EARTH|HIT|DMG|DAMAGE|EXPLOSION|BOMB|2|3|ATK_\w+)$')
    pais = {}
    for i, n in names.items():
        m = suf.search(n)
        if m and by_name.get(n[:m.start()], i) != i:
            pais[i] = by_name[n[:m.start()]]
    # SOMA (#1729): golpe interno -> skill que o jogador usou, do próprio servidor (skill_dummy2skill_id). Só o que é interno: a PAIS também
    # liga skills diferentes pelo nome (Dragon's Breath - Water), que não podem ser somadas.
    src = root / 'vendor/rathena/src/map/skill.cpp'
    soma, pend = {}, []
    if src.exists():
        body = re.search(r'\nuint16 skill_dummy2skill_id\(uint16 skill_id\) \{(.*?)\n\}', src.read_text(encoding='utf-8', errors='replace'), re.S)
        for kind, name in re.findall(r'(case|return) (\w+)[:;]', body.group(1) if body else ''):
            if kind == 'case':
                pend.append(name)
                continue
            soma.update({by_name[n]: by_name[name] for n in pend if n in by_name and name in by_name})
            pend = []
    return ('// Gerado por scripts/mochila/dps.py a partir de vendor/rathena/db/re/skill_db.yml. Não editar.\n'
            f'export const PAIS = {json.dumps(pais, separators=(",", ":"))};\n'
            f'export const SOMA = {json.dumps(soma, separators=(",", ":"))};\n'
            f'export const DESC = {json.dumps(desc, ensure_ascii=False, separators=(",", ":"))};\n')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/DpsWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('DpsMeter.js', 'DpsIcons.js', 'DpsWindow.js', 'DpsWindow.html', 'DpsWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    (dst / 'DpsSkillNames.js').write_text(skill_names_js(root), encoding='utf-8', newline='\n')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import TreinoWindow, { treinoIcon } from 'UI/Components/TreinoWindow/TreinoWindow.js';",
             "\nimport DpsWindow, { dpsIcon, dpsStrip } from 'UI/Components/DpsWindow/DpsWindow.js';", 'UI/Components/DpsWindow/DpsWindow.js'),
            (add_after, '\t\t\ttreinoIcon.prepare();', '\n\t\t\tDpsWindow.prepare();\n\t\t\tdpsIcon.prepare();\n\t\t\tdpsStrip.prepare();', 'DpsWindow.prepare();'),
            (add_after, '\t\ttreinoIcon.append();', '\n\t\tdpsIcon.append();', 'dpsIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: treinoIcon, label: 'Campo de Treino', rank: 21 });",
             "\n\t\t\tHudButtonDock.register({ icon: dpsIcon, label: 'Medidor de DPS', rank: 22 });", "HudButtonDock.register({ icon: dpsIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('TreinoWindow')" + request,
             "\n    component('DpsWindow')" + request, "component('DpsWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'dps') component('DpsWindow')?.serverEvent?.(text);\n", "command === 'dps'"),
        ],
        # #613: o equipamento de cada luta sai da lista do Equipamento (vestido de verdade), não da mochila
        'src/UI/Components/Equipment/EquipmentCommon.js': [
            (add_before, '\t\tconst root = Component.getRoot();\n\t\tconst selector = getSelectorFromLocation(location);',
             '\t\titem.__worn = location;   // Medidor de DPS: onde está vestido\n', 'item.__worn = location;'),
            (add_after, '\tComponent.getWorn = index => _list[index] || null;',
             '\n\t// Medidor de DPS: tudo o que está vestido\n\tComponent.getWornList = () => Object.values(_list);', 'Component.getWornList'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tTreinoWindow: TOP_LEFT,', '\n\tDpsIcon: TOP_RIGHT,\n\tDpsStrip: TOP_LEFT,\n\tDpsWindow: TOP_LEFT,', 'DpsWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Medidor de DPS window, strip and HUD icon')
