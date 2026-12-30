"""Efeito do mapa não acumula cópias (#1707).

O arquivo do mapa (.rsw) diz de quantos em quantos ticks cada efeito é lançado de novo (`Renderer/Map/Effects.js`,
`processMaker`). No hw_town, o feixe e o círculo de luz da lua (231 e 703) vinham com intervalo 0,1: arredondado para 0,
nascia uma cópia por tick (~62 por segundo) enquanto o jogador estava perto. O 703 nunca termina, então a memória enchia.

Efeito sem intervalo (menos de 1 tick) ou que nunca termina só é lançado de novo quando a cópia anterior acaba. Os outros
continuam como no client oficial, em que cópias de propósito se sobrepõem (tochas, fumaça). O arquivo do hw_town também foi
corrigido; a trava fica para mapa importado com o mesmo erro.

Idempotente. Correção candidata ao fork do roBrowser (docs/FORKS.md) depois de confirmada."""
from pathlib import Path

MARCA = '#1707'

TROCAS = [
    ("import { EF } from 'Renderer/Effects/RagEffect/RagEffectData.js';",
     "import { EF, LIFETIME } from 'Renderer/Effects/RagEffect/RagEffectData.js';"),
    ("const MAX_CATCH_UP = 30;\n",
     "const MAX_CATCH_UP = 30;\n"
     "/** #1707: an effect that lasts this many ticks (days) never ends in practice */\n"
     "const ENDLESS = 9999999;\n"),
    ("/**\n * CEffectMaker::OnProcess, a tick: launches the effect",
     "/**\n"
     " * #1707: a record with no interval (under a tick) or whose effect never ends keeps a single copy: launched on every\n"
     " * tick, its copies piled up until the memory ran out\n"
     " */\n"
     "function stillPlaying(mapEffect) {\n"
     "\tconst maker = mapEffect.maker;\n"
     "\tif (!maker.effect || maker.effect.needCleanUp) {\n"
     "\t\treturn false;\n"
     "\t}\n"
     "\treturn maker.spawnInterval < 1 || (LIFETIME.get(mapEffect.id) || 0) >= ENDLESS;\n"
     "}\n\n"
     "/**\n * CEffectMaker::OnProcess, a tick: launches the effect"),
    ("if (distance < MAKER_RANGE && maker.elapsedFrames >= maker.spawnInterval) {",
     "if (distance < MAKER_RANGE && maker.elapsedFrames >= maker.spawnInterval && !stillPlaying(mapEffect)) {"),
]


def apply(root: Path, rb: Path):
    path = rb / 'src/Renderer/Map/Effects.js'
    raw = path.read_bytes().decode('utf-8')
    s = raw.replace('\r\n', '\n')
    if MARCA in s:
        print('efeitos_mapa: trava de cópias já instalada')
        return
    for velho, novo in TROCAS:
        if s.count(velho) != 1:
            raise SystemExit(f'efeitos_mapa: trecho não encontrado em {path}: {velho[:70]!r}')
        s = s.replace(velho, novo)
    path.write_bytes((s.replace('\n', '\r\n') if '\r\n' in raw else s).encode('utf-8'))
    print('efeitos_mapa: efeito do mapa não acumula cópias (#1707) installed')
