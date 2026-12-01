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

    # ---- CSS ----
    path = base / "StorageV3/Storage.css"
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        s += (f"\n{GUARD}\n"
              "#Storage .tabs .all { order: -1 !important; }\n"
              "#Storage .tabs .all::after { content: 'Todos' !important; }\n")
        path.write_text(s, encoding="utf-8", newline="\n")
    print("storage tabs: Todos + remembered tab + type sort")
