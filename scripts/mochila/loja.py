"""Loja de NPC nova (LojaWindow) no lugar do NpcStore nas lojas comuns.

  1. copia patches/LojaWindow.{js,html,css} para src/UI/Components/LojaWindow/;
  2. Store.js: onBuyList/onSellList abrem a LojaWindow (se ela aceitar; com
     `__lojaWindow.setEnabled(false)` volta a abrir o NpcStore) e os resultados
     de compra/venda avisam a janela (fecha + recibo no chat);
  3. MapEngine.js: importa e prepara o componente;
  4. UIScale.js: âncora TOP_LEFT, como as outras janelas nossas.
Doc: ro-source/LOJA-NPC-PROJECT.md. Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys


def _insert_after(source, anchor, text, guard, where):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"loja: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, anchor + text, 1)


def _insert_before(source, anchor, text, guard, where):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"loja: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, text + anchor, 1)


def apply(root, rb):
    dst = rb / "src/UI/Components/LojaWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("LojaWindow.js", "LojaWindow.html", "LojaWindow.css"):
        shutil.copyfile(root / "patches" / name, dst / name)

    # ---- Store.js: desvio das listas e dos resultados ----
    path = rb / "src/Engine/MapEngine/Store.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "function onBuyList(pkt) {",
        "\n\t// loja-npc: janela nova (LojaWindow)\n"
        "\tif (globalThis.__lojaWindow?.openBuy?.(pkt.itemList)) return;",
        "__lojaWindow?.openBuy", "Store.js (onBuyList)")
    s = _insert_after(
        s, "function onSellList(pkt) {",
        "\n\t// loja-npc: janela nova (LojaWindow)\n"
        "\tif (globalThis.__lojaWindow?.openSell?.(pkt.itemList)) return;",
        "__lojaWindow?.openSell", "Store.js (onSellList)")
    s = _insert_after(
        s, "function onMarketShop(pkt) {",
        "\n\t// loja-npc: MARKETSHOP usa a mesma janela, com protocolo próprio\n"
        "\tif (globalThis.__lojaWindow?.openMarket?.(pkt.itemList)) return;",
        "__lojaWindow?.openMarket", "Store.js (onMarketShop)")
    s = _insert_after(
        s, "function onMarketShopResult(pkt) {",
        "\n\tif (globalThis.__lojaWindow?.onMarketResult?.(pkt)) return; // loja-npc",
        "__lojaWindow?.onMarketResult", "Store.js (onMarketShopResult)")
    s = _insert_after(
        s, "function onBuyResult(pkt) {",
        "\n\tglobalThis.__lojaWindow?.onResult?.('buy', pkt.result); // loja-npc",
        "__lojaWindow?.onResult?.('buy'", "Store.js (onBuyResult)")
    s = _insert_after(
        s, "function onSellResult(pkt) {",
        "\n\tglobalThis.__lojaWindow?.onResult?.('sell', pkt.result); // loja-npc",
        "__lojaWindow?.onResult?.('sell'", "Store.js (onSellResult)")
    path.write_text(s, encoding="utf-8")

    # ---- NPC.js: guarda o NPC da loja (para recarregar a lista sem fechar) ----
    path = rb / "src/Engine/MapEngine/NPC.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "function onDealSelection(pkt) {",
        "\n\tglobalThis.__lojaWindow?.setDealNAID?.(pkt.NAID); // loja-npc",
        "__lojaWindow?.setDealNAID", "NPC.js (onDealSelection)")
    path.write_text(s, encoding="utf-8")

    # ---- Marcas de item (trava/lixo) ----
    dst = rb / "src/UI/Components/ItemMarks"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "ItemMarks.js", dst / "ItemMarks.js")

    # Mochila: Alt+clique = trava, Alt+Shift+clique = lixo (antes do Shift+clique
    # do link no chat), e o selo em cada slot desenhado.
    path = rb / "src/UI/Components/Inventory/InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "\tfunction onItemClick(event) {",
        "\n\t\t// loja-npc: Alt+clique = trava, Alt+Shift+clique = lixo (ItemMarks)\n"
        "\t\tif (event.altKey && event.which === 1 && globalThis.__itemMarks) {\n"
        "\t\t\tconst marked = Component.getItemByIndex(parseInt(this.getAttribute('data-index'), 10));\n"
        "\t\t\tif (marked) {\n"
        "\t\t\t\tif (event.shiftKey) globalThis.__itemMarks.toggleTrash(marked);\n"
        "\t\t\t\telse globalThis.__itemMarks.toggleLock(marked);\n"
        "\t\t\t\tglobalThis.__itemMarks.paintAll(Component.getRoot(), i => Component.getItemByIndex(i));\n"
        "\t\t\t}\n"
        "\t\t\tevent.preventDefault();\n"
        "\t\t\tevent.stopImmediatePropagation();\n"
        "\t\t\treturn false;\n"
        "\t\t}",
        "loja-npc: Alt+clique = trava", "InventoryCommon.js (onItemClick)")
    s = _insert_before(
        s, "\t\t\tif (Component.isNewItem(item.index)) {",
        "\t\t\t// loja-npc: selo de trava/lixo\n"
        "\t\t\tglobalThis.__itemMarks?.paint(root.querySelector(`.item[data-index=\"${item.index}\"]`), item);\n\n",
        "loja-npc: selo de trava/lixo", "InventoryCommon.js (addItemSub)")
    path.write_text(s, encoding="utf-8")

    # Item travado não vai para o chão: antes da caixinha de quantidade
    # (MapControl.onDrop) e de novo no envio do pacote (MapEngine.onDropItem).
    path = rb / "src/Controls/MapControl.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "\tconst item = data.data;\n",
        "\n\t// loja-npc: item travado (ItemMarks) não vai para o chão\n"
        "\tif (globalThis.__itemMarks?.refuse?.(Inventory.getItemByIndex?.(item.index) || item, 'ser solto no chão')) {\n"
        "\t\treturn;\n"
        "\t}\n",
        "loja-npc: item travado (ItemMarks) não vai para o chão", "MapControl.js (onDrop)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "function onDropItem(index, count) {",
        "\n\t// loja-npc: item travado (ItemMarks) não vai para o chão\n"
        "\tif (globalThis.__itemMarks?.refuse?.(Inventory.getItemByIndex(index), 'ser solto no chão')) {\n"
        "\t\treturn;\n"
        "\t}",
        "function onDropItem(index, count) {\n\t// loja-npc", "MapEngine.js (onDropItem)")
    path.write_text(s, encoding="utf-8")

    # ---- MapEngine.js ----
    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport LojaWindow from 'UI/Components/LojaWindow/LojaWindow.js';",
        "UI/Components/LojaWindow/LojaWindow.js", "MapEngine.js (import)")
    s = _insert_after(
        s, "CompanionPanel.prepare();",
        "\n\t\t\tLojaWindow.prepare();",
        "LojaWindow.prepare();", "MapEngine.js (prepare)")
    path.write_text(s, encoding="utf-8")

    # ---- UIScale.js ----
    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s = _insert_after(s, "\tItemInfo: TOP_LEFT,", "\n\tLojaWindow: TOP_LEFT,", "LojaWindow: TOP_LEFT", "UIScale.js")
    path.write_text(s, encoding="utf-8")

    print("installed LojaWindow (loja de NPC nova: comprar/vender)")
