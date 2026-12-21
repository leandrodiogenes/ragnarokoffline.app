"""#1016: janelas nativas do roBrowser mudam de tamanho pelo WinResize do kit (bordas e cantos), não pela pega `.extend`.

O Inventário (inventory.py) e a Kafra (storage.py) ficam nos instaladores deles. Aqui entram as outras nativas com a pega
`.extend`. Cada uma continua com o tamanho em passos (colunas e linhas do layout clássico): o WinResize pede um tamanho em
px pelo `size` e a janela arredonda para os passos dela, com os mesmos limites de antes. A pega `.extend` sai.
Clique duplo numa pega volta ao tamanho padrão da janela.

Precisa do theme.py antes (WinResize.js em UI/Components/UiTheme/).
"""
import sys

MARK = '/* winresize-nativas */'
IMPORT = "import WinResize from 'UI/Components/UiTheme/WinResize.js'; " + MARK + "\n"


def _patch(path, what, reps):
    s = path.read_text(encoding='utf-8')
    if MARK in s:
        print(f'{what}: already resizes by WinResize')
        return
    crlf = '\r\n' in s
    if crlf:
        s = s.replace('\r\n', '\n')
    for a, b in reps:
        if s.count(a) != 1:
            sys.exit(f'winresize_nativas: {what}: anchor not unique: {a[:80]!r}')
        s = s.replace(a, b, 1)
    if crlf:
        s = s.replace('\n', '\r\n')
    path.write_text(s, encoding='utf-8', newline='')
    print(f'{what}: resizes by WinResize (#1016)')


def _cart(rb):
    # Carrinho: colunas 6-9 e linhas 2-6 de 32 px; host = 16 + 39 + col*32 por 31 + 19 + lin*32 (CartItems.resize).
    _patch(rb / 'src/UI/Components/CartItems/CartItems.js', 'CartItems', [
        ("import WheelSteps from 'UI/WheelSteps.js';\n", "import WheelSteps from 'UI/WheelSteps.js';\n" + IMPORT),
        (
            "\tconst extendBtn = root.querySelector('.footer .extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.addEventListener('mousedown', onResize);\n"
            "\t}\n",
            "\tconst extendBtn = root.querySelector('.footer .extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.remove();\n"
            "\t\tWinResize.attach(CartItems, {\n"
            "\t\t\tbox: () => CartItems.getRoot().firstElementChild, target: () => CartItems._host,\n"
            "\t\t\tmin: { w: 55 + 6 * 32, h: 50 + 2 * 32 },\n"
            "\t\t\tsize: (w, h) => {\n"
            "\t\t\t\tCartItems.resize(w ? Math.round((w - 55) / 32) : 7, h ? Math.round((h - 50) / 32) : 4);\n"
            "\t\t\t\tconst content = CartItems.getRoot().querySelector('.container .content');\n"
            "\t\t\t\tconst hideEl = CartItems.getRoot().querySelector('.hide');\n"
            "\t\t\t\tif (content && hideEl) { hideEl.style.display = content.offsetHeight === content.scrollHeight ? 'block' : 'none'; }\n"
            "\t\t\t},\n"
            "\t\t});\n"
            "\t}\n",
        ),
    ])


IMP = ("import GUIComponent from 'UI/GUIComponent.js';\n", "import GUIComponent from 'UI/GUIComponent.js';\n" + IMPORT)


def _desc_info(rb, name, min_h):
    # ItemInfo / ItemCompare: só a altura do quadro (.container), de min_h até a descrição inteira (teto 448 px), pela
    # função resize(px) nativa. Não guarda tamanho: ao abrir e no clique duplo volta à altura da descrição.
    _patch(rb / f'src/UI/Components/{name}/{name}.js', name, [
        IMP,
        (
            "\tconst extendBtn = root.querySelector('.extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.addEventListener('mousedown', onResize);\n"
            "\t}\n",
            "\tconst extendBtn = root.querySelector('.extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.remove();\n"
            f"\t\tWinResize.attach({name}, {{\n"
            f"\t\t\tbox: () => {name}.getRoot().querySelector('.{name}'),\n"
            f"\t\t\ttarget: () => {name}.getRoot().querySelector('.container'),\n"
            f"\t\t\tmin: {{ w: 1, h: {min_h} }}, dirs: ['n', 's'],\n"
            "\t\t\tsize: (w, h) => {\n"
            f"\t\t\t\tconst inner = {name}.getRoot().querySelector('.description-inner');\n"
            "\t\t\t\tresize(h || (inner ? inner.offsetHeight + 45 : 0));\n"
            "\t\t\t},\n"
            "\t\t});\n"
            "\t}\n",
        ),
    ])


