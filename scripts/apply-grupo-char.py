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
# Seleção com todos os personagens (#812): a lista inclui os das contas ligadas (vagas virtuais); escolher um deles o torna líder.
patch('char.cpp', [
    ('grupo_contas::where_lista(',
     "\" FROM `%s` WHERE `account_id`='%d' AND `char_num` < '%d'\", schema_config.char_db, sd.account_id, MAX_CHARS )",
     "\" FROM `%s` WHERE %s\", schema_config.char_db, grupo_contas::where_lista(sd.account_id, MAX_CHARS).c_str() ) // Midgard: #812"),
    ('grupo_contas::vaga(',
     "\t{\n\t\tsd.found_char[p.slot] = p.char_id;\n\t\tsd.unban_time[p.slot] = p.unban_time;",
     "\t{\n\t\tgrupo_contas::vaga(sd, p, MAX_CHARS); // Midgard: personagem de conta ligada numa vaga livre (#812)\n"
     "\t\tsd.found_char[p.slot] = p.char_id;\n\t\tsd.unban_time[p.slot] = p.unban_time;"),
])
patch('char_clif.cpp', [
    ('grupo_contas::remanejar(',
     "\t// Check if the character exists and is not scheduled for deletion\n\tint slot = p->slot;\n",
     "\t// Check if the character exists and is not scheduled for deletion\n\tint slot = p->slot;\n"
     "\tif( !grupo_contas::remanejar( sd, slot ) ){ // Midgard: vaga virtual = tornar líder (#812)\n"
     "\t\tchclif_reject( fd, 0 );\n\t\treturn 1;\n\t}\n"),
    # #963: arrastar na seleção do login grava a ordem dos personagens (#MG_ORDEM$ da principal) em vez de trocar char_num;
    # depois da checagem de limite do `from` (a resposta lê sd.char_moves[from]), antes das regras do char_move do rAthena.
    ('grupo_contas::mover_vaga(',
     "\t// Have we changed too often or is it disabled?\n",
     "\t{ // Midgard: ordem dos personagens arrastando na seleção (#963)\n"
     "\t\tconst bool midgard_ok = grupo_contas::mover_vaga( sd, from, to );\n"
     "\t\tchclif_moveCharSlotReply( fd, sd, from, midgard_ok ? 0 : 1 );\n"
     "\t\tif( midgard_ok )\n\t\t\tchclif_mmo_char_send( fd, sd );\n"
     "\t\treturn true;\n\t}\n\n"
     "\t// Have we changed too often or is it disabled?\n"),
])
# Party (#1741). A conta de um membro muda com a troca de líder: a party em memória acompanha. E uma party sem nenhum personagem no banco
# não prende o nome: quem cria com o mesmo nome a apaga (elas sobravam da perda acima, e o grupo ficava sem party).
path = char / 'int_party.cpp'
text = path.read_text(encoding='utf-8')
if 'int_party_midgard_conta(' not in text:
    old = '''//Party setting change request
int32 mapif_parse_PartyChangeOption('''
    create = '''	std::shared_ptr<struct party_data> p = search_partyname( name );

	if( p != nullptr ){
		mapif_party_created('''
    head = 'int32 mapif_parse_CreateParty(int32 fd, char *name, int32 item, int32 item2, struct party_member *leader)\n{\n'
    for a in (old, create, head):
        if text.count(a) != 1:
            sys.exit(f'apply-grupo-char: âncora não encontrada ou repetida em int_party.cpp: {a!r}')
    text = text.replace(create, create.replace('\n\n\tif(', '''

	if( p != nullptr && midgard_party_vazia( p->party.party_id ) ){ // Midgard: party sem ninguém não prende o nome (#1741)
		ShowInfo( "grupo: party vazia %d (%s) apagada: o nome vai para a nova.\\n", p->party.party_id, p->party.name );
		inter_party_tosql( &p->party, PS_BREAK, 0 );
		p = nullptr;
	}

	if(''', 1), 1)
    text = text.replace(head, '''/// Midgard (#1741): nenhum personagem do banco é desta party. Na dúvida (erro no banco), não.
static bool midgard_party_vazia( int32 party_id ){
	bool vazia = false;
	char* d = nullptr;

	if( SQL_ERROR == Sql_Query( sql_handle, "SELECT COUNT(*) FROM `%s` WHERE `party_id`='%d'", schema_config.char_db, party_id ) )
		Sql_ShowDebug( sql_handle );
	else if( SQL_SUCCESS == Sql_NextRow( sql_handle ) ){
		Sql_GetData( sql_handle, 0, &d, nullptr );
		vazia = d != nullptr && atoi( d ) == 0;
	}
	Sql_FreeResult( sql_handle );
	return vazia;
}

/// Midgard (#1741): o personagem mudou de conta de login (grupo_contas.hpp).
void int_party_midgard_conta( uint32 char_id, uint32 account_id ){
	for( const auto& pair : party_db )
		for( struct party_member& m : pair.second->party.member )
			if( m.account_id != 0 && m.char_id == char_id )
				m.account_id = account_id;
}

''' + head, 1)
    path.write_text(text, encoding='utf-8', newline='\n')
print('grupo: variaveis # e Kafra das contas ligadas na conta principal; selecao com todos os personagens (char-server)')
