"""Mochila: tema claro, grid, busca/ordenacao/contagem, resize 2D, tooltip e slots vazios da Kafra (StorageV3)."""
from pathlib import Path
import sys


def apply(root, rb):
    # ---- Mochila: re-estilo claro + grid da Kafra/Storage (StorageV3) ----
    # Substitui o antigo mod storage-plus (que fazia tudo no DOM por fora): levamos
    # busca + ordenacao + contagem pro nativo e convertemos a lista em grid emoldurado
    # igual ao inventario. O nome do item fica OCULTO mas no DOM (busca, tooltip
    # .overlay e o mod auto-store leem .name/.amount por textContent).
    storage_css = rb / "src/UI/Components/Storage/StorageV3/Storage.css"
    _s = storage_css.read_text()
    if "Mochila theme" in _s:
        print("StorageV3 Storage.css already has the Mochila theme")
    else:
        _stheme = (root / "patches" / "StorageV3-theme.css").read_text()
        storage_css.write_text(_s + "\n\n" + _stheme)
        print("appended the Mochila theme to StorageV3 Storage.css")

    storage_html = rb / "src/UI/Components/Storage/StorageV3/Storage.html"
    _sh = storage_html.read_text()
    if "st-toolbar" in _sh:
        print("StorageV3 Storage.html already has the search toolbar")
    else:
        anchor = '<div class="panel">'
        if _sh.count(anchor) != 1:
            sys.exit("StorageV3 Storage.html: panel anchor not unique for toolbar")
        toolbar = (
            '<div class="st-toolbar">\n'
            '\t\t<input class="st-search" type="text" placeholder="Buscar nesta categoria..." maxlength="40" />\n'
            '\t\t<select class="st-sort" title="Ordenar">\n'
            '\t\t\t<option value="default">Ordem</option>\n'
            '\t\t\t<option value="name">Nome</option>\n'
            '\t\t\t<option value="amount">Qtd</option>\n'
            '\t\t</select>\n'
            '\t\t<span class="st-count"></span>\n'
            '\t</div>\n\t'
        )
        storage_html.write_text(_sh.replace(anchor, toolbar + anchor, 1))
        print("added the search/sort toolbar to StorageV3 Storage.html")

    storage_common = rb / "src/UI/Components/Storage/StorageCommon.js"
    _sc = storage_common.read_text()
    if "/* storage-grid */" in _sc:
        print("StorageCommon.js already has search/sort/count")
    else:
        # 1) liga busca + ordenacao + guarda de teclado (no fim do init)
        anc1 = "\t\tresizeHeight(_preferences.height);\n"
        if _sc.count(anc1) != 1:
            sys.exit("StorageCommon.js: init anchor not unique for storage wiring")
        wiring = anc1 + (
            "\n"
            "\t\t/* storage-grid: liga busca + ordenacao + contagem (toolbar nativa) */\n"
            "\t\tconst _stSearchEl = root.querySelector('.st-search');\n"
            "\t\tif (_stSearchEl) {\n"
            "\t\t\t_stSearchEl.addEventListener('input', () => { Component._stSearch = _stSearchEl.value; requestFilter(); });\n"
            "\t\t\t_stSearchEl.addEventListener('mousedown', e => e.stopImmediatePropagation());\n"
            "\t\t\tglobalThis.__uiTheme?.search(_stSearchEl); // campo de busca unico do kit (#555); so ASCII aqui\n"
            "\t\t}\n"
            "\t\tconst _stSortEl = root.querySelector('.st-sort');\n"
            "\t\tif (_stSortEl) {\n"
            "\t\t\t_stSortEl.addEventListener('change', () => { Component._stSort = _stSortEl.value; requestFilter(); });\n"
            "\t\t\t_stSortEl.addEventListener('mousedown', e => e.stopImmediatePropagation());\n"
            "\t\t}\n"
            "\t\tconst _stToolbar = root.querySelector('.st-toolbar');\n"
            "\t\tif (_stToolbar) {\n"
            "\t\t\t['keydown', 'keyup', 'keypress'].forEach(t => _stToolbar.addEventListener(t, e => e.stopPropagation()));\n"
            "\t\t}\n"
            "\t\t/* storage-grid: abas horizontais ganham estado .selected (o vanilla so troca o bitmap, agora escondido) */\n"
            "\t\tconst _stTabBtns = root.querySelectorAll('.tabs button');\n"
            "\t\tif (_stTabBtns.length) {\n"
            "\t\t\tconst _stSelectTab = idx => _stTabBtns.forEach((b, i) => b.classList.toggle('selected', i === idx));\n"
            "\t\t\t_stSelectTab(_preferences.tab || 0);\n"
            "\t\t\t_stTabBtns.forEach((b, i) => b.addEventListener('mousedown', () => _stSelectTab(i)));\n"
            "\t\t}\n"
            "\t\t_stApplySize();\n"
            "\t\tconst _stContentEl = root.querySelector('.container .content');\n"
            "\t\tif (_stContentEl && typeof ResizeObserver !== 'undefined') {\n"
            "\t\t\tlet _stRaf = 0;\n"
            "\t\t\tnew ResizeObserver(() => { if (_stRaf) { return; } _stRaf = requestAnimationFrame(() => { _stRaf = 0; _stFillEmpties(); }); }).observe(_stContentEl);\n"
            "\t\t}\n"
        )
        _sc = _sc.replace(anc1, wiring, 1)

        # 2) helpers (nome/busca/ordenacao) antes do requestFilter
        anc2 = "\tfunction requestFilter() {"
        if _sc.count(anc2) != 1:
            sys.exit("StorageCommon.js: requestFilter anchor not unique")
        helpers = (
            "\t/* storage-grid: nome do item em minusculas (busca + ordenacao A-Z) */\n"
            "\tfunction _stName(item) {\n"
            "\t\ttry { return (DB.getItemName(item) || '').toLowerCase(); } catch (e) { return ''; }\n"
            "\t}\n"
            "\tfunction _stMatch(item) {\n"
            "\t\tconst q = (Component._stSearch || '').trim().toLowerCase();\n"
            "\t\treturn !q || _stName(item).indexOf(q) !== -1;\n"
            "\t}\n"
            "\tfunction _stSortList(list) {\n"
            "\t\tconst key = Component._stSort || 'default';\n"
            "\t\tif (key === 'name') { return list.slice().sort((a, b) => _stName(a).localeCompare(_stName(b))); }\n"
            "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n"
            "\t\treturn list;\n"
            "\t}\n"
            "\t/* storage-grid: tamanho 2D (largura+altura) salvo em _preferences */\n"
            "\tconst _ST_MIN_W = 300, _ST_MIN_H = 320;\n"
            "\tfunction _stApplySize() {\n"
            "\t\tconst h = Component._host;\n"
            "\t\tif (!h) { return; }\n"
            "\t\tif (_preferences.winW) { h.style.setProperty('width', Math.max(_ST_MIN_W, _preferences.winW) + 'px', 'important'); }\n"
            "\t\tif (_preferences.winH) { h.style.setProperty('height', Math.max(_ST_MIN_H, _preferences.winH) + 'px', 'important'); }\n"
            "\t}\n"
            "\tfunction _stInstallResize(grip) {\n"
            "\t\tconst h = Component._host;\n"
            "\t\tif (!h || !grip) { return; }\n"
            "\t\tlet drag = null;\n"
            "\t\tgrip.addEventListener('pointerdown', e => {\n"
            "\t\t\tif (e.button !== 0) { return; }\n"
            "\t\t\te.preventDefault(); e.stopPropagation();\n"
            "\t\t\tconst rect = h.getBoundingClientRect();\n"
            "\t\t\tdrag = { x: e.clientX, y: e.clientY, w: h.offsetWidth, ht: h.offsetHeight, sx: h.offsetWidth / rect.width, sy: h.offsetHeight / rect.height };\n"
            "\t\t\ttry { grip.setPointerCapture(e.pointerId); } catch (_e) {}\n"
            "\t\t});\n"
            "\t\tgrip.addEventListener('pointermove', e => {\n"
            "\t\t\tif (!drag) { return; }\n"
            "\t\t\tconst w = Math.max(_ST_MIN_W, Math.round(drag.w + (e.clientX - drag.x) * drag.sx));\n"
            "\t\t\tconst ht = Math.max(_ST_MIN_H, Math.round(drag.ht + (e.clientY - drag.y) * drag.sy));\n"
            "\t\t\th.style.setProperty('width', w + 'px', 'important');\n"
            "\t\t\th.style.setProperty('height', ht + 'px', 'important');\n"
            "\t\t});\n"
            "\t\tconst end = () => {\n"
            "\t\t\tif (!drag) { return; }\n"
            "\t\t\tdrag = null;\n"
            "\t\t\t_preferences.winW = h.offsetWidth; _preferences.winH = h.offsetHeight;\n"
            "\t\t\ttry { _preferences.save(); } catch (_e) {}\n"
            "\t\t};\n"
            "\t\tgrip.addEventListener('pointerup', end);\n"
            "\t\tgrip.addEventListener('pointercancel', end);\n"
            "\t}\n"
            "\t/* storage-grid: preenche slots vazios (.slot) so em colunas COMPLETAS,\n"
            "\t * pra nunca sobrar meia-coluna sob o scroll. Reexecuta no filtro/resize. */\n"
            "\tfunction _stFillEmpties() {\n"
            "\t\tconst content = Component.getRoot().querySelector('.container .content');\n"
            "\t\tif (!content) { return; }\n"
            "\t\tcontent.querySelectorAll('.slot').forEach(s => s.remove());\n"
            "\t\tconst items = content.querySelectorAll('.item').length;\n"
            "\t\tconst _cs = getComputedStyle(content);\n"
            "\t\tconst _avail = content.clientWidth - (parseFloat(_cs.paddingLeft) || 0) - (parseFloat(_cs.paddingRight) || 0);\n"
            "\t\tconst cols = Math.max(1, Math.floor(_avail / 40));\n"
            "\t\tconst rowsVis = Math.max(1, Math.floor(content.clientHeight / 40));\n"
            "\t\tconst total = Math.max(Math.ceil(items / cols), rowsVis) * cols;\n"
            "\t\tconst need = total - items;\n"
            "\t\tif (need > 0) {\n"
            "\t\t\tconst frag = document.createDocumentFragment();\n"
            "\t\t\tfor (let i = 0; i < need; i++) {\n"
            "\t\t\t\tconst s = document.createElement('div');\n"
            "\t\t\t\ts.className = 'slot';\n"
            "\t\t\t\tfrag.appendChild(s);\n"
            "\t\t\t}\n"
            "\t\t\tcontent.appendChild(frag);\n"
            "\t\t}\n"
            "\t}\n"
            "\tfunction requestFilter() {"
        )
        _sc = _sc.replace(anc2, helpers, 1)

        # 1b) troca o resize nativo (altura, bugado no layout novo) pelo 2D proprio
        anc_rz = "extendBtn.addEventListener('mousedown', () => onResize());"
        if _sc.count(anc_rz) != 1:
            sys.exit("StorageCommon.js: native extend wiring not unique")
        _sc = _sc.replace(anc_rz, "_stInstallResize(extendBtn);", 1)

        # 1c) tooltip (.overlay): posiciona considerando o scroll do grid
        anc_tt = (
            "\t\t\toverlay.style.top = `${itemEl.offsetTop - 10}px`;\n"
            "\t\t\toverlay.style.left = `${itemEl.offsetLeft + 35}px`;\n"
        )
        if _sc.count(anc_tt) != 1:
            sys.exit("StorageCommon.js: onItemOver overlay positioning not unique")
        # posiciona via getBoundingClientRect (robusto ao offsetParent real, que
        # difere do harness) e divide pela escala da UI (UIScale) p/ px locais.
        _sc = _sc.replace(anc_tt, (
            "\t\t\tconst _stSEl = root.querySelector('#Storage');\n"
            "\t\t\tconst _stScale = Component.scale || 1;\n"
            "\t\t\tconst _stIr = itemEl.getBoundingClientRect();\n"
            "\t\t\tconst _stSr = _stSEl.getBoundingClientRect();\n"
            "\t\t\toverlay.style.top = `${(_stIr.top - _stSr.top) / _stScale - 10}px`;\n"
            "\t\t\toverlay.style.left = `${(_stIr.left - _stSr.left) / _stScale + 35}px`;\n"
        ), 1)

        # 1d) tooltip NUNCA aparecia: o nativo faz `display = ''`, mas o CSS base tem
        #     `.overlay{display:none}`, entao limpar o inline volta pra none. Usa 'block'.
        anc_disp = "overlay.style.display = '';"
        if _sc.count(anc_disp) != 2:
            sys.exit("StorageCommon.js: expected 2 overlay show-display lines")
        _sc = _sc.replace(anc_disp, "overlay.style.display = 'block';")

        # 3) requestFilter itera a lista JA ordenada
        anc3 = "\t\tlet list = _list;\n"
        if _sc.count(anc3) != 1:
            sys.exit("StorageCommon.js: requestFilter list anchor not unique")
        _sc = _sc.replace(anc3, "\t\tlet list = _stSortList(_list);\n", 1)

        # 4) render do addItemSub respeita o filtro de busca
        anc4 = "\t\tif (tab === _preferences.tab) {\n"
        if _sc.count(anc4) != 1:
            sys.exit("StorageCommon.js: addItemSub render anchor not unique")
        _sc = _sc.replace(anc4, "\t\tif (tab === _preferences.tab && _stMatch(item)) {\n", 1)

        # 5) contagem visivel/total da categoria apos renderizar
        anc5 = (
            "\t\tfor (let i = 0, count = list.length; i < count; ++i) {\n"
            "\t\t\tComponent.addItemSub(list[i]);\n"
            "\t\t}\n"
        )
        if _sc.count(anc5) != 1:
            sys.exit("StorageCommon.js: requestFilter loop anchor not unique")
        _sc = _sc.replace(anc5, anc5 + (
            "\n"
            "\t\tconst _stCountEl = root.querySelector('.st-count');\n"
            "\t\tif (_stCountEl) {\n"
            "\t\t\tconst _tabItems = _list.filter(it => getItemTab(it) === _preferences.tab);\n"
            "\t\t\tconst _vis = _tabItems.filter(_stMatch).length;\n"
            "\t\t\t_stCountEl.textContent = _tabItems.length ? (_vis + '/' + _tabItems.length + ' itens') : '';\n"
            "\t\t}\n"
            "\t\t_stFillEmpties();\n"
        ), 1)

        storage_common.write_text(_sc + "\n/* storage-grid */\n")
        print("added storage grid search + sort + count")

    _apply_slot_order(storage_common)
    _apply_pages(root, rb, storage_common)
    _apply_shortcut(storage_common)


