"""Caixa de Itens no client (#185).

#187: nome, ícone e descrição do item 59910 no DB/Items/ItemTable.js (como o Bounty
Marker em patch-bounty-client.py; o item é nativo, não vem de mod). Ícone do
Golden Treasure Box (14623), escolhido pelo usuário.
#191: janela CaixaWindow (patches/CaixaWindow.*), #190: janela CaixaConfig + botão no menu Esc. MapEngine (import, prepare e reabrir
depois do teleporte), ExtensionBridge (transporte @caixa e "@@event caixa") e UIScale.
Roda depois do album.py (usa as linhas dele como âncora).
"""
from pathlib import Path
import shutil

from selo import add_after, add_before

ITEM_ID = 59910
# O DBManager guarda o nome do recurso como os BYTES CP949 lidos em latin1 (como o itemInfo do GRF):
# texto coreano em UTF-8 vira um caminho que não existe e o ícone fica vazio. Por isso '\xNN'.
RESOURCE = ''.join('\\x%02x' % b for b in '금보물상자'.encode('cp949'))
MARK = f"{ITEM_ID}: {{ ClassNum: 0, identifiedDisplayName: 'Caixa de Itens'"
ENTRY = (
    f"\t{ITEM_ID}: {{ ClassNum: 0, identifiedDisplayName: 'Caixa de Itens', unidentifiedDisplayName: 'Caixa de Itens', "
    f"identifiedResourceName: '{RESOURCE}', unidentifiedResourceName: '{RESOURCE}', "
    "identifiedDescriptionName: ['Guarda até ^0000FF40 itens^000000 dentro dela.', "
    "'Use para abrir: guarde, retire e dê um nome à caixa.', "
    "'O conteúdo acompanha a caixa: pela Kafra ela leva o kit para outro personagem da conta.', "
    "'^FF0000Não pode ser largada, negociada nem vendida.^000000', "
    "'Peso: ^7777771^000000'], "
    "unidentifiedDescriptionName: ['Guarda até 40 itens dentro dela.'], slotCount: 0 },\n"
)


def apply(root: Path, rb: Path) -> None:
    item_table(rb)
    window(root, rb)


def item_table(rb: Path) -> None:
    path = rb / 'src/DB/Items/ItemTable.js'
    source = path.read_text(encoding='utf-8')
    if MARK in source:
        return
    anchor = 'export default {\n'
    if source.count(anchor) != 1:
        raise SystemExit('caixa.py: âncora do ItemTable.js mudou')
    path.write_text(source.replace(anchor, anchor + ENTRY, 1), encoding='utf-8', newline='\n')
    print('caixa: item 59910 no ItemTable')


def window(root: Path, rb: Path) -> None:
    dst = rb / 'src/UI/Components/CaixaWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('CaixaWindow.js', 'CaixaWindow.html', 'CaixaWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import AlbumWindow, { albumIcon } from 'UI/Components/AlbumWindow/AlbumWindow.js';",
             "\nimport CaixaWindow, { caixaConfig } from 'UI/Components/CaixaWindow/CaixaWindow.js';", 'UI/Components/CaixaWindow/CaixaWindow.js'),
            (add_after, '\t\t\talbumIcon.prepare();', '\n\t\t\tCaixaWindow.prepare();\n\t\t\tcaixaConfig.prepare();', 'CaixaWindow.prepare();'),
            (add_after, '\t\talbumIcon.append();', '\n\t\tCaixaWindow.reopen();', 'CaixaWindow.reopen();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('AlbumWindow')" + request, "\n    component('CaixaWindow')" + request, "component('CaixaWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'caixa') component('CaixaWindow')?.serverEvent?.(text);\n", "command === 'caixa'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tAlbumWindow: TOP_LEFT,', '\n\tCaixaWindow: TOP_LEFT,\n\tCaixaConfig: TOP_LEFT,', 'CaixaWindow: TOP_LEFT'),
        ],
        # #190: menu Esc > "Caixa de Itens" (preço do vendedor), logo depois de "Atalhos da HUD" (hud_button_dock.py).
        'src/UI/Components/Escape/Escape.html': [
            (add_after, '<button class="hud-layout" title="Configurar posição e ordem dos atalhos">Atalhos da HUD</button>',
             '\n\t\t<button class="caixa-cfg" title="Preço da Caixa de Itens no Vendedor de Caixas (Prontera)">Caixa de Itens</button>',
             'class="caixa-cfg"'),
        ],
        'src/UI/Components/Escape/Escape.js': [
            (add_after, "\troot.querySelector('.hotkey').addEventListener('click', onToggleShortcutUI);",
             "\n\troot.querySelector('.caixa-cfg').addEventListener('click', function () {\n"
             "\t\tEscape._host.style.display = 'none';\n"
             "\t\tUIManager.getComponent('CaixaConfig').open();\n\t});",
             "UIManager.getComponent('CaixaConfig').open()"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        if file.endswith('Escape.js'):  # o botão novo esconde/mostra junto com os outros
            s = s.replace('.hotkey, .hud-layout, .hooked', '.hotkey, .hud-layout, .caixa-cfg, .hooked')
        path.write_bytes(s.encode('utf-8'))
    css = rb / 'src/UI/Components/Escape/Escape.css'
    c = css.read_text(encoding='utf-8')
    if '#Escape .container .caixa-cfg' not in c:
        c += ('\n#Escape .container .caixa-cfg { border: 1px solid #8f7748; border-radius: 4px; background: linear-gradient(#59482b,#2e2a24);'
              ' color: #fff0c8; font: bold 12px Arial; cursor: pointer; }\n')
        css.write_text(c, encoding='utf-8', newline='\n')
    print('caixa: CaixaWindow instalada')
