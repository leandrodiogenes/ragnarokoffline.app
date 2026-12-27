"""Barra de buffs (épico 87, patches/BuffBar.*): espaços fixos de Cozinha e Alquimia e tooltip que explica cada efeito.
Aplicado depois de atributos.py (StatusIcons.look), tooltips.py (SkillTooltip), alquimia.py e cozinha.py (dados, CozinhaMesa e a ponte).
Servidor: `@statui efeito` (attributes_edit.cpp)."""
from pathlib import Path
import shutil
import sys

from selo import add_after

# Onde fica o ícone i: os espaços fixos guardam `reserved` px no alto da primeira coluna; as outras usam a altura toda.
PLACE = '''/** Espaço guardado no alto da primeira coluna (BuffBar.js, #1428). */
StatusIcons.reserved = 0;
function placeIcon(element, i) {
	// The screen height left below the icons, in window units (UI/UIScale.js)
	const height = (Renderer.height - 166) / StatusIcons.scale;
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
