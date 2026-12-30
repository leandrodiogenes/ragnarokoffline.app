"""Arquivos de efeito para a página de teste do Armário (#1719): tira dos GRFs do jogo os efeitos usados no stubs/jogo.js e grava em scripts/armario-harness/dist-fx/
(fora do Git: a arte é da Gravity), com a tabela que o Lua do client responde. Uso: py -3 scripts/armario-harness/efeitos.py"""
import importlib.util
import json
import struct
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "dist-fx"
spec = importlib.util.spec_from_file_location("gerar", HERE.parents[2] / "docs/efeitos-pegadas/gerar.py")
g = importlib.util.module_from_spec(spec)
spec.loader.exec_module(g)
IDS = [14, 54, 98, 122, 176, 243, 269, 26, 36, 32, 226, 228, 230, 259, 263, 291, 173, 23]


def save(name):
    name = name.replace("\\", "/").lower()
    raw = g.read(g.FX + name)
    if raw is None:
        return None
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    return raw


def main():
    table, out = g.tables(), {}
    for n in IDS:
        e = out[n] = table[n]
        for v in e.values():
            if not isinstance(v, str) or not v:
                continue
            raw = save(v)
            if raw is None or not v.lower().endswith(".str"):
                continue
            at, folder = 36, "/".join(v.replace("\\", "/").split("/")[:-1])
            for _ in range(struct.unpack_from("<I", raw, 16)[0]):
                n_tex, = struct.unpack_from("<i", raw, at)
                for i in range(n_tex):
                    t = raw[at + 4 + i * 128:at + 132 + i * 128].split(b"\0")[0].decode("cp949", "replace")
                    save(f"{folder}/{t}") or save(t)
                at += 4 + 128 * n_tex
                keys, = struct.unpack_from("<i", raw, at)
                at += 4 + keys * g.KEY.size
    save("cherry_circle.bmp")
    (HERE / "stubs/efeitos.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(len(out), "efeitos,", sum(1 for _ in OUT.rglob("*.*")), "arquivos")


if __name__ == "__main__":
    main()
