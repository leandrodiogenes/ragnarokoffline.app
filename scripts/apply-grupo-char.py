"""Grupo de personagens, contas ligadas no char-server (épico 55: #795 variáveis #, #796 Kafra).

    python apply-grupo-char.py <checkout-do-rathena>

Variáveis de conta `#` e a Kafra (com as páginas) de uma conta interna são lidas e gravadas na conta principal
(src/char/grupo_contas.hpp, copiado pelo apply-midgard.py). Roda por último no build-server.sh. Idempotente.
"""
from pathlib import Path
import sys

server = Path(sys.argv[1])
char = server / 'src/char'
if not (char / 'grupo_contas.hpp').is_file():
    sys.exit('apply-grupo-char: falta src/char/grupo_contas.hpp (rode o apply-midgard.py antes)')

INCLUDE = '#include "grupo_contas.hpp" // Midgard: contas ligadas do grupo\n'


def patch(name: str, edits: list[tuple[str, str, str]]) -> None:
    path = char / name
    text = path.read_text(encoding='utf-8')
    if INCLUDE not in text:
        anchor = '#include "inter.hpp"\n'
        if anchor not in text:
            sys.exit(f'apply-grupo-char: {name} sem {anchor!r}')
        text = text.replace(anchor, anchor + INCLUDE, 1)
    for marker, old, new in edits:
        if marker in text:
            continue
        if text.count(old) != 1:
            sys.exit(f'apply-grupo-char: âncora não encontrada ou repetida em {name}: {old!r}')
        text = text.replace(old, new, 1)
    path.write_text(text, encoding='utf-8', newline='\n')


patch('inter.cpp', [
    # Salvar: variável # (não ##) de conta interna vai para a principal.
    ('grupo_contas::principal(account_id); // Midgard: savereg',
     '\tif( key[0] == \'#\' && key[1] == \'#\' ) { // global account reg\n',
     '\tif( key[0] == \'#\' && key[1] != \'#\' )\n\t\taccount_id = grupo_contas::principal(account_id); // Midgard: savereg na conta principal\n'
     '\tif( key[0] == \'#\' && key[1] == \'#\' ) { // global account reg\n'),
    # Ler: busca na principal; a resposta continua com a conta de login.
    ('const uint32 midgard_reg_aid',
     '\tuint32 plen = 0;\n\n\tswitch( type ) {\n\t\tcase 3: //char reg\n',
     '\tuint32 plen = 0;\n\tconst uint32 midgard_reg_aid = type == 2 ? grupo_contas::principal(account_id) : account_id; // Midgard: conta principal\n\n'
     '\tswitch( type ) {\n\t\tcase 3: //char reg\n'),
    ('schema_config.acc_reg_str_table, midgard_reg_aid',
     'schema_config.acc_reg_str_table, account_id) )\n\t\t\t\tSql_ShowDebug(sql_handle);\n\t\t\tbreak;\n\t\tcase 1: //account2 reg',
     'schema_config.acc_reg_str_table, midgard_reg_aid) )\n\t\t\t\tSql_ShowDebug(sql_handle);\n\t\t\tbreak;\n\t\tcase 1: //account2 reg'),
    ('schema_config.acc_reg_num_table, midgard_reg_aid',
     'schema_config.acc_reg_num_table, account_id))',
     'schema_config.acc_reg_num_table, midgard_reg_aid))'),
])

patch('int_storage.cpp', [
    ('storage_fromsql(grupo_contas::principal(aid)',
     '\t\t\tres = storage_fromsql(aid, &stor);\n',
     '\t\t\tres = storage_fromsql(grupo_contas::principal(aid), &stor); // Midgard: Kafra da conta principal\n'),
    ('storage_tosql(grupo_contas::principal(aid)',
     '\t\t\tres = storage_tosql(aid, &stor) == 0;\n',
     '\t\t\tres = storage_tosql(grupo_contas::principal(aid), &stor) == 0; // Midgard: Kafra da conta principal\n'),
])
print('grupo: variaveis # e Kafra das contas ligadas na conta principal (char-server)')
