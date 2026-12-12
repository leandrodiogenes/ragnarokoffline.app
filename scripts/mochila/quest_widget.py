"""Lista de quests na tela (QuestWindow, embaixo do minimapa) fora do Esc e configurável (#377).

O widget amarelo das quests ativas é um GUIComponent focável, então o roteador do Esc o
escolhia como "janela da frente" e o primeiro Esc o escondia em vez de abrir o menu.

  1. QuestWindow: needFocus = false e escapeManaged = false (HUD, como o Alvo do Auto Caça);
  2. preferência própria `QuestWidget` { show, right, top }: mostrar/ocultar e posição
     (distância da direita e do topo). Na 1ª vez herda o "mostrar" da janela de Quests;
  3. aba "Lista de quests" em Esc → Atalhos da HUD (HudButtonDock.addPanel);
  4. QuestCommon: o checkbox da janela de Quests lê e grava o mesmo `QuestWidget.show`
     (antes cada um tinha sua cópia da preferência e a troca de mapa trazia a lista de volta).

O refazer visual do widget fica para o #140. Idempotente (guarda "quest-widget"); falha alto
se uma âncora mudar.
"""
import sys

GUARD = "quest-widget"

QW_IMPORT_OLD = "import GUIComponent from 'UI/GUIComponent.js';\n"
QW_IMPORT_NEW = QW_IMPORT_OLD + "import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';\n"

QW_MOUSE_OLD = "QuestWindow.mouseMode = GUIComponent.MouseMode.CROSS;\n"
QW_MOUSE_NEW = QW_MOUSE_OLD + r"""
// quest-widget (#377): HUD, fora do Esc; mostrar e posição em Esc → Atalhos da HUD → Lista de quests.
QuestWindow.needFocus = false;
QuestWindow.escapeManaged = false;
const QW_START = { right: 50, top: 250 };
const _widget = Preferences.get('QuestWidget', { show: _preferences.showwindow !== false, ...QW_START }, 1.0);
function placeWidget() {
	const host = QuestWindow._host;
	if (!host) return;
	host.style.left = 'auto';
	host.style.right = `${_widget.right}px`;
	host.style.top = `${_widget.top}px`;
	if (!QuestWindow.__active || !QuestWindow.ui) return;
	if (_widget.show) QuestWindow.ui.show();
	else QuestWindow.ui.hide();
}
/** A janela de Quests (checkbox) e a aba da HUD usam a mesma preferência. */
QuestWindow.shown = () => _widget.show !== false;
QuestWindow.setShown = function setShown(on) {
	_widget.show = !!on;
	_widget.save();
	placeWidget();
};
function questWidgetSettings() {
	const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
	const box = make('div'), grid = make('div', 'grid'), show = make('input'), showLabel = make('label', 'check');
	const reset = make('button', 'reset-target', 'Restaurar posição');
	const save = () => { _widget.save(); placeWidget(); };
	const number = (key, max, text) => {
		const input = make('input');
		Object.assign(input, { type: 'number', min: 0, max, step: 10 });
		input.addEventListener('change', () => { _widget[key] = Math.max(0, Math.min(max, Math.round(Number(input.value) || 0))); save(); });
		const label = make('label');
		label.append(make('span', '', text), input);
		grid.append(label);
		return input;
	};
	show.type = 'checkbox';
	show.addEventListener('change', () => QuestWindow.setShown(show.checked));
	showLabel.append(show, make('span', '', 'Mostrar a lista de quests na tela'));
	const right = number('right', 2400, 'Distância da direita (px)');
	const top = number('top', 1600, 'Distância do topo (px)');
	reset.addEventListener('click', () => { Object.assign(_widget, QW_START); save(); refresh(); });
	box.append(showLabel, grid, make('p', 'hint', 'A lista amarela das quests ativas, embaixo do minimapa. O Esc não a fecha. O checkbox da janela de Quests liga e desliga a mesma lista.'), reset);
	function refresh() {
		show.checked = QuestWindow.shown();
		right.value = _widget.right;
		top.value = _widget.top;
	}
	refresh();
	return box;
}
HudButtonDock.addPanel('Lista de quests', questWidgetSettings);
"""

QW_APPEND_OLD = (
    "QuestWindow.onAppend = function onAppend() {\n"
    "\tif (!_preferences.showwindow) {\n"
    "\t\tthis.ui.hide();\n"
    "\t}\n"
    "};\n"
)
QW_APPEND_NEW = (
    "QuestWindow.onAppend = function onAppend() {\n"
    "\tplaceWidget(); // quest-widget (#377)\n"
    "};\n"
)

QC_EDITS = [
    ("\t\t\tconst checkbox_background = _preferences.showwindow ? 'checkbox_on' : 'checkbox_off';\n",
     "\t\t\tconst checkbox_background = questWindow.shown() ? 'checkbox_on' : 'checkbox_off'; // quest-widget (#377)\n"),
    ("\t\tif (_preferences.showwindow) {\n"
     "\t\t\tcheckbox_background = 'checkbox_off';\n"
     "\t\t\tquestWindow.ui.hide();\n"
     "\t\t} else {\n"
     "\t\t\tcheckbox_background = 'checkbox_on';\n"
     "\t\t\tquestWindow.ui.show();\n"
     "\t\t}\n"
     "\t\t_preferences.showwindow = !_preferences.showwindow;\n"
     "\t\t_preferences.save();\n",
     "\t\t// quest-widget (#377): a mesma preferência da aba Lista de quests (Atalhos da HUD)\n"
     "\t\tconst nowShown = !questWindow.shown();\n"
     "\t\tcheckbox_background = nowShown ? 'checkbox_on' : 'checkbox_off';\n"
     "\t\tquestWindow.setShown(nowShown);\n"),
]


def _patch(path, edits):
    raw = path.read_bytes()
    s = raw.decode("utf-8").replace("\r\n", "\n")
    if GUARD in s:
        return
    for old, new in edits:
        if s.count(old) != 1:
            sys.exit(f"quest_widget: anchor not unique in {path.name}: {old[:70]!r}")
        s = s.replace(old, new, 1)
    path.write_text(s, encoding="utf-8", newline="\r\n" if b"\r\n" in raw else "\n")


def apply(root, rb):
    quest = rb / "src/UI/Components/Quest"
    _patch(quest / "Quest/QuestWindow.js", [(QW_IMPORT_OLD, QW_IMPORT_NEW), (QW_MOUSE_OLD, QW_MOUSE_NEW), (QW_APPEND_OLD, QW_APPEND_NEW)])
    _patch(quest / "QuestCommon.js", QC_EDITS)
    print("quest list: out of Esc, show/position in Atalhos da HUD (#377)")
