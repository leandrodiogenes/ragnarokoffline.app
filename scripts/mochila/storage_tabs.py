"""Kafra (StorageV3): aba "Todos", aba lembrada na hora da troca e ordenação por Tipo.

A Kafra usa a POSIÇÃO do botão como id da aba (0..6 = Itens, Cash, Armaduras,
Armas, Munição, Cartas, Outros). Para não mexer nesses índices, "Todos" entra
como o 8º botão (id 7) e aparece em primeiro só pelo CSS (`order: -1`).

  1. Storage.html: botão `.all` no fim da lista de abas;
  2. StorageCommon.js:
     - o que aparece (addItemSub) e a contagem "n/total itens" aceitam a aba 7;
     - onSwitchTab: a aba 7 não tem bitmap `tab_itm_ex_08.bmp` — sem isto o
       redesenho (que só roda no callback do bitmap) nunca acontecia; e a aba
       é SALVA na hora (antes só no onRemove);
     - onAppend: remarca a aba salva a cada abertura.
  3. CSS: rótulo "Todos" e posição em primeiro.
  4. Ordenação "Tipo" (como na Mochila): agrupa pelo tipo do item e, dentro do
     tipo, mantém a ordem da Kafra.
  5. Ordenação "Nível" (nível requerido, maior primeiro; empate = nome), só nas
     abas Armaduras(2)/Armas(3) — nas outras a opção some e volta para "Ordem".
  6. Aba por página (#232): o clique avisa o StoragePages (stTabPicked) e ele põe a
     aba da página que abre (stSetTab). `_preferences.tab` é só a aba do momento.
Idempotente; falha alto se uma âncora mudar. Doc: ro-source/UI-PADROES.md.
"""
import sys

GUARD = "/* storage-tabs */"
ALL = 7


def _sub(source, anchor, new, where, count=1):
    n = source.count(anchor)
    if n != count:
        sys.exit(f"storage_tabs: anchor found {n}x (expected {count}) in {where}: {anchor[:80]!r}")
    return source.replace(anchor, new)


