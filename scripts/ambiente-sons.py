"""Corta os sons do Ambiente (#1908) a partir dos arquivos baixados do Pixabay e grava em patches/ambiente/sons/*.ogg (Opus, dentro do Online.js).

    py -3 scripts/ambiente-sons.py "C:/pasta/dos/mp3"

- chuva: o arquivo de 7 min é um trecho de 21,226 s repetido; fica uma volta só, que já emenda sozinha.
- tempestade: 48 s, com 3 s do fim misturados no começo para repetir sem emenda, e sem os estrondos que vinham junto: todo trovão que se ouve tem clarão.
- trovões: seis diferentes (aos 43 s o arquivo volta ao primeiro). Cada corte começa no estalo e some aos poucos no fim.
- passos (pasta footsteps): de 7 a 8 por chão, cada um no começo de um espaço de meio segundo, todos com a mesma força.
Os dois primeiros têm SOBRA segundos a mais de cada lado: o Opus mexe nas pontas do arquivo, e a volta é dada por dentro (Sons.js, loopStart)."""
from pathlib import Path
import subprocess
import sys

import numpy as np

SR, SOBRA = 48000, .25
DEST = Path(__file__).resolve().parents[1] / 'patches/ambiente/sons'
# começo (o estalo) e fim de cada trovão, em segundos, tirados do espectro
TROVOES = [(43.235, 48.85), (5.870, 9.85), (10.575, 16.15), (16.180, 25.95), (26.020, 33.85), (34.445, 43.05)]

# começo de cada passo, em segundos: só os isolados, sem outro por perto. O corte tira o ronco grave da gravação
PASSOS = {
    'madeira': ('footsteps-on-wood', 60, (.6, 1.135, 1.71, 2.255, 2.76, 3.295, 3.865)), 'pedra': ('footsteps-on-concrete', 80, (4.87, 5.475, 6.105, 6.76, 7.365, 7.98, 8.62, 10.48)),
    'areia': ('sand-step', 150, (.28, .96, 1.62, 2.33, 3.075, 3.985, 5.0, 5.92)), 'cascalho': ('on-pebbles', 80, (.78, 5.8, 7.18, 8.285, 9.675, 16.535, 18.88, 23.795)),
}


def le(f, canais):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-ac', str(canais), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, canais).copy()


def grava(nome, x, kbps):
    x = np.clip(x, -.98, .98).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(x.shape[1]), '-i', '-', '-c:a', 'libopus', '-b:a', f'{kbps}k', str(DEST / f'{nome}.ogg')],
                   input=x.tobytes(), check=True)
    print(f'{nome}: {len(x) / SR:.3f} s, {(DEST / f"{nome}.ogg").stat().st_size // 1024} KB')


def nivel(x, db, teto=.5):
    """Deixa o volume médio em `db` e segura os picos sem distorcer (a gota forte que se repetiria a cada volta)."""
    x = x * 10 ** (db / 20) / np.sqrt((x ** 2).mean())
    return teto * np.tanh(x / teto)


def sem_emenda(x, n):
    """Mistura os `n` últimos com os `n` primeiros, para o fim cair no começo."""
    t = np.linspace(0, np.pi / 2, n)[:, None]
    return np.concatenate([x[-n:] * np.cos(t) + x[:n] * np.sin(t), x[n:-n]])


def sem_estrondo(x, corte=900, folga=1.1):
    """O fundo da tempestade já vinha com estrondos, que no jogo soariam sem clarão. Segura só os graves quando passam do normal; a chuva não muda.
    `x` já emenda o fim no começo, e a conta aqui também dá a volta."""
    h = np.fft.rfftfreq(len(x), 1 / SR)[:, None]
    baixo = np.fft.irfft(np.fft.rfft(x, axis=0) / (1 + (h / corte) ** 8), len(x), axis=0)
    k = np.hanning(int(.06 * SR)); k /= k.sum()
    liso = lambda v: np.fft.irfft(np.fft.rfft(v) * np.conj(np.fft.rfft(np.roll(np.pad(k, (0, len(v) - len(k))), -len(k) // 2))), len(v))
    e = np.sqrt(np.maximum(liso((baixo ** 2).mean(1)), 1e-12))
    g = liso(np.minimum(1, np.median(e) * folga / e))
    return (x - baixo + baixo * g[:, None]).astype(np.float32)


def volta(x):
    """O trecho que se repete, com a sobra dos dois lados tirada dele mesmo."""
    n = int(SOBRA * SR)
    return np.concatenate([x[-n:], x, x[:n]])


def main():
    pasta = Path(sys.argv[1])
    DEST.mkdir(parents=True, exist_ok=True)
    acha = lambda parte: next(pasta.glob(f'*{parte}*.mp3'))

    x = le(acha('copyright-free-rain-sounds'), 2)
    a, janela = x[30 * SR:35 * SR, 0], x[50 * SR:57 * SR, 0]   # a volta exata, em amostras
    k = int(np.argmax(np.fft.irfft(np.fft.rfft(janela, 1 << 20) * np.conj(np.fft.rfft(a, 1 << 20)))[:2 * SR])) + 20 * SR
    grava('chuva', volta(nivel(x[30 * SR:30 * SR + k], -25)), 64)
    print(f'  volta da chuva: {k / SR:.4f} s')

    grava('tempestade', volta(nivel(sem_estrondo(sem_emenda(le(acha('rain-thunder-sfx'), 2)[int(.05 * SR):int(47.9 * SR)], 3 * SR)), -23)), 64)

    x = le(acha('thunder-sound'), 1)
    for i, (de, ate) in enumerate(TROVOES, 1):
        c = x[int((de - .012) * SR):int(ate * SR)].copy()
        e, f = int(.008 * SR), int(len(c) * .55)
        c[:e] *= np.linspace(0, 1, e)[:, None]
        c[-f:] *= (np.cos(np.linspace(0, np.pi, f)) * .5 + .5)[:, None]
        grava(f'trovao{i}', c * .9 / np.abs(c).max(), 48)

    pes = pasta / 'footsteps'
    for nome, (parte, corte, tempos) in PASSOS.items() if pes.is_dir() else ():
        x = le(next(pes.glob(f'*{parte}*.mp3')), 1)[:, 0]
        h = np.fft.rfftfreq(len(x), 1 / SR)
        x = np.fft.irfft(np.fft.rfft(x) * (h / corte) ** 4 / (1 + (h / corte) ** 4), len(x))
        n, tudo = int(.5 * SR), []
        for t in tempos:
            c = x[int((t - .008) * SR):][:int(.4 * SR)].copy()
            c[:int(.004 * SR)] *= np.linspace(0, 1, int(.004 * SR))
            c[-int(.16 * SR):] *= np.cos(np.linspace(0, np.pi, int(.16 * SR))) * .5 + .5
            forte = np.sqrt(np.convolve(c ** 2, np.ones(int(.02 * SR)) / int(.02 * SR), 'same').max())
            tudo.append(np.pad(.7 * np.tanh(c * .22 / forte / .7), (0, n - len(c))))
        grava(f'passos-{nome}', np.concatenate(tudo)[:, None], 56)


if __name__ == '__main__':
    main()
