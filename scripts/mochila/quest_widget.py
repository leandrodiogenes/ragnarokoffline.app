"""Lista de quests na tela (QuestWindow, embaixo do minimapa) fora do Esc e configurável (#377).

O widget amarelo das quests ativas é um GUIComponent focável, então o roteador do Esc o
escolhia como "janela da frente" e o primeiro Esc o escondia em vez de abrir o menu.

  1. QuestWindow: needFocus = false e escapeManaged = false (HUD, como o Alvo do Auto Caça);
  2. preferência própria `QuestWidget` { show, right, top }: mostrar/ocultar e posição
     (distância da direita e do topo). Na 1ª vez herda o "mostrar" da janela de Quests;
  3. aba "Lista de quests" em Esc → Atalhos da HUD (HudButtonDock.addPanel);
  4. QuestCommon: o checkbox da janela de Quests lê e grava o mesmo `QuestWidget.show`
     (antes cada um tinha sua cópia da preferência e a troca de mapa trazia a lista de volta).

#140 (2026-12-14): o usuário decidiu tirar a lista da tela de vez. Ela fica sempre escondida, a aba "Lista de quests"
dos Atalhos da HUD e o checkbox "Show Quest" da janela de Quests saíram; a preferência `QuestWidget` não é mais lida.
Idempotente (guarda "quest-widget"); falha alto
se uma âncora mudar.
"""
import sys

GUARD = "quest-widget"

QW_MOUSE_OLD = "QuestWindow.mouseMode = GUIComponent.MouseMode.CROSS;\n"
QW_MOUSE_NEW = QW_MOUSE_OLD + r"""
// quest-widget (#377, #140): a lista amarela de quests na tela foi removida (decisão do usuário, 2026-12-14).
// Fica sempre escondida; a janela de Quests (Alt+U) continua. HUD, fora do Esc.
QuestWindow.needFocus = false;
QuestWindow.escapeManaged = false;
function placeWidget() {
	if (QuestWindow.__active && QuestWindow.ui) QuestWindow.ui.hide();
}
/** O checkbox "Show Quest" da janela de Quests saiu (Quest.css); estas duas ficam para o QuestCommon. */
QuestWindow.shown = () => false;
QuestWindow.setShown = function setShown() { placeWidget(); };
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
    _patch(quest / "Quest/QuestWindow.js", [(QW_MOUSE_OLD, QW_MOUSE_NEW), (QW_APPEND_OLD, QW_APPEND_NEW)])
    _patch(quest / "QuestCommon.js", QC_EDITS)
    css = quest / "Quest/Quest.css"
    c = css.read_text(encoding="utf-8")
    if GUARD not in c:
        c = c.rstrip("\n") + (
            "\n/* quest-widget (#140): a lista de quests na tela foi removida; sem o checkbox Show Quest */\n"
            "#Quest .quest-bottom-panel .toggle-quest-list, #Quest .quest-bottom-panel .toggle-quest-text { display: none; }\n")
        css.write_text(c, encoding="utf-8", newline="\n")
    print("quest list: removed from the screen, Quest window keeps working (#377, #140)")
