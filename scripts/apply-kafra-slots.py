"""Kafra com até 5.000 slots por depósito, configurável, num checkout do rAthena.

    python apply-kafra-slots.py <checkout-do-rathena>

Roda depois do apply-inventario.py (que copia src/map/inventario/kafra.*). Idempotente.
O char-server e o map-server trocavam o depósito inteiro num pacote de 16 bits (teto ~850 itens).
Aqui ele viaja em partes (src/common/storage_stage.hpp), inclusive o depósito do clã.
Doc: ro-source/MOCHILA-PROJECT.md.
"""
from pathlib import Path
import re
import sys

server = Path(sys.argv[1])
src = server / 'src'
if not (src / 'map/inventario/kafra.cpp').is_file():
    sys.exit('apply-kafra-slots: rode o apply-inventario.py antes')


def edit(name, marker, *edits):
    path = src / name
    text = path.read_text(encoding='utf-8')
    if marker in text:
        return
    for old, new in edits:
        if text.count(old) != 1:
            sys.exit(f'apply-kafra-slots: âncora não encontrada ou repetida em {name}: {old[:60]!r}')
        text = text.replace(old, new)
    path.write_text(text, encoding='utf-8', newline='\n')


mmo = src / 'common/mmo.hpp'
text = mmo.read_text(encoding='utf-8')
new, n = re.subn(r'#define MAX_STORAGE \d+ ', '#define MAX_STORAGE 5000 ', text)
if n != 1:
    sys.exit('apply-kafra-slots: MAX_STORAGE não encontrado no mmo.hpp')
if new != text:
    mmo.write_text(new, encoding='utf-8', newline='\n')

# Todas as páginas chegam por aqui, inclusive as que o Auto Store pede em segundo plano.
edit('map/intif.cpp', 'inventario::kafra_limit',
     ('\tp = (struct s_storage *)RFIFOP(fd,10);\n\tif (type == TABLE_STORAGE && p->stor_id != 0',
      '\tp = (struct s_storage *)RFIFOP(fd,10);\n'
      '\tif (type == TABLE_STORAGE && RFIFOW(fd,2)-10 == sizeof(struct s_storage))\n'
      '\t\tinventario::kafra_limit(p); // slots configuráveis (@kafraslots)\n'
      '\tif (type == TABLE_STORAGE && p->stor_id != 0'),
     ('#include "intif.hpp"\n', '#include "intif.hpp"\n#include "inventario/kafra.hpp" // kafra_limit\n'))

# ------------------------------------------------------------ map-server: depósito em partes
INC = '#include <common/storage_stage.hpp> // deposito em partes\n'
edit('map/chrif.cpp', 'storage_stage: em partes',
     ('\tif (sizeof(struct s_storage) > 0xFFFF) {\n'
      '\t\tShowError("s_storage size = %" PRIuPTR " is too big to be transmitted. (must be below 0xFFFF)\\n", sizeof(struct s_storage));\n'
      '\t\texit(EXIT_FAILURE);\n\t}\n',
      '\t// storage_stage: em partes, o s_storage pode passar de 64 KB\n'))
