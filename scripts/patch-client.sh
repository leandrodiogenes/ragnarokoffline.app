#!/usr/bin/env bash
# Apply Ragnarok Offline's own additions to the vendored roBrowserLegacy checkout.
#
# Fixes to roBrowserLegacy itself are not here. They are commits on the
# `ragnarokoffline` branch of Flux159/roBrowserLegacy, which is what
# config/VENDOR_PINS fetches, so they can be offered upstream as they are -- see
# docs/FORKS.md. What stays is what is ours: the lockfile, the stylist window,
# the app's wording and window layout, and the extension hooks applied by
# patch-client-controls.py below.
#
# Done as idempotent in-place edits rather than `git apply`, so an upstream
# change to unrelated lines does not break the whole patch set. Each edit
# checks whether it has already been made.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The Python below reads and writes UTF-8 sources. Without this, Windows opens
# them in the system code page (cp1251, cp936...) and fails on the first
# non-ASCII byte (#174).
export PYTHONUTF8=1
RB="${RAGNAROK_ROBROWSER_DIR:-$ROOT/vendor/roBrowserLegacy}"

python3 - "$ROOT" "$RB" <<'PY'
import re, shutil, sys
from pathlib import Path

root, rb = Path(sys.argv[1]), Path(sys.argv[2])

# 0000 - A lockfile upstream does not have.
#
# roBrowserLegacy ships package.json with no lock of any kind, so `npm install`
# re-resolves ~430 packages from the registry on every build. That is not
# theoretical: it broke the first v1.0.5 build hours after the identical inputs
# had built v1.0.4, when a transitive dependency published a version npm 10
# could not resolve. Since config/VENDOR_PINS fixes the commit, package.json is
# fixed too, so the resolution can be settled once and kept here. Callers use
# `npm ci` against it. Regenerate with `npm install --package-lock-only` in a
# checkout of the pinned commit whenever the pin moves.
shutil.copyfile(root / "patches/package-lock.json", rb / "package-lock.json")
print("installed package-lock.json (pinned dependency tree)")

# 0005 - Say what actually went wrong when the databases never finish loading.
# Restarting cannot help: the file is missing from the player's game data and it
# will still be missing on the next run.
p = rb / "src/Engine/CharEngine.js"
s = p.read_text()
old = "'Failed loading databases, please restart the game'"
new = ("'Some of your game data could not be read, so the game cannot start. "
       "Your Ragnarok folder is probably missing files.'")
if "Your Ragnarok folder is probably missing files" in s:
    print("CharEngine.js already patched")
elif s.count(old) == 1:
    p.write_text(s.replace(old, new, 1))
    print("patched CharEngine.js (database load failure message)")
else:
    sys.exit("CharEngine.js: load failure message no longer matches; re-check the patch")

# 0005 - The stylist window (ZC_UI_OPEN, ui_type 1).
#
# roBrowser implements three of the eleven ui_types a server can ask for.
# The stylist is not one of them: onUIOpen logged "not implemented" and
# returned, so every renewal stylist NPC closed its dialogue and opened
# nothing, leaving the player facing an NPC that does not answer. rAthena has
# no fallback for it either -- unlike the refine window there is no server
# flag that offers the old menu instead.
#
# Three packets and a window. The packets are ours to add because roBrowser
# never defined them: CZ_REQ_STYLE_CHANGE2 (0xafc, the one a 2018+ client
# sends), CZ_REQ_STYLE_CLOSE (0xa48) and ZC_STYLE_CHANGE_RES (0xa47).
comp = rb / "src/UI/Components/Stylist"
comp.mkdir(parents=True, exist_ok=True)
for name in ("Stylist.js", "Stylist.html", "Stylist.css"):
    shutil.copyfile(root / "patches" / name, comp / name)
print("installed the Stylist component")

# 0006 - The companion window (CompanionPanel).
#
# Same shape as the Stylist above: a real GUIComponent, not a mod, because the
# plugin API can style components but cannot register one. What makes this one
# different is where it is opened from - a button in the Basic Information
# window's shortcut strip, beside Attendance Check, so companion management is
# a click instead of an @command.
comp = rb / "src/UI/Components/CompanionPanel"
comp.mkdir(parents=True, exist_ok=True)
for name in ("CompanionPanel.js", "CompanionPanel.html", "CompanionPanel.css"):
    shutil.copyfile(root / "patches" / name, comp / name)
