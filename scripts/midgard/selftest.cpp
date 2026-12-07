// Só entra no build de teste (build-test.sh); nunca no servidor do jogo.
// Recicla itens de um personagem falso e confere mochila, saldos e recusas. Chamado por `@midgard selftest`.
#include <cstring>
#include <string>

#include <common/db.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../pc.hpp"
#include "../script.hpp"
#include "midgard.hpp"
#include "recycling.hpp"

namespace {

map_session_data* sd;

void put(int32 i, t_itemid id, int32 amount, uint64 uid) {
	item& it = sd->inventory.u.items_inventory[i];
	it = {};
	it.nameid = id;
	it.amount = static_cast<int16>(amount);
	it.identify = 1;
	it.unique_id = uid;
	sd->inventory_data[i] = itemdb_search(id);
}
void cmd(const std::string& s) { midgard::recycling_ui(0, sd, s.c_str()); }
std::string token(int n) { return std::to_string(n) + "x" + std::to_string(gettick() % 100000); }
int64 reg(const char* n) { return pc_readaccountreg(sd, reference_uid(add_str(n), 0)); }
void check(const char* what, bool ok) { ShowInfo("MGT reciclagem %s: %s\n", what, ok ? "OK" : "FALHA"); }
int32 left() {
	int32 n = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		n += sd->inventory.u.items_inventory[i].amount;
	return n;
}

}  // namespace

