"""Mochila e Kafra: ordenar por valor do NPC, filtro de uso e agrupamento (#163, #172, #173).

Roda DEPOIS do inventory_tabs.py e do storage_tabs.py (usa as âncoras que
eles deixam). Os dados vêm do ItemMeta (#169, instalado pelo item_slot.py).

  #163  "Valor NPC" (preço × quantidade) e "Valor NPC (un.)" no Ordenar das
        duas janelas; maior primeiro, empate pelo nome; NPC que não compra = 0.
  #170  botão de venda de bolso na Mochila; #171 botão "Vender" na Kafra
        (patches/InventarioPlus.js; a LojaWindow fala com o @vendaui pela ponte).
  #173  filtro "Uso" (gate no _invMatch/_stMatch -> InventarioPlus.useOk);
  #172  "Agrupar" (groupSort depois da ordenação, decorate no fim do requestFilter;
        item novo/lista nova re-renderiza quando há grupos);
  #174  "Guardar repetidos" (Component.ipVisible = aba + busca + uso; lista da Kafra
        exposta em Component.stList para o índice das páginas).
  #241  marcar itens e mover em lote (patches/KafraLote.js): soltar um item marcado na grade
        da Kafra leva o lote; a resposta do servidor chega por @@event kafralote.
Idempotente; falha alto se uma âncora mudar. Doc: ro-source/MOCHILA-PROJECT.md.
"""
import shutil
import sys

GUARD = "/* inventory-plus */"


def _sub(source, anchor, new, where, count=1):
    n = source.count(anchor)
    if n != count:
        sys.exit(f"inventory_plus: anchor found {n}x (expected {count}) in {where}: {anchor[:80]!r}")
    return source.replace(anchor, new)


NPC_OPTIONS = ('<option value="npc">Valor NPC</option>'
               '<option value="npcunit">Valor NPC (un.)</option>')
NPC_SORT_INV = (
    "\t\telse if (key === 'npc' || key === 'npcunit') { /* inventory-plus #163 */\n"
    "\t\t\tconst _p = it => (globalThis.__itemMeta?.sellPrice?.(it) || 0) * (key === 'npc' ? (it.count || 1) : 1);\n"
    "\t\t\tcopy.sort((a, b) => (_p(b) - _p(a)) || compareNames(_invName(a), _invName(b)));\n"
    "\t\t}\n"
)
NPC_SORT_ST = (
    "\t\tif (key === 'npc' || key === 'npcunit') { /* inventory-plus #163 */\n"
    "\t\t\tconst _p = it => (globalThis.__itemMeta?.sellPrice?.(it) || 0) * (key === 'npc' ? (it.count || 1) : 1);\n"
    "\t\t\treturn list.slice().sort((a, b) => (_p(b) - _p(a)) || compareNames(_stName(a), _stName(b)));\n"
    "\t\t}\n"
)


def _inventory(rb):
    base = rb / "src/UI/Components/Inventory"
    path = base / "InventoryV3/InventoryV3.html"
    s = path.read_text(encoding="utf-8")
    if 'value="npc"' not in s:
        s = _sub(s, '\t\t\t\t\t<option value="weight">Peso</option>\n',
                 '\t\t\t\t\t<option value="weight">Peso</option>\n\t\t\t\t\t' + NPC_OPTIONS + '\n',
                 "InventoryV3.html (sort npc)")
        path.write_text(s, encoding="utf-8", newline="\n")

    path = base / "InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-plus #163" not in s:
        s = _sub(s, "\t\telse if (key === 'amount') { copy.sort((a, b) => (b.count || 1) - (a.count || 1)); }\n",
                 NPC_SORT_INV + "\t\telse if (key === 'amount') { copy.sort((a, b) => (b.count || 1) - (a.count || 1)); }\n",
                 "InventoryCommon.js (_invSortList npc)")
        path.write_text(s, encoding="utf-8", newline="\n")


