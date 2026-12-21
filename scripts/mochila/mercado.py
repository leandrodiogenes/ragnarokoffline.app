"""Mercado Central (Fase 0): lojinhas da rua como NPCs com placa de loja.

O servidor é o mod `mercado-central` (state/mods/mercado-central, npc/mercado.txt).
Aqui só o client:
  1. copia patches/MercadoStreet.js para src/UI/Components/MercadoStreet/;
  2. Entity.js: o waitingroom de NPC com título "~v~..." / "~b~..." vira placa de
     loja de venda / de compra (sem o "(0/1)" do chat) e marca entity.room.mercado;
  3. EntityControl.js: clicar nessa placa abre a loja pelo MercadoStreet em vez
     de entrar no chat;
  4. MapEngine.js: importa e prepara o componente;
  5. ExtensionBridge.mjs: entrega a ponte de pedidos (@@reply) e encaminha os
     avisos `@@event mercado ...` para MercadoStreet.serverEvent.
Idempotente (guardas próprios); falha alto se uma âncora mudar.
"""
import shutil
import sys


def _insert_after(source, anchor, text, guard, where):
    if guard in source:
        return source, False
    if source.count(anchor) != 1:
        sys.exit(f"mercado: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, anchor + text, 1), True


def _insert_before(source, anchor, text, guard, where):
    if guard in source:
        return source, False
    if source.count(anchor) != 1:
        sys.exit(f"mercado: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, text + anchor, 1), True


ROOM = """
\t\t/* mercado-central: NPC do mercado -> placa de loja */
\t\tif (entity && /^~[vb]~/.test(pkt.title || '')) {
\t\t\tconst sell = pkt.title.charAt(1) === 'v';
\t\t\tentity.room.title = pkt.title.slice(3);
\t\t\tentity.room.limit = 0;
\t\t\tentity.room.count = 0;
\t\t\tentity.room.mercado = { kind: pkt.title.charAt(1), gid: pkt.AID };
\t\t\tentity.room.create(
\t\t\t\tentity.room.title,
\t\t\t\tpkt.roomID,
\t\t\t\tsell ? entity.room.constructor.Type.BUY_SHOP : entity.room.constructor.Type.SELL_SHOP,
\t\t\t\ttrue
\t\t\t);
\t\t\treturn;
\t\t}
\t\tif (entity) entity.room.mercado = null;"""

ENTER = """
\t\t/* mercado-central: placa de loja de NPC do mercado */
\t\tif (this.room.mercado && globalThis.__mercadoStreet) {
\t\t\tglobalThis.__mercadoStreet.open('g' + this.room.mercado.gid);
\t\t\treturn;
\t\t}"""


def _replace(source, old, new, count, guard, where):
    if guard in source:
        return source
    if source.count(old) != count:
        sys.exit(f"mercado: expected {count}x in {where}: {old!r}")
    return source.replace(old, new)


# NPC com classe de player (setunitdata UNPC_*): o servidor manda cabelo,
# chapéus e sentado, mas o client só desenha isso / tem ação de sentar para
# TYPE_PC. Desenho e ações passam a tratá-lo como player; o tipo continua NPC
# (clique = falar com o NPC, nome em estilo NPC).
PCNPC_RENDER = "(self.objecttype === Entity.TYPE_NPC && DB.isPlayer(self.job) ? Entity.TYPE_PC : self.objecttype) /* npc-pc-look */"
PCNPC_IDLE_OLD = "(entity.objecttype === entity.constructor.TYPE_PC || entity.objecttype === entity.constructor.TYPE_MERC)"
PCNPC_IDLE_NEW = ("(entity.objecttype === entity.constructor.TYPE_PC || entity.objecttype === entity.constructor.TYPE_MERC"
                  " || (entity.objecttype === entity.constructor.TYPE_NPC && DB.isPlayer(entity.job)) /* npc-pc-look */)")
PCNPC_ACTION = "(this.objecttype === Entity.TYPE_NPC && DB.isPlayer(this.job) ? Entity.TYPE_PC : this.objecttype) /* npc-pc-look */"


def apply(root, rb):
    # ---- NPC com cara de player: cabeça, chapéus e sentar ----
    path = rb / "src/Renderer/Entity/EntityRender.js"
    s = path.read_text(encoding="utf-8")
    s = _replace(s, "\t\tswitch (self.objecttype) {", f"\t\tswitch {PCNPC_RENDER} {{", 1,
                 "DB.isPlayer(self.job) ? Entity.TYPE_PC", "EntityRender.js")
    s = _replace(s, PCNPC_IDLE_OLD, PCNPC_IDLE_NEW, 2,
                 "DB.isPlayer(entity.job)) /* npc-pc-look */", "EntityRender.js")
    path.write_text(s, encoding="utf-8")
    path = rb / "src/Renderer/Entity/EntityAction.js"
    s = path.read_text(encoding="utf-8")
    s = _replace(s, "\tswitch (this.objecttype) {\n\t\t// Define action, base on type",
                 f"\tswitch {PCNPC_ACTION} {{\n\t\t// Define action, base on type", 1,
                 "npc-pc-look", "EntityAction.js")
    path.write_text(s, encoding="utf-8")

    dst = rb / "src/UI/Components/MercadoStreet"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "MercadoStreet.js", dst / "MercadoStreet.js")
    # janela do Mercado (Comprar + Armazém) e o botão flutuante
    dst = rb / "src/UI/Components/MercadoWindow"
    dst.mkdir(parents=True, exist_ok=True)
    # #1019-#1021: componentes compartilhados (pedidos, ofertas, formulários) e a janela Mercado do item
    for name in ("MercadoWindow.js", "MercadoWindow.html", "MercadoWindow.css", "MercadoItem.js", "MercadoAdmin.js", "MercadoAdminCfg.js", "MercadoAvisos.js",
                 "MercadoApi.js", "MercadoOfertas.js", "MercadoVendaForm.js", "MercadoOrdemForm.js",
                 "MercadoRapido.js", "MercadoRapido.html", "MercadoRapido.css"):
        shutil.copyfile(root / "patches" / name, dst / name)

    # ---- InventoryCommon.js: item do Armazém do Mercado solto na mochila = sacar ----
    path = rb / "src/UI/Components/Inventory/InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\t\tif (\n\t\t\tdata.type !== 'item' ||\n\t\t\t(data.from !== 'Storage' && data.from !== 'CartItems'",
        "\t\t// mercado-central: do Armazém do Mercado para a mochila\n"
        "\t\tif (data.type === 'item' && data.from === 'MercadoArmazem') {\n"
        "\t\t\tglobalThis.__mercadoWindow?.dropToInventory?.(item);\n"
        "\t\t\treturn false;\n"
        "\t\t}\n\n",
        "from === 'MercadoArmazem'", "InventoryCommon.js")
    # Alt+clique direito (e o Ctrl+clique do quick-move, que vira Alt+clique
    # direito) manda para o Armazém do Mercado se a aba dele estiver aberta.
    s, _ = _insert_after(
        s, "\tfunction transferItemToOtherUI(item) {",
        "\n\t\tif (globalThis.__mercadoWindow?.depositFromInventory?.(item)) return true;",
        "__mercadoWindow?.depositFromInventory", "InventoryCommon.js")
    path.write_text(s, encoding="utf-8")

    # ---- Entity.js: waitingroom "~v~"/"~b~" -> placa de loja ----
    path = rb / "src/Engine/MapEngine/Entity.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "\tif (pkt instanceof PACKET.ZC.ROOM_NEWENTRY) {\n\t\tentity = EntityManager.get(pkt.AID);",
        ROOM, "mercado-central: NPC do mercado", "Entity.js")
    path.write_text(s, encoding="utf-8")

    # ---- EntityControl.js: clique na placa ----
    path = rb / "src/Controls/EntityControl.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "\tstatic onRoomEnter() {",
        ENTER, "mercado-central: placa de loja", "EntityControl.js")
    path.write_text(s, encoding="utf-8")

    # ---- MapEngine.js ----
    path = rb / "src/Engine/MapEngine.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport MercadoStreet from 'UI/Components/MercadoStreet/MercadoStreet.js';"
        "\nimport MercadoWindow, { mercadoIcon } from 'UI/Components/MercadoWindow/MercadoWindow.js';",
        "UI/Components/MercadoStreet/MercadoStreet.js", "MapEngine.js")
    s, _ = _insert_after(
        s, "CompanionPanel.prepare();",
        "\n\t\t\tMercadoStreet.prepare();\n\t\t\tMercadoWindow.prepare();\n\t\t\tmercadoIcon.prepare();",
        "MercadoStreet.prepare();", "MapEngine.js")
    # o ícone volta a cada mapa pronto (o warp desmonta tudo)
    s, _ = _insert_after(
        s, "Quest.append();",
        "\n\t\tmercadoIcon.append();",
        "mercadoIcon.append();", "MapEngine.js")
    path.write_text(s, encoding="utf-8")

    # ---- UIScale.js ----
    path = rb / "src/UI/UIScale.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(s, "\tCashShopIcon: TOP_RIGHT,", "\n\tMercadoIcon: TOP_RIGHT,", "MercadoIcon: TOP_RIGHT", "UIScale.js")
    s, _ = _insert_after(s, "\tItemInfo: TOP_LEFT,", "\n\tMercadoWindow: TOP_LEFT,", "MercadoWindow: TOP_LEFT", "UIScale.js")
    s, _ = _insert_after(s, "\tMercadoWindow: TOP_LEFT,", "\n\tMercadoAvisos: TOP_LEFT,", "MercadoAvisos: TOP_LEFT", "UIScale.js")  # #777
    path.write_text(s, encoding="utf-8")

    # ---- ExtensionBridge.mjs ----
    path = rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "        Runtime.serverEvent(command, text);",
        "        if (command === 'mercado') { component('MercadoStreet')?.serverEvent?.(text); component('MercadoWindow')?.serverEvent?.(text); }\n",
        "component('MercadoStreet')?.serverEvent", "ExtensionBridge.mjs")
    s, _ = _insert_before(
        s, "    // Any other set() is the client targeting for itself.",
        "    component('MercadoStreet')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n"
        "    component('MercadoWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
        "component('MercadoStreet')?.setTransport", "ExtensionBridge.mjs")
    path.write_text(s, encoding="utf-8")
    # ---- Tooltip rico (ItemTooltip, com "Informação do Mercado") no lugar da
    #      caixinha de nome ao passar o mouse: mochila, Kafra e carrinho ----
    TIP = "globalThis.__itemTooltip"
    path = rb / "src/UI/Components/Inventory/InventoryCommon.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\t\tconst root = Component.getRoot();\n\t\tconst overlay = root.querySelector('.overlay');\n\t\tconst rootEl = root.querySelector(`#${name}`) || root;",
        "\t\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\t\tif ({TIP}) {{ {TIP}.showAt(item, this, `Quantidade: ${{item.count || 1}}`); return; }}\n",
        "mercado-central: tooltip rico no lugar da caixinha", "InventoryCommon.js (hover)")
    s, _ = _insert_after(
        s, "\tfunction onItemOut() {\n\t\tconst root = Component.getRoot();",
        f"\n\t\t{TIP}?.hide();",
        f"\tfunction onItemOut() {{\n\t\tconst root = Component.getRoot();\n\t\t{TIP}?.hide();", "InventoryCommon.js (out)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/Components/Storage/StorageV3/StorageFilter.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\t\tconst overlay = root.querySelector('.overlay');\n\t\tif (overlay) {\n\t\t\toverlay.style.display = '';\n\t\t\toverlay.style.top = `${itemEl.offsetTop - 10}px`;",
        "\t\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\t\tif ({TIP}) {{ {TIP}.showAt(item, itemEl, `Quantidade: ${{item.count || 1}}`); return; }}\n",
        "mercado-central: tooltip rico no lugar da caixinha", "StorageFilter.js (hover)")
    s, _ = _insert_after(
        s, "\tonItemOut(root) {",
        f"\n\t\t{TIP}?.hide();",
        f"\tonItemOut(root) {{\n\t\t{TIP}?.hide();", "StorageFilter.js (out)")
    path.write_text(s, encoding="utf-8")

    # Kafra: a StorageV3 usa o StorageCommon (o StorageFilter é só a busca/ordem)
    path = rb / "src/UI/Components/Storage/StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_after(
        s, "\t\tconst item = _list[i];\n\t\tconst overlay = root.querySelector('.overlay');",
        "\n\t\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\t\tif ({TIP}) {{ {TIP}.showAt(item, itemEl, `Quantidade: ${{item.count || 1}}`); return; }}",
        "mercado-central: tooltip rico no lugar da caixinha", "StorageCommon.js (hover)")
    s, _ = _insert_after(
        s, "\tfunction onItemOut(root) {",
        f"\n\t\t{TIP}?.hide();",
        f"\tfunction onItemOut(root) {{\n\t\t{TIP}?.hide();", "StorageCommon.js (out)")
    path.write_text(s, encoding="utf-8")

    # Equipamento (slots vestidos) e Troca
    path = rb / "src/UI/Components/Equipment/EquipmentCommon.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\t\tshowTooltip(this, DB.getItemName(item), true);",
        "\t\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\t\tif ({TIP}) {{ {TIP}.showAt(item, this, ''); return; }}\n",
        "mercado-central: tooltip rico no lugar da caixinha", "EquipmentCommon.js (hover)")
    s, _ = _insert_after(
        s, "\tfunction onEquipmentOut() {",
        f"\n\t\t{TIP}?.hide();",
        f"\tfunction onEquipmentOut() {{\n\t\t{TIP}?.hide();", "EquipmentCommon.js (out)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/Components/Trade/Trade.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\tconst root = Trade.getRoot();\n\tconst overlay = root.querySelector('.overlay');\n\tif (!overlay) {\n\t\treturn;\n\t}",
        "\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\tif ({TIP}) {{ {TIP}.showAt(item, itemEl, item.count > 1 ? `Quantidade: ${{item.count}}` : ''); return; }}\n",
        "mercado-central: tooltip rico no lugar da caixinha", "Trade.js (hover)")
    s, _ = _insert_after(
        s, "function onItemOut() {\n\tconst root = Trade.getRoot();",
        f"\n\t{TIP}?.hide();",
        f"function onItemOut() {{\n\tconst root = Trade.getRoot();\n\t{TIP}?.hide();", "Trade.js (out)")
    path.write_text(s, encoding="utf-8")

    path = rb / "src/UI/Components/CartItems/CartItems.js"
    s = path.read_text(encoding="utf-8")
    s, _ = _insert_before(
        s, "\tconst root = CartItems.getRoot();\n\tconst overlay = root.querySelector('.overlay');\n\tconst rootEl = root.querySelector('#cartitems') || root;",
        "\t// mercado-central: tooltip rico no lugar da caixinha de nome\n"
        f"\tif ({TIP}) {{ {TIP}.showAt(item, this, `Quantidade: ${{item.count || 1}}`); return; }}\n",
        "mercado-central: tooltip rico no lugar da caixinha", "CartItems.js (hover)")
    s, _ = _insert_after(
        s, "function onItemOut() {\n\tconst root = CartItems.getRoot();",
        f"\n\t{TIP}?.hide();",
        f"function onItemOut() {{\n\tconst root = CartItems.getRoot();\n\t{TIP}?.hide();", "CartItems.js (out)")
    path.write_text(s, encoding="utf-8")

    print("installed Mercado street shops (MercadoStreet) + MercadoWindow + MercadoIcon + tooltip de mercado")
