"""Grade de itens unificada (épico 17: #208 #209 #164 #210 #211 #212 #213).

  - patches/ItemGrid.js     -> src/UI/Components/ItemGrid/: lógica comum das grades
    (ordenar, agrupar, filtros avançados com afixos, memória, barra, diálogos) e o
    desenho das grades nossas. Doc: ro-source/UI-PADROES.md -> "Grade de itens".
  - patches/MarketPrices.js -> src/UI/Components/MarketPrices/: preço base do
    Mercado por item, em lotes de 20 IDs (cabe nos 254 bytes do chat).
  - patches/ItemGradeAbas.js -> src/UI/Components/ItemGradeAbas/: grade pronta de ID e quantidade, com as
    abas do inventário, busca e a barra do ItemGrid (#1848, itens da missão).
  - Mochila e Kafra nativas: opções "Mercado" e "Mercado (un.)" no Ordenar.

  - #233: Mochila e Kafra desenham também os itens reprovados pelos filtros avançados
    (ItemGrid.draws) e os escurecem (ItemGrid.mark). _invMatch/_stMatch continuam
    estritos: "Guardar repetidos" e a contagem só veem os aprovados.

Roda DEPOIS do inventory_plus.py e do badges.py (usa as opções "Valor NPC" como âncora).
Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys

MARKET_OPTIONS = ('<option value="market">Mercado</option>'
                  '<option value="marketunit">Mercado (un.)</option>')
NPC_UNIT = '<option value="npcunit">Valor NPC (un.)</option>'

SORT_INV = (
    "\t\telse if (key === 'market' || key === 'marketunit') { /* item-grid #209 */\n"
    "\t\t\tconst _g = globalThis.__itemGrid;\n"
    "\t\t\t_g?.wantMarket?.(copy);\n"
    "\t\t\tconst _m = it => (_g ? _g.marketValue(it, key) : -1);\n"
    "\t\t\tcopy.sort((a, b) => (_m(b) - _m(a)) || compareNames(_invName(a), _invName(b)));\n"
    "\t\t}\n"
)
SORT_ST = (
    "\t\tif (key === 'market' || key === 'marketunit') { /* item-grid #209 */\n"
    "\t\t\tconst _g = globalThis.__itemGrid;\n"
    "\t\t\t_g?.wantMarket?.(list);\n"
    "\t\t\tconst _m = it => (_g ? _g.marketValue(it, key) : -1);\n"
    "\t\t\treturn list.slice().sort((a, b) => (_m(b) - _m(a)) || compareNames(_stName(a), _stName(b)));\n"
    "\t\t}\n"
)
INV_ANCHOR = "\t\telse if (key === 'amount') { copy.sort((a, b) => (b.count || 1) - (a.count || 1)); }\n"
ST_ANCHOR = "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n"


def _sub(source, anchor, new, where):
    n = source.count(anchor)
    if n != 1:
        sys.exit(f"item_grid: anchor found {n}x (expected 1) in {where}: {anchor[:80]!r}")
    return source.replace(anchor, new)


def _patch(path, marker, anchor, new):
    s = path.read_text(encoding="utf-8")
    if marker in s:
        return
    s = _sub(s, anchor, new, path.name)
    path.write_text(s, encoding="utf-8", newline="\n")


def apply(root, rb):
    for name in ("ItemGrid", "MarketPrices", "ItemGradeAbas"):
        dst = rb / "src/UI/Components" / name
        dst.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / "patches" / f"{name}.js", dst / f"{name}.js")

    inv = rb / "src/UI/Components/Inventory"
    st = rb / "src/UI/Components/Storage"
    _patch(inv / "InventoryV3/InventoryV3.html", 'value="market"', NPC_UNIT, NPC_UNIT + MARKET_OPTIONS)
    _patch(st / "StorageV3/Storage.html", 'value="market"', NPC_UNIT, NPC_UNIT + MARKET_OPTIONS)
    _patch(inv / "InventoryCommon.js", "item-grid #209", INV_ANCHOR, SORT_INV + INV_ANCHOR)
    _patch(st / "StorageCommon.js", "item-grid #209", ST_ANCHOR, SORT_ST + ST_ANCHOR)
    # #233: o desenho tem a própria checagem
    inv_js, st_js = inv / "InventoryCommon.js", st / "StorageCommon.js"
    for path, match, name, ctx, search in ((inv_js, "_invMatch", "_invName", "inv", "_invSearch"),
                                          (st_js, "_stMatch", "_stName", "st", "_stSearch")):
        _patch(path, "function _igDraws", f"\tfunction {match}(item) {{\n",
               "\tfunction _igDraws(item) { /* item-grid #233 */\n"
               f"\t\tconst q = (Component.{search} || '').trim().toLowerCase();\n"
               f"\t\treturn (!q || {name}(item).indexOf(q) !== -1) && (globalThis.__itemGrid?.draws?.(item, '{ctx}') ?? true);\n"
               f"\t}}\n\tfunction {match}(item) {{\n")
    _patch(inv_js, "&& _igDraws(item)", "\t\tif (_invInTab(item, tab) && _invMatch(item)) {\n",
           "\t\tif (_invInTab(item, tab) && _igDraws(item)) {\n")
    _patch(st_js, "&& _igDraws(item)", "tab === _preferences.tab) && _stMatch(item)) {", "tab === _preferences.tab) && _igDraws(item)) {")
    badge = "\t\t\tglobalThis.__itemBadges?.decorate(root.querySelector(`.item[data-index=\"${item.index}\"]`), item);\n"
    _patch(inv_js, "__itemGrid?.mark", badge, badge +
           "\t\t\tglobalThis.__itemGrid?.mark?.(root.querySelector(`.item[data-index=\"${item.index}\"]`), item, 'inv'); // item-grid #233\n")
    badge = "\t\t\tglobalThis.__itemBadges?.decorate(itemEl, item); // item-badges\n"
    _patch(st_js, "__itemGrid?.mark", badge, badge + "\t\t\tglobalThis.__itemGrid?.mark?.(itemEl, item, 'st'); // item-grid #233\n")
    print("item grid: ItemGrid + MarketPrices + ItemGradeAbas; market sort in Inventory/Storage")