void midgard_selftest() {
	sd = new map_session_data();
	sd->status.account_id = 2000001;
	sd->status.char_id = 150999;
	sd->vars_ok = true;
	sd->regs.vars = i64db_alloc(DB_OPT_BASE);
	Sql_QueryStr(mmysql_handle, "INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`origin_ref`,`detail`,`created_at`) VALUES"
		" (901,1201,'mob_drop',1002,'',NOW()),(902,1201,'npc_shop',0,'',NOW()),(903,1201,'script',55003,'item',NOW()),"
		"(904,1201,'script',0,'mercado_ctrl',NOW()),(905,1201,'script',0,'AffixForge_Drops',NOW())");
	mapreg_setreg(reference_uid(add_str("$@ICUI_tier"), 4001), 1);
	mapreg_setreg(reference_uid(add_str("$@ICUI_tier"), 4047), 3);
	for (int32 i = 0; i < 5; ++i)
		put(i, 1201, 1, 901 + i);          // drop, loja, chest, Mercado, Affix Forge
	put(5, 1201, 1, 999);                  // origem desconhecida
	put(6, 1201, 1, 998); sd->inventory.u.items_inventory[6].favorite = 1;
	put(7, 1201, 1, 997); sd->inventory.u.items_inventory[7].refine = 7;
	put(8, 1201, 1, 996); sd->inventory.u.items_inventory[8].card[0] = 4001;
	put(9, 4001, 12, 0);
	put(10, 4047, 1, 0);
	put(11, 501, 50, 0);                   // poção: ignorada
	sd->inventory.u.items_inventory[0].option[0].id = 1;
	sd->inventory.u.items_inventory[0].option[0].value = 5;
	const int32 all = left();
	int32 n = 0;

	// `list` e `token` no mesmo milissegundo quase sempre; a janela lê o token da resposta.
	auto fresh = [&n]() { std::string t; t_tick a; do { a = gettick(); cmd("1 list"); ++n; t = token(n); } while (gettick() != a); return t; };
	std::string t = fresh();
	cmd("2 sel " + t + " 1");
	cmd("3 go " + t + " 1 1 0");
	check("item de loja recusado", left() == all);
	t = fresh();
	cmd("4 sel " + t + " 9:13");
	cmd("5 go " + t + " 1 0 13");
	check("quantidade maior que a pilha recusada", left() == all && reg("#MG_CARD") == 0);
	t = fresh();
	cmd("6 sel " + t + " 0,2");
	cmd("7 go " + t + " 2 99 0");
	check("previa diferente recusada", left() == all && reg("#MG_DUST") == 0);
	t = fresh();
	cmd("8 sel " + t + " 0,2");
	sd->inventory.u.items_inventory[2].refine = 1;
	cmd("9 go " + t + " 2 2 0");
	check("item alterado recusa o lote inteiro", left() == all && reg("#MG_DUST") == 0);
	sd->state.trading = 1;
	t = fresh();
	cmd("10 sel " + t + " 0");
	cmd("11 go " + t + " 1 1 0");
	sd->state.trading = 0;
	check("durante troca recusado", left() == all);
	t = fresh();
	cmd("12 sel " + t + " 0,2,4");
	cmd("13 sel " + t + " 5,9:2,10");
	cmd("14 go " + t + " 6 4 17");
	check("lote valido", left() == all - 7 && reg("#MG_DUST") == 4 && reg("#MG_CARD") == 17 && sd->inventory.u.items_inventory[9].amount == 10);
	cmd("15 go " + t + " 6 4 17");
	check("repetir nao paga de novo", left() == all - 7 && reg("#MG_DUST") == 4 && reg("#MG_CARD") == 17);
	t = fresh();
	cmd("16 sel " + t + " 9:1");
	cmd("17 go " + t + " 1 0 1");
	check("segundo lote (salvamento agrupado)", reg("#MG_CARD") == 18);

	// ---- automática (DEC-10). Faca 1201 é vendida em loja (chance -1 ou alta); o drop é simulado pelo recycling_born.
	auto born = [](int32 i, const char* origin, const char* detail = "") { midgard::recycling_born(sd, sd->inventory.u.items_inventory[i], origin, 0, detail); };
	auto autolist = [&n](int32 want) { std::string t; t_tick a; do { a = gettick(); cmd("30 auto list"); ++n; t = "a" + token(n); } while (gettick() != a); ShowInfo("MGT esperado %d item(ns) na lista acima\n", want); return t; };
	itemdb_search(1201)->maxchance = 1000;
	itemdb_search(1202)->maxchance = 5;
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	put(0, 1201, 1, 2001);
	born(0, "mob_drop");
	autolist(0);                            // desligada
	cmd("31 auto set 1 99 1");
	autolist(0);                            // caiu antes de ligar
	put(1, 1201, 1, 2002); born(1, "mob_drop");
	put(2, 1201, 1, 2003); born(2, "npc_shop");
	put(3, 1201, 1, 2004); born(3, "mvp");
	put(4, 1202, 1, 2005); born(4, "mob_drop");                                                    // raro
	put(5, 1201, 1, 2006); sd->inventory.u.items_inventory[5].option[0].id = 1; born(5, "script", "AffixForge_Drops");
	sd->inventory.u.items_inventory[5].option[0].id = 0;                                            // afixo extraído depois
	put(6, 1201, 1, 2007); born(6, "mob_drop"); sd->inventory.u.items_inventory[6].refine = 1;     // mexido depois
	put(7, 1201, 1, 2008); born(7, "mob_drop"); put(7, 1201, 1, 2009);                             // outro item igual no lugar
	t = autolist(1);
	sd->inventory.u.items_inventory[6].refine = 0;                                                  // voltou: continua fora
	t = autolist(1);
	const int64 dust = reg("#MG_DUST");
	cmd("32 sel " + t + " 1");
	cmd("33 go " + t + " 1 1 0");
	check("automatica recicla so o drop intacto", sd->inventory.u.items_inventory[1].nameid == 0 && left() == 7 && reg("#MG_DUST") == dust + 1);
	put(8, 1201, 1, 2010); born(8, "mob_drop");
	t = autolist(1);
	put(8, 1201, 1, 2011);
	cmd("34 sel " + t + " 8");
	cmd("35 go " + t + " 1 1 0");
	check("automatica recusa unique_id trocado", sd->inventory.u.items_inventory[8].unique_id == 2011);
	put(8, 1201, 1, 2012); born(8, "mob_drop");
	cmd("36 auto keep 1201 1");
	autolist(0);
	cmd("37 auto keep 1201 0");
	autolist(0);                            // liberar vale só para os próximos
	put(9, 4001, 12, 0);                    // álbum tem 4, faltam 6; mantém 1
	autolist(0);                            // sacadas do armazém: não são drop
	midgard::recycling_moved(*sd, 3, sd->inventory.u.items_inventory[9], true);
	t = autolist(1);                        // 3 caídas
	midgard::recycling_moved(*sd, -2, sd->inventory.u.items_inventory[9], false);
	t = autolist(1);                        // sobra 1
	cmd("38 sel " + t + " 9:1");
	cmd("39 go " + t + " 1 0 1");
	check("automatica de cartas", sd->inventory.u.items_inventory[9].amount == 11);
	autolist(0);
	midgard::flush_events();
	cmd("40 auto get");
}