edit('map/intif.cpp', 'storage_stage.hpp',
     ('#include "intif.hpp"\n', '#include "intif.hpp"\n' + INC),
     # tabela de tamanhos: 0x388d, tamanho variável
     ('0,-1, 9, -1, 0,  0, 0, //0x3880', '0,-1, 9, -1,-1,  0, 0, //0x3880'),
     ('\tcase 0x388b:\tintif_parse_StorageSaved(fd); break;\n',
      '\tcase 0x388b:\tintif_parse_StorageSaved(fd); break;\n'
      '\tcase storage_stage::CMD_CHAR_TO_MAP:\tstorage_stage::receive(fd); break;\n'),
     # salvar o depósito do clã
     ('\tWFIFOHEAD(inter_fd,sizeof(struct s_storage)+12);\n\tWFIFOW(inter_fd,0) = 0x3019;\n'
      '\tWFIFOW(inter_fd,2) = (uint16)sizeof(struct s_storage)+12;\n',
      '\tstorage_stage::send(inter_fd, storage_stage::CMD_MAP_TO_CHAR, *gstor);\n'
      '\tWFIFOHEAD(inter_fd,12);\n\tWFIFOW(inter_fd,0) = 0x3019;\n\tWFIFOW(inter_fd,2) = 12;\n'),
     ('\tmemcpy( WFIFOP(inter_fd,12),gstor, sizeof(struct s_storage) );\n', ''),
     # receber o depósito do clã (o flag tem 1 byte; o RFIFOL lia junto o começo do depósito)
     ('\tflag = RFIFOL(fd,12);\n\tif (guild_id <= 0)\n\t\treturn 0;\n',
      '\tflag = RFIFOB(fd,12);\n\tif (guild_id <= 0)\n\t\treturn 0;\n'
      '\tstatic s_storage staged_guild;\n\tconst bool staged_ok = storage_stage::take(fd, staged_guild);\n'),
     ('\tif (RFIFOW(fd,2)-13 != sizeof(struct s_storage)) {\n'
      '\t\tShowError("intif_parse_LoadGuildStorage: data size error %d %" PRIuPTR "\\n",RFIFOW(fd,2)-13 , sizeof(struct s_storage));\n',
      '\tif (!staged_ok) {\n\t\tShowError("intif_parse_LoadGuildStorage: incomplete data\\n");\n'),
     ('\tmemcpy(gstor,RFIFOP(fd,13),sizeof(struct s_storage));\n', '\tmemcpy(gstor,&staged_guild,sizeof(struct s_storage));\n'),
     # receber mochila/carrinho/Kafra
     ('\tp = (struct s_storage *)RFIFOP(fd,10);\n',
      '\tstatic s_storage staged;\n\tp = &staged;\n\tif (!storage_stage::take(fd, staged)) {\n'
      '\t\tShowError("intif_parse_StorageReceived: incomplete data (AID: %d, type: %d)\\n", account_id, type);\n\t\treturn false;\n\t}\n'),
     ('\tif (type == TABLE_STORAGE && RFIFOW(fd,2)-10 == sizeof(struct s_storage))\n\t\tinventario::kafra_limit(p);',
      '\tif (type == TABLE_STORAGE)\n\t\tinventario::kafra_limit(p);'),
     ('\tif (type == TABLE_STORAGE && p->stor_id != 0 && RFIFOW(fd,2)-10 == sizeof(struct s_storage)\n',
      '\tif (type == TABLE_STORAGE && p->stor_id != 0\n'),
     ('\tif (RFIFOW(fd,2)-10 != sz_stor) {\n'
      '\t\tShowError("intif_parse_StorageReceived: data size error %d %" PRIuPTR "\\n",RFIFOW(fd,2)-10 , sz_stor);\n'
      '\t\tstor->status = false;\n\t\treturn false;\n\t}\n', ''),
     # salvar mochila/carrinho/Kafra
     ('\tint32 stor_size = sizeof(struct s_storage);\n', ''),
     ('\tWFIFOHEAD(inter_fd, stor_size+13);\n\tWFIFOW(inter_fd, 0) = 0x308b;\n\tWFIFOW(inter_fd, 2) = stor_size+13;\n',
      '\tstorage_stage::send(inter_fd, storage_stage::CMD_MAP_TO_CHAR, *stor);\n'
      '\tWFIFOHEAD(inter_fd, 13);\n\tWFIFOW(inter_fd, 0) = 0x308b;\n\tWFIFOW(inter_fd, 2) = 13;\n'),
     ('\tmemcpy(WFIFOP(inter_fd, 13), stor, stor_size);\n\tWFIFOSET(inter_fd, stor_size+13);\n', '\tWFIFOSET(inter_fd, 13);\n'))

# ------------------------------------------------------------ char-server: depósito em partes
edit('char/inter.cpp', '13,-1,  0,-1,  0, 0,\t// 3080-',
     ('0, 0,13,-1,  0, 0,  0, 0,\t// 3080-', '0, 0,13,-1,  0,-1,  0, 0,\t// 3080-'))