def _chatroom(rb):
    # Sala de chat: colunas 7-14 e linhas 3-8 de 32 px; host = 55 + col*32 por (título + envio) + lin*32 (resize nativo).
    # Guarda colunas/linhas no onRemove, como antes. Clique duplo: 7x3.
    _patch(rb / 'src/UI/Components/ChatRoom/ChatRoom.js', 'ChatRoom', [
        IMP,
        (
            "\troot.querySelector('.extend').addEventListener('mousedown', onResize);\n",
            "\troot.querySelector('.extend').remove();\n"
            "\tWinResize.attach(ChatRoom, {\n"
            "\t\tbox: () => ChatRoom.getRoot().querySelector('#ChatRoom'), target: () => ChatRoom._host,\n"
            "\t\tmin: { w: 55 + 7 * 32, h: 47 + 3 * 32 },\n"
            "\t\tsize: (w, h) => {\n"
            "\t\t\tconst inner = ChatRoom.getRoot().querySelector('#ChatRoom');\n"
            "\t\t\tconst ey = inner ? inner.offsetHeight - _gridHeight * 32 : 47;\n"
            "\t\t\tresize(w ? Math.round((w - 55) / 32) : 7, h ? Math.round((h - ey) / 32) : 3);\n"
            "\t\t},\n"
            "\t});\n",
        ),
    ])


def _vending_report(rb):
    # Relatório de vendas: altura da lista 100-260 px (host = lista + 50), como o arraste antigo. Não guarda tamanho.
    _patch(rb / 'src/UI/Components/VendingReport/VendingReport.js', 'VendingReport', [
        IMP,
        (
            "\tconst extendBtn = root.querySelector('.extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.addEventListener('mousedown', e => {\n"
            "\t\t\te.preventDefault();\n"
            "\n"
            "\t\t\tthis._resizing = true;\n"
            "\t\t\tthis._startY = e.clientY;\n"
            "\t\t\tconst content = root.querySelector('.container .content');\n"
            "\t\t\tthis._startHeight = content ? content.getBoundingClientRect().height : 0;\n"
            "\n"
            "\t\t\tthis._boundResizeDrag = this.onResizeDrag.bind(this);\n"
            "\t\t\tthis._boundResizeStop = this.onResizeStop.bind(this);\n"
            "\n"
            "\t\t\tdocument.addEventListener('mousemove', this._boundResizeDrag);\n"
            "\t\t\tdocument.addEventListener('mouseup', this._boundResizeStop);\n"
            "\t\t});\n"
            "\t}\n",
            "\tconst extendBtn = root.querySelector('.extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.remove();\n"
            "\t\tWinResize.attach(VendingReport, {\n"
            "\t\t\tbox: () => _root().querySelector('#VendingReport'),\n"
            "\t\t\ttarget: () => _root().querySelector('.container .content'),\n"
            "\t\t\tmin: { w: 1, h: 100 }, dirs: ['n', 's'],\n"
            "\t\t\tsize: (w, h) => {\n"
            "\t\t\t\tconst content = _root().querySelector('.container .content');\n"
            "\t\t\t\tconst nh = h ? Math.min(Math.max(h, 100), 260) : 0;\n"
            "\t\t\t\tif (content) content.style.height = nh ? `${nh}px` : '';\n"
            "\t\t\t\tVendingReport._host.style.height = nh ? `${nh + 31 + 19}px` : '';\n"
            "\t\t\t},\n"
            "\t\t});\n"
            "\t}\n",
        ),
    ])


def _sub_window(sub, content, steps, default, t=2):
    """WinResize numa subjanela (Vending, NpcStore): o `_host` falso é a subjanela, que é quem tem top/left e a escala;
    puxar por cima move só ela. Altura da lista em linhas de 32 px pela função resize(content, linhas) nativa."""
    lo, hi = steps
    a, b = '\t' * t, '\t' * (t + 1)
    return (
        f"{a}WinResize.attach({{ get _host() {{ return {sub}; }} }}, {{\n"
        f"{b}box: () => {sub}, target: () => {sub}.querySelector('{content}'),\n"
        f"{b}min: {{ w: 1, h: {lo} * 32 }}, dirs: ['n', 's'],\n"
        f"{b}size: (w, h) => resize({sub}.querySelector('{content}'), "
        f"h ? Math.min(Math.max(Math.round(h / 32), {lo}), {hi}) : {default}),\n"
        f"{a}}});\n"
    )


def _vending(rb):
    # Abrir loja (Vending): só a InputWindow tinha pega; linhas 2-6 de 32 px. Guarda as linhas no onRemove, como antes.
    _patch(rb / 'src/UI/Components/Vending/Vending.js', 'Vending', [
        IMP,
        (
            "\tconst extendBtn = root.querySelector('.InputWindow .footer .extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.addEventListener('mousedown', onResizeInput);\n"
            "\t}\n",
            "\tconst extendBtn = root.querySelector('.InputWindow .footer .extend');\n"
            "\tif (extendBtn) {\n"
            "\t\textendBtn.remove();\n"
            "\t\tconst inputSub = root.querySelector('.InputWindow');\n"
            + _sub_window('inputSub', '.content', (2, 6), 2)
            + "\t}\n",
        ),
    ])


