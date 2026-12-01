"""Menu de contexto do clique direito em itens.

  1. copia patches/PopupMenu.js (genérico, reutilizável; NÃO se chama
     ContextMenu porque o roBrowser já tem um componente com esse nome) e patches/ItemMenu.js
     (as opções de item) para src/UI/Components/<Nome>/;
  2. MapEngine.js importa os dois (eles se registram em globalThis.__popupMenu
     e globalThis.__itemMenu);
  3. no `contextmenu` de Mochila, Kafra, Equipamento e Carrinho, o menu abre
     ANTES do detalhe nativo. Com Shift (detalhe direto) ou Alt (transferir —
     é o que o Ctrl+clique do mod quick-move simula) o ItemMenu devolve false
     e o caminho nativo segue igual.
Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys

GUARD = "__itemMenu?.open"


def _insert_before(source, anchor, text, where):
    if GUARD in source:
        return source
    n = source.count(anchor)
    if n != 1:
        sys.exit(f"item_menu: anchor found {n}x in {where}: {anchor!r}")
    return source.replace(anchor, text + anchor)


def _patch(rb, rel, fn):
    path = rb / rel
    s = path.read_text(encoding="utf-8")
    path.write_text(fn(s), encoding="utf-8", newline="\n")


def apply(root, rb):
    for name in ("PopupMenu", "ItemMenu"):
        dst = rb / "src/UI/Components" / name
        dst.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / "patches" / f"{name}.js", dst / f"{name}.js")

    def map_engine(s):
        imp = ("import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';\n"
               "import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';\n"
               "void PopupMenu; void ItemMenu; // registram globalThis.__popupMenu / __itemMenu")
        if "UI/Components/ItemMenu/ItemMenu.js" in s:
            return s
        anchor = "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';"
        if s.count(anchor) != 1:
            sys.exit("item_menu: anchor not unique in MapEngine.js (import)")
        return s.replace(anchor, anchor + "\n" + imp)
    _patch(rb, "src/Engine/MapEngine.js", map_engine)

    _patch(rb, "src/UI/Components/Inventory/InventoryCommon.js", lambda s: _insert_before(
        s, "\t\t\t\t\tonItemInfo.call(item, e);\n",
        "\t\t\t\t\t// item-menu: menu de contexto (Shift = detalhe, Alt = transferir seguem nativos)\n"
        "\t\t\t\t\tif (globalThis.__itemMenu?.open(e, Component.getItemByIndex(parseInt(item.getAttribute('data-index'), 10)), 'inventory')) return;\n",
        "InventoryCommon.js (contextmenu)"))

    _patch(rb, "src/UI/Components/Storage/StorageCommon.js", lambda s: _insert_before(
        s, "\t\t\t\t\tonItemInfo(e, itemEl);\n",
        "\t\t\t\t\t// item-menu: menu de contexto (Shift = detalhe, Alt = transferir seguem nativos)\n"
        "\t\t\t\t\tif (globalThis.__itemMenu?.open(e, _list[getItemIndexById(parseInt(itemEl.getAttribute('data-index'), 10))], 'storage')) return;\n",
        "StorageCommon.js (contextmenu)"))

    _patch(rb, "src/UI/Components/Equipment/EquipmentCommon.js", lambda s: _insert_before(
        s, "\t\t\t\tif (item) onEquipmentInfo.call(item, e);\n",
        "\t\t\t\t// item-menu: menu de contexto (Shift = detalhe segue nativo)\n"
        "\t\t\t\tif (item && globalThis.__itemMenu?.open(e, _list[parseInt(item.getAttribute('data-index'), 10)], 'equipment')) return;\n",
        "EquipmentCommon.js (contextmenu)"))

    _patch(rb, "src/UI/Components/CartItems/CartItems.js", lambda s: _insert_before(
        s, "\t\t\t\tonItemInfo.call(item, e);\n",
        "\t\t\t\t// item-menu: menu de contexto (Shift = detalhe, Alt = transferir seguem nativos)\n"
        "\t\t\t\tif (globalThis.__itemMenu?.open(e, CartItems.getItemByIndex(parseInt(item.getAttribute('data-index'), 10)), 'cart')) return;\n",
        "CartItems.js (contextmenu)"))