print("installed the CompanionPanel component")

# A shortcut button in the Basic Information strip, beside Attendance Check.
#
# PACKETVER 20221005 selects BasicInfoV5 (MapEngine calls selectUIVersion, which
# is date-based); V4 is patched too so the button is not silently missing if that
# ever moves. The two versions disagree on markup (V4 uses <button>, V5 uses
# <div>) and on indentation, so the element is inserted by finding the
# attendance button and copying whatever tag and indent it used.
def add_companion_button(path):
    text = path.read_text()
    if 'id="companion"' in text:
        print(f"{path.name} already has the companion button")
        return
    m = re.search(r'([ \t]*)<(div|button)\b[^>]*?id="attendance"', text)
    if not m:
        sys.exit(f"{path}: no attendance button to sit beside")
    indent, tag = m.group(1), m.group(2)
    element = (
        f'{indent}<{tag}\n'
        f'{indent}\tid="companion"\n'
        f'{indent}\tclass="event_add_cursor"\n'
        f'{indent}\tdata-background="menu_icon/bt_party.bmp"\n'
        f'{indent}\tdata-down="menu_icon/bt_party_press.bmp"\n'
        f'{indent}>\n'
        f'{indent}\t<span class="name">Companions</span>\n'
        f'{indent}</{tag}>\n'
    )
    text = text[:m.start()] + element + text[m.start():]
    path.write_text(text)
    print(f"added the Companions button to {path.name}")

for version in ("BasicInfoV4", "BasicInfoV5"):
    candidate = rb / f"src/UI/Components/BasicInfo/{version}/{version}.html"
    if candidate.exists():
        add_companion_button(candidate)

# The dispatcher: BasicInfoCommon's switch is what turns a button press into a
# window, which is how the attendance button works too.
p = rb / "src/UI/Components/BasicInfo/BasicInfoCommon.js"
s = p.read_text()
if "CompanionPanel" in s:
    print("BasicInfoCommon.js already dispatches the companion button")
else:
    if "from 'UI/Components/CheckAttendance/CheckAttendance.js';" not in s:
        sys.exit("BasicInfoCommon.js: no CheckAttendance import to anchor on")
    s = s.replace(
        "from 'UI/Components/CheckAttendance/CheckAttendance.js';",
        "from 'UI/Components/CheckAttendance/CheckAttendance.js';\n"
        "import CompanionPanel from 'UI/Components/CompanionPanel/CompanionPanel.js';",
        1,
    )
    if "case 'attendance':" not in s:
        sys.exit("BasicInfoCommon.js: no attendance case to anchor on")
    s = s.replace(
        "case 'attendance':",
        "case 'companion':\n"
        "\t\t\t\tCompanionPanel.toggle();\n"
        "\t\t\t\tbreak;\n"
        "\t\t\tcase 'attendance':",
        1,
    )
    p.write_text(s)
    print("wired the companion button into BasicInfoCommon.js")

# The component must also be prepared at startup, or its _host is still null when
# the first button press calls toggle() - and the failure surfaces as
# "Cannot read properties of null (reading 'style')" inside GUIComponent.toggle,
# which says nothing about the missing call. MapEngine has an explicit prepare()
# list; ours goes beside CheckAttendance, the other button-strip window.
p = rb / "src/Engine/MapEngine.js"
s = p.read_text()

# The import is not optional: a bundler does not resolve bare identifiers, so a
# call to an unimported module compiles cleanly and throws at runtime - and since
# it throws inside MapEngine.init, everything later in that function is skipped
# (ChatBox.onRequestTalk is assigned further down, so commands stop working; the
# UI engines below never initialise, so their packets crash on a null host).
NEEDS_IMPORT = "import CompanionPanel from 'UI/Components/CompanionPanel/CompanionPanel.js';"
if NEEDS_IMPORT in s:
    print("MapEngine.js already imports CompanionPanel")
