"""Dados da página de teste da Tudo que eu tenho: dist/dados.js, com os itens reais (só na máquina do usuário: dist/ não vai para o Git).

    python scripts/tudo-harness/dados.py linhas.tsv personagens.tsv paginas.tsv <char_id de quem joga>

linhas.tsv  SELECT somente leitura: lugar <tab> linha do banco, item, qtd, refino, atributo, cartas a.b.c.d, grau, afixos, marcas, expira
Usos: os da prévia (ro-source/docs/itens-por-uso/dados.js); no jogo quem diz é o map-server.
"""
import json
import re
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
docs = here.parents[2] / 'docs/itens-por-uso'
rows = lambda f: [l.rstrip('\r').split('\t') for l in open(f, encoding='utf-8', errors='replace').read().split('\n') if l]
chars = [[int(c[0]), c[1], int(c[2]), int(c[3]), c[4]] for c in rows(sys.argv[2])]
mine = {str(c[0]) for c in chars}
places = {}
for r in rows(sys.argv[1]):
    if r[0][0] != 'k' and r[0][1:] not in mine:
        continue
    r += [''] * (11 - len(r))
    n = lambda i: int(r[i] or 0)
    row = [f'r{r[1]}', n(2), n(3)]
    if n(4) or n(5) or r[6] != '0.0.0.0' or n(7) or r[8] or n(9) or n(10):
        row += [n(4), n(5), [int(x) for x in r[6].split('.')], n(7), r[8], n(9), n(10)]
    places.setdefault(r[0], []).append(row)
code = {}
js = (here.parents[1] / 'patches/tudo/TudoUso.js').read_text(encoding='utf-8')
for num, label in re.findall(r"(\d+): '([^']+)'", js[js.index('SECAO = {'):js.index('/** Abas')]):
    code[label] = int(num)
t = (docs / 'dados.js').read_text(encoding='utf-8')
uso = json.loads(t[t.index('{'):t.rindex('}') + 1])
KEY = {'coz': 'c', 'alq': 'a', 'fer': 'f', 'tec': 't', 'skill': 's', 'pet': 'b', 'prod': 'p', 'chg': 'g'}
uses = {i[0]: [[code[s[1]] for s in i[3]], {KEY[k]: [v[0], [[n, q] for n, q in v[1]]] for k, v in i[6].items()}, i[2], i[1]] for i in uso['items']}
out = {'eu': int(sys.argv[4]), 'chars': chars, 'places': places, 'uses': uses, 'pages': dict(x[:2] for x in rows(sys.argv[3]) if len(x) > 1), 'icons': uso['names']['icone']}
(here / 'dist').mkdir(exist_ok=True)
(here / 'dist/dados.js').write_text('window.DADOS=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';', encoding='utf-8')
(here / 'dist/icones.webp').write_bytes((docs / 'icones.webp').read_bytes())
print(sum(map(len, places.values())), 'linhas;', len(places), 'lugares;', len(uses), 'itens com uso')
