"""Barra de buffs (épicos 87 e 104, patches/BuffBar.*): espaços fixos de Cozinha e Alquimia e tooltip que explica cada efeito.
Aplicado depois de hotbar.py (configuração e lugar, #1761), atributos.py (StatusIcons.look), tooltips.py (SkillTooltip), alquimia.py e cozinha.py (dados, CozinhaMesa e a ponte).
Servidor: `@statui efeito` (attributes_edit.cpp) e o ícone 22917 da cabeça de orc (#1740, apply-midgard.py, no status.cpp)."""
from pathlib import Path
import shutil
import sys

from selo import add_after

# Onde fica o ícone i: os espaços fixos guardam `reserved` px no alto da primeira coluna; as outras usam a altura toda, até `floor`.
PLACE = '''/** Espaço guardado no alto da primeira coluna (BuffBar.js, #1428). */
StatusIcons.reserved = 0;
/** Até que altura da tela os ícones descem, em px; 0 = até o pé (BuffBar.js: para em cima do botão Atalhos, #1757). */
StatusIcons.floor = 0;
/** Fora da lateral, quem põe os ícones é o BuffBar.js (#1761): devolve verdadeiro. */
StatusIcons.place = null;
function placeIcon(element, i) {
	if (StatusIcons.place?.(element, i)) return;
	// The screen height left below the icons, in window units (UI/UIScale.js)
	const height = ((StatusIcons.floor || Renderer.height) - 166) / StatusIcons.scale;
	const rows = Math.max(1, Math.floor(height / 36)), first = Math.max(1, Math.floor((height - StatusIcons.reserved) / 36));
	const rest = i - first;
	element.style.top = `${rest < 0 ? StatusIcons.reserved + i * 36 : (rest % rows) * 36}px`;
	element.style.right = `${rest < 0 ? 0 : (1 + Math.floor(rest / rows)) * 45}px`;
}

'''
RESET_OLD = '''	const count = elements.length;
	let x = 0;
	let y = 0;

	// The screen height left below the icons, in window units (UI/UIScale.js)
	const height = (Renderer.height - 166) / StatusIcons.scale;

	for (let i = 0; i < count; ++i, y += 36) {
		if (y > height) {
			y = 0;
			x += 45;
		}

		const element = elements[i];
		element.style.top = `${y}px`;
		element.style.right = `${x}px`;
	}
'''
RESET_NEW = '''	for (let i = 0; i < elements.length; ++i) placeIcon(elements[i], i);
'''
ADD_OLD = '''	// The screen height left below the icons, in window units (UI/UIScale.js)
	const max = Math.max(1, ((Renderer.height - 166) / StatusIcons.scale / 36) | 0);
	const count = elements.length;
	const x = ((count / max) | 0) * 45;
	const y = (count % max) * 36;

	element.style.top = `${y}px`;
	element.style.right = `${x}px`;
'''
ADD_NEW = '''	placeIcon(element, elements.length);
'''
RESET_AT = '''/**
 * Reset elements position.
'''

