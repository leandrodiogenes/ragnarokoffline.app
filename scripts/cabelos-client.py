"""Cores novas de cabelo (9 a 17), feitas a partir das paletas do próprio jogo (Editor de NPCs, épico 80).

O jogo só tem as cores 0 a 8, sem preto. Em cada cabelo, os índices que mudam de uma cor para outra são o cabelo; o resto (pele, enfeite)
fica como está. Cada índice do cabelo recebe a cor da rampa que tem a mesma claridade dele.

Lê as paletas pelo servidor de arquivos ligado (porta 3338) e grava só arquivos novos: nenhum arquivo do jogo é trocado.
Uso:  python cabelos-client.py [pasta de destino]
Sem destino: state/assets (vale na hora), runtime/client-assets (continua depois do Reiniciar) e payload/client-assets (continua depois de
atualizar o app). Depois de atualizar o app, rode de novo se o preto sumir.
A lista de cores do editor é a HAIR do NpcCabelo.js: mude nos dois.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import os
import sys
import urllib.parse
import urllib.request

BASE = 'http://127.0.0.1:3338/'
RAMPS = {   # do mais escuro ao mais claro
    9: '0a0a0e 17171d 26262f 3a3a46 5c5c6c',    # preto
    10: '1a1c22 32353e 4e525e 737886 a4a9b6',   # grafite
    11: '140b08 2a1710 43271b 643e2c 946650',   # castanho-escuro
    12: '080c1e 131c3c 20305e 364c86 6480b8',   # azul-marinho
    13: '10245a 1d44a0 2f6edc 5c9cf4 aad0ff',   # azul
    14: '5e1638 9c2c62 dc5c96 f894bc ffd0e2',   # rosa
    15: '1e060c 3e0c18 641626 8e2a3a c0606a',   # vinho
    16: '08160c 12301c 1e4c2e 357048 6ca47e',   # verde-escuro
    17: '5a1e04 a43e08 e06a14 f89a3c ffd088',   # laranja
}
# (pasta coreana, pasta ASCII que o supervisor traduz, cabelos)
RACES = [('palette/머리', 'palette/hair', 45), ('palette/도람족/머리', 'palette/doram/hair', 10)]


def latin(path: str) -> str:
    """Nome como o servidor de arquivos o grava no disco: bytes CP949 lidos como latin-1."""
    return path.encode('cp949').decode('latin-1')


def fetch(path: str) -> bytes | None:
    try:
        data = urllib.request.urlopen(BASE + urllib.parse.quote(latin(path)), timeout=20).read()
    except OSError:
        return None
    return data if len(data) == 1024 else None


def ramp(text: str) -> list[tuple[int, ...]]:
    return [tuple(bytes.fromhex(c)) for c in text.split()]


def paint(stops, t: float) -> bytes:
    at = min(t, 0.9999) * (len(stops) - 1)
    i = int(at)
    return bytes(round(a + (b - a) * (at - i)) for a, b in zip(stops[i], stops[i + 1]))


def build(pals: list[bytes]) -> dict[int, bytes]:
    """Paletas novas de um cabelo, a partir das que o jogo tem."""
    hair = [k for k in range(1, 256) if len({p[k * 4:k * 4 + 3] for p in pals}) > 1]
    if not hair:
        return {}
    light = {k: sum(.299 * p[k * 4] + .587 * p[k * 4 + 1] + .114 * p[k * 4 + 2] for p in pals) / len(pals) for k in hair}
    lo, hi = min(light.values()), max(light.values())
    out = {}
    for color, text in RAMPS.items():
        stops, data = ramp(text), bytearray(pals[0])
        for k in hair:
            data[k * 4:k * 4 + 3] = paint(stops, (light[k] - lo) / ((hi - lo) or 1))
        out[color] = bytes(data)
    return out


def main() -> None:
    app = Path(__file__).resolve().parent.parent
    game = Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok'))   # a pasta do jogo (#1674)
    data = game / 'dados'
    if len(sys.argv) > 1:
        roots = [(Path(sys.argv[1]), True)]
    else:
        roots = [(data / 'state/assets', True), (data / 'runtime/client-assets', False), (game / 'app/resources/payload/client-assets', False)]
    total = 0
    with ThreadPoolExecutor(8) as pool:
        for korean, ascii_dir, count in RACES:
            for sex in '남여':
                for n in range(1, count + 1):
                    pals = [p for p in pool.map(fetch, [f'data/{korean}/머리{n}_{sex}_{c}.pal' for c in range(9)]) if p]
                    if len(pals) < 2:
                        print(f'sem paletas: {korean} {n} {sex}')
                        continue
                    for color, blob in build(pals).items():
                        for root, ko in roots:
                            path = root / 'data' / (latin(korean) if ko else ascii_dir) / latin(f'머리{n}_{sex}_{color}.pal')
                            path.parent.mkdir(parents=True, exist_ok=True)
                            path.write_bytes(blob)
                        total += 1
    print(f'{total} paletas novas em {len(roots)} pasta(s)')


if __name__ == '__main__':
    main()