INV_HOOKS = [
    # (marcador, âncora, novo texto)
    ("useOk?.(item, 'inv')",
     "\t\tconst q = (Component._invSearch || '').trim().toLowerCase();\n\t\treturn !q || _invName(item).indexOf(q) !== -1;\n",
     "\t\tconst q = (Component._invSearch || '').trim().toLowerCase();\n"
     "\t\treturn (!q || _invName(item).indexOf(q) !== -1) && (globalThis.__inventarioPlus?.useOk?.(item, 'inv') ?? true); // inventory-plus #173\n"),
    ("groupSort?.(copy, 'inv')",
     "\t\telse { copy.sort(_invArrival); }\n\t\treturn copy;\n\t}\n",
     "\t\telse { copy.sort(_invArrival); }\n\t\treturn globalThis.__inventarioPlus?.groupSort?.(copy, 'inv') || copy; // inventory-plus #172\n\t}\n"),
    ("decorate?.('inv')",
     "\t\t\tComponent.addItemSub(list[i]);\n\t\t}\n\n\t\tComponent.updateScroll();\n\t}\n",
     "\t\t\tComponent.addItemSub(list[i]);\n\t\t}\n\t\tglobalThis.__inventarioPlus?.decorate?.('inv'); // inventory-plus #172\n\n\t\tComponent.updateScroll();\n\t}\n"
     "\tComponent.ipRefresh = () => requestFilter(); // inventory-plus\n"
     "\tComponent.ipTab = () => _preferences.tab; // inventory-plus: agrupador lembrado por aba\n"
     "\tComponent.ipVisible = item => { // inventory-plus #174: aba + busca + uso\n"
     "\t\tconst tab = favoriteTab && item.PlaceETCTab ? Component.TAB.FAV : getItemTab(item);\n"
     "\t\treturn _invInTab(item, tab) && _invMatch(item);\n"
     "\t};\n"),
    ("grouped?.('inv')) { requestFilter(); }",
     "\t\t\tif ((Component._invSort || 'default') !== 'default') { requestFilter(); }\n",
     "\t\t\tif ((Component._invSort || 'default') !== 'default' || globalThis.__inventarioPlus?.grouped?.('inv')) { requestFilter(); }\n"),
    ("grouped?.('inv')) requestFilter();",
     "\t\t\tif ((Component._invSort || 'default') !== 'default') requestFilter();\n",
     "\t\t\tif ((Component._invSort || 'default') !== 'default' || globalThis.__inventarioPlus?.grouped?.('inv')) requestFilter();\n"),
]
ST_HOOKS = [
    ("useOk?.(item, 'st')",
     "\t\tconst q = (Component._stSearch || '').trim().toLowerCase();\n\t\treturn !q || _stName(item).indexOf(q) !== -1;\n",
     "\t\tconst q = (Component._stSearch || '').trim().toLowerCase();\n"
     "\t\treturn (!q || _stName(item).indexOf(q) !== -1) && (globalThis.__inventarioPlus?.useOk?.(item, 'st') ?? true); // inventory-plus #173\n"),
    ("groupSort?.(list, 'st')",
     "\t\tlet list = _stSortList(_list);\n",
     "\t\tlet list = _stSortList(_list);\n\t\tlist = globalThis.__inventarioPlus?.groupSort?.(list, 'st') || list; // inventory-plus #172\n"),
    ("decorate?.('st')",
     "\t\t\t_stCountEl.textContent = _tabItems.length ? (_vis + '/' + _tabItems.length + ' itens') : '';\n\t\t}\n\t\t_stFillEmpties();\n",
     "\t\t\t_stCountEl.textContent = _tabItems.length ? (_vis + '/' + _tabItems.length + ' itens') : '';\n\t\t}\n"
     "\t\tglobalThis.__inventarioPlus?.decorate?.('st'); // inventory-plus #172\n\t\t_stFillEmpties();\n"),
    ("Component.stList = ",
     "\tComponent.getItemByIndex = index => _list.find(item => item.index === index);\n",
     "\tComponent.getItemByIndex = index => _list.find(item => item.index === index);\n"
     "\tComponent.stList = () => _list; // inventory-plus #174: índice das páginas\n"
     "\tComponent.ipRefresh = () => requestFilter(); // inventory-plus\n"
     "\tComponent.ipTab = () => _preferences.tab; // inventory-plus: agrupador lembrado por aba\n"),
    ("grouped?.('st')) requestFilter();\n\t\t_stSortOptions",
     "\t\tif ((Component._stSort || 'default') !== 'default') requestFilter();\n",
     "\t\tif ((Component._stSort || 'default') !== 'default' || globalThis.__inventarioPlus?.grouped?.('st')) requestFilter();\n"),
    ("receiveStorageItemStack?.(item)",
     "\tComponent.transferItemToOtherUI = function transferItemToOtherUI(item) {\n",
     "\tComponent.transferItemToOtherUI = function transferItemToOtherUI(item) {\n"
     "\t\t// inventory-plus: Alt/Ctrl+botão direito com a venda da Kafra aberta marca o item na venda\n"
     "\t\tif (item && globalThis.__lojaWindow?.receiveStorageItemStack?.(item)) return true;\n"),
    ("__kafraLote?.drop",
     "\t\tconst item = data.data;\n\n\t\tif (item.count > 1) {\n",
     "\t\tconst item = data.data;\n"
     "\t\tif (globalThis.__kafraLote?.drop?.(data.from, item, Component.stCurrentPage?.())) return false; // inventory-plus #241\n\n"
     "\t\tif (item.count > 1) {\n"),
    ("_list.push(item);\n\t\t\tif (globalThis.__inventarioPlus?.grouped",
     "\t\tif (this.addItemSub(item)) {\n\t\t\t_list.push(item);\n\t\t}\n\t};\n",
     "\t\tif (this.addItemSub(item)) {\n\t\t\t_list.push(item);\n"
     "\t\t\tif (globalThis.__inventarioPlus?.grouped?.('st')) requestFilter(); // inventory-plus #172\n\t\t}\n\t};\n"),
]


