"""Aplica o módulo nativo do Inventário (venda de bolso e da Kafra) num checkout do rAthena.

    python apply-inventario.py <raiz-do-app> <checkout-do-rathena>

Copia third-party/inventario/files (LF) e registra o @vendaui nos .inc de
src/custom. O Makefile do map compila qualquer .cpp em src/map, então
src/map/inventario/*.cpp entra sozinho. Idempotente.
Backlog: #170 (venda de bolso) e #171 (vender da Kafra). Doc: ro-source/MOCHILA-PROJECT.md.
"""
from pathlib import Path
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'third-party/inventario/files'
if not (server / 'src/map/map.cpp').is_file():
    sys.exit(f'não é um checkout do rAthena: {server}')

for src in files.rglob('*'):
    if src.is_file():
        dst = server / src.relative_to(files)
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))

custom = server / 'src/custom'


def add_once(path, marker, block):
    text = path.read_text(encoding='utf-8')
    if marker in text:
        return
    path.write_text(text.rstrip('\n') + '\n\n' + block.strip('\n') + '\n', encoding='utf-8', newline='\n')


add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(vendaui)', 'ACMD_DEF(vendaui), // Inventario: venda de bolso e da Kafra')
add_once(custom / 'atcommand.inc', 'atcommand_inventario_vendaui', '''
/* @vendaui -- venda de bolso e da Kafra (#170/#171). Marker: atcommand_inventario_vendaui */
#include "../map/inventario/venda.hpp"
ACMD_FUNC(vendaui)
{
	return inventario::venda_ui(fd, sd, message);
}
''')
# #177: o char-server carrega mochila/carrinho/depósito num `struct item` que não é zerado,
# e as tabelas de depósito não têm `favorite` nem `equip_switch`: esses campos chegavam com
# lixo nas páginas da Kafra. Zera o struct antes de ler as linhas.
char_cpp = server / 'src/char/char.cpp'
text = char_cpp.read_text(encoding='utf-8')
marker = 'memset(&item, 0, sizeof(item)); // #177'
anchor = '\tfor( i = 0; i < max && SQL_SUCCESS == stmt.NextRow(); ++i )\n\t\tmemcpy(&storage[i], &item, sizeof(item));\n'
if marker not in text:
    if text.count(anchor) != 1:
        sys.exit('apply-inventario: âncora do storage_fromsql não encontrada ou repetida em char.cpp')
    text = text.replace(anchor, '\t' + marker + '\n' + anchor)
    char_cpp.write_text(text, encoding='utf-8', newline='\n')
print('applied inventario (@vendaui, storage_fromsql zerado)')
