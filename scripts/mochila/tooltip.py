"""Tooltip de item compartilhado (patches/ItemTooltip.{js,css}).

Copia o componente para src/UI/Components/ItemTooltip/. Qualquer janela
importa 'UI/Components/ItemTooltip/ItemTooltip.js' e chama attach/show/hide.
Nao mexe em nenhum outro arquivo: so instala o modulo. Idempotente.
"""
from pathlib import Path
import shutil


def apply(root, rb):
    dst = rb / "src/UI/Components/ItemTooltip"
    dst.mkdir(parents=True, exist_ok=True)
    for suffix in ("js", "css"):
        shutil.copyfile(root / "patches" / f"ItemTooltip.{suffix}", dst / f"ItemTooltip.{suffix}")
    # raridade dos afixos ("Runas" no tooltip): o mesmo metadado da Oficina
    shutil.copyfile(root / "patches" / "AffixMetadata.json", dst / "AffixMetadata.json")
    print("installed shared ItemTooltip component")
