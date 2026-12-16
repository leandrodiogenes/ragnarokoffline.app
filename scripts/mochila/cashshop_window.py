"""Cash Shop nova (#681, épico 49): janela CashShopWindow no lugar da CashShop nativa.

- Copia patches/CashShopWindow.js e patches/cashshop/CashShopConteudo.json (scripts/cashshop-gen.py) para
  src/UI/Components/CashShopWindow/.
- Engine/MapEngine/CashShop.js: a resposta do pedido de abrir (SE_CASHSHOP_OPEN*) abre a janela nova; o resultado de
  compra (SE_PC_BUY_CASHITEM_RESULT) vai para ela quando foi ela quem comprou. A nativa fica viva e escondida.
- CashShopIcon.js: clicar no ícone com a janela nova aberta fecha a janela.
- MapEngine.js (import + prepare), UIScale.js e o transporte @caixasui no ExtensionBridge.
Roda depois do caixas.py (âncoras do CaixasWindow) e do cashshop.py. Idempotente.
Doc: ro-source/CAIXAS-PROJECT.md → "Cash Shop nova".
"""
from pathlib import Path
import shutil
import sys

GUARD = 'cashshop nova (#681)'


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    changed = False
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'cashshop_window: âncora não é única em {path.name}: {old[:70]!r}')
        s = s.replace(old, new, 1)
        changed = True
    if changed:
        path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    ui = rb / 'src/UI'
    dst = ui / 'Components/CashShopWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/CashShopWindow.js', dst / 'CashShopWindow.js')
    shutil.copyfile(root / 'patches/cashshop/CashShopConteudo.json', dst / 'CashShopConteudo.json')

    _edit(rb / 'src/Engine/MapEngine/CashShop.js', [
        ("function onOpenCashShop(pkt) {\n",
         "function onOpenCashShop(pkt) {\n"
         f"\tif (globalThis.__cashShopWindow?.openFromServer?.(pkt)) return; // {GUARD}: abre a janela nova\n",
         'openFromServer'),
        ("function onSuccessCashShopBuyList(pkt) {\n",
         "function onSuccessCashShopBuyList(pkt) {\n"
         f"\tif (globalThis.__cashShopWindow?.onBuyResult?.(pkt)) return; // {GUARD}: compra feita pela janela nova\n",
         'onBuyResult'),
    ])
    _edit(ui / 'Components/CashShopIcon/CashShopIcon.js', [
        ("function onClickCashShopIcon() {\n",
         "function onClickCashShopIcon() {\n"
         f"\tif (globalThis.__cashShopWindow?.toggleIcon?.()) return; // {GUARD}: com a janela nova aberta, fecha\n",
         'toggleIcon'),
    ])

    caixas_imp = "import CaixasWindow from 'UI/Components/CaixasWindow/CaixasWindow.js'; // caixas (#706)\n"
    _edit(rb / 'src/Engine/MapEngine.js', [
        (caixas_imp, caixas_imp + f"import CashShopWindow from 'UI/Components/CashShopWindow/CashShopWindow.js'; // {GUARD}\n",
         'UI/Components/CashShopWindow/CashShopWindow.js'),
        ('\t\t\tCaixasWindow.prepare();\n', '\t\t\tCaixasWindow.prepare();\n\t\t\tCashShopWindow.prepare();\n', 'CashShopWindow.prepare();'),
    ])
    _edit(ui / 'UIScale.js', [
        ('\tCaixasWindow: TOP_LEFT,\n', '\tCaixasWindow: TOP_LEFT,\n\tCashShopWindow: TOP_LEFT,\n', 'CashShopWindow: TOP_LEFT'),
    ])
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    _edit(rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs', [
        ("    component('CaixasWindow')" + request, "    component('CaixasWindow')" + request + "\n    component('CashShopWindow')" + request,
         "component('CashShopWindow')?.setTransport"),
    ])
    print('cashshop_window: Cash Shop nova no lugar da nativa (#681)')
