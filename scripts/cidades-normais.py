"""Cidades sem a decoração de temporada (#1750): o chão que o servidor usa e a música do client.

    py -3 scripts/cidades-normais.py               gera patches/mapas/cidades_normais.dat e cidades_normais.json
    py -3 scripts/cidades-normais.py --conferir <map_cache.dat> [...]   compara o chão do servidor com o do client (na ordem em que o rAthena procura)

O patch do iRO de 22/12/2026 trouxe as cidades de Natal. As normais ficam soltas no client-assets/data do runtime, por cima do GRF (ITENS-GUIA.md →
"Atualizar o client"), mas a tabela do rAthena (map_cache.dat) dessas cidades é a natalina: onde havia caixa de presente o servidor bloqueava e o
client não, e o personagem andava e voltava. O patch também trocou a música delas (bloco "크리스마스" do mp3nametable.txt).

- cidades_normais.dat   a grade das cidades, no formato do map_cache.dat, tirada do .gat que o client usa; entra na imagem pelo apply-mapas-server.py
- cidades_normais.json  { "<mapa>": "<música>" }, da tabela do kRO, que não tem o bloco de Natal; entra no client pelo scripts/mochila/eventos.py
Rode de novo ao trocar o .gat de uma cidade ou ao atualizar o GRF, e confira com --conferir.
"""
from pathlib import Path
import importlib.util
import json
import os
import sys
import zlib

APP = Path(__file__).resolve().parent.parent
GAME = Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok'))
SOLTOS = GAME / 'dados/runtime/client-assets/data'
CIDADES = ['alberta', 'aldebaran', 'geffen', 'hugel', 'izlude', 'izlude_a', 'izlude_b', 'izlude_c', 'izlude_d', 'prontera']
NATAL = '크리스마스'
PRESO = (1, 5)   # tipos de célula em que não se anda


def modulo(nome, caminho):
    spec = importlib.util.spec_from_file_location(nome, caminho)
    out = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(out)
    return out


mapas = modulo('apply_mapas', APP / 'scripts/apply-mapas-server.py')


def grade(nome):
    rsw = SOLTOS / f'{nome}.rsw'
    return mapas.cells(nome, (SOLTOS / f'{nome}.gat').read_bytes(), mapas.water_level(rsw.read_bytes() if rsw.is_file() else b''))


def conferir(caches):
    tabela = {}
    for path in caches:
        for nome, xs, ys, body in mapas.read_cache(Path(path).read_bytes()):
            tabela.setdefault(nome, (xs, ys, body))
    ruins = 0
    for gat in sorted(SOLTOS.glob('*.gat')):
        if gat.stem not in tabela:
            continue
        xs, ys, client = grade(gat.stem)
        sx, sy, body = tabela[gat.stem]
        dif = -1 if (xs, ys) != (sx, sy) else sum((a in PRESO) != (b in PRESO) for a, b in zip(client, zlib.decompress(body)))
        if dif:
            ruins += 1
            print(f'{gat.stem}: {"tamanho diferente" if dif < 0 else f"{dif} células diferentes"}')
    print(f'{ruins} mapa(s) com o chão diferente entre servidor e client')
    return ruins


def musicas():
    """As faixas normais dos mapas que o iRO pôs no bloco de Natal."""
    sys.path.insert(0, str(APP.parent / 'tools'))
    import extras_grf

    def linhas(grf):
        g = extras_grf.open_grf(GAME / grf)
        return g.read(g.files['data/mp3nametable.txt']).decode('cp949', 'replace').splitlines()
    natal, dentro = [], False
    for linha in linhas('grf/iRO/data.grf'):
        if linha.startswith('//'):
            dentro = NATAL in linha
        elif dentro and '#' in linha:
            natal.append(linha.split('#')[0].strip().lower())
    normal = {}
    for linha in linhas('grf/kRO/data.grf'):
        if not linha.startswith('//') and linha.count('#') >= 2:
            mapa, faixa = linha.split('#')[:2]
            normal[mapa.strip().lower()] = faixa.replace('\\', '/').split('/')[-1].strip()
    return {m.removesuffix('.rsw'): normal[m] for m in natal if m in normal}


def main():
    if sys.argv[1:2] == ['--conferir']:
        sys.exit(1 if conferir(sys.argv[2:]) else 0)
    grades = []
    for nome in CIDADES:
        xs, ys, cel = grade(nome)
        grades.append((nome, xs, ys, zlib.compress(cel, 9)))
    pasta = APP / 'patches/mapas'
    (pasta / 'cidades_normais.dat').write_bytes(mapas.write_cache(grades))
    faixas = musicas()
    if faixas:   # GRF já sem Natal: fica a lista que existe
        (pasta / 'cidades_normais.json').write_text(json.dumps(faixas, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(grades)} cidades ({(pasta / "cidades_normais.dat").stat().st_size} bytes), {len(faixas)} músicas')


if __name__ == '__main__':
    main()
