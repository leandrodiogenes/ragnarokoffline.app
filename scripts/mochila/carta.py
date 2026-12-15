"""Celebração de carta (épico 29) e central de notificações (épico 30): CartaCelebra (celebração), NotifyCenter (coluna única de
avisos, loot e faixas, #423-#426) e CartaConfig (janela Esc → Notificações).

Copia os dois para src/UI/Components/CartaCelebra/. O MapEngine importa e prepara a janela (que importa a camada); a ponte entrega
o "@@event carta" ao CartaCelebra; o botão "Notificações" entra no menu Esc depois de "Tooltips" (tooltips.py). O balão nativo de loot
(ItemObtain, Engine/MapEngine/Item.js) passa pelo NotifyCenter.loot; o screenToast (CacadasShared) já entrega à central. Idempotente.
Servidor: album_card_event em third-party/midgard/.../album.cpp (gancho no pc_additem pelo apply-midgard.py).
"""
from pathlib import Path
import shutil
import sys
from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/CartaCelebra'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('CartaCelebra.js', 'CartaConfig.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    notify = rb / 'src/UI/Components/NotifyCenter'
    notify.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/NotifyCenter.js', notify / 'NotifyCenter.js')
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import TooltipConfig from 'UI/Components/Tooltips/TooltipConfig.js';",
             "\nimport CartaConfig from 'UI/Components/CartaCelebra/CartaConfig.js';", 'UI/Components/CartaCelebra/CartaConfig.js'),
            (add_after, '\t\t\tTooltipConfig.prepare();', '\n\t\t\tCartaConfig.prepare();', 'CartaConfig.prepare();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'carta') component('CartaCelebra')?.serverEvent?.(text);\n", "component('CartaCelebra')?.serverEvent"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'combo') component('CartaCelebra')?.comboEvent?.(text); // #629: combo completo no depósito\n",
             "component('CartaCelebra')?.comboEvent"),
        ],
        'src/Engine/MapEngine/Item.js': [
            (add_after, "import ItemObtain from 'UI/Components/ItemObtain/ItemObtain.js';",
             "\nimport NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';", 'UI/Components/NotifyCenter/NotifyCenter.js'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tTooltipConfig: TOP_LEFT,', '\n\tCartaConfig: TOP_LEFT,', 'CartaConfig: TOP_LEFT'),
        ],
        'src/UI/Components/Escape/Escape.html': [
            (add_after, '<button class="tooltips-cfg" title="Tooltips de item, monstro e mapa: o que mostram e como fixar">Tooltips</button>',
             '\n\t\t<button class="carta-cfg" title="Avisos, loot e celebração de carta: duração, fila, som">Notificações</button>',
             'class="carta-cfg"'),
        ],
        'src/UI/Components/Escape/Escape.js': [
            (add_after, "UIManager.getComponent('TooltipConfig').open();\n\t});",
             "\n\troot.querySelector('.carta-cfg').addEventListener('click', function () {\n"
             "\t\tEscape._host.style.display = 'none';\n"
             "\t\tUIManager.getComponent('CartaConfig').open();\n\t});",
             "UIManager.getComponent('CartaConfig').open()"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        if file.endswith('Escape.js'):  # o botão novo esconde/mostra junto com os outros
            s = s.replace('.tooltips-cfg, .hooked', '.tooltips-cfg, .carta-cfg, .hooked')
        if file.endswith('Item.js'):  # o balão nativo só abre se a central não tratou o item pego (#424)
            old = '\tItemObtain.append();\n\tItemObtain.set(pkt);\n'
            new = ('\tif (!NotifyCenter.loot(pkt)) { // Central de notificações (#424): cartão de Loot no lugar do balão\n'
                   '\t\tItemObtain.append();\n\t\tItemObtain.set(pkt);\n\t}\n')
            if 'NotifyCenter.loot(pkt)' not in s:
                if s.count(old) != 1:
                    sys.exit('Item.js: ItemObtain.append/set não encontrado')
                s = s.replace(old, new)
        path.write_bytes(s.encode('utf-8'))
    css = rb / 'src/UI/Components/Escape/Escape.css'
    c = css.read_text(encoding='utf-8')
    if '#Escape .container .carta-cfg' not in c:
        c += ('\n#Escape .container .carta-cfg { border: 1px solid #8f7748; border-radius: 4px; background: linear-gradient(#59482b,#2e2a24);'
              ' color: #fff0c8; font: bold 12px Arial; cursor: pointer; }\n')
        css.write_text(c, encoding='utf-8', newline='\n')
    print('carta: CartaCelebra, NotifyCenter and Esc > Notificacoes installed')