def _npcstore(rb):
    # NpcStore (loja de cash, troca, loja de jogador, compra de jogador, MercadoStreet; a loja comum é a LojaWindow):
    # 4 subjanelas, linhas 2-9 de 32 px cada. Guarda as linhas por tipo de loja no onRemove, como antes.
    # Clique duplo volta ao padrão (7 / 2 / 2 / 2).
    subs = (('InputWindow', 7), ('OutputWindow', 2), ('AvailableItemsWindow', 2), ('PurchaseResult', 2))
    old = (
        "\tInputWindow.querySelector('.resize').addEventListener('mousedown', () => onResize(InputWindow));\n"
        "\tOutputWindow.querySelector('.resize').addEventListener('mousedown', () => onResize(OutputWindow));\n"
        "\tAvailableItemsWindow.querySelector('.resize').addEventListener('mousedown', () => onResize(AvailableItemsWindow));\n"
        "\tPurchaseResult.querySelector('.resize').addEventListener('mousedown', () => onResize(PurchaseResult));\n"
    )
    new = ''
    for sub, default in subs:
        new += f"\t{sub}.querySelector('.resize').remove();\n"
        new += _sub_window(sub, '.content', (2, 9), default, t=1)
    _patch(rb / 'src/UI/Components/NpcStore/NpcStore.js', 'NpcStore', [
        IMP,
        (old, new),
        (
            "\tresultUI.querySelector('.resize').addEventListener('mousedown', () => {\n"
            "\t\tonResize(resultUI);\n"
            "\t});\n",
            "\t// #1016: a PurchaseResult já muda de tamanho pelo WinResize (init)\n",
        ),
    ])


def _selection(rb, rel, name):
    # ConvertItems / ItemListWindowSelection: linhas 8-17 de 32 px; host = 50 + lin*32 (resizeHeight nativo).
    # Não guardam tamanho (lêem prefs.height no init e nunca gravam). Clique duplo: 8 linhas.
    _patch(rb / f'src/UI/Components/{rel}', name, [
        IMP,
        (
            "\troot.querySelector('.footer .extend').addEventListener('mousedown', onResize);\n",
            "\troot.querySelector('.footer .extend').remove();\n"
            f"\tWinResize.attach({name}, {{\n"
            f"\t\tbox: () => {name}.getRoot().querySelector('#{name}'), target: () => {name}._host,\n"
            "\t\tmin: { w: 1, h: 50 + 8 * 32 }, dirs: ['n', 's'],\n"
            "\t\tsize: (w, h) => resizeHeight(h ? Math.round((h - 50) / 32) : 8),\n"
            "\t});\n",
        ),
    ])


def _party(rb):
    # Grupo/Amigos (V0 e V1): lista com colunas 12-13 e linhas 6-12 de 20 px (Component.resize, que já grava
    # prefs.width/height a cada passo). O resto da janela (título, abas, rodapé) é medido na hora. Clique duplo: 12x6.
    _patch(rb / 'src/UI/Components/PartyFriends/PartyFriendsCommon.js', 'PartyFriends', [
        IMP,
        (
            "\t\tconst resizeBtn = root.querySelector('.resize');\n"
            "\t\tif (resizeBtn) resizeBtn.addEventListener('mousedown', onResize);\n",
            "\t\tconst resizeBtn = root.querySelector('.resize');\n"
            "\t\tif (resizeBtn) {\n"
            "\t\t\tresizeBtn.remove();\n"
            "\t\t\tWinResize.attach(Component, {\n"
            "\t\t\t\tbox: () => _root().querySelector('#PartyFriends'),\n"
            "\t\t\t\tmin: { w: 12 * 20, h: 6 * 20 },\n"
            "\t\t\t\tsize: (w, h) => {\n"
            "\t\t\t\t\tconst box = _root().querySelector('#PartyFriends');\n"
            "\t\t\t\t\tconst content = _root().querySelector('.content');\n"
            "\t\t\t\t\tconst ex = box && content ? box.offsetWidth - content.offsetWidth : 0;\n"
            "\t\t\t\t\tconst ey = box && content ? box.offsetHeight - content.offsetHeight : 0;\n"
            "\t\t\t\t\tComponent.resize(w ? Math.round((w - ex) / 20) : 12, h ? Math.round((h - ey) / 20) : 6);\n"
            "\t\t\t\t},\n"
            "\t\t\t});\n"
            "\t\t}\n",
        ),
    ])


def apply(root, rb):
    _cart(rb)
    _desc_info(rb, 'ItemInfo', 140)
    _desc_info(rb, 'ItemCompare', 120)
    _chatroom(rb)
    _vending_report(rb)
    _vending(rb)
    _npcstore(rb)
    _selection(rb, 'MakeItemSelection/ItemConvertSelection/ConvertItems.js', 'ConvertItems')
    _selection(rb, 'MakeItemSelection/ItemListWindowSelection.js', 'ItemListWindowSelection')
    _party(rb)
