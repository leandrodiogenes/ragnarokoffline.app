"""Aplica o modulo Auto Caca (bot nativo) num checkout do rAthena, no lugar.

    python apply-autocaca.py <raiz-do-app> <checkout-do-rathena>

Rodar DEPOIS do apply-server-mods.sh (o population-engine ja tem que estar la).
Idempotente: copia os arquivos de third-party/autocaca/files toda vez e so insere
os ganchos em src/custom/*.inc se ainda nao estiverem.
Projeto e passo a passo: ro-source/BOT-PROJECT.md.
"""
from pathlib import Path
import shutil
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'third-party/autocaca/files'
if not (server / 'src/map/map.cpp').is_file():
    sys.exit(f'nao e um checkout do rAthena: {server}')

for src in files.rglob('*'):
    if src.is_file():
        dst = server / src.relative_to(files)
        dst.parent.mkdir(parents=True, exist_ok=True)
        # LF sempre: o checkout do Windows pode ter vindo com CRLF.
        dst.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))


def add_once(path: Path, marker: str, block: str) -> None:
    text = path.read_text(encoding='utf-8')
    if marker in text:
        return
    path.write_text(text.rstrip('\n') + '\n\n' + block.strip('\n') + '\n', encoding='utf-8', newline='\n')


add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(bot)', 'ACMD_DEF(bot), // Auto Caca')
add_once(server / 'src/custom/atcommand.inc', 'atcommand_autocaca', '''
/* @bot -- Auto Caca (bot nativo). Marker: atcommand_autocaca */
#include "../map/autocaca/autocaca.hpp"
ACMD_FUNC(bot)
{
	return autocaca_atcommand(fd, sd, message);
}
''')

print('Auto Caca aplicado')
