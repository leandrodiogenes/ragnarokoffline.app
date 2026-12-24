"""Menu Esc novo e tela de morte (épico 31: #427, #428, #419, #420).

Copia patches/MenuEsc.js e patches/TelaMorte.js para src/UI/Components/MenuEsc/ e liga no componente Escape, que continua o mesmo
para o EscapeRouter, o botão Opção da HUD e o MapEngine:
- Escape.init termina com MenuEsc.attach(this): o menu novo é desenhado no shadow root do Escape e a janela antiga fica escondida;
  os botões dela viram cartões (por isso roda por ÚLTIMO no apply.py: todo botão que outro script acrescentou já está lá).
- Escape.onKeyDown deixa o menu fechar uma camada por Esc (menu de contexto, busca, configuração) antes de fechar.
- Escape.showDeathMenu abre a tela de morte própria (TelaMorte) no lugar do menu; resetMenu/onRemove a escondem.
- Entity.js haveSiegfriedItem aceita os quatro Tokens do grupo TOKEN_OF_SIEGFRIED e a Luz da Regeneração (#420).
Idempotente.
"""
from pathlib import Path
import shutil
import sys
from selo import add_after

OLD_SIEGFRIED = """function haveSiegfriedItem() {
	const itemInfo = Inventory.getItemById(7621);

	if (Session.IsPKZone || Session.IsSiegeMode || Session.IsEventPVPMode) {
		return false;
	} else if (itemInfo && itemInfo.count > 0) {
		return true;
	} else {
		return false;
	}
}"""
NEW_SIEGFRIED = """function haveSiegfriedItem() {
	if (Session.IsPKZone || Session.IsSiegeMode || Session.IsEventPVPMode) {
		return false;
	}
	// O servidor (pc_revive_item) aceita qualquer Token do grupo TOKEN_OF_SIEGFRIED e, sem Token, a Luz da Regeneração (#420).
	return [7621, 6293, 6316, 25310].some(id => (Inventory.getItemById(id)?.count || 0) > 0) || Boolean(StatusIcons.look?.(580));
}"""


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/MenuEsc'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('MenuEsc.js', 'TelaMorte.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)

    path = rb / 'src/UI/Components/Escape/Escape.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "import MenuHooks from 'UI/MenuHooks.js';",
                  "\nimport MenuEsc from 'UI/Components/MenuEsc/MenuEsc.js';\nimport TelaMorte from 'UI/Components/MenuEsc/TelaMorte.js';",
                  "UI/Components/MenuEsc/MenuEsc.js", path)
    s = add_after(s, "\t// Start hidden\n\tthis._host.style.display = 'none';",
                  "\n\tMenuEsc.attach(this); // Menu Esc novo (épico 31): desenha no shadow root e esconde a janela antiga",
                  "MenuEsc.attach(this)", path)
    s = add_after(s, "Escape.onKeyDown = function onKeyDown(event) {",
                  "\n\tif ((event.which === KEYS.ESCAPE || event.key === 'Escape') && MenuEsc.onEscape(event)) {\n"
                  "\t\treturn; // uma camada do menu por Esc: menu de contexto, busca, configuração\n\t}",
                  "MenuEsc.onEscape(event)", path)
    s = add_after(s, "Escape.showDeathMenu = function showDeathMenu(hasSiegfried) {",
                  "\n\tTelaMorte.show(Escape); // tela de morte própria (#419): as opções de reviver saíram do menu Esc\n\treturn;",
                  "TelaMorte.show(Escape)", path)
    s = add_after(s, "Escape.resetMenu = function resetMenu() {", "\n\tTelaMorte.hide();", "resetMenu() {\n\tTelaMorte.hide();", path)
    s = add_after(s, "Escape.onRemove = function onRemove() {", "\n\tTelaMorte.hide();", "onRemove() {\n\tTelaMorte.hide();", path)
    path.write_bytes(s.encode('utf-8'))

    # #429: aviso do servidor de quem matou o personagem (`@@event morte ...`) vai para a tela de morte
    bridge = rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs'
    b = bridge.read_text(encoding='utf-8')
    b = add_after(b, "    Windows.listen((command, text) => {",
                  "\n        if (command === 'morte') globalThis.__telaMorte?.killer?.(text); // tela de morte: quem matou (#429)",
                  "globalThis.__telaMorte?.killer", bridge)
    bridge.write_bytes(b.encode('utf-8'))

    path = rb / 'src/Engine/MapEngine/Entity.js'
    s = path.read_text(encoding='utf-8')
    # O upstream já aceita os Tokens e a Luz da Regeneração (canResurrect, Resurrection.js) desde o merge de 2026-12.
    if NEW_SIEGFRIED not in s and 'canResurrect(' not in s:
        if s.count(OLD_SIEGFRIED) != 1:
            sys.exit('menu_esc: haveSiegfriedItem não encontrado em Entity.js')
        s = s.replace(OLD_SIEGFRIED, NEW_SIEGFRIED)
        if "import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';" not in s:
            sys.exit('menu_esc: Entity.js sem import do StatusIcons')
        path.write_bytes(s.encode('utf-8'))
    print('menu_esc: Menu Esc novo, tela de morte e Tokens de Siegfried installed')