else:
    anchor_import = "import Achievement from 'UI/Components/Achievement/Achievement.js';"
    if anchor_import not in s:
        sys.exit("MapEngine.js: no Achievement import to anchor the CompanionPanel import on")
    s = s.replace(anchor_import, anchor_import + "\n" + NEEDS_IMPORT, 1)
    p.write_text(s)
    print("imported CompanionPanel into MapEngine.js")

if "CompanionPanel.prepare()" in s:
    print("MapEngine.js already prepares CompanionPanel")
else:
    anchor_prepare = """\t\t\tif (Configs.get('enableCheckAttendance') && PACKETVER.value >= 20180307) {
\t\t\t\tCheckAttendance.prepare();
\t\t\t}"""
    if anchor_prepare not in s:
        sys.exit("MapEngine.js: no CheckAttendance prepare block to anchor on")
    s = s.replace(
        anchor_prepare,
        anchor_prepare + "\n\n\t\t\t// The companion window opens from a button in the Basic Information strip.\n"
        "\t\t\tCompanionPanel.prepare();",
        1,
    )
    p.write_text(s)
    print("wired CompanionPanel.prepare() into MapEngine.js")

# Fail loudly if the two ever drift apart again: a prepare() call whose module
# was never imported is a runtime crash that no build will report.
if "CompanionPanel.prepare()" in s and NEEDS_IMPORT not in s:
    sys.exit("MapEngine.js: CompanionPanel.prepare() is called but CompanionPanel is not imported")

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

# Mesmo tema claro na janela de Equipamento (EquipmentV4).
eq_css = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.css"
_e = eq_css.read_text()
if "Mochila theme" in _e:
    print("EquipmentV4.css already has the Mochila theme")
else:
    _etheme = (root / "patches" / "EquipmentV4-theme.css").read_text()
    eq_css.write_text(_e + "\n\n" + _etheme)
    print("appended the Mochila theme to EquipmentV4.css")

# Alarga o limite de colunas do inventario (6-8 -> 6-16) pra um grid largo estilo
# roclassic. A matematica continua em 32px (nossas celulas tambem sao 32px).
inv_common = rb / "src/UI/Components/Inventory/InventoryCommon.js"
_c = inv_common.read_text()
if "/* mochila-widen */" in _c:
    print("InventoryCommon.js already widened")
else:
    _b1 = "width = Math.min(Math.max(width, 6), 8);"
    if _b1 not in _c:
        sys.exit("InventoryCommon.js: resize() clamp not found to widen")
    _c = _c.replace(_b1, "width = Math.min(Math.max(width, 6), 16); /* mochila-widen */", 1)
    _b2 = "w = Math.min(Math.max(w, 6), resizableHeight ? 8 : 9);"
    if _b2 not in _c:
        sys.exit("InventoryCommon.js: onResize() clamp not found to widen")
    _c = _c.replace(_b2, "w = Math.min(Math.max(w, 6), resizableHeight ? 8 : 16);", 1)
    inv_common.write_text(_c)
    print("widened the inventory column range (6-16)")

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
        "\tfunction _invSortList(list) {\n"
        "\t\tconst key = Component._invSort || 'default';\n"
        "\t\tconst copy = list.slice();\n"
        "\t\tif (key === 'name') { copy.sort((a, b) => _invName(a).localeCompare(_invName(b))); }\n"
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

p = rb / "src/Network/PacketStructure.js"
s = p.read_text()
if "CZ_REQ_STYLE_CHANGE2" in s:
    print("PacketStructure.js already patched")