# Efeitos que o jogo não mostra e nós mostramos: ícone (faixa 20000-22999), figura, nome e texto. A figura vai embutida: o GRF não tem ícone para eles.
# Cabeça de orc: primeiro quadro do orcface.spr, em 32x32. Ícone novo aqui entra também no OWN do BuffBar.js.
OWN = [(22917, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAADIUlEQVR42u1XS0sbURT+8liLm0zcDDOWdlHGRVYWWowTSzGgm0Kl+AjFoq5ECXThIhgTXAgqUs1Kgg90U1yIIGqRGmvSRbOqJlkVdIbZODOb/gGdLuLcTmIyj1paCl4ISeaee77vnPPde88A9+MfD5f+4+Dgw18FDodfAwC8ThfOpBc1s/mJoTGXE39ep8AMS9mys0vEaxc4yHMQBdXSIcNSYFifbSJuO+BTyX4CzrA+0w8AiIKKIM+BYSnLkrmtIppK9mN15ZCAW2fgF4nBty8s7d1m0Qd5rgK8oyMAurnJNonVlUMEec40C6YZMNbcCGyHhN3hNoveOKSLS0eOjaUw04LXLHqG9ZFvAPh+cemYyG9rwBiJne1XLwAr4d4iEI3HNFlSkM8WK4BFQa2Inm5uqkusel0+W4QsKYjGY5ppCaLxmNYTCZH/WxsZMGzIUpTVc8aRzxZh9BmNx7SFxLSrrga2NjJobWsBAPREQjg5LkE/CXVQ6eISuUyBEMllCmBYX8X8yXEJoqCgJxIi5PLZorkIFxLTrpn0opbPFgkJhqWQzxbRsO7B5x8lYvtgnCuDrH5CkOdw/r6Ec5TnA40eyG6F+NDB/TR162h217rN/DRlSK0CP01hl7lCoNGD+d52zPe2Izm6TGySo8vkeaDRg13mCn6agigoxKYWuGk/EI3HtNa2FoiCQi4YUVCJ0+pzQi9Vta2eQWPdjf2A5TaUJQWioIBubsLa7Dj6B5+DYalbSmdYCkGew9rs+M0OUSBLyt3OAT39sqQglykgvXdE5tbntm+iVLE+t00Emd47Qi5TgCyV19YSni0CC4lplyyVU6hr4ix1WvdW1J/pNn6aImur0287A8aFDaVrdPV14yx1ClFQMZkaIXaTqRGIgoqz1Cm6+rrRULq23aK5rY/Uch2X9nfQORAgz6o1oNt1DgSwtL9DtHPnlmxiaMyl32QfN79haX8Hj588qinW469f0LXZ7ahBtdWU3jjSwpFhvHn3suLUM17XYlsLwpFh8K+e/bmmtJpEOf0KGMM1bSyBE3DH7wX1HD99eP+G9x+Pn7RdmOO7ACNFAAAAAElFTkSuQmCC',
        'Cabeça de orc', 'Só muda a aparência: a cabeça vira a de um orc por 20 minutos. O tempo só corre com o personagem no jogo. Para tirar antes, use Cure Free')]
LOAD = "	Client.loadFile(`data/texture/effect/${iconName}`, data => {\n"
LOAD_OWN = '''	if (iconName.startsWith('data:')) { // figura embutida (buffs.py, #1740)
		const own = new Image();
		own.onload = () => { if (_status[index] && !_status[index].img) addResizedStatusIcon(own, index); };
		own.src = iconName;
		return;
	}
'''


def swap(source, old, new, path):
    if source.count(old) != 1:
        sys.exit(f'buffs: trecho não achado em {path}: {old[:60]!r}')
    return source.replace(old, new, 1)


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/StatusIcons'
    for name in ('BuffBar.js', 'BuffBar.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    path = dst / 'StatusIcons.js'
    source = path.read_text(encoding='utf-8')
    if 'placeIcon(' not in source:
        source = swap(source, RESET_AT, PLACE + RESET_AT, path)
        source = swap(source, RESET_OLD, RESET_NEW, path)
        source = swap(source, ADD_OLD, ADD_NEW, path)
        source = swap(source, "	state.className = 'state';\n", "	state.className = 'state';\n	state.dataset.icon = index; // BuffBar.js: o tooltip sabe qual é\n", path)
        path.write_text(source, encoding='utf-8', newline='\n')
    if "startsWith('data:')" not in source:
        path.write_text(swap(source, LOAD, LOAD_OWN + LOAD, path), encoding='utf-8', newline='\n')
    path = rb / 'src/DB/Status/StatusInfo.js'
    source = path.read_text(encoding='utf-8')
    if '#1740' not in source:
        block = ''.join(f"StatusInfo[{icon}] = {{ icon: '{art}', haveTimeLimit: 1, posTimeLimitStr: 2, descript: [['{name}', COLOR_TITLE_DEBUFF], ['%s', COLOR_TIME], ['{text}']] }}; // #1740\n"
                        for icon, art, name, text in OWN)
        path.write_text(swap(source, 'export default StatusInfo;', block + '\nexport default StatusInfo;', path), encoding='utf-8', newline='\n')
    path = rb / 'src/Engine/MapEngine.js'
    source = path.read_text(encoding='utf-8')
    source = add_after(source, "import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';", "\nimport 'UI/Components/StatusIcons/BuffBar.js'; // barra de buffs (#1428, #1429)", 'StatusIcons/BuffBar.js', path)
    path.write_text(source, encoding='utf-8', newline='\n')
    path = rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs'
    source = path.read_text(encoding='utf-8')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    source = add_after(source, "    component('CozinhaReceitas')" + request, "\n    component('StatusIcons')" + request, "component('StatusIcons')?.setTransport", path)
    path.write_text(source, encoding='utf-8', newline='\n')
    print('installed buff bar')
