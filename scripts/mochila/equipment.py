"""Mochila: tema claro da janela de Equipamento (EquipmentV4), reformulada em 2026-12-11 (#289).

- patches/EquipmentV4-theme.css é anexado ao EquipmentV4.css (slots de 36px iguais aos da Mochila, painel do boneco);
- o canvas do boneco cresce de 55x125 para CANVAS (o sprite com asas/costume não cabia);
- a origem do desenho (bind2DContext) passa a sair do tamanho do canvas. Para 55x125 dá os mesmos (30, 130)
  de antes, então as outras versões da janela (V0-V3) ficam iguais. No canvas grande os pés ficam 28px acima
  do fundo: o boneco sobe para o meio do painel e sobra espaço para chapéu e asas.
Idempotente.
"""
from pathlib import Path

CANVAS = (160, 180)


def apply(root, rb):
    eq_css = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.css"
    _e = eq_css.read_text()
    if "Mochila theme" in _e:
        print("EquipmentV4.css already has the Mochila theme")
    else:
        _etheme = (root / "patches" / "EquipmentV4-theme.css").read_text()
        eq_css.write_text(_e + "\n\n" + _etheme)
        print("appended the Mochila theme to EquipmentV4.css")

    html = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.html"
    s = html.read_text(encoding="utf-8")
    old, new = '<canvas width="55" height="125"></canvas>', f'<canvas width="{CANVAS[0]}" height="{CANVAS[1]}"></canvas>'
    if new not in s:
        if s.count(old) != 2:
            raise SystemExit("EquipmentV4.html: esperava 2 canvases de 55x125")
        s = s.replace(old, new)
        html.write_text(s, encoding="utf-8", newline="\n")
    print(f"EquipmentV4: boneco em {CANVAS[0]}x{CANVAS[1]}")

    common = rb / "src/UI/Components/Equipment/EquipmentCommon.js"
    s = common.read_text(encoding="utf-8")
    for ctx in ("_ctx[0]", "ctx"):
        old = f"SpriteRenderer.bind2DContext({ctx}, 30, 130);"
        new = (f"SpriteRenderer.bind2DContext({ctx}, Math.round({ctx}.canvas.width / 2) + 2, {ctx}.canvas.height > 125 ? {ctx}.canvas.height - 28 : {ctx}.canvas.height + 5);"
               " // equipment.py: origem pelo tamanho do canvas")
        if new in s:
            continue
        if s.count(old) != 1:
            raise SystemExit(f"EquipmentCommon.js: âncora não encontrada: {old}")
        s = s.replace(old, new)
    # O ItemBadges põe o botão dentro de <ins class="ib-under"> (#289): o pai dele não é mais o .item, e o
    # hover passa a valer no slot inteiro (36px), não só nos 24px do ícone.
    for old, new in [
        ("const idx = parseInt(this.parentNode.getAttribute('data-index'), 10);",
         "const idx = parseInt(this.closest('.item').getAttribute('data-index'), 10); // equipment.py: botão no invólucro"),
        ("\t\t\tcontent.addEventListener('mouseover', e => {\n\t\t\t\tconst btn = e.target.closest('button');",
         "\t\t\tcontent.addEventListener('mouseover', e => {\n\t\t\t\tconst btn = e.target.closest('.item')?.querySelector('button') || e.target.closest('button'); // equipment.py"),
        ("\t\t\tcontent.addEventListener('mouseout', e => {\n\t\t\t\tconst btn = e.target.closest('button');",
         "\t\t\tcontent.addEventListener('mouseout', e => {\n\t\t\t\tconst btn = e.target.closest('.item')?.querySelector('button') || e.target.closest('button'); // equipment.py"),
    ]:
        if new in s:
            continue
        if s.count(old) != 1:
            raise SystemExit(f"EquipmentCommon.js: âncora do hover não encontrada: {old[:60]}")
        s = s.replace(old, new)
    common.write_text(s, encoding="utf-8", newline="\n")
