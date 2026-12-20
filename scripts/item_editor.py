#!/usr/bin/env python3
"""Backend local do editor de itens do launcher (#922).

Usa o mesmo catálogo do cliente. Nenhuma operação reinicia o jogo ou o servidor.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import io
import json
import os
import re
import shutil
import sys
import time
from datetime import datetime, timezone
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image
import yaml

import item_catalog as catalog


ART = catalog.OUT / "item-art"
OVERRIDES = ART / "overrides.json"
CACHE = catalog.STATE / "item-art-cache/editor"
RUNTIME = catalog.DATA / "runtime/client-assets"
PAYLOAD = Path(r"J:/Games/Ragnarok Offline/resources/payload/client-assets")
REGIONS = ("dpRO", "kROM", "LATAM")
VENDOR_DB = catalog.APP / "vendor/rathena/db"


class LineLoader(getattr(yaml, "CSafeLoader", yaml.SafeLoader)):
    """Lê o YAML preservando a linha inicial de cada entrada de combo."""

    def construct_mapping(self, node, deep=False):
        value = super().construct_mapping(node, deep=deep)
        value["_source_line"] = node.start_mark.line + 1
        return value


def combo_files():
    pending = [VENDOR_DB / "re/item_combos.yml", catalog.STATE / "modbuild/db/item_combos.yml"]
    seen = set()
    while pending:
        path = pending.pop(0)
        if path in seen or not path.is_file():
            continue
        seen.add(path)
        with path.open(encoding="utf-8") as source:
            data = yaml.load(source, Loader=LineLoader) or {}
        yield path, data
        if path.is_relative_to(VENDOR_DB):
            for entry in (data.get("Footer") or {}).get("Imports") or []:
                imported = entry.get("Path", "")
                if imported.startswith("db/"):
                    pending.append(VENDOR_DB.parent / imported)


def combos_for(item_id: int, db: dict[int, dict]) -> list[dict]:
    wanted = db[item_id].get("AegisName", "")
    names = {item.get("AegisName"): (key, item["Name"]) for key, item in db.items() if item.get("AegisName")}
    saved_names = overrides()
    client_names = {}

    def partner_info(aegis: str) -> dict:
        key, server_name = names.get(aegis, (None, aegis))
        if key is not None and key not in client_names:
            current, _ = current_entry(key)
            client_names[key] = saved_names.get(str(key), {}).get("name") or current.get("name") or ""
        client_name = client_names.get(key, "")
        return {"id": key, "name": client_name or server_name, "client_name": client_name,
                "server_name": server_name, "name_mismatch": bool(client_name and client_name.strip() != server_name.strip()),
                "aegis": aegis}

    found = []
    for path, data in combo_files():
        for group in data.get("Body") or []:
            script = group.get("Script", "").strip()
            for entry in group.get("Combos") or []:
                parts = entry.get("Combo") or []
                if wanted not in parts and item_id not in parts:
                    continue
                partner = [partner_info(part) for part in parts if part != wanted and part != item_id]
                found.append({"partners": partner, "script": script,
                              "has_grade_bonus": "getenchantgrade" in script,
                              "source": str(path), "line": entry.get("_source_line", group.get("_source_line", 1)),
                              "file": str(path.relative_to(catalog.APP)) if path.is_relative_to(catalog.APP) else str(path)})
    return found


def png_url(data: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(data).decode("ascii")


def image_data(path: Path) -> str:
    return png_url(path.read_bytes()) if path.is_file() else ""


def installed_image(resource: str, kind: str) -> str:
    if not resource:
        return ""
    filename = f"{catalog.UI}{kind}/{resource}.bmp".lower()
    ini = (catalog.STATE / "asset-config/DATA.INI").read_text(encoding="utf-8")
    grfs = re.findall(r"^\d+=(?:\\\\\?\\)?(.+?)\s*$", ini, re.M)
    for path in grfs:
        grf = catalog.Grf(path)
        if filename not in grf.files:
            continue
        raw = grf.read(filename)
        if raw:
            with Image.open(io.BytesIO(raw)) as bitmap:
                output = io.BytesIO()
                bitmap.convert("RGBA").save(output, "PNG")
                return png_url(output.getvalue())
    return ""


def overrides() -> dict:
    return json.loads(OVERRIDES.read_text(encoding="utf-8")) if OVERRIDES.is_file() else {}


def saved_items() -> dict:
    entries = overrides()
    return {"ok": True, "items": [
        {"id": int(key), "name": value.get("name", ""), "updated_at": value.get("updated_at", ""),
         "has_art": (ART / f"{key}.icon.png").is_file() and (ART / f"{key}.png").is_file()}
        for key, value in sorted(
            entries.items(),
            key=lambda pair: (
                pair[1].get("updated_at", "") if isinstance(pair[1], dict) else "",
                int(pair[0]) if pair[0].isdigit() else 0,
            ),
            reverse=True,
        )
        if key.isdigit() and isinstance(value, dict)
    ]}


def revision(entry: dict) -> str:
    data = json.dumps(entry, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def current_entry(item_id: int):
    config = (catalog.STATE / "assets/Config.local.js").read_text(encoding="utf-8")
    section = re.search(r"customItemInfo: \[(.*?)\]", config)
    if not section:
        return None
    order = [Path(x).name for x in re.findall(r"'([^']+)'", section.group(1))]
    for filename in order:
        path = catalog.STATE / "assets/System" / filename
        if not path.is_file():
            continue
        entry = catalog.load_items(path).get(item_id)
        if entry:
            return entry, filename
    return {}, ""


def mod_owns(item_id: int) -> str:
    _, filename = current_entry(item_id)
    return filename if filename and filename not in (
        "itemInfo.lua", "itemInfo_client.lub", "itemInfo_fix.lua", "itemInfo_server.lua") else ""


def inspect(item_id: int) -> dict:
    db = catalog.server_items()
    if item_id not in db:
        raise ValueError(f"O ID {item_id} não existe no banco de itens instalado.")
    item = db[item_id]
    combos = combos_for(item_id, db)
    current, source = current_entry(item_id)
    override = overrides().get(str(item_id), {})
    client_name = override.get("name") or current.get("name") or ""
    cache_dir = CACHE / str(item_id)
    icon = ART / f"{item_id}.icon.png"
    art = ART / f"{item_id}.png"
    has_saved_art = icon.is_file() and art.is_file()
    pending_art = not has_saved_art and (cache_dir / "icon.png").is_file() and (cache_dir / "art.png").is_file()
    if not icon.is_file():
        icon = cache_dir / "icon.png"
    if not art.is_file():
        art = cache_dir / "art.png"
    return {
        "ok": True, "id": item_id, "name": client_name or item["Name"],
        "revision": revision(override),
        "description": override.get("description") or "\n".join(current.get("desc") or []),
        "server_name": item["Name"], "client_name": client_name,
        "name_mismatch": bool(client_name and client_name.strip() != item["Name"].strip()),
        "aegis": item.get("AegisName", ""), "source": source,
        "editable": source in ("", "itemInfo.lua", "itemInfo_client.lub", "itemInfo_fix.lua", "itemInfo_server.lua"),
        "script": item.get("Script", ""), "resource": current.get("res", ""),
        "combos": combos,
        "icon": image_data(icon) or installed_image(current.get("res", ""), "item"),
        "art": image_data(art) or installed_image(current.get("res", ""), "collection"),
        "has_saved_art": has_saved_art, "pending_art": pending_art,
    }


def fetch_one(item_id: int, kind: str, region: str) -> bytes:
    url = f"https://www.divine-pride.net/img/items/{kind}/{region}/{item_id}"
    req = urllib.request.Request(url, headers={"User-Agent": "RagnarokOffline-ItemEditor/1.0"})
    with urllib.request.urlopen(req, timeout=20) as response:
        if response.status != 200:
            raise ValueError(f"HTTP {response.status} em {kind}/{region}")
        data = response.read(2_000_001)
        if len(data) > 2_000_000:
            raise ValueError("Imagem grande demais")
    with Image.open(io.BytesIO(data)) as image:
        expected = (24, 24) if kind == "item" else (75, 100)
        if image.size != expected:
            raise ValueError(f"Imagem {kind} tem {image.size}, esperado {expected}")
        output = io.BytesIO()
        image.convert("RGBA").save(output, "PNG")
        return output.getvalue()


def fetch(item_id: int, region: str) -> dict:
    if region not in REGIONS:
        raise ValueError("Região inválida")
    if item_id not in catalog.server_items():
        raise ValueError(f"O ID {item_id} não existe no banco de itens instalado.")
    icon = fetch_one(item_id, "item", region)
    time.sleep(1.2)
    art = fetch_one(item_id, "collection", region)
    folder = CACHE / str(item_id)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "icon.png").write_bytes(icon)
    (folder / "art.png").write_bytes(art)
    return {"ok": True, "icon": png_url(icon), "art": png_url(art), "region": region}


def import_images(item_id: int, icon_path: str, art_path: str) -> dict:
    if item_id not in catalog.server_items():
        raise ValueError(f"O ID {item_id} não existe no banco de itens instalado.")
    prepared = []
    for path, expected in ((icon_path, (24, 24)), (art_path, (75, 100))):
        with Image.open(path) as image:
            if image.size != expected:
                raise ValueError(f"{Path(path).name}: esperado {expected[0]} × {expected[1]} pixels.")
            output = io.BytesIO()
            image.convert("RGBA").save(output, "PNG")
            prepared.append(output.getvalue())
    folder = CACHE / str(item_id)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "icon.png").write_bytes(prepared[0])
    (folder / "art.png").write_bytes(prepared[1])
    return {"ok": True, "icon": png_url(prepared[0]), "art": png_url(prepared[1])}


def save(item_id: int, name: str, description: str, use_download: bool, expected_revision: str) -> dict:
    if item_id not in catalog.server_items():
        raise ValueError(f"O ID {item_id} não existe no banco de itens instalado.")
    owner = mod_owns(item_id)
    if owner:
        raise ValueError(f"Este item vem de {owner}; edite o mod de origem para que a correção tenha efeito.")
    if not expected_revision:
        raise ValueError("Atualize o launcher e consulte o item novamente antes de salvar.")
    if revision(overrides().get(str(item_id), {})) != expected_revision:
        raise ValueError("Este item mudou desde a consulta. Consulte novamente antes de salvar para não substituir a correção mais recente.")
    name = name.strip()
    description = description.strip()
    if not name or len(name) > 120:
        raise ValueError("Informe um nome de até 120 caracteres.")
    if len(description) > 12000:
        raise ValueError("Descrição longa demais.")
    if use_download:
        folder = CACHE / str(item_id)
        files = (folder / "icon.png", folder / "art.png")
        if not all(path.is_file() for path in files):
            raise ValueError("Busque as duas imagens antes de salvar.")
        ART.mkdir(parents=True, exist_ok=True)
        shutil.copy2(files[0], ART / f"{item_id}.icon.png")
        shutil.copy2(files[1], ART / f"{item_id}.png")
    entries = overrides()
    entries[str(item_id)] = {"name": name, "description": description,
                             "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    ART.mkdir(parents=True, exist_ok=True)
    OVERRIDES.write_text(json.dumps(entries, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    import subprocess
    result = subprocess.run([sys.executable, str(catalog.APP / "scripts/item_catalog.py")],
                            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180,
                            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    if result.returncode:
        raise RuntimeError("O catálogo não foi gerado: " + (result.stderr or result.stdout)[-1500:])
    for target in (RUNTIME, PAYLOAD):
        if not target.parent.is_dir():
            raise FileNotFoundError(f"Destino não encontrado: {target.parent}")
        for filename in ("itemInfo_fix.lua", "itemInfo_server.lua"):
            dest = target / "System" / filename
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(catalog.OUT / "System" / filename, dest)
        for source in (catalog.OUT / "data").rglob("*"):
            if source.is_file():
                dest = target / "data" / source.relative_to(catalog.OUT / "data")
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, dest)
    return {"ok": True, "revision": revision(entries[str(item_id)]), "text": "Correção salva. Use Reiniciar no launcher; depois feche todas as janelas do jogo e abra um client novo. F5 não limpa o cache."}


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("inspect", "fetch", "import", "save", "list"))
    parser.add_argument("id", type=int, nargs="?", default=0)
    parser.add_argument("--region", default="dpRO")
    parser.add_argument("--name", default="")
    parser.add_argument("--description", default="")
    parser.add_argument("--use-download", action="store_true")
    parser.add_argument("--revision", default="")
    parser.add_argument("--icon-file", default="")
    parser.add_argument("--art-file", default="")
    args = parser.parse_args()
    try:
        result = {"list": saved_items, "inspect": lambda: inspect(args.id), "fetch": lambda: fetch(args.id, args.region),
                  "import": lambda: import_images(args.id, args.icon_file, args.art_file),
                  "save": lambda: save(args.id, args.name, args.description, args.use_download, args.revision)}[args.action]()
    except (OSError, ValueError, RuntimeError, urllib.error.URLError) as exc:
        result = {"ok": False, "text": str(exc)}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