def _hooks(path, hooks):
    s = path.read_text(encoding="utf-8")
    for marker, anchor, new in hooks:
        if marker in s:
            continue
        s = _sub(s, anchor, new, f"{path.name} ({marker})")
    path.write_text(s, encoding="utf-8", newline="\n")


def _storage(rb):
    base = rb / "src/UI/Components/Storage"
    path = base / "StorageV3/Storage.html"
    s = path.read_text(encoding="utf-8")
    if 'value="npc"' not in s:
        s = _sub(s, '\t\t\t<option value="amount">Qtd</option>\n',
                 '\t\t\t<option value="amount">Qtd</option>\n\t\t\t' + NPC_OPTIONS + '\n',
                 "Storage.html (sort npc)")
        path.write_text(s, encoding="utf-8", newline="\n")

    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if "inventory-plus #163" not in s:
        s = _sub(s, "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n",
                 NPC_SORT_ST + "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n",
                 "StorageCommon.js (_stSortList npc)")
        path.write_text(s, encoding="utf-8", newline="\n")


def _insert(path, anchor, block, marker, before=False):
    s = path.read_text(encoding="utf-8")
    if marker in s:
        return
    s = _sub(s, anchor, block + anchor if before else anchor + block, path.name)
    path.write_text(s, encoding="utf-8", newline="\n")


def _module(root, rb):
    dst = rb / "src/UI/Components/InventarioPlus"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/InventarioPlus.js", dst / "InventarioPlus.js")
    lote = rb / "src/UI/Components/KafraLote"
    lote.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/KafraLote.js", lote / "KafraLote.js")
    shutil.copyfile(root / "patches/LoteDestinos.js", lote / "LoteDestinos.js")
    # #1629: arrastar por toque um dos marcados leva todos (patches/theme/DragLote.js)
    toque = rb / "src/UI/TouchDrag.js"
    s = toque.read_text(encoding="utf-8")
    if "__dragLote" not in s:
        s = _sub(s, "\t\twindow._OBJ_DRAG_ = state.payload;\n",
                 "\t\tstate.payload = globalThis.__dragLote?.toque?.(state) ?? state.payload; // #1629\n\t\twindow._OBJ_DRAG_ = state.payload;\n", toque.name)
        toque.write_text(s, encoding="utf-8", newline="\n")
    _insert(rb / "src/Engine/MapEngine.js",
            "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
            "\nimport 'UI/Components/InventarioPlus/InventarioPlus.js'; // inventory-plus",
            "UI/Components/InventarioPlus/InventarioPlus.js")
    _insert(rb / "src/Engine/MapEngine.js",
            "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
            "\nimport 'UI/Components/KafraLote/LoteDestinos.js'; // #1629: Carrinho",
            "UI/Components/KafraLote/LoteDestinos.js")
    _insert(rb / "src/UI/Components/Inventory/InventoryCommon.js",
            "\t\tthis.draggable('.titlebar');",
            "\t\tif (name === 'InventoryV3') globalThis.__inventarioPlus?.attachInventory?.(Component); // inventory-plus\n",
            "__inventarioPlus?.attachInventory", before=True)
    _insert(rb / "src/UI/Components/Storage/StorageCommon.js",
            "\t\tattachStorageShortcutUI(this); /* storage-shortcut */\n",
            "\t\tglobalThis.__inventarioPlus?.attachStorage?.(this); // inventory-plus\n",
            "__inventarioPlus?.attachStorage")
    # transporte do @vendaui para a LojaWindow (#170/#171)
    _insert(rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs",
            "    // Any other set() is the client targeting for itself.",
            "    globalThis.__lojaWindow?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
            "__lojaWindow?.setTransport", before=True)
    # #196: o resultado da venda pelo pacote nativo volta como @@event vendaui
    _insert(rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs",
            "        if (command === 'bountyui') component('BountyWindow')?.serverEvent?.(text);\n",
            "        if (command === 'vendaui') globalThis.__lojaWindow?.serverEvent?.(text); // #196\n",
            "__lojaWindow?.serverEvent")
    # #240: resultado do lote da Kafra
    _insert(rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs",
            "        if (command === 'bountyui') component('BountyWindow')?.serverEvent?.(text);\n",
            "        if (command === 'kafralote') globalThis.__kafraLote?.serverEvent?.(text); // #240\n",
            "__kafraLote?.serverEvent")


def apply(root, rb):
    _inventory(rb)
    _storage(rb)
    _hooks(rb / "src/UI/Components/Inventory/InventoryCommon.js", INV_HOOKS)
    _hooks(rb / "src/UI/Components/Storage/StorageCommon.js", ST_HOOKS)
    _module(root, rb)
    print("inventory plus: NPC value sort, use filter, groups, quick store, pocket/Kafra sell buttons")