else:
    anchor = "export default PACKET;"
    if anchor not in s:
        sys.exit("PacketStructure.js: no `export default PACKET;` to append before")
    block = """
// 0xafc - the stylist's "buy this look".
//
// Every field is an index into the server's stylist table, not a look value,
// and a zero means "leave this one alone". CHANGE2 rather than CHANGE: a
// client of 2018-05-16 or newer sends the longer one, which carries BodyStyle.
PACKET.CZ.REQ_STYLE_CHANGE2 = function PACKET_CZ_REQ_STYLE_CHANGE2() {
	this.HeadPalette = 0;
	this.HeadStyle = 0;
	this.BodyPalette = 0;
	this.TopAccessory = 0;
	this.MidAccessory = 0;
	this.BottomAccessory = 0;
	this.BodyStyle = 0;
};
PACKET.CZ.REQ_STYLE_CHANGE2.prototype.build = function () {
	const pkt_buf = new BinaryWriter(16);

	pkt_buf.writeShort(0xafc);
	pkt_buf.writeShort(this.HeadPalette);
	pkt_buf.writeShort(this.HeadStyle);
	pkt_buf.writeShort(this.BodyPalette);
	pkt_buf.writeShort(this.TopAccessory);
	pkt_buf.writeShort(this.MidAccessory);
	pkt_buf.writeShort(this.BottomAccessory);
	pkt_buf.writeShort(this.BodyStyle);

	return pkt_buf;
};

// 0xa48 - the window is gone. Without it the server leaves stylist_open set
// and refuses to open it a second time until the next map change.
PACKET.CZ.REQ_STYLE_CLOSE = function PACKET_CZ_REQ_STYLE_CLOSE() {};
PACKET.CZ.REQ_STYLE_CLOSE.prototype.build = function () {
	const pkt_buf = new BinaryWriter(2);

	pkt_buf.writeShort(0xa48);

	return pkt_buf;
};

// 0xa47 - flag is non-zero when the server refused the look.
PACKET.ZC.STYLE_CHANGE_RES = function PACKET_ZC_STYLE_CHANGE_RES(fp, end) {
	this.flag = fp.readUChar();
};
PACKET.ZC.STYLE_CHANGE_RES.size = 3;

"""
    p.write_text(s.replace(anchor, block + anchor, 1))
    print("patched PacketStructure.js (stylist packets)")

p = rb / "src/Network/PacketRegister.js"
s = p.read_text()
if "STYLE_CHANGE_RES" in s:
    print("PacketRegister.js already patched")
else:
    anchor = "\t0xa4e: PACKET.ZC.RANDOM_COMBINE_ITEM_UI_OPEN,"
    if anchor not in s:
        sys.exit("PacketRegister.js: no 0xa4e line to hang the stylist response off")
    p.write_text(s.replace(anchor, "\t0xa47: PACKET.ZC.STYLE_CHANGE_RES,\n" + anchor, 1))
    print("patched PacketRegister.js (0xa47)")

p = rb / "src/Engine/MapEngine/UIOpen.js"
s = p.read_text()
if "Stylist" in s:
    print("UIOpen.js already patched")
else:
    s = s.replace(
        "import EnchantUI from 'UI/Components/Enchant/Enchant.js';",
        "import EnchantUI from 'UI/Components/Enchant/Enchant.js';\nimport Stylist from 'UI/Components/Stylist/Stylist.js';",
        1,
    )
    old = "\tswitch (pkt.ui_type) {\n\t\tcase 7:"
    new = (
        "\tswitch (pkt.ui_type) {\n"
        "\t\tcase 1:\n"
        "\t\t\t// The stylist. rAthena sets sd->state.stylist_open when it sends\n"
        "\t\t\t// this, and only clears it on a successful buy or on our close\n"
        "\t\t\t// packet -- so the window has to answer either way.\n"
        "\t\t\tif (PACKETVER.value >= 20151104) {\n"
        "\t\t\t\t// Guarded: a window that throws while appending leaves the\n"
        "\t\t\t\t// component half-attached and holding the keyboard, and the\n"
        "\t\t\t\t// player has no way back to character select but to quit.\n"
        "\t\t\t\ttry {\n"
        "\t\t\t\t\tStylist.append();\n"
        "\t\t\t\t} catch (e) {\n"
        "\t\t\t\t\tconsole.error('[Stylist] could not open:', e);\n"
        "\t\t\t\t\tStylist.remove();\n"
        "\t\t\t\t}\n"
        "\t\t\t}\n"
        "\t\t\tbreak;\n"
        "\t\tcase 7:"
    )
    if old not in s:
        sys.exit("UIOpen.js: the ui_type switch no longer matches; re-check the patch")
    p.write_text(s.replace(old, new, 1))
    print("patched UIOpen.js (ui_type 1 opens the stylist)")

