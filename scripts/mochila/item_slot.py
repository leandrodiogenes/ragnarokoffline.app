"""Peças compartilhadas de slot de item:

  - patches/AffixRarity.js  → src/UI/Components/AffixRarity/ (+ AffixMetadata.json):
    fonte única das cores/nomes de raridade dos afixos (variáveis --affix-tN);
  - patches/ItemSlot.js     → src/UI/Components/ItemSlot/: ícone de item padrão
    das janelas nossas (ícone, quantidade, +refino, bolinhas de afixo, tooltip,
    clique direito);
  - patches/DropChance.js   → src/UI/Components/DropChance/: jeito único de mostrar
    chance de drop (com os bônus do personagem e "sem bônus").
Só instala os módulos (quem usa importa). Idempotente.
"""
import shutil


def apply(root, rb):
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
    print("installed AffixRarity + ItemMeta + ItemSlot + DropChance")
