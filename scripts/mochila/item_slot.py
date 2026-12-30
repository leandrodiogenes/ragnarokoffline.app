"""Peças compartilhadas de slot de item:

  - patches/AffixRarity.js  → src/UI/Components/AffixRarity/ (+ AffixMetadata.json):
    fonte única das cores/nomes de raridade dos afixos (variáveis --affix-tN);
  - patches/ItemSlot.js     → src/UI/Components/ItemSlot/: ícone de item padrão
    das janelas nossas (ícone, quantidade, +refino, bolinhas de afixo, tooltip,
    clique direito);
  - patches/DropChance.js   → src/UI/Components/DropChance/: jeito único de mostrar
    chance de drop (com os bônus do personagem e "sem bônus");
  - patches/ItemCategory.js → categorias das abas da Mochila/Kafra (filtro de listas, #166);
  - patches/ItemGuard.js    → proteções contra reciclagem automática e Auto Sell (#284, #285):
    marca laranja no slot (ItemBadges.addFlag) e painel de edição;
  - patches/ItemVisual.js   → visual do item vestido no personagem (SpriteViewer + CharSprite, #913);
  - patches/ItemTile.js     → o slot de 48 px das grades, com lugar fixo para cada marca (épico 98).
Só instala os módulos (quem usa importa). Idempotente.
"""
import json
import re
import shutil
import subprocess
import sys


def fresh_meta(root):
    """#1627: item nosso fora do ItemMeta.json some da busca do Editor de itens e fica sem peso e preço nas janelas. Faltou um, gera de novo."""
    meta = root / "patches" / "ItemMeta.json"
    have = json.loads(meta.read_text(encoding="utf-8"))["i"]
    ours = set()
    for db in root.glob("patches/*/server/db/item_db*.yml"):
        ours.update(re.findall(r"^\s*- Id: (\d+)", db.read_text(encoding="utf-8"), re.M))
    if ours - have.keys():
        print(f"ItemMeta.json: faltam {len(ours - have.keys())} itens nossos, gerando de novo")
        subprocess.run([sys.executable, str(root / "scripts/mochila/item_meta_gen.py")], check=True)


def apply(root, rb):
    fresh_meta(root)
    dst = rb / "src/UI/Components/AffixRarity"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "AffixRarity.js", dst / "AffixRarity.js")
    shutil.copyfile(root / "patches" / "AffixMetadata.json", dst / "AffixMetadata.json")

    dst = rb / "src/UI/Components/ItemMeta"  # #169: preço/peso/nível/classes do item_db
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "ItemMeta.js", dst / "ItemMeta.js")
    shutil.copyfile(root / "patches" / "ItemMeta.json", dst / "ItemMeta.json")

    dst = rb / "src/UI/Components/ItemSlot"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "ItemSlot.js", dst / "ItemSlot.js")

    dst = rb / "src/UI/Components/DropChance"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / "patches" / "DropChance.js", dst / "DropChance.js")

    # #166: categorias das abas da Mochila/Kafra para filtrar listas; #284/#285: proteções (marca laranja, painel)
    # #913: ItemVisual (item vestido no personagem; usa o SpriteViewer do bestiario.py e o CharSprite do legado.py)
    for name in ("ItemCategory", "ItemGuard", "ItemVisual", "ItemTile"):
        dst = rb / f"src/UI/Components/{name}"
        dst.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / "patches" / f"{name}.js", dst / f"{name}.js")
    shutil.copyfile(root / "patches/EfeitoTela.js", rb / "src/UI/Components/ItemVisual/EfeitoTela.js")  # efeito e pegada em canvas (#1719)
    print("installed AffixRarity + ItemMeta + ItemSlot + DropChance + ItemCategory + ItemGuard + ItemVisual + ItemTile")