# 0011 - The window layout is never written unless something removes the
# windows first.
#
# Every component saves its position, size and open/closed state in its
# onRemove hook -- InventoryCommon, EquipmentCommon and the rest all do it
# there, and nowhere else. onRemove runs when UIManager tears the components
# down, which happens on a return to character select and on nothing else.
#
# So quitting from inside the game never wrote the layout at all: the process
# ends, the renderer goes with it, and the values were still only in the
# components. It reads as "it forgot where I put my windows", and it is not a
# flushing problem -- there was nothing in localStorage to flush. Volume
# survives the same quit because Audio preferences are saved as they change.
#
# pagehide covers a browser tab and any normal navigation. The desktop shell
# exits the process outright, which fires no page event at all, so the same
# work is exposed for it to call before it starts tearing the stack down.
p = rb / "src/App/Online.js"
s = p.read_text()
if "roPersistUI" in s:
    print("Online.js already patched")
else:
    old = """import GameEngine from 'Engine/GameEngine.js';
import Plugins from 'Plugins/PluginManager.js';"""
    new = """import GameEngine from 'Engine/GameEngine.js';
import Plugins from 'Plugins/PluginManager.js';
import UIManager from 'UI/UIManager.js';"""
    if s.count(old) != 1:
        sys.exit("Online.js: imports no longer match; re-check the patch")
    s = s.replace(old, new, 1)

    old = """	window.onbeforeunload = function () {
		return 'Are you sure to exit roBrowser ?';
	};"""
    new = """	window.onbeforeunload = function () {
		return 'Are you sure to exit roBrowser ?';
	};

	// Components write their layout in onRemove and nowhere else, so the
	// layout only survives if something removes them. Nothing does when the
	// page simply goes away.
	const persistUI = function () {
		try {
			UIManager.removeComponents();
		} catch (e) {
			console.warn('could not save the window layout', e);
		}
	};
	window.addEventListener('pagehide', persistUI);
	// For a host that ends the process without a page event of any kind.
	window.roPersistUI = persistUI;"""
    if s.count(old) != 1:
        sys.exit("Online.js: onbeforeunload no longer matches; re-check the patch")
    s = s.replace(old, new, 1)
    p.write_text(s)
    print("patched Online.js (save the window layout when the page goes away)")

