"""Instala o Álbum de Cartas do Midgard (patches/AlbumWindow.*).
Aplicado depois de arsenal.py (usa as linhas dele como âncora). Servidor: @albui, em third-party/midgard (album.cpp). DEC-29."""
from pathlib import Path
import json
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/AlbumWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("AlbumWindow.js", "AlbumWindow.html", "AlbumWindow.css"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/Engine/MapEngine.js": [
            ("import ArsenalWindow, { arsenalIcon } from 'UI/Components/ArsenalWindow/ArsenalWindow.js';",
             "\nimport AlbumWindow, { albumIcon } from 'UI/Components/AlbumWindow/AlbumWindow.js';",
             "UI/Components/AlbumWindow/AlbumWindow.js"),
            ("\t\t\tarsenalIcon.prepare();", "\n\t\t\tAlbumWindow.prepare();\n\t\t\talbumIcon.prepare();", "AlbumWindow.prepare();"),
            ("\t\tarsenalIcon.append();", "\n\t\talbumIcon.append();", "albumIcon.append();"),
            ("HudButtonDock.register({ icon: arsenalIcon, label: 'Arsenal', rank: 16 });",
             "\n\t\t\tHudButtonDock.register({ icon: albumIcon, label: 'Álbum de Cartas', rank: 19 });",
             "HudButtonDock.register({ icon: albumIcon"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('ArsenalWindow')" + request, "\n    component('AlbumWindow')" + request, "component('AlbumWindow')?.setTransport"),
        ],
        "src/UI/UIScale.js": [
            ("\tArsenalIcon: TOP_RIGHT,", "\n\tAlbumIcon: TOP_RIGHT,", "AlbumIcon: TOP_RIGHT"),
            ("\tArsenalWindow: TOP_LEFT,", "\n\tAlbumWindow: TOP_LEFT,", "AlbumWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode("utf-8"))
    card_illust(root, rb)
    print("installed Album window and HUD icon")


# Trecho do DB/Bootstrap/DBLoadPlan.js (o DBManager foi dividido no merge do upstream de 2026-12): a tabela de
# ilustrações do GRF e o fim da leitura dela.
NUM2CARD_OLD = "\t\tloadTable('data/num2cardillustnametable.txt', '#', 2, legacyItemRows.illustResourcesName, onLoad());\n"
NUM2CARD_NEW = (
    "\t\tloadTable(\n"
    "\t\t\t'data/num2cardillustnametable.txt',\n"
    "\t\t\t'#',\n"
    "\t\t\t2,\n"
    "\t\t\tlegacyItemRows.illustResourcesName,\n"
    "\t\t\t// Midgard #160: depois da tabela do GRF, as ilustrações que ela não tem (ou aponta errado).\n"
    "\t\t\t(done => () => {\n"
    "\t\t\t\tfor (const [id, name] of Object.entries(CARD_ILLUST_EXTRA)) legacyItemRows.illustResourcesName(0, id, name);\n"
    "\t\t\t\tdone();\n"
    "\t\t\t})(onLoad())\n"
    "\t\t);\n"
)


def card_illust(root: Path, rb: Path):
    """#160: ilustrações de carta que o GRF tem, mas a num2cardillustnametable do cliente não aponta (ou aponta para
    arquivo que não existe). Gera DB/Items/CardIllustExtra.js de patches/album/card_illust_extra.json e aplica a tabela
    quando a do GRF termina de carregar (também se ela falhar)."""
    data = json.loads((root / "patches/album/card_illust_extra.json").read_text(encoding="utf-8"))
    table = {**data.get("auto", {}), **data.get("manual", {})}
    rows = ",\n".join(f"\t{int(k)}: {json.dumps(v)}" for k, v in sorted(table.items(), key=lambda kv: int(kv[0])))
    out = rb / "src/DB/Items/CardIllustExtra.js"
    out.write_text(
        "// Gerado por scripts/mochila/album.py (#160) de patches/album/card_illust_extra.json. Não edite aqui.\n"
        "// id da carta -> nome da ilustração em data/texture/<interface>/cardbmp/.\n"
        "export default {\n" + rows + "\n};\n",
        encoding="utf-8", newline="\n")
    path = rb / "src/DB/Bootstrap/DBLoadPlan.js"
    s = path.read_text(encoding="utf-8")
    s = add_after(s, "import Client from 'Core/Client.js';\n",
                  "import CARD_ILLUST_EXTRA from 'DB/Items/CardIllustExtra.js'; // Midgard #160\n",
                  "DB/Items/CardIllustExtra.js", path)
    if "Object.entries(CARD_ILLUST_EXTRA)" not in s:
        if s.count(NUM2CARD_OLD) != 1:
            raise SystemExit(f"{path}: âncora da num2cardillustnametable não encontrada")
        s = s.replace(NUM2CARD_OLD, NUM2CARD_NEW, 1)
    path.write_bytes(s.encode("utf-8"))
    print(f"card illust extra: {len(table)} cartas")