def apply(root, rb):
    base = rb / "src/UI/Components/Storage"

    # ---- HTML ----
    path = base / "StorageV3/Storage.html"
    s = path.read_text(encoding="utf-8")
    if 'class="all"' not in s:
        s = _sub(s, '\t\t\t\t\t\t<button class="etc"></button>\n',
                 '\t\t\t\t\t\t<button class="etc"></button>\n'
                 '\t\t\t\t\t\t<button class="all" title="Todos os itens"></button>\n',
                 "Storage.html (tabs)")
        path.write_text(s, encoding="utf-8", newline="\n")
    s = path.read_text(encoding="utf-8")
    if '<option value="type">Tipo</option>' not in s:
        s = _sub(s, '\t\t\t<option value="name">Nome</option>\n',
                 '\t\t\t<option value="name">Nome</option>\n\t\t\t<option value="type">Tipo</option>\n',
                 "Storage.html (sort)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- JS ----
    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        inTab = f"(_preferences.tab === {ALL} || {{t}} === _preferences.tab)"
        s = _sub(s, "\t\tif (tab === _preferences.tab && _stMatch(item)) {",
                 "\t\tif (" + inTab.format(t="tab") + " && _stMatch(item)) { /* storage-tabs */",
                 "StorageCommon.js (addItemSub)")
        s = _sub(s, "\t\t\tconst _tabItems = _list.filter(it => getItemTab(it) === _preferences.tab);",
                 "\t\t\tconst _tabItems = _list.filter(it => " + inTab.format(t="getItemTab(it)") + ");",
                 "StorageCommon.js (count)")
        s = _sub(s, "\tfunction onSwitchTab(idx) {\n\t\t_preferences.tab = idx;\n",
                 "\tfunction onSwitchTab(idx) {\n\t\t_preferences.tab = idx;\n"
                 "\t\ttry { _preferences.save(); } catch (_e) {} // storage-tabs: lembra a aba na hora\n"
                 f"\t\tif (idx === {ALL}) {{ requestFilter(); return; }} // 'Todos' não tem bitmap de aba\n",
                 "StorageCommon.js (onSwitchTab)")
        s = _sub(s, "\tComponent.onAppend = function onAppend() {\n\t\tthis.ui.show();\n",
                 "\tComponent.onAppend = function onAppend() {\n\t\tthis.ui.show();\n"
                 "\t\t// storage-tabs: a aba salva fica marcada a cada abertura\n"
                 "\t\tthis.getRoot().querySelectorAll('.tabs button').forEach((b, i) => b.classList.toggle('selected', i === (_preferences.tab || 0)));\n",
                 "StorageCommon.js (onAppend)")
        path.write_text(s + "\n" + GUARD + "\n", encoding="utf-8", newline="\n")
    s = path.read_text(encoding="utf-8")
    if "storage-tabs: tipo" not in s:
        s = _sub(s, "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n",
                 "\t\tif (key === 'amount') { return list.slice().sort((a, b) => (b.count || 1) - (a.count || 1)); }\n"
                 "\t\tif (key === 'type') { return list.slice().sort((a, b) => (a.type - b.type) || (a.index - b.index)); } // storage-tabs: tipo\n",
                 "StorageCommon.js (_stSortList)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- ordenação por nível requerido (só Armaduras/Armas) ----
    path = base / "StorageV3/Storage.html"
    s = path.read_text(encoding="utf-8")
    if 'value="level"' not in s:
        s = _sub(s, '\t\t\t<option value="type">Tipo</option>\n',
                 '\t\t\t<option value="type">Tipo</option>\n\t\t\t<option value="level" hidden>Nível</option>\n',
                 "Storage.html (sort level)")
        path.write_text(s, encoding="utf-8", newline="\n")
    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if "storage-tabs: nivel" not in s:
        s = _sub(s, "\t\tif (key === 'type') {",
                 "\t\tif (key === 'level') { const _lv = it => globalThis.__itemSlot?.requiredLevel?.(it) || 0; "
                 "return list.slice().sort((a, b) => (_lv(b) - _lv(a)) || _stName(a).localeCompare(_stName(b))); } // storage-tabs: nivel\n"
                 "\t\tif (key === 'type') {",
                 "StorageCommon.js (_stSortList level)")
        s = _sub(s, "\tfunction _stSortList(list) {\n",
                 "\tfunction _stSortOptions() { // storage-tabs: nivel só em Armaduras/Armas\n"
                 "\t\tconst sel = Component.getRoot()?.querySelector('.st-sort');\n"
                 "\t\tif (sel) sel.value = Component._stSort || 'default'; // #263\n"
                 "\t\tconst opt = sel?.querySelector('option[value=\"level\"]');\n"
                 "\t\tif (!opt) return;\n"
                 "\t\tconst gear = _preferences.tab === 2 || _preferences.tab === 3;\n"
                 "\t\topt.hidden = !gear;\n"
                 "\t\tif (!gear && sel.value === 'level') { sel.value = 'default'; Component._stSort = 'default'; }\n"
                 "\t}\n"
                 "\tfunction _stSortList(list) {\n",
                 "StorageCommon.js (sort options)")
        s = _sub(s, "\t\ttry { _preferences.save(); } catch (_e) {} // storage-tabs: lembra a aba na hora\n",
                 "\t\ttry { _preferences.save(); } catch (_e) {} // storage-tabs: lembra a aba na hora\n"
                 "\t\t_stSortOptions();\n",
                 "StorageCommon.js (onSwitchTab)")
        s = _sub(s, "\t\t// storage-tabs: a aba salva fica marcada a cada abertura\n",
                 "\t\t// storage-tabs: a aba salva fica marcada a cada abertura\n\t\t_stSortOptions();\n",
                 "StorageCommon.js (onAppend)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- ordenação reaplicada ao reabrir ----
    # A Kafra esvazia a lista ao fechar e o setItems da reabertura desenha na
    # ordem de chegada; o select continuava mostrando a ordenação escolhida.
    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if "storage-tabs: reordena" not in s:
        s = _sub(s, "\tComponent.setItems = function setItems(items) {\n"
                    "\t\tfor (let i = 0, count = items.length; i < count; ++i) {\n"
                    "\t\t\tif (this.addItemSub(items[i])) {\n"
                    "\t\t\t\t_list.push(items[i]);\n"
                    "\t\t\t}\n"
                    "\t\t}\n",
                 "\tComponent.setItems = function setItems(items) {\n"
                 "\t\tfor (let i = 0, count = items.length; i < count; ++i) {\n"
                 "\t\t\tif (this.addItemSub(items[i])) {\n"
                 "\t\t\t\t_list.push(items[i]);\n"
                 "\t\t\t}\n"
                 "\t\t}\n"
                 "\t\t// storage-tabs: reordena — a ordenação do select vale também ao reabrir\n"
                 "\t\tconst _sel = this.getRoot()?.querySelector('.st-sort');\n"
                 "\t\tif (_sel) _sel.value = Component._stSort || 'default'; // #263: a ordem salva desta página e aba\n"
                 "\t\t_stSortOptions();\n"
                 "\t\tif ((Component._stSort || 'default') !== 'default') requestFilter();\n",
                 "StorageCommon.js (resort on setItems)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- aba por página (#232) ----
    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if "storage-tabs: pagina" not in s:
        s = _sub(s, "\tfunction onSwitchTab(idx) {\n\t\t_preferences.tab = idx;\n",
                 "\t// storage-tabs: pagina — aba da página que abre (StoragePages), sem contar como clique\n"
                 "\tComponent.stSetTab = function stSetTab(idx) {\n"
                 "\t\tif (!(idx >= 0 && idx <= 8) || _preferences.tab === idx) return;\n"
                 "\t\t_preferences.tab = idx;\n"
                 "\t\tconst root = Component.getRoot();\n"
                 "\t\tif (!root) return;\n"
                 "\t\troot.querySelectorAll('.tabs button').forEach((b, i) => b.classList.toggle('selected', i === idx));\n"
                 "\t\t_stSortOptions();\n"
                 "\t\tif (_list.length) requestFilter();\n"
                 "\t};\n"
                 "\tfunction onSwitchTab(idx) {\n\t\t_preferences.tab = idx;\n"
                 "\t\tComponent.stTabPicked?.(idx);\n",
                 "StorageCommon.js (aba por página)")
        path.write_text(s, encoding="utf-8", newline="\n")

    # ---- CSS ----
    path = base / "StorageV3/Storage.css"
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        s += (f"\n{GUARD}\n"
              "#Storage .tabs .all { order: -1 !important; }\n"
              "#Storage .tabs .all::after { content: 'Todos' !important; }\n")
        path.write_text(s, encoding="utf-8", newline="\n")
    # A posição 7 segue sendo Todos; Costume usa a posição 8.
    path = base / "StorageV3/Storage.html"
    s = path.read_text(encoding="utf-8")
    if 'class="costume" title="Itens Costume"' not in s:
        s = _sub(s, '<button class="all" title="Todos os itens"></button>',
                 '<button class="all" title="Todos os itens"></button>\n'
                 '\t\t\t\t\t\t<button class="costume" title="Itens Costume"></button>',
                 "Storage.html (costume)")
        path.write_text(s, encoding="utf-8", newline="\n")
    path = base / "StorageCommon.js"
    s = path.read_text(encoding="utf-8")
    if "storage-tabs: costume" not in s:
        s = _sub(s, "\tfunction getItemTab(item) {\n\t\tswitch (item.type) {",
                 "\tfunction getItemTab(item) {\n"
                 "\t\t// storage-tabs: costume — slots visuais ou flag do ItemInfo\n"
                 "\t\tif (((Number(item.location) || 0) & 0x3c00) || DB.getItemInfo(item.ITID)?.costume === true) return 8;\n"
                 "\t\tswitch (item.type) {", "StorageCommon.js (costume)")
        s = _sub(s, "if (idx === 7) { requestFilter(); return; } // 'Todos' não tem bitmap de aba",
                 "if (idx >= 7) { requestFilter(); return; } // 'Todos' e 'Costume' não têm bitmap de aba",
                 "StorageCommon.js (costume switch)")
        path.write_text(s, encoding="utf-8", newline="\n")
    path = base / "StorageV3/Storage.css"
    s = path.read_text(encoding="utf-8")
    if "#Storage .tabs .costume::after" not in s:
        s += "#Storage .tabs .costume::after { content: 'Costume' !important; }\n"
        path.write_text(s, encoding="utf-8", newline="\n")
    if "#Storage .tabs .costume { order: 1" not in s:
        s += ("#Storage .tabs .costume { order: 1 !important; }\n"
              "#Storage .tabs .ammo, #Storage .tabs .card, #Storage .tabs .etc { order: 2 !important; }\n")
        path.write_text(s, encoding="utf-8", newline="\n")
    print("storage tabs: Todos + Costume + remembered tab + type/level sort")
