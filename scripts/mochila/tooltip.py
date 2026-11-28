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
    print("installed shared ItemTooltip component")
