"""Install the recoverable inventory discard UI after the inventory patches."""
import shutil
import sys


def insert(source, anchor, addition, marker, label, before=False):
    if marker in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"recycle_bin: {label}: expected one anchor, got {source.count(anchor)}")
    return source.replace(anchor, addition + anchor if before else anchor + addition, 1)


def patch(path, fn):
    original = path.read_text(encoding="utf-8")
    changed = fn(original)
    if changed != original:
        path.write_text(changed, encoding="utf-8", newline="\n")


def apply(root, rb):
    dst = rb / "src/UI/Components/RecycleBin"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches/RecycleBin.js", dst / "RecycleBin.js")

    patch(rb / "src/Engine/MapEngine.js", lambda s: insert(
        s, "import CashShopIcon from 'UI/Components/CashShopIcon/CashShopIcon.js';",
        "\nimport 'UI/Components/RecycleBin/RecycleBin.js';",
        "UI/Components/RecycleBin/RecycleBin.js", "MapEngine import"))
    patch(rb / "src/Plugins/Ragnarok/ExtensionBridge.mjs", lambda s: insert(
        s, "    // Any other set() is the client targeting for itself.",
        "    globalThis.__recycleBin?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));\n",
        "__recycleBin?.setTransport", "bridge transport", before=True))
    path = rb / "src/UI/Components/Inventory/InventoryCommon.js"
    def inventory(s):
        s = insert(s, "\t\tthis.draggable('.titlebar');",
                   "\t\tif (name === 'InventoryV3') globalThis.__recycleBin?.attach?.(Component);\n\n",
                   "__recycleBin?.attach", "Inventory init", before=True)
        s = insert(s, "\t\t\tcontent.addEventListener('dblclick', e => {",
                   "\t\t\tcontent.addEventListener('dblclick', e => {\n"
                   "\t\t\t\tif (name === 'InventoryV3' && e.ctrlKey && e.altKey) { e.preventDefault(); e.stopImmediatePropagation(); }\n"
                   "\t\t\t}, true); // recycle-bin: atalho nunca usa o item\n",
                   "recycle-bin: atalho nunca usa o item", "Inventory dblclick", before=True)
        s = insert(s, "\tfunction onItemClick(event) {",
                   "\n\t\tif (name === 'InventoryV3' && event.ctrlKey && event.altKey && !event.shiftKey && event.button === 0) {\n"
                   "\t\t\tconst item = Component.getItemByIndex(parseInt(this.getAttribute('data-index'), 10));\n"
                   "\t\t\tglobalThis.__recycleBin?.discard?.(item);\n"
                   "\t\t\tevent.preventDefault(); event.stopImmediatePropagation(); return false;\n"
                   "\t\t}",
                   "__recycleBin?.discard", "Inventory click")
        return s
    patch(path, inventory)
