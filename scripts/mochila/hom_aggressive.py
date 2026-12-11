"""Assist/Stand By do homúnculo e do mercenário (#283).

O roBrowser comparava localStorage.getItem('HOM_AGGRESSIVE') === 0, mas o localStorage
devolve texto: a comparação nunca batia, a chave ficava sempre "0" e o menu do botão
direito oferecia "Assist" para sempre, enquanto o AIDriver alternava de verdade.
Agora o AIDriver é a fonte: o toggle inverte o AIDriver e grava 1/0, e o AIDriver nasce
com o valor salvo (antes nascia sempre em Stand By, mesmo com "1" guardado).
Idempotente (guarda próprio); falha alto se uma âncora mudar.
"""
import sys

GUARD = "Mochila: aggressive toggle (#283)"


def _write(path, raw, s):
    path.write_text(s, encoding="utf-8", newline="\r\n" if b"\r\n" in raw else "\n")


def _patch(path, old, new):
    raw = path.read_bytes()
    s = path.read_text(encoding="utf-8")
    if GUARD in s:
        return
    if s.count(old) != 1:
        sys.exit(f"hom_aggressive: anchor not unique in {path.name}: {old!r}")
    _write(path, raw, s.replace(old, new, 1))


def apply(root, rb):
    _patch(
        rb / "src/Core/AIDriver.js",
        "\tstatic HOM_AGGRESSIVE = false;\n\tstatic MER_AGGRESSIVE = false;\n",
        f"\t// {GUARD}: starts with the saved choice.\n"
        "\tstatic HOM_AGGRESSIVE = localStorage.getItem('HOM_AGGRESSIVE') === '1';\n"
        "\tstatic MER_AGGRESSIVE = localStorage.getItem('MER_AGGRESSIVE') === '1';\n",
    )
    for comp, key in (("HomunInformations", "HOM_AGGRESSIVE"), ("MercenaryInformations", "MER_AGGRESSIVE")):
        _patch(
            rb / f"src/UI/Components/{comp}/{comp}.js",
            f"\tconst agr = localStorage.getItem('{key}') === 0 ? 1 : 0;\n"
            f"\tlocalStorage.setItem('{key}', agr);\n"
            f"\tAIDriver.{key} = !AIDriver.{key};\n",
            f"\t// {GUARD}: AIDriver is the source; localStorage only remembers it.\n"
            f"\tAIDriver.{key} = !AIDriver.{key};\n"
            f"\tlocalStorage.setItem('{key}', AIDriver.{key} ? 1 : 0);\n",
        )
    # Right-click menu: offer the opposite of what the AIDriver is doing now.
    path = rb / "src/Controls/EntityControl.js"
    raw = path.read_bytes()
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        for key in ("HOM_AGGRESSIVE", "MER_AGGRESSIVE"):
            old = f"\t\t\t\t\tif (localStorage.getItem('{key}') == 0) {{\n"
            if s.count(old) != 1:
                sys.exit(f"hom_aggressive: anchor not unique in EntityControl.js: {old!r}")
            s = s.replace(old, f"\t\t\t\t\tif (!AIDriver.{key}) {{ // {GUARD}\n", 1)
        if "import AIDriver from" not in s:
            imp = s.index("import ")
            s = s[:imp] + "import AIDriver from 'Core/AIDriver.js';\n" + s[imp:]
        _write(path, raw, s)
    print("installed homunculus/mercenary Assist/Stand By fix (#283)")
