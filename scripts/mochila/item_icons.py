"""Ícones de item que não carregavam ficavam vazios até recarregar o jogo.

O client pede cada arquivo uma vez só; qualquer falha no caminho era definitiva:
  - Utils/Texture.js: imagem que não decodifica não avisava ninguém (o arquivo ficava
    "carregando" para sempre) -> agora avisa a falha;
  - Core/Client.js: bmp sem resposta em 5 s é pedido de novo (até 3 vezes);
  - Core/MemoryItem.js: um callback com erro não cala os outros do mesmo arquivo;
  - Core/MemoryManager.js: a limpeza, que roda aos poucos, não remove um arquivo que
    voltou a ser usado ou pedido depois de entrar na lista; state(arquivo) p/ diagnóstico;
  (falha de rede: quem repete é o ItemIcons. O worker, ThreadEventHandler.js, não é
  trocado pelo build.sh, então mudar o FileManager aqui não teria efeito.)
  - ItemIcons (patches/ItemIcons.js): confere as células da Mochila e da Kafra.
O ItemSlot (janelas nossas) deixou de guardar para sempre um ícone que falhou.
Roda DEPOIS do badges.py. Idempotente; falha alto se uma âncora mudar.
"""
import shutil
import sys

GUARD = "item-icons"


def _patch(path, *subs):
    s = path.read_text(encoding="utf-8")
    if GUARD in s:
        return
    for old, new in subs:
        if s.count(old) != 1:
            sys.exit(f"item_icons: anchor found {s.count(old)}x (expected 1) in {path.name}: {old[:80]!r}")
        s = s.replace(old, new)
    path.write_text(s, encoding="utf-8", newline="\n")


def apply(root, rb):
    src = rb / "src"
    dst = src / "UI/Components/ItemIcons"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/ItemIcons.js", dst / "ItemIcons.js")

    _patch(src / "Utils/Texture.js", (
        "\timg.decoding = 'async';\n\timg.src = data;\n\timg.onload = function OnLoadClosure() {",
        "\timg.decoding = 'async';\n"
        "\timg.onerror = () => { // item-icons: avisa, senão o arquivo fica 'carregando' para sempre\n"
        "\t\tconsole.warn('[Texture] imagem inválida', data);\n"
        "\t\targs.unshift(false);\n"
        "\t\toncomplete.apply(null, args);\n"
        "\t};\n"
        "\timg.src = data;\n\timg.onload = function OnLoadClosure() {"))

    _patch(src / "Core/Client.js", (
        "\t\tif (!Memory.exist(filename)) {\n"
        "\t\t\tThread.send('LOAD_FILE', { filename, args: args === undefined ? {} : args || null }, onFileLoaded);\n"
        "\t\t}\n",
        "\t\tif (!Memory.exist(filename)) {\n"
        "\t\t\tThread.send('LOAD_FILE', { filename, args: args === undefined ? {} : args || null }, onFileLoaded);\n"
        "\t\t\tif (/\\.bmp$/i.test(filename)) resendLater(filename, args, 1); // item-icons\n"
        "\t\t}\n"), (
        "\t/**\n\t * Get and load files from Game Data files\n",
        "\t/** item-icons: guarda um caso de ícone que faltou (localStorage 'IconesDebug'). */\n"
        "\tstatic note(filename, state, attempt) {\n"
        "\t\ttry {\n"
        "\t\t\tconst list = JSON.parse(localStorage.getItem('IconesDebug') || '[]');\n"
        "\t\t\tlist.push([new Date().toISOString(), filename, state, attempt]);\n"
        "\t\t\tlocalStorage.setItem('IconesDebug', JSON.stringify(list.slice(-200)));\n"
        "\t\t} catch (_e) { /* só diagnóstico */ }\n"
        "\t}\n\n"
        "\t/**\n\t * Get and load files from Game Data files\n"), (
        "function onFileGetted(data, error, input) {",
        "/** item-icons: bmp que não respondeu em 5 s é pedido de novo, até 3 vezes. */\n"
        "function resendLater(filename, args, attempt) {\n"
        "\tsetTimeout(() => {\n"
        "\t\tif (Memory.state(filename) !== 'loading') return;\n"
        "\t\tClient.note(filename, 'resend', attempt);\n"
        "\t\tThread.send('LOAD_FILE', { filename, args: args === undefined ? {} : args || null }, onFileLoaded);\n"
        "\t\tif (attempt < 3) resendLater(filename, args, attempt + 1);\n"
        "\t}, 5000);\n"
        "}\n\n"
        "function onFileGetted(data, error, input) {"), (
        "\t\t\t\tTexture.load(data, function () {\n"
        "\t\t\t\t\tMemory.set(input.filename, this.toDataURL(), error);\n",
        "\t\t\t\tTexture.load(data, function (ok) {\n"
        "\t\t\t\t\tif (!ok) { Memory.set(input.filename, null, 'invalid image'); return; } // item-icons\n"
        "\t\t\t\t\tMemory.set(input.filename, this.toDataURL(), error);\n"))

    _patch(src / "Core/MemoryItem.js", (
        "\t\t\tthis._onload[i](data);\n",
        "\t\t\ttry { this._onload[i](data); } catch (e) { console.error(e); } // item-icons\n"), (
        "\t\t\tthis._onerror[i](error);\n",
        "\t\t\ttry { this._onerror[i](error); } catch (e) { console.error(e); } // item-icons\n"))

    _patch(src / "Core/MemoryManager.js", (
        "\t/**\n\t * Stored data in memory\n",
        "\t/** item-icons: 'none' | 'loading' | 'error' | 'ok' */\n"
        "\tstatic state = filename => {\n"
        "\t\tconst item = _memory[filename];\n"
        "\t\treturn !item ? 'none' : !item.complete ? 'loading' : item._data ? 'ok' : 'error';\n"
        "\t};\n\n"
        "\t/**\n\t * Stored data in memory\n"), (
        "\t\t\t\tMemoryManager.remove(gl, _filesToClean[_cleanIndex]);\n"
        "\t\t\t\tfiles.push(_filesToClean[_cleanIndex]);\n",
        "\t\t\t\tconst item = _memory[_filesToClean[_cleanIndex]]; // item-icons: usado de novo = fica\n"
        "\t\t\t\tif (item && item.complete && item.lastTimeUsed < tick) {\n"
        "\t\t\t\t\tMemoryManager.remove(gl, _filesToClean[_cleanIndex]);\n"
        "\t\t\t\t\tfiles.push(_filesToClean[_cleanIndex]);\n"
        "\t\t\t\t}\n"))

    anchor = "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';"
    _patch(src / "Engine/MapEngine.js", (anchor, anchor + "\nimport 'UI/Components/ItemIcons/ItemIcons.js'; // item-icons"))

    badge = "\t\t\tglobalThis.__itemBadges?.decorate(root.querySelector(`.item[data-index=\"${item.index}\"]`), item);\n"
    _patch(src / "UI/Components/Inventory/InventoryCommon.js", (badge, badge +
        "\t\t\tglobalThis.__itemIcons?.watch(root.querySelector(`.item[data-index=\"${item.index}\"]`), item); // item-icons\n"))
    badge = "\t\t\tglobalThis.__itemBadges?.decorate(itemEl, item); // item-badges\n"
    _patch(src / "UI/Components/Storage/StorageCommon.js", (badge, badge +
        "\t\t\tglobalThis.__itemIcons?.watch(itemEl, item); // item-icons\n"))
    print("item icons: retry of icons that failed to load")