def _apply_shortcut(storage_common):
    """Attach the shortcut editor to both native Storage UI versions."""
    source = storage_common.read_text()
    if "/* storage-shortcut */" in source:
        print("StorageCommon.js already has storage shortcut UI")
        return
    import_anchor = "import { installPages } from './StoragePages.js';\n"
    init_anchor = "\t\tComponent.stInit(root);\n"
    if source.count(import_anchor) != 1 or source.count(init_anchor) != 1:
        sys.exit("StorageCommon.js: storage shortcut anchors not unique")
    source = source.replace(import_anchor, import_anchor +
        "import { attachStorageShortcutUI } from 'Plugins/Ragnarok/StorageShortcut.mjs';\n", 1)
    source = source.replace(init_anchor, init_anchor +
        "\t\tattachStorageShortcutUI(this); /* storage-shortcut */\n", 1)
    storage_common.write_text(source, encoding="utf-8", newline="\n")
    print("wired storage shortcut UI into StorageCommon.js")


def _apply_slot_order(storage_common):
    """Item depositado com a janela aberta ia pro FIM do grid (depois dos .slot
    vazios). Agora entra no lugar do 1o slot vazio; sem slot (carga em lote,
    que limpa o grid), anexa e agenda um _stFillEmpties unico por frame."""
    _sc = storage_common.read_text()
    if "/* storage-slot-order */" in _sc:
        print("StorageCommon.js already inserts items before the empty slots")
        return
    anc = "\t\t\tif (content) {\n\t\t\t\tcontent.appendChild(itemEl);\n\t\t\t}\n"
    if _sc.count(anc) != 1:
        sys.exit("StorageCommon.js: addItemSub append anchor not unique for slot order")
    fix = (
        "\t\t\tif (content) {\n"
        "\t\t\t\tconst _stSlot = content.lastElementChild?.classList.contains('slot') ? content.querySelector('.slot') : null;\n"
        "\t\t\t\tif (_stSlot) {\n"
        "\t\t\t\t\tcontent.replaceChild(itemEl, _stSlot);\n"
        "\t\t\t\t} else {\n"
        "\t\t\t\t\tcontent.appendChild(itemEl);\n"
        "\t\t\t\t\tif (!Component._stFillRaf) {\n"
        "\t\t\t\t\t\tComponent._stFillRaf = requestAnimationFrame(() => { Component._stFillRaf = 0; _stFillEmpties(); });\n"
        "\t\t\t\t\t}\n"
        "\t\t\t\t}\n"
        "\t\t\t}\n"
    )
    _sc = _sc.replace(anc, fix, 1)
    # item retirado: o grid encolhe 1; completa os slots vazios de novo
    anc_rm = "\t\tif (el) {\n\t\t\tel.remove();\n\t\t}\n"
    if _sc.count(anc_rm) != 1:
        sys.exit("StorageCommon.js: removeItem anchor not unique for slot order")
    _sc = _sc.replace(anc_rm, (
        "\t\tif (el) {\n"
        "\t\t\tel.remove();\n"
        "\t\t\tif (!Component._stFillRaf) {\n"
        "\t\t\t\tComponent._stFillRaf = requestAnimationFrame(() => { Component._stFillRaf = 0; _stFillEmpties(); });\n"
        "\t\t\t}\n"
        "\t\t}\n"
    ), 1)
    # deposito grande (#220): o icone vai direto no elemento, sem procurar na grade a cada item
    icon_anchor = "const icon = root.querySelector(`.item[data-index=\"${item.index}\"] .icon`);\n"
    if _sc.count(icon_anchor) != 1:
        sys.exit("StorageCommon.js: icon lookup anchor not unique")
    _sc = _sc.replace(icon_anchor, "const icon = iconDiv;\n")
    storage_common.write_text(_sc + "\n/* storage-slot-order */\n")
    print("StorageCommon.js inserts new items before the empty slots")


