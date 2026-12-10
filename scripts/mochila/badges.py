"""Selos de canto nos slots de item (ItemBadges): "+N" do refino, grade e quantidade
escondida em item que não empilha. Ver patches/ItemBadges.js.

  1. copia patches/ItemBadges.js para src/UI/Components/ItemBadges/;
  2. MapEngine.js importa o módulo (ele se registra em globalThis.__itemBadges);
  3. cada janela nativa chama `globalThis.__itemBadges?.decorate(slot, item)`
     logo depois de desenhar o slot: Mochila, Kafra (lista e filtro),
     Carrinho, Troca e Equipamento.
As janelas nossas (LojaWindow, AutoSellWindow, Mercado) chamam direto no JS.
Roda DEPOIS do loja.py (usa a âncora do selo de trava na Mochila).
Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys

GUARD = "__itemBadges?.decorate"


def _insert(source, anchor, text, where, before=False, count=1):
    if GUARD in source:
        return source
    n = source.count(anchor)
    if n != count:
        sys.exit(f"badges: anchor found {n}x (expected {count}) in {where}: {anchor!r}")
    return source.replace(anchor, (text + anchor) if before else (anchor + text))


def _patch(rb, rel, fn):
    path = rb / rel
    s = path.read_text(encoding="utf-8")
    path.write_text(fn(s), encoding="utf-8", newline="\n")


def _replace(rb, rel, old, new, count=1):
    """Troca `old` por `new`; já trocado = não faz nada; nem um nem outro = erro."""
    path = rb / rel
    s = path.read_text(encoding="utf-8")
    if new and new in s:
        return
    if s.count(old) != count:
        sys.exit(f"badges: anchor found {s.count(old)}x (expected {count}) in {rel}: {old!r}")
    path.write_text(s.replace(old, new), encoding="utf-8", newline="\n")


# #175: estes pacotes liam a grade como `grade`; todo o resto do client usa `enchantgrade`
GRADE_PACKETS = ("ADD_EXCHANGE_ITEM5", "ADD_ITEM_TO_STORE4", "ADD_ITEM_TO_CART4")


def _grade(rb):
    path = rb / "src/Network/PacketStructure.js"
    s = path.read_text(encoding="utf-8")
    for name in GRADE_PACKETS:
        start = s.find(f"PACKET.ZC.{name} = function")
        end = s.find(f"PACKET.ZC.{name}.size", start)
        if start < 0 or end < 0:
            sys.exit(f"badges: packet {name} not found in PacketStructure.js")
        body = s[start:end]
        if "enchantgrade" in body:
            continue
        line = "\tthis.grade = fp.readUChar();\n"
        if body.count(line) != 1:
            sys.exit(f"badges: grade field not found in {name}")
        s = s[:start] + body.replace(line, line + "\tthis.enchantgrade = this.grade; // item-badges #175\n") + s[end:]
    path.write_text(s, encoding="utf-8", newline="\n")
    # o ItemBadges desenha a grade na Mochila e no Carrinho: tira o ícone nativo
    _replace(rb, "src/UI/Components/Inventory/InventoryCommon.js",
             """(enchantGrade ? '<div class="grade"></div>' : '') +""", "'' + /* grade: item-badges #175 */")
    _replace(rb, "src/UI/Components/CartItems/CartItems.js",
             """'<div class="grade"></div>' +""", "'' + /* grade: item-badges #175 */")


def apply(root, rb):
    _grade(rb)
    dst = rb / "src/UI/Components/ItemBadges"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "ItemBadges.js", dst / "ItemBadges.js")

    # ---- MapEngine.js: carrega o módulo ----
    def map_engine(s):
        imp = "import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';"
        if imp in s:
            return s
        anchor = "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';"
        if s.count(anchor) != 1:
            sys.exit("badges: anchor not unique in MapEngine.js (import)")
        return s.replace(anchor, anchor + "\n" + imp + "\nvoid ItemBadges; // registra globalThis.__itemBadges")
    _patch(rb, "src/Engine/MapEngine.js", map_engine)

    # ---- Mochila ----
    _patch(rb, "src/UI/Components/Inventory/InventoryCommon.js", lambda s: _insert(
        s, "\t\t\tif (Component.isNewItem(item.index)) {",
        "\t\t\t// item-badges: +refino / sem quantidade em equipamento\n"
        "\t\t\tglobalThis.__itemBadges?.decorate(root.querySelector(`.item[data-index=\"${item.index}\"]`), item);\n\n",
        "InventoryCommon.js (addItemSub)", before=True))

    # ---- Kafra: lista normal e resultado do filtro ----
    _patch(rb, "src/UI/Components/Storage/StorageCommon.js", lambda s: _insert(
        s, "\t\t\titemEl.appendChild(nameSpan);\n",
        "\t\t\tglobalThis.__itemBadges?.decorate(itemEl, item); // item-badges\n",
        "StorageCommon.js (addItemSub)"))
    _patch(rb, "src/UI/Components/Storage/StorageV3/StorageFilter.js", lambda s: _insert(
        s, "\t\titemEl.appendChild(nameSpan);\n",
        "\t\tglobalThis.__itemBadges?.decorate(itemEl, item); // item-badges\n",
        "StorageFilter.js (renderItem)"))

    # ---- Carrinho ----
    _patch(rb, "src/UI/Components/CartItems/CartItems.js", lambda s: _insert(
        s, "\t/* Grade System */\n\tif (item.enchantgrade) {",
        "\tglobalThis.__itemBadges?.decorate(root.querySelector(`.item[data-index=\"${item.index}\"]`), item); // item-badges\n\n",
        "CartItems.js (addItemSub)", before=True))

    # ---- Troca (enviar e receber: o mesmo trecho duas vezes) ----
    _patch(rb, "src/UI/Components/Trade/Trade.js", lambda s: _insert(
        s, "\tbox.appendChild(itemDiv);\n",
        "\tglobalThis.__itemBadges?.decorate(itemDiv, item); // item-badges\n",
        "Trade.js (addItem)", count=2))

    # ---- Equipamento: selo dentro do botão do slot ----
    _patch(rb, "src/UI/Components/Equipment/EquipmentCommon.js", lambda s: _insert(
        s, "\t\tClient.loadFile(DB.INTERFACE_PATH + 'item/' + it.identifiedResourceName + '.bmp', data => {\n"
           "\t\t\tconst btns = root.querySelectorAll(`.item[data-index=\"${item.index}\"] button`);",
        "\t\troot.querySelectorAll(`.item[data-index=\"${item.index}\"] button`).forEach(b => globalThis.__itemBadges?.decorate(b, item)); // item-badges\n\n",
        "EquipmentCommon.js (equip)", before=True))
