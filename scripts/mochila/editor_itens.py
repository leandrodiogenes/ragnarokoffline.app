"""Editor de itens no jogo, fase 1 (épico 61, #929-#933) no client. Roda depois do lootfiltro.py e antes do menu_esc.py.

- UI/Components/ItemEditor/: ItemEditLive (camada ao vivo: ItemTable, ItemMeta e View por cima do jogo, para TODO jogador),
  ItemEditorWindow (janela, só GM 99), ItemImage (BMP/SPR montados no client), ItemPack (Baixar pacote .zip), de
  patches/editor-itens/.
- MapEngine: prepara a janela e, a cada mapa pronto, pede as correções (só a 1ª vez vai ao servidor) e reabre a janela.
- ExtensionBridge: transporte @itemedui (ponte por pacote) e o aviso `@@event itemedit <id> <versão>`.
- Clique direito em item (ItemMenu e ItemSlot), atalho no HotkeyHub e cartão no Esc: o próprio ItemEditorWindow
  (globalThis.__itemEditor.menuEntries, Hotkeys.register, globalThis.__escTiles).
Servidor: módulo Midgard `itemedit` (third-party/midgard/.../itemedit.hpp). Arquivos: launcher/itemfiles.py (porta 3340).
Plano: ro-source/docs/editor-itens/PLANO.md; prévia aprovada: ro-source/docs/editor-itens/preview.html.
"""
from pathlib import Path
import json
import re
import shutil

from selo import add_after

FILES = ('ItemEditLive.js', 'NovoItem.js', 'ItemEditorWindow.js', 'ItemImage.js', 'ItemPack.js', 'DescModels.js', 'AjudaBonus.js', 'BonusPane.js', 'ScriptDesc.js', 'DadosPane.js', 'EfeitosPane.js', 'ComboPane.js', 'FxRecipes.js', 'IconCheck.js', 'ConferirPane.js')


def hat_effects(root: Path) -> list:
    """Os efeitos de chapéu que o comando `hateffect` aceita (#937): o enum HAT_EF_* do script.hpp do rAthena pinado, id = posição."""
    text = (root / 'vendor/rathena/src/map/script.hpp').read_text(encoding='utf-8', errors='replace')
    m = re.search(r'HAT_EF_MIN\s*=\s*0\s*,(.*?)\bHAT_EF_MAX\b', text, re.S)
    if not m:
        raise SystemExit('editor_itens: enum HAT_EF_* não encontrado no script.hpp')
    names = re.findall(r'^\s*([A-Z][A-Z0-9_]+)\s*,', re.sub(r'//[^\n]*', '', m.group(1)), re.M)
    return [[i + 1, n] for i, n in enumerate(names)]


def special_effects(root: Path) -> list:
    """Os efeitos de um instante do `specialeffect`/`specialeffect2` (receitas da aba Efeitos, #1040): o enum EF_* do script.hpp,
    com os valores explícitos (`EF_X = 1197`) respeitados."""
    text = (root / 'vendor/rathena/src/map/script.hpp').read_text(encoding='utf-8', errors='replace')
    m = re.search(r'EF_NONE\s*=\s*-1\s*,(.*?)\bEF_MAX\b', text, re.S)
    if not m:
        raise SystemExit('editor_itens: enum EF_* não encontrado no script.hpp')
    out, n = [], 0
    for name, val in re.findall(r'^\s*(EF_[A-Z0-9_]+)\s*(?:=\s*(\d+))?\s*,', re.sub(r'//[^\n]*', '', m.group(1)), re.M):
        if val:
            n = int(val)
        out.append([n, name])
        n += 1
    return out


def used_effects(root: Path) -> dict:
    """Os efeitos que os itens do jogo já usam no script (filtro "Usados por itens" das receitas, #1040): nome -> [total, ids...]
    (até 8 ids). Lê o item_db do rAthena pinado (re); itens de mods e o que foi editado no jogo não entram."""
    out = {}
    for f in sorted((root / 'vendor/rathena/db/re').glob('item_db*.yml')):
        cur = 0
        for line in f.read_text(encoding='utf-8', errors='replace').splitlines():
            m = re.match(r'\s*- Id:\s*(\d+)', line)
            if m:
                cur = int(m.group(1))
                continue
            if not cur or line.lstrip().startswith('#'):
                continue
            for name in re.findall(r'\b(?:hateffect|specialeffect2?)\s*\(?\s*((?:HAT_)?EF_[A-Z0-9_]+)', line):
                e = out.setdefault(name, [0])
                if cur in e[1:]:
                    continue
                e[0] += 1
                if len(e) <= 8:
                    e.append(cur)
    return out


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ItemEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-itens' / name, dst / name)
    (dst / 'SpecialEffects.js').write_text('// GERADO por scripts/mochila/editor_itens.py do enum EF_* do rAthena (#1040): [id, nome]\n'
                                           f'export default {json.dumps(special_effects(root))};\n', encoding='utf-8', newline='\n')
    (dst / 'UsedEffects.js').write_text('// GERADO por scripts/mochila/editor_itens.py do item_db do rAthena (#1040): nome -> [total, ids...]\n'
                                        f'export default {json.dumps(used_effects(root), sort_keys=True)};\n', encoding='utf-8', newline='\n')
    fx = hat_effects(root)
    (dst / 'HatEffects.js').write_text('// GERADO por scripts/mochila/editor_itens.py do enum HAT_EF_* do rAthena (#937): [id, nome]\n'
                                       f'export default {json.dumps(fx)};\n', encoding='utf-8', newline='\n')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = "\nimport ItemEditorWindow from 'UI/Components/ItemEditor/ItemEditorWindow.js'; // editor de itens (#930)"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import LootFiltroWindow from 'UI/Components/LootFiltro/LootFiltroWindow.js';", imp, 'ItemEditor/ItemEditorWindow.js'),
            (add_after, '\t\t\tLootFiltroWindow.prepare();', '\n\t\t\tItemEditorWindow.prepare();', 'ItemEditorWindow.prepare();'),
            # a cada mapa pronto: correções do servidor (1ª vez) e a janela volta se estava aberta (teleporte desmonta tudo)
            (add_after, '\t\tLootFiltro.append();', '\n\t\tItemEditorWindow.mapReady?.(); // editor de itens (#929)', 'ItemEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "        if (command === 'lootf') component('LootFiltro')?.serverEvent?.(text);",
             "\n        if (command === 'itemedit') component('ItemEditorWindow')?.serverEvent?.(text);", "command === 'itemedit'"),
            (add_after, "    component('LootFiltro')" + request, "\n    component('ItemEditorWindow')" + request,
             "component('ItemEditorWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tLootFiltroWindow: TOP_LEFT,', '\n\tItemEditorWindow: TOP_LEFT,', 'ItemEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Editor de itens (camada ao vivo, janela, pacote, menu e atalho) (#929-#933)')