# ---- Paginas do deposito (mod storage-pages) ----
# Barra lateral (patches/StoragePages.js): nomes/icones/cores/ordem no client,
# pagina 1 = openstorage, pagina n = openstorage2 ID n-1 via "@kafrapage n".
# A pagina ativa e decidida 1x por abertura (ver o cabecalho do StoragePages.js).


def _apply_pages(root, rb, storage_common):
    comp_dir = rb / "src/UI/Components/Storage"
    (comp_dir / "StoragePages.js").write_text((root / "patches" / "StoragePages.js").read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    print("copied StoragePages.js")

    _sc = storage_common.read_text()
    if "/* storage-pages */" in _sc:
        print("StorageCommon.js already has storage pages")
    else:
        def rep(anchor, new, what):
            nonlocal _sc
            if _sc.count(anchor) != 1:
                sys.exit(f"StorageCommon.js: {what} anchor not unique for storage pages")
            _sc = _sc.replace(anchor, new, 1)

        imp = "import WheelSteps from 'UI/WheelSteps.js';\n"
        rep(imp, imp + "import { installPages } from './StoragePages.js';\n", "import")
        mk = "\tconst Component = new GUIComponent(name, cssText);\n"
        rep(mk, mk + "\tinstallPages(Component); /* storage-pages */\n", "component")
        ini = "\t\t_stApplySize();\n"
        rep(ini, "\t\tComponent.stInit(root);\n" + ini, "init")
        app = "\tComponent.onAppend = function onAppend() {\n\t\tthis.ui.show();\n"
        rep(app, app + "\t\tComponent.stOnAppend();\n", "onAppend")
        rmv = "\tComponent.onRemove = function onRemove() {\n"
        rep(rmv, rmv + "\t\tComponent.stOnRemove();\n", "onRemove")
        storage_common.write_text(_sc + "\n/* storage-pages */\n")
        print("wired the storage page sidebar into StorageCommon.js")

    engine = rb / "src/Engine/MapEngine/Storage.js"
    _se = engine.read_text()
    if "storage-pages" in _se:
        print("MapEngine/Storage.js already reports storage pages")
        return

    def erep(anchor, new, what):
        nonlocal _se
        if _se.count(anchor) != 1:
            sys.exit(f"MapEngine/Storage.js: {what} anchor not unique for storage pages")
        _se = _se.replace(anchor, new, 1)

    erep("\tif (!(Storage.__loaded && Storage.__active)) {\n\t\tStorage.append();\n",
         "\tconst _spFresh = !(Storage.__loaded && Storage.__active); /* storage-pages */\n"
         "\tif (_spFresh) {\n\t\tStorage.append();\n", "onStorageInfo fresh")
    erep("\tStorage.setItemInfo(pkt.curCount, pkt.maxCount);\n",
         "\tconst _spUi = Storage.getUI && Storage.getUI();\n"
         "\tif (_spUi && typeof _spUi.stOnOpen === 'function') {\n"
         "\t\tif (_spFresh) { _spUi.stOnOpen(); }\n"
         "\t\t_spUi.stOnCount(pkt.curCount, pkt.maxCount);\n"
         "\t}\n"
         "\tStorage.setItemInfo(pkt.curCount, pkt.maxCount);\n", "setItemInfo")
    # inicio da lista de um deposito: se a janela ainda esta aberta (outra pagina), fecha
    # ANTES (nao mistura itens e a contagem seguinte reabre como janela nova); depois diz
    # qual pagina e esta.
    erep("function onItemListSet(pkt) {\n",
         "function onItemListSet(pkt) {\n"
         "\tif (pkt.invType === 2) {\n"
         "\t\tconst _spUi = Storage.getUI && Storage.getUI();\n"
         "\t\tif (_spUi && typeof _spUi.stOnListName === 'function') {\n"
         "\t\t\t_spUi.stTrace('listset', String(pkt.name) + (Storage.__active ? ' (ativa)' : ''));\n"
         "\t\t\tif (Storage.__loaded && Storage.__active) { Storage.remove(); itemBuffer = []; }\n"
         "\t\t\t_spUi.stOnListName(pkt.name);\n"
         "\t\t}\n"
         "\t}\n", "onItemListSet")
    erep("function onStorageClose() {\n",
         "function onStorageClose() {\n"
         "\tconst _spUi = Storage.getUI && Storage.getUI();\n"
         "\tif (_spUi && _spUi.stTrace) { _spUi.stTrace('srvclose'); }\n", "onStorageClose")
    erep("\titemBuffer = itemBuffer.concat(pkt.ItemInfo || pkt.itemInfo);\n",
         "\titemBuffer = itemBuffer.concat(pkt.ItemInfo || pkt.itemInfo);\n"
         "\tconst _spUi = Storage.getUI && Storage.getUI();\n"
         "\tif (_spUi && _spUi.stTrace) { _spUi.stTrace('items', itemBuffer.length); }\n", "onStorageList")
    engine.write_text(_se)
    print("MapEngine/Storage.js reports storage pages")
