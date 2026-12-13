"""Abas da Mochila (InventoryV3): "Todos" + as categorias da Kafra, em português,
última aba lembrada e peso dos itens da aba.

Abas (id interno em data-tabid; a ordem dos botões é só visual):
  Todos(4) · Consumíveis(0) · Cash(9) · Armaduras(5) · Armas(6) · Munição(7) ·
  Cartas(8) · Outros(2) · Favoritos(3)
Os ids 0/2/3 são os nativos (USABLE/ETC/FAV): o resto do client que olha para
`Component.TAB.FAV` continua certo. O 1 (EQUIP) deixa de existir como aba
(Armaduras + Armas, como na Kafra); preferência salva nele cai em "Todos".
Categorias = as da Kafra (StorageCommon.getItemTab). Favorito aparece em
"Todos" e "Favoritos" (como o nativo, fica fora das outras).

  1. InventoryV3.html: botões novos com texto + o peso da aba na toolbar;
  2. InventoryCommon.js: `_invInTab` decide o que aparece; troca de aba lê o
     data-tabid e SALVA a preferência na hora; ao abrir de novo a janela a aba
     salva é remarcada (`_invMarkTab` no init e no onAppend); `getTab` devolve
     a posição do botão marcado (o gamepad usa a posição);
  3. peso da aba: soma (peso unitário da descrição × quantidade) dos itens da
     aba, recalculado a cada mudança da lista (`_invWeightSoon`);
  4. CSS: abas menores e com quebra de linha; a aba marcada sempre destacada
     (o tema antigo pintava a última aba de cinza por cima do .selected).
  5. ordenação "Nível" (nível requerido, maior primeiro; empate = nome), só nas
     abas Armaduras/Armas — nas outras a opção some e volta para "Ordem".
Roda DEPOIS do inventory.py (usa a busca/peso que ele instala). Idempotente;
falha alto se uma âncora mudar. Doc: ro-source/UI-PADROES.md (Mochila).
"""
import sys

GUARD = "/* inventory-tabs */"


def _sub(source, anchor, new, where, count=1):
    n = source.count(anchor)
    if n != count:
        sys.exit(f"inventory_tabs: anchor found {n}x (expected {count}) in {where}: {anchor[:80]!r}")
    return source.replace(anchor, new)


TABS_OLD = (
    '\t\t\t\t<button class="item tab" data-tab="item" data-text="1465"></button>\n'
    '\t\t\t\t<button class="equip tab" data-tab="equip" data-text="2050"></button>\n'
    '\t\t\t\t<button class="etc tab" data-tab="etc" data-text="1471"></button>\n'
    '\t\t\t\t<button class="fav tab" data-tab="fav" data-text="2051"></button>\n'
)
TABS_NEW = (
    '\t\t\t\t<button class="all tab" data-tab="all" data-tabid="4">Todos</button>\n'
    '\t\t\t\t<button class="item tab" data-tab="item" data-tabid="0">Consumíveis</button>\n'
    '\t\t\t\t<button class="cash tab" data-tab="cash" data-tabid="9">Cash</button>\n'
    '\t\t\t\t<button class="armor tab" data-tab="armor" data-tabid="5">Armaduras</button>\n'
    '\t\t\t\t<button class="arms tab" data-tab="arms" data-tabid="6">Armas</button>\n'
    '\t\t\t\t<button class="ammo tab" data-tab="ammo" data-tabid="7">Munição</button>\n'
    '\t\t\t\t<button class="card tab" data-tab="card" data-tabid="8">Cartas</button>\n'
    '\t\t\t\t<button class="etc tab" data-tab="etc" data-tabid="2">Outros</button>\n'
    '\t\t\t\t<button class="fav tab" data-tab="fav" data-tabid="3">Favoritos</button>\n'
)

