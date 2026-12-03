"""Expose the live Kafra flag and identify native mod scripts in the server.

The value is the existing Trade.NoStorage bit; normal itemdb reload still owns
the underlying item data. Native scripts use npc/native_mods/<name> so the mod
store retains its namespace without relying on the bind-mounted npc/mods tree.
"""
from pathlib import Path
import sys

server = Path(sys.argv[1])


def insert(path, anchor, addition):
    raw = path.read_bytes()
    newline = b"\r\n" if b"\r\n" in raw else b"\n"
    text = raw.decode("utf-8").replace("\r\n", "\n")
    if addition.strip() in text:
        return
    if text.count(anchor) != 1:
        raise SystemExit(f"anchor missing or ambiguous: {path}: {anchor}")
    text = text.replace(anchor, anchor + addition, 1)
    path.write_bytes(text.replace("\n", newline.decode()).encode("utf-8"))


base = server / "src/map"
insert(base / "script.hpp", "\tITEMINFO_SUBTYPE,\n", "\tITEMINFO_NOSTORAGE,\n")
insert(base / "script_constants.hpp", "\texport_constant(ITEMINFO_SUBTYPE);\n", "\texport_constant(ITEMINFO_NOSTORAGE);\n")
insert(base / "script.cpp", "\t\tcase ITEMINFO_SUBTYPE: script_pushint(st, i_data->subtype); break;\n",
       "\t\tcase ITEMINFO_NOSTORAGE: script_pushint(st, i_data->flag.trade_restriction.storage ? 1 : 0); break;\n")
insert(base / "script.cpp", "\t\tcase ITEMINFO_SUBTYPE: i_data->subtype = static_cast<uint8>(value); break;\n",
       "\t\tcase ITEMINFO_NOSTORAGE:\n"
       "\t\t\tif (value != 0 && value != 1) { script_pushint(st, -1); return SCRIPT_CMD_FAILURE; }\n"
       "\t\t\ti_data->flag.trade_restriction.storage = value != 0;\n"
       "\t\t\tbreak;\n")
insert(base / "mod_store.cpp", "\tconst std::string path = nd->path;\n",
       "\t// Native scripts live in the image, outside the bind-mounted npc/mods.\n"
       "\tconst std::string native_marker = \"npc/native_mods/\";\n"
       "\tsize_t native_at = path.find(native_marker);\n"
       "\tif (native_at != std::string::npos) {\n"
       "\t\tsize_t start = native_at + native_marker.size();\n"
       "\t\tsize_t end = path.find('/', start);\n"
       "\t\tif (end != std::string::npos && end > start && end - start <= MAX_MOD)\n"
       "\t\t\treturn path.substr(start, end - start);\n"
       "\t}\n")
