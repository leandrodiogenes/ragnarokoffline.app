"""Grade de itens unificada (épico 17: #208 #209 #164 #210 #211 #212 #213).

  - patches/ItemGrid.js     -> src/UI/Components/ItemGrid/: lógica comum das grades
    (ordenar, agrupar, filtros avançados com afixos, memória, barra, diálogos) e o
    desenho das grades nossas. Doc: ro-source/UI-PADROES.md -> "Grade de itens".
  - patches/MarketPrices.js -> src/UI/Components/MarketPrices/: preço base do
    Mercado por item, em lotes de 20 IDs (cabe nos 254 bytes do chat).
  - Mochila e Kafra nativas: opções "Mercado" e "Mercado (un.)" no Ordenar.

Roda DEPOIS do inventory_plus.py (usa as opções "Valor NPC" como âncora).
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
    "\t\t\tcopy.sort((a, b) => (_m(b) - _m(a)) || _invName(a).localeCompare(_invName(b)));\n"
    "\t\t}\n"
)
SORT_ST = (
    "\t\tif (key === 'market' || key === 'marketunit') { /* item-grid #209 */\n"
    "\t\t\tconst _g = globalThis.__itemGrid;\n"
    "\t\t\t_g?.wantMarket?.(list);\n"
    "\t\t\tconst _m = it => (_g ? _g.marketValue(it, key) : -1);\n"
    "\t\t\treturn list.slice().sort((a, b) => (_m(b) - _m(a)) || _stName(a).localeCompare(_stName(b)));\n"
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
    for name in ("ItemGrid", "MarketPrices"):
        dst = rb / "src/UI/Components" / name
        dst.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / "patches" / f"{name}.js", dst / f"{name}.js")

    inv = rb / "src/UI/Components/Inventory"
    st = rb / "src/UI/Components/Storage"
    _patch(inv / "InventoryV3/InventoryV3.html", 'value="market"', NPC_UNIT, NPC_UNIT + MARKET_OPTIONS)
    _patch(st / "StorageV3/Storage.html", 'value="market"', NPC_UNIT, NPC_UNIT + MARKET_OPTIONS)
    _patch(inv / "InventoryCommon.js", "item-grid #209", INV_ANCHOR, SORT_INV + INV_ANCHOR)
    _patch(st / "StorageCommon.js", "item-grid #209", ST_ANCHOR, SORT_ST + ST_ANCHOR)
    print("item grid: ItemGrid + MarketPrices; market sort in Inventory/Storage")