HELPERS = """\t/* inventory-tabs: abas = categorias da Kafra + Todos (ids em data-tabid) */
\tconst _INV_ALL = 4;
\tfunction _invKafraTab(item) {
\t\tswitch (item.type) {
\t\t\tcase ItemType.HEALING:
\t\t\tcase ItemType.USABLE:
\t\t\tcase ItemType.DELAYCONSUME:
\t\t\t\treturn 0;
\t\t\tcase ItemType.CASH:
\t\t\t\treturn 9;
\t\t\tcase ItemType.ARMOR:
\t\t\tcase ItemType.SHADOWGEAR:
\t\t\tcase ItemType.PETEGG:
\t\t\t\treturn 5;
\t\t\tcase ItemType.WEAPON:
\t\t\tcase ItemType.PETARMOR:
\t\t\t\treturn 6;
\t\t\tcase ItemType.AMMO:
\t\t\t\treturn 7;
\t\t\tcase ItemType.CARD:
\t\t\t\treturn 8;
\t\t\tdefault:
\t\t\t\treturn 2;
\t\t}
\t}
\t/** O item aparece na aba aberta? `nativeTab` = getItemTab (FAV se favorito). */
\tfunction _invInTab(item, nativeTab) {
\t\tconst t = _preferences.tab;
\t\tif (t === _INV_ALL) return true;
\t\tif (t === Component.TAB.FAV) return nativeTab === Component.TAB.FAV;
\t\tif (nativeTab === Component.TAB.FAV) return false;
\t\treturn _invKafraTab(item) === t;
\t}
\tfunction _invTabButtons() {
\t\treturn Array.from(Component.getRoot().querySelectorAll('.tabs button'));
\t}
\t/** Marca a aba salva; aba que não existe mais (ex.: a antiga Equip) vira Todos. */
\tfunction _invMarkTab() {
\t\tconst buttons = _invTabButtons();
\t\tif (!buttons.length || buttons[0].dataset.tabid === undefined) return;
\t\tif (!buttons.some(b => +b.dataset.tabid === _preferences.tab)) {
\t\t\t_preferences.tab = _INV_ALL;
\t\t\ttry { _preferences.save(); } catch (_e) {}
\t\t}
\t\tbuttons.forEach(b => b.classList.toggle('selected', +b.dataset.tabid === _preferences.tab));
\t}
\t/** Peso dos itens da aba (mesma unidade da janela de status). */
\tlet _invWeightTimer = 0;
\tfunction _invWeightSoon() {
\t\tif (_invWeightTimer) return;
\t\t_invWeightTimer = setTimeout(() => {
\t\t\t_invWeightTimer = 0;
\t\t\tconst el = Component.getRoot()?.querySelector('.inv-tabweight');
\t\t\tif (!el) return;
\t\t\tlet sum = 0, n = 0;
\t\t\tfor (const item of Component.list) {
\t\t\t\tif (!item) continue;
\t\t\t\tconst native = favoriteTab && item.PlaceETCTab ? Component.TAB.FAV : getItemTab(item);
\t\t\t\tif (!_invInTab(item, native)) continue;
\t\t\t\tsum += _invStackWeight(item);
\t\t\t\tn++;
\t\t\t}
\t\t\tconst txt = (Math.round(sum * 10) / 10).toLocaleString('pt-BR');
\t\t\tel.textContent = `Peso: ${txt}`;
\t\t\tel.title = `Peso dos ${n} item(ns) desta aba (a busca não muda a soma)`;
\t\t}, 30);
\t}

"""


