// Só entra no build de teste (build-test.sh); nunca no servidor do jogo.
// Recicla itens de um personagem falso e confere mochila, saldos e recusas. Chamado por `@midgard selftest`.
#include <cstring>
#include <string>

#include <common/db.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../cashshop.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mod_store.hpp"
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

	// ---- automática por regras (DEC-10)
	auto autolist = [&n](const char* want) { std::string t; t_tick a; do { a = gettick(); cmd("30 auto list"); ++n; t = "a" + token(n); } while (gettick() != a); ShowInfo("MGT esperado acima: %s\n", want); return t; };
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	Sql_QueryStr(mmysql_handle, "INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`origin_ref`,`detail`,`created_at`) VALUES"
		" (2001,1201,'mob_drop',1002,'',NOW()),(2002,1201,'npc_shop',0,'',NOW()),(2003,1201,'mob_drop',1002,'',NOW()),(2004,1201,'mob_drop',1002,'',NOW()),"
		"(2005,1201,'mob_drop',1002,'',NOW()),(2006,1202,'mob_drop',1002,'',NOW()),(2010,1201,'mob_drop',1002,'',NOW()),(2011,1201,'mob_drop',1002,'',NOW())");
	for (int32 i = 1; i <= 5; ++i)
		put(i, 1201, 1, 2000 + i);                                   // 1 ok, 2 loja
	sd->inventory.u.items_inventory[3].option[0].id = 1;              // com afixo
	sd->inventory.u.items_inventory[4].refine = 1;                    // refinado
	midgard::item_touched(2005);                                       // passou pela Oficina
	put(6, 1202, 1, 2006);                                             // sem regra
	put(9, 4001, 12, 0);                                               // álbum tem 4, faltam 6
	cmd("31 auto set 1201 0 2 1 0 1");
	autolist("vazio (desligada)");
	cmd("32 auto on 1");
	t = autolist("so o 1");
	const int64 dust = reg("#MG_DUST");
	cmd("33 sel " + t + " 1");
	cmd("34 go " + t + " 1 1 0");
	check("automatica recicla pela regra", sd->inventory.u.items_inventory[1].nameid == 0 && left() == 17 && reg("#MG_DUST") == dust + 1);
	cmd("35 auto set 1201 3 2 1 1 2");
	autolist("so o 3 (regra aceita afixos)");
	put(8, 1201, 1, 2010);
	t = autolist("3 e 8");
	put(8, 1201, 1, 2011);
	cmd("36 sel " + t + " 8");
	cmd("37 go " + t + " 1 1 0");
	check("automatica recusa unique_id trocado", sd->inventory.u.items_inventory[8].unique_id == 2011);
	cmd("38 auto set 1201 0 0 0 1 2");
	autolist("vazio (pausada)");
	cmd("39 auto set 501 0 0 1 0 2");
	cmd("40 auto set 4001 5 1 1 0 2");
	t = autolist("carta 9, ate 6");
	cmd("41 sel " + t + " 9:5");
	cmd("42 go " + t + " 1 0 5");
	check("automatica de cartas", sd->inventory.u.items_inventory[9].amount == 7);
	mod_store::s_target target;
	std::string error;
	mod_store::s_value value;
	value.is_string = true;
	value.text = "0:0:0";
	check("regra do Auto Sell criada", mod_store::target("auto-sell", mod_store::SCOPE_CHAR, sd, target, error) && mod_store::set(target, "autosell.rule.4001", value, error));
	autolist("vazio (Auto Sell tem regra, mesmo pausada)");
	// Conteúdo de caixa: vale se a caixa não se compra em NPC nem no Cash Shop.
	t_itemid sold = 0;
	for (const auto& tab : cash_shop_db)
		for (const auto& c : tab.second->items)
			if (sold == 0 && itemdb_search(c->nameid)->maxchance != -1)
				sold = c->nameid;
	itemdb_search(12107)->maxchance = -1;
	Sql_QueryStr(mmysql_handle, ("INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`origin_ref`,`detail`,`created_at`) VALUES"
		" (3001,1201,'script',12623,'item',NOW()),(3002,1201,'script',12107,'item',NOW()),(3003,1201,'script'," + std::to_string(sold) + ",'item',NOW())").c_str());
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	for (int32 i = 1; i <= 3; ++i)
		put(i, 1201, 1, 3000 + i);
	put(4, 1201, 1, 2005);
	cmd("42 auto set 1201 0 0 1 0 2");
	ShowInfo("MGT caixa do Cash Shop usada no teste: %u\n", sold);
	autolist("so o 1 (caixa 12623); 2 = caixa de NPC, 3 = Cash Shop; touched = 4");
	cmd("43 auto del 1201");
	cmd("44 auto get");
}
