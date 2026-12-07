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
#include "../pc_groups.hpp"
#include "../script.hpp"
#include "cards.hpp"
#include "forge.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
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
std::string token() {
	const size_t i = midgard::ui_last_reply.find("\"token\":\"") + 9;
	return midgard::ui_last_reply.substr(i, midgard::ui_last_reply.find('"', i) - i);
}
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
	sd->status.base_level = 242;
	sd->group = player_group_db.find(0);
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

	auto fresh = []() { cmd("1 list"); return token(); };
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
	auto autolist = [](const char* want) { cmd("30 auto list"); ShowInfo("MGT esperado acima: %s\n", want); return token(); };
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

	// ---- Oficina de Cartas (DEC-12)
	auto ui = [](const std::string& s) { midgard::cards_ui(0, sd, s.c_str()); };
	const int64 essence = reference_uid(add_str("#MG_CARD"), 0);
	midgard::set_config_int("cards", "enabled", 1, "teste");
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	sd->weight = 10000;  // o personagem falso nao soma o peso do put()
	sd->max_weight = 100000;
	sd->status.inventory_slots = 100;
	t_itemid knife = 0, armor = 0, sword_card = 4004;  // arma e armadura com vagas; carta de arma (Drops)
	for (const auto& [id, data] : item_db) {
		if (knife == 0 && data->type == IT_WEAPON && data->slots == 3)
			knife = id;
		if (armor == 0 && data->type == IT_ARMOR && data->slots == 1 && data->equip == EQP_ARMOR)
			armor = id;
	}
	put(0, knife, 1, 5001);
	put(1, knife, 1, 5002);
	put(2, armor, 1, 5003);
	put(3, sword_card, 2, 0);
	sd->inventory.u.items_inventory[0].card[3] = 59901;  // Selo além das vagas
	const std::string a = "5001 " + std::to_string(knife), b = "5002 " + std::to_string(knife), ar = "5003 " + std::to_string(armor), c = std::to_string(sword_card);
	auto cards = [](int32 i, int32 k) { return sd->inventory.u.items_inventory[i].card[k]; };
	auto have = [&]() { int32 q = 0; for (int32 i = 0; i < MAX_INVENTORY; ++i) if (sd->inventory.u.items_inventory[i].nameid == sword_card) q += sd->inventory.u.items_inventory[i].amount; return q; };
	pc_setaccountreg(sd, essence, 7);
	ui("50 list");
	ui("51 ins " + ar + " 0.0.0.0 0 " + c);
	check("cartas: nao encaixa na armadura", cards(2, 0) == 0 && have() == 2);
	ui("52 ins " + a + " 0.0.0.59901 3 " + c);
	check("cartas: vaga do Selo recusada", cards(0, 3) == 59901 && have() == 2);
	ui("53 ins " + a + " 0.0.0.59901 0 " + c);
	check("cartas: insere", cards(0, 0) == sword_card && cards(0, 3) == 59901 && have() == 1);
	ui("54 ins " + a + " 0.0.0.59901 0 " + c);
	check("cartas: repetir nao insere de novo", have() == 1);
	ui("55 ins " + a + " " + c + ".0.0.59901 1 " + c);
	ui("56 rem " + a + " " + c + "." + c + ".0.59901 8 3");
	check("cartas: nao remove o Selo", cards(0, 3) == 59901 && pc_readaccountreg(sd, essence) == 7);
	ui("57 rem " + a + " " + c + "." + c + ".0.59901 1 0");
	check("cartas: preco diferente recusado", cards(0, 0) == sword_card && pc_readaccountreg(sd, essence) == 7);
	ui("58 mov " + a + " " + c + "." + c + ".0.59901 1 3 " + ar + " 0.0.0.0 0");
	check("cartas: transferencia que nao encaixa nao cobra", cards(0, 1) == sword_card && pc_readaccountreg(sd, essence) == 7);
	ui("59 mov " + a + " " + c + "." + c + ".0.59901 1 3 " + b + " 0.0.0.0 2");
	check("cartas: transfere", cards(0, 1) == 0 && cards(1, 2) == sword_card && pc_readaccountreg(sd, essence) == 4 && have() == 0);
	ui("60 rem " + a + " " + c + ".0.0.59901 1 3");
	ui("61 rem " + a + " " + c + ".0.0.59901 1 3");
	check("cartas: remove uma vez so", cards(0, 0) == 0 && pc_readaccountreg(sd, essence) == 1 && have() == 1);
	ui("62 rem " + b + " 0.0." + c + ".0 4 3");
	check("cartas: sem essencia recusado", cards(1, 2) == sword_card && pc_readaccountreg(sd, essence) == 1 && have() == 1);

	// ---- Forja (DEC-13)
	auto forge = [](const std::string& s) { midgard::forge_ui(0, sd, s.c_str()); };
	const int64 dust_var = reference_uid(add_str("#MG_DUST"), 0);
	midgard::set_config_int("refine", "enabled", 1, "teste");
	midgard::set_config_int("refine", "base_5", 0, "teste");
	midgard::set_config_int("refine", "inc_5", 100, "teste");
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	put(0, 1201, 1, 6001);                 // Knife: arma nv 1, Phracon 1010
	put(1, 1010, 4, 0);
	item& blade = sd->inventory.u.items_inventory[0];
	blade.refine = 3;
	blade.card[0] = 4004;
	blade.option[0].id = 1;
	sd->status.zeny = 1000000;
	pc_setaccountreg(sd, dust_var, 11);
	auto ores = []() { return static_cast<int32>(sd->inventory.u.items_inventory[1].amount); };
	forge("70 list");
	forge("71 try 6001 1201 3 0 1000 0 50 1");
	check("forja: +4 garantido, sem dust", blade.refine == 4 && ores() == 3 && pc_readaccountreg(sd, dust_var) == 11 && sd->status.zeny < 1000000);
	const int32 zeny = sd->status.zeny;
	forge("72 try 6001 1201 3 0 1000 0 50 1");
	check("forja: pedido repetido nao cobra", blade.refine == 4 && ores() == 3 && sd->status.zeny == zeny);
	forge("73 try 6001 1201 4 0 1000 5 50 1");
	check("forja: chance inventada recusada", blade.refine == 4 && ores() == 3 && sd->status.zeny == zeny);
	forge("74 try 6001 1201 4 0 0 5 50 1");
	check("forja: falha cobra e preserva o item", blade.refine == 4 && blade.card[0] == 4004 && blade.option[0].id == 1 && ores() == 2 && pc_readaccountreg(sd, dust_var) == 6);
	forge("75 try 6001 1201 4 0 0 5 50 1");
	check("forja: contador antigo recusado", ores() == 2 && pc_readaccountreg(sd, dust_var) == 6);
	forge("76 list");
	forge("77 try 6001 1201 4 1 1000 5 50 1");
	check("forja: garantia apos a falha", blade.refine == 5 && blade.card[0] == 4004 && blade.option[0].id == 1 && ores() == 1 && pc_readaccountreg(sd, dust_var) == 1);
	forge("78 try 6001 1201 5 0 1000 5 50 1");
	check("forja: sem dust recusado", blade.refine == 5 && ores() == 1 && pc_readaccountreg(sd, dust_var) == 1);
	blade.refine = 20;
	forge("79 list");
	// Faixas: um item por faixa e um shadow, todos em +9 (alvo +10, base 20%).
	const int32 low[6] = { 1, 31, 61, 100, 151, 200 }, high[6] = { 30, 60, 99, 150, 199, 999 };
	for (int32 k = 0; k < 7; ++k)
		for (const auto& [id, data] : item_db)
			if (!data->flag.no_refine && !(data->equip & EQP_COSTUME) && (k == 6 ? data->type == IT_SHADOWGEAR : data->type == IT_WEAPON && data->elv >= low[k] && data->elv <= high[k])) {
				put(k, id, 1, 6100 + k);
				sd->inventory.u.items_inventory[k].refine = 9;
				break;
			}
	forge("80 list");

	// ---- Forja: admin e fontes
	forge("81 cfgset tier_1=500");
	check("forja: jogador comum nao configura", midgard::config_int("refine", "tier_1", 0) == 0);
	sd->group = player_group_db.find(99);
	forge("82 cfgset tier_1=200,tore_1=2,xx_1=3");
	check("forja: chave desconhecida nao salva nada", midgard::config_int("refine", "tore_1", 0) == 0);
	forge("83 cfgset tier_1=0");
	forge("84 cfgset tier_1=200,tore_1=2,tzeny_1=300,tdust_1=250,ore_10=3");
	check("forja: salva por faixa", midgard::config_int("refine", "tier_1", 0) == 200 && midgard::config_int("refine", "tdust_1", 0) == 250);
	for (int32 i = 1; i < 12; ++i)
		put(i, 0, 0, 0);
	forge("85 list");                      // T1 +10: chance 400, 6 minerios, zeny 3x, dust 25
	const uint64 uid = sd->inventory.u.items_inventory[0].unique_id;
	const t_itemid who = sd->inventory.u.items_inventory[0].nameid;
	put(1, 984, 7, 0);
	pc_setaccountreg(sd, dust_var, 25);
	forge("86 try " + std::to_string(uid) + " " + std::to_string(who) + " 9 0 400 25 15000 6");
	check("forja: cobra a quantidade configurada", sd->inventory.u.items_inventory[1].amount == 1 && pc_readaccountreg(sd, dust_var) == 0);
	forge("87 src 1000322");
	forge("88 src 984");
	forge("88 src 985");
	forge("88 src 6223");
	forge("88 src 6224");
	forge("89 cfg");
	forge("90 go prontera");
	forge("91 go naoexiste");
	forge("92 npc 12");

	// ---- Grade (DEC-14): arco nv 5 gradável (700024), joia D = 1000325
	for (int32 i = 0; i < 12; ++i)
		put(i, 0, 0, 0);
	put(0, 700024, 1, 7001);
	put(1, 1000325, 3, 0);
	item& bow = sd->inventory.u.items_inventory[0];
	bow.refine = 8;
	bow.card[0] = 4399;
	bow.card[3] = 59901;
	bow.option[0].id = 1;
	sd->status.zeny = 100000000;
	pc_setaccountreg(sd, dust_var, 250);
	midgard::set_config_int("refine", "gbase_1", 0, "teste");
	midgard::set_config_int("refine", "ginc_1", 100, "teste");
	auto jewels = []() { return static_cast<int32>(sd->inventory.u.items_inventory[1].amount); };
	forge("100 list");
	forge("101 gtry 7001 700024 8 0 0 100 500000 1 0");
	check("grade: refino baixo recusado", jewels() == 3 && sd->status.zeny == 100000000);
	bow.refine = 11;
	forge("102 gtry 7001 700024 11 0 0 100 500000 1 0");
	check("grade: falha preserva tudo e cobra", bow.enchantgrade == 0 && bow.refine == 11 && bow.card[0] == 4399 && jewels() == 2 && pc_readaccountreg(sd, dust_var) == 150);
	forge("103 gtry 7001 700024 11 0 0 100 500000 1 0");
	check("grade: pedido repetido nao cobra", jewels() == 2 && pc_readaccountreg(sd, dust_var) == 150);
	forge("104 gtry 7001 700024 11 1 1000 100 500000 1 0");
	check("grade: sobe, zera o refino e mantem cartas, Selo e afixo", bow.enchantgrade == 1 && bow.refine == 0 && bow.card[0] == 4399 && bow.card[3] == 59901 && bow.option[0].id == 1 && jewels() == 1);
	forge("105 list");
	put(2, 1201, 1, 7002);
	sd->inventory.u.items_inventory[2].refine = 15;
	forge("106 gtry 7002 1201 15 0 600 100 500000 1 0");
	check("grade: item comum recusado", sd->inventory.u.items_inventory[2].enchantgrade == 0 && jewels() == 1);
}
