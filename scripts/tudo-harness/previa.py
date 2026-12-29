"""Junta a página de teste já compilada num HTML só, que abre com dois cliques: dist/previa-slot.html (tem os itens do jogador; dist/ não vai para o Git).

    node scripts/tudo-harness/build.mjs && python scripts/tudo-harness/previa.py

Guia que ela ilustra: ro-source/docs/slot-grande/GUIA.md
"""
import base64
from pathlib import Path

here = Path(__file__).resolve().parent
dist = here / 'dist'
read = lambda p: p.read_text(encoding='utf-8').replace('</script', '<\\/script')
page = (here / 'index.html').read_text(encoding='utf-8')
code = read(dist / 'js/harness.js')
icons = 'data:image/webp;base64,' + base64.b64encode((dist / 'icones.webp').read_bytes()).decode()
for old, new in (
    ('<title>Tudo que eu tenho: página de teste</title>', '<title>Prévia: slot de item maior</title>'),
    ('window.LOG=[];', 'window.LOG=[];window.PREVIA_SLOT=1;'),
    ('<script src="dist/dados.js"></script>', f'<script>{read(dist / "dados.js")}</script>'),
    ('<script src="ui.js"></script>', f'<script>{read(here / "ui.js")}</script>'),
    ('<script type="module" src="dist/js/harness.js"></script>', '<script type="module">@@CODE@@</script>'),
):
    assert page.count(old) == 1, old
    page = page.replace(old, new)
assert code.count('dist/icones.webp') == 1
out = dist / 'previa-slot.html'
out.write_text(page.replace('@@CODE@@', code.replace('dist/icones.webp', icons)), encoding='utf-8', newline='\n')
print(out, round(out.stat().st_size / 1e6, 1), 'MB')
