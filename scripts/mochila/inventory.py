"""Mochila: tema claro, grid 40px, resize e busca/ordenacao do InventoryV3."""
from pathlib import Path
import sys


def apply(root, rb):
    # ---- Mochila theme: re-estiliza a InventoryV3 vanilla (anexa nosso CSS) ----
    # Em vez de uma janela paralela, editamos a vanilla na source: herda drag-drop,
    # tooltip, abas e equipar/usar prontos; so trocamos a aparencia (tema claro).
    inv_css = rb / "src/UI/Components/Inventory/InventoryV3/InventoryV3.css"
    _s = inv_css.read_text()
    if "Mochila theme" in _s:
        print("InventoryV3.css already has the Mochila theme")
    else:
        _theme = (root / "patches" / "InventoryV3-theme.css").read_text()
        inv_css.write_text(_s + "\n\n" + _theme)
        print("appended the Mochila theme to InventoryV3.css")

    # Alarga o limite de colunas do inventario (6-8 -> 6-128) pra um grid largo estilo
    # roclassic. A matematica continua em 32px (nossas celulas tambem sao 32px).
    inv_common = rb / "src/UI/Components/Inventory/InventoryCommon.js"
    _c = inv_common.read_text()
    if "/* mochila-widen */" in _c:
        print("InventoryCommon.js already widened")
    else:
        _b1 = "width = Math.min(Math.max(width, 6), 8);"
        if _b1 not in _c:
            sys.exit("InventoryCommon.js: resize() clamp not found to widen")
        _c = _c.replace(_b1, "width = Math.min(Math.max(width, 6), 128); /* mochila-widen */", 1)
        _b2 = "w = Math.min(Math.max(w, 6), resizableHeight ? 8 : 9);"
        if _b2 not in _c:
            sys.exit("InventoryCommon.js: onResize() clamp not found to widen")
        _c = _c.replace(_b2, "w = Math.min(Math.max(w, 6), resizableHeight ? 8 : 128);", 1)
        inv_common.write_text(_c)
        print("widened the inventory column range (6-128)")

    # A largura inicial da V3 e 7 colunas; dobra para 14 sem alterar as
    # preferencias padrao das outras versoes do inventario.
    _c = inv_common.read_text()
    if "width: name === 'InventoryV3' ? 14 : 7," in _c:
        print("InventoryV3 default width already doubled")
    else:
        _default_width = "\t\twidth: 7,"
        if _c.count(_default_width) != 1:
            sys.exit("InventoryCommon.js: default width anchor not unique")
        inv_common.write_text(_c.replace(_default_width, "\t\twidth: name === 'InventoryV3' ? 14 : 7,", 1))
        print("doubled InventoryV3 default width (7 to 14 columns)")

    # Celulas de 40px (em vez de 32) no sistema de tamanho, pra slots maiores com
    # folga pra quantidade; resize de altura generoso (extraRows 2->12) e janela
    # padrao mais alta (defaultHeight 194->314).
    inv_v3js = rb / "src/UI/Components/Inventory/InventoryV3/InventoryV3.js"
    _j = inv_v3js.read_text()
    if "extraRows: 12" in _j:
        print("InventoryV3.js already tuned")
    else:
        for _a, _b in (("extraRows: 2,", "extraRows: 12,"), ("defaultHeight: 194,", "defaultHeight: 314,")):
            if _a not in _j:
                sys.exit(f"InventoryV3.js: token not found: {_a!r}")
            _j = _j.replace(_a, _b, 1)
        inv_v3js.write_text(_j)
        print("tuned InventoryV3 (extraRows 12, defaultHeight 314)")

    _c = inv_common.read_text()
    if "/* mochila-cell40 */" in _c:
        print("InventoryCommon.js already on 40px cells")
    else:
        _reps = [
            ("width * 32", "width * 40"),
            ("rows * 32", "rows * 40"),
            ("extraX) / 32", "extraX) / 40"),
            ("extraY) / 32", "extraY) / 40"),
            ("(currentHeight - defaultHeight) / 32", "(currentHeight - defaultHeight) / 40"),
            ("(Mouse.screen.y - startY) / scale) / 32", "(Mouse.screen.y - startY) / scale) / 40"),
            ("- 30)) / 32", "- 30)) / 40"),
            # encolhe o chrome da largura: a coluna de abas (23) sumiu (abas no topo),
            # entao a janela abraca o grid em vez de deixar espaco morto a direita.
            ("23 + 16 + 16 + width * 40", "8 + width * 40"),
            ("- (23 + 16 + 16 - 30)) / 40", "- 8) / 40"),
            ("const extraX = 23 + 16 + 16 - 30;", "const extraX = 8;"),
        ]
        for _a, _b in _reps:
            if _a not in _c:
                sys.exit(f"InventoryCommon.js: sizing token not found: {_a!r}")
            _c = _c.replace(_a, _b)
        inv_common.write_text(_c + "\n/* mochila-cell40 */\n")
        print("switched inventory cells to 40px math")

    # #712: a barra de rolagem clássica (applyDOMScrollbar) reserva 13 px por dentro do .scroll-host (padding-right).
    # Com a janela em 8 + colunas x 40, a grade (colunas x 40) ficava 4-7 px mais larga que o espaço e aparecia uma
    # barra horizontal. A janela ganha esses 13 px (e o arrasto da borda desconta), com o mesmo número de colunas.
    _c = inv_common.read_text()
    if "/* mochila-scrollroom */" in _c:
        print("InventoryCommon.js already leaves room for the scrollbar")
    else:
        for _a, _b in [
            ("this._host.style.width = `${8 + width * 40}px`;", "this._host.style.width = `${8 + 13 + width * 40}px`;"),
            ("\t\t\tconst extraX = 8;\n", "\t\t\tconst extraX = resizableHeight ? 8 : 8 + 13;\n"),
        ]:
            if _c.count(_a) != 1:
                sys.exit(f"InventoryCommon.js: scrollbar room token not found: {_a!r}")
            _c = _c.replace(_a, _b)
        inv_common.write_text(_c + "\n/* mochila-scrollroom */\n")
        print("inventory window leaves room for the scrollbar")

    # ---- Persistencia do tamanho ----
    # Bugs: (1) o onRemove (roda na troca de mapa, ex. fly wing) media a largura por
    # offsetWidth, que e 0 com a janela FECHADA (display:none) -> salvava -1 -> minimo;
    # (2) so salvava no onRemove, que nao roda ao fechar o jogo; (3) quem ja tinha
    # preferencia salva nunca via o default de 14 colunas. Agora: largura rastreada
    # numa variavel (_width) no resize(), save() ao soltar a alca de resize e uma
    # migracao unica pra 14 colunas.
    _c = inv_common.read_text()
    if "/* mochila-persist */" in _c:
        print("InventoryCommon.js already persists the size")
    else:
        _reps = [
            ("\tlet _height = 0;\n", "\tlet _height = 0;\n\tlet _width = 0; /* mochila-persist */\n"),
            (
                "\t\twidth = Math.min(Math.max(width, 6), 128); /* mochila-widen */\n",
                "\t\twidth = Math.min(Math.max(width, 6), 128); /* mochila-widen */\n\t\t_width = width;\n",
            ),
            (
                "\t\t_preferences.width = Math.floor((this._host.offsetWidth - 8) / 40);\n",
                "\t\t_preferences.width = _width || _preferences.width;\n",
            ),
            (
                "\t\t\t\tclearInterval(_Interval);\n\t\t\t\twindow.removeEventListener('mouseup', onMouseUp);\n",
                "\t\t\t\tclearInterval(_Interval);\n\t\t\t\twindow.removeEventListener('mouseup', onMouseUp);\n"
                "\t\t\t\tif (_width) { _preferences.width = _width; }\n"
                "\t\t\t\tif (resizableHeight || extraRows) { _preferences.height = _height || defaultHeight; }\n"
                "\t\t\t\ttry { _preferences.save(); } catch (_e) {}\n",
            ),
            (
                "\tconst _preferences = Preferences.get(name, prefDefaults, 1.0);\n",
                "\tconst _preferences = Preferences.get(name, prefDefaults, 1.0);\n"
                "\tif (name === 'InventoryV3' && !_preferences.mochila_w14) {\n"
                "\t\t_preferences.width = Math.max(_preferences.width || 0, 14);\n"
                "\t\t_preferences.mochila_w14 = true;\n"
                "\t\ttry { _preferences.save(); } catch (_e) {}\n"
                "\t}\n",
            ),
        ]
        for _a, _b in _reps:
            if _c.count(_a) != 1:
                sys.exit(f"InventoryCommon.js: persist anchor not unique: {_a!r}")
            _c = _c.replace(_a, _b, 1)
        inv_common.write_text(_c)
        print("inventory size now persists (tracked width, save on resize end, 14-col migration)")

    # ---- #1016: mudar de tamanho pelo WinResize do kit (4 bordas e 4 cantos) ----
    # Só no layout com linhas extras (V3; o V1/V2 de altura em linhas fixas segue nativo). O tamanho continua em
    # passos de slot: o WinResize pede um tamanho em px e o Component.resize() arredonda para colunas e linhas
    # de 40 px. A pega antiga do canto (.extend) sai. Clique duplo numa pega volta às colunas e altura padrão.
    _c = inv_common.read_text()
    if "/* mochila-winresize */" in _c:
        print("InventoryCommon.js already resizes by WinResize")
    else:
        _reps = [
            (
                "import { htmlToText } from 'Utils/HtmlHelper.js';\n",
                "import { htmlToText } from 'Utils/HtmlHelper.js';\n"
                "import WinResize from 'UI/Components/UiTheme/WinResize.js'; /* mochila-winresize */\n"
                "import { compareNames } from 'UI/Components/UiTheme/NameSort.js'; /* #1662 */\n",
            ),
            (
                "\t\tif (extendBtn) {\n\t\t\textendBtn.addEventListener('mousedown', onResize);\n\t\t}\n",
                "\t\tif (extendBtn && !resizableHeight) {\n"
                "\t\t\textendBtn.remove();\n"
                "\t\t\tconst _rsX = 8 + 13; // borda + barra de rolagem (Component.resize)\n"
                "\t\t\tWinResize.attach(Component, {\n"
                "\t\t\t\tbox: () => Component.getRoot().firstElementChild, target: () => Component._host,\n"
                "\t\t\t\tmin: { w: _rsX + 6 * 40, h: defaultHeight },\n"
                "\t\t\t\tsize: (w, h) => Component.resize(\n"
                "\t\t\t\t\tw ? Math.round((w - _rsX) / 40) : prefDefaults.width,\n"
                "\t\t\t\t\th ? defaultHeight + Math.round((h - defaultHeight) / 40) * 40 : defaultHeight),\n"
                "\t\t\t\tonEnd: () => {\n"
                "\t\t\t\t\tif (_width) { _preferences.width = _width; }\n"
                "\t\t\t\t\tif (extraRows) { _preferences.height = _height || defaultHeight; }\n"
                "\t\t\t\t\ttry { _preferences.save(); } catch (_e) {}\n"
                "\t\t\t\t},\n"
                "\t\t\t});\n"
                "\t\t} else if (extendBtn) {\n"
                "\t\t\textendBtn.addEventListener('mousedown', onResize);\n"
                "\t\t}\n",
            ),
        ]
        for _a, _b in _reps:
            if _c.count(_a) != 1:
                sys.exit(f"InventoryCommon.js: WinResize anchor not unique: {_a!r}")
            _c = _c.replace(_a, _b, 1)
        inv_common.write_text(_c + "\n/* mochila-winresize */\n")
        print("inventory resizes by WinResize (edges and corners, 40 px steps)")

    # ---- Mochila: busca + ordenacao no inventario (InventoryV3) ----
    # A vanilla so tem as abas Use/Eqp/Etc/Fav. Adicionamos uma barra com campo de
    # busca por nome + um seletor de ordenacao (ordem/nome/tipo/quantidade). A busca
    # e a ordenacao sao aplicadas em requestFilter()/addItemSub(), reaproveitando o
    # pipeline nativo (abas, drag-drop, tooltip seguem iguais). O input e focavel: o
    # engine usa KEYS.getDeepActiveElement() (atravessa shadow DOM), entao digitar
    # nao move o personagem.
    inv_html = rb / "src/UI/Components/Inventory/InventoryV3/InventoryV3.html"
    _h = inv_html.read_text()
    if "inv-toolbar" in _h:
        print("InventoryV3.html already has the search toolbar")
    else:
        anchor = '<div class="container">'
        if _h.count(anchor) != 1:
            sys.exit("InventoryV3.html: container anchor not unique for toolbar")
        toolbar = (
            '<div class="inv-toolbar">\n'
            '\t\t\t\t<input class="inv-search" type="text" placeholder="Buscar item..." maxlength="40" />\n'
            '\t\t\t\t<select class="inv-sort" title="Ordenar">\n'
            '\t\t\t\t\t<option value="default">Ordem</option>\n'
            '\t\t\t\t\t<option value="name">Nome</option>\n'
            '\t\t\t\t\t<option value="type">Tipo</option>\n'
            '\t\t\t\t\t<option value="amount">Qtd</option>\n'
            '\t\t\t\t\t<option value="weight">Peso</option>\n'
            '\t\t\t\t</select>\n'
            '\t\t\t</div>\n\t\t\t\t'
        )
        inv_html.write_text(_h.replace(anchor, toolbar + anchor, 1))
        print("added the search/sort toolbar to InventoryV3.html")

    _c = inv_common.read_text()
    if "/* mochila-search */" in _c:
        print("InventoryCommon.js already has search/sort")
    else:
        # 1) liga os controles no init (apos tornar a janela arrastavel)
        anc1 = "\t\tthis.draggable('.titlebar');\n"
        if _c.count(anc1) != 1:
            sys.exit("InventoryCommon.js: draggable anchor not unique for search wiring")
        wiring = anc1 + (
            "\n"
            "\t\t/* mochila-search: liga busca + ordenacao (se existirem no template) */\n"
            "\t\tconst _invSearchEl = root.querySelector('.inv-search');\n"
            "\t\tif (_invSearchEl) {\n"
            "\t\t\t_invSearchEl.addEventListener('input', () => { Component._invSearch = _invSearchEl.value; requestFilter(); });\n"
            "\t\t\t_invSearchEl.addEventListener('mousedown', e => e.stopImmediatePropagation());\n"
            "\t\t\tglobalThis.__uiTheme?.search(_invSearchEl); // campo de busca unico do kit (lupa + limpar); so ASCII aqui: o inventory.py grava sem utf-8\n"
            "\t\t}\n"
            "\t\tconst _invSortEl = root.querySelector('.inv-sort');\n"
            "\t\tif (_invSortEl) {\n"
            "\t\t\t_invSortEl.addEventListener('change', () => { Component._invSort = _invSortEl.value; requestFilter(); });\n"
            "\t\t\t_invSortEl.addEventListener('mousedown', e => e.stopImmediatePropagation());\n"
            "\t\t}\n"
        )
        _c = _c.replace(anc1, wiring, 1)

        # 2) helpers (nome/busca/ordenacao) antes do requestFilter
        anc2 = "\tfunction requestFilter() {"
        if _c.count(anc2) != 1:
            sys.exit("InventoryCommon.js: requestFilter anchor not unique")
        helpers = (
            "\t/* mochila-search: nome do item em minusculas (p/ busca e ordenacao A-Z) */\n"
            "\tfunction _invName(item) {\n"
            "\t\ttry {\n"
            "\t\t\tconst it = DB.getItemInfo(item.ITID);\n"
            "\t\t\treturn ((item.IsIdentified ? it.identifiedDisplayName : it.unidentifiedDisplayName) || '').toLowerCase();\n"
            "\t\t} catch (e) { return ''; }\n"
            "\t}\n"
            "\tfunction _invMatch(item) {\n"
            "\t\tconst q = (Component._invSearch || '').trim().toLowerCase();\n"
            "\t\treturn !q || _invName(item).indexOf(q) !== -1;\n"
            "\t}\n"
            "\t/* mochila-search: peso unitario lido da descricao do item (o client nao\n"
            "\t   tem campo de peso; a linha e 'Weight: N' / 'Peso: N' com cores ^RRGGBB) */\n"
            "\tconst _invWeightCache = {};\n"
            "\tfunction _invUnitWeight(item) {\n"
            "\t\tif (item.ITID in _invWeightCache) { return _invWeightCache[item.ITID]; }\n"
            "\t\tlet w = 0;\n"
            "\t\tconst _mw = globalThis.__itemMeta?.weight?.(item); // #169: tabela do servidor\n"
            "\t\tif (_mw != null) { _invWeightCache[item.ITID] = _mw; return _mw; }\n"
            "\t\ttry {\n"
            "\t\t\tconst it = DB.getItemInfo(item.ITID);\n"
            "\t\t\tlet d = it.identifiedDescriptionName || it.unidentifiedDescriptionName || '';\n"
            "\t\t\tif (Array.isArray(d)) { d = d.join('\\n'); }\n"
            "\t\t\td = String(d).replace(/\\^[0-9a-fA-F]{6}/g, '');\n"
            "\t\t\tconst m = d.match(/(?:Weight|Peso)\\s*:\\s*([0-9]+(?:[.,][0-9]+)?)/i);\n"
            "\t\t\tif (m) { w = parseFloat(m[1].replace(',', '.')) || 0; }\n"
            "\t\t} catch (e) { w = 0; }\n"
            "\t\t_invWeightCache[item.ITID] = w;\n"
            "\t\treturn w;\n"
            "\t}\n"
            "\tfunction _invStackWeight(item) { return _invUnitWeight(item) * (item.count || 1); }\n"
            "\tfunction _invSortList(list) {\n"
            "\t\tconst key = Component._invSort || 'default';\n"
            "\t\tconst copy = list.slice();\n"
            "\t\tif (key === 'name') { copy.sort((a, b) => compareNames(_invName(a), _invName(b))); }\n"
            "\t\telse if (key === 'weight') { copy.sort((a, b) => (_invStackWeight(b) - _invStackWeight(a)) || (a.index - b.index)); }\n"
            "\t\telse if (key === 'amount') { copy.sort((a, b) => (b.count || 1) - (a.count || 1)); }\n"
            "\t\telse if (key === 'type') { copy.sort((a, b) => (a.type - b.type) || (a.index - b.index)); }\n"
            "\t\telse { copy.sort((a, b) => a.index - b.index); }\n"
            "\t\treturn copy;\n"
            "\t}\n"
            "\tfunction requestFilter() {"
        )
        _c = _c.replace(anc2, helpers, 1)

        # 3) requestFilter itera a lista JA ordenada (anchor inclui o loop pra ser
        #    unico: `const list = Component.list;` aparece tambem em getItemById/ByIndex)
        anc3 = (
            "\t\tconst list = Component.list;\n"
            "\t\tfor (let i = 0, count = list.length; i < count; ++i) {\n"
            "\t\t\tComponent.addItemSub(list[i]);"
        )
        if _c.count(anc3) != 1:
            sys.exit("InventoryCommon.js: requestFilter list loop anchor not unique")
        _c = _c.replace(anc3, anc3.replace("Component.list;", "_invSortList(Component.list);", 1), 1)

        # 4) o render do addItemSub respeita o filtro de busca
        anc4 = "\t\tif (tab === _preferences.tab) {\n"
        if _c.count(anc4) != 1:
            sys.exit("InventoryCommon.js: addItemSub render anchor not unique")
        _c = _c.replace(anc4, "\t\tif (tab === _preferences.tab && _invMatch(item)) {\n", 1)

        inv_common.write_text(_c + "\n/* mochila-search */\n")
        print("added inventory search + sort")


    # ---- Mochila: "Ordem" = ordem de chegada (nao o indice do slot) ----
    # O servidor reaproveita o 1o indice livre do inventario, entao ordenar por
    # item.index joga item novo no meio do grid. Cada item ganha um _invSeq
    # crescente ao entrar na lista; o setItems (recarga do inventario) preserva o
    # seq do objeto que ja existia no mesmo indice. Em sorts != Ordem, um item
    # novo re-renderiza o grid pra cair na posicao certa.
    _c = inv_common.read_text()
    if "/* mochila-arrival */" in _c:
        print("InventoryCommon.js already has arrival order")
    else:
        _arrival = (
            ("\t\t\t\tthis.removeItem(object.index, object.count);\n",
             "\t\t\t\titems[i]._invSeq = object._invSeq;\n"
             "\t\t\t\tthis.removeItem(object.index, object.count);\n"),
            ("\t\t\t\tthis.list.push(items[i]);\n",
             "\t\t\t\tthis.list.push(items[i]);\n"
             "\t\t\t\tif (items[i]._invSeq == null) { items[i]._invSeq = ++_invSeqCounter; }\n"),
            ("\t\t\tthis.list.push(object);\n",
             "\t\t\tthis.list.push(object);\n"
             "\t\t\tobject._invSeq = ++_invSeqCounter;\n"
             "\t\t\tif ((Component._invSort || 'default') !== 'default') { requestFilter(); }\n"),
            ("\tfunction _invSortList(list) {\n",
             "\tlet _invSeqCounter = 0;\n"
             "\tfunction _invArrival(a, b) { return ((a._invSeq || 0) - (b._invSeq || 0)) || (a.index - b.index); }\n"
             "\tfunction _invSortList(list) {\n"),
            ("else { copy.sort((a, b) => a.index - b.index); }",
             "else { copy.sort(_invArrival); }"),
            ("(a.type - b.type) || (a.index - b.index)",
             "(a.type - b.type) || _invArrival(a, b)"),
        )
        for _a, _b in _arrival:
            if _c.count(_a) != 1:
                sys.exit("InventoryCommon.js: arrival anchor not unique: " + _a.strip())
            _c = _c.replace(_a, _b, 1)
        inv_common.write_text(_c + "\n/* mochila-arrival */\n")
        print("inventory 'Ordem' now sorts by arrival order")