edit('char/int_storage.cpp', 'storage_stage.hpp',
     ('#include <common/sql.hpp>\n', '#include <common/sql.hpp>\n' + INC),
     ('\t\tcase 0x308b: mapif_parse_StorageSave(fd); break;\n',
      '\t\tcase 0x308b: mapif_parse_StorageSave(fd); break;\n'
      '\t\tcase storage_stage::CMD_MAP_TO_CHAR: storage_stage::receive(fd); break;\n'),
     # carregar o depósito do clã
     ('\t\tWFIFOHEAD(fd, sizeof(struct s_storage)+13);\n\t\tWFIFOW(fd,0) = 0x3818;\n\t\tWFIFOW(fd,2) = sizeof(struct s_storage)+13;\n',
      '\t\tstatic s_storage gstor;\n\t\tmemset(&gstor, 0, sizeof(gstor));\n\t\tif( guild_storage_fromsql(guild_id, &gstor) )\n'
      '\t\t\tstorage_stage::send(fd, storage_stage::CMD_CHAR_TO_MAP, gstor);\n'
      '\t\tWFIFOHEAD(fd, 13);\n\t\tWFIFOW(fd,0) = 0x3818;\n\t\tWFIFOW(fd,2) = 13;\n'),
     ('\t\tguild_storage_fromsql(guild_id, (struct s_storage*)WFIFOP(fd,13));\n', ''),
     # salvar o depósito do clã
     ('\tint32 guild_id;\n\tint32 len;\n\n\tguild_id = RFIFOL(fd,8);\n\tlen = RFIFOW(fd,2);\n\n'
      '\tif( sizeof(struct s_storage) != len - 12 )\n\t{\n'
      '\t\tShowError("inter storage: data size error %" PRIuPTR " != %d\\n", sizeof(struct s_storage), len - 12);\n\t}\n',
      '\tint32 guild_id;\n\tstatic s_storage gstor;\n\n\tguild_id = RFIFOL(fd,8);\n\n'
      '\tif( !storage_stage::take(fd, gstor) )\n\t{\n\t\tShowError("inter storage: incomplete guild storage, not saved\\n");\n\t}\n'),
     ('guild_storage_tosql(guild_id, (struct s_storage*)RFIFOP(fd,12));', 'guild_storage_tosql(guild_id, &gstor);'),
     # carregar mochila/carrinho/Kafra
     ('\tuint16 size = sizeof(struct s_storage) + 10;\n\t\n',
      '\tconst uint16 size = 10;\n\n\tif( result )\n\t\tstorage_stage::send(fd, storage_stage::CMD_CHAR_TO_MAP, *entries);\n'),
     ('\tmemcpy(WFIFOP(fd, 10), entries, sizeof(struct s_storage));\n', ''),
     # salvar mochila/carrinho/Kafra
     ('\tmemset(&stor, 0, sizeof(struct s_storage));\n\tmemcpy(&stor, RFIFOP(fd, 13), sizeof(struct s_storage));\n',
      '\tif( !storage_stage::take(fd, stor) ){\n'
      '\t\tShowError("inter storage: incomplete storage (AID %d, CID %d, type %d), not saved\\n", aid, cid, type);\n'
      '\t\tmapif_storage_saved(fd, aid, cid, false, type, stor.stor_id);\n\t\treturn true;\n\t}\n'))

# Uma página com mais itens do que cabe perderia o excesso no próximo save (o to_sql apaga do
# banco o que não está na memória). Melhor recusar a página do que carregar pela metade.
edit('char/char.cpp', 'kafra-slots: pagina maior',
     ('\tp->amount = i;\n\tShowInfo("Loaded %s data from table',
      '\tif( tableswitch == TABLE_STORAGE && i == max && SQL_SUCCESS == stmt.NextRow() ){ // kafra-slots: pagina maior que o teto\n'
      '\t\tShowError("%s (table %s, %s %d) has more than %d items; not loaded so nothing is deleted.\\n", printname, tablename, selectoption, id, max);\n'
      '\t\treturn false;\n\t}\n\n'
      '\tp->amount = i;\n\tShowInfo("Loaded %s data from table'))

custom = src / 'custom'


def add_once(path, marker, block):
    text = path.read_text(encoding='utf-8')
    if marker not in text:
        path.write_text(text.rstrip('\n') + '\n\n' + block.strip('\n') + '\n', encoding='utf-8', newline='\n')


add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(kafraslots)', 'ACMD_DEF(kafraslots), // Inventario: slots por página da Kafra')
add_once(custom / 'atcommand.inc', 'atcommand_inventario_kafraslots', '''
/* @kafraslots -- slots por página da Kafra. Marker: atcommand_inventario_kafraslots */
#include "../map/inventario/kafra.hpp"
ACMD_FUNC(kafraslots)
{
	return inventario::kafra_slots(fd, sd, message);
}
''')
print('kafra: até 5.000 slots por depósito, configurável (@kafraslots)')
