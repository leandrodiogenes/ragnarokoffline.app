"""Renomear personagem sem limite (#197), num checkout do rAthena.

    python apply-renomear.py <checkout-do-rathena>

O char-server só renomeia quem tem `char.rename` > 0 (e gasta um a cada troca) e
recusa personagem em grupo ou clã. Servidor de um jogador só: a troca fica livre.
Grupo e clã continuam corretos, porque o próprio char_rename_char_sql já
atualiza os nomes neles (inter_party_charname_changed / inter_guild_charname_changed).
Cliente: scripts/mochila/renomear.py (botão na seleção de personagem). Idempotente.
"""
from pathlib import Path
import sys

server = Path(sys.argv[1])
path = server / 'src/char/char.cpp'
if not path.is_file():
    sys.exit(f'não é um checkout do rAthena: {server}')
text = path.read_text(encoding='utf-8')
MARK = '// renomear (#197)'

EDITS = [
    ('\tif( char_dat.rename == 0 )\n\t\treturn 1;\n\n'
     '\tif( !charserv_config.char_config.char_rename_party && char_dat.party_id ){\n\t\treturn 6;\n\t}\n\n'
     '\tif( !charserv_config.char_config.char_rename_guild && char_dat.guild_id ){\n\t\treturn 5;\n\t}\n',
     '\t' + MARK + ' troca livre: sem contador de renomeios e com grupo/clã\n'),
    ("schema_config.char_db, esc_name, --char_dat.rename, char_id) )",
     "schema_config.char_db, esc_name, char_dat.rename, char_id) ) " + MARK),
]

if MARK not in text:
    for old, new in EDITS:
        if text.count(old) != 1:
            sys.exit(f'apply-renomear: âncora não encontrada ou repetida em char.cpp: {old[:50]!r}')
        text = text.replace(old, new)
    path.write_text(text, encoding='utf-8', newline='\n')
print('char-server: renomear personagem liberado (#197)')
