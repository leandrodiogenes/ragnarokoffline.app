"""picklog gravada em lotes (#772).

    python apply-picklog-lote.py <checkout-do-rathena>

O rAthena grava o historico de itens com INSERT DELAYED, que so existe em MyISAM: numa queda do PC a tabela
fica corrompida e derruba o backup. Em InnoDB o DELAYED da erro 1616 e o registro se perde, e um INSERT por
linha custaria ~2 ms na thread do jogo. Aqui as linhas vao para a memoria e saem num INSERT so a cada 2 s
(ou 2000 linhas), e no desligamento. Serve para os dois motores; a tabela vira InnoDB a parte.

- a hora e a do evento (FROM_UNIXTIME), nao a da gravacao;
- banco fora: as linhas ficam na memoria e tentam de novo (teto de 50 mil);
- lote recusado: grava linha a linha e mostra no log so a que falhou.

Idempotente; falha alto se o trecho do rAthena mudar.
"""
from pathlib import Path
import sys

src = Path(sys.argv[1]) / 'src/map'

BUFFER = r'''
/// picklog em lotes (#772): ver scripts/apply-picklog-lote.py
static std::vector<std::string> pick_rows;
static const size_t PICK_FLUSH_ROWS = 2000;
static const size_t PICK_MAX_ROWS = 50000;

static std::string pick_columns()
{
	std::string sql = std::string("INSERT INTO `") + log_config.log_pick
		+ "` (`time`, `char_id`, `type`, `nameid`, `amount`, `refine`, `map`, `unique_id`, `bound`, `enchantgrade`";
	for (int32 i = 0; i < MAX_SLOTS; ++i)
		sql += ", `card" + std::to_string(i) + "`";
	for (int32 i = 0; i < MAX_ITEM_RDM_OPT; ++i) {
		const std::string n = std::to_string(i);
		sql += ", `option_id" + n + "`, `option_val" + n + "`, `option_parm" + n + "`";
	}
	return sql + ") VALUES ";
}

/// Grava o que esta na memoria. Chamada pelo timer, com o lote cheio e antes de fechar o banco.
void log_pick_flush()
{
	if (pick_rows.empty() || logmysql_handle == nullptr)
		return;

	const std::string head = pick_columns();
	size_t done = 0;
	while (done < pick_rows.size()) {
		const size_t end = std::min(pick_rows.size(), done + PICK_FLUSH_ROWS);
		std::string sql = head;
		for (size_t i = done; i < end; ++i) {
			if (i > done)
				sql += ',';
			sql += pick_rows[i];
		}
		if (SQL_SUCCESS != Sql_QueryStr(logmysql_handle, sql.c_str())) {
			if (SQL_SUCCESS != Sql_Ping(logmysql_handle))
				break; // sem banco: tenta de novo no proximo timer
			for (size_t i = done; i < end; ++i) {
				if (SQL_SUCCESS != Sql_QueryStr(logmysql_handle, (head + pick_rows[i]).c_str()))
					Sql_ShowDebug(logmysql_handle);
			}
		}
		done = end;
	}
	pick_rows.erase(pick_rows.begin(), pick_rows.begin() + done);

	if (pick_rows.size() > PICK_MAX_ROWS) {
		const size_t lost = pick_rows.size() - PICK_MAX_ROWS;
		ShowError("log_pick: banco fora, %d linhas antigas do historico descartadas.\n", static_cast<int32>(lost));
		pick_rows.erase(pick_rows.begin(), pick_rows.begin() + lost);
	}
}

static TIMER_FUNC(log_pick_timer)
{
	log_pick_flush();
	return 0;
}

static void log_pick_queue(const char* row)
{
	static bool started = false;
	if (!started) {
		started = true;
		add_timer_func_list(log_pick_timer, "log_pick_timer");
		add_timer_interval(gettick() + 2000, log_pick_timer, 0, 0, 2000);
	}
	pick_rows.emplace_back(row);
	if (pick_rows.size() % PICK_FLUSH_ROWS == 0)
		log_pick_flush();
}

'''