def apply(root, rb):
    base = rb / "src/UI/Components/Inventory"

    # ---- HTML ----
    path = base / "InventoryV3/InventoryV3.html"
    s = path.read_text(encoding="utf-8")
    if 'data-tabid="4"' not in s:
        s = _sub(s, TABS_OLD, TABS_NEW, "InventoryV3.html (tabs)")
        s = _sub(s, '\t\t\t\t\t<option value="weight">Peso</option>\n\t\t\t\t</select>\n',
                 '\t\t\t\t\t<option value="weight">Peso</option>\n\t\t\t\t</select>\n'
                 '\t\t\t\t<span class="inv-tabweight" title="Peso dos itens desta aba"></span>\n',
                 "InventoryV3.html (toolbar)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- JS ----
    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        s = _sub(s, "\tfunction getItemTab(item) {", HELPERS + "\tfunction getItemTab(item) {",
                 "InventoryCommon.js (helpers)")
        # o que aparece na aba aberta
        s = _sub(s, "\t\tif (tab === _preferences.tab && _invMatch(item)) {",
                 "\t\tif (_invInTab(item, tab) && _invMatch(item)) {", "InventoryCommon.js (addItemSub)")
        s = _sub(s, "\t\t\tif (getItemTab(item) === _preferences.tab) {",
                 "\t\t\tif (_invInTab(item, favoriteTab && item.PlaceETCTab ? Component.TAB.FAV : getItemTab(item))) {",
                 "InventoryCommon.js (addItem new_item)")
        # troca de aba: id do botão + salvar na hora
        s = _sub(s, "\t\tconst idx = Array.from(buttons).indexOf(this);\n\t\t_preferences.tab = parseInt(idx, 10);\n",
                 "\t\tconst idx = Array.from(buttons).indexOf(this);\n"
                 "\t\t_preferences.tab = this.dataset.tabid !== undefined ? parseInt(this.dataset.tabid, 10) : parseInt(idx, 10);\n"
                 "\t\ttry { _preferences.save(); } catch (_e) {} // inventory-tabs: lembra a última aba\n",
                 "InventoryCommon.js (onSwitchTab)")
        # marcar a aba salva no init e a cada abertura
        s = _sub(s, "\t\t\tconst allTabs = root.querySelectorAll('.tabs button');\n"
                    "\t\t\tif (allTabs[_preferences.tab]) {\n"
                    "\t\t\t\tallTabs[_preferences.tab].classList.add('selected');\n"
                    "\t\t\t}\n",
                 "\t\t\tconst allTabs = root.querySelectorAll('.tabs button');\n"
                 "\t\t\tif (allTabs[0] && allTabs[0].dataset.tabid !== undefined) _invMarkTab();\n"
                 "\t\t\telse if (allTabs[_preferences.tab]) {\n"
                 "\t\t\t\tallTabs[_preferences.tab].classList.add('selected');\n"
                 "\t\t\t}\n",
                 "InventoryCommon.js (init selected)")
        s = _sub(s, "\tComponent.onAppend = function OnAppend() {\n\t\tconst root = Component.getRoot();\n",
                 "\tComponent.onAppend = function OnAppend() {\n\t\tconst root = Component.getRoot();\n"
                 "\t\tif (!tabSprite) { _invMarkTab(); _invWeightSoon(); } // inventory-tabs\n",
                 "InventoryCommon.js (onAppend)")
        # gamepad: posição do botão marcado
        s = _sub(s, "\tComponent.getTab = function getTab() {\n\t\treturn _preferences.tab;\n",
                 "\tComponent.getTab = function getTab() {\n"
                 "\t\tif (!tabSprite) {\n"
                 "\t\t\tconst pos = _invTabButtons().findIndex(b => b.classList.contains('selected'));\n"
                 "\t\t\tif (pos >= 0) return pos;\n"
                 "\t\t}\n"
                 "\t\treturn _preferences.tab;\n",
                 "InventoryCommon.js (getTab)")
        # peso: refeito ao redesenhar e a cada mudança da lista
        s = _sub(s, "\t\tconst list = _invSortList(Component.list);\n",
                 "\t\t_invWeightSoon(); // inventory-tabs\n\t\tconst list = _invSortList(Component.list);\n",
                 "InventoryCommon.js (requestFilter)")
        s = _sub(s, "\treturn UIManager.addComponent(Component);\n",
                 "\t// inventory-tabs: peso da aba acompanha a lista\n"
                 "\tfor (const _fn of ['addItem', 'removeItem', 'updateItem', 'setItems']) {\n"
                 "\t\tconst _orig = Component[_fn];\n"
                 "\t\tif (typeof _orig === 'function') {\n"
                 "\t\t\tComponent[_fn] = function (...args) { const r = _orig.apply(this, args); _invWeightSoon(); return r; };\n"
                 "\t\t}\n"
                 "\t}\n\n"
                 "\treturn UIManager.addComponent(Component);\n",
                 "InventoryCommon.js (wrap list changes)")
        path.write_text(s + "\n" + GUARD + "\n", encoding="utf-8", newline="\n")

    # ---- ordenação por nível requerido (só Armaduras/Armas) ----
    path = base / "InventoryV3/InventoryV3.html"
    s = path.read_text(encoding="utf-8")
    if 'value="level"' not in s:
        s = _sub(s, '\t\t\t\t\t<option value="type">Tipo</option>\n',
                 '\t\t\t\t\t<option value="type">Tipo</option>\n'
                 '\t\t\t\t\t<option value="level" hidden>Nível</option>\n',
                 "InventoryV3.html (sort level)")
        path.write_text(s, encoding="utf-8", newline="\n")
    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-tabs: nivel" not in s:
        s = _sub(s, "\t\telse if (key === 'amount') {",
                 "\t\telse if (key === 'level') { const _lv = it => globalThis.__itemSlot?.requiredLevel?.(it) || 0; "
                 "copy.sort((a, b) => (_lv(b) - _lv(a)) || _invName(a).localeCompare(_invName(b))); } // inventory-tabs: nivel\n"
                 "\t\telse if (key === 'amount') {",
                 "InventoryCommon.js (_invSortList level)")
        # a opção só existe nas abas de equipamento; fora delas volta para "Ordem"
        s = _sub(s, "\t/** Marca a aba salva; aba que não existe mais (ex.: a antiga Equip) vira Todos. */\n",
                 "\tfunction _invSortOptions() { // inventory-tabs: nivel só em Armaduras/Armas\n"
                 "\t\tconst sel = Component.getRoot()?.querySelector('.inv-sort');\n"
                 "\t\tif (sel) sel.value = Component._invSort || 'default'; // #263\n"
                 "\t\tconst opt = sel?.querySelector('option[value=\"level\"]');\n"
                 "\t\tif (!opt) return;\n"
                 "\t\tconst gear = _preferences.tab === 5 || _preferences.tab === 6;\n"
                 "\t\topt.hidden = !gear;\n"
                 "\t\tif (!gear && sel.value === 'level') { sel.value = 'default'; Component._invSort = 'default'; }\n"
                 "\t}\n"
                 "\t/** Marca a aba salva; aba que não existe mais (ex.: a antiga Equip) vira Todos. */\n",
                 "InventoryCommon.js (sort options)")
        s = _sub(s, "\t\tbuttons.forEach(b => b.classList.toggle('selected', +b.dataset.tabid === _preferences.tab));\n",
                 "\t\tbuttons.forEach(b => b.classList.toggle('selected', +b.dataset.tabid === _preferences.tab));\n"
                 "\t\t_invSortOptions();\n",
                 "InventoryCommon.js (_invMarkTab)")
        s = _sub(s, "\t\ttry { _preferences.save(); } catch (_e) {} // inventory-tabs: lembra a última aba\n",
                 "\t\ttry { _preferences.save(); } catch (_e) {} // inventory-tabs: lembra a última aba\n"
                 "\t\t_invSortOptions();\n",
                 "InventoryCommon.js (onSwitchTab)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- ordenação reaplicada quando a lista é recarregada ----
    # setItems (login, troca de mapa) desenha na ordem de chegada; o select
    # continuava mostrando a ordenação escolhida e o grid não.
    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-tabs: reordena" not in s:
        s = _sub(s, "\t// inventory-tabs: peso da aba acompanha a lista\n",
                 "\t// inventory-tabs: reordena — setItems desenha na ordem de chegada; se o select não\n"
                 "\t// está em 'Ordem', redesenha com a ordenação escolhida (lida do próprio select)\n"
                 "\t{\n"
                 "\t\tconst _origSetItems = Component.setItems;\n"
                 "\t\tComponent.setItems = function (...args) {\n"
                 "\t\t\tconst r = _origSetItems.apply(this, args);\n"
                 "\t\t\tconst sel = Component.getRoot()?.querySelector('.inv-sort');\n"
                 "\t\t\tif (sel) sel.value = Component._invSort || 'default'; // #263: a ordem salva desta aba\n"
                 "\t\t\tif ((Component._invSort || 'default') !== 'default') requestFilter();\n"
                 "\t\t\treturn r;\n"
                 "\t\t};\n"
                 "\t}\n"
                 "\t// inventory-tabs: peso da aba acompanha a lista\n",
                 "InventoryCommon.js (resort on setItems)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- botão de expandir a mochila sem o vale: mensagem clara (a nativa passava batida) ----
    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-tabs: vale de expansão" not in s:
        s = _sub(s, "\t\t\tChatBox.addText(DB.getMessage(3564), ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);\n\t\t\treturn false;\n",
                 "\t\t\t// inventory-tabs: vale de expansão — explica o que falta (Gym Pass é de PESO, não de slots)\n"
                 "\t\t\tChatBox.addText('Para aumentar a mochila (+10 espaços) tenha na mochila um Vale de Expansão de Mochila "
                 "(itens 25791, 25792 ou 25793). O Gym Pass aumenta o PESO máximo, não os espaços.', "
                 "ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);\n\t\t\treturn false;\n",
                 "InventoryCommon.js (onInventoryExpand)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- CSS ----
    path = base / "InventoryV3/InventoryV3.css"
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        s += f"""
{GUARD}
#InventoryV3 .tabs {{ flex-wrap: wrap !important; row-gap: 2px !important; }}
#InventoryV3 .tabs button {{ padding: 4px 9px !important; font: calc(var(--ui-fs) - 2px) var(--ui-font) !important; }}
/* a aba marcada vence o ':last-child' cinza do tema (Favoritos não ficava destacada) */
#InventoryV3 .tabs .tab.selected, #InventoryV3 .tabs .tab.selected:last-child {{
	background: var(--ui-panel) !important; color: var(--ui-ac) !important; font-weight: bold !important;
}}
#InventoryV3 .inv-tabweight {{
	flex: none !important; align-self: center !important; white-space: nowrap !important;
	font: calc(var(--ui-fs) - 2px) var(--ui-font) !important; color: var(--ui-tx-2) !important; padding: 0 2px !important;
}}
"""
        path.write_text(s, encoding="utf-8", newline="\n")
    # Costume é categoria própria; preserva os ids das abas já salvas.
    path = base / "InventoryV3/InventoryV3.html"
    s = path.read_text(encoding="utf-8")
    if 'data-tabid="10"' not in s:
        s = _sub(s, '<button class="arms tab" data-tab="arms" data-tabid="6">Armas</button>',
                 '<button class="arms tab" data-tab="arms" data-tabid="6">Armas</button>\n'
                 '\t\t\t\t<button class="costume tab" data-tab="costume" data-tabid="10">Costume</button>',
                 "InventoryV3.html (costume)")
        path.write_text(s, encoding="utf-8", newline="\n")
    # Reposiciona também o vendor já aplicado pela versão anterior do patch.
    old_order = ('\t\t\t\t<button class="armor tab" data-tab="armor" data-tabid="5">Armaduras</button>\n'
                 '\t\t\t\t<button class="costume tab" data-tab="costume" data-tabid="10">Costume</button>\n'
                 '\t\t\t\t<button class="arms tab" data-tab="arms" data-tabid="6">Armas</button>')
    if old_order in s:
        new_order = ('\t\t\t\t<button class="armor tab" data-tab="armor" data-tabid="5">Armaduras</button>\n'
                     '\t\t\t\t<button class="arms tab" data-tab="arms" data-tabid="6">Armas</button>\n'
                     '\t\t\t\t<button class="costume tab" data-tab="costume" data-tabid="10">Costume</button>')
        path.write_text(s.replace(old_order, new_order), encoding="utf-8", newline="\n")
    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-tabs: costume" not in s:
        s = _sub(s, "\tfunction _invKafraTab(item) {\n\t\tswitch (item.type) {",
                 "\tfunction _invKafraTab(item) {\n"
                 "\t\t// inventory-tabs: costume — slots visuais ou flag do ItemInfo\n"
                 "\t\tif (((Number(item.location) || 0) & 0x3c00) || DB.getItemInfo(item.ITID)?.costume === true) return 10;\n"
                 "\t\tswitch (item.type) {", "InventoryCommon.js (costume)")
        path.write_text(s, encoding="utf-8", newline="\n")
    print("inventory tabs: Todos + Kafra categories + Costume, remembered tab, tab weight")