# 0012 - Put the cart/mount controls below the equipment grid and actually
# show them when their state is active.
#
# roBrowser ships both controls in every equipment layout, positioned over the
# character preview. Their stylesheet default is `display: none`, while the
# state updater tries to reveal them with `style.display = ''`. Clearing the
# inline value merely exposes the stylesheet's `display: none` again, so the
# controls can never appear. V4 is the layout selected by our 20221005 packet
# version. Give that layout the cleaner native control bar used by the client
# UI the assets came from; older layouts retain their upstream geometry.
# `allRidingState` is deliberately not included: Halter Lead Box class mounts
# use that separate state and cannot be removed by this REQ_CARTOFF control.
p = rb / "src/UI/Components/Equipment/EquipmentCommon.js"
s = p.read_text()
old = """\t\t\t\tif (_lastState & HasAttachmentState || _hasCart) {
\t\t\t\t\tif (removeOpt) removeOpt.style.display = '';
\t\t\t\t} else {
\t\t\t\t\tif (removeOpt) removeOpt.style.display = 'none';
\t\t\t\t}

\t\t\t\tif (_lastState & HasCartState || _hasCart) {
\t\t\t\t\tif (cartBtn) cartBtn.style.display = '';
\t\t\t\t} else {
\t\t\t\t\tif (cartBtn) cartBtn.style.display = 'none';
\t\t\t\t}"""
new = """\t\t\t\tconst hasAttachment = Boolean(_lastState & HasAttachmentState || _hasCart);
\t\t\t\tconst hasCart = Boolean(_lastState & HasCartState || _hasCart);

\t\t\t\tif (hasAttachment) {
\t\t\t\t\t// The stylesheet default is none; clearing the inline value does
\t\t\t\t\t// not override it and left the button permanently invisible.
\t\t\t\t\tif (removeOpt) removeOpt.style.display = 'block';
\t\t\t\t} else {
\t\t\t\t\tif (removeOpt) removeOpt.style.display = 'none';
\t\t\t\t}
\t\t\t\tconst removeControl = removeOpt && removeOpt.closest('.attachment-control');
\t\t\t\tif (removeControl) removeControl.style.display = hasAttachment ? 'flex' : 'none';

\t\t\t\tif (hasCart) {
\t\t\t\t\tif (cartBtn) cartBtn.style.display = 'block';
\t\t\t\t} else {
\t\t\t\t\tif (cartBtn) cartBtn.style.display = 'none';
\t\t\t\t}
\t\t\t\tconst cartControl = cartBtn && cartBtn.closest('.attachment-control');
\t\t\t\tif (cartControl) cartControl.style.display = hasCart ? 'flex' : 'none';

\t\t\t\tconst attachmentControls = root.querySelector('.attachment-controls');
\t\t\t\tif (attachmentControls) {
\t\t\t\t\tconst showAttachmentControls =
\t\t\t\t\t\tcurrentTabId === 'general' && (hasAttachment || hasCart);
\t\t\t\t\tattachmentControls.style.display = showAttachmentControls ? 'flex' : 'none';
\t\t\t\t\tconst panel = root.querySelector('.panel');
\t\t\t\t\tif (panel) panel.classList.toggle('has-attachment-controls', showAttachmentControls);
\t\t\t\t}"""
# Upstream now shows the buttons with 'block' itself (its 89d91d3f); the
# control bar below is still ours, so either spelling is the anchor.
old_block = old.replace("style.display = '';", "style.display = 'block';")
if "left the button permanently invisible" in s:
    print("EquipmentCommon.js attachment controls already patched")
elif s.count(old) == 1 or s.count(old_block) == 1:
    p.write_text(s.replace(old if s.count(old) == 1 else old_block, new, 1))
    print("patched EquipmentCommon.js (attachment controls become visible)")
else:
    sys.exit("EquipmentCommon.js: attachment visibility no longer matches (%d hits); re-check the patch" % (s.count(old) + s.count(old_block)))

# The V4 controls sit outside the tab tables, so switching away from General
# must hide their strip explicitly. Restore it only when one of its state-
# controlled buttons is active.
p = rb / "src/UI/Components/Equipment/EquipmentCommon.js"
s = p.read_text()
old = """\t\tcurrentTabId = selectedId;

\t\tif (switchEquip) {"""
new = """\t\tcurrentTabId = selectedId;

\t\tconst attachmentControls = root.querySelector('.attachment-controls');
\t\tif (attachmentControls) {
\t\t\tconst hasVisibleControl = Array.from(attachmentControls.querySelectorAll('button')).some(
\t\t\t\tbutton => button.style.display === 'block'
\t\t\t);
\t\t\tconst showAttachmentControls = currentTabId === 'general' && hasVisibleControl;
\t\t\tattachmentControls.style.display = showAttachmentControls ? 'flex' : 'none';
\t\t\tconst panel = root.querySelector('.panel');
\t\t\tif (panel) panel.classList.toggle('has-attachment-controls', showAttachmentControls);
\t\t}

\t\tif (switchEquip) {"""
if "const hasVisibleControl" in s:
    print("EquipmentCommon.js attachment tab visibility already patched")
elif s.count(old) == 1:
    p.write_text(s.replace(old, new, 1))
    print("patched EquipmentCommon.js (attachment controls follow General tab)")
else:
    sys.exit("EquipmentCommon.js: tab-switch anchor no longer matches (%d hits); re-check the patch" % s.count(old))

p = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.html"
s = p.read_text()
old_controls = """\t\t\t\t\t\t<button
\t\t\t\t\t\t\tclass="cartitems"
\t\t\t\t\t\t\tdata-background="basic_interface/btn_items_off.bmp"
\t\t\t\t\t\t\tdata-hover="basic_interface/btn_items_on.bmp"
\t\t\t\t\t\t></button>
\t\t\t\t\t\t<button class="removeOption" data-background="basic_interface/btn_off.bmp"></button>
"""
new_controls = ""
old_footer = """\t\t<div class="footer" id="equipment_footer" data-background="basic_interface/equipwin_bg2.bmp">
\t\t\t<div class="left">"""
new_footer = """\t\t<div class="attachment-controls" data-background="basic_interface/equipwin_bg3.bmp">
\t\t\t<div class="attachment-control mount-control">
\t\t\t\t<span>Mount/Cart</span>
\t\t\t\t<button
\t\t\t\t\tclass="removeOption"
\t\t\t\t\tdata-background="basic_interface/grp_online.bmp"
\t\t\t\t\tdata-hover="basic_interface/grp_offline.bmp"
\t\t\t\t></button>
\t\t\t</div>
\t\t\t<div class="attachment-control cart-control">
\t\t\t\t<span>Cart</span>
\t\t\t\t<button
\t\t\t\t\tclass="cartitems"
\t\t\t\t\tdata-background="basic_interface/btn_items_off.bmp"
\t\t\t\t\tdata-hover="basic_interface/btn_items_on.bmp"
\t\t\t\t></button>
\t\t\t</div>
\t\t</div>
\t\t<div class="footer" id="equipment_footer" data-background="basic_interface/equipwin_bg2.bmp">
\t\t\t<div class="left">"""
if "class=\"attachment-controls\"" in s:
    print("EquipmentV4.html attachment controls already moved")
elif s.count(old_controls) == 1 and s.count(old_footer) == 1:
    s = s.replace(old_controls, new_controls, 1)
    s = s.replace(old_footer, new_footer, 1)
    p.write_text(s)
    print("patched EquipmentV4.html (attachment controls below equipment grid)")
else:
    sys.exit("EquipmentV4.html: attachment control anchors no longer match; re-check the patch")

p = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.css"
s = p.read_text()
anchor = """#EquipmentV4 .removeOption {
\tposition: absolute;
\ttop: 90px;
\tleft: 12px;
\twidth: 36px;
\theight: 36px;
\tbackground-repeat: no-repeat;
\tbackground-color: transparent;
\tborder: none;
\tdisplay: none;
}
"""
replacement = """#EquipmentV4 .attachment-controls {
\tdisplay: none;
\tposition: relative;
\theight: 23px;
\tbackground-repeat: no-repeat;
}
#EquipmentV4 .panel.has-attachment-controls {
\theight: 173px;
}
#EquipmentV4 .attachment-control {
\tposition: absolute;
\ttop: -4px;
\tdisplay: none;
\talign-items: center;
\theight: 23px;
\twhite-space: nowrap;
\ttext-shadow: 1px 1px white;
}
#EquipmentV4 .mount-control {
\tleft: 108px;
}
#EquipmentV4 .cart-control {
\tleft: 207px;
}
#EquipmentV4 .attachment-control button {
\tposition: static;
\tmargin-left: 6px;
\tbackground-repeat: no-repeat;
\tbackground-color: transparent;
\tborder: none;
\tdisplay: none;
}
#EquipmentV4 .mount-control .removeOption {
\twidth: 14px;
\theight: 14px;
}
#EquipmentV4 .cart-control .cartitems {
\twidth: 30px;
\theight: 20px;
}
"""
if "#EquipmentV4 .attachment-controls" in s:
    print("EquipmentV4.css attachment controls already styled")
elif s.count(anchor) == 1:
    # The cart rule immediately before this block is superseded by the more
    # specific descendant rule, so only the second legacy-position block has
    # to be replaced.
    p.write_text(s.replace(anchor, replacement, 1))
    print("patched EquipmentV4.css (bottom attachment-control layout)")
else:
    sys.exit("EquipmentV4.css: removeOption block no longer matches (%d hits); re-check the patch" % s.count(anchor))

PY

python3 "$ROOT/scripts/patch-client-controls.py" "$ROOT" "$RB"
