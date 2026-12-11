"""Aplica o módulo nativo do Inventário (venda de bolso e da Kafra) num checkout do rAthena.

    python apply-inventario.py <raiz-do-app> <checkout-do-rathena>

Copia third-party/inventario/files (LF) e registra o @vendaui nos .inc de
src/custom. O Makefile do map compila qualquer .cpp em src/map, então
src/map/inventario/*.cpp entra sozinho. Idempotente.
Backlog: #170 (venda de bolso), #171 (vender da Kafra) e #196 (pacote nativo). Doc: ro-source/MOCHILA-PROJECT.md.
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
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(kafraui)', 'ACMD_DEF(kafraui), // Inventario: casas da Kafra e prévia do Organizar')
add_once(custom / 'atcommand.inc', 'atcommand_inventario_kafraui', '''
/* @kafraui -- casas da Kafra e prévia do Organizar (#244, #246). Marker: atcommand_inventario_kafraui */
#include "../map/inventario/casas.hpp"
ACMD_FUNC(kafraui)
{
	return inventario::casas_ui(fd, sd, message);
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
# #196: a janela vende pelo pacote nativo CZ_PC_SELL_ITEMLIST (um envio só, sem o limite de
# 254 caracteres do chat). Pacote com a marca {0xFFFF, ...} na 1ª entrada vai para o
# inventario::venda_pacote; o resto segue o fluxo normal da loja de NPC.
clif_cpp = server / 'src/map/clif.cpp'
text = clif_cpp.read_text(encoding='utf-8')
marker = 'inventario::venda_pacote'
anchor = ('\tint32 n = ( p->packetLength - sizeof( *p ) ) / sizeof( p->sellList[0] );\n'
          '\t\n'
          '\tif (sd->state.trading || !sd->npc_shopid)\n')
if marker not in text:
    if text.count(anchor) != 1:
        sys.exit('apply-inventario: âncora do clif_parse_NpcSellListSend não encontrada ou repetida em clif.cpp')
    text = text.replace(anchor, anchor.replace('\t\n', '\tif (inventario::venda_pacote(sd, n, p->sellList)) // #196\n\t\treturn;\n\n', 1))
    # 1º include do arquivo (o clif.hpp aparece de novo na lista em ordem alfabética)
    inc = '#include "clif.hpp"\n'
    if inc not in text[:400]:
        sys.exit('apply-inventario: include do clif.hpp não encontrado no topo do clif.cpp')
    text = text.replace(inc, inc + '#include "inventario/venda.hpp" // #196\n', 1)
    clif_cpp.write_text(text, encoding='utf-8', newline='\n')


def patch(name, marker, *edits):
    path = server / 'src/map' / name
    text = path.read_text(encoding='utf-8')
    if marker in text:
        return
    for old, new in edits:
        if text.count(old) != 1:
            sys.exit(f'apply-inventario: âncora não encontrada ou repetida em {name}: {old[:60]!r}')
        text = text.replace(old, new)
    path.write_text(text, encoding='utf-8', newline='\n')


# #240: mover itens em lote pelo mesmo pacote (marca 0xFFFE). KAFRA-PROJECT.md
patch('clif.cpp', 'inventario::lote_pacote',
      ('\tif (inventario::venda_pacote(sd, n, p->sellList)) // #196\n',
       '\tif (inventario::venda_pacote(sd, n, p->sellList) || inventario::lote_pacote(sd, n, p->sellList)) // #196, #240\n'),
      ('#include "inventario/venda.hpp" // #196\n', '#include "inventario/venda.hpp" // #196\n#include "inventario/lote.hpp" // #240\n'))
# Página pedida pelo lote não abre a janela (o gancho do Auto Store vem do apply-autocaca.py).
# E o aviso "gravado" de uma página só limpa o dirty da MESMA página: o rAthena limpava o da que
# estivesse em memória, qualquer que fosse.
patch('intif.cpp', 'inventario::lote_recebida',
      ('&& autoitens_premium_received(sd, p))', '&& (inventario::lote_recebida(sd, p) || autoitens_premium_received(sd, p)))'),
      ('#include "intif.hpp"\n', '#include "intif.hpp"\n#include "inventario/lote.hpp" // #240\n'),
      ('static void intif_parse_StorageSaved(int32 fd)\n{\n',
       'static void intif_parse_StorageSaved(int32 fd)\n{\n'
       '\tif (RFIFOB(fd, 7) == TABLE_STORAGE)\n\t\tinventario::lote_gravado(RFIFOL(fd, 2), RFIFOB(fd, 8), RFIFOB(fd, 6) != 0); // #240\n'),
      ('\t\t\t\t\t\tif( sd ){\n\t\t\t\t\t\t\tstor = &sd->premiumStorage;',
       '\t\t\t\t\t\tif( sd && sd->premiumStorage.stor_id == RFIFOB( fd, 8 ) ){\n\t\t\t\t\t\t\tstor = &sd->premiumStorage;'))
print('applied inventario (@vendaui, storage_fromsql zerado, venda e lote pelo pacote nativo)')
