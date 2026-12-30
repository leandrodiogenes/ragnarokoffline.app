"""Editor de itens no jogo, fase 1 (épico 61, #929-#933) no client. Roda depois do lootfiltro.py e antes do menu_esc.py.

- UI/Components/ItemEditor/: ItemEditLive (camada ao vivo: ItemTable, ItemMeta e View por cima do jogo, para TODO jogador),
  ItemEditorWindow (janela, só GM 99), ItemImage (BMP/SPR montados no client), ItemPack (Baixar pacote .zip), StudioPack e StudioSend (Enviar para o Studio, #1300, #1302), de
  patches/editor-itens/.
- UI/Components/SpriteKit/ (#941): receber, conferir, recolorir e pré-ver .spr/.act, sem nada de item (o Editor de monstros usa também),
  de patches/sprite-kit/. DB/Items/RobeLayer.js: `setHelm` (desenho de cabeça usado na posição Capa). Core/Client.js: `Client.localFile` (prévia de um desenho que ainda não foi gravado) e `Client.putFile`.
- DB/Items/OwnGear.js (#1044): desenho próprio de arma e escudo, consultado por WeaponQueries, EquipmentRules, EntityView e OffhandWeapon.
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

from selo import add_after, add_before

FILES = ('ItemEditLive.js', 'NovoItem.js', 'ItemEditorWindow.js', 'ItemImage.js', 'ItemPack.js', 'DescModels.js', 'AjudaBonus.js', 'BonusPane.js', 'ScriptDesc.js', 'DadosPane.js', 'EfeitosPane.js', 'ComboPane.js', 'OndeCaiPane.js', 'CaixasPane.js', 'ColarImagem.js', 'DropRate.js', 'MobPicker.js', 'ItemPicker.js', 'FxRecipes.js', 'IconCheck.js', 'ConferirPane.js', 'EnviarSprite.js', 'ItemUpload.js', 'PonteRascunho.js', 'StudioPack.js', 'StudioSend.js', 'CartaArte.js', 'CartaMoldes.js', 'CartaMonta.js')

KIT = ('SpriteFile.js', 'SpriteIntake.js', 'SpriteColor.js', 'SpritePreview.js', 'SpriteMake.js')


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


def long_mob_names(root: Path) -> dict:
    """Nomes de monstro com mais de 24 letras (#1697): o servidor corta em NAME_LENGTH, e a carta montada usa o nome inteiro."""
    out = {}
    for f in [*sorted((root / 'vendor/rathena/db/re').glob('mob_db*.yml')), *sorted((root / 'patches').glob('*/server/db/mob_db_nativo.yml'))]:
        cur = 0
        for line in f.read_text(encoding='utf-8', errors='replace').splitlines():
            if m := re.match(r'\s*- Id:\s*(\d+)', line):
                cur = int(m.group(1))
            elif cur and (m := re.match(r'    Name:\s*(.+?)\s*$', line)):
                name = m.group(1).strip('"')
                if len(name) > 24:
                    out[cur] = name
    return out


GEAR = "\nimport OwnGear from 'DB/Items/OwnGear.js'; // editor de itens (#1044)"


def swap(s, old, new, marker, path):
    """Troca `old` por `new` uma vez; sem efeito se `marker` já está lá."""
    if marker in s:
        return s
    if s.count(old) != 1:
        raise SystemExit(f'editor_itens: {path}: esperava 1x {old!r}, achei {s.count(old)}')
    return s.replace(old, new)


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ItemEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-itens' / name, dst / name)
    kit = rb / 'src/UI/Components/SpriteKit'
    kit.mkdir(parents=True, exist_ok=True)
    for name in KIT:
        shutil.copyfile(root / 'patches/sprite-kit' / name, kit / name)
    shutil.copyfile(root / 'patches/editor-itens/OwnGear.js', rb / 'src/DB/Items/OwnGear.js')
    (dst / 'SpecialEffects.js').write_text('// GERADO por scripts/mochila/editor_itens.py do enum EF_* do rAthena (#1040): [id, nome]\n'
                                           f'export default {json.dumps(special_effects(root))};\n', encoding='utf-8', newline='\n')
    (dst / 'UsedEffects.js').write_text('// GERADO por scripts/mochila/editor_itens.py do item_db do rAthena (#1040): nome -> [total, ids...]\n'
                                        f'export default {json.dumps(used_effects(root), sort_keys=True)};\n', encoding='utf-8', newline='\n')
    (dst / 'MobNames.js').write_text('// GERADO por scripts/mochila/editor_itens.py do mob_db (#1697): nomes com mais de 24 letras, que o servidor corta\n'
                                     f'export default {json.dumps(long_mob_names(root), ensure_ascii=False, sort_keys=True)};\n', encoding='utf-8', newline='\n')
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
        'src/Core/Client.js': [
            # desenho que ainda não foi gravado (#941): o SpritePreview responde pelo caminho; false = arquivo do servidor, como sempre
            (add_before, "\t\tif (!Memory.exist(filename)) {\n\t\t\tThread.send('LOAD_FILE',",
             "\t\tif (!Memory.exist(filename) && Client.localFile?.(filename, args || {}, onFileLoaded)) {\n"
             "\t\t\treturn Memory.get(filename, onload, onerror); // prévia do editor (#941)\n\t\t}\n", 'Client.localFile'),
            (add_after, '\tstatic onFilesLoaded = () => {};',
             "\n\n\t/** Editor (#941): (filename, args, done) => true se responde pelo arquivo (done(data, error, input)); null = ninguém. */\n"
             "\tstatic localFile = null;\n\n\t/** Editor (#941): põe na memória um arquivo já lido, como se tivesse vindo do servidor. */\n"
             "\tstatic putFile(filename, data) {\n\t\tonFileLoaded(data, null, { filename, args: {} });\n\t}", 'static putFile('),
        ],
        # desenho próprio de arma e escudo (#1044): o View do item manda no desenho; golpe, som e rastro continuam os do tipo
        'src/DB/Items/WeaponQueries.js': [
            (add_after, "import ItemTable from 'DB/Items/ItemTable.js';", GEAR, 'OwnGear.js'),
            (swap, '\tconst id = Number(itemID);', '\tconst id = OwnGear.get(itemID)?.type ?? Number(itemID); // editor (#1044)', 'OwnGear.get(itemID)'),
        ],
        'src/DB/Items/EquipmentRules.js': [
            (add_after, "import ItemTable from 'DB/Items/ItemTable.js';", GEAR, 'OwnGear.js'),
            (add_before, '\t\t\t// Shield item ID ranges from official client (CSession_sub_D6EAC0):',
             "\t\t\tif (OwnGear.viewFor(num, 'e')) return true; // editor (#1044)\n", "return true; // editor (#1044)"),
            (add_after, '\t\t\tid = shieldId;',
             "\n\n\t\t\t// editor (#1044): escudo com desenho próprio; classe sem o arquivo segue o caminho do jogo\n"
             "\t\t\tconst own = OwnGear.viewFor(id, 'e');\n"
             "\t\t\tif (own) {\n"
             "\t\t\t\tconst path = !isMounted && OwnGear.path(own, WeaponJobTable[job] || WeaponJobTable[0], gender);\n"
             "\t\t\t\tif (path) return path;\n"
             "\t\t\t\tif (own === id) id = OwnGear.get(own).alt || id;\n"
             "\t\t\t}", "OwnGear.viewFor(id, 'e')"),
            (add_before, '\t\t\tif (num <= 500) {', '\t\t\tif (OwnGear.get(num)) return DB.getShieldViewID(OwnGear.get(num).alt); // editor (#1044)\n', 'OwnGear.get(num)) return DB'),
            (add_before, '\t\t\t// A look id that weapontable.lub names is drawn under that name. The',
             "\t\t\t// editor (#1044): arma com desenho próprio; classe sem o arquivo segue com o que o jogo mostrava\n"
             "\t\t\tconst own = OwnGear.viewFor(id, 'a');\n"
             "\t\t\tif (own) {\n"
             "\t\t\t\tconst path = OwnGear.path(own, baseClass, gender, DB.isDoram(job));\n"
             "\t\t\t\tif (path) return path;\n"
             "\t\t\t\tif (own === id) id = OwnGear.get(own).alt || OwnGear.get(own).type;\n"
             "\t\t\t}\n\n", "OwnGear.viewFor(id, 'a')"),
            (add_before, '\t\t\t// if less then weapon type.MAX, return the id',
             "\t\t\tif (OwnGear.viewFor(num, 'a')) return OwnGear.viewFor(num, 'a'); // editor (#1044)\n\n", "return OwnGear.viewFor(num, 'a')"),
        ],
        'src/Engine/MapEngine/OffhandWeapon.js': [
            (add_after, '\tlet weapon = weaponVal || 0;', '\n\tif (entity && (!weapon || (weapon > 500 && DB.getWeaponViewID(weapon) !== weapon))) entity._weaponItem = weapon; // o item, como o servidor manda: editor (#1044)', '_weaponItem'),
        ],
        'src/DB/Items/RobeLayer.js': [
            # desenho próprio feito para a cabeça usado na posição Capa (#941): o client já tem capas assim (IsHelmRobe)
            (add_before, '/**\n * @returns {boolean} the robe is drawn as a headgear\n */',
             "/** Editor (#941): Views próprios com desenho de chapéu; na posição Capa ficam presos à cabeça, como as capas IsHelmRobe do jogo. */\n"
             "const ownHelm = new Set();\nexport function setHelm(view, on) {\n\tif (on) ownHelm.add(Number(view));\n\telse ownHelm.delete(Number(view));\n}\n\n",
             'export function setHelm('),
            (add_after, 'export function isHelmRobe(robe) {', '\n\tif (ownHelm.has(Number(robe))) return true; // editor (#941)', 'ownHelm.has('),
            (add_after, '\tisHelmRobe,\n\tplacement,', '\n\tsetHelm,', '\tsetHelm,'),
            (add_after, '\tplacement,\n\tsetHelm,', '\n\townHelmAt,', '\townHelmAt,'),
            (add_before, '/**\n * Where the robe goes this frame, as the client',
             "/** Editor (#941): camada escolhida para um desenho próprio na Capa: 'f' sempre na frente, 't' sempre atrás; 'a' = automática. */\n"
             "const ownLayer = new Map();\nexport function setLayer(view, cam) {\n\tif (cam === 'f' || cam === 't') ownLayer.set(Number(view), cam);\n"
             "\telse ownLayer.delete(Number(view));\n}\nexport const layerOf = view => ownLayer.get(Number(view)) || 'a';\n\n", 'export function setLayer('),
            (add_after, '\tsetHelm,\n\townHelmAt,', '\n\tsetLayer,\n\tlayerOf,', '\tsetLayer,'),
            (add_before, '/**\n * Where the robe goes this frame, as the client',
             "/**\n * Editor (#941): camada de um desenho de chapéu próprio na posição Capa: atrás do corpo de frente e logo depois do corpo de\n"
             " * costas, como as capas (as IsHelmRobe do jogo ficam sempre por cima). '' = não é um desenho desses.\n */\n"
             "export function ownHelmAt(robe, sex, job, action, frame, back) {\n\tif (!ownHelm.has(Number(robe))) return '';\n"
             "\treturn (drawOnTop(robe, sex, job, action, frame) ?? back) ? 'helmBody' : 'helmFirst';\n}\n\n", 'export function ownHelmAt('),
        ],
        'src/Renderer/Entity/EntityRender.js': [
            # camada escolhida no editor (#941); `_robeLayer` = a do rascunho, só na prévia e no Provar no personagem
            (add_after, "\tif (!(entity.robe > 0)) {\n\t\treturn 'none';\n\t}",
             "\n\tconst cam = entity._robeLayer?.() ?? RobeLayer.layerOf(entity.robe); // editor (#941)\n"
             "\tif ((cam === 'f' || cam === 't') && entity.action !== entity.ACTION.DIE && !(entity._sex === 0 && MADOGEAR_JOBS.has(entity.job))) {\n"
             "\t\tif (entity._robeIsHelm) return cam === 'f' ? 'helm' : entity._bodyAnchor ? 'helmFirst' : 'none';\n"
             "\t\treturn cam === 'f' ? 'afterHats' : 'first';\n\t}", 'entity._robeLayer?.()'),
            # a asa enviada como chapéu, na Capa: atrás do personagem de frente (#941). Presa à cabeça pela âncora do corpo do último desenho
            (add_after, '\tif (entity._robeIsHelm) {', "\n\t\tconst mo = entity._bodyMotion; // editor (#941)\n"
             "\t\tconst own = entity.action !== entity.ACTION.DIE && RobeLayer.ownHelmAt(entity.robe, entity._sex, entity.job, mo ? mo[0] : entity.action * 8 + direction, mo ? mo[1] : 0, isLookingBack(direction));\n"
             "\t\tif (own) return own === 'helmFirst' && !entity._bodyAnchor ? 'none' : own;", 'RobeLayer.ownHelmAt('),
            (add_after, "\t\t\t\t\tif (robeAt === 'first') {\n\t\t\t\t\t\trenderElement(self, self.files.robe, 'robe', _position, true);\n\t\t\t\t\t}",
             "\n\t\t\t\t\tif (robeAt === 'helmFirst') renderElement(self, self.files.robe, 'head', _position, false); // editor (#941)", "robeAt === 'helmFirst'"),
            (add_after, "\t\t\t\t\t\t\t\trenderElement(self, self.files.body, 'body', _position, true);",
             "\n\t\t\t\t\t\t\t\tif (robeAt === 'helmBody') renderElement(self, self.files.robe, 'head', _position, false); // editor (#941)", "robeAt === 'helmBody'"),
        ],
        'src/Renderer/Entity/EntityView.js': [
            (add_after, "import DB from 'DB/DBManager.js';", GEAR, 'OwnGear.js'),
            (add_before, '\t\t\t\t\tif (!final && isCurrentRequest()) {\n\t\t\t\t\t\tconst shieldView = ',
             "\t\t\t\t\tif (isCurrentRequest() && OwnGear.miss(filepath)) { _this[type] = val; return; } // editor (#1044)\n", 'isCurrentRequest() && OwnGear.miss('),
            (add_after, "\t\t\t\t// if weapon isn't loaded, try to load the default sprite for the weapon type\n\t\t\t\tfunction () {\n\t\t\t\t\tif (!isCurrentRequest()) {\n\t\t\t\t\t\treturn;\n\t\t\t\t\t}",
             "\n\t\t\t\t\tif (OwnGear.miss(filepath)) { _this[type] = val; return; } // desenho próprio sem esta classe: editor (#1044)", '// desenho próprio sem esta classe'),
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
