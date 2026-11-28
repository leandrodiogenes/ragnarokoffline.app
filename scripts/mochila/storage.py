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