SIGN = '/// logs item transactions (generic)\nvoid log_pick( int32 id,'
OLD_HEAD = '''		int32 i;
		SqlStmt stmt{ *logmysql_handle };
		StringBuf buf;
		StringBuf_Init(&buf);

		StringBuf_Printf(&buf, "%s INTO `%s` (`time`, `char_id`, `type`, `nameid`, `amount`, `refine`, `map`, `unique_id`, `bound`, `enchantgrade`", LOG_QUERY, log_config.log_pick);
		for (i = 0; i < MAX_SLOTS; ++i)
			StringBuf_Printf(&buf, ", `card%d`", i);
		for (i = 0; i < MAX_ITEM_RDM_OPT; ++i) {
			StringBuf_Printf(&buf, ", `option_id%d`", i);
			StringBuf_Printf(&buf, ", `option_val%d`", i);
			StringBuf_Printf(&buf, ", `option_parm%d`", i);
		}
		StringBuf_Printf(&buf, ") VALUES(NOW(),'%u','%c','%u','%d','%d','%s','%" PRIu64 "','%d','%d'",
			id, log_picktype2char(type),'''
NEW_HEAD = '''		int32 i;
		StringBuf buf;
		StringBuf_Init(&buf);

		// #772: vai para o lote (log_pick_flush), com a hora de agora
		StringBuf_Printf(&buf, "(FROM_UNIXTIME(%" PRIu64 "),'%u','%c','%u','%d','%d','%s','%" PRIu64 "','%d','%d'",
			static_cast<uint64>(time(nullptr)), id, log_picktype2char(type),'''
OLD_RUN = '''		if (SQL_SUCCESS != stmt.PrepareStr(StringBuf_Value(&buf)) || SQL_SUCCESS != stmt.Execute())
			SqlStmt_ShowDebug(stmt);
	}
	else
	{
		char timestring[255];
		time_t curtime;
		FILE* logfp;

		if( ( logfp = fopen(log_config.log_pick, "a") )'''
NEW_RUN = OLD_RUN.replace('''		if (SQL_SUCCESS != stmt.PrepareStr(StringBuf_Value(&buf)) || SQL_SUCCESS != stmt.Execute())
			SqlStmt_ShowDebug(stmt);
''', '''		log_pick_queue(StringBuf_Value(&buf));
''')
CLOSE = '\tif (log_config.sql_logs)\n\t{\n\t\tShowStatus("Close Log DB Connection....\\n");\n'

PATCHES = {
    'log.cpp': [
        ('includes', '#include <cstdlib>\n\n#include <common/cbasetypes.hpp>\n',
         '#include <algorithm> // #772\n#include <cstdlib>\n#include <ctime>\n#include <string>\n#include <vector>\n\n#include <common/cbasetypes.hpp>\n'),
        ('timer', '#include <common/strlib.hpp>\n\n#include "battle.hpp"\n',
         '#include <common/strlib.hpp>\n#include <common/timer.hpp> // #772\n\n#include "battle.hpp"\n'),
        ('buffer', SIGN, BUFFER.lstrip('\n') + SIGN),
        ('montagem', OLD_HEAD, NEW_HEAD),
        ('gravacao', OLD_RUN, NEW_RUN),
    ],
    'map.cpp': [
        ('desligamento', CLOSE, CLOSE + '\t\tlog_pick_flush(); // #772: o que falta da picklog\n'),
        ('declaracao', '\nint32 map_sql_close(void)\n', '\nvoid log_pick_flush(); // #772, log.cpp\nint32 map_sql_close(void)\n'),
    ],
}

ready = {}
for name, patches in PATCHES.items():
    path = src / name
    text = original = path.read_text(encoding='utf-8')
    for label, old, new in patches:
        if text.count(new) == 1:
            continue
        if text.count(old) != 1:
            sys.exit(f'{name}: trecho "{label}" achado {text.count(old)}x, esperado 1x (o rAthena mudou?)')
        text = text.replace(old, new)
    if text != original:
        ready[path] = text
for path, text in ready.items():
    path.write_text(text, encoding='utf-8', newline='\n')
print('picklog em lotes (#772): ' + (', '.join(p.name for p in ready) if ready else 'ja estava'))
