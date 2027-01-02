// Só entra no build de teste (build-test.sh); nunca no servidor do jogo.
// Recicla itens de um personagem falso e confere mochila, saldos e recusas. Chamado por `@midgard selftest`.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <memory>
#include <chrono>
#include <map>
#include <set>
#include <vector>
#include <fstream>
#include <common/malloc.hpp>
#include <common/socket.hpp>
extern ParseFunc default_func_parse;   // socket.cpp: o clif_parse do map-server
#include <iterator>
#include <dlfcn.h>
#include <sys/stat.h>
#include <unistd.h>
#include <sstream>
#include <string>
#include <unordered_map>

#include <common/db.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../cashshop.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../mod_store.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../quest.hpp"
#include "../pc_groups.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../autocaca/autocaca.hpp"
#include "../autocaca/autocaca_nav.hpp"
#include "../autocaca/autoitens.hpp"
#include "../inventario/casas.hpp"
#include "tudo.hpp"
#include "../inventario/lote.hpp"
#include "../packets.hpp"
#include "../storage.hpp"
#include "abates.hpp"
#include "affix_rule.hpp"
#include "../party.hpp"
#include "album.hpp"
#include "bossnia.hpp"
#include "atlas.hpp"
#include "viagem.hpp"
#include "chefes.hpp"
#include "arsenal.hpp"
#include "bestiary.hpp"
#include "caixa.hpp"
#include "cards.hpp"
#include "attributes.hpp"
#include "client_data.hpp"
#include "compendium.hpp"
#include "alquimia.hpp"
#include "banco.hpp"
#include "armario.hpp"
#include "alquimia_receitas.hpp"
#include "cozinha.hpp"
#include "ferreiro.hpp"
#include "ferreiro_dados.hpp"
#include "tecelao.hpp"
#include "tecelao_dados.hpp"
#include "encantador.hpp"
#include "encantador_dados.hpp"
#include "cozinha_receitas.hpp"
#include "craft.hpp"
#include "efeitos.hpp"
#include "mesa.hpp"
#include "stock.hpp"
#include "forge.hpp"
#include "grupo.hpp"
#include "grupo_extra.hpp"
#include "grupo_interno.hpp"
#include "lounge.hpp"
#include "morador.hpp"
#include "prosa.hpp"
#include "missao.hpp"
#include "legacy.hpp"
#include "name_change.hpp"
#include "caixas.hpp"
#include "caixas_jogo.hpp"
#include "mercado.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "powers.hpp"
#include "../instance.hpp"
#include "quest_guide.hpp"
#include "dungeon.hpp"
#include "dungeon_dados.hpp"
#include "dungeon_baralho_dados.hpp"
#include "dungeon_motor.hpp"
#include "dungeon_premio.hpp"
#include "dungeon_premio_dados.hpp"
#include "dungeon_proprias.hpp"
#include "dungeon_rank.hpp"
#include "affix_ceiling.hpp"
#include "item_guard.hpp"
#include "lootfiltro.hpp"
#include "itemedit.hpp"
#include "mobedit.hpp"
#include "mobluta.hpp"
#include "mobnovo.hpp"
#include "mapmobs.hpp"
#include "npcedit.hpp"
#include "npcmigra.hpp"
#include "npcpecas.hpp"
#include "oficio_npc.hpp"
#include "npcvida.hpp"
#include "treino.hpp"
#include "dpsmeter.hpp"
#include "skill_builds.hpp"
#include "recycling.hpp"

extern std::unordered_map<uint32, std::shared_ptr<s_item_drop_list>> mob_delayed_drops;   // mob.cpp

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

/// Laboratório das Provações (#1570): a classe de verdade, com a árvore inteira, as peças da própria Provação e o Auto Caça de verdade (o que o "Sugerir pela classe" monta),
/// jogando a luta de verdade. O relógio do processo é adiantado por um clock_gettime próprio (LD_PRELOAD, scripts/midgard/relogio.c): cinco minutos de luta em segundos.
///   MGT_LAB="91005.0,91005.4" bash scripts/midgard/test-schema.sh      (Provação.grau, de 0 a 4; só isto roda)
static void laboratorio(const char* quais) {
	long long* rel = static_cast<long long*>(dlsym(RTLD_DEFAULT, "mgt_ms"));
	if (rel == nullptr) {
		ShowInfo("MGT lab: sem o relogio (LD_PRELOAD)\n");
		return;
	}
	// arma na mão, atributos principais (dois em 130, dois traços em 100): 0 força, 1 agilidade, 2 vitalidade, 3 inteligência, 4 destreza, 5 sorte; traços: 0 pow 1 sta 2 wis 3 spl 4 con 5 crt
	struct Cl { int32 id, job; int32 a, b, t, u; uint32 opt; };
	static const Cl CL[] = { { 91001, JOB_WINDHAWK, 4, 1, 4, 0, OPTION_FALCON }, { 91002, JOB_SKY_EMPEROR, 0, 1, 0, 4, 0 }, { 91003, JOB_CARDINAL, 3, 4, 3, 4, 0 }, { 91004, JOB_ARCH_MAGE, 3, 4, 3, 4, 0 },
		{ 91005, JOB_NIGHT_WATCH, 4, 1, 4, 0, 0 }, { 91006, JOB_SHINKIRO, 0, 4, 0, 4, 0 }, { 91007, JOB_BIOLO, 0, 4, 0, 4, 0 }, { 91008, JOB_TROUBADOUR, 4, 1, 4, 0, 0 }, { 91009, JOB_SHADOW_CROSS, 0, 1, 0, 5, 0 },
		{ 91010, JOB_INQUISITOR, 0, 4, 0, 4, 0 }, { 91011, JOB_DRAGON_KNIGHT, 0, 4, 0, 4, OPTION_DRAGON1 }, { 91012, JOB_IMPERIAL_GUARD, 0, 4, 0, 4, OPTION_RIDING }, { 91013, JOB_MEISTER, 0, 4, 0, 4, OPTION_MADOGEAR },
		{ 91014, JOB_ABYSS_CHASER, 4, 1, 4, 0, 0 }, { 91015, JOB_ELEMENTAL_MASTER, 3, 4, 3, 4, 0 }, { 91016, JOB_SOUL_ASCETIC, 3, 4, 3, 4, 0 }, { 91017, JOB_SPIRIT_HANDLER, 0, 4, 0, 4, 0 }, { 91018, JOB_HYPER_NOVICE, 3, 4, 3, 4, 0 } };
	*rel = 1;   // liga também o rastro de queda do relogio.c
	gettick_nocache();
	int32 serie = 0;
	for (const midgard::s_prova& pv : midgard::PROVAS)
		for (int32 grau = 0; grau < 5; ++grau) {
			if (strstr(quais, (std::to_string(pv.id) + "." + std::to_string(grau)).c_str()) == nullptr)
				continue;
			Cl classe = *std::find_if(std::begin(CL), std::end(CL), [&](const Cl& c) { return c.id == pv.id; });
			const bool campo = strstr(quais, "campo") != nullptr;   // MGT_LAB="campo 91004.0": alvo parado e bando que renasce, na ordem da lista e pelo dano (#1730)
			if (campo && strstr(quais, "warlock") != nullptr) classe.job = JOB_WARLOCK_T;
			if (campo && strstr(quais, "wizard") != nullptr) classe.job = JOB_HIGH_WIZARD;
			const Cl* cl = &classe;
			map_session_data* p = new map_session_data();
			p->status.account_id = 2000100 + serie;
			p->status.char_id = 151100 + serie++;
			safestrncpy(p->status.name, "Laboratorio", NAME_LENGTH);
			p->status.base_level = 260;
			p->status.job_level = 55;
			if (cl->job == JOB_WARLOCK_T) { p->status.base_level = 200; p->status.job_level = 70; }
			if (cl->job == JOB_HIGH_WIZARD) { p->status.base_level = 99; p->status.job_level = 70; }
			p->status.class_ = static_cast<int16>(cl->job);
			p->class_ = pc_jobid2mapid(cl->job);
			p->status.sex = SEX_MALE;
			p->vars_ok = true;
			p->group = player_group_db.find(0);
			p->regs.vars = i64db_alloc(DB_OPT_BASE);
			p->type = BL_PC;
			p->id = p->status.account_id;
			p->max_weight = 1000000;
			p->status.inventory_slots = MAX_INVENTORY;
			p->vd.look[LOOK_BASE] = cl->job;
			std::fill(std::begin(p->equip_index), std::end(p->equip_index), static_cast<int16>(-1));
			unit_dataset(p);
			p->state.active = p->state.pc_loaded = true;
			auto& st = p->status;
			st.str = st.agi = st.vit = st.int_ = st.dex = st.luk = 100;
			const auto sobe = [&](int32 k) { (k == 0 ? st.str : k == 1 ? st.agi : k == 2 ? st.vit : k == 3 ? st.int_ : k == 4 ? st.dex : st.luk) = 130; };
			sobe(cl->a);
			sobe(cl->b);
			st.pow = st.sta = st.wis = st.spl = st.con = st.crt = 20;
			const auto traco = [&](int32 k) { (k == 0 ? st.pow : k == 1 ? st.sta : k == 2 ? st.wis : k == 3 ? st.spl : k == 4 ? st.con : st.crt) = 100; };
			traco(cl->t);
			traco(cl->u);
			if (const auto arv = skill_tree_db.find(static_cast<uint16>(cl->job)); arv != nullptr)
				for (const auto& [id, e] : arv->skills)
					if (const uint16 k = skill_get_index(id); k != 0) {
						st.skill[k].id = id;
						st.skill[k].lv = static_cast<uint8>(e->max_lv);
						st.skill[k].flag = SKILL_FLAG_PERMANENT;
					}
			p->sc.option |= cl->opt;
			ShowInfo("MGT lab %d.%d: montando %s\n", pv.id, grau, pv.classe);
			p->regen.sregen = &p->sregen;   // o login faz isto e o que vem abaixo
			p->regen.ssregen = &p->ssregen;
			p->canlog_tick = gettick();
			p->rental_timer = p->followtimer = p->invincible_timer = p->npc_timer_id = p->pvp_timer = p->expiration_tid = p->autotrade_tid = p->respawn_tid = p->tid_queue_active = INVALID_TIMER;
			std::fill(std::begin(p->spirit_timer), std::end(p->spirit_timer), INVALID_TIMER);
			std::fill(std::begin(p->eventtimer), std::end(p->eventtimer), INVALID_TIMER);
			p->m = map_mapname2mapid("prontera");
			p->x = p->y = 150;
			map_addiddb(p);
			int32 vaga = 0;
			const auto poe = [&](uint32 id, int32 n, int32 refino) {
				item& it = p->inventory.u.items_inventory[vaga];
				it = {};
				it.id = vaga + 1;
				it.nameid = id;
				it.amount = static_cast<int16>(n);
				it.identify = 1;
				it.refine = static_cast<char>(refino);
				p->inventory_data[vaga] = item_db.find(id).get();
				return vaga++;
			};
			// munição e gastos: o Auto Caça escolhe
			for (const uint32 id : { 1750u, 1773u, 13200u, 13221u, 13203u, 13250u, 13255u, 18000u, 715u, 716u, 717u, 523u, 1010u, 7135u, 7136u, 7137u, 7139u, 6144u, 6128u, 6186u, 6146u, 6360u, 6361u, 6362u, 6363u, 7521u, 7522u, 7523u, 7524u, 678u, 12333u, 6210u, 6211u, 6212u, 25727u, 1061u, 1093u, 7940u, 1000202u, 1000203u, 1000204u, 1000205u, 1000206u, 1000278u, 1000563u })
				if (item_db.exists(id))
					poe(id, 5000, 0);
			// conjunto: as peças da Provação (a primeira arma que servir), refino 10 na arma e 9 no resto
			std::string veste;
			bool arma = false;
			for (const auto& [id, n] : pv.pecas) {
				const auto d = item_db.find(id);
				if (d == nullptr || (d->type == IT_WEAPON && (arma || id == 510038)))   // o Abyss Chaser do laboratório joga de arco
					continue;
				const int32 i = poe(id, 1, d->type == IT_WEAPON ? 10 : 9);
				const bool ok = pc_equipitem(p, static_cast<int16>(i), d->equip);
				arma = arma || (ok && d->type == IT_WEAPON);
				veste += " " + std::to_string(id) + (ok ? "" : "(nao vestiu)");
			}
			for (int32 i = 0; i < vaga; ++i)   // a primeira munição que a arma aceita
				if (const auto d = item_db.find(p->inventory.u.items_inventory[i].nameid); d != nullptr && d->type == IT_AMMO && pc_equipitem(p, static_cast<int16>(i), d->equip)) {
					veste += " municao " + std::to_string(d->nameid);
					break;
				}
			ShowInfo("MGT lab vestido%s\n", veste.c_str());
			status_calc_pc(p, static_cast<uint8>(SCO_FIRST | SCO_FORCE));
			ShowInfo("MGT lab atributos ok\n");
			status_data& bs = p->battle_status;
			const int16 m = campo ? map_mapname2mapid("prt_fild08") : midgard::motor_teste(*p, pv.id, grau);
			int32 ex = 0, ey = 0;
			for (const auto& d : midgard::DUNGEON_PROPRIAS)
				if (d.id == pv.id)
					sscanf(strstr(d.texto, "entra=") + 6, "%d,%d", &ex, &ey);
			for (int16 y = 100; campo && y < 300 && ex < 100; ++y)   // um quadrado livre de 21 células
				for (int16 x = 60; x < 300; ++x) {
					bool livre = true;
					for (int16 d = -10; d <= 10 && livre; ++d)
						for (int16 e = -10; e <= 10 && livre; ++e) livre = map_getcell(m, x + d, y + e, CELL_CHKPASS);
					if (livre) { ex = x; ey = y; y = 300; break; }
				}
			p->m = m;
			p->x = static_cast<int16>(ex);
			p->y = static_cast<int16>(ey);
			map_addblock(p);
			map_getmapdata(m)->users = 1;
			if (!campo)
				instance_addusers(map_getmapdata(m)->instance_id);   // senão ela fecha por estar vazia
			ShowInfo("MGT lab elemento do golpe %d, arma %d\n", bs.rhw.ele, p->status.weapon);
			p->status.hp = bs.hp = bs.max_hp;
			p->status.sp = bs.sp = bs.max_sp;
			p->status.ap = bs.ap = 0;
			p->weight = 20000;   // gastar munição tira peso
			ShowInfo("MGT lab no mapa\n");
			// o Sugerir pela classe vira a configuração do bot
			const std::string sug = autocaca_test_sugerir(p, false, false);
			const auto lista = [&](const char* k) {
				std::string o;
				size_t i = sug.find(std::string("\"") + k + "\":[");
				if (i == std::string::npos)
					return o;
				for (i += strlen(k) + 4; i < sug.size() && sug[i] != ']'; ++i) {   // [[1,2],[3,4]] -> 1:2|3:4
					for (; i < sug.size() && sug[i] != ']'; ++i)
						if (sug[i] == ',')
							o += o.empty() || o.back() == '|' ? "" : ":";
						else if (sug[i] != '[')
							o += sug[i];
					o += "|";
				}
				if (!o.empty())
					o.pop_back();
				return o;
			};
			const std::string sk = lista("sk") + (campo && strstr(quais, "storm") != nullptr ? "|5234:0:1" : ""), sup = lista("sup");   // "storm": com a Storm Cannon na lista
			int32 rev = 0;   // cada gravação sobe a revisão
			for (const std::string& t : { "modo=" + std::string(sug.compare(0, 9, "{\"modo\":2") == 0 ? "2" : "1"), "sk=" + sk, "sup=" + sup, "dano=" + std::string(sug.find("\"dano\":1") != std::string::npos && strstr(quais, "ordem") == nullptr ? "1" : "0") })
				autocaca_ui_atcommand(0, p, ("1 set " + std::to_string(rev++) + " " + t).c_str());
			if (autocaca_rotation(p).empty())
				ShowInfo("MGT lab: a configuracao nao entrou: %s\n", midgard::ui_last_reply.substr(0, 200).c_str());
			if (campo) {
				std::vector<mob_data*> fora;
				s_mapiterator* it = mapit_geteachmob();
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == m) fora.push_back(reinterpret_cast<mob_data*>(bl));
				mapit_free(it);
				for (mob_data* v : fora) unit_free(v, CLR_OUTSIGHT);
				static const uint8 ELES[] = { ELE_NEUTRAL, ELE_DARK, ELE_FIRE, ELE_WATER, ELE_EARTH, ELE_WIND, ELE_HOLY, ELE_UNDEAD };
				ShowInfo("MGT campo %d: sk %s, sup %s\n", cl->job, sk.c_str(), sup.c_str());
				for (const uint32 vida : { 2000000000u, 20000000u, 2300000u })   // alvo parado; bando forte; bando fraco
					for (int32 rodada = 0; rodada < 4; ++rodada) {
						const bool dano = rodada % 2 != 0, saco = vida == 2000000000u;
						autocaca_ui_atcommand(0, p, ("1 set " + std::to_string(rev++) + " dano=" + (dano ? "1" : "0")).c_str());
						autocaca_test_begin(p, 1063, {}, true);
						autocaca_test_want(p, { 1063 });
						std::vector<int32> vivos;
						int64 tirou = 0;
						int32 mortos = 0, nasceu = 0;
						const t_tick t0 = gettick_nocache();
						for (int32 n = 0; n < 180 * 20; ++n) {
							*rel += 50;
							do_timer(gettick_nocache());
							p->special_state.no_castcancel = 1;
							bs.hp = bs.max_hp;
							bs.sp = bs.max_sp;
							for (size_t i = 0; i < vivos.size();) {
								mob_data* md = map_id2md(vivos[i]);
								if (md == nullptr || md->status.hp == 0) {
									++mortos;
									vivos.erase(vivos.begin() + i);
									continue;
								}
								if (saco) {
									tirou += md->status.max_hp - md->status.hp;
									md->status.hp = md->status.max_hp;
									if (n % 450 == 0) md->status.def_ele = ELES[n / 450 % 8];
								}
								++i;
							}
							for (; vivos.size() < (saco ? 1u : 5u); ++nasceu) {   // o bando nasce junto, a 7 células, de lados alternados
								if (!saco && !vivos.empty() && nasceu % 5 == 0) break;
								const int32 lado = nasceu / 5 % 4;
								const int16 nx = static_cast<int16>(std::clamp<int32>(p->x + (saco ? 4 : lado == 0 ? 7 : lado == 1 ? -7 : nasceu % 5 - 2), 5, 395)), ny = static_cast<int16>(std::clamp<int32>(p->y + (saco ? 0 : lado == 2 ? 7 : lado == 3 ? -7 : nasceu % 5 - 2), 5, 395));
								const int32 gid = mob_once_spawn(nullptr, m, map_getcell(m, nx, ny, CELL_CHKPASS) ? nx : p->x, map_getcell(m, nx, ny, CELL_CHKPASS) ? ny : p->y, "--ja--", 1063, 1, "", SZ_SMALL, AI_NONE);
								mob_data* md = map_id2md(gid);
								if (md == nullptr) break;
								md->status.max_hp = md->status.hp = vida;
								md->status.def_ele = ELES[saco ? 0 : nasceu / 5 % 8];
								vivos.push_back(gid);
							}
						}
						const double s = DIFF_TICK(gettick_nocache(), t0) / 1000.0;
						ShowInfo("MGT campo %d vida %u %s: %.2f mi/s, %.1f abates/min | %s\n", cl->job, vida, dano ? "pelo dano" : "na ordem", tirou / s / 1e6, mortos * 60 / s, autocaca_test_diag(p).c_str());
						autocaca_test_end(p);
						if (p->ud.skilltimer != INVALID_TIMER) unit_skillcastcancel(p, 0);
						unit_stop_walking(p, USW_NONE);
						skill_clear_unitgroup(p);
						for (const int32 g : vivos)
							if (mob_data* md = map_id2md(g); md != nullptr) unit_free(md, CLR_OUTSIGHT);
					}
				return;   // o processo do laboratório acaba aqui
			}
			autocaca_test_begin(p, 1002, {}, true);
			autocaca_test_want(p, {});
			const t_tick ini = gettick_nocache();
			int64 agora = ini, poc = 0;
			int32 mortes = 0, seg = 0;
			bool caido = false;
			uint32 antes_hp = bs.max_hp;
			std::map<std::string, int32> faz;
			std::string ultimo;
			int32 mudou = 0;
			std::string etapas;
			int32 et = -1, estado = 0;
			for (int32 n = 0; n < 1300 * 20; ++n) {
				*rel += 50;
				agora = gettick_nocache();
				do_timer(agora);
				if (n % 4 != 0)
					continue;
				midgard::motor_passo(m, agora);
				const midgard::s_motor_visto v = midgard::motor_ver(m);
				if (v.etapa != et) {
					et = v.etapa;
					etapas += std::to_string((agora - ini) / 1000) + " ";
				}
				estado = v.estado;
				if (bs.hp + bs.max_hp / 5 < antes_hp || (pc_isdead(p) && !caido))   // golpe grande: o que era, e o que ele fazia
					ShowInfo("MGT lab %d.%d golpe %d%% -> %d%% aos %d s, etapa %d, aviso %s, %d areas, em %d,%d: %s\n", pv.id, grau, static_cast<int32>(antes_hp * 100LL / bs.max_hp), static_cast<int32>(bs.hp * 100LL / bs.max_hp),
						static_cast<int32>((agora - ini) / 1000), v.etapa, v.aviso.c_str(), v.areas, p->x, p->y, autocaca_test_placar(p).c_str());
				antes_hp = bs.hp;
				if (pc_isdead(p) != caido) {   // caiu ou foi levantado (a dungeon conta e levanta sozinha)
					caido = !caido;
					mortes += caido;
				}
				if (v.estado > 2)
					break;
				if (n % 8 == 0 && !caido && bs.hp < bs.max_hp / 100 * 85) {   // poção: 6% a cada meio segundo
					poc += bs.max_hp / 100 * 6;
					status_heal(p, bs.max_hp / 100 * 6, 0, 1);
				}
				if (strstr(quais, "firme") != nullptr)   // MGT_LAB="firme 91004.4": golpe nao interrompe a conjuracao (Phen e afins)
					p->special_state.no_castcancel = 1;
				bs.sp = bs.max_sp;
				const std::string pl = autocaca_test_placar(p);
				++faz[pl.substr(pl.rfind('|') + 1)];
				if (pl != ultimo && mudou++ < 40)
					ShowInfo("MGT lab passo %d ms em %d,%d hp %u de %u, mapa %d (%d), peso %d de %d, morto %d: %s\n", static_cast<int32>(agora - ini), p->x, p->y, bs.hp, bs.max_hp, p->m, m, p->weight, p->max_weight, pc_isdead(p), pl.c_str());
				ultimo = pl;
				if (pl.empty() && !caido) {   // caiu e foi levantado: no jogo, o grupo religa o bot
					autocaca_test_begin(p, 1002, {}, true);
					autocaca_test_want(p, {});
				}
				seg = static_cast<int32>((agora - ini) / 1000);
				if (n % 1200 >= 400 && n % 1200 < 440 && grau == 0 && strstr(quais, "olha") != nullptr) {   // MGT_LAB="olha 91012.0": o passo a passo de dois segundos por minuto
					const block_list* al = map_id2bl(std::atoi(pl.c_str() + pl.find('|') + 1));
					ShowInfo("MGT lab olha %d,%d vai %d,%d anda %d canmove %d velocidade %d areas %d alvo %d,%d conjura %d: %s\n", p->x, p->y, p->ud.to_x, p->ud.to_y, p->ud.walktimer != INVALID_TIMER, static_cast<int32>(DIFF_TICK(p->ud.canmove_tick, agora)),
						bs.speed, v.areas, al != nullptr ? al->x : 0, al != nullptr ? al->y : 0, p->ud.skilltimer != INVALID_TIMER, pl.c_str());
				}
				if (n % 1200 == 400 && !unit_can_move(p)) {   // preso no lugar: diz por qual efeito
					std::string o;
					for (const auto& [t, e] : p->sc)
						if (const auto db = status_db.find(t); db != nullptr && (db->state[SCS_NOMOVE] || db->state[SCS_NOMOVECOND]))
							o += " " + std::to_string(t) + "(habilidade " + std::to_string(db->skill_id) + ")";
					ShowInfo("MGT lab %d.%d nao anda: canmove %d, efeitos%s\n", pv.id, grau, static_cast<int32>(DIFF_TICK(p->ud.canmove_tick, agora)), o.c_str());
				}
				if (n % 1200 == 0)
					ShowInfo("MGT lab %d.%d rodizio: %s\n", pv.id, grau, autocaca_test_diag(p).c_str());
				if (n % 1200 == 200)
					ShowInfo("MGT lab %d.%d pesos: %s\n", pv.id, grau, autocaca_test_peso(p).c_str());
				if (n % 1200 == 0)
					ShowInfo("MGT lab %d.%d %d s etapa %d em %d,%d hp %d%% ap %d chefe %lld: %s\n", pv.id, grau, seg, et, p->x, p->y, static_cast<int32>(bs.hp * 100LL / bs.max_hp), bs.ap, static_cast<long long>(v.total), pl.c_str());
			}
			std::vector<std::pair<int32, std::string>> top;
			for (const auto& [k, q] : faz) top.emplace_back(q, k);
			std::sort(top.rbegin(), top.rend());
			std::string mais;
			for (size_t i = 0; i < top.size() && i < 5; ++i) mais += top[i].second + " " + std::to_string(top[i].first * 100 / std::max<int32>(1, seg * 5)) + "%; ";
			const midgard::s_motor_visto v = midgard::motor_ver(m);
			ShowInfo("MGT lab fim %d %s grau %d: estado %d em %d s, etapa %d, resta %lld, mortes %d, pocao %lld%% da vida, etapas %s, hp %u, atk %d/%d matk %d patk %d smatk %d, veste%s, faz %s, sk %s, sup %s\n", pv.id, pv.classe, grau + 1, estado, seg, et,
				static_cast<long long>(v.total), mortes, static_cast<long long>(poc * 100 / std::max<uint32>(1, bs.max_hp)), etapas.c_str(), bs.max_hp, bs.batk, bs.rhw.atk2, bs.matk_max, bs.patk, bs.smatk, veste.c_str(), mais.c_str(), sk.c_str(), sup.c_str());
			autocaca_test_end(p);
			unit_stop_walking(p, USW_NONE);
			unit_stop_attack(p);
			if (p->ud.skilltimer != INVALID_TIMER)
				unit_skillcastcancel(p, 0);
			skill_clear_unitgroup(p);
			if (estado >= 0)   // a dungeon pode ter fechado sozinha
				map_delblock(p);
			map_deliddb(p);
			midgard::motor_fecha(m);
		}
}

/// Laboratório da ficha (#1825): um personagem do banco (atributos, habilidades, peças vestidas, buffs, a configuração do Auto Caça e os bônus da conta) batendo num chefe de
/// dungeon parado, uma vez por linha da tabela lab_var. Serve para medir peça, carta e encantamento com o dano de verdade.
///   MGT_FICHA=arquivo.sql MGT_LAB=ficha MGT_RAPIDO=1 bash scripts/midgard/test-schema.sh
/// O .sql traz as linhas do personagem e: lab_var (ord, char_id, mob, seg, nome, spec). spec, separada por espaço: "EQI:posição:item" põe na posição 0 a 3 da peça; "EQI:r:refino:grade" muda a peça.
/// "bando:N" põe mais N monstros iguais em volta do primeiro (o dano é a soma; "bando:0" tira); "perto:N" nasce o monstro a N células; "carro:P" enche o carrinho com P de peso (#1850).
static void laboratorio_ficha() {
	long long* rel = static_cast<long long*>(dlsym(RTLD_DEFAULT, "mgt_ms"));
	if (rel == nullptr) {
		ShowInfo("MGT ficha: sem o relogio (LD_PRELOAD)\n");
		return;
	}
	*rel = 1;
	gettick_nocache();
	const auto linhas = [](const std::string& q) {
		std::vector<std::vector<std::string>> v;
		if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str())) {
			Sql_ShowDebug(mmysql_handle);
			return v;
		}
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			std::vector<std::string> l;
			for (size_t i = 0; i < Sql_NumColumns(mmysql_handle); ++i) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, i, &d, nullptr);
				l.push_back(d != nullptr ? d : "");
			}
			v.push_back(l);
		}
		Sql_FreeResult(mmysql_handle);
		return v;
	};
	const auto num = [](const std::string& s) { return std::atoll(s.c_str()); };
	const auto vars = linhas("SELECT `char_id`,`mob`,`seg`,`nome`,`spec` FROM `lab_var` ORDER BY `char_id`,`ord`");
	map_session_data* p = nullptr;
	std::map<int32, item> orig;   // como a peça veio, para desfazer a variante
	int16 m = 0;
	int32 gid = 0, dist = 4;
	std::vector<int32> bando;   // os outros monstros do "bando:N"
	for (const auto& v : vars) {
		const uint32 cid = static_cast<uint32>(num(v[0]));
		if (p == nullptr || p->status.char_id != cid) {
			if (p != nullptr) {   // o anterior sai
				autocaca_test_end(p);
				if (p->ud.skilltimer != INVALID_TIMER) unit_skillcastcancel(p, 0);
				unit_stop_walking(p, USW_NONE);
				unit_stop_attack(p);
				skill_clear_unitgroup(p);
				map_delblock(p);
				map_deliddb(p);
				if (mob_data* md = map_id2md(gid); md != nullptr) unit_free(md, CLR_OUTSIGHT);
				for (const int32 g : bando)
					if (mob_data* md = map_id2md(g); md != nullptr) unit_free(md, CLR_OUTSIGHT);
				bando.clear();
				dist = 4;
				gid = 0;
				orig.clear();
			}
			const auto c = linhas("SELECT `account_id`,`name`,`class`,`base_level`,`job_level`,`str`,`agi`,`vit`,`int`,`dex`,`luk`,`pow`,`sta`,`wis`,`spl`,`con`,`crt`,`option` FROM `char` WHERE `char_id`=" + std::to_string(cid));
			if (c.empty()) {
				ShowInfo("MGT ficha: sem o personagem %u\n", cid);
				return;
			}
			p = new map_session_data();
			auto& st = p->status;
			st.account_id = static_cast<uint32>(num(c[0][0]));
			st.char_id = cid;
			safestrncpy(st.name, c[0][1].c_str(), NAME_LENGTH);
			st.class_ = static_cast<int16>(num(c[0][2]));
			st.base_level = static_cast<uint32>(num(c[0][3]));
			st.job_level = static_cast<uint32>(num(c[0][4]));
			p->class_ = pc_jobid2mapid(st.class_);
			st.sex = SEX_MALE;
			p->vars_ok = true;
			p->group = player_group_db.find(0);
			p->regs.vars = i64db_alloc(DB_OPT_BASE);
			p->type = BL_PC;
			p->id = st.account_id;
			p->max_weight = 1000000;
			st.inventory_slots = MAX_INVENTORY;
			p->vd.look[LOOK_BASE] = st.class_;
			std::fill(std::begin(p->equip_index), std::end(p->equip_index), static_cast<int16>(-1));
			unit_dataset(p);
			p->state.active = p->state.pc_loaded = true;
			const auto s = [&](int32 i) { return static_cast<uint16>(num(c[0][i])); };
			st.str = s(5); st.agi = s(6); st.vit = s(7); st.int_ = s(8); st.dex = s(9); st.luk = s(10);
			st.pow = s(11); st.sta = s(12); st.wis = s(13); st.spl = s(14); st.con = s(15); st.crt = s(16);
			for (const auto& k : linhas("SELECT `id`,`lv` FROM `skill` WHERE `char_id`=" + std::to_string(cid)))
				if (const uint16 i = skill_get_index(static_cast<uint16>(num(k[0]))); i != 0) {
					st.skill[i].id = static_cast<uint16>(num(k[0]));
					st.skill[i].lv = static_cast<uint8>(num(k[1]));
					st.skill[i].flag = SKILL_FLAG_PERMANENT;
				}
			p->sc.option |= static_cast<uint32>(num(c[0][17]));
			p->regen.sregen = &p->sregen;
			p->regen.ssregen = &p->ssregen;
			p->canlog_tick = gettick();
			p->rental_timer = p->followtimer = p->invincible_timer = p->npc_timer_id = p->pvp_timer = p->expiration_tid = p->autotrade_tid = p->respawn_tid = p->tid_queue_active = INVALID_TIMER;
			std::fill(std::begin(p->spirit_timer), std::end(p->spirit_timer), INVALID_TIMER);
			std::fill(std::begin(p->eventtimer), std::end(p->eventtimer), INVALID_TIMER);
			p->m = map_mapname2mapid("prontera");
			p->x = p->y = 150;
			map_addiddb(p);
			int32 vaga = 0;
			std::string veste, falhou;
			for (const auto& q : linhas("SELECT `nameid`,`equip`,`refine`,`enchantgrade`,`card0`,`card1`,`card2`,`card3`,`option_id0`,`option_val0`,`option_parm0`,`option_id1`,`option_val1`,`option_parm1`,`option_id2`,`option_val2`,`option_parm2`,"
					"`option_id3`,`option_val3`,`option_parm3`,`option_id4`,`option_val4`,`option_parm4`,`unique_id` FROM `inventory` WHERE `equip`>0 AND `char_id`=" + std::to_string(cid))) {
				const auto d = item_db.find(static_cast<t_itemid>(num(q[0])));
				if (d == nullptr) {
					falhou += " " + q[0] + "(nao existe)";
					continue;
				}
				item& it = p->inventory.u.items_inventory[vaga];
				it = {};
				it.id = vaga + 1;
				it.nameid = d->nameid;
				it.amount = d->type == IT_AMMO ? 30000 : 1;
				it.identify = 1;
				it.refine = static_cast<char>(num(q[2]));
				it.enchantgrade = static_cast<uint8>(num(q[3]));
				for (int32 i = 0; i < 4; ++i) it.card[i] = static_cast<t_itemid>(num(q[4 + i]));
				for (int32 i = 0; i < 5; ++i) {
					it.option[i].id = static_cast<int16>(num(q[8 + i * 3]));
					it.option[i].value = static_cast<int16>(num(q[9 + i * 3]));
					it.option[i].param = static_cast<char>(num(q[10 + i * 3]));
				}
				it.unique_id = static_cast<uint64>(num(q[23]));
				p->inventory_data[vaga] = d.get();
				if (!pc_equipitem(p, static_cast<int16>(vaga), static_cast<int32>(num(q[1]))))
					falhou += " " + q[0] + "(nao vestiu)";
				else
					veste += " " + q[0];
				orig[vaga] = it;
				++vaga;
			}
			// o que o Auto Caça gasta: munição das classes, flechas e as comidas da configuração dele
			for (const uint32 id : { 1750u, 1751u, 1752u, 1754u, 1755u, 1756u, 1766u, 1765u, 1773u, 715u, 716u, 717u, 523u, 12333u, 59807u, 59830u, 59831u, 547u, 607u, 608u,
					18000u, 18001u, 18002u, 18003u, 18004u, 18005u, 18006u, 18007u, 18008u, 7135u, 7136u, 7137u, 7138u, 7139u, 6210u, 6212u, 6217u, 970u, 1000276u, 1000277u, 1000278u, 1000279u, 1000280u, 1000281u })   // linha do Alchemist (#1850)
				if (item_db.exists(id)) {
					item& it = p->inventory.u.items_inventory[vaga];
					it = {};
					it.id = vaga + 1;
					it.nameid = id;
					it.amount = 30000;
					it.identify = 1;
					p->inventory_data[vaga++] = item_db.find(id).get();
				}
			status_calc_pc(p, static_cast<uint8>(SCO_FIRST | SCO_FORCE));
			m = map_mapname2mapid("prt_fild08");
			for (int16 y = 100; y < 300; ++y)
				for (int16 x = 60; x < 300; ++x) {
					bool livre = true;
					for (int16 d = -10; d <= 10 && livre; ++d)
						for (int16 e = -10; e <= 10 && livre; ++e) livre = map_getcell(m, x + d, y + e, CELL_CHKPASS);
					if (livre) {
						p->x = x;
						p->y = y;
						y = 300;
						break;
					}
				}
			p->m = m;
			map_addblock(p);
			map_getmapdata(m)->users = 1;
			std::vector<mob_data*> fora;
			s_mapiterator* mi = mapit_geteachmob();
			for (block_list* bl = mapit_first(mi); mapit_exists(mi); bl = mapit_next(mi))
				if (bl->m == m) fora.push_back(reinterpret_cast<mob_data*>(bl));
			mapit_free(mi);
			for (mob_data* x : fora) unit_free(x, CLR_OUTSIGHT);
			p->battle_status.hp = st.hp = p->battle_status.max_hp;
			p->battle_status.sp = st.sp = p->battle_status.max_sp;
			p->weight = 20000;
			std::string bufs;
			for (const auto& b : linhas("SELECT `type`,`val1`,`val2`,`val3`,`val4` FROM `sc_data` WHERE `char_id`=" + std::to_string(cid))) {
				const bool ok = status_change_start(nullptr, p, static_cast<sc_type>(num(b[0])), 10000, static_cast<int32>(num(b[1])), static_cast<int32>(num(b[2])), static_cast<int32>(num(b[3])), static_cast<int32>(num(b[4])), 86400000, SCSTART_NOAVOID | SCSTART_NOTICKDEF | SCSTART_NORATEDEF) != 0;
				bufs += " " + b[0] + (ok ? "" : "(nao)");
			}
			for (int32 i = 0; i < vaga; ++i)   // bola de canhão só entra com o carrinho, que é um dos efeitos acima (#1850)
				if (const item& it = p->inventory.u.items_inventory[i]; it.equip == 0 && p->inventory_data[i]->type == IT_AMMO && orig.count(i) != 0 && pc_equipitem(p, static_cast<int16>(i), p->inventory_data[i]->equip))
					veste += " " + std::to_string(it.nameid);
			autocaca_test_begin(p, static_cast<int32>(num(v[1])), {}, true);
			autocaca_test_want(p, { static_cast<int32>(num(v[1])) });
			ShowInfo("MGT ficha %s nivel %u classe %d vestiu%s | falhou%s | buffs%s | %u habilidades na rotacao\n", st.name, st.base_level, st.class_, veste.c_str(), falhou.c_str(), bufs.c_str(), static_cast<uint32>(autocaca_rotation(p).size()));
		}
		for (auto* l : { &p->autobonus, &p->autobonus2, &p->autobonus3 }) {   // o efeito de chance da variante anterior não pode continuar ligado nesta
			for (const auto& b : *l)
				if (b != nullptr && b->active != INVALID_TIMER)
					delete_timer(b->active, pc_endautobonus);
			l->clear();
		}
		int32 quedas = 0;
		// a variante: as peças como vieram, e por cima o que a linha pede
		for (const auto& [i, it] : orig) {
			item& x = p->inventory.u.items_inventory[i];
			const uint32 eq = x.equip;
			x = it;
			x.equip = eq;
		}
		std::istringstream ss(v[4]);
		std::string t, erro;
		int32 querbando = 0;
		while (ss >> t) {
			int32 eqi = 0, a = 0, b = 0;
			char r = 0;
			if (sscanf(t.c_str(), "bando:%d", &a) == 1) { querbando = a; continue; }
			if (sscanf(t.c_str(), "perto:%d", &a) == 1) { dist = a; continue; }
			if (sscanf(t.c_str(), "carro:%d", &a) == 1) { p->cart_weight = a; continue; }
			if (sscanf(t.c_str(), "%d:%c:%d:%d", &eqi, &r, &a, &b) == 4 && r == 'r' && p->equip_index[eqi] >= 0) {
				p->inventory.u.items_inventory[p->equip_index[eqi]].refine = static_cast<char>(a);
				p->inventory.u.items_inventory[p->equip_index[eqi]].enchantgrade = static_cast<uint8>(b);
			} else if (sscanf(t.c_str(), "%d:%d:%d", &eqi, &a, &b) == 3 && p->equip_index[eqi] >= 0 && a >= 0 && a < 4 && (b == 0 || item_db.exists(b)))
				p->inventory.u.items_inventory[p->equip_index[eqi]].card[a] = b;
			else
				erro += " " + t;
		}
		status_calc_pc(p, SCO_FORCE);
		status_data& bs = p->battle_status;
		mob_data* md = map_id2md(gid);
		if (md == nullptr || md->mob_id != num(v[1])) {
			if (md != nullptr) unit_free(md, CLR_OUTSIGHT);
			gid = mob_once_spawn(nullptr, m, p->x + dist, p->y, "--ja--", static_cast<int32>(num(v[1])), 1, "", SZ_SMALL, AI_NONE);
			md = map_id2md(gid);
		}
		if (md == nullptr) {
			ShowInfo("MGT ficha: o monstro %s nao nasceu\n", v[1].c_str());
			return;
		}
		constexpr uint32 VIDA = 4000000000u;
		md->status.mode = static_cast<e_mode>(md->status.mode & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE | MD_CASTSENSORIDLE | MD_CASTSENSORCHASE));
		md->status.max_hp = md->status.hp = VIDA;
		while (static_cast<int32>(bando.size()) > querbando) {
			if (mob_data* x = map_id2md(bando.back()); x != nullptr) unit_free(x, CLR_OUTSIGHT);
			bando.pop_back();
		}
		static const int8 VOLTA[][2] = { { 1, 0 }, { 0, 1 }, { 0, -1 }, { 1, 1 }, { 1, -1 }, { -1, 1 }, { -1, -1 }, { -1, 0 } };   // em volta do primeiro
		while (static_cast<int32>(bando.size()) < std::min<int32>(querbando, 8)) {
			const auto& d = VOLTA[bando.size()];
			const int32 g = mob_once_spawn(nullptr, m, md->x + d[0], md->y + d[1], "--ja--", static_cast<int32>(num(v[1])), 1, "", SZ_SMALL, AI_NONE);
			mob_data* x = map_id2md(g);
			if (x == nullptr) break;
			x->status.mode = md->status.mode;
			x->status.max_hp = x->status.hp = VIDA;
			bando.push_back(g);
		}
		// Ensaio (#1730): 30 golpes de cada habilidade da rotação por segundo de luta, sem gastar nada. A média pega os buffs, as marcas no alvo e os efeitos de chance
		// como eles estão na luta, e oscila muito menos que o dano da luta.
		std::map<uint16, std::pair<int64, int64>> ens;
		const auto ensaia = [&](mob_data& alvo) {
			midgard::g_ensaio = true;
			for (const uint16 id : autocaca_rotation(p)) {
				const uint16 lv = pc_checkskill(p, id);
				const int32 tipo = skill_get_type(id);
				if (lv == 0 || (tipo != BF_WEAPON && tipo != BF_MAGIC && tipo != BF_MISC))
					continue;
				for (int32 k = 0; k < 30; ++k) {
					const Damage d = battle_calc_attack(tipo, p, &alvo, id, lv, 0);
					ens[id].first += d.damage + d.damage2;
					++ens[id].second;
				}
			}
			midgard::g_ensaio = false;
		};
		int64 tirou = 0, maior = 0;
		const int32 aquece = 20 * 20, fim = aquece + static_cast<int32>(num(v[2])) * 20;   // 20 s para os buffs e as marcas
		int32 caiu = 0;
		for (int32 n = 0; n < fim; ++n) {
			*rel += 50;
			do_timer(gettick_nocache());
			p->special_state.no_castcancel = 1;
			if (p->prev == nullptr) {   // saiu do mapa (o Auto Caça teleportou): volta ao lugar, senão o resto da medição sai zerado
				if (quedas++ < 3) ShowInfo("MGT ficha: %s saiu do mapa no passo %d de %s\n", p->status.name, n, v[3].c_str());
				p->m = m;
				if (md = map_id2md(gid); md != nullptr) {
					p->x = md->x - 4;
					p->y = md->y;
				}
				map_addblock(p);
			}
			if (pc_isdead(p)) {   // caiu (HP que ele mesmo gasta): de pé, para a medição não parar
				if (quedas++ < 3) ShowInfo("MGT ficha: %s caiu no passo %d de %s\n", p->status.name, n, v[3].c_str());
				p->state.dead_sit = 0;
			}
			bs.hp = bs.max_hp;
			bs.sp = bs.max_sp;
			md = map_id2md(gid);
			if (md == nullptr || md->status.hp == 0) {   // mais de 4 bi num passo: conta e nasce outro
				++caiu;
				if (n >= aquece) tirou += VIDA;
				gid = mob_once_spawn(nullptr, m, p->x + dist, p->y, "--ja--", static_cast<int32>(num(v[1])), 1, "", SZ_SMALL, AI_NONE);
				md = map_id2md(gid);
				if (md == nullptr) break;
				md->status.mode = static_cast<e_mode>(md->status.mode & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE | MD_CASTSENSORIDLE | MD_CASTSENSORCHASE));
				md->status.max_hp = VIDA;
			} else if (n >= aquece) {
				const int64 d = static_cast<int64>(VIDA) - md->status.hp;
				tirou += d;
				maior = std::max(maior, d);
			}
			md->status.hp = VIDA;
			for (const int32 g : bando)
				if (mob_data* x = map_id2md(g); x != nullptr) {
					if (n >= aquece) tirou += static_cast<int64>(VIDA) - x->status.hp;
					x->status.hp = VIDA;
				}
			if (n >= aquece && n % 20 == 0) ensaia(*md);
		}
		if (v[3].find("sugere") != std::string::npos)   // o que o Sugerir pela classe monta para esta ficha, e quanto o bot acha que cada uma vale (#1850)
			ShowInfo("MGT ficha sugere|%s|%s|pesos %s\n", v[3].c_str(), autocaca_test_sugerir(p, false, false).c_str(), autocaca_test_peso(p).c_str());
		std::string ensaio;
		for (const auto& [id, e] : ens) ensaio += std::to_string(id) + ":" + std::to_string(e.first / std::max<int64>(1, e.second)) + " ";
		if (v[3].rfind("base", 0) == 0)   // o que a janela do Encantador diria com esta luta (#1826)
			for (const int32 e : { EQI_HAND_R, EQI_SHOES })
				if (p->equip_index[e] >= 0) {
					const std::string uid = std::to_string(p->inventory.u.items_inventory[p->equip_index[e]].unique_id);
					for (const int32 f : e == EQI_SHOES ? std::vector<int32>{ -1, 0, 1, 2, 3, 4, 5 } : std::vector<int32>{ -1, 8, 9, 12, 14, 16, 17 }) {
						const auto ini = std::chrono::steady_clock::now();
						midgard::encantador_ui(0, p, ("1 golpe " + uid + " " + std::to_string(f)).c_str());
						ShowInfo("MGT ficha golpe|%s|%s|%d|%s|%d us\n", p->status.name, e == EQI_SHOES ? "botas" : "arma", f, midgard::ui_last_reply.c_str(), static_cast<int32>(std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - ini).count()));
					}
				}
		if (v[3].rfind("base", 0) == 0)   // a conta da janela não pode deixar ligado o efeito de um Achado que não está na peça
			ShowInfo("MGT ficha sobra %s: %u efeitos, atk %d matk %d cri %d\n", p->status.name, static_cast<uint32>(p->autobonus.size()), bs.batk, bs.matk_max, bs.cri);
		ShowInfo("MGT ficha linha|%s|%s|%.3f|%.3f|caiu %d|atk %d/%d patk %d crate %d cri %d hit %d aspd %d matk %d smatk %d hp %u|erro%s|%s|%s\n", p->status.name, v[3].c_str(), tirou / static_cast<double>(num(v[2])) / 1e6, maior / 1e6, caiu,
			bs.batk, bs.rhw.atk2, bs.patk, bs.crate, bs.cri, bs.hit, bs.amotion, bs.matk_max, bs.smatk, bs.max_hp, erro.c_str(), ensaio.c_str(), autocaca_test_diag(p).substr(0, 600).c_str());
	}
	ShowInfo("MGT ficha fim\n");
}

/// Tirar da loja e devolver (#1855): a caixa perde o item e guarda o resto na mesma proporção; devolver volta ao texto do jogo; a caixa que ficaria vazia sai no lugar dele.
static void teste_fora() {
	const auto ok = [](const char* o, bool certo, const std::string& viu = "") { ShowInfo("MGT loja %s: %s%s%s\n", o, certo ? "OK" : "FALHA", certo ? "" : " | ", certo ? "" : viu.substr(0, 300).c_str()); };
	const auto pede = [](const std::string& t) { midgard::caixas_ui(0, sd, ("1 " + t).c_str()); return midgard::ui_last_reply; };
	const auto tem = [](uint32 caixa, uint32 item) { const auto& l = midgard::caixas_jogo_lista(); const auto c = l.find(caixa); return c != l.end() && std::find(c->second.begin(), c->second.end(), item) != c->second.end(); };
	const auto antes = sd->group;
	sd->group = player_group_db.find(99);
	// a semente: Ring of Silver Claw (490243) saiu do OCP 75 (105382); a Agni Sword (500118) ficou; o OCP 44 (101892) tem ficha garantida e continua a dar
	ok("semente tirou a peca com outra origem", !tem(105382, 490243) && tem(105382, 500118), midgard::itemedit_script(105382));
	ok("semente tirou a caixa que ficaria vazia", !tem(17768, 23254) && tem(23254, 2115), midgard::itemedit_script(17768));
	ok("caixa que da dois itens perde so um", !tem(23255, 1649) && midgard::caixas_jogo_lista().at(23255).size() == 1, midgard::itemedit_script(23255));
	ok("conteudo de grupo tambem", !tem(23134, 23115) && tem(23134, 23135), midgard::itemedit_script(23134));
	const std::string jogo = midgard::itemedit_script_jogo(105382), agora = midgard::itemedit_script(105382);
	std::string r = pede("fora 500118");
	ok("tirar", r.find("\"n\":1") != std::string::npos && !tem(105382, 500118) && midgard::caixas_fora_itens().count(500118) != 0, r + " " + midgard::itemedit_script(105382));
	r = pede("volta 500118");
	ok("devolver", r.find("\"n\":1") != std::string::npos && midgard::itemedit_script(105382) == agora, r + " " + midgard::itemedit_script(105382));
	r = pede("volta 490243,460096,460084");
	ok("devolver tudo volta ao texto do jogo", midgard::itemedit_script(105382) == jogo || tem(105382, 490243), r + " " + midgard::itemedit_script(105382));
	pede("fora 490243,460096,460084");
	std::vector<midgard::s_jogo_row> a, b;
	std::string t;
	midgard::caixas_jogo_sorteio(105382, a);
	int64 soma = 0;
	for (const auto& x : a)
		soma += x.weight;
	ok("o resto soma a chance certa", !a.empty() && agora.find("rand(" + std::to_string(soma) + ")") != std::string::npos, agora);
	r = pede("volta 2115");
	ok("devolver o item traz a caixa dele", tem(17768, 23254), r);
	pede("fora 2115,1420");
	ok("e tirar de novo leva a caixa", !tem(17768, 23254), midgard::itemedit_script(17768));
	pede("fora 29040");
	const std::vector<midgard::s_cash_view> loja = midgard::caixas_cash_view();
	const bool saiu = std::none_of(loja.begin(), loja.end(), [](const midgard::s_cash_view& c) { return c.item == 29040; });
	pede("volta 29040");
	const std::vector<midgard::s_cash_view> loja2 = midgard::caixas_cash_view();
	ok("venda direta sai e volta", saiu && std::any_of(loja2.begin(), loja2.end(), [](const midgard::s_cash_view& c) { return c.item == 29040; }));
	sd->group = player_group_db.find(0);
	ok("so GM", pede("fora 500118").compare(0, 4, "err|") == 0);
	sd->group = antes;
	ok("texto do menu nao esconde a lista", midgard::banco_ler("-\tscript\tT\t-1,{\n\tsetarray .l, 2022, 15066;\n\t.@i = .l[select(\"Um item:Outro item\") - 1];\n\tgetitem .@i, 1;\n}\n").find("15066,2022") != std::string::npos);
	ok("EXP de mensagem nao vira item", midgard::banco_ler("-\tscript\tT\t-1,{\n\t.@e = 102000;\n\t.@r$ = \"Base EXP \" + .@e;\n\texplode(.@r$, .lista$, \",\");\n\tgetitem .@r$[0], 1;\n}\n").find("102000") == std::string::npos);
}

/// Laboratório da loja de cash: todo item do jogo com os caminhos do Banco de itens, primeiro como está e depois com a loja de cash vazia. O que continua no grupo 0 tem outra forma
/// de conseguir. Grava em /tmp/banco_a.tsv e /tmp/banco_b.tsv: id, grupo, nome, tipo, lugares (equip), nível, a ficha (`item`) e o que sai dele (`dentro`). Só no servidor descartável
/// (scripts/midgard/loja-relatorio.sh): ele esvazia a loja do banco em que roda.
static void laboratorio_loja() {
	sd = new map_session_data();
	sd->status.account_id = 2000001;
	sd->status.char_id = 150999;
	sd->vars_ok = true;
	sd->status.base_level = 275;
	sd->group = player_group_db.find(99);
	sd->regs.vars = i64db_alloc(DB_OPT_BASE);
	const auto grava = [](const char* arq) {
		FILE* f = fopen(arq, "wb");
		if (f == nullptr)
			return;
		for (const auto& [id, d] : item_db) {
			const int32 g = midgard::banco_grupo(id);
			midgard::banco_ui(0, sd, ("1 item " + std::to_string(id)).c_str());
			const std::string ficha = midgard::ui_last_reply;
			midgard::banco_ui(0, sd, ("1 dentro " + std::to_string(id)).c_str());
			fprintf(f, "%u\t%d\t%s\t%d\t%u\t%d\t%s\t%s\n", static_cast<uint32>(id), g, d->ename.c_str(), static_cast<int32>(d->type), static_cast<uint32>(d->equip), static_cast<int32>(d->elv), ficha.c_str(), midgard::ui_last_reply.c_str());
		}
		fclose(f);
	};
	grava("/tmp/banco_a.tsv");
	if (FILE* f = fopen("/tmp/respostas.tsv", "wb"); f != nullptr) {   // o que a janela do Banco recebe, para a página de teste dela
		for (const char* q : { "tudo 0", "melhor" }) {
			midgard::banco_ui(0, sd, (std::string("1 ") + q).c_str());
			fprintf(f, "bancoui %s\t%s\n", q, midgard::ui_last_reply.c_str());
		}
		for (const char* q : { "vem", "cfg", "loja 0", "stats" }) {
			midgard::caixas_ui(0, sd, (std::string("1 ") + q).c_str());
			fprintf(f, "caixasui %s\t%s\n", q, midgard::ui_last_reply.c_str());
		}
		fclose(f);
	}
	std::string ids;
	int32 n = 0;
	const std::vector<midgard::s_cash_view> loja = midgard::caixas_cash_view();
	if (FILE* f = fopen("/tmp/loja.tsv", "wb"); f != nullptr) {
		for (const midgard::s_cash_view& c : loja)
			fprintf(f, "%u\t%d\t%s\n", c.item, c.price, c.cat.c_str());
		fclose(f);
	}
	for (const midgard::s_cash_view& c : loja) {
		ids += (ids.empty() ? "" : ",") + std::to_string(c.item);
		if (++n % 20 == 0 || n == static_cast<int32>(loja.size())) {
			midgard::caixas_ui(0, sd, ("1 as 2 " + ids).c_str());
			ids.clear();
		}
	}
	midgard::banco_changed();
	grava("/tmp/banco_b.tsv");
	ShowInfo("MGT loja: %d itens à venda; com a loja vazia ficaram %u\n", n, static_cast<uint32>(midgard::caixas_cash_view().size()));
}

void midgard_selftest() {
	setvbuf(stdout, nullptr, _IOLBF, 0);   // se o teste cair ou travar, o log mostra até onde foi
	if (const char* l = std::getenv("MGT_LAB"); l != nullptr && *l != 0) {
		if (strcmp(l, "fora") == 0) {   // só o de tirar da loja e devolver (#1855)
			sd = new map_session_data();
			sd->status.account_id = 2000001;
			sd->status.char_id = 150999;
			sd->vars_ok = true;
			sd->regs.vars = i64db_alloc(DB_OPT_BASE);
			sd->group = player_group_db.find(0);
			teste_fora();
			return;
		}
		if (strcmp(l, "loja") == 0) {
			laboratorio_loja();
			return;
		}
		if (strcmp(l, "ficha") == 0) {
			laboratorio_ficha();
			return;
		}
		laboratorio(l);
		return;
	}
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
	for (int32 i = 0; i < 5; ++i)
		put(i, 1201, 1, 901 + i);          // drop, loja, chest, Mercado, Affix Forge
	put(5, 1201, 1, 999);                  // origem desconhecida
	put(6, 1201, 1, 998); sd->inventory.u.items_inventory[6].favorite = 1;
	put(7, 1201, 1, 997); sd->inventory.u.items_inventory[7].refine = 7;
	put(8, 1201, 1, 996); sd->inventory.u.items_inventory[8].card[0] = 4001;
	put(9, 4001, 12, 0);
	put(10, 4147, 1, 0);  // Baphomet: carta de MVP no Álbum nativo
	put(11, 501, 50, 0);                   // poção: ignorada
	sd->inventory.u.items_inventory[0].option[0].id = 1;
	sd->inventory.u.items_inventory[0].option[0].value = 5;
	const int32 all = left();

	auto fresh = []() { cmd("1 list"); return token(); };
	std::string t = fresh();
	cmd("2 sel " + t + " 1");
	cmd("3 go " + t + " 1 1 0");
	check("item de loja recusado", left() == all);
	cmd("19 list");
	check("carta na lista mostra o combo do Album que ainda a pede", midgard::ui_last_reply.find("Caçadores de MVP") != std::string::npos);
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
	// #100: Mercado e bolsa dos companions reciclam; troca de equipamento com companion, não. Níveis de afixo da regra.
	auto said = [](const char* text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
	Sql_QueryStr(mmysql_handle, "INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`detail`,`created_at`) VALUES"
		" (3005,1201,'script','mercado_ctrl',NOW()),(3006,1201,'script','CompanionLoot',NOW()),(3007,1201,'script','CompanionLife',NOW())");
	for (int32 i = 5; i <= 7; ++i)
		put(i, 1201, 1, 3000 + i);
	cmd("43 auto set 1201 7 2 1 3 2");
	check("regra guarda o nivel de afixo", said("[1201,7,2,1,3,2,"));
	cmd("43 auto set 1201 7 2 1 2 1");
	check("regra da conta com afixo ate raro", said("[1201,7,2,1,2,1,"));
	{   // #1789: a mesma regra para vários itens num pedido só, com uma lista que passa dos 255 caracteres
		std::string ids = "501";
		int32 quantos = 0;
		std::vector<int32> pecas;
		for (int32 id = 1202; id < 1500 && quantos < 80; ++id)
			if (const auto d = item_db.find(static_cast<t_itemid>(id)); d != nullptr && d->type == IT_WEAPON) {
				ids += "," + std::to_string(id);
				pecas.push_back(id);
				++quantos;
			}
		cmd("43 auto setm 4 3 1 1 2 " + ids);
		const bool resposta = said(("ok|" + std::to_string(quantos) + "|1|Só equipamentos").c_str()) && said("|501");
		cmd("43 auto get");
		const bool todas = quantos == 80 && std::all_of(pecas.begin(), pecas.end(), [&](int32 id) { return said(("[" + std::to_string(id) + ",4,3,1,1,2,").c_str()); });
		cmd("43 auto setm 4 3 1 1 9 " + std::to_string(pecas[0]));
		const bool escopo = said("ok|0|1|Use quantidades");
		cmd("43 auto setm 4 3");
		const bool curto = said("err|");
		for (const int32 id : pecas)
			cmd("43 auto del " + std::to_string(id));
		ShowInfo("MGT setm recicla: resposta %d todas %d escopo %d curto %d (%d)\n", resposta, todas, escopo, curto, quantos);
		check("setm: a reciclagem grava a regra de todos e recusa o que nao serve", resposta && todas && escopo && curto && !said(("[" + std::to_string(pecas[0]) + ",").c_str()));

		const auto valor = [&](const char* mod, const std::string& chave) {
			mod_store::s_target alvo;
			mod_store::s_value v;
			std::string erro;
			bool tem = false;
			return mod_store::target(mod, mod_store::SCOPE_CHAR, sd, alvo, erro) && mod_store::get(alvo, chave, v, tem, erro) && tem ? v.text : std::string();
		};
		const auto tira = [&](const char* mod, const std::string& chave) {
			mod_store::s_target alvo;
			std::string erro;
			int32 n = 0;
			mod_store::target(mod, mod_store::SCOPE_CHAR, sd, alvo, erro) && mod_store::remove(alvo, chave, n, erro);
		};
		autosell_atcommand(0, sd, "1 setm 5 2 1 2 502,503,99999999,504");
		autostore_atcommand(0, sd, "1 setm 9 4 1 2 0 0 502:3,503:7,504:99");
		const bool vende = valor("auto-sell", "autosell.rule.502") == "5:2:1" && valor("auto-sell", "autosell.rule.504") == "5:2:1" && valor("auto-sell", "autosell.rule.99999999").empty();
		const bool guarda = valor("auto-store", "autostore.rule.502") == "9:4:1:0:0:3" && valor("auto-store", "autostore.rule.503") == "9:4:1:0:0:7" && valor("auto-store", "autostore.rule.504").empty();
		autosell_atcommand(0, sd, "1 set 503 1 0 0 2");
		autostore_atcommand(0, sd, "1 set 503 8 0 1 2 2 3 2");
		const bool um = valor("auto-sell", "autosell.rule.503") == "1:0:0" && valor("auto-store", "autostore.rule.503") == "8:0:1:2:3:2";
		for (const char* id : { "502", "503", "504" }) {
			tira("auto-sell", std::string("autosell.rule.") + id);
			tira("auto-store", std::string("autostore.rule.") + id);
		}
		ShowInfo("MGT setm regras: vende %d guarda %d um %d\n", vende, guarda, um);
		check("setm: Auto Sell e Auto Store gravam todos num pedido, e o de um item continua igual", vende && guarda && um);
		cmd("43 auto get");
	}
	cmd("43 auto list");
	check("mercado e companion reciclam, troca nao", said("[5,1201,1,0,1]") && said("[6,1201,1,0,1]") && !said("[7,1201"));
	// #284, #285: proteções (item_guard). O 6 sai da Kafra; o 5 tem afixo 1 com valor 20.
	sd->inventory.u.items_inventory[5].option[0].id = 1;
	sd->inventory.u.items_inventory[5].option[0].value = 20;
	midgard::item_from_storage(sd, 6);
	midgard::item_guard_ui(0, sd, "45 set 1 18 1");
	check("guarda: afixo protegido com valor minimo", said("\"affix\":[[1,18,1]]") && said("\"kafra\":3") && said("\"inv\":[6]"));
	cmd("46 auto list");
	check("guarda: Kafra e afixo ficam fora da automatica", !said("[5,1201") && !said("[6,1201"));
	cmd("47 list");
	check("guarda: lista manual mostra o motivo", said(",\"affix:1\"]") && said(",\"kafra\"]"));
	midgard::item_guard_ui(0, sd, "48 kafra 2");
	midgard::item_guard_ui(0, sd, "49 set 1 21 1");
	cmd("50 auto list");
	check("guarda: Kafra desligada e valor abaixo do minimo liberam", said("[5,1201") && said("[6,1201"));
	check("guarda: Auto Sell usa o seu bit", midgard::guarded(sd, sd->inventory.u.items_inventory[6], midgard::GUARD_SELL)
		&& !midgard::guarded(sd, sd->inventory.u.items_inventory[5], midgard::GUARD_SELL));
	midgard::item_guard_ui(0, sd, "51 set 1 0 0");
	midgard::item_guard_ui(0, sd, "52 kafra 3");
	// #319: afixo perfeito. 166 (Ranged Physical Damage) tem teto 20 nas Caixas ARPG; 185 é efeito fixo.
	item& perfect = sd->inventory.u.items_inventory[5];
	perfect.option[0].id = 166;
	perfect.option[0].value = 19;
	midgard::item_guard_ui(0, sd, "57 perfect 1");
	check("guarda: perfeito no estado", said("\"perfect\":1"));
	check("guarda: teto gerado", midgard::affix_ceiling(166) == 20 && midgard::affix_ceiling(185) == 0);
	check("guarda: abaixo do teto nao e perfeito", !midgard::guarded(sd, perfect, midgard::GUARD_RECYCLE));
	perfect.option[0].value = 20;
	check("guarda: perfeito protege so o modulo marcado", midgard::guard_why(sd, perfect, midgard::GUARD_RECYCLE) == "perfect:166"
		&& !midgard::guarded(sd, perfect, midgard::GUARD_SELL));
	midgard::item_guard_ui(0, sd, "58 perfect 0");
	check("guarda: perfeito desligado libera", !midgard::guarded(sd, perfect, midgard::GUARD_RECYCLE));
	{   // #1885: porcentagem do máximo alcançável, combinação de favoritos, lote e histórico
		auto g = [](const std::string& s) { midgard::item_guard_ui(0, sd, s.c_str()); };
		auto why = [&](int32 m) { return midgard::guard_why(sd, perfect, m); };
		check("guarda: maximo alcancavel", midgard::affix_top(166) == 20 && midgard::affix_top(41) == 26 && midgard::affix_ceiling(41) == 35 && midgard::affix_top(185) == 0);
		g("70 geral 1 5 90");
		check("guarda: geral no estado", said("\"geral\":[1,5,90]") && said("\"perfect\":5"));
		perfect.option[0].value = 17;
		const bool baixo = why(midgard::GUARD_RECYCLE).empty();
		perfect.option[0].value = 18;
		check("guarda: 90% de 20 e 18, so nos modulos marcados", baixo && why(midgard::GUARD_RECYCLE) == "pct:166" && why(midgard::GUARD_LOOT) == "pct:166" && why(midgard::GUARD_SELL).empty());
		perfect.option[0].id = 41;
		perfect.option[0].value = 23;
		const bool abaixo = why(midgard::GUARD_RECYCLE).empty();
		perfect.option[0].value = 24;
		check("guarda: a porcentagem conta sobre o que da para alcancar (24 de 26)", abaixo && why(midgard::GUARD_RECYCLE) == "pct:41");
		perfect.option[0].id = 185;
		perfect.option[0].value = 0;
		check("guarda: efeito fixo nao entra na regra geral", why(midgard::GUARD_RECYCLE).empty());
		g("71 geral 1 5 49");
		const bool recusa = said("err|");
		g("72 geral 0 3 90");
		check("guarda: geral recusa fora da faixa e desliga guardando os modulos", recusa && said("\"geral\":[0,3,90]") && said("\"perfect\":0"));
		g("73 fav 1 166,17,185");
		check("guarda: favoritos", said("\"fav\":[17,166,185]"));
		g("74 combo 1 3 70 2");
		perfect.option[0].id = 166;
		perfect.option[0].value = 14;
		perfect.option[1].id = 17;
		perfect.option[1].value = 48;
		const bool um = said("\"combo\":[1,3,70,2]") && why(midgard::GUARD_RECYCLE).empty();
		perfect.option[1].value = 49;
		const bool dois = why(midgard::GUARD_RECYCLE) == "combo:166" && why(midgard::GUARD_SELL) == "combo:166" && why(midgard::GUARD_LOOT).empty();
		perfect.option[1].id = 185;
		perfect.option[1].value = 0;
		const bool fixo = why(midgard::GUARD_RECYCLE) == "combo:166";
		g("75 fav 0 185");
		check("guarda: dois favoritos com 70% juntos protegem, e o de efeito fixo conta", um && dois && fixo && why(midgard::GUARD_RECYCLE).empty());
		g("76 combo 0 3 70 2");
		g("77 fav 0 166,17");
		g("78 lote 17:60:7,13:15:7,500:0:3");
		const bool lote = said("\"affix\":[[13,15,7],[17,60,7],[500,0,3]]");
		g("79 lote 17:0:0,x");
		const bool nada = said("err|");
		g("80 lote 17:0:0,13:0:0,500:0:0");
		check("guarda: lote grava, recusa inteiro e apaga", lote && nada && said("\"affix\":[]") && said("\"fav\":[]"));
		perfect.option[0].id = 166;
		perfect.option[0].value = 12;
		perfect.option[1].id = 17;
		perfect.option[1].value = 30;
		midgard::affix_seen(sd, perfect);
		g("81 caiu");
		const bool caiu = said("\"itens\":\"166:12,17:30") && said("\"dias\":");
		perfect.option[0].value = 13;
		midgard::affix_seen(sd, perfect, true);
		g("82 caiu");
		check("guarda: historico do que caiu, caixa separada de monstro", caiu && said("\"itens\":\"166:12,17:30") && said("\"caixas\":\"166:13,17:30"));
		perfect.option[1].id = 0;
		perfect.option[1].value = 0;
	}
	perfect.option[0].id = 1;
	// #1282: carta equipada, ligada de fábrica; vale também para a venda à mão, o chão e o Auto Sell.
	sd->permissions.set(PC_PERM_TRADE);  // sem ela o rAthena não deixa vender nem soltar nada
	item& carded = sd->inventory.u.items_inventory[5];
	const item_data* cd = sd->inventory_data[5];
	check("guarda: sem carta vende e solta", cd != nullptr && !midgard::card_locked(sd, carded) && pc_can_sell_item(sd, &carded, NPCTYPE_SHOP) && pc_candrop(sd, &carded));
	carded.card[2] = 4001;
	check("guarda: carta em qualquer posicao protege", midgard::card_locked(sd, carded) && !pc_can_sell_item(sd, &carded, NPCTYPE_SHOP) && !pc_candrop(sd, &carded)
		&& midgard::guard_why(sd, carded, midgard::GUARD_SELL) == "card" && midgard::guard_why(sd, carded, midgard::GUARD_LOOT).empty());
	midgard::item_guard_ui(0, sd, "60 card 0");
	check("guarda: carta desligada libera", said("\"card\":0") && !midgard::card_locked(sd, carded) && pc_can_sell_item(sd, &carded, NPCTYPE_SHOP) && pc_candrop(sd, &carded));
	midgard::item_guard_ui(0, sd, "61 card 2");
	check("guarda: carta so aceita 0 ou 1", said("err|"));
	midgard::item_guard_ui(0, sd, "62 card 1");
	carded.card[2] = 0;
	carded.card[0] = CARD0_FORGE;
	check("guarda: nome de quem forjou nao e carta", !midgard::card_locked(sd, carded));
	carded.card[0] = 0;
	sd->permissions.reset(PC_PERM_TRADE);
	// #290: pôr e tirar a marca à mão pelo menu do item.
	midgard::item_guard_ui(0, sd, "53 mark 5 1");
	check("guarda: marca a mao", midgard::item_kafra(sd->inventory.u.items_inventory[5].unique_id) && said("ok|[5,6]"));
	midgard::item_guard_ui(0, sd, "54 mark 6 0");
	check("guarda: tira a marca a mao", !midgard::item_kafra(sd->inventory.u.items_inventory[6].unique_id) && said("ok|[5]"));
	midgard::item_guard_ui(0, sd, "55 mark 11 1");
	check("guarda: so equipamento recebe a marca", said("err|"));
	midgard::item_guard_ui(0, sd, "56 mark 5 0");
	for (int32 i = 5; i <= 7; ++i)
		put(i, 0, 0, 0);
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

	// ---- Grade do equipamento comum (DEC-15): Knife é T1 (150%)
	pc_setaccountreg(sd, dust_var, 1000);
	midgard::set_config_int("refine", "tier_1", 150, "teste");
	midgard::set_config_int("refine", "gbase_1", 60, "teste");
	midgard::set_config_int("refine", "ginc_1", 10, "teste");
	put(1, 1000325, 30, 0);
	put(2, 1201, 1, 7002);
	item& common = sd->inventory.u.items_inventory[2];
	common.refine = 15;
	common.card[0] = 4004;
	forge("106 gtry 7002 1201 15 0 600 100 500000 1 0");
	check("grade comum: chance sem a faixa recusada", common.enchantgrade == 0 && jewels() == 30);
	forge("107 list");
	for (int32 f = 0; f < 2 && common.enchantgrade == 0; ++f)
		forge("108 gtry 7002 1201 15 " + std::to_string(f) + " " + std::to_string(std::min(1000, 900 + f * 150)) + " 100 500000 1 0");
	check("grade comum: sobe em ate 2 tentativas, refino volta a 0 e carta fica", common.enchantgrade == 1 && common.refine == 0 && common.card[0] == 4004 && jewels() >= 28);

	// Bônus: uma peça de cada tipo, grade A; mais uma nativa e um acessório, que não somam nada.
	for (int32 i = 0; i < EQI_MAX; ++i)
		sd->equip_index[i] = -1;
	auto wear = [](int32 slot, int32 i, uint32 pos, bool native, auto fits) {
		for (const auto& [id, data] : item_db)
			if (data->flag.gradable == native && (pos == EQP_ACC_L || !data->flag.no_refine) && fits(*data)) {
				put(i, id, 1, 7100 + i);
				sd->inventory.u.items_inventory[i].enchantgrade = 4;
				sd->inventory.u.items_inventory[i].equip = pos;
				sd->equip_index[slot] = static_cast<int16>(i);
				return;
			}
		check("grade comum: item de teste nao encontrado", false);
	};
	auto armor_at = [](uint32 pos) { return [pos](const item_data& d) { return d.type == IT_ARMOR && d.equip == pos; }; };
	auto clear = []() {
		sd->bonus = {};
		sd->indexed_bonus = {};
		sd->base_status = {};
		sd->hprate = sd->sprate = sd->matk_rate = 0;
	};
	wear(EQI_HAND_R, 20, EQP_HAND_R, false, [](const item_data& d) { return d.type == IT_WEAPON && d.subtype == W_1HSWORD && d.matk == 0; });
	wear(EQI_ARMOR, 21, EQP_ARMOR, false, armor_at(EQP_ARMOR));
	wear(EQI_HAND_L, 22, EQP_HAND_L, false, armor_at(EQP_HAND_L));
	wear(EQI_GARMENT, 23, EQP_GARMENT, false, armor_at(EQP_GARMENT));
	wear(EQI_SHOES, 24, EQP_SHOES, false, armor_at(EQP_SHOES));
	wear(EQI_HEAD_TOP, 25, EQP_HEAD_TOP, false, armor_at(EQP_HEAD_TOP));
	wear(EQI_ACC_L, 26, EQP_ACC_L, false, [](const item_data& d) { return d.type == IT_ARMOR && (d.equip & EQP_ACC_L) != 0; });
	auto full = []() {
		return sd->bonus.atk_rate == 10 && sd->base_status.hit == 20 && sd->hprate == 8 + 5 && sd->sprate == 5 && sd->base_status.def == 50
			&& sd->bonus.near_attack_def_rate == 5 && sd->bonus.long_attack_def_rate == 5 && sd->bonus.magic_def_rate == 5
			&& sd->indexed_bonus.subele_script[ELE_ALL] == 5 && sd->base_status.flee == 15 && sd->indexed_bonus.param_bonus[0] == 4 && sd->matk_rate == 0;
	};
	clear();
	midgard::forge_bonus(*sd);
	check("grade comum: bonus de cada peca", full());
	clear();
	midgard::forge_bonus(*sd);
	check("grade comum: recalcular da o mesmo", full());
	wear(EQI_ARMOR, 21, EQP_ARMOR, true, armor_at(EQP_ARMOR));
	wear(EQI_HAND_R, 20, EQP_HAND_R, false, [](const item_data& d) { return d.type == IT_WEAPON && d.subtype == W_2HSTAFF; });
	sd->inventory.u.items_inventory[20].equip = EQP_ARMS;
	sd->equip_index[EQI_HAND_L] = 20;
	clear();
	midgard::forge_bonus(*sd);
	check("grade comum: cajado de 2 maos conta uma vez e armadura nativa nao soma", sd->matk_rate == 10 && sd->bonus.varcastrate == 5 && sd->bonus.atk_rate == 0 && sd->hprate == 5 && sd->base_status.def == 0);
	forge("109 cfgset gk2a_4=12,gk6a_4=0");
	clear();
	midgard::forge_bonus(*sd);
	check("grade comum: valor configurado", sd->matk_rate == 12 && sd->hprate == 0);
	forge("110 cfgset gk4b_1=3");
	check("grade comum: chave sem uso recusada", midgard::ui_last_reply.rfind("err|", 0) == 0);
	forge("111 bonus 1201");
	forge("112 bonus 700024");
	midgard::set_config_int("refine", "enabled", 0, "teste");
	clear();
	midgard::forge_bonus(*sd);
	check("grade comum: modulo desligado nao da bonus", sd->matk_rate == 0);
	midgard::set_config_int("refine", "enabled", 1, "teste");
	// ---- Loja de materiais: receita 0 = joia D (3 Etel Stone + 720 + 100 mil), 11 = Oridecon por 5 brutos
	for (int32 i = 0; i < 30; ++i)
		put(i, 0, 0, 0);
	auto total = [](t_itemid id) { int32 n = 0; for (const item& it : sd->inventory.u.items_inventory) n += it.nameid == id ? it.amount : 0; return n; };
	sd->status.zeny = 1000000;
	put(0, 1000322, 31, 0);
	put(1, 1000323, 1, 0);
	forge("120 shop");
	forge("121 quote 0 2 0");
	forge("122 buy 0 2 0 200000 0");
	check("loja: sem cadeia faltam materiais", total(1000325) == 0 && sd->status.zeny == 1000000 && total(1000323) == 1);
	forge("123 quote 0 2 1");                 // 5 pedras + 2 joias comuns + 2 joias D = 712 mil, 25 Etel Dust
	forge("124 buy 0 2 1 700000 0");
	check("loja: preco diferente recusado", total(1000325) == 0 && sd->status.zeny == 1000000);
	forge("125 buy 0 2 1 712000 0");
	check("loja: compra em cadeia", total(1000325) == 2 && sd->status.zeny == 288000 && total(1000322) == 6 && total(1000323) == 0 && total(720) == 0);
	forge("126 buy 0 2 1 712000 0");
	check("loja: pedido repetido nao cobra", total(1000325) == 2 && sd->status.zeny == 288000);
	forge("127 quote 18 1 1");                // Etherdeocon sem Oridecon: cadeia pede o bruto, nunca paga 80 mil
	check("loja: cadeia nao compra minerio caro", midgard::ui_last_reply.find("\"lack\":{\"756\":5}") != std::string::npos);
	put(5, 756, 7, 0);
	put(6, 756, 4, 0);
	sd->inventory.u.items_inventory[6].bound = 1;
	forge("128 buy 11 2 0 0 0");
	check("loja: junta pilhas separadas", total(984) == 2 && total(756) == 1);
	forge("129 quote 12 99 0");
	forge("130 buy 12 99 0 7920000 2");
	check("loja: sem zeny recusado", total(984) == 2 && sd->status.zeny == 288000);
	forge("131 buy 10 -5 0 0 0");
	forge("132 buy 99 1 0 0 0");
	const int32 limit = sd->max_weight;
	sd->max_weight = sd->weight;
	forge("133 buy 9 1 0 200 0");
	sd->max_weight = limit;
	check("loja: peso e quantidade invalidos recusados", total(1010) == 0 && total(1011) == 0 && sd->status.zeny == 288000);
	// ---- Encantamento (DEC-17): arco 700024 (2 vagas, grade nativa, Selo na 3): sobra a posição 2
	for (int32 i = 0; i < 30; ++i)
		put(i, 0, 0, 0);
	sd->status.zeny = 100000000;
	pc_setaccountreg(sd, dust_var, 10000);
	midgard::set_config_int("refine", "ebase_2", 0, "teste");
	midgard::set_config_int("refine", "einc_2", 100, "teste");
	put(0, 700024, 1, 8001);
	item& eb = sd->inventory.u.items_inventory[0];
	eb.card[0] = 4399;
	eb.card[1] = 4117;
	eb.card[3] = 59901;
	eb.refine = 10;
	eb.option[0].id = 1;
	const std::string b0 = "8001 700024 4399.4117.0.59901 ";
	forge("140 elist");
	forge("141 etry " + b0 + "-1 1 1 0 1000 50 250000");
	check("encantar: sem grade recusado", eb.card[2] == 0 && sd->status.zeny == 100000000);
	eb.enchantgrade = 1;
	forge("142 etry " + b0 + "-1 4 1 0 1000 50 250000");
	check("encantar: linha de outra peca recusada", eb.card[2] == 0 && sd->status.zeny == 100000000);
	forge("143 etry " + b0 + "-1 1 1 0 1000 50 250000");
	check("encantar: nivel 1 e mantem cartas, Selo, refino e afixo", eb.card[0] == 4399 && eb.card[1] == 4117 && eb.card[2] == 4832 && eb.card[3] == 59901 && eb.refine == 10 && eb.option[0].id == 1
		&& eb.enchantgrade == 1 && sd->status.zeny == 99750000 && pc_readaccountreg(sd, dust_var) == 9950);
	forge("144 etry " + b0 + "-1 1 1 0 1000 50 250000");
	check("encantar: pedido repetido nao cobra", sd->status.zeny == 99750000);
	const std::string b1 = "8001 700024 4399.4117.4832.59901 ";
	forge("145 etry " + b1 + "2 1 2 0 0 100 500000");
	check("encantar: nivel acima da grade recusado", eb.card[2] == 4832 && sd->status.zeny == 99750000);
	eb.enchantgrade = 2;
	forge("146 etry " + b1 + "-1 0 1 0 1000 50 250000");
	check("encantar: sem posicao livre recusado", eb.card[2] == 4832 && sd->status.zeny == 99750000);
	forge("147 etry " + b1 + "3 0 1 0 1000 50 250000");
	forge("148 erem " + b1 + "3 100000");
	forge("149 erem " + b1 + "1 100000");
	check("encantar: Selo e carta nunca sao alterados", eb.card[3] == 59901 && eb.card[1] == 4117 && sd->status.zeny == 99750000);
	forge("150 elist");
	forge("151 etry " + b1 + "2 1 2 0 0 100 500000");
	check("encantar: falha preserva e cobra", eb.card[2] == 4832 && sd->status.zeny == 99250000 && pc_readaccountreg(sd, dust_var) == 9850);
	forge("152 etry " + b1 + "2 0 1 0 1000 50 250000");
	check("encantar: trocar de linha recomeca no nivel 1", eb.card[2] == 4766 && sd->status.zeny == 99000000);
	forge("153 erem 8001 700024 4399.4117.4766.59901 2 100000");
	check("encantar: remove so o encantamento", eb.card[2] == 0 && eb.card[3] == 59901 && eb.card[0] == 4399 && sd->status.zeny == 98900000);
	// Capacete comum de 1 vaga: dois encantamentos, sem repetir a linha
	wear(EQI_HEAD_TOP, 1, EQP_HEAD_TOP, false, [](const item_data& d) { return d.type == IT_ARMOR && d.equip == EQP_HEAD_TOP && d.slots == 1; });
	for (int32 i = 0; i < EQI_MAX; ++i)
		sd->equip_index[i] = -1;
	item& hat = sd->inventory.u.items_inventory[1];
	hat.equip = 0;
	hat.unique_id = 8002;
	hat.enchantgrade = 2;
	const std::string h0 = "8002 " + std::to_string(hat.nameid);
	forge("160 etry " + h0 + " 0.0.0.0 -1 9 1 0 1000 50 250000");
	forge("161 etry " + h0 + " 0.0.0.4701 -1 9 1 0 1000 50 250000");
	check("encantar: linha repetida recusada", hat.card[3] == 4701 && hat.card[2] == 0);
	forge("162 etry " + h0 + " 0.0.0.4701 -1 13 1 0 1000 50 250000");
	forge("163 etry " + h0 + " 0.0.4721.4701 -1 14 1 0 1000 50 250000");
	check("encantar: no maximo dois por peca", hat.card[3] == 4701 && hat.card[2] == 4721 && hat.card[1] == 0 && hat.card[0] == 0);
	put(2, 450270, 1, 8003);
	sd->inventory.u.items_inventory[2].enchantgrade = 4;
	forge("164 etry 8003 450270 0.0.0.0 -1 6 1 0 1000 50 250000");
	check("encantar: peca com encantamento oficial recusada", sd->inventory.u.items_inventory[2].card[3] == 0);
	// ---- Encantamento oficial (DEC-18): Snowflower Boots 470115 (grupo 28) e Dim Glacier Armor 450270 (grupo 95, com Selo)
	for (int32 i = 0; i < 30; ++i)
		put(i, 0, 0, 0);
	sd->status.zeny = 100000000;
	pc_setaccountreg(sd, dust_var, 2100);
	put(0, 470115, 1, 8101);
	put(1, 450270, 1, 8102);
	put(2, 1000738, 1, 0);                  // Ice Magic Stone (Physical Force)
	item& boots = sd->inventory.u.items_inventory[0];
	item& plate = sd->inventory.u.items_inventory[1];
	boots.refine = plate.refine = 10;
	boots.option[0].id = 1;
	plate.card[3] = 59902;
	forge("170 elist");
	forge("171 oget 8101");
	forge("172 otry 8101 470115 0.0.0.0 28 p 311119 d 500 5000000");
	check("oficial: opcao de outra posicao recusada", boots.card[3] == 0 && sd->status.zeny == 100000000);
	forge("173 otry 8101 470115 0.0.0.0 28 p 311113 d 1 5000000");
	check("oficial: preco diferente recusado", boots.card[3] == 0 && sd->status.zeny == 100000000);
	forge("174 otry 8101 470115 0.0.0.0 28 p 311113 m 0 0");
	check("oficial: sem material recusado", boots.card[3] == 0);
	forge("175 otry 8101 470115 0.0.0.0 28 p 311113 d 500 5000000");
	check("oficial: escolhe com dust e preserva o item", boots.card[3] == 311113 && boots.refine == 10 && boots.option[0].id == 1 && sd->status.zeny == 95000000 && pc_readaccountreg(sd, dust_var) == 1600);
	forge("176 otry 8101 470115 0.0.0.0 28 p 311113 d 500 5000000");
	check("oficial: pedido repetido nao cobra", sd->status.zeny == 95000000);
	forge("177 otry 8101 470115 0.0.0.311113 28 p 311119 m 0 0");
	check("oficial: escolhe com material", boots.card[2] == 311119 && total(1000738) == 0 && sd->status.zeny == 95000000 && pc_readaccountreg(sd, dust_var) == 1600);
	forge("178 otry 8101 470115 0.0.311119.311113 28 p 311122 d 1000 10000000");
	check("oficial: terceiro custa mais", boots.card[1] == 311122 && boots.card[0] == 0 && pc_readaccountreg(sd, dust_var) == 600);
	forge("179 orem 8101 470115 0.311122.311119.311113 28 1000000");
	check("oficial: remove so o ultimo", boots.card[1] == 0 && boots.card[2] == 311119 && boots.card[3] == 311113 && sd->status.zeny == 84000000);
	forge("180 oget 8102");
	const size_t first = midgard::ui_last_reply.find("\"pick\":[[") + 9;
	const std::string def = midgard::ui_last_reply.substr(first, midgard::ui_last_reply.find(',', first) - first);
	forge("181 otry 8102 450270 0.0.0.59902 95 p " + def + " d 500 5000000");
	check("oficial: o Selo muda de lugar", std::to_string(plate.card[3]) == def && plate.card[1] == 59902 && plate.card[2] == 0);
	forge("182 otry 8102 450270 0.59902.0." + def + " 95 u 3 d 100 1600000");
	check("oficial: preco de subir errado recusado", std::to_string(plate.card[3]) == def);
	pc_setaccountreg(sd, dust_var, 1000);
	forge("183 otry 8102 450270 0.59902.0." + def + " 95 u 3 d 200 1600000");
	check("oficial: sobe de nivel", plate.card[3] != 0 && std::to_string(plate.card[3]) != def && plate.card[1] == 59902 && pc_readaccountreg(sd, dust_var) == 800);
	plate.card[2] = 4832;                   // pedra qualquer ocupando a segunda
	forge("184 oget 8102");
	check("oficial: com Selo nao cabe o terceiro", midgard::ui_last_reply.find("\"spot\":-1") != std::string::npos);
	forge("185 orem 8102 450270 0.59902.4832." + std::to_string(plate.card[3]) + " 95 1000000");
	check("oficial: pedra de fora nao e removida", plate.card[2] == 4832 && plate.card[1] == 59902);
	for (const auto& [key, g] : item_enchant_db)
		if (key == 1)
			put(3, g->target_item_ids.front(), 1, 8103);
	item& suit = sd->inventory.u.items_inventory[3];
	const std::string s0 = "8103 " + std::to_string(suit.nameid) + " 0.0.0.0 1 r 0 d 200 2000000";
	forge("186 otry " + s0);
	check("oficial: refino minimo", suit.card[3] == 0);
	suit.refine = 7;
	forge("187 otry " + s0);
	check("oficial: sorteio", suit.card[3] != 0 && suit.card[2] == 0 && pc_readaccountreg(sd, dust_var) == 600);

	// ---- Observatório: as oficinas entram nas métricas
	midgard::observatory_flush();
	auto sum = [](const char* what, const char* where) {
		int64 n = -1;
		char* data = nullptr;
		if (SQL_SUCCESS == Sql_QueryStr(mmysql_handle, (std::string("SELECT COALESCE(SUM(") + what + "), 0) FROM `midgard_metric_hour` WHERE `char_id` = 150999 AND " + where).c_str()) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			Sql_GetData(mmysql_handle, 0, &data, nullptr);
			n = data != nullptr ? std::atoll(data) : -1;
			Sql_FreeResult(mmysql_handle);
		}
		return n;
	};
	check("observatorio: encantamentos e dust", sum("`qty`", "`metric`='workshop' AND `kind`='enchant'") == 5 && sum("`amount_in`", "`metric`='workshop' AND `kind`='enchant'") == 4 && sum("`amount_out`", "`metric`='dust' AND `kind`='enchant'") == 300);
	check("observatorio: zeny por origem", sum("`amount_out`", "`metric`='zeny' AND `detail`='forge:enchant'") == 1600000 && sum("`amount_out`", "`metric`='zeny' AND `detail`='forge:buy'") == 712000 && sum("`qty`", "`metric`='zeny' AND `kind`='consume' AND `detail`=''") == 0);
	check("observatorio: materiais, reciclagem e essencia", sum("`amount_out`", "`metric`='material' AND `kind`='buy' AND `detail`='1000322'") == 25 && sum("`amount_in`", "`metric`='essence' AND `kind`='recycle'") == 18 && sum("`amount_out`", "`metric`='essence' AND `kind`='cards'") == 6);
	ShowInfo("MGT oficinas: enc %d, dust %d, zeny %d, buy %d, ess %d/%d\n", (int32)sum("`qty`", "`metric`='workshop' AND `kind`='enchant'"), (int32)sum("`amount_out`", "`metric`='dust' AND `kind`='enchant'"),
		(int32)sum("`amount_out`", "`metric`='zeny' AND `detail`='forge:enchant'"), (int32)sum("`amount_out`", "`metric`='zeny' AND `detail`='forge:buy'"), (int32)sum("`amount_in`", "`metric`='essence'"), (int32)sum("`amount_out`", "`metric`='essence'"));
	// ---- Bestiário (DEC-19)
	auto best = [](const std::string& s) { midgard::bestiary_ui(0, sd, s.c_str()); };
	auto has = [](const char* text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
	mob_data* md = new mob_data();
	spawn_data* spawn = new spawn_data();
	md->spawn = spawn;
	md->mob_id = 1002;                      // Poring: Plant
	pc_setaccountreg(sd, dust_var, 0);
	for (int32 k = 0; k < 24; ++k)
		midgard::bestiary_kill(*md, sd);
	md->spawn = nullptr;
	midgard::bestiary_kill(*md, sd);
	md->id = 77;
	md->level = 1;
	md->db = mob_db.find(1002);
	md->status.max_hp = 100;
	md->status.hp = 50;
	safestrncpy(md->name, "Poring", NAME_LENGTH);
	check("alvo: sem rank o HP nao vai para a tela", midgard::bestiary_target(*sd, *md) == "77 1002 1 0 0 2 0 0 Poring");
	best("200 list");
	check("bestiario: invocado nao conta", has("[1002,24,0]") && has("\"total\":0") && has("\"dust\":0,"));
	md->spawn = spawn;
	midgard::bestiary_kill(*md, sd);
	best("201 list");
	check("bestiario: rank C", has("[1002,25,0]") && has("\"total\":1,") && has("\"dust\":5,"));
	check("alvo: rank C mostra o HP", midgard::bestiary_target(*sd, *md) == "77 1002 1 0 1 2 50 100 Poring");
	md->status.hp = 76;
	check("alvo: faixa de HP", midgard::bestiary_target(*sd, *md) == "77 1002 1 0 1 4 76 100 Poring");
	best("202 claim");
	best("203 claim");
	check("bestiario: recompensa uma vez so", pc_readaccountreg(sd, dust_var) == 5 && has("err|"));
	md->mob_id = 1038;                      // Osiris: MVP, Undead
	for (int32 k = 0; k < 20; ++k)
		midgard::bestiary_kill(*md, sd);
	best("204 list");
	check("bestiario: MVP vale o triplo", has("\"total\":19,") && has("\"dust\":70,"));
	// MVP com respawn pelas Caçadas: nasce por script, mas conta; e aparece no catálogo com o mapa.
	md->spawn = nullptr;
	midgard::bestiary_kill(*md, sd);
	safestrncpy(md->npc_event, "cacadas_mvp::OnMvpDead", sizeof(md->npc_event));
	midgard::bestiary_kill(*md, sd);
	md->npc_event[0] = 0;
	md->spawn = spawn;
	best("2041 list");
	check("bestiario: MVP das Cacadas conta, invocado nao", has("[1038,21,0]"));
	mapreg_setreg(reference_uid(add_str("$@ccm_mob"), 0), 1038);
	mapreg_setregstr(reference_uid(add_str("$@ccm_map$"), 0), "moc_pryd04");
	best("2042 get 1038");
	check("bestiario: mapa do MVP das Cacadas", has("[\"moc_pryd04\","));
	midgard::set_config_int("bestiary", "gt_1", 10, "teste");
	midgard::set_config_int("bestiary", "gt_2", 15, "teste");
	clear();
	midgard::bestiary_bonus(*sd);
	check("bestiario: bonus de raca e marcos", sd->right_weapon.addrace[RC_UNDEAD] == 1 && sd->indexed_bonus.magic_addrace[RC_UNDEAD] == 1 && sd->right_weapon.addrace[RC_PLANT] == 0 && sd->hprate == 1 && sd->bonus.eatk == 10 && sd->bonus.ematk == 10);
	// Maestria (DEC-20): luta sem morte e sem Auto Caça dá as três estrelas; a seguinte, com morte, não tira nenhuma.
	md->id = 110999999;
	md->db = mob_db.find(1038);
	md->m = sd->m = 0;
	md->status = md->db->status;  // traz a marca de MVP
	md->status.hp = 1000;
	md->status.max_hp = 1000000;
	sd->type = BL_PC;
	midgard::mvp_hit(*md, sd, 100);
	midgard::mvp_player_dead(*sd);
	midgard::bestiary_kill(*md, sd, true);
	best("2043 list");
	check("maestria: morreu na luta, sem a estrela 2", has("[1038,5,") && has("\"stars\":2,"));
	midgard::mvp_hit(*md, sd, 100);
	midgard::bestiary_kill(*md, sd, false);
	midgard::bestiary_kill(*md, sd, true);
	best("2044 list");
	check("maestria: morte por comando nao da estrela", has("\"stars\":2,"));
	midgard::mvp_hit(*md, sd, 100);
	midgard::bestiary_kill(*md, sd, true);
	best("2045 list");
	check("maestria: tres estrelas e variedade", has("[1038,7,") && has("\"stars\":3,") && has("\"variety\":1,"));
	midgard::set_config_int("bestiary", "st_1", 3, "teste");
	midgard::set_config_int("bestiary", "vt_1", 1, "teste");
	clear();
	sd->right_weapon.addclass[CLASS_BOSS] = 0;
	midgard::bestiary_bonus(*sd);
	check("maestria: bonus contra chefes", sd->right_weapon.addclass[CLASS_BOSS] == 1 && sd->indexed_bonus.magic_addclass[CLASS_BOSS] == 1 && sd->indexed_bonus.subclass[CLASS_BOSS] == 1);
	midgard::bestiary_flush();
	midgard::bestiary_init();
	best("205 list");
	check("maestria: gravada e relida do banco", has("[1038,7,") && has("\"stars\":3,"));
	check("bestiario: gravado e relido do banco", has("[1002,25,") && has("[1038,24,0]") && has("\"total\":19,"));
	midgard::set_config_int("bestiary", "enabled", 0, "teste");
	clear();
	midgard::bestiary_bonus(*sd);
	midgard::bestiary_kill(*md, sd);
	check("bestiario: desligado nao da bonus", sd->hprate == 0);
	midgard::set_config_int("bestiary", "enabled", 1, "teste");
	best("206 get 1002");
	best("207 cat");
	best("208 maps");
	// MVP de instância (DEC-28): conta por evento de script, e chefe das Caçadas ou sem evento não.
	md->spawn = nullptr;
	md->mob_id = 20346;
	md->db = mob_db.find(20346);
	for (const char* event : { "", "cacadas_ctrl::OnChampDead", "#os_occupation_control#1::OnBossKill" }) {
		safestrncpy(md->npc_event, event, sizeof(md->npc_event));
		midgard::bestiary_kill(*md, sd, true);
	}
	best("2046 list");
	check("bestiario: MVP de instancia conta uma vez, invocado e Cacadas nao", has("[20346,1,0]"));
	best("2047 cat");
	check("bestiario: MVP de instancia no catalogo", has("[20346,\"Miguel\",115,"));
	md->npc_event[0] = 0;
	md->spawn = spawn;
	md->mob_id = 1038;
	md->db = mob_db.find(1038);
	// ---- Legado (DEC-21)
	auto leg = [](const std::string& s) { midgard::legacy_ui(0, sd, s.c_str()); };
	bool mapped = true;  // os 18 caminhos, pela 4ª classe; Windhawk, Warlock, Blacksmith e Alchemist são os do usuário
	const std::pair<int32, int32> jobs[] = { { 4252, 0 }, { 4258, 1 }, { 4255, 2 }, { 4261, 3 }, { 4253, 4 }, { 4259, 5 }, { 4256, 6 }, { 4262, 7 }, { 4257, 8 }, { 4263, 9 }, { 4264, 9 }, { 4254, 10 }, { 4260, 11 },
		{ 4302, 12 }, { 4303, 13 }, { 4304, 14 }, { 4305, 14 }, { 4306, 15 }, { 4307, 16 }, { 4308, 17 }, { 4061, 2 }, { 10, 4 }, { 18, 5 }, { 24, 15 }, { 25, 14 }, { 23, 16 }, { 0, -1 }, { 1, -1 } };
	for (const auto& [job, path] : jobs)
		if (midgard::legacy_path(static_cast<uint16>(job)) != path) {
			mapped = false;
			ShowInfo("MGT legado: job %d caminho %d, esperado %d\n", job, midgard::legacy_path(static_cast<uint16>(job)), path);
		}
	check("legado: classes nos caminhos certos", mapped);
	pc_setaccountreg(sd, dust_var, 0);
	sd->status.class_ = 4257;
	sd->status.base_level = 247;
	clear();
	midgard::legacy_bonus(*sd);
	check("legado: Windhawk 247 da DEX +4 e nenhum EXP para o maior", sd->indexed_bonus.param_bonus[4] == 4 && sd->indexed_bonus.expaddrace[RC_ALL] == 0);
	sd->status.class_ = 10;
	sd->status.base_level = 94;
	clear();
	midgard::legacy_bonus(*sd);
	check("legado: personagem menor recebe tudo e EXP", sd->indexed_bonus.param_bonus[4] == 4 && sd->bonus.eatk == 3 && sd->indexed_bonus.expaddrace[RC_ALL] == 25);
	leg("209 chars");
	check("legado: personagens da conta com aparencia", has("ok|[") && !has("err|"));
	leg("210 list");
	check("legado: dust a receber", has("\"owed\":3100,"));
	leg("211 claim");
	leg("212 claim");
	check("legado: paga uma vez so", pc_readaccountreg(sd, dust_var) == 3100 && has("err|"));
	sd->status.class_ = 4257;
	sd->status.base_level = 1;
	midgard::legacy_flush();
	midgard::legacy_init();
	clear();
	midgard::legacy_bonus(*sd);
	leg("213 list");
	check("legado: rank nao diminui e volta do banco", has("[247,") && has("[94,") && sd->indexed_bonus.param_bonus[4] == 4);
	// ---- Tabuleiro (DEC-22): Windhawk com 4 casas e Meister com 1
	leg("220 board");
	check("tabuleiro: 5x5 com as pecas da conta", has("\"r\":2,") && has("\"have\":2,") && has("\"saved\":{}") && has("\"loose\":[]"));
	leg("221 btry e10fei40ed");
	check("tabuleiro: pecas ligadas contam por regiao", has("\"cells\":[5,0,0,0]") && has("\"loose\":[]"));
	leg("222 btry i40ed");
	check("tabuleiro: peca solta nao vale", has("\"cells\":[0,0,0,0]") && has("\"loose\":[8]"));
	leg("223 bsave i40ed");
	check("tabuleiro: salvar recusa peca solta", has("err|"));
	leg("224 btry e20fec10gfi40ffi40fg");
	check("tabuleiro: sem rank, em cima do centro e fora da borda nao valem", has("\"cells\":[0,0,0,0]") && has("\"loose\":[4,2,8,8]"));
	leg("225 bsave i49ff");
	check("tabuleiro: texto invalido recusado", has("err|Tabuleiro"));
	sd->canlog_tick = gettick();
	leg("226 bsave e10fei40ed");
	check("tabuleiro: nao muda em luta", has("err|Em luta"));
	sd->canlog_tick = 0;
	leg("227 bsave e10fei40ed");
	midgard::legacy_init();
	clear();
	midgard::legacy_bonus(*sd);
	check("tabuleiro: salvo, relido e com ATK +10", sd->bonus.eatk == 3 + 10);
	leg("228 bauto 0");
	const std::string idea = midgard::ui_last_reply.substr(midgard::ui_last_reply.find("ok|\"") + 4);
	leg("229 btry " + idea.substr(0, idea.find('"')));
	check("tabuleiro: sugestao de ataque valida e completa", has("\"cells\":[5,0,0,0]") && has("\"loose\":[]"));
	const t_tick began = gettick_nocache();
	std::string packed;
	sd->status.base_level = 260;
	for (const auto& [job, path] : jobs)
		if (path >= 0) {
			sd->status.class_ = static_cast<int16>(job);
			midgard::legacy_bonus(*sd);
		}
	leg("230 board");
	check("tabuleiro: 11x11 com as 18 classes", has("\"r\":5,") && has("\"have\":18,"));
	leg("231 bauto 4");
	packed = midgard::ui_last_reply.substr(midgard::ui_last_reply.find("ok|\"") + 4);
	packed = packed.substr(0, packed.find('"'));
	leg("232 bsave " + packed);
	check("tabuleiro: 18 pecas cabem e salvam", has("ok|") && has("\"loose\":[]") && packed.size() == 90);
	ShowInfo("MGT tabuleiro cheio: %s em %d ms: %s\n", packed.c_str(), static_cast<int32>(gettick_nocache() - began), midgard::ui_last_reply.c_str());
	// ---- Arsenal (DEC-23)
	auto ars = [](const std::string& s) { midgard::arsenal_ui(0, sd, s.c_str()); };
	ars("240 cat");
	check("arsenal: catalogo com arma e sem carta", has("[1202,") && !has("[4001,"));
	ars("241 list");
	check("arsenal: comeca vazio", has("\"have\":[]") && has("\"points\":0,") && has("\"now\":[0,0]"));
	{
		midgard::origin_scope ground("ground", 0);
		midgard::item_born(sd, 0, LOG_TYPE_PICKDROP_PLAYER);
	}
	midgard::item_born(sd, 0, LOG_TYPE_NPC);
	ars("242 list");
	check("arsenal: item largado e comprado nao contam", has("\"have\":[]"));
	const t_itemid held = sd->inventory.u.items_inventory[0].nameid;
	sd->inventory.u.items_inventory[0].nameid = 1202;
	midgard::set_config_int("arsenal", "gt_1", 1, "teste");
	midgard::set_config_int("arsenal", "gt_2", 1, "teste");
	midgard::set_config_int("arsenal", "gt_3", 1, "teste");
	{
		midgard::origin_scope drop("mob_drop", 1002);
		midgard::item_born(sd, 0, LOG_TYPE_PICKDROP_PLAYER);
		midgard::item_born(sd, 0, LOG_TYPE_PICKDROP_PLAYER);
	}
	sd->inventory.u.items_inventory[0].nameid = held;
	ars("243 list");
	check("arsenal: drop de monstro registra uma vez e os marcos somam", has("\"have\":[1202]") && has("\"now\":[9,5]"));
	sd->indexed_bonus.dropaddrace[RC_ALL] = 0;
	midgard::arsenal_bonus(*sd);
	check("arsenal: bonus de drop 3 + 6", sd->indexed_bonus.dropaddrace[RC_ALL] == 9);
	int64 extra = 0;
	for (int32 i = 0; i < 20; ++i)
		extra += midgard::arsenal_recycle(*sd, 4);
	check("arsenal: reciclagem guarda a fracao (5% de 80 = 4)", extra == 4);
	midgard::arsenal_flush();
	ars("244 claim");
	const bool paid = has("ok|");
	ars("245 claim");
	check("arsenal: paga uma vez so", paid && has("err|"));
	midgard::arsenal_init();
	ars("246 list");
	check("arsenal: gravado e relido do banco", has("\"have\":[1202]"));
	ars("247 get 1202");
	check("arsenal: mostra quem derruba e os mapas", has("\"mobs\":[[") && has(",0,[[\""));
	ars("248 maps");
	check("arsenal: colecoes por mapa", has("ok|[[\""));
	// ---- Item recriado por NPC herda a origem (#40, #41)
	Sql_QueryStr(mmysql_handle, "INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`origin_ref`,`created_at`) VALUES (7001,1202,'mob_drop',1002,NOW())");
	midgard::item_touched(7001);
	auto rows = [](const char* sql) {
		char* d = nullptr;
		int32 n = -1;
		if (SQL_SUCCESS == Sql_QueryStr(mmysql_handle, sql) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			n = d != nullptr ? std::atoi(d) : -1;
		}
		Sql_FreeResult(mmysql_handle);
		return n;
	};
	put(1, 1202, 1, 7002);
	midgard::item_inherit(7001, 1202);
	midgard::item_born(sd, 1, LOG_TYPE_SCRIPT);
	check("heranca: origem e marca de alterado", rows("SELECT COUNT(*) FROM `midgard_item_origin` WHERE `unique_id` = 7002 AND `origin` = 'mob_drop' AND `origin_ref` = 1002") == 1
		&& rows("SELECT COUNT(*) FROM `midgard_item_touched` WHERE `unique_id` = 7002") == 1);
	put(1, 1202, 1, 7003);
	midgard::item_born(sd, 1, LOG_TYPE_NPC);
	midgard::item_inherit(7001, 1201);
	put(1, 1202, 1, 7004);
	midgard::item_born(sd, 1, LOG_TYPE_NPC);
	midgard::flush_item_origins();
	check("heranca: vale uma vez e so para o mesmo item", rows("SELECT COUNT(*) FROM `midgard_item_origin` WHERE `unique_id` IN (7003, 7004) AND `origin` = 'npc_shop'") == 2);
	// ---- Poderes do Legado (DEC-26); aqui todos os caminhos estao no rank S
	sd->reseff.clear();
	sd->indexed_bonus.ignore_def_by_race[RC_ALL] = 0;
	sd->bonus.delayrate = 0;
	sd->bonus.double_rate = 0;
	sd->battle_status.patk = sd->base_status.patk = 0;
	sd->percent_hp_regen.clear();
	sd->bonus.varcastrate = sd->bonus.perfect_hit_add = sd->bonus.long_attack_atk_rate = sd->bonus.crit_atk_rate = sd->bonus.add_heal2_rate = 0;
	sd->bonus.unbreakable_equip = 0;
	sd->bonus.unstripable_equip = 0;
	sd->special_state.no_walk_delay = sd->special_state.no_knockback = 0;
	sd->indexed_bonus.subclass[CLASS_BOSS] = 0;
	midgard::legacy_bonus(*sd);
	check("poderes: bonus nativos no rank S", sd->indexed_bonus.ignore_def_by_race[RC_ALL] == 15 && sd->reseff.size() == 5 && sd->bonus.delayrate == 15 && sd->bonus.double_rate == 25 && sd->base_status.patk == 8
		&& sd->percent_hp_regen.size() == 1 && sd->bonus.get_zeny_rate == 25);
	// DEC-33: caminhos com vários efeitos (Arch Mage, Meister, Biolo, Inquisitor, Windhawk). Só os poderes: o Tabuleiro e os MVPs
	// também somam em alguns destes campos.
	sd->bonus.varcastrate = sd->bonus.perfect_hit_add = sd->bonus.long_attack_atk_rate = sd->bonus.crit_atk_rate = sd->bonus.add_heal2_rate = 0;
	sd->bonus.fixcastrate = 0;
	sd->indexed_bonus.subclass[CLASS_BOSS] = 0;
	{
		midgard::board_ranks ranks;
		if (midgard::legacy_ranks(*sd, ranks))
			midgard::power_bonus(*sd, ranks);
	}
	ShowInfo("MGT poderes: cast=%d hit=%d long=%d crit=%d heal=%d boss=%d endure=%d knock=%d\n", sd->bonus.varcastrate, sd->bonus.perfect_hit_add, sd->bonus.long_attack_atk_rate,
		sd->bonus.crit_atk_rate, sd->bonus.add_heal2_rate, sd->indexed_bonus.subclass[CLASS_BOSS], sd->special_state.no_walk_delay, sd->special_state.no_knockback);
	check("poderes: pacotes no rank S", sd->bonus.varcastrate == 10 && sd->bonus.fixcastrate == -15 && sd->bonus.perfect_hit_add == 10 && sd->bonus.long_attack_atk_rate == 10 && sd->bonus.crit_atk_rate == 15
		&& sd->bonus.add_heal2_rate == 15 && sd->indexed_bonus.subclass[CLASS_BOSS] == 10 && sd->special_state.no_walk_delay && sd->special_state.no_knockback);
	check("poderes: inquebravel e sem strip", (sd->bonus.unbreakable_equip & (EQP_WEAPON | EQP_ARMOR | EQP_HELM | EQP_SHIELD | EQP_GARMENT | EQP_SHOES)) == (EQP_WEAPON | EQP_ARMOR | EQP_HELM | EQP_SHIELD | EQP_GARMENT | EQP_SHOES)
		&& (sd->bonus.unstripable_equip & (EQP_WEAPON | EQP_ARMOR | EQP_HELM | EQP_SHIELD)) == (EQP_WEAPON | EQP_ARMOR | EQP_HELM | EQP_SHIELD));
	check("poderes: Discount e Overcharge 10, velocidade 15", midgard::power_skill(sd, MC_DISCOUNT) == 10 && midgard::power_skill(sd, MC_OVERCHARGE) == 10 && midgard::power_speed(*sd) == 15
		&& pc_modifybuyvalue(sd, 1000) == 760 && pc_modifysellvalue(sd, 1000) == 1240);
	const std::shared_ptr<s_player_group> group = sd->group;
	sd->group = player_group_db.find(0);
	leg("260 pset 7,1,1,2,3,4,5");
	check("poderes: configurar exige GM", has("err|") && midgard::power_skill(sd, MC_OVERCHARGE) == 10);
	sd->group = player_group_db.find(99);
	leg("261 pset 7,1,1,2,3,4,11");
	check("poderes: valor fora do limite recusado", has("err|Use de 0 a 10"));
	leg("262 pset 7,1,1,2,3,4,5");
	check("poderes: valor novo vale na hora", has("ok|1") && midgard::power_skill(sd, MC_OVERCHARGE) == 5 && pc_modifysellvalue(sd, 1000) == 1150);
	leg("263 pset 7,0,1,2,3,4,5");
	check("poderes: desligar um poder", midgard::power_skill(sd, MC_OVERCHARGE) == 0 && pc_modifysellvalue(sd, 1000) == 1000);
	leg("264 pcfg");
	check("poderes: painel mostra atual e padrao", has("\"def\":[[3,6,9,12,15]") && has("[1,2,3,4,5]") && has("\"on\":[1,1,1,1,1,1,1,0,1,") && has("\"path\":[0,1,2,2,2,3,3,4,4,4,5,5,5,6,7,7,7,7,8,8,8,9,"));
	sd->group = group;
	check("poderes: morte sem agressor nao gasta a Segunda chance", !midgard::power_second_chance(*sd, nullptr) && !midgard::power_second_chance(*sd, sd));
	// ---- Alquimia (épico 59). Aqui a conta tem o Legado no rank S: o personagem de teste (Novice) usa pelo poder do Biolo.
	{
		auto alq = [](const std::string& s) { midgard::alquimia_ui(0, sd, s.c_str()); };
		auto part = [](const std::string& key) {   // número logo depois de "chave":
			const size_t at = midgard::ui_last_reply.find("\"" + key + "\":");
			return at == std::string::npos ? -1 : std::atoi(midgard::ui_last_reply.c_str() + at + key.size() + 3);
		};
		auto bag = [](t_itemid id) {
			int32 n = 0;
			for (int32 i = 0; i < MAX_INVENTORY; ++i)
				n += sd->inventory.u.items_inventory[i].nameid == id ? sd->inventory.u.items_inventory[i].amount : 0;
			return n;
		};
		auto recipe = [](t_itemid id, uint16 skill) {
			for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i)
				if (skill_produce_db[i].nameid == id && skill_produce_db[i].req_skill == skill)
					return std::to_string(i);
			return std::string("-1");
		};
		auto fill = [](const std::vector<std::pair<t_itemid, int32>>& items) {
			for (int32 i = 0; i < MAX_INVENTORY; ++i)
				put(i, 0, 0, 0);
			int32 slot = 0;
			for (const auto& [id, n] : items)
				put(slot++, id, n, 0);
			sd->weight = 100000000;   // o put() não soma peso: folga para o pc_delitem não passar de zero
		};
		auto gm = [](const char* key, int64 n) { midgard::set_config_int("alquimia", key, n, "teste"); };
		gm("npc", 0);   // o NPC de ofício tem o caso dele, com o Editor de NPCs (#1437)
		midgard::set_config_int("cozinha", "npc", 0, "teste");
		const auto was_inv = std::make_unique<s_storage>(sd->inventory);
		std::vector<item_data*> was_data(std::begin(sd->inventory_data), std::end(sd->inventory_data));
		const status_data was_status = sd->battle_status;
		const auto was_type = sd->type;
		const uint32 was_max = sd->max_weight, was_weight = sd->weight;
		const auto was_class = sd->class_;
		sd->type = BL_PC;
		sd->max_weight = 2000000000;
		sd->weight = 100000000;
		sd->battle_status.int_ = sd->battle_status.dex = sd->battle_status.luk = 500;
		gm("livros", 2);
		gm("tigela", 100);
		gm("sp", 0);
		const std::string red = recipe(501, AM_PHARMACY), grenade = recipe(7135, AM_PHARMACY), hp = recipe(12422, GN_S_PHARMACY), slim = recipe(547, AM_PHARMACY);
		fill({ { 507, 30 }, { 1093, 30 }, { 7134, 30 } });
		alq("280 list 0");
		check("alquimia: o poder do Biolo libera qualquer classe, com as skills no maximo", has("\"can\":2") && has("\"228\":10") && has("\"5336\":5"));
		alq("281 make " + red + " 5 0 0 a1");
		check("alquimia: sem o livro recusa e nao gasta", has("err|Precisa do livro") && bag(507) == 30);
		fill({ { 507, 30 }, { 1093, 30 }, { 7134, 30 }, { 7144, 1 } });
		alq("282 make " + red + " 10 0 0 a2");
		check("alquimia: 10 Red Potions com a chance no teto", part("left") == 0 && has("\"stop\":\"done\"") && bag(501) == 10 && bag(507) == 20 && bag(1093) == 20 && bag(7134) == 20 && bag(7144) == 1);
		alq("283 make " + red + " 10 0 0 a2");
		check("alquimia: pedido repetido nao gasta de novo", has("\"stop\":\"done\"") && bag(501) == 10 && bag(507) == 20);
		alq("284 make " + red + " 50 0 0 a3");
		check("alquimia: para quando acaba o material e diz qual", part("left") == 30 && has("\"stop\":\"lack\"") && has("\"why\":\"507\"") && bag(501) == 30);
		gm("livros", 1);
		fill({ { 507, 30 }, { 1093, 30 }, { 7134, 30 }, { 7144, 1 } });
		alq("285 list 0");
		fill({ { 507, 30 }, { 1093, 30 }, { 7134, 30 } });
		alq("286 make " + red + " 5 0 0 a4");
		check("alquimia: livro visto uma vez fica aprendido na conta", bag(501) == 5 && has("\"stop\":\"done\""));
		gm("livros", 0);
		gm("tigela", 0);
		// Bottle Grenade pede Alcohol: a cadeia faz antes
		fill({ { 713, 40 }, { 7033, 200 }, { 905, 200 }, { 1092, 40 }, { 1059, 5 } });
		alq("287 plan " + grenade + " 5 0 0");
		check("alquimia: plano sem cadeia mostra o que falta", has("\"lack\":{\"970\":5}") && part("max") == 0);
		alq("288 make " + grenade + " 5 0 1 a5");
		check("alquimia: cadeia faz o Alcohol e depois a Bottle Grenade", part("left") == 0 && bag(7135) == 5 && bag(1059) == 0 && bag(970) == 0 && bag(1092) == 35);
		// A média mostrada bate com o que sai (chance no meio da escala)
		sd->battle_status.int_ = 60;
		sd->battle_status.dex = 40;
		sd->battle_status.luk = 30;
		auto trial = [&](const std::string& r, const std::vector<std::pair<t_itemid, int32>>& mats, int32 loops, int64& mean, double& real) {
			int64 got = 0;
			for (int32 k = 0; k < loops; ++k) {
				fill(mats);
				if (k == 0) {
					alq("289 plan " + r + " 100 0 0");
					const size_t at = midgard::ui_last_reply.find(",100,");
					mean = at == std::string::npos ? -1 : std::atoi(midgard::ui_last_reply.c_str() + at + 5);   // 100 usos × média ×100
				}
				alq("290 make " + r + " 100 0 0 t" + r + "x" + std::to_string(k));
				got += bag(skill_produce_db[std::atoi(r.c_str())].nameid);
			}
			real = got * 100.0 / loops;
		};
		int64 mean_slim = 0, mean_hp = 0;
		double real_slim = 0, real_hp = 0;
		trial(slim, { { 504, 100 }, { 1092, 100 }, { 1061, 100 } }, 60, mean_slim, real_slim);
		trial(hp, { { 509, 1000 }, { 528, 500 }, { 713, 1000 }, { 7455, 100 } }, 20, mean_hp, real_hp);
		int64 mean_cook = 0, mean_bio = 0;
		double real_cook = 0, real_bio = 0;
		sd->battle_status.dex = 120;
		sd->battle_status.luk = 90;
		trial(recipe(12429, GN_MIX_COOKING), { { 6248, 1000 }, { 6249, 1000 }, { 6250, 1000 }, { 6251, 1000 } }, 15, mean_cook, real_cook);
		trial(recipe(1000276, BO_BIONIC_PHARMACY), { { 1000275, 100 }, { 7135, 100 }, { 7136, 100 }, { 6360, 200 } }, 1, mean_bio, real_bio);
		ShowInfo("MGT alquimia: Mix Cooking %lld x %.0f; Bionic %lld x %.0f\n", static_cast<long long>(mean_cook), real_cook, static_cast<long long>(mean_bio), real_bio);
		check("alquimia: Mix Cooking e Bionic no nivel certo da skill", mean_cook > 0 && std::abs(real_cook - mean_cook) < mean_cook * 0.06 && mean_bio == 150000 && real_bio == 150000);
		ShowInfo("MGT alquimia: White Slim %lld x %.0f; HP Increase %lld x %.0f\n", static_cast<long long>(mean_slim), real_slim, static_cast<long long>(mean_hp), real_hp);
		check("alquimia: a media mostrada e a que sai", mean_slim > 0 && std::abs(real_slim - mean_slim) < mean_slim * 0.06 && mean_hp > 0 && std::abs(real_hp - mean_hp) < mean_hp * 0.04);
		sd->max_weight = 1;
		fill({ { 507, 30 }, { 1093, 30 } });
		alq("291 make " + red + " 5 0 0 a6");
		check("alquimia: mochila cheia para antes de gastar", has("\"stop\":\"full\"") && bag(507) == 30);
		sd->max_weight = 2000000000;
		alq("295 guardar b9 1");
		check("alquimia: guardar so aceita a producao em curso", has("err|Pedido inv"));
		alq("296 fame");
		check("alquimia: fama e homunculo respondem sem homunculo", has("\"hom\":null") && has("\"owns\":0"));
		{   // Nível do Biolo configurável (#1196)
			const int32 best = midgard::legacy_level(*sd, 5), first = midgard::power_alchemy_level();
			gm("nivel", best + 1);
			const bool above = !midgard::power_alchemy(*sd);
			gm("nivel", best);
			const bool same = midgard::power_alchemy(*sd);
			const std::shared_ptr<s_player_group> who = sd->group;
			sd->group = player_group_db.find(99);
			midgard::legacy_ui(0, sd, "297 pset 12,1,0,1,1,1,1");   // no Legado: a partir do rank C
			const bool rank = midgard::power_alchemy_level() == midgard::legacy_rank_level(1);
			alq("298 cfgset nivel=100");
			const bool own = has("\"nivel\":100") && midgard::power_alchemy_level() == 100;
			sd->group = who;
			ShowInfo("MGT nivel do Biolo: melhor=%d padrao=%d %d%d%d%d\n", best, first, above, same, rank, own);
			check("alquimia: nivel do Biolo configuravel, na Alquimia e no Legado", first == 200 && above && same && rank && own);
			// DEC-106: longe do NPC, a linha do Alchemist faz sempre; os outros, só com o Biolo no nível "longe"
			const auto classe = sd->class_;
			const auto livre = [&](const char* senha) { alq(std::string("299 list 0")); const bool tela = has("\"npc\":{\"on\":0"); alq("299 make " + red + " 1 0 0 " + senha); return std::make_pair(tela, !has("Fale com um alquimista")); };
			gm("nivel", 1);
			gm("npc", 1);
			midgard::oficio_clear();
			sd->class_ = MAPID_KNIGHT;
			gm("longe", best + 1);
			const auto antes = livre("l1");
			gm("longe", best);
			const auto depois = livre("l2");
			gm("longe", best + 1);
			sd->class_ = pc_jobid2mapid(JOB_GENETIC_T);
			const auto ela = livre("l3");
			sd->class_ = pc_jobid2mapid(JOB_BIOLO);
			const auto biolo = livre("l4");
			sd->class_ = classe;
			ShowInfo("MGT alquimia longe: outro antes %d%d, depois %d%d, Genetic %d%d, Biolo %d%d\n", antes.first, antes.second, depois.first, depois.second, ela.first, ela.second, biolo.first, biolo.second);
			check("alquimia: longe do NPC, o Alchemist sempre; os outros, so no nivel do Biolo", !antes.first && !antes.second && depois.first && depois.second && ela.first && ela.second && biolo.first && biolo.second);
			gm("npc", 0);
			gm("longe", 260);
			gm("nivel", 100);
			fill({ { 507, 30 }, { 1093, 30 } });
		}
		midgard::set_config_int("legacy", "pwon_bi_alchemy", 0, "teste");
		alq("292 make " + red + " 5 0 0 a7");
		const bool closed = has("err|Só Alchemist") && bag(507) == 30;
		sd->class_ = MAPID_ALCHEMIST;
		alq("293 list 0");
		check("alquimia: sem o poder, so a classe, com as skills dela", closed && has("\"can\":1") && has("\"228\":0"));
		sd->class_ = was_class;
		midgard::set_config_int("legacy", "pwon_bi_alchemy", 1, "teste");
		const std::shared_ptr<s_player_group> who = sd->group;
		sd->group = player_group_db.find(0);
		alq("294 cfgset livros=0");
		check("alquimia: configurar exige GM", has("err|"));
		sd->group = who;
		check("alquimia: Twilight livre, Berserk Pitcher continua do Soul Link", midgard::alquimia_livre(AM_TWILIGHT3) && !midgard::alquimia_livre(AM_BERSERKPITCHER));
		{   // Receitas do admin (#1189)
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			auto ok = [&]() { return has("ok|"); };
			sd->group = player_group_db.find(0);
			alq("300 recset 0 on=1;i=501;m=507.1");
			const bool shut = has("err|Só para administradores");
			sd->group = player_group_db.find(99);
			std::string wrong;   // cada recusa certa vira 1
			for (const char* bad : { "on=1;i=501;m=507.1,507.2", "on=1;i=501;m=1201.1", "on=1;i=501;m=501.1", "on=1;i=99999999;m=507.1", "on=1;i=501;m=", "on=1;i=501;lo=5;hi=2;m=507.1",
					"on=1;i=501;p=0;m=507.1", "on=1;i=501;c=jogo;m=507.1", "on=1;i=501;m=507.0", "x\"=1" }) {
				alq(std::string("301 recset 0 ") + bad);
				wrong += has("err|") ? "1" : "0";
			}
			ShowInfo("MGT receitas: recusas %s\n", wrong.c_str());
			check("alquimia admin: só GM, e pedido errado nao grava", shut && wrong == "1111111111");
			alq("302 recset 0 on=0;i=617;c=fix;p=1000;lo=2;hi=4;z=1000;l=1;d=5;m=507.2,1093.1");
			const bool made = has("ok|1000");
			fill({ { 507, 100 }, { 1093, 100 } });
			sd->status.zeny = 100000;
			alq("303 make 1000 2 0 0 r1");
			const bool off = has("err|") && bag(507) == 100;
			alq("304 recset 1000 on=1;i=617;c=fix;p=1000;lo=2;hi=4;z=1000;l=1;d=5;m=507.2,1093.1");
			alq("305 list 0");
			const bool listed = has("[1000,617,228,0,1,10000,300,2,4,") && has("\"z\":1000,\"l\":1,\"d\":[5,0]");
			alq("306 make 1000 3 0 0 r2");
			const int32 got = bag(617);
			const bool three = part("left") == 0 && bag(507) == 94 && bag(1093) == 97 && got >= 6 && got <= 12 && sd->status.zeny == 97000;
			alq("307 make 1000 9 0 0 r3");
			const bool day = part("left") == 7 && has("\"stop\":\"day\"") && bag(507) == 90 && sd->status.zeny == 95000;
			check("alquimia admin: criada nasce desligada, cobra zeny e respeita o limite do dia", made && off && listed && three && day);
			alq("308 recset 1000 on=1;i=617;c=fix;p=1000;lo=1;hi=1;z=0;l=270;d=0;m=507.2");
			alq("309 make 1000 1 0 0 r4");
			const bool level = has("err|Precisa do nível de base 270");
			alq("310 recset 1000 on=1;i=617;c=skill;a=-600;lo=1;hi=1;z=0;l=0;d=0;m=507.1");
			sd->battle_status.int_ = sd->battle_status.dex = sd->battle_status.luk = 500;
			alq("311 list 0");
			const bool skill = has("[1000,617,228,0,1,4000,40,");   // Pharmacy no teto? 100% + ... - 60%
			ShowInfo("MGT receitas: %d%d%d%d%d nivel=%d skill=%d saiu=%d\n", made, off, listed, three, day, level, skill, got);
			check("alquimia admin: nivel minimo e chance da skill com ajuste", level && skill);
			// Do jogo: os materiais mudam na janela e na skill; voltar devolve o original
			const int32 at = std::atoi(red.c_str());
			const t_itemid was_mat = skill_produce_db[at].mat_id[1];
			const uint16 was_n = skill_produce_db[at].mat_amount[1];
			const s_skill_produce_db from_file = skill_produce_db[at];
			alq("312 recset " + red + " on=1;c=jogo;m=909.3");
			const bool changed = ok() && skill_produce_db[at].mat_id[0] == 7144 && skill_produce_db[at].mat_amount[0] == 0 && skill_produce_db[at].mat_id[1] == 909 && skill_produce_db[at].mat_amount[1] == 3
				&& skill_produce_db[at].mat_id[2] == 0;
			fill({ { 909, 30 } });
			alq("313 make " + red + " 10 0 0 r5");
			const bool used = bag(501) == 10 && bag(909) == 0;
			skill_produce_db[at] = from_file;   // o que o skill_readdb faz antes do gancho
			midgard::alquimia_reapply();
			alq("314 rec");
			const bool again = skill_produce_db[at].mat_id[1] == 909 && has("\"on=1;c=jogo;m=909.3\"") && has("\"own\":[[1000,");
			alq("315 recset " + red + " on=1;c=fix;p=1000;lo=7;hi=7;m=909.1");
			fill({ { 909, 2 } });
			alq("316 make " + red + " 2 0 0 r6");
			const bool fixed = bag(501) == 14;
			alq("317 recdel " + red);
			const bool back = ok() && skill_produce_db[at].mat_id[1] == was_mat && skill_produce_db[at].mat_amount[1] == was_n;
			ShowInfo("MGT receitas do jogo: %d%d%d%d%d\n", changed, used, again, fixed, back);
			check("alquimia admin: receita do jogo muda na janela e na skill, e volta", changed && used && again && fixed && back);
			alq("318 recdel 1000");
			alq("319 list 0");
			const bool gone = !has("[1000,617");
			alq("320 recset 0 on=1;i=617;m=507.1");
			const bool next = has("ok|1001");
			alq("321 rechist 1000");
			check("alquimia admin: excluida some, o numero nao volta e o historico fica", gone && next && has("\"x\"") && has("d=5;m=507.2,1093.1"));
			alq("322 recdel 1001");
			sd->group = group_was;
			sd->status.zeny = zeny_was;
		}
		{   // Alquimia própria (#1344, #1345): nível, EXP por usar, falha, técnicas e recarga
			auto reg = [](const std::string& name) { return pc_readaccountreg(sd, reference_uid(add_str(name.c_str()), 0)); };
			auto set_reg = [](const std::string& name, int64 v) { pc_setaccountreg(sd, reference_uid(add_str(name.c_str()), 0), v); };
			auto level = [&](int32 lv) { set_reg("#ALQ_EXP", midgard::craft::oficio_total(lv)); };
			auto mats_of = [](int32 id, int32 n) {
				std::vector<std::pair<t_itemid, int32>> out;
				for (const midgard::s_alquimia_receita& r : midgard::ALQUIMIA_RECEITAS)
					if (r.id == id)
						for (const auto& [mat, q] : r.mats)
							out.emplace_back(static_cast<t_itemid>(mat), q * n);
				return out;
			};
			const std::shared_ptr<s_player_group> group_was = sd->group;
			sd->group = player_group_db.find(99);
			gm("falha", 0);
			set_reg("#ALQ_EXP", 0);
			fill(mats_of(604, 2));
			alq("340 make 604 1 0 0 n1");
			const bool shut = has("err|Precisa do nível 5 de Alquimia") && bag(7347) == 70;
			fill(mats_of(601, 30));
			alq("341 make 601 5 0 0 n2");   // 5 x 20 x 40% + primeira vez (5 x 20)
			const bool first = part("left") == 0 && bag(59825) == 50 && bag(509) == 200 && part("xp") == 140 && has("\"al\":[1,3]") && has("\"first\":[601]") && reg("#ALQ_N601") == 5;
			ShowInfo("MGT alquimia propria: %s\n", midgard::ui_last_reply.c_str());
			const int64 e0 = reg("#ALQ_EXP");
			pc_delitem(sd, pc_search_inventory(sd, 59825), 10, 0, 0, LOG_TYPE_CONSUME);   // dez poções = uma receita: 20 x 60%
			const int64 drank = reg("#ALQ_EXP") - e0;
			alq("342 make 601 20 0 0 n3");  // 40 sem usar, cabem mais 160 das 200
			const bool cap = part("noexp") == 40 && part("xp") == 128;
			alq("343 list 0");
			const bool shown = has("[601,59825,228,0,1,10000,1000,10,10,") && has("\"v\":1,\"n\":1,\"x\":[200,25,240,200,240,10]");
			const int64 e1 = reg("#ALQ_EXP");
			midgard::alquimia_usou(*sd, 501, 30);   // Red Potion: só dá EXP o que a conta fez
			set_reg("#ALQ_S501", 0);
			const int64 e2 = reg("#ALQ_EXP");
			midgard::alquimia_usou(*sd, 501, 30);
			const bool foreign = reg("#ALQ_EXP") == e2;
			ShowInfo("MGT alquimia propria: nivel %d primeira %d beber %d limite %d mostra %d poção do jogo %d alheio %d\n", shut, first, static_cast<int32>(drank), cap, shown, static_cast<int32>(e2 - e1), foreign);
			check("alquimia propria: nivel, 40% ao fazer e 60% ao usar, limite de 20 vezes e so o que a conta fez", shut && first && drank == 12 && cap && shown && foreign);
			// Falha: metade do material comum volta; reagente raro e item da cadeia nunca se perdem
			gm("falha", 1);
			int32 out = 0, coats = 0, common = 0, rare = 0;
			for (int32 k = 0; k < 20; ++k) {
				level(40);
				set_reg("#ALQ_N613", 1);
				fill(mats_of(613, 50));
				alq("344 make 613 50 0 0 f" + std::to_string(k));
				out += bag(59836);
				coats += 100 - bag(59827);
				common += 2000 - bag(25127);
				rare += 50 - bag(59817);
			}
			// 90%: 80 da receita e 10 da técnica do 40. Rende 2, ou 4 em 10% das vezes; 10% poupam o reagente
			const int32 good = coats / 2, lost = 1000 - good;
			ShowInfo("MGT alquimia propria: 1000 vezes: certas %d, saiu %d, material %d, reagente %d\n", good, out, common, rare);
			check("alquimia propria: falha devolve metade, poupa o reagente e a cadeia", std::abs(good - 900) < 40 && common == good * 40 + lost * 20 && std::abs(out - good * 2.2) < 90 && std::abs(rare - good * 0.9) < 45);
			// Nível 100: poção de cura com dose a mais e em dobro; a Philosopher's Stone é uma por dia
			gm("falha", 0);
			level(100);
			alq("345 list 0");
			const bool brew = has("[601,59825,228,0,1,10000,3120,24,24,") && has("[603,717,228,0,1,10000,300,3,3,");
			set_reg("#ALQ_D623", 0);
			fill(mats_of(623, 3));
			alq("346 make 623 2 0 0 p1");
			const bool stone = has("\"stop\":\"day\"") && part("left") == 1 && bag(59843) >= 1 && bag(59843) <= 2;
			set_reg("#ALQ_N605", 80);
			const bool longer = midgard::alquimia_duracao(*sd, 59828) == 30 && midgard::alquimia_duracao(*sd, 501) == 0;
			check("alquimia propria: tecnicas do 100, uma obra por dia e estrelas na duracao", brew && stone && longer);
			// Cadeia: o Refined Mirror faz antes o Mirror Coat
			fill({ { 7347, 100 }, { 7345, 100 }, { 25127, 40 }, { 59817, 1 } });
			alq("347 make 613 1 0 1 c1");
			const bool chain = part("left") == 0 && bag(59836) >= 2 && has("[[604,1,");
			// Do GM: muda a própria, volta, e cria uma que pede nível de Alquimia
			alq("348 recset 601 on=1;c=fix;p=800;lo=3;hi=3;z=0;l=0;d=0;n=2;e=200;f=cura;m=909.1");
			fill({ { 909, 5 } });
			gm("exp", 100);
			alq("349 make 601 1 0 0 g1");
			const bool edited = bag(59825) >= 10 && bag(909) >= 4;
			alq("350 recset 601 on=1;c=jogo;m=909.1");
			const bool wrong = has("err|");
			alq("351 rec");
			const bool listed = has("[601,59825,0,0,\"on=1;c=fix;p=800;lo=10;hi=10;");
			alq("352 recdel 601");
			alq("353 list 0");
			const bool back = has("[601,59825,228,0,1,10000,3120,24,24,");
			ShowInfo("MGT alquimia propria: tecnicas %d obra %d estrela %d cadeia %d mudada %d errada %d lista %d volta %d\n", brew, stone, longer, chain, edited, wrong, listed, back);
			check("alquimia propria: cadeia, e o GM muda e volta", chain && edited && wrong && listed && back);
			// Recarga comum: beber uma segura todas as da Alquimia, e nenhuma outra
			const bool before = !midgard::alquimia_espera(*sd, 59825);
			midgard::alquimia_bebeu(*sd, 501);
			const bool plain = !midgard::alquimia_espera(*sd, 59825);
			midgard::alquimia_bebeu(*sd, 59825);
			const bool wait = midgard::alquimia_espera(*sd, 59825) && midgard::alquimia_espera(*sd, 59838) && !midgard::alquimia_espera(*sd, 501) && !midgard::alquimia_espera(*sd, 59827);
			fill({ { 59825, 5 } });
			const int32 used = pc_useitem(sd, 0);
			const bool refused = used == 0 && bag(59825) == 5;
			gm("recarga", 0);
			midgard::alquimia_bebeu(*sd, 59825);
			sd->canuseitem_tick = 0;
			const int32 drunk = pc_useitem(sd, 0);   // a cura em si é conferida com os efeitos, onde o personagem já está no mapa
			gm("recarga", 20);
			ShowInfo("MGT alquimia propria: recarga %d%d%d recusada %d bebeu %d resta %d\n", before, plain, wait, refused, drunk, bag(59825));
			check("alquimia propria: recarga comum das pocoes de cura", before && plain && wait && refused && drunk == 1 && bag(59825) == 4);
			set_reg("#ALQ_EXP", 0);
			sd->group = group_was;
		}
		{   // Twilight Pharmacy (#893): com a Pharmacy 10, na árvore, no nível 1, sem Soul Link e fora da conta de pontos
			const auto was = std::make_unique<mmo_charstatus>(sd->status);
			const auto was_2nd = sd->change_level_2nd;
			std::fill(std::begin(sd->status.skill), std::end(sd->status.skill), s_skill{});
			auto learn = [](uint16 id, uint8 lv) { s_skill& k = sd->status.skill[skill_get_index(id)]; k.id = id; k.lv = lv; k.flag = SKILL_FLAG_PERMANENT; };
			auto at = [](uint16 id) { return sd->status.skill[skill_get_index(id)]; };
			sd->status.class_ = JOB_ALCHEMIST;
			sd->class_ = MAPID_ALCHEMIST;
			sd->status.base_level = 99;
			sd->status.job_level = 50;
			sd->change_level_2nd = 50;
			learn(NV_BASIC, 9);
			for (const uint16 id : { MC_INCCARRY, MC_DISCOUNT, MC_OVERCHARGE, MC_PUSHCART })
				learn(id, 10);
			learn(MC_VENDING, 9);
			learn(AM_LEARNINGPOTION, 10);
			learn(AM_PHARMACY, 10);
			pc_calc_skilltree(sd);
			bool free = true;
			for (const uint16 id : { AM_TWILIGHT1, AM_TWILIGHT2, AM_TWILIGHT3 })
				free = free && at(id).id == id && at(id).lv == 1 && at(id).flag == SKILL_FLAG_TEMPORARY;
			const bool spirit = at(AM_BERSERKPITCHER).lv == 0;
			sd->status.skill_point = 0;
			const int32 points = pc_resetskill(sd, 2);   // só conta
			learn(AM_PHARMACY, 9);
			pc_calc_skilltree(sd);
			const bool gone = at(AM_TWILIGHT1).lv == 0;
			sd->status.skill_point = 5;
			pc_skillup(sd, AM_PHARMACY);   // sobe para 10: aparece na hora, pelo pc_check_skilltree
			const bool now = at(AM_TWILIGHT3).lv == 1 && at(AM_TWILIGHT3).flag == SKILL_FLAG_TEMPORARY;
			pc_skillup(sd, AM_TWILIGHT3);
			ShowInfo("MGT twilight: %d%d%d%d pontos=%d resta=%d\n", free, spirit, gone, now, points, static_cast<int32>(sd->status.skill_point));
			check("alquimia: Twilight vem de graca com a Pharmacy 10, sem gastar ponto", free && spirit && gone && now && points == 69 && sd->status.skill_point == 4);
			sd->status = *was;
			sd->change_level_2nd = was_2nd;
			sd->class_ = was_class;
		}
		{   // ---- Ferreiro (épico 88): fornalhas em tempo real, coleta, peça que nunca falha, faixas e admin
			auto fe = [](const std::string& t) { midgard::ferreiro_ui(0, sd, t.c_str()); };
			auto fc = [](const char* key, int64 n) { midgard::set_config_int("ferreiro", key, n, "teste"); };
			auto reg = [](const std::string& name) { return reference_uid(add_str(name.c_str()), 0); };
			auto forno = [&](int32 k, const std::string& text) { pc_setaccountregstr(sd, reg("#FER_F" + std::to_string(k) + "$"), text.c_str()); };
			auto forno_le = [&](int32 k) { const char* t = pc_readaccountregstr(sd, reg("#FER_F" + std::to_string(k) + "$")); return std::string(t != nullptr ? t : ""); };
			auto conta = [](const char* sql) { int32 n = -1; if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) { char* d = nullptr; Sql_GetData(mmysql_handle, 0, &d, nullptr); n = d != nullptr ? atoi(d) : -1; } Sql_FreeResult(mmysql_handle); return n; };
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			const int64 dust_was = pc_readaccountreg(sd, reg("#MG_DUST"));
			sd->group = player_group_db.find(99);
			fc("npc", 0);
			fc("extra", 0);
			fc("extra_nv", 0);
			fc("exp", 100);
			for (int32 k = 1; k <= 5; ++k)
				forno(k, "");
			pc_setaccountreg(sd, reg("#FER_EXP"), 0);
			check("ferreiro: a primeira selecao entrou na tabela", conta("SELECT COUNT(*) FROM `midgard_ferreiro_item` WHERE `faixa` < 4") == static_cast<int32>(std::size(midgard::SEED_ITENS) + std::size(midgard::SEED_ITENS2)) && conta("SELECT COUNT(*) FROM `midgard_ferreiro_set`") == static_cast<int32>(std::size(midgard::SEED_SETS) + std::size(midgard::SEED_SETS2)));
			ShowInfo("MGT ferreiro semente: %d pecas (esperava %d + %d), %d sets, %d com armas\n", conta("SELECT COUNT(*) FROM `midgard_ferreiro_item` WHERE `faixa` < 4"), static_cast<int32>(std::size(midgard::SEED_ITENS)), static_cast<int32>(std::size(midgard::SEED_ITENS2)), conta("SELECT COUNT(*) FROM `midgard_ferreiro_set`"), conta("SELECT COUNT(*) FROM `midgard_ferreiro_set` WHERE `armas` <> ''"));
			check("ferreiro: os sets antigos ganharam armas e versoes", conta("SELECT COUNT(*) FROM `midgard_ferreiro_set` WHERE `id` = 'heroic' AND `armas` <> ''") == 1 && conta("SELECT LENGTH(`vars`) - LENGTH(REPLACE(`vars`, '|', '')) FROM `midgard_ferreiro_set` WHERE `id` = 'constelacao'") == 3);
			fe("500 catalogo");
			check("ferreiro: catalogo com lingotes, receitas, pecas e sets", has("\"l\":[[59852,0,1200,[[59844,3],") && has("\"rec\":[[0,0,0,") && has("[400724,2,1,1,0,\"Yorscalp\",0,0,0,0]") && has("[450177,1,1,0,0,\"Gray%20Wolf\",0,30,59997,1]") && has("\"tec\":[[10,\"funda\",10],") && has("[\"yorscalp\",\"Yorscalp\",2,250,"));
			fill({ { 59844, 30 }, { 7054, 1000 }, { 999, 200 } });
			fe("501 estado 0");
			check("ferreiro: conta nova com 3 fornalhas vazias e lingote comum de 10 min", has("\"lv\":1,") && has("\"fornos\":3,\"fila\":20,\"tempo\":[598,") && has("\"f\":[]") && has("\"59844\":30"));
			fe("502 acende 4 59852 1 0 f1");
			const bool shut = has("err|Essa fornalha ainda");
			fe("503 acende 1 59852 5 0 f2");
			const bool lit = has("ok|1") && bag(59844) == 15 && bag(7054) == 500 && bag(999) == 100;
			fe("504 acende 1 59852 5 0 f2");
			const bool again = has("ok|1") && bag(59844) == 15;
			fe("505 acende 1 59853 1 0 f3");
			const bool other = has("err|Essa fornalha est");
			fe("506 acende 1 59852 2 0 f4");
			const bool more = has("ok|1") && bag(59844) == 9 && forno_le(1).rfind("59852 7 ", 0) == 0;
			fe("507 acende 2 59852 9 0 f5");
			const bool lack = has("err|Falta ") && bag(59844) == 9 && bag(7054) == 300 && forno_le(2).empty();
			fe("508 coleta 0 f6");
			const bool early = has("err|Nada pronto");
			ShowInfo("MGT ferreiro fornalha: fechada %d acendeu %d repetido %d outro %d mais %d falta %d cedo %d\n", shut, lit, again, other, more, lack, early);
			check("ferreiro: acende, soma, recusa sem gastar e nao repete a senha", shut && lit && again && other && more && lack && early);
			// O tempo corre com o jogo fechado: só conta o relógio
			const int64 now = time(nullptr);
			forno(1, "59852 7 " + std::to_string(now - 3 * 600 - 5) + " 600 0");
			fe("509 coleta 0 f7");
			const bool three = part("extra") == 0 && bag(59852) == 3 && forno_le(1).find(" 600 3") != std::string::npos && pc_readaccountreg(sd, reg("#FER_EXP")) == 1350 && has("\"lv\":[1,");
			fe("510 coleta 0 f8");
			const bool none = has("err|Nada pronto") && bag(59852) == 3;
			fe("511 apaga 1 f9");
			const bool back = has("ok|{\"volta\"") && bag(59844) == 9 + 12 && bag(7054) == 300 + 400 && forno_le(1).empty();
			fc("extra", 1000);
			forno(2, "59852 4 " + std::to_string(now - 9999) + " 600 0");
			fe("512 coleta 2 f10");
			const bool extra = part("extra") == 4 && bag(59852) == 11 && forno_le(2).empty();
			fc("extra", 0);
			ShowInfo("MGT ferreiro coleta: tres %d nada %d volta %d extra %d | %s\n", three, none, back, extra, midgard::ui_last_reply.c_str());
			check("ferreiro: coleta so o que ficou pronto, apaga devolvendo, lingote a mais", three && none && back && extra);
			// Peça da faixa Médio (450441): 1 comum, 1 fino, 1 Etching Acid, 2 Titan, 60 T4, 400 Dust, 5 mi
			const uint32 com = midgard::LINGOTES[450441 % 3].item, fin = midgard::LINGOTES[3 + 450441 % 3].item;
			fill({ { com, 1 }, { fin, 1 }, { midgard::FER_ACID, 1 }, { midgard::FER_TITAN, 2 }, { 55003, 60 } });
			sd->status.zeny = 5000000;
			pc_setaccountreg(sd, reg("#MG_DUST"), 399);
			fe("520 fazer 450441 0 g1");
			const bool dust = has("err|Falta Essence Dust") && bag(com) == 1;
			pc_setaccountreg(sd, reg("#MG_DUST"), 400);
			fe("521 fazer 450441 0 g2");
			ShowInfo("MGT ferreiro peca: %s\n", midgard::ui_last_reply.c_str());
			const bool made = has("ok|{\"item\":450441") && bag(450441) == 1 && bag(com) == 0 && bag(fin) == 0 && bag(midgard::FER_TITAN) == 0 && bag(55003) == 0 && sd->status.zeny == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0;
			bool clean = false;
			for (int32 i = 0; i < MAX_INVENTORY; ++i)
				if (const item& it = sd->inventory.u.items_inventory[i]; it.nameid == 450441)
					clean = it.refine == 0 && it.identify == 1 && it.option[0].id == 0 && it.card[0] == 0;
			fe("522 fazer 450441 0 g2");
			const bool same = has("ok|{\"item\":450441") && bag(450441) == 1;
			fe("523 fazer 400724 0 g3");
			const bool low = has("err|Precisa do n") && has("40 de Ferreiro");
			fe("524 fazer 501 0 g4");
			const bool out = has("err|O Ferreiro n");
			ShowInfo("MGT ferreiro peca: dust %d fez %d limpa %d repetida %d nivel %d fora %d\n", dust, made, clean, same, low, out);
			check("ferreiro: a peca sai sem afixo e gasta so uma vez; nivel e lista conferidos", dust && made && clean && same && low && out);
			// Material de dungeon que o servidor não tem: recusa inteira
			fe("530 nivel 100");
			fe("531 cfgset dung=99999998");
			fe("532 fazer 400724 0 h1");
			const bool nodung = has("err|Um dos materiais ainda");
			fe("533 cfgset dung=59871,pes=59870");
			fe("534 estado 0");
			const bool top = has("\"lv\":100,") && has("\"fornos\":5,") && has("\"tempo\":[450,1350,2700]");
			// Admin
			fe("540 tira 450441");
			const bool gone = has("ok|1");
			fe("541 fazer 450441 0 h2");
			const bool gone2 = has("err|O Ferreiro n");
			fe("542 incluir 1 1 0 Teste%20A 450441,450441,501");
			const bool inc = has("ok|1");
			fe("543 muda faixa 3 450441");
			fe("544 catalogo");
			const bool moved = has("[450441,3,1,1,0,\"Teste%20A\",0,0,0,0]");
			fe("545 muda dung 607 450441");
			fe("546 muda on 0 450441");
			fe("547 fazer 450441 0 h3");
			const bool off = has("err|O Ferreiro n");
			fe("548 setnovo 1 200 Set%20Novo %C3%9Anico:-:450441.480546");
			const bool newset = has("ok|\"x1\"");
			fe("549 setmuda x1 on 0");
			fe("550 settira x1");
			const bool delset = has("ok|1");
			fe("551 rec 1 1,1,0,0,1,0,0,2,0,0,0,0,60,0,0,0,400,5000001");
			fe("552 catalogo");
			const bool rec = has(",400,5000001]") && !has("\"x1\"");
			fe("553 rec 1 1,1");
			const bool bad = has("err|Receita");
			fe("554 rec 1 1,1,0,0,1,0,0,2,0,0,0,0,60,0,0,0,400,5000000");
			fe("555 muda faixa 1 450441");
			fe("556 incluir 1 0 0 a'b 480000");
			const bool quote = has("err|Pedido");
			sd->group = player_group_db.find(0);
			fe("557 tira 450441");
			const bool who = has("err|S") && has("administradores");
			ShowInfo("MGT ferreiro admin: dung %d topo %d tira %d%d inclui %d faixa %d desliga %d set %d%d receita %d%d aspas %d gm %d\n", nodung, top, gone, gone2, inc, moved, off, newset, delset, rec, bad, quote, who);
			check("ferreiro: admin inclui, muda, tira, cria set e receita; so GM", nodung && top && gone && gone2 && inc && moved && off && newset && delset && rec && bad && quote && who);
			// Nível por peça, lingote de família, técnicas e refundir (#1700 a #1703). 450177 Gray Wolf Suit: nível 30, com o Wolfsteel Ingot
			{
				const uint32 lobo = 59997, giro = midgard::LINGOTES[450177 % 3].item;
				auto tudo = [&](int32 vezes) { fill({ { giro, vezes }, { lobo, vezes }, { midgard::FER_ACID, vezes }, { midgard::FER_TITAN, 2 * vezes }, { 55003, 60 * vezes } }); };
				fc("leve", 0);
				fc("obra", 0);
				pc_setaccountreg(sd, reg("#FER_EXP"), 9964);   // um ponto antes do 30
				tudo(1);
				sd->status.zeny = 5000000;
				pc_setaccountreg(sd, reg("#MG_DUST"), 400);
				fe("560 fazer 450177 0 t1");
				const bool cedo = has("err|Precisa do n") && has(" 30 de Ferreiro") && bag(lobo) == 1;
				pc_setaccountreg(sd, reg("#FER_EXP"), 9965);
				fe("561 fazer 450177 0 t2");
				const bool fez = has("ok|{\"item\":450177,\"volta\":{},") && bag(450177) == 1 && bag(lobo) == 0 && bag(giro) == 0 && sd->status.zeny == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0 && pc_readaccountreg(sd, reg("#FER_R450177")) == 1;
				fe("562 refundir 450177 t3");
				const bool sem = has("err|Refundir") && bag(450177) == 1;
				fe("563 estado 0");
				const bool f30 = has("\"fila\":30,") && has("\"fornos\":4,") && has("\"feitas\":{}");
				pc_setaccountreg(sd, reg("#FER_EXP"), 2000000);   // 100: Bom negociante, Mão leve e Obra-prima
				fc("leve", 100);
				fc("obra", 100);
				tudo(1);
				sd->status.zeny = 3750000;
				pc_setaccountreg(sd, reg("#MG_DUST"), 300);
				fe("564 fazer 450177 0 t4");
				const bool mestre = has("ok|{\"item\":450177,") && bag(midgard::FER_ACID) == 1 && bag(midgard::FER_TITAN) == 2 && sd->status.zeny == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0 && pc_readaccountreg(sd, reg("#FER_R450177")) == 2;
				for (int32 i = 0; i < MAX_INVENTORY; ++i)
					if (sd->inventory.u.items_inventory[i].nameid == 450177)
						sd->inventory.u.items_inventory[i].refine = 7;
				fe("565 refundir 450177 t5");
				const bool refinada = has("tem refino") && bag(450177) == 1;
				for (int32 i = 0; i < MAX_INVENTORY; ++i)
					if (sd->inventory.u.items_inventory[i].nameid == 450177)
						sd->inventory.u.items_inventory[i].refine = 0;
				fe("566 estado 0");
				const bool lista = has("\"feitas\":{\"450177\":2");
				fe("567 refundir 450177 t6");
				const bool volta = has("ok|{\"item\":450177,\"volta\":{\"59997\":1}}") && bag(450177) == 0 && bag(lobo) == 1 && pc_readaccountreg(sd, reg("#FER_R450177")) == 1;
				fe("568 refundir 450177 t6");
				const bool uma = has("ok|{\"item\":450177") && bag(lobo) == 1;
				fe("569 refundir 450441 t7");
				const bool alheia = has("err|") && !has("ok|");
				const bool negocia = !midgard::ferreiro_faz(450177) && midgard::ferreiro_faz(400724) && midgard::ferreiro_faz(lobo);
				ShowInfo("MGT ferreiro tecnicas: cedo %d fez %d sem %d fila %d mestre %d refinada %d lista %d volta %d uma %d alheia %d mercado %d | %s\n", cedo, fez, sem, f30, mestre, refinada, lista, volta, uma, alheia, negocia, midgard::ui_last_reply.c_str());
				check("ferreiro: nivel por peca, lingote do set, tecnicas e refundir", cedo && fez && sem && f30 && mestre && refinada && lista && volta && uma && alheia && negocia);
				fc("leve", 15);
				fc("obra", 25);
				pc_setaccountreg(sd, reg("#FER_R450177"), 0);
				pc_setaccountreg(sd, reg("#FER_R450441"), 0);
			}
			{   // #1918 (DEC-112): longe do NPC, a linha do Blacksmith sempre; os outros, só com o poder do Meister no Legado
				const auto classe = sd->class_;
				const auto livre = [&](const char* senha) { fe("580 estado 0"); const bool tela = has("\"npc\":{\"on\":0"); fe(std::string("581 coleta 0 ") + senha); return std::make_pair(tela, !has("err|Fale com um ferreiro")); };
				const auto poder = [](int32 a, int32 s) { midgard::set_config_int("legacy", "pwme_forge_4", a, "teste"); midgard::set_config_int("legacy", "pwme_forge_5", s, "teste"); };
				fc("npc", 1);
				midgard::oficio_clear();
				sd->class_ = MAPID_KNIGHT;
				const bool padrao = midgard::power_smith_level() == midgard::legacy_rank_level(3);
				poder(0, 0);
				const auto antes = livre("n1");
				const bool nunca = has("err|Fale com um ferreiro") && midgard::power_smith_level() == 0;
				sd->class_ = pc_jobid2mapid(JOB_BLACKSMITH);
				const auto ferreiro = livre("n2");
				sd->class_ = pc_jobid2mapid(JOB_MEISTER);
				const auto meister = livre("n3");
				sd->class_ = pc_jobid2mapid(JOB_BIOLO);
				const auto biolo = livre("n4");
				sd->class_ = MAPID_KNIGHT;
				poder(1, 1);
				const auto depois = livre("n5");
				sd->class_ = classe;
				fc("npc", 0);
				ShowInfo("MGT ferreiro longe: padrao %d nunca %d antes %d%d Blacksmith %d%d Meister %d%d Biolo %d%d depois %d%d\n", padrao, nunca, antes.first, antes.second, ferreiro.first, ferreiro.second, meister.first, meister.second, biolo.first, biolo.second, depois.first, depois.second);
				check("ferreiro: longe do NPC, o Blacksmith sempre; os outros, so com o Meister no rank A", padrao && nunca && !antes.first && !antes.second && ferreiro.first && ferreiro.second && meister.first && meister.second && !biolo.first && !biolo.second && depois.first && depois.second);
			}
			// Titan Core: só de MVP de nível alto
			fc("titan", 1);
			fc("titan_nv", 1);
			std::shared_ptr<s_mob_db> chefe;
			for (const auto& [id, db] : mob_db)
				if (chefe == nullptr && db->get_bosstype() == BOSSTYPE_MVP)
					chefe = db;
			std::shared_ptr<s_mob_db> comum = mob_db.find(1002);
			fill({});
			if (chefe != nullptr && comum != nullptr) {
				auto md = std::make_unique<mob_data>();
				md->mob_id = static_cast<int16>(chefe->id);
				md->db = chefe;
				md->status = chefe->status;   // o tipo de chefe vem do status, não do db
				md->level = 160;
				midgard::ferreiro_kill(*md, sd);
				const int32 from_mvp = bag(midgard::FER_TITAN);
				md->mob_id = static_cast<int16>(comum->id);
				md->db = comum;
				md->status = comum->status;   // o tipo de chefe vem do status, não do db
				midgard::ferreiro_kill(*md, sd);
				ShowInfo("MGT ferreiro titan: mvp %d depois do comum %d\n", from_mvp, bag(midgard::FER_TITAN));
				check("ferreiro: Titan Core so de MVP", from_mvp == 1 && bag(midgard::FER_TITAN) == 1);
			}
			check("ferreiro: o Banco sabe o que ele faz", midgard::ferreiro_pratos().size() > std::size(midgard::SEED_ITENS) / 2);
			fc("titan", 4);
			fc("titan_nv", 150);
			fc("extra", 50);
			fc("extra_nv", 2);
			pc_setaccountreg(sd, reg("#MG_DUST"), dust_was);
			sd->status.zeny = zeny_was;
			sd->group = group_was;
		}
		{   // ---- Prêmios das dungeons (#1418 em diante): dias, limites, baú, loja, semana, Provações e o material nos ofícios
			auto reg = [](const std::string& name) { return reference_uid(add_str(name.c_str()), 0); };
			std::string out;
			auto dg = [&out](const char* verbo, const std::string& resto) { out.clear(); midgard::motor_ui(0, *sd, "1", verbo, resto, out); return out; };
			auto tem = [&out](const std::string& t) { return out.find(t) != std::string::npos; };
			auto limpa = [&reg]() {
				for (const char* k : { "#DG_S$", "#DG_B1$", "#DG_B2$", "#DG_B3$", "#DG_B4$", "#DG_B5$", "#DG_B6$", "#DG_B7$", "#DG_R1$", "#DG_R2$", "#DG_R3$", "#DG_R4$", "#DG_R5$", "#DG_R6$", "#DG_R7$", "DGP_S$", "DGP_B$", "DGP_R$" })
					pc_setregistry_str(sd, reg(k), "");
				pc_setregistry(sd, reg("DGP_G"), 0);
			};
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			const int64 dust_was = pc_readaccountreg(sd, reg("#MG_DUST"));
			const auto class_was = sd->class_;
			const int32 seg = 20100 - (20100 + 3) % 7;   // uma segunda-feira
			sd->group = player_group_db.find(0);
			limpa();
			midgard::premio_dia_teste(seg);
			const bool d1 = midgard::premio_fechada(90001).empty() && midgard::premio_fechada(90002).empty() && midgard::premio_fechada(90004) == "Abre quarta." && midgard::premio_fechada(90005) == "Abre amanhã.";
			midgard::premio_dia_teste(seg + 6);
			bool dom = true;
			for (const auto& b : midgard::BAUS)
				dom = dom && midgard::premio_fechada(b.id).empty();
			midgard::premio_dia_teste(seg + 1);
			ShowInfo("MGT premio dias: segunda %d domingo %d terca '%s'\n", d1, dom, midgard::premio_fechada(90002).c_str());
			check("premio: cada dungeon abre nos dias dela, e o domingo abre tudo", d1 && dom && midgard::premio_fechada(90002) == "Abre quinta.");
			const bool barrado = dg("entrar", "90002 0").rfind("err|", 0) == 0 && (tem("fechada") || tem("nível"));
			// Limites: 2 por dia, 4 por semana (Ashen Throne, 14)
			midgard::premio_dia_teste(seg);
			auto vence = [](int32 id, int32 dif) { return midgard::premio_venceu(*sd, id, dif, false, false, 300000).find("\"novo\":1") != std::string::npos; };
			fill({});
			const bool l1 = vence(90002, 0) && vence(90002, 0) && !vence(90002, 0);
			midgard::premio_dia_teste(seg + 3);
			const bool l2 = vence(90002, 0) && vence(90002, 0) && !vence(90002, 0);
			midgard::premio_dia_teste(seg + 6);
			const bool l3 = !vence(90002, 0) && vence(90001, 0);
			midgard::premio_dia_teste(seg + 7);
			const bool l4 = vence(90002, 0);
			ShowInfo("MGT premio limites: dia %d outro dia %d semana %d proxima %d barrado %d\n", l1, l2, l3, l4, barrado);
			check("premio: 2 baus por dia e 4 por semana, e zera na segunda", l1 && l2 && l3 && l4 && barrado);
			// O baú fica guardado e entrega uma vez só
			limpa();
			fill({});   // o que passou de 12 no baú guardado já foi entregue
			vence(90001, 0);
			dg("premios", "");
			const bool guardado = tem("[90001,127,[1,2],[1,14],[300000,0,0,0,0,0,0,0,0,0,0,0,0],1,{\"mat\":59871");
			dg("bau", "90001");
			const bool abriu = tem("ok|{\"it\":[[59871,1,") && tem("[59878,1,") && bag(59871) == 1 && bag(59878) == 1;
			ShowInfo("MGT premio bau: guardado %d %s\n", guardado, out.c_str());
			check("premio: o bau fica guardado ate abrir, e sai uma vez so", guardado && abriu && dg("bau", "90001").rfind("err|", 0) == 0 && bag(59871) == 1);
			// Starfall Ore, do Ferreiro (#1703): 1, 2 ou 3, só nas dungeons a partir da 90008
			const auto da_estrela = [&](int32 d, int32 k) { return (" " + midgard::premio_sorteio(*sd, d, k) + " ").find(" 59991." + std::to_string(k + 1) + " ") != std::string::npos; };
			check("premio: o Starfall Ore sai so nas dungeons novas", da_estrela(90008, 0) && da_estrela(90013, 1) && da_estrela(90017, 2) && midgard::premio_sorteio(*sd, 90007, 2).find("59991.") == std::string::npos);
			// Chances: 20 mil baús por dificuldade
			struct Conta { int32 eq[3] = {}, vis = 0, raro = 0, ca[2] = {}, propria = 0, coracao = 0; };
			std::array<Conta, 3> soma{};
			const auto& base = midgard::BAUS[0];
			const auto e_de = [](const std::vector<uint32>& l, uint32 id) { return std::find(l.begin(), l.end(), id) != l.end(); };
			for (int32 k = 0; k < 3; ++k)
				for (int32 n = 0; n < 20000; ++n) {
					std::istringstream in(midgard::premio_sorteio(*sd, 90001, k));
					uint32 id = 0; int32 q = 0; char p = 0;
					while (in >> id >> p >> q) {
						Conta& c = soma[k];
						for (int32 t = 0; t < 3; ++t) c.eq[t] += e_de(base.eq[t], id);
						for (int32 t = 0; t < 2; ++t) c.ca[t] += e_de(base.cartas[t], id);
						c.vis += e_de(base.visuais, id);
						c.raro += id == base.raro;
						c.propria += id == base.carta;
						c.coracao += id == midgard::DG_CORACAO;
					}
				}
			const auto perto = [](int32 n, double pct) { return std::abs(n / 200.0 - pct) <= 0.2 + pct * 0.08; };
			for (int32 k = 0; k < 3; ++k)
				ShowInfo("MGT premio chances %d: pecas %d %d %d, visual %d raro %d, cartas %d %d propria %d, coracao %d em 20000\n", k, soma[k].eq[0], soma[k].eq[1], soma[k].eq[2], soma[k].vis, soma[k].raro, soma[k].ca[0], soma[k].ca[1], soma[k].propria, soma[k].coracao);
			check("premio: as chances sao as da proposta em cada dificuldade", perto(soma[0].eq[0], 12) && soma[0].eq[1] + soma[0].eq[2] == 0 && perto(soma[0].vis, 10) && soma[0].ca[0] + soma[0].ca[1] + soma[0].propria + soma[0].coracao == 0
				&& perto(soma[1].eq[0], 10) && perto(soma[1].eq[1], 8) && soma[1].eq[2] == 0 && perto(soma[1].vis, 15) && perto(soma[1].ca[0], 2) && soma[1].ca[1] == 0
				&& perto(soma[2].eq[0], 7) && perto(soma[2].eq[1], 8) && perto(soma[2].eq[2], 10) && perto(soma[2].vis, 16) && perto(soma[2].raro, 4) && perto(soma[2].ca[0], 2) && perto(soma[2].ca[1], 2) && perto(soma[2].propria, 2) && soma[2].coracao == 20000);
			// Afixos: a peça do baú vem com, a da loja não
			limpa();
			pc_setregistry_str(sd, reg("#DG_B1$"), "490466.1 470306.1");
			fill({});
			dg("bau", "90001");
			int32 com = 0;
			for (const item& it : sd->inventory.u.items_inventory)
				com += (it.nameid == 490466 || it.nameid == 470306) && it.option[0].id != 0;
			// Loja
			midgard::set_config_str("dungeon", "pr_loja_eq", "1", "teste");
			midgard::set_config_str("dungeon", "pr_oferta", "0", "teste");
			fill({ { 59878, 100 } });
			const bool sem_vencer = dg("compra", "490466 a1").rfind("err|Ven", 0) == 0 && bag(59878) == 100;
			vence(90001, 1);
			const bool comprou = dg("compra", "420174 a2").rfind("ok|", 0) == 0 && bag(420174) == 1 && bag(59878) == 40 && dg("compra", "420174 a2").rfind("ok|", 0) == 0 && bag(420174) == 1;
			const bool uma = dg("compra", "490466 a3").rfind("err|", 0) == 0 && tem("desta semana") && bag(59878) == 40;
			const bool caro = dg("compra", "470306 a4").rfind("err|", 0) == 0;
			const bool ja = midgard::armario_tem(*sd, 400460);   // o baú sorteado lá em cima às vezes já deu este visual: aí a compra não registra de novo
			const bool visual = dg("compra", "400460 a5").rfind("ok|", 0) == 0 && tem("\"reg\":1") == !ja && midgard::armario_tem(*sd, 400460) && bag(59878) == 15;
			int32 sem = 0;
			for (const item& it : sd->inventory.u.items_inventory)
				sem += it.nameid == 420174 && it.option[0].id == 0;
			ShowInfo("MGT premio loja: afixos %d sem vencer %d comprou %d uma so %d caro %d visual %d limpa %d\n", com, sem_vencer, comprou, uma, caro, visual, sem);
			check("premio: a peca do bau vem com afixos, a da loja sem; a loja pede a dificuldade vencida e tem limite", com == 2 && sem_vencer && comprou && uma && caro && visual && sem == 1);
			{   // Úteis com limite por semana, a vitrine que muda na segunda, as ofertas e a estreia (#1648, #1659)
				pc_setregistry_str(sd, reg("#DG_U$"), "");
				fill({ { 59878, 400 } });
				const auto& u = midgard::UTEIS[0];
				int32 deu = 0;
				for (int32 k = 0; k <= u.semana; ++k)
					deu += dg("compra", std::to_string(u.item) + " u" + std::to_string(k)).rfind("ok|", 0) == 0;
				const bool limite = deu == u.semana && tem("err|") && bag(u.item) == u.semana * u.n && bag(59878) == 400 - u.semana * u.preco;
				dg("premios", "");
				const std::string vit = out.substr(out.find("\"vit\":["), 60), of = out.substr(out.find("\"of\":["), 40);
				const bool conta = tem("\"ut\":[[" + std::to_string(u.item) + "," + std::to_string(u.n) + "," + std::to_string(u.preco) + "," + std::to_string(u.semana) + "," + std::to_string(u.semana) + "]");
				const uint32 da_vez = static_cast<uint32>(std::atoi(vit.c_str() + 7));
				const bool vitrine = dg("compra", std::to_string(da_vez) + " v1").rfind("ok|", 0) == 0 && tem("\"reg\":1");
				midgard::premio_dia_teste(seg + 14);
				dg("premios", "");
				const bool outra = !tem(vit.substr(0, vit.find(']')));
				const std::string r1 = dg("compra", std::to_string(da_vez) + " v2"), r2 = dg("compra", std::to_string(u.item) + " u9");
				ShowInfo("MGT premio loja semana seguinte: outra %d %s %s\n", outra, r1.c_str(), r2.c_str());
				const bool troca = outra && r1.rfind("err|", 0) == 0 && r2.rfind("ok|", 0) == 0;
				const bool aberta = midgard::premio_fechada(90008).empty() && midgard::premio_fechada(90011).empty();
				midgard::premio_dia_teste(midgard::ESTREIA_FIM + 1);
				const bool acaba = !midgard::premio_fechada(90008).empty() || !midgard::premio_fechada(90011).empty() || !midgard::premio_fechada(90009).empty();
				ShowInfo("MGT premio loja nova: limite %d conta %d vitrine %u %d troca %d estreia %d %d %s %s\n", limite, conta, da_vez, vitrine, troca, aberta, acaba, vit.c_str(), of.c_str());
				check("premio: uteis tem limite por semana, a vitrine troca e a estreia abre as novas todos os dias", limite && conta && vitrine && troca && aberta && acaba);
				midgard::premio_dia_teste(seg);
				Sql_QueryStr(mmysql_handle, ("DELETE FROM `midgard_armario_visual` WHERE `item_id` = " + std::to_string(da_vez)).c_str());
				midgard::set_config_str("dungeon", "pr_loja_eq", "", "teste");
				midgard::set_config_str("dungeon", "pr_oferta", "", "teste");
				pc_setregistry_str(sd, reg("#DG_U$"), "");
			}
			{   // Ranking (#1647): grupo e solo separados, posição pelo tempo, e os totais de cada um
				using P = midgard::s_rank_pj;
				const std::vector<P> dupla = { P{ 11, "A'na", 4060, 260, 0, 1, 900, 50 }, P{ 12, "Beto", 4066, 250, 2, 3, 100, 20 } }, um_so = { P{ 11, "A'na", 4060, 261, 0, 0, 500, 70 } };
				const auto r1 = midgard::rank_grava(90001, 1, false, false, 300000, dupla), r2 = midgard::rank_grava(90001, 1, false, false, 200000, dupla), r3 = midgard::rank_grava(90001, 1, false, false, 250000, dupla), r4 = midgard::rank_grava(90001, 1, false, false, 400000, um_so);
				dg("rank", "quadro");
				ShowInfo("MGT rank %d/%d %d/%d %d/%d %d/%d %s\n", r1.first, r1.second, r2.first, r2.second, r3.first, r3.second, r4.first, r4.second, out.c_str());
				const bool quadro = out == "ok|{\"q\":[[90001,1,3,200000,\"A'na, Beto\",1,400000,\"A'na\"]],\"n\":4}";
				dg("rank", "lista g 0 -1 tempo");
				const bool grupo = tem("ok|{\"l\":[[2,90001,1,0,0,2,200000,1000,2,50,4,") && tem("[[\"A'na\",4060,260,900,0,50,1],[\"Beto\",4066,250,100,2,20,3]]]") && std::count(out.begin(), out.end(), '\'') == 3;
				dg("rank", "lista s 90001 1 dps");
				const bool solo = tem("[[4,90001,1,0,0,1,400000,500,0,70,0,") && std::count(out.begin(), out.end(), '\'') == 1;
				dg("rank", "pessoas");
				ShowInfo("MGT rank pessoas %s\n", out.c_str());
				const bool pessoas = tem("[[11,\"A'na\",4060,261,4,1,3,3200,5,70,0,4],[12,\"Beto\",4066,250,3,0,0,300,1,20,6,0]]") || tem("[11,\"A'na\",4060,261,4,1,3,3200,");
				check("rank: posicao, grupo e solo separados, quadro e totais por personagem", r1 == std::pair<int32, int32>{ 1, 1 } && r2 == std::pair<int32, int32>{ 1, 2 } && r3 == std::pair<int32, int32>{ 2, 3 } && r4 == std::pair<int32, int32>{ 1, 1 } && quadro && grupo && solo && pessoas && dg("rank", "lista x 0 0 tempo").rfind("err|", 0) == 0);
				Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_dungeon_vitoria`");
				Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_dungeon_vitoria_pj`");
			}
			// Baú da semana: 4 dungeons diferentes, uma escolha, e o passe
			limpa();
			fill({});
			vence(90001, 0); vence(90002, 0); vence(90003, 0);
			const bool tres = dg("semana", "59871 s1").rfind("err|Ven", 0) == 0;
			vence(90004, 0);
			const bool quatro = dg("semana", "59871 s2").rfind("ok|", 0) == 0 && bag(59871) == 5 && bag(59879) == 1;
			check("premio: o bau da semana pede quatro dungeons diferentes e sai uma vez", tres && quatro && dg("semana", "59872 s3").rfind("err|", 0) == 0);
			// Configurar
			const bool so_gm = dg("pcfg", "").rfind("err|", 0) == 0 && dg("pcfgset", "mat=9,9,9").rfind("err|", 0) == 0;
			sd->group = player_group_db.find(99);
			const bool recusa = dg("pcfgset", "mat=1,2").rfind("err|", 0) == 0 && dg("pcfgset", "vis=1001,0,0").rfind("err|", 0) == 0 && dg("pcfgset", "nada=1").rfind("err|", 0) == 0 && dg("pcfgset", "it_90001=eq0=999999999").rfind("err|", 0) == 0;
			const bool mudou = dg("pcfgset", "mat=3,4,5;dia_90002=2;lim_90002=1,1") == "ok|1" && dg("pcfgset", "it_90001=eq0=490218;eq1=;eq2=;ca0=;ca1=;vis=;raro=") == "ok|1";
			midgard::premio_dia_teste(seg + 1);
			dg("premios", "");
			const bool valeu = tem("\"mat\":[3,4,5]") && tem("[90002,2,[0,1],") && tem("\"eq\":[[490218],[],[]]") && midgard::premio_fechada(90002).empty();
			dg("pcfgset", "mat=1,2,4;dia_90002=73;lim_90002=2,4");
			dg("pcfgset", "it_90001=");
			dg("premios", "");
			ShowInfo("MGT premio configurar: so gm %d recusa %d mudou %d valeu %d\n", so_gm, recusa, mudou, valeu);
			check("premio: configurar e so de GM, recusa numero e item errados, e vale na hora", so_gm && recusa && mudou && valeu && tem("\"mat\":[1,2,4]") && tem("\"eq\":[[490466],[420174],[470306]]"));
			sd->group = player_group_db.find(0);
			{   // Abismo (#1828): só dungeon vencida no Pesadelo, um nível por vez (em qualquer uma), material no baú e recorde próprio
				limpa();
				fill({});
				pc_setaccountreg(sd, reg("#DG_ABISMO"), 0);
				midgard::premio_dia_teste(seg);
				const uint32 lv0 = sd->status.base_level;
				sd->status.base_level = 260;
				const bool sem = dg("entrar", "90001 11").rfind("err|Ven", 0) == 0 && tem("Pesadelo");
				vence(90001, 2);
				const bool pula = dg("entrar", "90001 12").rfind("err|Ven", 0) == 0 && tem("anterior") && dg("entrar", "90001 21").rfind("err|", 0) == 0 && dg("entrar", "90001 3").rfind("err|", 0) == 0;
				sd->status.base_level = lv0;
				vence(90001, 11);
				const int32 sobe = midgard::premio_abismo(*sd);
				vence(90002, 18);
				vence(90002, 12);
				dg("bau", "90002");
				const int32 sigil = bag(59778), heart = bag(59779), crown = bag(59780);   // VIII: 3, 3 e 1; e o II: 1 Sigil
				dg("premios", "");
				const bool rec = tem("[90001,127,[2,2],[2,14],[0,0,300000,300000,0,") && tem("\"ab_crown\":[0,0,0,0,0,0,0,1,2,3]");
				dg("nossas", "");
				ShowInfo("MGT abismo premio: sem %d pula %d sobe %d depois %d sigil %d heart %d crown %d rec %d\n", sem, pula, sobe, midgard::premio_abismo(*sd), sigil, heart, crown, rec);
				check("abismo: pede o Pesadelo vencido e um nivel por vez, e o registro so sobe", sem && pula && sobe == 1 && midgard::premio_abismo(*sd) == 8 && tem("\"ab\":{\"ate\":8,\"vida\":[1800,2124,"));
				check("abismo: o bau traz os materiais do nivel e o recorde e do nivel", sigil == 4 && heart == 3 && crown == 1 && rec);
				// Arcanos (#1829): a carta fica a mesma até vencer, vira uma por dia, e quem vence leva
				limpa();
				fill({});
				for (const char* k : { "#DG_ARC", "#DG_ARCM", "#DG_ARCD" })
					pc_setaccountreg(sd, reg(k), 0);
				const int32 a1 = midgard::premio_arcano(*sd);
				const bool mesma = a1 == midgard::premio_arcano(*sd) && a1 >= 1 && a1 <= 18;
				const bool vira = dg("virar", "").rfind("ok|", 0) == 0 && midgard::premio_arcano(*sd) != a1 && dg("virar", "").rfind("err|", 0) == 0;
				const int32 a2 = midgard::premio_arcano(*sd);
				midgard::premio_venceu(*sd, 90002, 11, false, false, 300000, a2);
				dg("bau", "90002");
				const bool levou = bag(midgard::ARCANOS[a2 - 1]) == 1 && midgard::premio_arcanos(*sd) == 1 << (a2 - 1) && midgard::premio_arcano(*sd) != a2;
				for (const char* k : { "#DG_ARCM", "#DG_ARCI" })   // já venceu o VIII: falta quem não tem a normal ou a invertida
					pc_setaccountreg(sd, reg(k), (1 << 18) - 1 - (1 << 4));
				pc_setaccountreg(sd, reg("#DG_ARC"), 0);
				const bool falta = midgard::premio_arcano(*sd) == 5;
				pc_setaccountreg(sd, reg("#DG_ARCI"), 0);
				fill({});
				pc_setregistry_str(sd, reg("#DG_S$"), "");
				midgard::premio_venceu(*sd, 90002, 16, false, false, 300000, 9);   // no VI a carta é a invertida
				dg("bau", "90002");
				const bool inv = bag(midgard::ARCANOS_INV[8]) == 1 && bag(midgard::ARCANOS[8]) == 0 && midgard::premio_arcanos(*sd, true) == 1 << 8;
				check("arcano: do VI em diante a carta que se ganha e a invertida", inv);
				pc_setaccountreg(sd, reg("#DG_ARCI"), 0);
				ShowInfo("MGT arcano: mesma %d vira %d levou %d falta %d\n", mesma, vira, levou, falta);
				check("arcano: a carta so muda ao vencer ou uma vez por dia, quem vence a leva e sai primeiro a que falta", mesma && vira && levou && falta);
				for (const char* k : { "#DG_ARC", "#DG_ARCM", "#DG_ARCD" })
					pc_setaccountreg(sd, reg(k), 0);
				// Baralho (#1831): três na mesa, fica uma, não repete, e cada raridade no seu nível
				limpa();
				fill({});
				for (const char* k : { "#DG_BAR$", "#DG_BARM$" })
					pc_setaccountregstr(sd, reg(k), "");
				const auto tres = [&]() {   // as cartas da primeira vitória da mesa
					dg("premios", "");
					std::vector<std::pair<uint32, int32>> l;
					size_t i = out.find("\"bar\":{\"f\":[[");
					for (int32 k = 0; k < 3 && i != std::string::npos; ++k) {
						uint32 id = 0;
						int32 r = 0;
						i = out.find(k == 0 ? "[[[" : ",[", i + (k == 0 ? 0 : 1));
						if (i == std::string::npos || sscanf(out.c_str() + i + (k == 0 ? 3 : 2), "%u,%d", &id, &r) != 2)
							break;
						l.emplace_back(id, r);
					}
					return l;
				};
				bool so_comuns = true, dif3 = true, pega = true, resto = true;
				std::set<uint32> ja;
				for (int32 n = 0; n < 12; ++n) {
					midgard::premio_dia_teste(seg + 7 + n);
					midgard::premio_venceu(*sd, 90001, 11, false, false, 300000);
					const auto l = tres();
					dif3 = dif3 && l.size() == 3 && l[0].first != l[1].first && l[1].first != l[2].first && l[0].first != l[2].first;
					if (l.size() != 3)
						break;
					for (const auto& [id, r] : l)
						so_comuns = so_comuns && r == 1 && ja.count(id) == 0;
					resto = resto && dg("carta", "501 a" + std::to_string(n)).rfind("err|", 0) == 0;
					pega = pega && dg("carta", std::to_string(l[1].first) + " b" + std::to_string(n)).rfind("ok|", 0) == 0 && bag(l[1].first) == 1 && dg("carta", std::to_string(l[1].first) + " b" + std::to_string(n)).rfind("ok|", 0) == 0 && bag(l[1].first) == 1;
					ja.insert(l[1].first);
					fill({});
				}
				int32 raras = 0, lend = 0, n8 = 0, cedo = 0, proibidas = 0, n10 = 0, trocada = 0;
				for (int32 n = 0; n < 60; ++n) {
					midgard::premio_dia_teste(seg + 30 + n);
					midgard::premio_venceu(*sd, 90001, 18, false, false, 300000);
					const auto l = tres();
					n8 += static_cast<int32>(l.size());
					for (const auto& [id, r] : l) {
						raras += r == 2;
						lend += r == 3;
						cedo += r == 4;
					}
					if (!l.empty())
						dg("carta", std::to_string(l[0].first) + " c" + std::to_string(n));
					fill({});
				}
				dg("carta", "501 z");
				for (int32 n = 0; n < 300; ++n) {   // no X, 1% por carta; com todas as outras já pegas, a proibida continua sem entrar no lugar delas
					if (n == 200) {
						std::string m;
						constexpr size_t q = std::size(midgard::BARALHO);
						for (size_t i = 0; i < q; i += 4) {
							int32 v = 0;
							for (size_t j = i; j < std::min(q, i + 4); ++j)
								v |= midgard::BARALHO[j].raridade != 4 ? 1 << (j - i) : 0;
							m += "0123456789abcdef"[v];
						}
						pc_setaccountregstr(sd, reg("#DG_BARM$"), m.c_str());
						midgard::set_config_str("dungeon", "pr_ab_rara", "300,50,0", "teste");
					}
					midgard::premio_dia_teste(seg + 100 + n);
					midgard::premio_venceu(*sd, 90001, 20, false, false, 300000);
					const auto l = tres();
					n10 += static_cast<int32>(l.size());
					for (const auto& [id, r] : l)
						(n < 200 ? proibidas : trocada) += r == 4;
					if (!l.empty())
						dg("carta", std::to_string(l[0].first) + " d" + std::to_string(n));
					fill({});
				}
				midgard::set_config_str("dungeon", "pr_ab_rara", "", "teste");
				ShowInfo("MGT baralho X: %d cartas, %d proibidas em 200 vitorias, %d antes do X, %d no lugar de outra\n", n10, proibidas, cedo, trocada);
				check("baralho: a proibida so sai no X, e bem rara", n10 == 900 && cedo == 0 && proibidas >= 1 && proibidas <= 18 && trocada == 0);
				ShowInfo("MGT baralho: comuns %d diferentes %d pega %d recusa %d; no VIII, %d cartas, %d raras e %d lendarias\n", so_comuns, dif3, pega, resto, n8, raras, lend);
				check("baralho: tres cartas diferentes e novas na mesa, fica uma so, e o pedido repetido nao da outra", so_comuns && dif3 && pega && resto && ja.size() == 12);
				check("baralho: no VIII saem as raras e as lendarias", n8 == 180 && raras >= 25 && raras <= 90 && lend >= 1 && lend <= 25);
				for (const char* k : { "#DG_BAR$", "#DG_BARM$" })
					pc_setaccountregstr(sd, reg(k), "");
				fill({});
				pc_setaccountreg(sd, reg("#DG_ABISMO"), 0);
			}
			// Provações: por personagem, grau a grau, e o bônus sem Auto Caça
			limpa();
			fill({});
			midgard::premio_dia_teste(seg);
			sd->class_ = MAPID_WINDHAWK;
			const bool classe = midgard::dungeon_classe(*sd, "Windhawk") && !midgard::dungeon_classe(*sd, "Cardinal") && dg("entrar", "91003 0").rfind("err|S", 0) == 0;
			const uint32 lv_was = sd->status.base_level;
			sd->status.base_level = 260;
			const bool pulo = dg("entrar", "91001 1").rfind("err|Ven", 0) == 0;
			sd->status.base_level = lv_was;
			const std::string p1 = midgard::premio_venceu(*sd, 91001, 0, true, true, 200000), p2 = midgard::premio_venceu(*sd, 91001, 1, true, false, 210000);
			dg("bau", "91001");
			const int32 marcas = bag(59890);
			dg("premios", "");
			ShowInfo("MGT premio provacao: classe %d pulo %d %s %s marcas %d grau %d\n", classe, pulo, p1.c_str(), p2.c_str(), marcas, midgard::premio_grau(*sd));
			check("premio: Provacao so da classe, um grau por vez, um bau por dia, e sem o bot paga mais", classe && pulo && p1.find("\"novo\":1") != std::string::npos && p2.find("\"novo\":0") != std::string::npos && marcas == 2 && midgard::premio_grau(*sd) == 2
				&& tem("[91001,\"Windhawk\",59890,[1,1],[1,4],2,[0,210000,0,0,0],[200000,0,0,0,0],1,0,"));
			int32 cartas4 = 0, cartas1 = 0;   // a carta da classe (#1832): 20% no V, nada no III
			for (int32 n = 0; n < 100; ++n)
				for (const int32 g : { 2, 4 }) {
					midgard::premio_dia_teste(seg + 14 + n * 4 + (g == 4 ? 2 : 0));
					pc_setregistry_str(sd, reg("DGP_B$"), "");
					midgard::premio_venceu(*sd, 91001, g, true, false, 200000);
					const char* t = pc_readregistry_str(sd, reg("DGP_B$"));
					(g == 4 ? cartas4 : cartas1) += t != nullptr && strstr(t, "300595.1") != nullptr;
				}
			pc_setregistry_str(sd, reg("DGP_B$"), "");
			ShowInfo("MGT premio: carta da classe em %d de 100 no grau V e %d no III\n", cartas4, cartas1);
			check("premio: a carta da 4a classe sai nos graus altos da Provacao dela", cartas4 >= 5 && cartas4 <= 40 && cartas1 == 0);
			midgard::premio_dia_teste(seg);
			sd->class_ = class_was;
			// Material nos ofícios: a peça da Provação pede as Marcas dela, e o visual lendário, o brocado
			sd->group = player_group_db.find(99);
			midgard::set_config_int("ferreiro", "npc", 0, "teste");
			midgard::set_config_int("tecelao", "npc", 0, "teste");
			midgard::ferreiro_ui(0, sd, "650 catalogo");
			const bool na_lista = has("[59894,4,1,0,59890,\"Prova%C3%A7%C3%A3o%3A%20Windhawk\",30,0,0,0]") && has("[490609,4,1,0,59890,");
			std::map<uint32, uint32> pede;
			for (const auto& p : midgard::ferreiro_pratos())
				if (p.item == 59894 || p.item == 490525)
					for (const auto& [m, n] : p.need)
						if (m >= 59890 && m <= 59893)
							pede[p.item] = m * 100 + n;
			int32 osso = 0;
			for (const auto& p : midgard::ferreiro_pratos())
				osso += std::any_of(p.need.begin(), p.need.end(), [](const auto& x) { return x.first == 59876; });
			fill({ { 59874, 4 }, { 59934, 2 }, { 59936, 2 } });
			pc_setaccountreg(sd, reg("#MG_DUST"), 1000);
			sd->status.zeny = 3000000;
			midgard::set_config_int("tecelao", "extra", 0, "teste");
			midgard::set_config_int("tecelao", "extra_nv", 0, "teste");
			midgard::tecelao_ui(0, sd, "651 tecer 3 2 0 b1");
			const bool teceu = has("ok|{\"item\":59885,\"n\":2") && bag(59885) == 2 && bag(59874) == 0;
			fill({ { 59885, 3 } });
			midgard::tecelao_ui(0, sd, "652 fazer 480408 0 b2");
			const bool lendario = has("ok|{\"item\":480408") && bag(480408) == 1 && bag(59885) == 0;
			ShowInfo("MGT premio oficios: lista %d suit %u cardinal %u osso %d teceu %d lendario %d\n", na_lista, pede[59894], pede[490525], osso, teceu, lendario);
			midgard::ferreiro_ui(0, sd, "653 catalogo");
			check("premio: o Ferreiro tem as reliquias e as pecas das Provacoes novas", has("[59720,5,1,0,59700,\"Rel%C3%ADquias%20das%20dungeons\",24,0,0,0]") && has("[59750,4,1,0,59730,") && has("[59777,4,1,0,59741,"));
			check("premio: Ferreiro e Tecelao usam o material das dungeons", na_lista && pede[59894] == 5989030 && pede[490525] == 5989208 && osso >= 10 && teceu && lendario);
			// O Banco sabe de onde vem
			int32 origens = 0;
			for (const auto& [id, de] : midgard::premio_origens())
				if (!item_db.exists(id) && id != 55004 && id != 55005 && !(id >= 59901 && id <= 59906)) {   // caixas ARPG e Selo: a imagem de teste não tem
					++origens;
					ShowInfo("MGT premio: %u (%s) nao existe\n", id, de.c_str());
				}
			check("premio: tudo o que os baus dao existe no servidor", origens == 0);
			std::string vistos = "480408";   // o Armário tem os testes dele, com a mesma conta
			for (const auto& b : midgard::BAUS) {
				vistos += "," + std::to_string(b.raro);
				for (const uint32 id : b.visuais)
					vistos += "," + std::to_string(id);
			}
			Sql_QueryStr(mmysql_handle, ("DELETE FROM `midgard_armario_visual` WHERE `item_id` IN (" + vistos + ")").c_str());
			midgard::armario_final();
			midgard::armario_init();
			limpa();
			midgard::premio_dia_teste(0);
			for (const char* k : { "extra", "extra_nv" })
				midgard::set_config_int("tecelao", k, k[5] == 0 ? 50 : 2, "teste");
			pc_setaccountreg(sd, reg("#MG_DUST"), dust_was);
			sd->status.zeny = zeny_was;
			sd->group = group_was;
			fill({});
		}
		{   // ---- Tecelão (épico 91): tecido, visual que entra no Armário, chance do fio e admin
			auto te = [](const std::string& t) { midgard::tecelao_ui(0, sd, t.c_str()); };
			auto tc = [](const char* key, int64 n) { midgard::set_config_int("tecelao", key, n, "teste"); };
			auto reg = [](const std::string& name) { return reference_uid(add_str(name.c_str()), 0); };
			auto conta = [](const char* sql) { int32 n = -1; if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) { char* d = nullptr; Sql_GetData(mmysql_handle, 0, &d, nullptr); n = d != nullptr ? atoi(d) : -1; } Sql_FreeResult(mmysql_handle); return n; };
			auto rate = [](const char* map, uint16 mob) {   // o fio daquele monstro, no mapa
				const std::shared_ptr<s_map_drops> m = map_drop_db.find(static_cast<uint16>(map_mapname2mapid(map)));
				if (m != nullptr && m->specific.count(mob) != 0)
					for (const auto& [k, d] : m->specific[mob])
						if (d->nameid >= 59928 && d->nameid <= 59933)
							return static_cast<int32>(d->rate);
				return -1;
			};
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			const int64 dust_was = pc_readaccountreg(sd, reg("#MG_DUST"));
			sd->group = player_group_db.find(99);
			tc("npc", 0);
			tc("extra", 0);
			tc("extra_nv", 0);
			pc_setaccountreg(sd, reg("#TEC_EXP"), 0);
			const int32 n = conta("SELECT COUNT(*) FROM `midgard_tecelao_visual`");
			check("tecelao: os visuais entraram, e o Ferreiro ficou sem nenhum", n == static_cast<int32>(std::size(midgard::SEED_VISUAIS) + std::size(midgard::SEED_EFEITOS) + std::size(midgard::SEED_LOJA)) + conta("SELECT COUNT(*) FROM `midgard_tecelao_visual` WHERE `raro` = 2") && conta("SELECT COUNT(*) FROM `midgard_ferreiro_item` WHERE `faixa` = 0") == 0);
			te("600 catalogo");
			check("tecelao: cartas de efeito (raro) e de pegada (comum) entram na lista", std::size(midgard::SEED_EFEITOS) == 36 && has("[29142,1,1]") && has("[313065,0,1]") && has("[313955,0,1]") && has("[313957,0,1]") && has("[29040,1,1]") && has("[19511,0,1]"));   // as três últimas só a loja de cash tinha (#1856)
			check("tecelao: catalogo com fios, tecidos e visuais", has("\"f\":[[59928,0,[[1371,\"gefenia01\"]]]") && has("\"t\":[59934,59935,59936]") && has("\"chance\":[300,300,1,100000]"));
			const bool r300 = rate("gefenia01", 1371) == 333 && rate("odin_tem02", 1753) == 333 && rate("abbey01", 1867) == 333 && rate("gl_chyard_", 2481) == 333 && rate("niflheim", 1509) == 333 && rate("nif_fild02", 1505) == 333 && rate("nif_fild01", 1506) == 333;
			te("601 cfgset chance=100");
			const bool r100 = has("ok|1") && rate("gefenia01", 1371) == 1000 && rate("nif_fild01", 1506) == 1000;
			te("602 cfgset chance=300");
			ShowInfo("MGT tecelao chance: %d %d\n", r300, r100);
			check("tecelao: o fio cai so do monstro certo, e a chance do admin vale na hora", r300 && r100 && rate("gefenia01", 1371) == 333 && rate("niflheim", 1506) == -1);
			// Tecido: 2 + 2 fios e 50 de Dust
			fill({ { 59928, 7 }, { 59929, 6 } });
			pc_setaccountreg(sd, reg("#MG_DUST"), 100);
			te("603 tecer 0 3 0 t1");
			const bool dust = has("err|Falta Essence Dust") && bag(59928) == 7;
			te("604 tecer 1 1 0 t2");
			const bool lack = has("err|Falta ") && bag(59928) == 7;
			te("605 tecer 0 2 0 t3");
			const bool wove = has("ok|{\"item\":59934,\"n\":2,\"extra\":0") && bag(59934) == 2 && bag(59928) == 3 && bag(59929) == 2 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0 && pc_readaccountreg(sd, reg("#TEC_EXP")) == 3000;
			te("606 tecer 0 2 0 t3");
			const bool same = has("ok|{") && bag(59934) == 2;
			tc("extra", 1000);
			pc_setaccountreg(sd, reg("#MG_DUST"), 50);
			te("607 tecer 0 1 0 t4");
			const bool more = has("\"n\":2,\"extra\":1") && bag(59934) == 4;
			tc("extra", 0);
			ShowInfo("MGT tecelao tecer: dust %d falta %d teceu %d repetido %d a mais %d\n", dust, lack, wove, same, more);
			check("tecelao: tece, recusa sem gastar, nao repete a senha e da um a mais", dust && lack && wove && same && more);
			// Visual comum: 2 do tecido item % 3
			uint32 alvo = 0;
			for (const auto& [id, raro] : midgard::SEED_VISUAIS)
				if (alvo == 0 && raro == 0 && id % 3 == 0 && item_db.exists(id))
					alvo = id;
			fill({ { 59934, 2 } });
			pc_setaccountreg(sd, reg("#MG_DUST"), 100);
			sd->status.zeny = 499999;
			const std::string who = std::to_string(alvo);
			te("610 fazer " + who + " 0 v1");
			const bool poor = has("err|Falta zeny") && bag(59934) == 2;
			sd->status.zeny = 500000;
			te("611 fazer " + who + " 0 v2");
			ShowInfo("MGT tecelao visual %u: %s\n", alvo, midgard::ui_last_reply.c_str());
			const bool made = has("ok|{\"item\":" ) && has("\"reg\":1") && bag(alvo) == 1 && bag(59934) == 0 && sd->status.zeny == 0;
			te("612 fazer " + who + " 0 v2");
			const bool once = bag(alvo) == 1;
			// Raro: um de cada
			te("613 muda raro 1 " + who);
			fill({ { 59934, 1 }, { 59935, 1 } });
			pc_setaccountreg(sd, reg("#MG_DUST"), 200);
			sd->status.zeny = 1000000;
			te("614 fazer " + who + " 0 v3");
			const bool two = has("err|Falta ") && bag(59934) == 1;
			fill({ { 59934, 1 }, { 59935, 1 }, { 59936, 1 } });
			te("615 fazer " + who + " 0 v4");
			const bool three = has("ok|{") && bag(alvo) == 1 && bag(59936) == 0;
			ShowInfo("MGT tecelao visual: pobre %d fez %d uma vez %d faltou %d raro %d\n", poor, made, once, two, three);
			check("tecelao: visual comum e raro gastam o certo, uma vez so", poor && made && once && two && three);
			{   // Técnicas (#1711): preço, Troca de fios, Retalhos, Olho de fio e Desfiar. O `alvo` já está no Armário e foi feito duas vezes
				const std::string feito = "#TEC_R" + who;
				const int64 exp_was = pc_readaccountreg(sd, reg("#TEC_EXP"));
				te("616 muda raro 0 " + who);
				pc_setaccountreg(sd, reg("#TEC_EXP"), 0);
				fill({ { 59928, 7 } });
				te("630 trocar 59928 59932 2 0 w1");
				const bool cedo = has("err|A Troca de fios") && bag(59928) == 7 && midgard::tecelao_fio(sd, 59928, 1000) == 1000;
				te("631 desfiar 1 " + who + "," + who + " w2");
				const bool cedo2 = has("err|Desfiar");
				pc_setaccountreg(sd, reg("#TEC_EXP"), 2000000);
				te("632 trocar 59928 59932 2 0 w3");
				const bool troca = has("ok|{\"item\":59932,\"n\":2,\"gastou\":6}") && bag(59928) == 1 && bag(59932) == 2;
				te("633 trocar 59932 59874 1 0 w4");
				const bool eclipse = has("err|Escolha") && bag(59932) == 2 && midgard::tecelao_fio(sd, 59874, 1000) == 1000;
				const bool olho = midgard::tecelao_fio(sd, 59928, 1000) == 1250 && midgard::tecelao_fio(sd, 501, 1000) == 1000 && midgard::tecelao_fio(nullptr, 59928, 1000) == 1000;
				tc("retalho", 100);
				fill({ { 59928, 2 }, { 59929, 2 } });
				pc_setaccountreg(sd, reg("#MG_DUST"), 25);
				te("634 tecer 0 1 0 w5");
				const bool linha = has("ok|{") && bag(59934) == 1 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0;
				fill({ { 59934, 2 } });
				pc_setaccountreg(sd, reg("#MG_DUST"), 75);
				sd->status.zeny = 375000;
				te("635 fazer " + who + " 0 w6");
				const bool retalho = has("\"volta\":59934,") && bag(alvo) == 1 && bag(59934) == 1 && sd->status.zeny == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0 && pc_readaccountreg(sd, reg(feito)) == 3;
				fill({ { alvo, 1 }, { alvo, 1 }, { alvo, 1 } });
				sd->inventory.u.items_inventory[0].refine = 5;
				te("636 estado 0");
				const bool lista = has(("\"desfia\":{\"" + who + "\":2}").c_str());
				te("637 desfiar 1 " + who + " w7");
				const bool impar = has("err|Marque de 2 em 2") && bag(alvo) == 3;
				te("638 desfiar 1 " + who + "," + who + " w8");
				const bool desfez = has("ok|{\"item\":59935,\"n\":1}") && bag(59935) == 1 && bag(alvo) == 1 && sd->inventory.u.items_inventory[0].refine == 5 && pc_readaccountreg(sd, reg(feito)) == 1;
				te("639 desfiar 1 " + who + "," + who + " w8");
				const bool uma = has("ok|{") && bag(59935) == 1;
				fill({ { alvo, 1 }, { alvo, 1 } });
				te("640 desfiar 1 " + who + "," + who + " w9");
				const bool alheio = has("err|S") && bag(alvo) == 2;   // só um dos dois saiu daqui
				ShowInfo("MGT tecelao tecnicas: cedo %d%d troca %d eclipse %d olho %d linha %d retalho %d lista %d impar %d desfez %d uma %d alheio %d | %s\n", cedo, cedo2, troca, eclipse, olho, linha, retalho, lista, impar, desfez, uma, alheio, midgard::ui_last_reply.c_str());
				check("tecelao: as seis tecnicas, cada uma no nivel dela, e nada se gasta na recusa", cedo && cedo2 && troca && eclipse && olho && linha && retalho && lista && impar && desfez && uma && alheio);
				tc("retalho", 20);
				pc_setaccountreg(sd, reg(feito), 0);
				pc_setaccountreg(sd, reg("#TEC_EXP"), exp_was);
				fill({});
			}
			{   // Fazer direto dos fios (#1778) e coleções (#1782)
				const int64 exp_was = pc_readaccountreg(sd, reg("#TEC_EXP"));
				pc_setaccountreg(sd, reg("#TEC_EXP"), 0);
				tc("retalho", 0);
				fill({ { 59934, 1 }, { 59928, 2 }, { 59929, 2 } });
				pc_setaccountreg(sd, reg("#MG_DUST"), 149);
				sd->status.zeny = 500000;
				te("641 direto " + who + " 0 y1");
				const bool pobre = has("err|Falta Essence Dust") && bag(59934) == 1 && bag(59928) == 2 && sd->status.zeny == 500000;
				pc_setaccountreg(sd, reg("#MG_DUST"), 150);
				fill({ { 59934, 1 }, { 59928, 2 }, { 59929, 1 } });
				te("642 direto " + who + " 0 y2");
				const bool sem = has("err|Falta ") && bag(59934) == 1 && bag(59928) == 2 && bag(59929) == 1 && pc_readaccountreg(sd, reg("#MG_DUST")) == 150;
				fill({ { 59934, 1 }, { 59928, 2 }, { 59929, 2 } });
				te("643 direto " + who + " 0 y3");
				const bool teceu = has("\"teceu\":[1,0,0,0],\"extra\":{}") && has("\"xp\":2500,") && bag(alvo) == 1 && bag(59934) == 0 && bag(59928) == 0 && bag(59929) == 0 && sd->status.zeny == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0;
				te("644 direto " + who + " 0 y3");
				const bool umavez = has("ok|{") && bag(alvo) == 1;
				tc("extra", 1000);
				fill({ { 59928, 4 }, { 59929, 4 } });
				pc_setaccountreg(sd, reg("#MG_DUST"), 200);
				sd->status.zeny = 500000;
				pc_setaccountreg(sd, reg("#TEC_EXP"), 0);
				te("645 direto " + who + " 0 y4");
				const bool amais = has("\"teceu\":[2,0,0,0],\"extra\":{\"59934\":2}") && bag(59934) == 2 && bag(alvo) == 1;
				tc("extra", 0);
				fill({ { 59874, 6 }, { 59928, 6 }, { 59929, 6 }, { 59932, 6 }, { 59933, 6 } });
				pc_setaccountreg(sd, reg("#MG_DUST"), 1300);
				sd->status.zeny = 3000000;
				pc_setaccountreg(sd, reg("#TEC_EXP"), 0);
				te("646 direto 480408 0 y5");
				const bool lendario = has("\"teceu\":[3,0,3,3]") && has("\"xp\":27000,") && bag(480408) == 1 && bag(59874) == 0 && bag(59928) == 0 && bag(59933) == 0 && bag(59885) == 0 && pc_readaccountreg(sd, reg("#MG_DUST")) == 0;
				ShowInfo("MGT tecelao direto: pobre %d sem fio %d teceu %d uma vez %d a mais %d lendario %d | %s\n", pobre, sem, teceu, umavez, amais, lendario, midgard::ui_last_reply.c_str());
				check("tecelao: fazer direto dos fios gasta tudo de uma vez, ou nada", pobre && sem && teceu && umavez && amais && lendario);

				te("647 catalogo");
				const bool lista = has("\"c\":[[\"Gatos\",0,[5057,") && has("[\"Perucas da sorte\",0,[5273,5274,5275,5276]]") && midgard::COLECOES.size() < 63;
				tc("npc", 1);   // o prêmio não pede o tecelão por perto; fazer pede
				fill({});
				pc_setaccountreg(sd, reg("#MG_DUST"), 0);
				for (const uint32 id : { 5273, 5274, 5275 })
					midgard::armario_registra(*sd, id);
				te("648 receber 10 y6");
				const bool falta = has("err|Faltam 1 ") && bag(59934) == 0;
				midgard::armario_registra(*sd, 5276);
				te("649 receber 10 y7");
				const bool pagou = has("ok|{\"mats\":{\"59934\":1,\"59935\":1,\"59936\":1},\"dust\":300}") && bag(59934) == 1 && bag(59936) == 1 && pc_readaccountreg(sd, reg("#MG_DUST")) == 300;
				te("650 receber 10 y8");
				const bool denovo = has("err|Voc") && bag(59934) == 1;
				te("651 receber 99 y9");
				const bool fora = has("err|Essa");
				te("652 estado 0");
				const bool marcada = has("\"col\":[10]");
				te("653 direto " + who + " 0 y10");
				const bool perto = has("err|") && has("Nada foi gasto");
				tc("npc", 0);
				ShowInfo("MGT tecelao colecao: lista %d falta %d pagou %d de novo %d fora %d marcada %d perto %d | %s\n", lista, falta, pagou, denovo, fora, marcada, perto, midgard::ui_last_reply.c_str());
				check("tecelao: a colecao paga uma vez, so completa, e sem o tecelao por perto", lista && falta && pagou && denovo && fora && marcada && perto);
				tc("retalho", 20);
				pc_setaccountreg(sd, reg("#TEC_COL"), 0);
				pc_setaccountreg(sd, reg(("#TEC_R" + who).c_str()), 0);
				pc_setaccountreg(sd, reg("#TEC_R480408"), 0);
				pc_setaccountreg(sd, reg("#TEC_EXP"), exp_was);
				fill({});
				Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_armario_visual` WHERE `item_id` IN (480408,5273,5274,5275,5276)");
			}
			{   // Missão de mapa com lista de monstros (#1780): a especificação e o alvo do bot do membro
				midgard::grupo_ui(0, sd, "660 missao nova 0 0;gefenia01;2;0;0;-1;59928;4;13x1");
				const bool torta = has("err|Lista de monstros");
				midgard::grupo_ui(0, sd, "661 missao nova 0 0;gefenia01;2;0;0;-1;59928;4;1371");
				const bool boa = has("err|") && !has("Lista de monstros") && !has("incompleto");
				const bool caca = autocaca_grupo_cacar(sd, false);
				autocaca_grupo_foco(sd, { 1371 });
				const std::string alvos = autocaca_test_lista(sd);
				autocaca_missao_parar(sd);
				ShowInfo("MGT missao foco: torta %d boa %d caca %d %s | %s\n", torta, boa, caca, alvos.c_str(), midgard::ui_last_reply.c_str());
				check("missao: a lista de monstros e conferida, e o bot do membro caca so eles", torta && boa && (!caca || alvos.find("|1371|") != std::string::npos));
			}
			Sql_QueryStr(mmysql_handle, ("DELETE FROM `midgard_armario_visual` WHERE `item_id` = " + who).c_str());   // o Armário tem os testes dele, com a mesma conta
			midgard::armario_final();
			midgard::armario_init();
			// Admin
			te("620 tira " + who);
			const bool gone = has("ok|1");
			te("621 fazer " + who + " 0 v5");
			const bool gone2 = has("err|O Tecel");
			te("622 incluir 0 " + who + "," + who + ",1201,501");
			const bool inc = has("ok|1");
			te("623 muda on 0 " + who);
			te("624 fazer " + who + " 0 v6");
			const bool off = has("err|O Tecel");
			te("625 muda on 1 " + who);
			te("626 cfgset chance=0");
			const bool bad = has("err|Use de 1");
			te("627 nivel 100");
			te("628 estado 0");
			const bool top = has("\"lv\":100,");
			const bool market = midgard::tecelao_faz(alvo) && midgard::tecelao_faz(59928) && midgard::tecelao_faz(59935) && !midgard::ferreiro_faz(alvo) && !midgard::tecelao_faz(400724);
			sd->group = player_group_db.find(0);
			te("629 tira " + who);
			const bool gm = has("err|S") && has("administradores");
			ShowInfo("MGT tecelao admin: tira %d%d inclui %d desliga %d limite %d topo %d mercado %d gm %d\n", gone, gone2, inc, off, bad, top, market, gm);
			check("tecelao: admin inclui so visual, muda, tira e regula; so GM; fora do Mercado", gone && gone2 && inc && off && bad && top && market && gm);
			check("tecelao: o Banco sabe o que ele faz", midgard::tecelao_pratos().size() > std::size(midgard::SEED_VISUAIS) / 2);
			tc("extra", 50);
			tc("extra_nv", 2);
			pc_setaccountreg(sd, reg("#MG_DUST"), dust_was);
			sd->status.zeny = zeny_was;
			sd->group = group_was;
		}
		{   // ---- Encantador (#1826): um Supremo na arma, uma linha por peça, falha que soma e troca que guarda
			auto en = [](const std::string& x) { midgard::encantador_ui(0, sd, x.c_str()); };
			auto ec = [](const char* key, int64 n) { midgard::set_config_int("encantador", key, n, "teste"); };
			auto reg = [](const std::string& name) { return reference_uid(add_str(name.c_str()), 0); };
			auto conta = [](const std::string& sql) { int32 n = -1; if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) { char* d = nullptr; Sql_GetData(mmysql_handle, 0, &d, nullptr); n = d != nullptr ? atoi(d) : -1; } Sql_FreeResult(mmysql_handle); return n; };
			auto it_of = [](uint64 uid) -> item& { for (item& x : sd->inventory.u.items_inventory) if (x.nameid != 0 && x.unique_id == uid) return x; static item none; return none = {}; };
			auto eq = [&](uint64 uid) { const item& x = it_of(uid); std::string s = std::to_string(uid) + " " + std::to_string(x.nameid); for (int32 k = 0; k < 4; ++k) s += (k ? "." : " ") + std::to_string(x.card[k]); return s; };
			auto tem = [&](uint64 uid, uint32 card) { const item& x = it_of(uid); int32 n = 0; for (int32 k = 0; k < 4; ++k) n += x.card[k] == card; return n == 1; };   // por índice: o item é packed, e um ponteiro para card sai desalinhado
			auto guardado = [&](uint32 card) { midgard::ui_last_reply.clear(); midgard::encantador_ui(0, sd, "699 estado 0"); const std::string& r = midgard::ui_last_reply; const size_t g = r.find("\"g\":["), at = r.find("," + std::to_string(card) + ",", g); if (g == std::string::npos || at == std::string::npos) return std::string("0"); const size_t ini = r.rfind('[', at); return r.substr(ini + 1, at - ini - 1); };
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			const int64 dust_was = pc_readaccountreg(sd, reg("#MG_DUST"));
			sd->group = player_group_db.find(0);
			ec("npc", 0);
			const int32 save_was = static_cast<int32>(midgard::config_int("core", "save_ms", 2000));
			midgard::set_config_int("core", "save_ms", 0, "teste");   // grava na hora: com outro char_id, porque o deste já tem gravação agendada
			const uint32 char_was = sd->status.char_id;
			sd->status.char_id = 150777;
			check("encantador: todo nivel existe no item_db e as 18 classes tem skill", [] {
				std::set<int32> cls;
				for (const auto& f : midgard::ENC_FAMS) {
					if (f.teto > static_cast<int32>(f.ids.size())) return false;
					for (const uint32 id : f.ids) { const auto d = item_db.find(id); if (d == nullptr || d->type != IT_CARD || d->script == nullptr) return false; }
					if (f.classe >= 0) cls.insert(f.classe);
				}
				for (const uint32 id : { midgard::ENC_SIGIL, midgard::ENC_HEART, midgard::ENC_CROWN, midgard::ENC_CORACAO }) if (!item_db.exists(id)) return false;
				return cls.size() == 18;
			}());
			fill({ { 59871, 20 }, { 59707, 20 }, { 59876, 20 }, { 59701, 20 }, { 59870, 9 }, { 59877, 20 }, { 59706, 20 }, { 59708, 20 } });
			put(20, 480504, 1, 88001);   // capa, 1 slot de carta
			put(21, 470214, 1, 88002);   // botas
			put(22, 450270, 1, 88003);   // armadura cheia: 1 de carta, 2 da Forja e o Selo
			put(23, 700024, 1, 88004);   // arco
			put(24, 490669, 1, 88005);   // acessório: o Encantador não mexe
			it_of(88003).card[1] = 29062; it_of(88003).card[2] = 29063; it_of(88003).card[3] = 59904;
			pc_setaccountreg(sd, reg("#MG_DUST"), 1000);
			sd->status.zeny = 50000000;
			en("700 tentar " + eq(88001) + " 0 1 99 -1 0 a1");
			const bool mudou = has("err|O item mudou") && bag(59871) == 20;
			en("701 tentar " + eq(88001) + " 0 1 100 -1 0 a2");
			const bool entrou = has("ok|{\"hit\":1") && tem(88001, 29061) && bag(59871) == 19 && bag(59707) == 19 && pc_readaccountreg(sd, reg("#MG_DUST")) == 900 && sd->status.zeny == 49000000;
			en("702 tentar " + eq(88001) + " 0 1 100 -1 0 a2");
			const bool uma = has("ok|{\"hit\":1") && bag(59871) == 19;
			ShowInfo("MGT encantador tentar: mudou %d entrou %d uma vez %d | %s\n", mudou, entrou, uma, eq(88001).c_str());
			check("encantador: encanta, gasta o certo e nao repete a senha", mudou && entrou && uma);
			// falha: nada sai da peça, e a próxima tem mais chance
			ec("ch2", 1);
			ec("so2", 99);
			int32 tent = 0;
			for (; tent < 5; ++tent) {
				en("71" + std::to_string(tent) + " tentar " + eq(88001) + " 0 2 1 -1 0 b" + std::to_string(tent));
				if (has("\"hit\":0")) break;
				for (int32 k = 0; k < MAX_SLOTS; ++k)   // deu certo no 1%: volta ao nível 1, no mesmo espaço, e tenta de novo
					if (it_of(88001).card[k] == 29062)
						it_of(88001).card[k] = 29061;
			}
			const bool falhou = has("ok|{\"hit\":0,\"chance\":100}") && tem(88001, 29061) && !tem(88001, 29062);
			en("715 tentar " + eq(88001) + " 0 2 100 -1 0 b9");
			const bool subiu = has("\"hit\":1") && tem(88001, 29062) && !tem(88001, 29061) && pc_readaccountreg(sd, reg("#ENC_F0_2")) == 0 && guardado(29061) == "0";
			ShowInfo("MGT encantador falha: falhou %d subiu %d | %s\n", falhou, subiu, midgard::ui_last_reply.c_str());
			check("encantador: falha nao baixa o nivel e soma chance; subir nao deixa o nivel velho em Guardados", falhou && subiu);
			// sem repetir a linha, cada uma no lugar dela
			en("720 tentar " + eq(88002) + " 0 1 100 -1 0 c1");
			const bool repete = has("traga para esta pe");
			en("721 tentar " + eq(88002) + " 8 1 40 -1 0 c2");
			const bool lugar = has("vai nesta pe");
			en("722 tentar " + eq(88005) + " 0 1 100 -1 0 c3");
			const bool acess = has("err|");
			en("723 tentar " + eq(88004) + " 18 1 40 -1 0 c4");
			const bool outra = has("de outra classe");
			pc_setaccountreg(sd, reg("#MG_DUST"), 5000);
			en("724 tentar " + eq(88004) + " 8 1 40 -1 0 c5");
			const bool abismo = has("err|Falta Abyssal Sigil") && bag(59877) == 20;
			ShowInfo("MGT encantador recusas: %d %d %d %d %d | %s\n", repete, lugar, acess, outra, abismo, midgard::ui_last_reply.c_str());
			check("encantador: linha nao repete, Supremo so na arma, skill da classe, e sem o material do Abismo nada sai", repete && lugar && acess && outra && abismo);
			// trocar guarda; trazer leva de uma peça a outra; guardado volta de graça
			en("730 tentar " + eq(88001) + " 1 1 100 -1 0 d1");
			const std::string g1 = guardado(29062);
			const bool trocou = tem(88001, 29706) && !tem(88001, 29062) && g1 != "0" && conta("SELECT COUNT(*) FROM `midgard_encantador_guardado` WHERE `card` = 29062") == 1;
			en("731 trazer " + eq(88002) + " g" + g1 + " -1 d2");
			const bool trouxe = has("ok|") && tem(88002, 29062) && guardado(29062) == "0";
			en("732 trazer " + eq(88001) + " p88002 -1 d3");
			const bool levou = has("ok|") && tem(88001, 29062) && !tem(88002, 29062) && guardado(29706) != "0" && conta("SELECT `card` FROM `midgard_encantador_peca` WHERE `unique_id` = 88001") == 29062 && conta("SELECT COUNT(*) FROM `midgard_encantador_peca` WHERE `unique_id` = 88002") == 0;
			en("733 trazer " + eq(88004) + " g" + guardado(29706) + " -1 d4");
			const bool arma = has("err|Linha vai");
			ShowInfo("MGT encantador troca: trocou %d trouxe %d levou %d arma %d | %s\n", trocou, trouxe, levou, arma, midgard::ui_last_reply.c_str());
			check("encantador: trocar guarda o antigo no nivel, e ele volta ou muda de peca de graca", trocou && trouxe && levou && arma);
			// peça cheia: o jogador diz o que sai, e o da Forja volta só para o lugar dele
			en("740 trazer " + eq(88003) + " g" + guardado(29706) + " -1 e1");
			const bool cheia = has("err|Os quatro") && !tem(88003, 29706);
			en("741 trazer " + eq(88003) + " g" + guardado(29706) + " 1 e2");
			const std::string gf = guardado(29062);   // o da Forja que saiu é um Mettle 2 comum
			const bool tirou = tem(88003, 29706) && !tem(88003, 29062) && gf != "0" && midgard::encantador_spot(it_of(88003)) == 1;
			en("742 voltar " + gf + " e3");
			const bool semlugar = has("err|Essa pe");
			en("743 trazer " + eq(88002) + " p88003 -1 e4");
			en("744 voltar " + gf + " e5");
			const bool voltou = has("ok|") && it_of(88003).card[1] == 29062 && tem(88002, 29706) && midgard::encantador_spot(it_of(88003)) == -1;
			ShowInfo("MGT encantador cheia: %d %d %d %d | %s\n", cheia, tirou, semlugar, voltou, eq(88003).c_str());
			check("encantador: peca cheia pergunta o que sai; o da Forja volta ao lugar dele", cheia && tirou && semlugar && voltou);
			// encantamento apagado por outro caminho volta para Guardados; item recriado leva o dele; reler o banco dá no mesmo
			it_of(88001).card[midgard::encantador_spot(it_of(88001))] = 0;
			const std::string achado = guardado(29062);
			midgard::encantador_inherit(88002, 88012);
			it_of(88002).unique_id = 88012;
			midgard::encantador_final();
			midgard::encantador_init();
			const bool persiste = achado != "0" && guardado(29062) == achado && midgard::encantador_spot(it_of(88012)) > 0 && tem(88012, 29706);
			check("encantador: nada se perde se outro NPC limpar a peca, se ela for recriada ou se o servidor reiniciar", persiste);
			// duas peças com a mesma linha: só a mais forte conta
			{
				const auto was = std::vector<int16>(std::begin(sd->equip_index), std::end(sd->equip_index));
				std::fill(std::begin(sd->equip_index), std::end(sd->equip_index), static_cast<int16>(-1));
				sd->group = player_group_db.find(99);
				en("750 dar 1 3");
				en("751 trazer " + eq(88001) + " g" + guardado(29708) + " -1 f1");
				sd->equip_index[EQI_GARMENT] = 20;
				sd->equip_index[EQI_SHOES] = 21;
				const bool forte = !midgard::encantador_cala(*sd, 20, 29708) && midgard::encantador_cala(*sd, 21, 29706) && !midgard::encantador_cala(*sd, 22, 29063);
				std::copy(was.begin(), was.end(), std::begin(sd->equip_index));
				check("encantador: a mesma linha em duas pecas conta uma vez so, a mais forte", forte);
			}
			{   // #1833: Achado cai pronto em Guardados, primeiro os que faltam; não se faz, e cada um vai só no lugar dele
				const auto todos = midgard::encantador_achados();
				size_t peca = 0;
				for (const auto& [id, arma] : todos) peca += arma ? 0 : 1;
				pc_setaccountreg(sd, reg("#ENC_ACH"), 0);
				std::set<uint32> sem, com;
				for (size_t k = 0; k < peca; ++k) sem.insert(midgard::encantador_achado(*sd, false));
				const bool so_peca = sem.size() == peca && std::all_of(todos.begin(), todos.end(), [&](const auto& x) { return x.second == (sem.count(x.first) == 0); });
				for (size_t k = peca; k < todos.size(); ++k) com.insert(midgard::encantador_achado(*sd, true));
				const bool resto = com.size() == todos.size() - peca && com.count(0) == 0 && pc_readaccountreg(sd, reg("#ENC_ACH")) == (int64{ 1 } << todos.size()) - 1;
				const bool repete = midgard::encantador_achado(*sd, true) != 0;
				uint32 arma = 0, outro = 0;
				int32 fam = -1;
				for (size_t f = 0; f < midgard::ENC_FAMS.size(); ++f)
					if (midgard::ENC_FAMS[f].achado == 1 && arma == 0) { arma = midgard::ENC_FAMS[f].ids[0]; fam = static_cast<int32>(f); }
					else if (midgard::ENC_FAMS[f].achado == 2 && outro == 0) outro = midgard::ENC_FAMS[f].ids[0];
				en("752 tentar " + eq(88004) + " " + std::to_string(fam) + " 1 40 -1 0 f2");
				const bool recusa = has("err|Achado");
				en("753 trazer " + eq(88001) + " g" + guardado(arma) + " -1 f3");
				const bool lugar = has("err|Este Achado");
				en("754 trazer " + eq(88001) + " g" + guardado(outro) + " -1 f4");
				const bool capa = has("ok|") && tem(88001, outro);
				en("755 trazer " + eq(88004) + " g" + guardado(arma) + " -1 f5");
				const bool espada = has("ok|") && tem(88004, arma);
				ShowInfo("MGT encantador achado: %d %d %d %d %d %d %d | %s\n", so_peca, resto, repete, recusa, lugar, capa, espada, midgard::ui_last_reply.c_str());
				check("encantador: achado sai dos que faltam, nao se faz, e vai de graca so no lugar dele", so_peca && resto && repete && recusa && lugar && capa && espada);
				pc_setaccountreg(sd, reg("#ENC_ACH"), 0);
			}
			{   // #1827: a loja de cash sem encantamentos; o que o GM manteve à mão continua, e efeito e consumível ficam
				Sql_QueryStr(mmysql_handle, "UPDATE `midgard_caixas_cash` SET `why` = '', `state` = `item_id` = 29069 WHERE `why` = 'encanta'");
				midgard::set_config_int("caixas", "fix_loja_encanta", 0, "teste");
				midgard::caixas_init();
				const bool sairam = !midgard::caixas_cash_has(29070) && !midgard::caixas_cash_has(311453) && !midgard::caixas_cash_has(100465) && !midgard::caixas_cash_has(27421) && !midgard::caixas_cash_has(6188);
				const bool ficaram = midgard::caixas_cash_has(29069) && midgard::caixas_cash_has(29040) && midgard::caixas_cash_has(313067) && midgard::caixas_cash_has(6919);
				ShowInfo("MGT encantador loja: sairam %d ficaram %d marcados %d\n", sairam, ficaram, conta("SELECT COUNT(*) FROM `midgard_caixas_cash` WHERE `why` = 'encanta'"));
				check("encantador: a loja de cash nao vende mais encantamento, e o resto continua", sairam && ficaram && conta("SELECT COUNT(*) FROM `midgard_caixas_cash` WHERE `why` = 'encanta'") == 72);
			}
			en("760 cfgset ch1=90,teto3=10");
			const bool cfg = has("ok|1");
			en("761 catalogo");
			const bool cat = has("\"ch1\":[90,100,1,100]") && has("\"teto3\":[10,5,1,13]");
			en("762 cfgset ch1=0");
			const bool lim = has("err|Use de 1 a 100");
			en("763 cfgset ch1=100,teto3=5");
			sd->group = player_group_db.find(0);
			en("764 cfgset ch1=90");
			const bool gm = has("administradores");
			ec("npc", 1);
			en("765 tentar " + eq(88001) + " 1 4 60 -1 0 g1");
			const bool perto = has("err|") && has("encantador");
			ShowInfo("MGT encantador admin: %d %d %d %d perto %d | %s\n", cfg, cat, lim, gm, perto, midgard::ui_last_reply.c_str());
			check("encantador: o admin regula custos e tetos, so GM, e so encanta perto do NPC", cfg && cat && lim && gm && perto);
			pc_setaccountreg(sd, reg("#MG_DUST"), dust_was);
			midgard::set_config_int("core", "save_ms", save_was, "teste");
			sd->status.char_id = char_was;
			sd->status.zeny = zeny_was;
			sd->group = group_was;
		}
		{   // ---- Cozinha (épico 81): nível da conta, técnicas, maestria, capricho, pedidos do dia e receitas do admin
			auto coz = [](const std::string& t) { midgard::cozinha_ui(0, sd, t.c_str()); };
			auto cz = [](const char* key, int64 n) { midgard::set_config_int("cozinha", key, n, "teste"); };
			auto reg = [](const std::string& name) { return pc_readaccountreg(sd, reference_uid(add_str(name.c_str()), 0)); };
			auto set_reg = [](const std::string& name, int64 v) { pc_setaccountreg(sd, reference_uid(add_str(name.c_str()), 0), v); };
			auto mats_of = [](int32 id, int32 n) {
				std::vector<std::pair<t_itemid, int32>> out;
				for (const midgard::s_cozinha_receita& r : midgard::COZINHA_RECEITAS)
					if (r.id == id)
						for (const auto& [mat, q] : r.mats)
							out.emplace_back(static_cast<t_itemid>(mat), q * n);
				return out;
			};
			const std::shared_ptr<s_player_group> group_was = sd->group;
			const int32 zeny_was = sd->status.zeny;
			sd->group = player_group_db.find(99);
			cz("pedidos", 0);
			cz("queima", 0);
			cz("capricho", 0);
			cz("usar", 0);     // os casos antigos contam só a EXP de fazer, sem limite; a de usar tem o bloco dela (#1341)
			cz("limite", 0);
			coz("399 recset 1 on=1;i=12041;n=1;e=100;lo=1;hi=1;t=12042;p=750;f=str;m=940.5,7031.1,7457.1");   // Clássico dá 25%: os casos contam com 100%
			fill(mats_of(1, 100));
			coz("400 list 0");
			check("cozinha: conta nova comeca no nivel 1, sem pedir classe nem Legado", has("\"lv\":1") && has("\"exp\":0") && has("[1,12041,1,10,1000,0,100,") && has("\"ped\":null"));
			coz("401 make 7 5 0 0 0 z1");
			check("cozinha: prato de nivel maior recusado, sem gastar", has("err|Precisa do nível 5") && bag(940) == 500);
			coz("402 make 1 20 0 0 0 z2");
			ShowInfo("MGT cozinha: %s\n", midgard::ui_last_reply.c_str());
			check("cozinha: 20 pratos, EXP com o bonus da primeira vez, nivel e estrela", part("left") == 0 && bag(12041) == 20 && bag(940) == 400 && bag(7031) == 80 && part("xp") == 250 && reg("#COZ_EXP") == 250
				&& has("\"lv\":[1,4]") && has("\"first\":[1]") && has("\"star\":[[1,1]]") && reg("#COZ_N1") == 20 && midgard::cozinha_level(sd) == 4);
			coz("403 make 1 20 0 0 0 z2");
			check("cozinha: pedido repetido nao gasta nem da EXP de novo", bag(12041) == 20 && reg("#COZ_EXP") == 250);
			coz("404 make 1 200 0 0 0 z3");
			check("cozinha: para quando acaba o ingrediente", part("left") == 120 && has("\"stop\":\"lack\"") && bag(12041) == 100);
			// Cadeia: o banquete +5 faz antes os seis pratos
			coz("405 nivel 30");
			std::vector<std::pair<t_itemid, int32>> raw;
			std::map<t_itemid, int32> sum;
			for (int32 id = 25; id <= 30; ++id)
				for (const auto& [mat, q] : mats_of(id, 2))
					sum[mat] += q;
			raw.assign(sum.begin(), sum.end());
			fill(raw);
			coz("406 plan 67 2 0 0");
			const bool dry = part("max") == 0 && has("\"12045\":2");
			coz("407 make 67 2 0 1 0 z4");
			ShowInfo("MGT cozinha banquete: %s\n", midgard::ui_last_reply.c_str());
			check("cozinha: banquete com os seis pratos feitos na hora", dry && part("left") == 0 && bag(100075) >= 6 && bag(12045) <= 2 && reg("#COZ_N25") == 2);   // no 30 já pode sair um prato a mais
			// Queima e metade de volta (receita 55 no nível dela: 75%), sem capricho
			coz("408 nivel 55");
			cz("queima", 1);
			set_reg("#COZ_N55", 0);
			int64 good = 0, burnt = 0, tongue = 0;
			const int64 burnt_was = reg("#COZ_QUE");
			for (int32 k = 0; k < 20; ++k) {
				fill(mats_of(55, 100));
				set_reg("#COZ_N55", 0);
				coz("408 nivel 55");   // os 100 pratos de antes subiram o nível
				coz("409 make 55 100 0 0 0 q" + std::to_string(k) + ".0");
				good += bag(12075);
				tongue += 2000 - bag(1015);
			}
			burnt = reg("#COZ_QUE") - burnt_was;
			ShowInfo("MGT cozinha: 2000 no nivel da receita: %lld pratos, %lld queimados, %lld Tongue gastas\n", static_cast<long long>(good), static_cast<long long>(burnt), static_cast<long long>(tongue));
			// 75% certos (+10% de porção a mais); dos certos 10% não gastam; o que queima devolve metade: 20 × 2000 × (0,75 × 0,9 + 0,25 × 0,5) = 32.000
			check("cozinha: queima, porcao a mais, sem gastar e metade de volta", std::abs(burnt - 500) < 80 && std::abs(good - 1650) < 90 && std::abs(tongue - 32000) < 1500);
			// Média mostrada e capricho, no nível 100 com tudo ligado
			coz("410 nivel 100");
			cz("capricho", 100);
			set_reg("#COZ_N55", 1000);
			fill(mats_of(55, 100));
			coz("411 list 0");
			const size_t at = midgard::ui_last_reply.find("[55,12075,");
			int32 v[12] = {};
			if (at != std::string::npos) {
				std::istringstream in(midgard::ui_last_reply.substr(at + 1));
				char comma;
				for (int32& n : v)
					in >> n >> comma;
			}
			int64 plain = 0, fine = 0;
			for (int32 k = 0; k < 40; ++k) {
				fill(mats_of(55, 100));
				coz("412 make 55 100 0 0 0 m" + std::to_string(k) + ".0");
				plain += bag(12075);
				fine += bag(12250);
			}
			ShowInfo("MGT cozinha: chance %d capricho %d; prato %d x %.1f; caprichado %d x %.1f\n", v[4], v[5], v[6], plain / 40.0, v[10], fine / 40.0);
			check("cozinha: media mostrada e a que sai, com capricho em dobro no 100", v[4] == 1000 && v[5] == 385 && std::abs(plain / 40.0 - v[6]) < v[6] * 0.08 && std::abs(fine / 40.0 - v[10]) < v[10] * 0.08);
			fill(mats_of(55, 100));
			coz("413 make 55 21 0 0 2 p1");
			const bool many = has("err|No ponto certo") && bag(1015) == 2000;
			coz("414 make 55 20 0 0 2 p2");
			check("cozinha: ponto certo so em lote pequeno", many && part("left") == 0);
			sd->max_weight = 1;
			fill(mats_of(1, 10));
			coz("415 make 1 5 0 0 0 z5");
			check("cozinha: mochila cheia para antes de gastar", has("\"stop\":\"full\"") && bag(940) == 50);
			sd->max_weight = 2000000000;
			// Pedidos do dia
			coz("416 nivel 1");
			cz("pedidos", 1);
			cz("queima", 0);
			coz("417 list 0");
			const bool orders = has("\"swap\":3") && has("\"ped\":{\"l\":[[");
			coz("418 troca 0");
			const bool swapped = has("ok|1");
			coz("419 troca 1");
			coz("420 troca 2");
			coz("421 troca 2");
			const bool no_swap = has("err|As trocas de hoje");
			int32 paid = 0, all = 0;
			for (const int32 id : { 1, 2, 3, 4, 5, 6, 101, 102, 103 }) {   // os Clássicos só entram quando faltam próprias: as trocas gastam as três do nível 1
				fill(mats_of(id, 40));
				coz("422 nivel 1");
				coz("423 make " + std::to_string(id) + " 16 0 0 0 d" + std::to_string(id) + ".0");
				const size_t ped = midgard::ui_last_reply.find("\"ped\":[");
				const std::string got = ped == std::string::npos ? "" : midgard::ui_last_reply.substr(ped + 7);
				paid += got != "]}" ? 1 : 0;
				all += got.find(",3]") != std::string::npos ? 1 : 0;
			}
			coz("424 troca 0");
			check("cozinha: tres pedidos do dia, trocas e bonus dos tres", orders && swapped && no_swap && paid == 3 && all == 1 && has("err|Esse pedido"));
			cz("pedidos", 0);
			{   // EXP por usar, saldo e estrelas (#1341)
				coz("440 nivel 1");
				set_reg("#COZ_N1", 5);
				set_reg("#COZ_S12041", 0);
				cz("usar", 60);
				cz("limite", 20);
				cz("capricho", 0);
				fill(mats_of(1, 100));
				coz("441 make 1 30 0 0 0 u1");   // 20 contam: 20 x 10 x 40%; os outros 10 não dão EXP
				const bool cap = part("xp") == 80 && part("noexp") == 10 && reg("#COZ_EXP") == 80 && has("\"star\":[[1,2]]");
				coz("442 make 1 5 0 0 0 u2");
				const bool full = part("xp") == 0 && part("noexp") == 5;
				coz("443 list 0");
				const bool shown = has(",[35,20,35]]");
				const int32 at_item = pc_search_inventory(sd, 12041);
				const int64 before_use = reg("#COZ_EXP");
				if (at_item >= 0)
					pc_delitem(sd, at_item, 15, 0, 0, LOG_TYPE_CONSUME);   // comer: 15 x 10 x 60%
				const int64 ate = reg("#COZ_EXP") - before_use;
				coz("444 make 1 5 0 0 0 u3");    // 20 sem usar: ainda no limite
				const bool still = part("xp") == 0;
				if (at_item >= 0)
					pc_delitem(sd, at_item, 7, 0, 0, LOG_TYPE_CONSUME);
				coz("445 make 1 2 0 0 0 u4");
				const bool again = part("noexp") == 0 && part("xp") == 8;
				const int64 v = reg("#COZ_S12041");
				set_reg("#COZ_S12041", v - 3LL * 1000000000000LL);   // três dias depois: caem 15 dos que faltam usar; o que dá EXP ao usar não cai
				coz("446 list 0");
				const bool falls = has(",[5,20,20]]");
				const int64 sold = reg("#COZ_EXP");
				pc_delitem(sd, at_item, 1, 0, 0, LOG_TYPE_NPC);
				set_reg("#COZ_S12041", 0);
				pc_delitem(sd, at_item, 1, 0, 0, LOG_TYPE_CONSUME);   // comprado ou ganho: sem crédito, sem EXP
				const bool foreign = reg("#COZ_EXP") == sold;
				ShowInfo("MGT cozinha usar: teto %d cheio %d mostra %d comer %d parado %d volta %d cai %d alheio %d\n", cap, full, shown, static_cast<int32>(ate), still, again, falls, foreign);
				check("cozinha usar: 40% ao fazer, 60% ao usar, limite de 20, queda por dia e so o que a conta fez", cap && full && shown && ate == 90 && still && again && falls && foreign);
				// Prato gasto numa receita também conta; estrela alonga o efeito
				set_reg("#COZ_N54", 0);
				midgard::craft::saldo_made(sd, "#COZ_S", 59955, 2, 5);
				const int64 e0 = reg("#COZ_EXP");
				midgard::cozinha_usou(*sd, 59955, 3);   // só 2 eram da conta
				const int64 used = reg("#COZ_EXP") - e0;
				int32 rec59955 = 0;
				int64 want = 0;
				for (const midgard::s_cozinha_receita& r : midgard::COZINHA_RECEITAS)
					if (r.item == 59955) {
						rec59955 = r.id;
						want = std::llround(10 * std::pow(1.05, r.level - 1)) * r.exp / 100 * 2 * 60 / 100 * 2 / (r.lo + r.hi);   // rende 2 por vez: cada unidade vale metade
					}
				const std::string count = "#COZ_N" + std::to_string(rec59955);
				const int64 count_was = reg(count);
				set_reg(count, 80);
				const int32 longer = midgard::cozinha_duracao(*sd, 59955);
				set_reg(count, count_was);
				ShowInfo("MGT cozinha usar: receita %d deu %d, esperado %d; duracao +%d\n", rec59955, static_cast<int32>(used), static_cast<int32>(want), longer);
				check("cozinha usar: so o que e da conta, e tres estrelas dao 30% de duracao", std::abs(used - want) <= 2 && longer == 30);
				cz("usar", 0);
				cz("limite", 0);
				cz("capricho", 100);
			}
			// Receitas do admin
			coz("425 recset 0 on=0;i=12041;n=1;e=100;lo=1;hi=2;t=0;p=1000;z=0;d=0;f=;m=507.1");
			const bool made = has("ok|1000");
			std::string wrong;
			for (const char* text : { "i=12041;m=12041.1", "i=12041;t=12041;m=507.1", "i=1201;m=507.1", "i=12041;m=1201.1", "i=12041;n=101;m=507.1", "i=12041;lo=5;hi=2;m=507.1", "i=12041;m=", "i=12041;m=507.1,507.2", "bla" }) {
				coz(std::string("426 recset 0 ") + text);
				wrong += has("err|") ? '1' : '0';
			}
			coz("427 list 0");
			const bool hidden = !has("[1000,12041,");
			coz("428 recset 1000 on=1;i=12041;n=1;e=100;lo=2;hi=2;t=0;p=1000;z=100;d=3;f=;m=507.1");
			fill({ { 507, 50 } });
			sd->status.zeny = 100000;
			coz("429 make 1000 5 0 0 0 r1");
			const bool day = has("\"stop\":\"day\"") && part("left") == 2 && bag(507) == 47 && sd->status.zeny == 99700 && bag(12041) >= 6;
			coz("430 recset 1 on=1;i=12041;n=3;e=100;lo=1;hi=1;t=12042;p=750;f=str;m=507.2");
			coz("431 nivel 1");
			coz("432 make 1 1 0 0 0 r2");
			const bool changed = has("err|Precisa do nível 3");
			coz("433 recdel 1");
			coz("434 recdel 1000");
			coz("435 list 0");
			const bool back = has("[1,12041,1,3,") && !has("[1000,12041,");
			coz("436 rechist 1");
			const bool hist = has("n=3;") && has("\"x\"");
			sd->group = player_group_db.find(0);
			coz("437 recset 0 i=12041;m=507.1");
			const bool shut = has("err|Só para");
			coz("438 nivel 50");
			check("cozinha admin: cria, valida, limita por dia, muda a pronta e volta", made && wrong == "111111111" && hidden && day && changed && back && hist && shut && has("err|Só para"));
			sd->group = group_was;
			sd->status.zeny = zeny_was;
			for (const char* k : { "queima", "capricho", "pedidos" })
				cz(k, std::string(k) == "capricho" ? 100 : 1);
		}
		sd->inventory = *was_inv;
		std::copy(was_data.begin(), was_data.end(), std::begin(sd->inventory_data));
		sd->battle_status = was_status;
		sd->type = was_type;
		sd->max_weight = was_max;
		sd->weight = was_weight;
	}
	// ---- Compêndio (DEC-24): anota sem aplicar
	sd->indexed_bonus.dropaddrace[RC_ALL] = 0;
	midgard::compendium_ui(0, sd, "250 bonus");
	check("compendio: soma com origem, sem aplicar", has("[\"arsenal\",\"drop\",12,9]") && has("[\"arsenal\",\"recycle\",-1,5]") && has("[\"legacy\",\"dex\",-1,5]") && has("[\"board\",\"atk\",-1,")
		&& has("[\"mvp\",\"class\",") && !has("\"sp1") && !has("\"sp2") && sd->indexed_bonus.dropaddrace[RC_ALL] == 0);
	midgard::arsenal_bonus(*sd);
	check("compendio: depois dele o bonus volta a ser aplicado", sd->indexed_bonus.dropaddrace[RC_ALL] == 9);
	// ---- Janela Atributos (#104): lê o que já foi calculado
	sd->indexed_bonus = {};
	sd->bonus = {};
	sd->skillatk.clear();
	sd->subrace3.clear();
	sd->matk_rate = sd->hprate = sd->sprate = sd->dsprate = 100;
	sd->state.lr_flag = LR_FLAG_NONE;
	midgard::attributes_ui(0, sd, "270 get");
	check("atributos: sem bonus nao manda linha", !has("\"atkrate\"") && !has("\"long\"") && !has("\"hprate\"") && has("\"rows\":["));
	pc_bonus(sd, SP_ATK_RATE, 15);
	pc_bonus(sd, SP_ATK_RATE, 8);
	pc_bonus(sd, SP_LONG_ATK_RATE, 12);
	pc_bonus(sd, SP_MATK_RATE, 10);
	pc_bonus(sd, SP_MAXHPRATE, 7);
	pc_bonus(sd, SP_VARCASTRATE, -20);
	pc_bonus(sd, SP_DELAYRATE, -5);
	pc_bonus(sd, SP_ASPD, 2);
	pc_bonus2(sd, SP_IGNORE_DEF_RACE_RATE, RC_ALL, 50);
	pc_bonus2(sd, SP_IGNORE_DEF_RACE_RATE, RC_PLAYER_HUMAN, -50);
	pc_bonus2(sd, SP_SUBELE, ELE_FIRE, 9);
	pc_bonus2(sd, SP_SKILL_ATK, RA_ARROWSTORM, 45);
	pc_bonus3(sd, SP_SUBRACE, RC_ANGEL, 6, BF_WEAPON);
	sd->right_weapon.hp_drain_rate = {};
	sd->hp_loss.clear();
	pc_bonus2(sd, SP_HP_DRAIN_RATE, 40, 9);  // Cursed Book +10
	pc_bonus2(sd, SP_HP_LOSS_RATE, 10, 5000);
	midgard::attributes_ui(0, sd, "271 get");
	check("atributos: soma os afixos de ATK e distancia", has("[\"atkrate\",-1,23]") && has("[\"long\",-1,12]") && has("[\"matkrate\",-1,10]") && has("[\"hprate\",-1,7]"));
	check("atributos: conjuracao, atraso e ASPD com o sinal certo", has("[\"varcast\",-1,20]") && has("[\"delay\",-1,5]") && has("[\"aspdflat\",-1,2]"));
	check("atributos: raca, elemento, habilidade e condicional", has("[\"idefrace\",12,50]") && has("[\"idefrace\",10,-50]") && has("[\"subele\",3,9]") && has(("[\"sk\"," + std::to_string(RA_ARROWSTORM) + ",45]").c_str()) && has("[\"subraceif\",8,6,"));
	check("atributos: roubo de HP separa chance e quantidade, e mostra a perda", has("[\"hpdrain\",-1,40]") && has("[\"hpdrainper\",-1,9]") && has("[\"hploss\",5000,10]"));
	midgard::attributes_ui(0, sd, "272 set");
	check("atributos: pedido desconhecido recusado", has("err|"));
	midgard::attributes_ui(0, sd, "273 from atkrate -1 0");
	check("origem: personagem inativo nao recalcula", has("wait|"));
	// Recálculo de verdade: arma com dois afixos e carta.
	for (int32 i = 0; i < EQI_MAX; ++i)
		sd->equip_index[i] = -1;
	put(0, 1201, 1, 901);
	item& traced = sd->inventory.u.items_inventory[0];
	traced.equip = EQP_HAND_R;
	traced.card[0] = 4043;  // Andre Card: ATK +20
	traced.option[0].id = 13;  // ATK 15%
	traced.option[0].value = 15;
	traced.option[1].id = 166;  // distância 12%
	traced.option[1].value = 12;
	sd->equip_index[EQI_HAND_R] = 0;
	sd->status.job_level = 1;
	sd->type = BL_PC;
	sd->id = sd->status.account_id;
	sd->state.active = 1;
	sd->regen.sregen = &sd->sregen;  // o login faz isto
	sd->regen.ssregen = &sd->ssregen;
	block_list anchor{};
	block_list* const prev = sd->prev;
	sd->prev = &anchor;
	map_addiddb(sd);
	midgard::attributes_ui(0, sd, "274 from atkrate -1 0");
	check("origem: afixo da arma", has("[3,\"\",2,1201,[13],15]"));
	midgard::attributes_ui(0, sd, "275 from long -1 0");
	check("origem: cada afixo no seu bonus", has("[3,\"\",2,1201,[166],12]") && !has(",15]"));
	midgard::attributes_ui(0, sd, "276 from atak -1 0");
	check("origem: ATK da peca e da carta", has("[1,\"\",2,1201,[0],") && has("[2,\"\",2,1201,[4043],20]"));
	midgard::attributes_ui(0, sd, "277 from dex -1 0");
	check("origem: bonus do Midgard com o nome do sistema", has("[9,\"legacy\",0,0,[0],7]"));
	midgard::attributes_ui(0, sd, "278 from idefrace 12,0 0");
	check("origem: poder do Legado", has("[9,\"power\",0,0,[0],15]"));
	midgard::attributes_ui(0, sd, "279 get");
	check("origem: depois dela o total continua igual", has("[\"atkrate\",-1,") && has("[\"long\",-1,"));
	// ---- Pontos, presets, buffs e tempos (#107 a #110)
	auto stat = [](const std::string& text) { midgard::attributes_ui(0, sd, text.c_str()); };
	sd->status.str = sd->status.agi = sd->status.vit = sd->status.int_ = sd->status.dex = sd->status.luk = 1;
	sd->status.pow = sd->status.sta = sd->status.wis = sd->status.spl = sd->status.con = sd->status.crt = 0;
	sd->status.status_point = 10;
	sd->status.trait_point = 0;
	stat("280 set 5,1,1,1,1,1,0,0,0,0,0,0");
	check("pontos: somar cobra o custo", has("ok|1") && sd->status.str == 5 && sd->status.status_point == 2);
	stat("281 set 5,9,1,1,1,1,0,0,0,0,0,0");
	check("pontos: sem saldo recusa e nao muda nada", has("err|Faltam 14 pontos de atributo.") && sd->status.agi == 1 && sd->status.status_point == 2);
	stat("282 set 2,1,1,1,1,1,0,0,0,0,0,0");
	check("pontos: tirar devolve o custo", has("ok|1") && sd->status.str == 2 && sd->status.status_point == 8);
	stat("283 set 0,1,1,1,1,1,0,0,0,0,0,0");
	check("pontos: abaixo do minimo recusa", has("err|") && sd->status.str == 2);
	stat("284 set 2,1,1,1,1,1,1,0,0,0,0,0");
	check("pontos: talento acima do teto recusa", has("err|") && sd->status.pow == 0);
	sd->status.str = 120;
	stat("285 set 1,1,1,1,1,1,0,0,0,0,0,0");
	const int32 refund = sd->status.status_point - 8;
	sd->status.str = 1;
	check("pontos: devolucao igual a tabela do servidor", refund == pc_need_status_point(sd, SP_STR, 98) + 11 + 5 * (16 + 20 + 24 + 28));
	stat("286 psave -1 R2FsZQ 1,2,3,4,5,6,0,0,0,0,0,0 0 1");
	check("presets: salvar", has("ok|{\"last\":0,\"list\":[\"0 R2FsZQ 1,2,3,4,5,6,0,0,0,0,0,0 0\"]}"));
	stat("287 psave -1 b;b 1,2,3,4,5,6,0,0,0,0,0,0 0 0");
	check("presets: nome invalido recusado", has("err|"));
	stat("288 psave 0 Tm92bw 1,2,3,4,5,6,0,0,0,0,0,0 0 0");
	check("presets: renomear fica na mesma vaga", has("\"list\":[\"0 Tm92bw "));
	sd->status.status_point = 100;
	stat("300 set 2,1,1,1,1,1,0,0,0,0,0,0");
	stat("301 presets");
	check("presets: mudar a mao nao grava sem Salvar sozinho", has("Tm92bw 1,2,3,4,5,6,"));
	stat("302 psave -1 QXV0bw 1,1,1,1,1,1,0,0,0,0,0,0 1 0");
	stat("303 set 1,1,1,1,1,1,0,0,0,0,0,0 1");
	stat("304 presets");
	check("presets: usar troca o em uso e nao mexe nos outros", has("\"last\":1") && has("0 Tm92bw 1,2,3,4,5,6,") && has("1 QXV0bw 1,1,1,1,1,1,0,0,0,0,0,0 1"));
	stat("305 set 3,1,1,1,1,1,0,0,0,0,0,0");
	stat("306 presets");
	check("presets: Salvar sozinho grava no em uso", has("1 QXV0bw 3,1,1,1,1,1,") && has("0 Tm92bw 1,2,3,4,5,6,"));
	sd->battle_status.hp = sd->battle_status.max_hp;
	const uint32 full_hp = sd->battle_status.hp;
	stat("307 compare 3,1,1,1,1,1,0,0,0,0,0,0 1,1,90,1,1,50,0,0,0,0,0,0");
	check("comparar: devolve dois retratos", has("ok|[{\"v\":{\"atak\":") && has("},{\"v\":{\"atak\":") && has("\"aspd\":["));
	check("comparar: atributos, pontos e HP voltam ao que eram", sd->status.str == 3 && sd->status.vit == 1 && sd->status.luk == 1 && sd->battle_status.hp == full_hp && sd->battle_status.max_hp == full_hp);
	stat("308 compare 999,1,1,1,1,1,0,0,0,0,0,0 1,1,1,1,1,1,0,0,0,0,0,0");
	check("comparar: valor fora do limite recusado", has("err|") && sd->status.str == 3);
	sd->battle_status.amotion = pc_maxaspd(sd) / AMOTION_DIVIDER_PC + 3 * AMOTION_INTERVAL;  // como 192 com teto 195
	stat("309 get");
	check("aspd: 3 abaixo do teto nao e o maximo", has("\"aspdmax\":0"));
	sd->battle_status.amotion = pc_maxaspd(sd) / AMOTION_DIVIDER_PC;
	stat("310 get");
	check("aspd: no teto avisa", has("\"aspdmax\":1"));
	stat("311 pdel 1");
	stat("289 pdel 0");
	check("presets: excluir", has("ok|{\"last\":-1,\"list\":[]}"));
	sc_start(sd, sd, SC_BLESSING, 100, 10, 60000);
	const std::string bless = std::to_string(static_cast<int32>(SC_BLESSING));
	stat("290 buffs");
	check("buffs: lista o Blessing", sd->sc.getSCE(SC_BLESSING) != nullptr && has(("[" + bless + ",").c_str()));
	stat("291 bdrop 1 " + bless);
	sc_start(sd, sd, SC_BLESSING, 100, 10, 60000);
	check("buffs: remove e nao deixa voltar", sd->sc.getSCE(SC_BLESSING) == nullptr && has("\"on\":[]") && has(("\"off\":[[" + bless + ",").c_str()));
	stat("292 bfree");
	sc_start(sd, sd, SC_BLESSING, 100, 10, 60000);
	check("buffs: liberado volta", sd->sc.getSCE(SC_BLESSING) != nullptr);
	{   // Quanto um efeito muda (#1429): mede sem e com, e devolve tudo como estava
		status_change_entry* e = sd->sc.getSCE(SC_BLESSING);
		const status_change_entry was = *e;
		const int32 str = sd->battle_status.str, dex = sd->battle_status.dex;
		const uint32 hp = sd->battle_status.hp;
		const size_t n = sd->sc.size();
		stat("296 efeito " + std::to_string(status_db.find(SC_BLESSING)->icon));
		const status_change_entry* now = sd->sc.getSCE(SC_BLESSING);
		const std::string st = "\"st\":[[" + std::to_string(str - 10) + ",", with = "],[" + std::to_string(str) + ",";
		const bool measured = has(("ok|{\"skill\":" + std::to_string(AL_BLESSING) + ",\"lv\":10,\"deb\":0,").c_str()) && has(st.c_str()) && has(with.c_str());
		const bool same = now != nullptr && now->timer == was.timer && now->val1 == was.val1 && now->val2 == was.val2 && sd->sc.size() == n && sd->battle_status.str == str && sd->battle_status.dex == dex && sd->battle_status.hp == hp;
		status_change_start(sd, sd, SC_DECREASEAGI, 10000, 1, 0, 0, 0, 60000, SCSTART_NOAVOID | SCSTART_NOTICKDEF | SCSTART_NORATEDEF);
		std::string bad;
		if (sd->sc.getSCE(SC_DECREASEAGI) != nullptr) {
			stat("297 efeito " + std::to_string(status_db.find(SC_DECREASEAGI)->icon));
			bad = midgard::ui_last_reply.substr(0, 40);
			status_change_end(sd, SC_DECREASEAGI);
		}
		stat("298 efeito 99999");
		const bool gone = has("err|Esse efeito");
		ShowInfo("MGT efeito: mede %d igual %d ruim [%s] acabou %d\n", measured, same, bad.c_str(), gone);
		check("buffs: diz quanto o efeito muda e deixa tudo como estava", measured && same && gone && bad.find("\"deb\":1") != std::string::npos);
	}
	{   // Cabeça de orc (#1740): ícone próprio, medida sem linhas e aparência que sai junto com o status
		status_change_start(sd, sd, SC_ORCISH, 10000, 1, 0, 0, 0, 60000, SCSTART_NOAVOID | SCSTART_NOTICKDEF | SCSTART_NORATEDEF);
		const bool on = sd->sc.getSCE(SC_ORCISH) != nullptr && (sd->sc.option & OPTION_ORCISH) != 0;
		stat("299 efeito 22917");
		const bool told = has("ok|{") && has("\"deb\":1");
		status_change_end(sd, SC_ORCISH);
		check("buffs: cabeca de orc tem icone e sai com o status", status_db.find(SC_ORCISH)->icon == 22917 && on && told && (sd->sc.option & OPTION_ORCISH) == 0);
	}
	stat("293 bdrop 0 " + bless);
	check("buffs: remover sem impedir", sd->sc.getSCE(SC_BLESSING) == nullptr && has("\"off\":[]"));
	sd->status.skill[0].id = WH_GALESTORM;
	sd->status.skill[0].lv = 10;
	stat("294 casts");  // fixa 500 -> 425: Elemental Master no rank S tira 15% (#671)
	const std::string gale = "[" + std::to_string(WH_GALESTORM) + ",10,1000,";
	check("tempos: Gale Storm com variavel, fixa, pos e recarga", has(gale.c_str()) && has(",500,425,150,") && has(",700,700]"));
	sd->battle_status.dex = 300;
	stat("295 casts");
	check("tempos: DEX alta zera a variavel e sobra a fixa", has((gale + "0,500,425,").c_str()));
	sd->status.skill[0] = {};
	{   // Espaços de buff das comidas e poções (#1252)
		auto eat = [](t_itemid id) {
			const std::shared_ptr<item_data> d = item_db.find(id);
			if (d == nullptr || d->script == nullptr)
				return;
			sd->itemid = id;
			run_script(d->script, 0, sd->id, fake_nd->id);
		};
		auto drop = [] { return sd->indexed_bonus.dropaddrace[RC_ALL]; };
		status_calc_pc(sd, SCO_FORCE);
		const int32 hp0 = sd->hprate, long0 = sd->bonus.long_attack_atk_rate, drop0 = drop(), exp0 = sd->indexed_bonus.expaddrace[RC_ALL], str0 = sd->battle_status.str;
		bool slots = true;
		for (const auto& [id, slot] : std::map<t_itemid, int32>{ { 59950, 1 }, { 59960, 2 }, { 59963, 3 }, { 59966, 4 }, { 501, 0 }, { 12075, 0 } })
			slots = slots && midgard::mesa_slot_of(id) == slot;
		eat(59950);
		const bool one = midgard::mesa_active(*sd, 1) == 59950 && sd->hprate == hp0 + 30;
		int64 left = 0;
		eat(59957);   // outro prato: troca
		const bool swap = midgard::mesa_active(*sd, 1, &left) == 59957 && sd->hprate == hp0 && sd->bonus.long_attack_atk_rate == long0 + 60 && left > 1700000 && sd->bonus_script.count == 1;
		eat(59957);   // o mesmo: recomeça o tempo, não soma
		const bool same = sd->bonus.long_attack_atk_rate == long0 + 60 && sd->bonus_script.count == 1;
		eat(59963);   // sobremesa: drop 100 e EXP 50
		eat(59966);   // poção: drop 100
		const bool sum = drop() == drop0 + 200 && sd->indexed_bonus.expaddrace[RC_ALL] == exp0 + 50 && sd->bonus_script.count == 3;
		sc_start(sd, sd, SC_ITEMBOOST, 100, 200, 60000);
		const std::shared_ptr<s_mob_db> poring = mob_db.find(1002);
		const int32 plain = mob_getdroprate(nullptr, poring, 100, 100), all = mob_getdroprate(sd, poring, 100, 100);
		const bool gum = plain == 100 && all == 100 * (100 + 200 + drop()) / 100;
		status_change_end(sd, SC_ITEMBOOST);
		eat(59962);   // sobremesa mais fraca troca a forte: quem escolhe é o jogador
		const bool weaker = drop() == drop0 + 160;
		pc_bonus_script_clear(sd, BSF_REM_ON_DISPELL);
		pc_bonus_script_clear(sd, BSF_REM_ALL);
		const bool stay = midgard::mesa_active(*sd, 1) == 59957 && midgard::mesa_active(*sd, 3) == 59962 && midgard::mesa_active(*sd, 4) == 59966 && midgard::mesa_active(*sd, 2) == 0;
		const std::string text = midgard::mesa_text(*sd);
		midgard::cozinha_ui(0, sd, "440 mesa");
		const bool told = has("ok|\"") && text.find("1:59957:") != std::string::npos && text.find("4:59966:") != std::string::npos;
		eat(59964);   // banquete
		const bool feast = midgard::mesa_active(*sd, 1) == 59964 && sd->hprate == hp0 + 40 && sd->battle_status.str >= str0 + 40;
		// Morrer (o que o pc_dead faz): cada efeito perde 5 min e continua; com menos que isso, acaba (#1342)
		int64 t0 = 0, t1 = 0;
		midgard::mesa_active(*sd, 1, &t0);
		pc_bonus_script_clear(sd, BSF_REM_ON_DEAD);
		midgard::mesa_dead(*sd);
		const bool keeps = midgard::mesa_active(*sd, 1, &t1) == 59964 && std::abs((t0 - t1) - 300000) < 3000 && sd->hprate == hp0 + 40;
		midgard::set_config_int("cozinha", "morte", 600, "teste");
		midgard::mesa_dead(*sd);
		midgard::set_config_int("cozinha", "morte", 5, "teste");
		const bool dead = keeps && midgard::mesa_text(*sd) == "-" && sd->bonus_script.count == 0 && sd->hprate == hp0 && drop() == drop0;
		bool native = true;   // pratos do jogo: saem na morte, como no original
		for (const sc_type sc : { SC_STRFOOD, SC_LUKFOOD, SC_HITFOOD, SC_FLEEFOOD, SC_INFINITY_DRINK })
			native = native && !status_db.find(sc)->flag[SCF_NOREMOVEONDEAD];
		const int16 region = map_mapname2mapid("amicitia1");
		const std::shared_ptr<s_map_drops> spice = region >= 0 ? map_drop_db.find(static_cast<uint16>(region)) : nullptr;
		bool rare = false;
		if (spice != nullptr)
			for (const auto& [k, d] : spice->globals)
				rare = rare || (d->nameid == 59948 && d->rate == 250);
		const bool brew = std::none_of(std::begin(skill_produce_db), std::end(skill_produce_db), [](const auto& p) { return p.nameid >= 59965 && p.nameid <= 59967; });   // só na janela, com nível (#1345)
		ShowInfo("MGT mesa: espacos %d um %d troca %d repete %d soma %d gum %d (%d) fraca %d fica %d texto %d banquete %d morte %d pratos %d tempero %d pocao %d\n", slots, one, swap, same, sum, gum, all, weaker, stay, told, feast, dead, native, rare, brew);
		check("cozinha mesa: um por espaco, soma com a gum, morrer tira 5 min", slots && one && swap && same && sum && gum && weaker && stay && told && feast && dead && native);
		check("cozinha mesa: temperos raros no mapa, e pocoes fora da Pharmacy do jogo", rare && brew);
		pc_bonus_script_clear(sd, BSF_PERMANENT);
		{   // Pratos em cadeia (#1343): o efeito escrito é o que o servidor aplica
			const auto& b = sd->bonus;
			const auto& x = sd->indexed_bonus;
			const int32 perto = b.near_attack_def_rate, longe = b.long_attack_def_rate, magia = b.magic_def_rate, chefe = x.subclass[CLASS_BOSS], todos = x.subrace[RC_ALL], curto = b.short_attack_atk_rate,
				sp = sd->dsprate, pos = b.delayrate, exp1 = x.expaddrace[RC_ALL];
			auto fogo = [&] { return x.subele[ELE_FIRE] + x.subele_script[ELE_FIRE]; };
			const int32 fogo0 = fogo();
			auto regen = [](const std::vector<s_regen>& v) { int32 n = 0; for (const s_regen& r : v) if (r.rate == 10000) n += r.value; return n; };
			auto come = [&](t_itemid id) { pc_bonus_script_clear(sd, BSF_PERMANENT); status_calc_pc(sd, SCO_FORCE); eat(id); return midgard::mesa_active(*sd, midgard::mesa_slot_of(id)) == id; };
			const auto& fx = midgard::efeitos_de;
			std::string bad;
			auto prova = [&](t_itemid id, auto ok) { if (!come(id) || !ok()) bad += (bad.empty() ? "" : ",") + std::to_string(id); };
			prova(59801, [&] { return b.short_attack_atk_rate == curto + 25 && b.long_attack_atk_rate == long0 + 25; });
			prova(59802, [&] { return sd->hprate == hp0 + 12 && x.subrace[RC_ALL] == todos + 5; });
			prova(59803, [&] { return regen(sd->percent_hp_regen) == 1 && regen(sd->percent_sp_regen) == 0; });
			prova(59804, [&] { return regen(sd->percent_sp_regen) == 1; });
			prova(59805, [&] { return x.expaddrace[RC_ALL] == exp1 + 20; });
			prova(59806, [&] { return fx(*sd).abate == 5; });
			prova(59807, [&] { return drop() == drop0 + 20; });
			prova(59808, [&] { return fx(*sd).andar == 10; });
			prova(59809, [&] { return b.short_attack_atk_rate == curto + 40; });
			prova(59810, [&] { return sd->hprate == hp0 + 20 && x.subrace[RC_ALL] == todos + 10; });
			prova(59811, [&] { return x.expaddrace[RC_ALL] == exp1 + 40; });
			prova(59812, [&] { return fx(*sd).abate == 10; });
			prova(59813, [&] { return drop() == drop0 + 40; });
			prova(59814, [&] { return sd->dsprate == sp - 15 && regen(sd->percent_sp_regen) == 2; });
			prova(59815, [&] { return fx(*sd).andar == 10 && regen(sd->percent_hp_regen) == 1 && regen(sd->percent_sp_regen) == 1; });
			prova(59816, [&] { return fx(*sd).andar == 20 && regen(sd->percent_hp_regen) == 2 && regen(sd->percent_sp_regen) == 2; });
			prova(59951, [&] { return b.near_attack_def_rate == perto + 25 && b.long_attack_def_rate == longe + 25; });
			prova(59952, [&] { return b.magic_def_rate == magia + 25; });
			prova(59953, [&] { return x.subclass[CLASS_BOSS] == chefe + 25; });
			prova(59954, [&] { return fogo() == fogo0 + 30; });
			prova(59955, [&] { return fx(*sd).abate == 20 && sd->hprate == hp0 + 15; });
			prova(59956, [&] { return x.subrace[RC_ALL] == todos + 20 && sd->hprate == hp0 + 40; });
			prova(59958, [&] { return sd->dsprate == sp - 20; });
			prova(59959, [&] { return std::abs(b.delayrate - pos) == 10; });
			prova(59960, [&] { return sd->dsprate == sp - 25 && std::abs(b.delayrate - pos) == 10; });
			prova(59961, [&] { return x.expaddrace[RC_ALL] == exp1 + 60; });
			prova(59962, [&] { return drop() == drop0 + 60; });
			auto imune = [&] { return std::count_if(sd->reseff.begin(), sd->reseff.end(), [](const auto& r) { return r.val >= 10000 && (r.id == SC_STUN || r.id == SC_FREEZE || r.id == SC_SLEEP || r.id == SC_BLEEDING); }) == 4; };
			const int32 volta = b.reduce_damage_return;
			auto fatal = [&](int32 s, int32 hp) { return fx(*sd).fatal == s && fx(*sd).fatal_hp == hp; };
			prova(59827, [&] { return b.reduce_damage_return == volta + 100; });
			prova(59828, [&] { return x.expaddrace[RC_ALL] == exp1 + 25; });
			prova(59829, [&] { return imune(); });
			prova(59830, [&] { return fx(*sd).caixas == 25; });
			prova(59831, [&] { return fatal(180, 30); });
			prova(59834, [&] { return sd->special_state.no_gemstone != 0 && sd->dsprate == sp - 10; });
			prova(59835, [&] { return fx(*sd).mvp == 50; });
			prova(59836, [&] { return b.reduce_damage_return == volta + 100 && x.subclass[CLASS_BOSS] == chefe + 10; });
			prova(59837, [&] { return fatal(60, 50); });
			prova(59839, [&] { return fx(*sd).mvp == 100; });
			prova(59840, [&] { return b.reduce_damage_return == volta + 100 && imune() && fatal(60, 50); });
			prova(59841, [&] { return x.expaddrace[RC_ALL] == exp1 + 100 && drop() == drop0 + 100 && fx(*sd).caixas == 100; });
			prova(59843, [&] { return x.expaddrace[RC_ALL] == exp1 + 100 && drop() == drop0 + 150 && fx(*sd).caixas == 150 && fx(*sd).mvp == 100 && sd->special_state.no_gemstone != 0; });
			prova(59965, [&] { return drop() == drop0 + 50 && fx(*sd).caixas == 50; });
			prova(59966, [&] { return drop() == drop0 + 100 && fx(*sd).caixas == 100; });
			prova(59967, [&] { return x.expaddrace[RC_ALL] == exp1 + 60; });
			pc_bonus_script_clear(sd, BSF_PERMANENT);
			status_calc_pc(sd, SCO_FORCE);
			for (const auto& [id, cura] : std::map<t_itemid, std::pair<int32, int32>>{ { 59825, { 3, 0 } }, { 59826, { 0, 3 } }, { 59832, { 6, 0 } }, { 59833, { 0, 6 } }, { 59838, { 10, 10 } }, { 59842, { 25, 25 } } }) {
				status_data& st = sd->battle_status;
				const status_data st0 = st;
				st.max_hp = st.max_sp = 100000;
				st.hp = st.sp = 1000;
				eat(id);
				if (st.hp != 1000u + cura.first * 1000 || st.sp != 1000u + cura.second * 1000)
					bad += (bad.empty() ? "" : ",") + std::to_string(id) + ":" + std::to_string(st.hp) + "/" + std::to_string(st.sp);
				st = st0;
			}
			ShowInfo("MGT pratos: errados [%s]\n", bad.c_str());
			check("cozinha pratos: cada um faz o que diz", bad.empty());
		}
		// O Auto Caça com tudo marcado, 200 rodadas: cada efeito uma vez só, sem um prato apagar o outro
		for (const sc_type sc : { SC_STRFOOD, SC_FOOD_STR_CASH, SC_INTFOOD, SC_AGIFOOD, SC_VITFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_ATKPOTION })
			status_change_end(sd, sc);
		auto hunt = [&](const std::vector<t_itemid>& marked) {
			std::string used;
			for (int32 round = 0; round < 200; ++round)
				for (const t_itemid id : marked)
					if (autocaca_food_free(sd, id)) {
						used += (used.empty() ? "" : ",") + std::to_string(id);
						eat(id);
					}
			return used;
		};
		const std::string first = hunt({ 12075, 14616, 100080, 59955, 59950, 59958, 59963, 59962, 59965 });
		status_change_end(sd, SC_STRFOOD);
		const std::string again = hunt({ 12075, 14616, 100080, 59955, 59950, 59958, 59963, 59962, 59965 });
		status_change_end(sd, SC_STRFOOD);
		const std::string cookie = hunt({ 14616, 12075 });
		status_change_end(sd, SC_FOOD_STR_CASH);
		const std::string set = hunt({ 100080, 12075, 14616, 12080 });
		eat(59954);   // você comeu outro prato à mão: o bot respeita
		const std::string manual = hunt({ 59955, 59950 });
		ShowInfo("MGT mesa bot: %s | de novo %s | cookie %s | banquete %s | manual [%s]\n", first.c_str(), again.c_str(), cookie.c_str(), set.c_str(), manual.c_str());
		check("auto caca: comida so com o espaco livre, sem repetir nem apagar outra", first == "12075,59955,59958,59963,59965" && again == "12075" && cookie == "14616" && set == "100080" && manual.empty());
		for (const sc_type sc : { SC_STRFOOD, SC_FOOD_STR_CASH, SC_INTFOOD, SC_AGIFOOD, SC_VITFOOD, SC_DEXFOOD, SC_LUKFOOD, SC_ATKPOTION })
			status_change_end(sd, sc);
		pc_bonus_script_clear(sd, BSF_PERMANENT);
		{   // Efeitos próprios de item (#1401), pelo caminho do jogo: script de bônus e recálculo
			auto serve = [](int32 slot, const char* bonus) { sd->itemid = 59950 + slot; return midgard::mesa_use(sd, slot, 600, bonus, false); };
			auto fx = [] { return midgard::efeitos_de(*sd); };
			sd->special_state = {};
			const int32 andar0 = midgard::power_speed(*sd), speed0 = status_get_speed(sd);
			serve(1, "{ efeito \"abate\",5; bonus bMaxHPrate,10; }");
			serve(2, "{ efeito \"andar\",10; efeito \"abate\",10; }");
			serve(3, "{ efeito \"caixas\",50; efeito \"mvp\",100; }");
			serve(4, "{ efeito \"fatal\",180,30; efeito \"fatal\",60,50; }");
			const midgard::s_efeitos now = fx();
			status_calc_pc(sd, SCO_FORCE);
			status_calc_pc(sd, SCO_FORCE);
			const bool soma = now.abate == 15 && now.andar == 10 && now.caixas == 50 && now.mvp == 100 && now.fatal == 60 && now.fatal_hp == 50 && fx().abate == 15 && fx().andar == 10;
			// movimento soma com o buff, que é o ponto dele
			const int32 speed1 = status_get_speed(sd);
			sc_start(sd, sd, SC_INCREASEAGI, 100, 10, 60000);
			const int32 speed2 = status_get_speed(sd);
			status_change_end(sd, SC_INCREASEAGI);
			const bool anda = midgard::power_speed(*sd) == andar0 + 10 && speed0 == 127 && speed1 == 112 && speed2 == 75;   // 150 x 85%, 75% e 50%: Sky Emperor 15, comida 10, Increase AGI 25
			// abate: 1,5% do HP e do SP; morto por script não conta
			static mob_data* alvo;
			alvo = nullptr;
			map_foreachmob([](mob_data* m, va_list) { if (m->status.hp > 0 && m->prev != nullptr && m->special_state.ai == AI_NONE) alvo = m; return 0; });
			sd->battle_status.hp = sd->battle_status.max_hp / 2;
			sd->battle_status.sp = sd->battle_status.max_sp / 2;
			const int32 hp0 = sd->battle_status.hp, sp0 = sd->battle_status.sp;
			int32 hp1 = 0, hp2 = 0, sp1 = 0;
			if (alvo != nullptr) {
				midgard::efeito_abate(*alvo, sd, true);
				hp1 = sd->battle_status.hp;
				midgard::efeito_abate(*alvo, sd, false);
				hp2 = sd->battle_status.hp;
				sp1 = sd->battle_status.sp;
			}
			const bool abate = alvo != nullptr && hp1 == hp0 && hp2 - hp0 == static_cast<int64>(sd->battle_status.max_hp) * 15 / 1000 && sp1 - sp0 == static_cast<int64>(sd->battle_status.max_sp) * 15 / 1000;
			// drop: só de MVP, somando com o resto
			const std::shared_ptr<s_mob_db> comum = mob_db.find(1002), chefe = mob_db.find(1039);
			const int32 outros = sd->indexed_bonus.dropaddrace[RC_ALL];
			const bool drop = mob_getdroprate(sd, comum, 100, 100) == 100 + outros && mob_getdroprate(sd, chefe, 100, 100) == 200 + outros;
			// caixas raras e prêmio de MVP: 1 em 4 vira 3 em 8 com +50%, e 1 em 2 com +100%. O prêmio é sorteado sem entregar nada.
			int32 cx0 = 0, cx1 = 0, pr0 = 0, pr1 = 0;
			if (alvo != nullptr) {
				midgard::set_config_int("caixas", "ars_rate", 25000, "teste");
				midgard::set_config_int("caixas", "ars_mob", 1, "teste");
				const int32 peso = sd->max_weight, vagas = sd->status.inventory_slots;
				sd->max_weight = 2000000000;
				sd->status.inventory_slots = MAX_INVENTORY;
				auto caixa = [&] {
					midgard::caixas_kill(*alvo, sd, 0, false);
					int32 n = 0;
					for (int32 i = 0; i < MAX_INVENTORY; ++i)
						if (const int32 a = sd->inventory.u.items_inventory[i].nameid == 59921 ? sd->inventory.u.items_inventory[i].amount : 0; a > 0) {
							n += a;
							pc_delitem(sd, i, a, 0, 0, LOG_TYPE_NONE);
						}
					return n;
				};
				auto premio = std::make_shared<s_mob_drop>();
				premio->nameid = 501;
				premio->rate = 2500;
				auto sorteia = [&] {
					std::vector<std::shared_ptr<s_mob_drop>> l{ premio };
					midgard::mobedit_mvp_roll(*alvo, *sd, l);
					return static_cast<int32>(l.size());
				};
				for (int32 i = 0; i < 1000; ++i) {
					cx1 += caixa();
					pr1 += sorteia();
				}
				midgard::efeitos_zerar(*sd);
				for (int32 i = 0; i < 1000; ++i) {
					cx0 += caixa();
					pr0 += sorteia();
				}
				status_calc_pc(sd, SCO_FORCE);
				midgard::set_config_int("caixas", "ars_rate", 100, "teste");
				midgard::set_config_int("caixas", "ars_mob", 100, "teste");
				sd->max_weight = peso;
				sd->status.inventory_slots = vagas;
			}
			ShowInfo("MGT efeitos sorte: caixas %d -> %d (+50%%), premio %d -> %d (+100%%)\n", cx0, cx1, pr0, pr1);
			check("efeitos: mais caixas raras e mais premio de MVP", std::abs(cx0 - 250) < 60 && std::abs(cx1 - 375) < 65 && pr0 > 0 && std::abs(pr1 - 2 * pr0) < 110);
			// golpe fatal: salva uma vez, espera, e o Legado continua com o dele
			const bool sem_dono = !midgard::power_second_chance(*sd, nullptr);
			sd->battle_status.hp = 1;
			const bool salva = midgard::efeito_fatal(*sd);
			const int32 pct = static_cast<int32>(static_cast<int64>(sd->battle_status.hp) * 100 / sd->battle_status.max_hp);
			const bool espera = !midgard::efeito_fatal(*sd);
			const bool erro = !midgard::efeito_soma(*sd, "nada", 5, 0) && !midgard::efeito_soma(*sd, "fatal", 60, 0) && !midgard::efeito_soma(*sd, "abate", 0, 0);
			stat("450 get");
			const bool mostra = has("[\"fxabate\",-1,15]") && has("[\"fxandar\",-1,10]") && has("[\"fxcaixas\",-1,50]") && has("[\"fxmvp\",-1,100]") && has("[\"fxfatal\",-1,60,50]");
			pc_bonus_script_clear(sd, BSF_PERMANENT);
			status_calc_pc(sd, SCO_FORCE);
			const bool sai = fx().abate == 0 && fx().fatal == 0 && midgard::power_speed(*sd) == andar0 && status_get_speed(sd) == speed0;
			ShowInfo("MGT efeitos: soma %d anda %d (%d %d %d) abate %d (%d %d %d) drop %d fatal %d %d %d%% %d erro %d mostra %d sai %d\n", soma, anda, speed0, speed1, speed2, abate, hp0, hp1, hp2, drop, sem_dono, salva, pct, espera, erro, mostra, sai);
			check("efeitos: somam entre fontes, saem com a comida e aparecem nos Atributos", soma && mostra && sai && erro);
			check("efeitos: movimento soma com o buff", anda);
			check("efeitos: recupera a cada abate e aumenta so o drop de MVP", abate && drop);
			check("efeitos: golpe fatal salva uma vez e espera", sem_dono && salva && pct >= 48 && pct <= 55 && espera);
		}
		{   // Usar na caçada e repor da Kafra (#1340)
			const uint32 cid = sd->status.char_id;
			auto usar = [&](t_itemid id, int32 on) { return autocaca_usar(sd, static_cast<int32>(id), cid, on); };
			auto le = [&](t_itemid id) { return autocaca_usar(sd, static_cast<int32>(id), 0, 0); };
			auto tem = [](const std::string& s, const char* text) { return s.find(text) != std::string::npos; };
			auto pisos = [&] {
				std::string s;
				for (const auto& [id, n] : autocaca_pisos(sd))
					s += (s.empty() ? "" : ",") + std::to_string(id) + "x" + std::to_string(n);
				return s;
			};
			const std::string vazio = le(59955), liga = usar(59955, 1), prato = pisos();
			usar(59958, 1);
			usar(59950, 1);   // outro prato: passa na frente do que ocupa o mesmo espaço
			const std::string ordem = pisos();
			usar(59955, 0);
			const std::string depois = pisos(), material = usar(909, 1), manual = le(12208), alheio = autocaca_usar(sd, 59955, cid + 1, 1);
			int32 cheia = 0;
			for (const t_itemid id : { 12041, 12042, 12043, 12044, 12045, 12046, 12047, 12048, 12049, 12050, 12051, 12052, 12053, 12054, 12055, 12056 })
				cheia += tem(usar(id, 1), "erro|") ? 1 : 0;
			ShowInfo("MGT usar: [%s] liga [%s] piso %s ordem %s depois %s cheia %d\n", vazio.c_str(), liga.c_str(), prato.c_str(), ordem.c_str(), depois.c_str(), cheia);
			ShowInfo("MGT usar: material [%s] manual [%s] alheio [%s]\n", material.c_str(), manual.c_str(), alheio.c_str());
			check("usar na cacada: liga, desliga, ordem por espaco e recusas", tem(vazio, ",0,0,") && tem(liga, "\"l\":\"buf\",\"e\":1") && tem(liga, ",1,0,1]") && prato == "59955x3"
				&& ordem == "59950x3,59955x3,59958x3" && depois == "59950x3,59958x3" && tem(material, "erro|") && tem(manual, "\"l\":\"exp\"") && tem(alheio, "erro|") && cheia == 2);
			// #1347: poção em % vira a escolhida para HP, SP ou os dois, e o Auto Store respeita a reserva
			const std::string cura = usar(59832, 1), azul = usar(59833, 1), reserva = pisos(), dois = usar(59838, 1), troca = le(59832), pisos2 = pisos();
			usar(59838, 0);
			const std::string fim = pisos();
			ShowInfo("MGT usar cura: [%s] [%s] reserva %s troca [%s] %s fim %s\n", cura.c_str(), azul.c_str(), reserva.c_str(), troca.c_str(), pisos2.c_str(), fim.c_str());
			check("usar na cacada: pocao de cura da Alquimia para HP e SP", tem(cura, "\"l\":\"pocao\",\"e\":0") && tem(cura, ",1,0,1]") && tem(azul, ",1,0,1]") && tem(reserva, "59832x100,59833x100")
				&& tem(dois, ",1,0,1]") && tem(troca, ",0,0,1]") && tem(pisos2, "59838x100,59838x100") && !tem(fim, "59838"));
			// Kafra: principal na memória e uma página extra no banco
			const s_storage before = sd->storage;
			const auto bag = sd->inventory;
			const int32 max0 = sd->max_weight;
			memset(&sd->storage.u, 0, sizeof(sd->storage.u));
			sd->storage.max_amount = 100;
			sd->storage.amount = 1;
			sd->storage.u.items_storage[4].nameid = 59955;
			sd->storage.u.items_storage[4].amount = 5;
			sd->storage.u.items_storage[4].identify = 1;
			sd->max_weight = 1000000;
			const int64 a = midgard::kafra_para(sd, sd, 59955, 3), b = midgard::kafra_para(sd, sd, 59955, 3), c = midgard::kafra_para(sd, sd, 59955, 3);
			const int32 slot = pc_search_inventory(sd, 59955);
			const int32 na_mochila = slot >= 0 ? sd->inventory.u.items_inventory[slot].amount : 0;
			sd->storage.u.items_storage[4].nameid = 59955;
			sd->storage.u.items_storage[4].amount = 5;
			sd->max_weight = sd->weight;
			const int64 pesado = midgard::kafra_para(sd, sd, 59955, 3);
			ShowInfo("MGT kafra_para: %d %d %d mochila %d pesado %d sobra %d\n", static_cast<int32>(a), static_cast<int32>(b), static_cast<int32>(c), na_mochila, static_cast<int32>(pesado), sd->storage.u.items_storage[4].amount);
			check("repor da Kafra: tira o que ha, nao duplica e respeita o peso", a == 3 && b == 2 && c == 0 && na_mochila == 5 && pesado == -1 && sd->storage.u.items_storage[4].amount == 5);
			{   // #1645: a barra de buffs usa direto da Kafra
				auto pede = [](const char* text) { midgard::cozinha_ui(0, sd, text); };
				auto resta = [] { return static_cast<int32>(sd->storage.u.items_storage[4].amount); };
				const t_tick espera = sd->canuseitem_tick;
				pc_bonus_script_clear(sd, BSF_PERMANENT);
				sd->inventory = bag;
				sd->max_weight = 1000000;
				pede("460 estoque 59955,59966,501");
				const bool conta = has("\"59955\":[[1,5]") && has("\"59966\":[") && !has("\"501\"") && has("\"b\":");
				pede("461 estoque 501");
				const bool alheio = has("err|");
				pede("462 usar 59955");
				const bool usou = has("ok|1") && resta() == 4 && pc_search_inventory(sd, 59955) < 0 && midgard::mesa_active(*sd, 1) == 59955;
				midgard::kafra_para(sd, sd, 59955, 1);
				sd->canuseitem_tick = 0;
				pede("463 usar 59955");   // com um na mochila, a Kafra não é tocada
				const bool mochila = has("ok|0") && resta() == 3 && pc_search_inventory(sd, 59955) < 0;
				sd->max_weight = sd->weight;
				pede("464 usar 59955");
				const bool cheia = has("err|") && resta() == 3;
				sd->max_weight = 1000000;
				pede("465 usar 501");
				const bool outro = has("err|") && resta() == 3;
				sd->storage.u.items_storage[4] = {};
				pede("466 usar 59955");
				const bool acabou = has("err|") && pc_search_inventory(sd, 59955) < 0;
				ShowInfo("MGT mesa kafra: conta %d alheio %d usou %d mochila %d cheia %d outro %d acabou %d\n", conta, alheio, usou, mochila, cheia, outro, acabou);
				check("espacos de buff: usar direto da Kafra, mochila primeiro e recusas sem tirar", conta && alheio && usou && mochila && cheia && outro && acabou);
				pc_bonus_script_clear(sd, BSF_PERMANENT);
				sd->canuseitem_tick = espera;
			}
			sd->storage = before;
			sd->inventory = bag;
			sd->max_weight = max0;
			for (const t_itemid id : { 59950, 59958, 12041, 12042, 12043, 12044, 12045, 12046, 12047, 12048, 12049, 12050, 12051, 12052, 12053, 12054, 12055, 12056 })
				usar(id, 0);
		}

		status_calc_pc(sd, SCO_FORCE);
	}
	map_deliddb(sd);
	sd->prev = prev;
	sd->state.active = 0;
	// ---- Guia de Quests
	auto quest = [](const char* text) { midgard::quest_guide_ui(0, sd, text); };
	quest("300 get");
	check("quests: personagem novo nao tem variavel", has("\"lv\":") && has("\"vars\":{}") && has("\"quests\":["));
	pc_setglobalreg(sd, add_str("ep16_royal"), 3);
	pc_setglobalreg(sd, add_str("outra_variavel"), 9);
	quest("301 get");
	check("quests: so as variaveis de historia", has("\"vars\":{\"ep16_royal\":3}"));
	quest("302 go bossnia_01 26 30");   // #1625: a trava do mapa não conta mais; só a arena da Bossnia continua fechada
	check("quests: arena da Bossnia recusa", has("err|"));
	quest("303 go prontera 9999 10");
	check("quests: ponto fora do mapa recusado", has("err|Destino"));
	quest("304 go naoexiste 10 10");
	check("quests: mapa desconhecido recusado", has("err|Destino"));
	// ---- Dados do client (#279, #280)
	auto cdata = [](const std::string& s) { midgard::client_data_ui(0, sd, s.c_str()); };
	auto cdata_said = [](const char* text) { return midgard::ui_last_reply == text; };
	cdata("400 get marks");
	check("dados do client: comeca vazio", cdata_said("ok|{}"));
	cdata("401 set marks l:1750 -1 l:e:20991:13:0.0.0.59905::1.0.0.0.0 1 t:501 -1");
	check("dados do client: grava varios pares", cdata_said("ok|1"));
	cdata("402 get marks");
	check("dados do client: le de volta", cdata_said("ok|{\"l:1750\":\"-1\",\"l:e:20991:13:0.0.0.59905::1.0.0.0.0\":\"1\",\"t:501\":\"-1\"}"));
	cdata("403 set marks l:1750 2");
	cdata("404 del marks t:501 l:nada");
	cdata("405 get marks");
	check("dados do client: troca e apaga", has("\"l:1750\":\"2\"") && !has("t:501"));
	cdata("406 get area");
	check("dados do client: espacos separados", cdata_said("ok|{}"));
	cdata("407 set marks l:'x 1");
	check("dados do client: aspas recusadas", has("err|"));
	cdata("408 set marks l:1750");
	check("dados do client: par incompleto recusado", has("err|"));
	cdata("409 set outro a 1");
	check("dados do client: espaco desconhecido recusado", has("err|Espa"));
	cdata("410 set marks " + std::string(161, 'a') + " 1");
	check("dados do client: chave grande recusada", has("err|"));
	cdata("411 set pages list 1,2,4 p2 T1%20-%201%E2%80%9330");
	sd->status.char_id = 150998;
	cdata("412 get pages");
	check("dados do client: paginas sao da conta", has("\"list\":\"1,2,4\"") && has("T1%20-%201%E2%80%9330"));
	cdata("413 get marks");
	check("dados do client: travas sao do personagem", cdata_said("ok|{}"));
	sd->status.char_id = 150999;
	// Céu e nuvens (épico 63, #957): espaço do servidor inteiro; todos leem, só GM grava
	{
		const auto group = sd->group;
		sd->group = player_group_db.find(99);
		cdata("414 set ceu up sky%2Cleve%2C170 off:einbroch 1");
		check("ceu: GM grava", cdata_said("ok|1"));
		cdata("415 get ceu");
		check("ceu: get traz _gm e os valores", has("\"_gm\":\"1\"") && has("\"off:einbroch\":\"1\"") && has("\"up\":\"sky%2Cleve%2C170\""));
		sd->group = player_group_db.find(0);
		sd->status.account_id += 1;  // outra conta, outro personagem: o espaço é o mesmo
		sd->status.char_id = 150997;
		cdata("416 get ceu");
		check("ceu: outra conta le o mesmo, sem GM", has("\"_gm\":\"0\"") && has("\"off:einbroch\":\"1\""));
		cdata("417 set ceu up nada");
		check("ceu: sem GM nao grava", has("err|S"));
		cdata("418 del ceu off:einbroch");
		check("ceu: sem GM nao apaga", has("err|S"));
		sd->status.account_id -= 1;
		sd->status.char_id = 150999;
		sd->group = player_group_db.find(99);
		cdata("419 del ceu up off:einbroch");
		cdata("420 get ceu");
		check("ceu: GM apaga", cdata_said("ok|{\"_gm\":\"1\"}"));
		sd->group = group;
	}
	// ---- Álbum de Cartas (DEC-29)
	auto alb = [](const std::string& s) { midgard::album_ui(0, sd, s.c_str()); };
	alb("320 cat");
	check("album: catalogo tem carta comum e de MVP e nao tem encantamento", has("[4001,1,1,") && has("[4147,3,") && !has("[4700,"));
	alb("319 here");
	check("album: filtro do mapa devolve mapa e cartas", has("\"map\":\"") && has("\",\"cards\":["));
	check("album: carta de monstro de mapa tem fonte natural", (midgard::album_source(4001) & midgard::ALBUM_MAP) != 0 && midgard::album_tier(4001) == 1);
	check("album: carta sem monstro nem caixa fica sem fonte natural", midgard::album_source(4552) >= 0 && (midgard::album_source(4552) & midgard::ALBUM_NATURAL) == 0);
	check("album: item que nao e carta fica fora", midgard::album_source(1201) == -1 && midgard::album_tier(4700) == 0);
	// ---- Chefes: base única (#405)
	check("chefes: Angeling e chefe; Baphomet e Poring nao", midgard::is_chefe(1096u) && !midgard::is_chefe(1039u) && !midgard::is_chefe(1002u));
	check("chefes: album usa a base (carta do Angeling e de chefe)", midgard::album_tier(4054) == 2);
	midgard::bestiary_ui(0, sd, "330 chefes");
	check("chefes: lista tem o Angeling com mapas e nao tem MVP", has("\"list\":[") && has("[1096,\"") && !has("[1039,\""));
	check("chefes: Angeling nasce em pay_fild04 e Poring nao conta", midgard::chefe_state(map_mapname2mapid("pay_fild04"), 1096u).total >= 1
		&& midgard::chefe_state(map_mapname2mapid("pay_fild04"), 1002u).total == 0);
	// indicação do jogador (#411): Bloody Knight (classe Normal) vira chefe, e a carta dele também; 0 volta ao padrão
	midgard::bestiary_ui(0, sd, "331 chefe-set 1268 1");
	check("chefes: indicar Bloody Knight como chefe", has("\"add\":[1268]") && midgard::is_chefe(1268u) && midgard::album_tier(4320) == 2);
	midgard::bestiary_ui(0, sd, "332 chefe-set 1268 0");
	check("chefes: voltar Bloody Knight ao padrao", !midgard::is_chefe(1268u) && midgard::album_tier(4320) == 1);
	midgard::bestiary_ui(0, sd, "333 chefe-set 1039 1");
	check("chefes: MVP nao vira chefe", has("err|") && !midgard::is_chefe(1039u));
	alb("321 get 4001");
	check("album: get lista quem derruba e a origem", has("\"mobs\":[[") && has("\"src\":"));
	alb("322 get 1201");
	check("album: get de item que nao e carta recusa", has("err|"));
	// chance com os bônus do personagem, como o @mobinfo (#167)
	{
		int32 base = 0;
		if (const auto poring = mob_db.find(1002); poring != nullptr)
			for (const auto& d : poring->dropitem)
				if (d != nullptr && d->nameid == 4001)
					base = static_cast<int32>(d->rate);
		sd->type = BL_PC;
		sd->indexed_bonus.dropaddrace[RC_ALL] = 100;
		alb("325 get 4001");
		const std::string row = "[1002," + std::to_string(mob_db.find(1002)->lv) + ",0," + std::to_string(base) + ",[";
		const size_t at = midgard::ui_last_reply.find(row);
		const size_t end = at == std::string::npos ? at : midgard::ui_last_reply.find("]]", at);
		const std::string tail = "," + std::to_string(base * 2) + "]";
		check("album: chance com +100% de drop dobra a do servidor", base > 0 && end != std::string::npos && midgard::ui_last_reply.compare(end + 2, tail.size(), tail) == 0);
		midgard::bestiary_ui(0, sd, "326 get 1002");
		check("bestiario: drop com +100% mostra o dobro", has(("[4001," + std::to_string(base * 10) + ",0," + std::to_string(base * 20) + "]").c_str()));
		sd->indexed_bonus.dropaddrace[RC_ALL] = 0;
	}
	alb("323 list");
	check("album: conta comeca com o que veio do banco (4001 = 4)", has("\"have\":{\"4001\":4}") && has("\"zeny\":"));
	alb("324 cfg");
	check("album: configuracao padrao 10/3/1", has("\"need\":[0,10,3,1]") && has("\"mvp\":[[5,"));
	// celebração de carta (épico 29, #413): lista de fontes permitidas
	{
		using midgard::album_card_source;
		auto is = [](const char* got, const char* want) { return want == nullptr ? got == nullptr : got != nullptr && std::strcmp(got, want) == 0; };
		check("carta: drop, MVP e roubo celebram", is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "mob_drop", nullptr, false, false), "drop")
			&& is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "mvp", nullptr, false, false), "mvp") && is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "steal", nullptr, false, false), "steal"));
		check("carta: largada e pega de volta, Caixa de Itens e Album nao", is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "ground", nullptr, false, false), nullptr)
			&& is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "caixa", nullptr, false, false), nullptr) && is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, "album", nullptr, false, false), nullptr)
			&& is(album_card_source(LOG_TYPE_PICKDROP_PLAYER, nullptr, nullptr, false, false), nullptr));
		check("carta: caixa, Bounty, fragmentos e companions celebram", is(album_card_source(LOG_TYPE_SCRIPT, nullptr, nullptr, true, false), "box")
			&& is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "BountyUIController", false, false), "bounty") && is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "cacadas_ctrl", false, false), "frag")
			&& is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "CompanionLife", false, true), "group"));
		check("carta: Card Remover, Lixeira e companions trocando item nao", is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "cardremover#mod", false, false), nullptr)
			&& is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "RecycleBin", false, false), nullptr) && is(album_card_source(LOG_TYPE_SCRIPT, nullptr, "CompanionLife", false, false), nullptr));
		check("carta: Mercado celebra; Kafra, troca, correio, GM e Oficina nao", is(album_card_source(LOG_TYPE_VENDING, nullptr, nullptr, false, false), "market")
			&& is(album_card_source(LOG_TYPE_STORAGE, "caixa", nullptr, false, false), nullptr) && is(album_card_source(LOG_TYPE_TRADE, nullptr, nullptr, false, false), nullptr)
			&& is(album_card_source(LOG_TYPE_MAIL, nullptr, nullptr, false, false), nullptr) && is(album_card_source(LOG_TYPE_COMMAND, nullptr, nullptr, false, false), nullptr)
			&& is(album_card_source(LOG_TYPE_OTHER, nullptr, nullptr, false, false), nullptr));
		put(97, 4054, 1, 0);
		std::string ev;
		{
			midgard::origin_scope from("mob_drop", 1096);
			ev = midgard::album_card_event(sd, 97, 1, LOG_TYPE_PICKDROP_PLAYER);
		}
		check("carta: aviso do drop do Angeling (chefe, falta no Album)", ev.rfind("@@event carta 4054 2 drop 1096 ", 0) == 0 && ev.size() > 9 && ev.compare(ev.size() - 8, 8, " 0 3 1 1") == 0);
		put(97, 4001, 1, 0);
		{
			midgard::origin_scope from("mob_drop", 1002);
			ev = midgard::album_card_event(sd, 97, 1, LOG_TYPE_PICKDROP_PLAYER);
		}
		check("carta: Poring com 4 no Album nao e nova", ev.rfind("@@event carta 4001 1 drop 1002 ", 0) == 0 && ev.compare(ev.size() - 9, 9, " 4 10 0 1") == 0);
		check("carta: vinda da Kafra nao avisa", midgard::album_card_event(sd, 97, 1, LOG_TYPE_STORAGE).empty());
		put(97, 1201, 1, 0);
		{
			midgard::origin_scope from("mob_drop", 1002);
			check("carta: item que nao e carta nao avisa", midgard::album_card_event(sd, 97, 1, LOG_TYPE_PICKDROP_PLAYER).empty());
		}
		sd->inventory.u.items_inventory[97] = {};
		sd->inventory_data[97] = nullptr;
	}
	// depositar e sacar (#153)
	sd->status.zeny = 100000;
	sd->max_weight = 100000;
	put(95, 4001, 5, 0);
	put(96, 4147, 1, 0);
	midgard::set_config_int("album", "extras", 0, "teste");
	alb("330 dep 4001 3");
	check("album: deposita 3 e cobra 3.000", has("\"have\":7,") && has("\"bag\":2,") && sd->status.zeny == 97000);
	alb("331 dep 4001 9");
	check("album: deposito acima da mochila recusa sem cobrar", has("err|") && sd->status.zeny == 97000 && sd->inventory.u.items_inventory[95].amount == 2);
	put(97, 4001, 9, 0);
	alb("332 dep 4001 8");
	check("album: sem extras nao passa da meta", has("err|") && sd->status.zeny == 97000);
	alb("333 depm 4001:1,4002:1");
	check("album: lote com carta ausente nao faz nada", has("err|") && sd->status.zeny == 97000);
	alb("334 depm 4001:3,4147:1");
	check("album: lote completa normal e MVP", has("ok|") && sd->status.zeny == 93000);
	alb("335 list");
	check("album: list mostra as copias", has("\"4001\":10") && has("\"4147\":1"));
	alb("336 wd 4001 2");
	check("album: saque devolve 2 e cobra 20.000", has("\"have\":8,") && sd->status.zeny == 73000);
	alb("337 wd 4147 5");
	check("album: saque acima do album recusa", has("err|") && sd->status.zeny == 73000);
	midgard::set_config_int("album", "extras", 1, "teste");
	alb("338 dep 4001 4");
	check("album: com extras guarda alem da meta", has("\"have\":12,"));
	// bônus (#154): Poring completa (armadura, Max HP +10) e Baphomet completa (MVP, x3)
	alb("340 list");
	check("album: bonus das cartas completas", has("[\"Max HP\",10]") && has("[\"ATK\",3]") && has("[\"MATK\",3]"));
	const auto plain = sd->group;
	sd->group = player_group_db.find(0);  // testes anteriores deixam o personagem como GM
	alb("341 cfg mvp 1=27:7");
	check("album: jogador comum nao configura", has("err|"));
	sd->group = player_group_db.find(99);
	alb("342 cfg mvp 1=27:7");
	check("album: GM configura a colecao de MVPs", sd->group != nullptr && has("\"mvp\":[[1,[[\"Chance de drop %\",7]]]]"));
	alb("343 cfg marks 1=x:9");
	check("album: lista invalida recusada", has("err|"));
	sd->indexed_bonus.dropaddrace[RC_ALL] = 0;
	midgard::album_bonus(*sd);
	check("album: drop da colecao de MVPs aplicado", sd->indexed_bonus.dropaddrace[RC_ALL] == 7);
	alb("344 cfg base 10 3 1 2 4 6 1000 10000 1 9999");
	alb("345 list");
	check("album: multiplicador novo vale na hora", has("[\"Max HP\",20]") && has("[\"ATK\",6]"));
	alb("346 cfg reset");
	check("album: reset volta ao padrao", has("\"mult\":[0,1,2,3]") && has("\"mvp\":[[5,"));
	sd->group = plain;
	alb("347 wd 4001 5");
	alb("348 list");
	check("album: carta incompleta perde o bonus", !has("[\"Max HP\",") && has("[\"ATK\",3]"));
	// combos (#155)
	alb("350 combos");
	check("album: os 15 combos propostos vem do schema", has("[1000,\"Campos de Prontera\",[4001,") && has("[1014,"));
	check("album: os 18 combos do passo 19 vem do schema", has("[1015,") && has("[1030,") && has("[1032,"));
	{  // toda carta dos combos do schema existe no catálogo (o INSERT do schema não passa pela validação do combo save)
		bool all = true;
		for (const t_itemid id : { 4176, 4181, 4191, 4193, 4214, 4278, 4294, 4321, 4276, 4332, 4333, 4334, 4335, 4336, 4337, 4338, 4339, 4340, 4342,
				4426, 4427, 4428, 4429, 4431, 4432, 4433, 4434, 4430, 4389, 4390, 4404, 4405, 4406, 4407, 4160, 4172, 4175, 4208, 4230, 4286, 4287, 4263,
				4117, 4154, 4217, 4232, 4233, 4258, 4262, 4281, 4327, 4330, 4220, 4227, 4246, 4311, 4315, 4319, 4331, 4305, 4435, 4436, 4437, 4438, 4439,
				4440, 4441, 4253, 4400, 4401, 4402, 4403, 4357, 4359, 4361, 4363, 4365, 4367, 4560, 4561, 4562, 4563, 4564, 4565, 4566, 4147, 4168, 4134,
				4142, 4144, 4236, 4148, 4652, 4146, 4128, 4132, 4507, 4509, 4578, 4574, 4580, 4576, 300262, 300377, 300248, 300281, 300217, 300021, 300007,
				4196, 4206, 4219, 4215, 4415, 4468, 4152, 4326, 4376, 4151, 4164, 4204, 4221, 4235, 4245, 4249, 4267, 4275 })
			if (const int32 src = midgard::album_source(id); src < 0) {
				ShowWarning("album: carta %u do combo fora do catálogo\n", id);
				all = false;
			} else if (!(src & midgard::ALBUM_MAP))
				ShowInfo("album: carta %u do combo sem spawn em mapa (fonte %d)\n", id, src);
		check("album: cartas dos combos novos estao no catalogo", all);
	}
	sd->group = player_group_db.find(0);
	alb("351 combo save 0 3 4001,4147 0:5 Teste Combo");
	check("album: jogador comum nao cria combo", has("err|"));
	sd->group = player_group_db.find(99);
	alb("352 combo save 0 3 4001 0:5 Sozinho");
	check("album: combo com uma carta recusado", has("err|"));
	alb("353 combo save 0 3 4001,4147 0:5 Teste Combo");
	const size_t at = midgard::ui_last_reply.find("\"id\":");
	const int32 combo = at == std::string::npos ? 0 : std::atoi(midgard::ui_last_reply.c_str() + at + 5);
	check("album: GM cria combo com id novo", combo >= 1015);
	alb("354 combo on " + std::to_string(combo));
	alb("355 list");
	check("album: combo ativo soma o bonus", has("[\"ATK\",8]"));
	{  // limite de combos ativos (#1478)
		alb("380 cfg");
		check("album: limite padrao de 4 combos ativos", has("\"combos\":4,"));
		alb("381 combo save 0 3 4001,4147 0:7 Segundo Combo");
		const size_t at2 = midgard::ui_last_reply.find("\"id\":");
		const std::string second = std::to_string(at2 == std::string::npos ? 0 : std::atoi(midgard::ui_last_reply.c_str() + at2 + 5));
		alb("382 cfg combos 0");
		check("album: limite 0 recusado", has("err|"));
		alb("383 cfg combos 1");
		check("album: GM muda o limite de combos", has("\"combos\":1,"));
		alb("384 combo on " + second);
		check("album: combo alem do limite recusado", has("err|Limite de 1"));
		alb("385 combo on " + std::to_string(combo));
		check("album: ligar de novo o que ja esta ativo nao conta duas vezes", has("ok|"));
		alb("386 cfg combos 2");
		alb("387 combo on " + second);
		alb("388 list");
		check("album: com vaga os dois combos somam", has("[\"ATK\",15]"));
		alb("389 cfg combos 1");
		alb("390 list");
		check("album: limite baixado: o que passa dele nao conta e continua na lista", has("[\"ATK\",8]") && has(("," + second + "]").c_str()));
		alb("391 combo del " + second);
		alb("392 cfg combos 4");
	}
	{  // os 30 combos com carta de MVP (#1479): cada carta existe e tem fonte, e cada combo tem MVP
		alb("393 combos");
		const std::string all = midgard::ui_last_reply;
		int32 good = 0;
		for (int32 id = 1033; id <= 1062; ++id) {
			const size_t from = all.find("[" + std::to_string(id) + ",\""), open = from == std::string::npos ? from : all.find(",[", from), close = open == std::string::npos ? open : all.find(']', open);
			bool ok = close != std::string::npos, mvp = false;
			std::istringstream cards(ok ? all.substr(open + 2, close - open - 2) : "");
			for (std::string part; std::getline(cards, part, ',');) {
				const t_itemid card = std::strtoul(part.c_str(), nullptr, 10);
				const int32 src = midgard::album_source(card);
				mvp |= midgard::album_tier(card) == 3;
				if (src < 0 || !(src & midgard::ALBUM_NATURAL)) {
					ShowWarning("Midgard album: combo %d, carta %u sem fonte (%d)\n", id, card, src);
					ok = false;
				}
			}
			if (ok && !mvp)
				ShowWarning("Midgard album: combo %d sem carta de MVP\n", id);
			good += ok && mvp ? 1 : 0;
		}
		check("album: 30 combos do passo 56 com MVP e cartas com fonte", good == 30);
		// tipos novos: velocidade (efeito andar), abate de perto, de longe e com magia, ignorar DEF, custo de SP
		alb("394 combo save 0 3 4001,4147 29:15,43:100,44:7,34:5,40:-20,37:12,45:40 Tipos Novos");
		const size_t at3 = midgard::ui_last_reply.find("\"id\":");
		const std::string kinds = std::to_string(at3 == std::string::npos ? 0 : std::atoi(midgard::ui_last_reply.c_str() + at3 + 5));
		alb("395 combo on " + kinds);
		check("album: combo com os tipos novos liga", has("ok|"));
		alb("396 list");
		check("album: tipos novos na lista, com valor negativo", has("[\"Velocidade de movimento %\",15]") && has("[\"Custo de SP %\",-20]"));
		const auto snap = [] {
			return std::array<int32, 9>{ midgard::efeitos_de(*sd).andar, sd->bonus.hp_gain_value, sd->bonus.long_hp_gain_value, sd->bonus.magic_hp_gain_value, sd->bonus.long_sp_gain_value,
				sd->indexed_bonus.ignore_def_by_class[CLASS_ALL], sd->dsprate, sd->indexed_bonus.magic_atk_ele[ELE_ALL], sd->indexed_bonus.magic_addrace[RC_DRAGON] };
		};
		const auto before = snap();
		midgard::album_bonus(*sd);
		const auto after = snap();
		const std::array<int32, 9> want = { 15, 100, 100, 100, 7, 5, -20, 12, 40 };
		bool same = true;
		for (size_t i = 0; i < want.size(); ++i)
			if (after[i] - before[i] != want[i]) {
				ShowWarning("Midgard album: tipo novo %d deu %d, esperado %d\n", static_cast<int32>(i), after[i] - before[i], want[i]);
				same = false;
			}
		check("album: tipos novos chegam ao personagem", same);
		alb("397 combo del " + kinds);
		// O personagem de teste não aguenta um recálculo aqui: desfaz à mão o que o combo somou.
		midgard::efeitos_zerar(*sd);
		sd->bonus.hp_gain_value = before[1];
		sd->bonus.long_hp_gain_value = before[2];
		sd->bonus.magic_hp_gain_value = before[3];
		sd->bonus.sp_gain_value -= 7;
		sd->bonus.long_sp_gain_value = before[4];
		sd->bonus.magic_sp_gain_value -= 7;
		sd->indexed_bonus.ignore_def_by_class[CLASS_ALL] = before[5];
		sd->dsprate = before[6];
		sd->indexed_bonus.magic_atk_ele[ELE_ALL] = before[7];
		sd->indexed_bonus.magic_addrace[RC_DRAGON] = before[8];
	}
	{  // efeitos que não são atributo, nível do combo e dia e noite (#1490)
		alb("410 combos");
		const std::string all = midgard::ui_last_reply;
		int32 good = 0;
		for (int32 id = 1100; id <= 1113; ++id) {
			const size_t from = all.find("[" + std::to_string(id) + ",\""), open = from == std::string::npos ? from : all.find(",[", from), close = open == std::string::npos ? open : all.find(']', open);
			bool ok = close != std::string::npos, mvp = false;
			std::istringstream cards(ok ? all.substr(open + 2, close - open - 2) : "");
			for (std::string part; std::getline(cards, part, ',');) {
				const t_itemid card = std::strtoul(part.c_str(), nullptr, 10);
				mvp |= midgard::album_tier(card) == 3;
				ok &= midgard::album_source(card) >= 0 && (midgard::album_source(card) & midgard::ALBUM_NATURAL) != 0;
			}
			if (!ok || !mvp)
				ShowWarning("Midgard album: combo %d com carta sem fonte (%d) ou sem MVP (%d)\n", id, !ok, !mvp);
			good += ok && mvp ? 1 : 0;
		}
		check("album: 14 combos do passo 58 com MVP e cartas com fonte", good == 14);
		alb("411 cfg");
		check("album: extras de fabrica", has("\"extra\":[25,50,6,18,-3,5,10,20,40]"));
		alb("412 cfg extra 25 50 18 6 -3 5 10 20 40");
		check("album: dia que acaba antes de comecar recusado", has("err|"));
		// 27/12/2026: 12h UTC = 9h; 22h = 19h; 8h59 = 5h59; 9h = 6h; 21h = 18h
		const int64 dia0 = 1798329600;
		check("album: dia e noite pelo fuso do jogador", midgard::album_dia(dia0 + 12 * 3600) && !midgard::album_dia(dia0 + 22 * 3600) && !midgard::album_dia(dia0 + 9 * 3600 - 60)
			&& midgard::album_dia(dia0 + 9 * 3600) && !midgard::album_dia(dia0 + 21 * 3600) && !midgard::album_dia(dia0 + 2 * 3600));
		// nível: 4001 (comum, meta 10) e 4147 (MVP)
		alb("413 combo save 0 3 4001,4147 0:20,27:10,46:100,47:20,48:25,49:100,50:10,51:5,52:1,53:30,54:50,55:20,56:100,57:20,61:20 Efeitos");
		const size_t at4 = midgard::ui_last_reply.find("\"id\":");
		const std::string fxid = std::to_string(at4 == std::string::npos ? 0 : std::atoi(midgard::ui_last_reply.c_str() + at4 + 5));
		alb("414 combo on " + fxid);
		alb("415 list");
		check("album: nivel 1 da o bonus cheio, sem extra", has("[\"ATK\",28]") && has("[\"Chance de drop %\",10]"));
		const int32 zeny = sd->status.zeny;
		sd->status.zeny = 1000000;
		put(97, 4001, 13, 0);
		alb("416 dep 4001 3");
		alb("417 list");
		check("album: nivel 2 com a carta completa: so atributo e dano crescem", has("[\"ATK\",34]") && has("[\"Chance de drop %\",10]"));   // 20 e 5 x 125% = 25 e 6 (dois combos com a mesma carta), +3 da carta de MVP
		alb("418 dep 4001 10");
		alb("419 list");
		check("album: nivel 3 com o dobro das copias", has("[\"ATK\",41]") && has("[\"Dust de MVP %\",100]"));
		check("album: peso por carta repetida, somando as copias alem da primeira", has("[\"Peso extra\",380]"));   // 4001 com 20 copias = 19 repetidas x 20
		const uint32 peso = sd->add_max_weight;
		midgard::efeitos_zerar(*sd);
		const auto splash = sd->bonus.splash_range;
		const auto magia = sd->autospell;
		const auto solta = sd->add_drop;
		midgard::album_bonus(*sd);
		const midgard::s_efeitos fx = midgard::efeitos_de(*sd);
		check("album: efeitos novos chegam ao personagem", fx.dust == 100 && fx.caixas == 20 && fx.mvp == 25 && fx.carta == 100 && fx.fatal == 600 && fx.fatal_hp == 30 && fx.abate == 5
			&& fx.executa == 50 && fx.poupa == 100 && fx.recicla == 20);
		check("album: golpe em area, Meteor Storm e Etel Dust", sd->bonus.splash_range == 1 && sd->autospell.size() == magia.size() + 1 && sd->autospell.back().id == WZ_METEOR && sd->autospell.back().rate == 30
			&& sd->add_drop.size() == solta.size() + 1 && sd->add_drop.back().nameid == 1000322 && sd->add_drop.back().rate == 20);
		check("album: peso extra em decimos no personagem", sd->add_max_weight - peso == 3800);
		sd->add_max_weight = peso;
		check("album: poupar material e Dust da Reciclagem", midgard::efeito_poupa(*sd, 1000) == 1000 && midgard::arsenal_recycle(*sd, 1000) >= 200);
		int32 caiu = 0, outra = 0;
		for (int32 i = 0; i < 20000; ++i) {
			caiu += midgard::efeito_carta(sd, 4001, 1000) ? 1 : 0;   // 10% x 100% a mais = 10%
			outra += midgard::efeito_carta(sd, 501, 1000) ? 1 : 0;
		}
		check("album: chance de carta sorteia so a parte a mais, e so em carta", caiu > 1700 && caiu < 2300 && outra == 0);
		static mob_data* bicho;
		bicho = nullptr;
		map_foreachmob([](mob_data* m, va_list) { if (m->status.hp > 0 && m->prev != nullptr && m->special_state.ai == AI_NONE) bicho = m; return 0; });
		bool golpe = false, dust = false;
		if (bicho != nullptr) {
			const status_data antes = bicho->status;
			const auto nivel = bicho->level;
			const auto bate = [](uint32 hp) { bicho->status.max_hp = 1000; bicho->status.hp = hp; Damage d = {}; d.damage = 100; d.damage2 = 10; midgard::efeito_golpe(sd, bicho, d); return d.damage * 1000 + d.damage2; };
			golpe = bate(1000) == 100010 && bate(350) == 100010 && bate(349) == 150015;
			const int64 reg = reference_uid(add_str("#MG_DUST"), 0), tinha = pc_readaccountreg(sd, reg);
			midgard::efeito_abate(*bicho, sd, false);   // não é MVP
			const int64 comum = pc_readaccountreg(sd, reg);
			bicho->status.mode = static_cast<e_mode>(bicho->status.mode | MD_MVP);
			bicho->level = 160;
			midgard::efeito_abate(*bicho, sd, true);    // morto por script
			const int64 script = pc_readaccountreg(sd, reg);
			midgard::efeito_abate(*bicho, sd, false);
			dust = comum == tinha && script == tinha && pc_readaccountreg(sd, reg) == tinha + 20;
			pc_setaccountreg(sd, reg, tinha);
			bicho->status = antes;
			bicho->level = nivel;
		}
		check("album: mais dano so abaixo de 35% da vida", golpe);
		check("album: Dust so de MVP, pelo nivel dele, e nao por script", dust);
		midgard::efeitos_zerar(*sd);
		sd->bonus.splash_range = splash;
		sd->autospell = magia;
		sd->add_drop = solta;
		alb("420 combo del " + fxid);
		alb("421 wd 4001 13");
		sd->status.zeny = zeny;
		sd->inventory.u.items_inventory[97] = {};
		sd->inventory_data[97] = nullptr;
	}
	alb("356 combo script " + std::to_string(combo) + " 0 1 626f6e757320624c756b2c34");  // "bonus bLuk,4" sem ;
	check("album: script com erro recusado", has("err|"));
	alb("357 combo script " + std::to_string(combo) + " 0 2 626f6e75732062");  // "bonus b" + "Luk,4;"
	alb("358 combo script " + std::to_string(combo) + " 1 2 4c756b2c343b");
	check("album: script em duas partes aceito", has("ok|{\"id\":"));
	map_addiddb(sd);
	sd->indexed_bonus.param_bonus[SP_LUK - SP_STR] = 0;
	midgard::album_bonus(*sd);
	check("album: script do combo roda como o de um item", sd->indexed_bonus.param_bonus[SP_LUK - SP_STR] == 4);
	map_deliddb(sd);
	alb("359 combo off " + std::to_string(combo));
	alb("360 list");
	check("album: combo desligado tira o bonus", has("[\"ATK\",3]"));
	alb("361 combo del " + std::to_string(combo));
	alb("362 combos");
	check("album: combo apagado some", !has(("[" + std::to_string(combo) + ",").c_str()));
	// migração do item-collection-ui (#156): o test-schema grava 4001 = 4 no mod; o Álbum já tem 7
	Sql_QueryStr(mmysql_handle, "INSERT INTO `mod_store` (`mod_name`,`scope`,`owner`,`path`,`kind`,`num`,`str`) VALUES"
		" ('item-collection-ui',1,2000001,'client.c.4002','i',6,NULL),('item-collection-ui',1,2000001,'client.c.1201','i',2,NULL),"
		"('item-collection-ui',1,2000001,'client.c.4003','s',0,'3'),('item-collection-ui',1,2000001,'client.a.1','i',1,NULL)");
	sd->group = player_group_db.find(0);
	alb("370 migrate");
	check("album: jogador comum nao migra", has("err|"));
	sd->group = player_group_db.find(99);
	alb("371 migrate_check");
	check("album: conferencia nao grava", has("\"raised\":3,") && has("\"written\":0"));
	alb("372 migrate");
	check("album: migracao traz as cartas do mod", has("\"cards\":4,") && has("\"kept\":1,") && has("\"raised\":3,") && has("\"outside\":[1201]") && has("\"combos\":1,"));
	alb("373 list");
	check("album: valores do mod no album sem baixar o que ja tinha", has("\"4001\":7") && has("\"4002\":6") && has("\"4003\":3"));
	alb("374 migrate");
	check("album: repetir a migracao nao muda nada", has("\"raised\":0,") && has("\"kept\":4,"));
	// ---- Caixa de Itens (#186). Índice do cliente = servidor + 2.
	{
		auto cx = [](const std::string& s) { midgard::caixa_ui(0, sd, s.c_str()); };
		auto hex = [](const std::string& s) { std::string o; char b[3]; for (const char c : s) { snprintf(b, sizeof(b), "%02x", static_cast<unsigned char>(c)); o += b; } return o; };
		const int64 save_ms = midgard::config_int("core", "save_ms", 2000);
		midgard::set_config_int("core", "save_ms", 0, "teste");   // grava a caixa na hora
		{  // o item nativo (#187), posto na tabela base pelo test-schema (apply-caixa-server.py)
			const std::shared_ptr<item_data> box_item = item_db.find(59910);
			check("caixa: item 59910 carregado com UniqueId, NoConsume e script", box_item != nullptr && box_item->flag.guid
				&& (box_item->flag.delay_consume & DELAYCONSUME_NOCONSUME) && box_item->script != nullptr);
			item probe{};
			probe.nameid = 59910;
			probe.amount = 1;
			check("caixa: item nao cai, nao troca, nao vende, nao vai ao carrinho; vai para a Kafra", box_item != nullptr
				&& !itemdb_isdropable(&probe, 0) && !itemdb_cantrade(&probe, 0, 0) && !itemdb_cansell(&probe, 0)
				&& !itemdb_cancartstore(&probe, 0) && itemdb_canstore(&probe, 0) && !itemdb_canguildstore(&probe, 0));
		}
		midgard::set_config_int("caixa", "cap", 3, "teste");
		const uint32 weight = sd->weight, max_weight = sd->max_weight;
		const uint32 char_id = sd->status.char_id;
		sd->status.char_id = 150998;  // sem salvamento do Álbum na fila: a caixa grava na hora (save_ms 0)
		const uint16 slots = sd->status.inventory_slots;
		sd->status.inventory_slots = MAX_INVENTORY;  // o teste usa as posições 300+
		sd->weight = 0;
		sd->max_weight = 100000;
		put(300, 59910, 1, 0);                                                   // a caixa
		put(301, 501, 20, 0);                                                  // poção
		put(302, 1201, 1, 7001); sd->inventory.u.items_inventory[302].refine = 5;
		sd->inventory.u.items_inventory[302].option[0] = { 1, 5, 0 };
		put(303, 1201, 1, 7002); sd->inventory.u.items_inventory[303].equip = EQP_HAND_R;
		put(304, 1201, 1, 7003); sd->inventory.u.items_inventory[304].expire_time = 999;
		put(305, 59910, 1, 7004);                                                // outra caixa
		put(306, 502, 5, 0);
		put(307, 503, 5, 0);
		cx("400 abrir 304");
		check("caixa: item que nao e caixa nao abre", has("err|"));
		cx("401 abrir 302");
		const uint64 box = sd->inventory.u.items_inventory[300].unique_id;
		const std::string uid = std::to_string(static_cast<unsigned long long>(box));
		check("caixa: abre vazia e ganha identidade", has("\"usados\":0") && has("\"cap\":3") && box != 0);
		cx("402 guardar " + uid + " 303:5,304:1,305:1,306:1,307:1");
		check("caixa: guarda pocao e equipamento", has("\"usados\":2") && sd->inventory.u.items_inventory[301].amount == 15 && sd->inventory.u.items_inventory[302].nameid == 0);
		check("caixa: recusa equipado, alugado e outra caixa", has("desequipe") && has("alugado") && has("outra") && sd->inventory.u.items_inventory[303].nameid == 1201
			&& sd->inventory.u.items_inventory[304].nameid == 1201 && sd->inventory.u.items_inventory[305].nameid == 59910);
		cx("403 guardar " + uid + " 303:5");
		check("caixa: mesma pilha junta no mesmo espaco", has("\"usados\":2") && has("[0,501,10,") && sd->inventory.u.items_inventory[301].amount == 10);
		cx("404 guardar " + uid + " 308:5,309:5");
		check("caixa: cheia guarda so o que cabe", has("\"usados\":3") && has("cheia") && sd->inventory.u.items_inventory[306].nameid == 0 && sd->inventory.u.items_inventory[307].amount == 5);
		cx("405 nome " + uid + " " + hex("Kit Mago"));
		check("caixa: nome salvo", has("\"nome\":\"Kit Mago\""));
		cx("406 nome " + uid + " " + hex(std::string(25, 'a')));
		check("caixa: nome longo recusado", has("err|"));
		cx("407 lista");
		check("caixa: lista mostra a caixa da mochila", has(("[302,\"" + uid + "\",\"Kit Mago\",3]").c_str()));
		midgard::caixa_final();  // esquece a memória: a próxima leitura vem do banco
		cx("408 abrir 302");
		check("caixa: conteudo volta do banco com refino, opcao e id", has("\"nome\":\"Kit Mago\"") && has("1201,1,1,5,0,0,0,0,0,0,0,\"7001\",[[1,5,0]]"));
		sd->weight = 0;  // o put() não soma peso e o pc_delitem desconta
		cx("409 retirar " + uid + " 1:1");
		const int32 back = midgard::item_index_by_uid(sd, 7001);
		check("caixa: equipamento volta com o mesmo id, refino e opcao", back >= 0 && sd->inventory.u.items_inventory[back].refine == 5
			&& sd->inventory.u.items_inventory[back].option[0].id == 1 && has("\"usados\":2"));
		sd->weight = 0;
		sd->max_weight = itemdb_weight(501) * 3;
		cx("410 tudo " + uid);
		check("caixa: sem peso retira so parte da pilha", has("[0,501,7,") && has("ficaram") && sd->inventory.u.items_inventory[301].amount == 13);
		sd->max_weight = 100000;
		cx("411 tudo " + uid);
		check("caixa: retirar tudo esvazia", has("\"usados\":0") && has("\"it\":[]"));
		cx("412 guardar " + uid + " 303:1");
		sd->inventory.u.items_inventory[300] = {};  // a caixa some (vendida, apagada)
		sd->inventory_data[300] = nullptr;
		cx("413 perdidas");
		check("caixa: caixa sumida com itens aparece como perdida", has(("[\"" + uid + "\",\"Kit Mago\",1]").c_str()));
		cx("414 recuperar " + uid);
		check("caixa: recuperar da uma caixa nova com o conteudo", has("Caixa recuperada") && has("\"usados\":1") && has("\"nome\":\"Kit Mago\"") && !has(("\"uid\":\"" + uid + "\"").c_str()));
		map_addiddb(sd);  // no jogo o dono está online: a caixa nova está na mochila dele
		cx("415 perdidas");
		map_deliddb(sd);
		check("caixa: recuperada sai da lista", has("ok|[]"));
		cx("416 recuperar " + uid);
		check("caixa: nao recupera duas vezes", has("err|"));
		check("log: pedido de janela fora do atcommandlog, comando digitado dentro", midgard::quiet_command("@caixa 12 abrir 302")
			&& midgard::quiet_command("@albui 3 list") && !midgard::quiet_command("@midgard status") && !midgard::quiet_command("@caixas 1") && !midgard::quiet_command("caixa 1"));
		sd->group = player_group_db.find(0);
		cx("417 cfg preco 5000");
		check("caixa: jogador comum nao muda o preco", has("err|"));
		sd->group = player_group_db.find(99);
		cx("418 cfg preco 0");
		check("caixa: preco zero recusado", has("err|"));
		cx("419 cfg preco 5000");
		check("caixa: GM muda o preco e vale na hora", has("\"preco\":5000") && has("\"gm\":1") && midgard::config_int("caixa", "preco", 0) == 5000);
		midgard::set_config_int("caixa", "preco", 10000, "teste");
		sd->group = plain;
		midgard::set_config_int("caixa", "cap", 40, "teste");
		midgard::set_config_int("core", "save_ms", save_ms, "teste");
		sd->weight = weight;
		sd->max_weight = max_weight;
		sd->status.char_id = char_id;
		sd->status.inventory_slots = slots;
	}
	sd->group = plain;
	sd->group = plain;
	{  // #198: nome trocado na seleção de personagem
		const int64 nome = add_str("MG_NOME$");
		const std::string acc = std::to_string(sd->status.account_id), saved = sd->status.name, name = "Novo Nome";
		safestrncpy(sd->status.name, name.c_str(), NAME_LENGTH);
		mod_store::s_target mercado;
		std::string error;
		mod_store::s_value v;
		v.is_string = true;
		v.text = acc + "|Velho Nome|501:1:10:0:0:0:0:0:0|0";
		mod_store::target("mercado-central", mod_store::SCOPE_GLOBAL, nullptr, mercado, error);
		mod_store::set(mercado, "a.990001", v, error);
		v.text = "1|Velho Nome|501|1|10|0";  // outra conta: não muda
		mod_store::set(mercado, "o.990001", v, error);
		Sql_Query(mmysql_handle, "REPLACE INTO `midgard_legacy` (`account_id`, `path`, `level`, `who`, `claimed`) VALUES (%u, 90, 99, 'Velho Nome', 0)", sd->status.account_id);
		auto legacy_who = [&]() {
			std::string out;
			char* d = nullptr;
			if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `who` FROM `midgard_legacy` WHERE `account_id` = %u AND `path` = 90", sd->status.account_id) && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
				Sql_GetData(mmysql_handle, 0, &d, nullptr);
				out = d != nullptr ? d : "";
			}
			Sql_FreeResult(mmysql_handle);
			return out;
		};
		auto store = [&](const char* path) {
			mod_store::s_value got;
			bool found = false;
			mod_store::get(mercado, path, got, found, error);
			return found ? got.text : std::string();
		};
		pc_setglobalreg_str(sd, nome, "");
		midgard::name_check(*sd);
		check("nome: primeiro login so guarda o nome", name == pc_readglobalreg_str(sd, nome) && legacy_who() == "Velho Nome");
		pc_setglobalreg_str(sd, nome, "Velho Nome");
		midgard::name_check(*sd);
		check("nome: troca atualiza Legado e Mercado da conta", legacy_who() == name && store("a.990001") == acc + "|" + name + "|501:1:10:0:0:0:0:0:0|0"
			&& store("o.990001") == "1|Velho Nome|501|1|10|0" && name == pc_readglobalreg_str(sd, nome));
		int32 removed = 0;
		mod_store::remove(mercado, "a.990001", removed, error);
		mod_store::remove(mercado, "o.990001", removed, error);
		Sql_Query(mmysql_handle, "DELETE FROM `midgard_legacy` WHERE `account_id` = %u AND `path` = 90", sd->status.account_id);
		safestrncpy(sd->status.name, saved.c_str(), NAME_LENGTH);
	}
	{
		int32 all = 0, loose = 0;
		for (const auto& [id, item] : item_db)
			if (const int32 src = midgard::album_source(id); src >= 0) {
				++all;
				loose += (src & midgard::ALBUM_NATURAL) ? 0 : 1;
			}
		ShowInfo("MGT album: %d cartas, %d sem fonte natural\n", all, loose);
	}
	{  // #240/#242: mover em lote na Kafra
		auto src = std::make_unique<s_storage>(), dst = std::make_unique<s_storage>();
		src->max_amount = dst->max_amount = 100;
		auto fill = [](s_storage& st, int32 i, t_itemid id, int32 n) {
			item& it = st.u.items_storage[i];
			it = {};
			it.nameid = id;
			it.amount = static_cast<int16>(n);
			it.identify = 1;
			st.amount++;
		};
		auto reset = [&]() {
			std::memset(static_cast<void*>(&src->u), 0, sizeof(src->u));
			std::memset(static_cast<void*>(&dst->u), 0, sizeof(dst->u));
			src->amount = dst->amount = 0;
			fill(*src, 0, 501, 30);
			fill(*src, 1, 909, 40);
			fill(*src, 2, 1201, 1);
			src->u.items_storage[2].refine = 7;
			src->u.items_storage[2].option[0].id = 500;
			fill(*dst, 0, 501, 5);
		};
		const std::vector<inventario::LotePedido> all3 = { { 0, 30, 501 }, { 1, 40, 909 }, { 2, 1, 1201 } };
		reset();
		auto r = inventario::lote_mover(*src, *dst, all3, true);
		check("lote: so o que ja existe", r.items == 1 && r.units == 30 && r.absent == 2 && src->amount == 2 && dst->amount == 1 && dst->u.items_storage[0].amount == 35);
		reset();
		r = inventario::lote_mover(*src, *dst, all3, false);
		check("lote: tudo, soma a pilha e preserva o equipamento", r.items == 3 && src->amount == 0 && dst->amount == 3 && dst->u.items_storage[2].refine == 7 && dst->u.items_storage[2].option[0].id == 500 && src->dirty && dst->dirty);
		reset();
		r = inventario::lote_mover(*src, *dst, { { 0, 10, 501 }, { 1, 5, 501 }, { 9, 1, 501 } }, false);
		check("lote: quantidade parcial; item trocado e slot vazio recusados", r.items == 1 && r.units == 10 && r.refused == 2 && src->u.items_storage[0].amount == 20 && src->u.items_storage[1].amount == 40);
		reset();
		dst->u.items_storage[0].amount = MAX_AMOUNT - 10;
		dst->max_amount = 1;
		r = inventario::lote_mover(*src, *dst, all3, false);
		check("lote: destino cheio leva so o que cabe", r.units == 10 && r.full == 3 && dst->u.items_storage[0].amount == MAX_AMOUNT && src->u.items_storage[0].amount == 20 && src->amount == 3 && dst->amount == 1);
		dst->max_amount = 100;
		reset();
		dst->u.items_storage[0].amount = MAX_AMOUNT - 10;
		r = inventario::lote_mover(*src, *dst, { { 0, 30, 501 } }, false);
		check("lote: pilha no limite abre outra", r.units == 30 && r.moved.size() == 2 && dst->amount == 2 && dst->u.items_storage[1].amount == 20);
		reset();
		src->u.items_storage[2].bound = BOUND_CHAR;
		fill(*dst, 1, 1201, 1);
		r = inventario::lote_mover(*src, *dst, all3, true);
		check("lote: equipamento existe pelo id e nao empilha", r.items == 2 && dst->amount == 3 && dst->u.items_storage[1].amount == 1);

		// fluxo inteiro: mochila -> principal pelo pacote, confirmação do char-server, desfazer
		const auto bag = sd->inventory.u.items_inventory[400];
		for (int32 i = 400; i < 404; ++i)
			put(i, 0, 0, 0), sd->inventory_data[i] = nullptr;
		put(400, 909, 12, 0);
		put(401, 1201, 1, 7100);
		put(402, 501, 3, 0); sd->inventory.u.items_inventory[402].favorite = 1;
		std::memset(static_cast<void*>(&sd->storage.u), 0, sizeof(sd->storage.u));
		sd->storage.amount = 0; sd->storage.max_amount = 100; sd->storage.stor_id = 0;
		const bool active = sd->state.active;
		const int32 bl_id = sd->id, w = sd->weight, mw = sd->max_weight, slots = sd->status.inventory_slots;
		sd->type = BL_PC; sd->permissions.set(PC_PERM_TRADE); sd->state.active = 1; sd->state.storage_flag = 1; sd->id = sd->status.account_id; sd->max_weight = 1000000; sd->status.inventory_slots = MAX_INVENTORY;
		map_addiddb(sd);
		auto send = [&](std::vector<std::pair<int32, int32>> rows) {
			std::vector<PACKET_CZ_PC_SELL_ITEMLIST_sub> l;
			for (auto [a, b] : rows)
				l.push_back({ static_cast<uint16>(a), static_cast<uint16>(b) });
			return inventario::lote_pacote(sd, static_cast<int32>(l.size()), l.data());
		};
		auto& st = sd->storage.u.items_storage;
		{  // resposta atrasada do Auto Store não abre a Kafra; o pedido do jogador que vem depois abre
			auto pagina = std::make_unique<s_storage>();
			pagina->stor_id = 15;
			const uint32 aid = sd->status.account_id;
			const bool antes = autoitens_premium_received(sd, pagina.get());
			autoitens_late(aid, 16);
			autoitens_late(aid, 16);
			pagina->stor_id = 3;
			const bool outra = autoitens_premium_received(sd, pagina.get());
			pagina->stor_id = 15;
			const bool um = autoitens_premium_received(sd, pagina.get()), dois = autoitens_premium_received(sd, pagina.get());
			check("auto store: pagina atrasada e descartada uma vez por pedido, e a do jogador abre", !antes && !outra && um && dois && !autoitens_premium_received(sd, pagina.get()));
		}
		check("lote: pacote comum de venda passa direto", !send({ { 3, 1 }, { 4, 1 } }));
		send({ { 0xFFFE, 0 }, { 0, 0 }, { 402, 12 }, { 909, 0 } });               // 1º pacote: ainda não executa
		check("lote: espera o ultimo pacote", st[0].nameid == 0 && !inventario::lote_ocupado(sd->status.account_id));
		send({ { 0xFFFE, 1 }, { 0, 0 }, { 403, 1 }, { 1201, 0 }, { 404, 3 }, { 501, 0 } });
		check("lote: mochila vai para a Kafra, favorito fica", st[0].nameid == 909 && st[0].amount == 12 && st[1].nameid == 1201 && st[1].unique_id == 7100
			&& sd->inventory.u.items_inventory[400].nameid == 0 && sd->inventory.u.items_inventory[401].nameid == 0 && sd->inventory.u.items_inventory[402].amount == 3);
		check("lote: ocupado ate a gravacao", inventario::lote_ocupado(sd->status.account_id));
		inventario::lote_gravado(sd->status.account_id, 0, false);
		check("lote: gravacao que falhou continua pendente", inventario::lote_ocupado(sd->status.account_id));
		inventario::lote_gravado(sd->status.account_id, 0, true);
		check("lote: gravado libera", !inventario::lote_ocupado(sd->status.account_id));
		st[0].amount -= 2;  // duas unidades já usadas
		send({ { 0xFFFE, 5 }, { 0, 0 } });
		int32 back = 0, eq = 0;
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			back += it.nameid == 909 ? it.amount : 0;
			eq += it.unique_id == 7100 ? 1 : 0;
		}
		check("lote: desfazer devolve o que ainda existe", st[0].nameid == 0 && st[1].nameid == 0 && sd->storage.amount == 0 && back >= 10 && eq == 1 && !inventario::lote_ocupado(sd->status.account_id));
		map_deliddb(sd);
		sd->permissions.reset(PC_PERM_TRADE); sd->state.active = active; sd->state.storage_flag = 0; sd->id = bl_id; sd->weight = w; sd->max_weight = mw; sd->status.inventory_slots = slots;
		sd->inventory.u.items_inventory[400] = bag;
	}
	{  // #243/#244/#246: casas da Kafra
		using namespace inventario;
		check("casas: categorias", casa_categoria(909) == CASA_ETC && casa_categoria(501) == CASA_CONSUMIVEL && casa_categoria(4001) == CASA_CARTA
			&& casa_categoria(1201) == CASA_T1 && casa_categoria(619) == CASA_PET && casa_categoria(1750) == CASA_MUNICAO && casa_categoria(55003) == CASA_T4);
		std::map<int32, std::unique_ptr<s_storage>> own;
		Depositos st;
		for (int32 p = 1; p <= 4; ++p) {
			own[p] = std::make_unique<s_storage>();
			own[p]->max_amount = 100;
			st[p] = own[p].get();
		}
		auto fill = [&](int32 page, t_itemid id, int32 n) {
			item& it = own[page]->u.items_storage[own[page]->amount++];
			it.nameid = id;
			it.amount = static_cast<int16>(n);
			it.identify = 1;
		};
		Casas c;
		c.pages[1].cats = 1u << CASA_CONSUMIVEL;
		c.pages[2].cats = 1u << CASA_ETC;
		c.pages[3].cats = 1u << CASA_ETC_SEM_PRECO;
		fill(1, 501, 10);
		fill(1, 909, 5);    // etc com preço: vai para a 2
		fill(1, 985, 3);    // etc com preço: vai para a 2
		fill(1, 1201, 1);   // T1: ninguém é casa
		fill(2, 909, 50);
		fill(3, 985, 2);    // etc com preço no lugar errado: vai para a 2
		fill(3, 501, 1);    // poção no lugar errado: vai para a 1
		auto dst = [](const Plano& p, int32 src, t_itemid id) {
			for (const PlanoLinha& r : p.rows)
				if (r.src == src && r.it.nameid == id)
					return r.dst;
			return 0;
		};
		Plano p = plano_organizar(c, st, { 1, 2, 3, 4 }, {});
		check("casas: organizar pela categoria", dst(p, 1, 909) == 2 && dst(p, 1, 985) == 2 && dst(p, 3, 985) == 2 && dst(p, 3, 501) == 1
			&& dst(p, 1, 501) == 0 && dst(p, 2, 909) == 0 && p.rows.size() == 4 && p.homeless == 1);
		c.pins[985] = 3;
		p = plano_organizar(c, st, { 1, 2, 3, 4 }, {});
		check("casas: fixado vence", dst(p, 1, 985) == 3 && dst(p, 3, 985) == 0);
		c.pages[4].name = "knife";
		p = plano_organizar(c, st, { 1 }, {});
		check("casas: nome de equipamento", dst(p, 1, 1201) == 4 && p.homeless == 0);
		std::map<int32, item> bag;
		bag[7] = own[2]->u.items_storage[0];
		own[2]->max_amount = 1;
		p = plano_organizar(c, st, { 0 }, bag);
		check("casas: mochila, pilha cabe em deposito cheio", p.rows.size() == 1 && p.rows[0].dst == 2 && p.rows[0].idx == 7 && p.full == 0);
		own[2]->u.items_storage[0].nameid = 910;
		p = plano_organizar(c, st, { 0 }, bag);
		check("casas: deposito cheio avisa", p.rows.empty() && p.full == 1);
		own[2]->u.items_storage[0].nameid = 909;
		p = plano_juntar(c, st);
		check("casas: juntar repetidos", p.rows.size() == 3 && dst(p, 1, 909) == 2 && dst(p, 1, 985) == 3 && dst(p, 3, 501) == 1);
		p = plano_juntar(Casas(), st);
		check("casas: juntar sem casa vai para quem tem mais", p.rows.size() == 3 && dst(p, 1, 909) == 2 && dst(p, 3, 985) == 1 && dst(p, 3, 501) == 1);
		// banco: casas e itens fixados
		const uint32 aid = sd->status.account_id;
		const bool active = sd->state.active;
		sd->state.active = 1;
		casas_ui(0, sd, "1 casa 1 4096 6c617661");
		casas_ui(0, sd, "2 fixar 1 909,910");
		casas_ui(0, sd, "3 fixar 1 911,999999999");
		casas_ui(0, sd, "4 casas");
		// #359: depósito sugerido (909 fixado no 1; 912 é etc com preço, a casa do 1)
		casas_ui(0, sd, "5 onde 909");
		const bool onde_fixado = casas_ultima.find("\"s\":1,\"r\":1,") != std::string::npos;
		casas_ui(0, sd, "6 onde 912");
		const bool onde_categoria = casas_ultima.find("\"s\":1,\"r\":3,") != std::string::npos && casas_ultima.find("\"h\":[1]") != std::string::npos;
		casas_ui(0, sd, "7 onde 999999999");
		check("casas: onde sugere fixado > categoria e recusa item inexistente", onde_fixado && onde_categoria && casas_ultima.rfind("err|", 0) == 0);
		sd->state.active = active;
		int32 homes = 0, pins = 0;
		char* d = nullptr;
		if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT (SELECT COUNT(*) FROM `kafra_home` WHERE `account_id` = %u AND `page` = 1 AND `cats` = 4096 AND `name` = 'lava'), (SELECT COUNT(*) FROM `kafra_pin` WHERE `account_id` = %u)", aid, aid)
			&& SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			homes = d ? atoi(d) : 0;
			Sql_GetData(mmysql_handle, 1, &d, nullptr);
			pins = d ? atoi(d) : 0;
		}
		Sql_FreeResult(mmysql_handle);
		check("casas: gravadas no banco, item inexistente recusado", homes == 1 && pins == 2);
	}
	{  // Atlas de mapas (épico 22): catálogo, ficha, onde cai, títulos, notas em partes, favoritos, grupos e recusas.
		auto at = [](const std::string& s) { midgard::atlas_ui(0, sd, s.c_str()); };
		auto has = [](const std::string& text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
		auto hex = [](const std::string& s) { std::string out; char b[3]; for (const unsigned char c : s) { std::snprintf(b, sizeof b, "%02x", c); out += b; } return out; };
		const int16 here = sd->m;
		sd->m = map_mapname2mapid("prt_fild08");
		at("1 cat");
		{
			const size_t f = midgard::ui_last_reply.find("[\"prt_fild08\","), p = midgard::ui_last_reply.find("[\"prontera\",");
			ShowInfo("MGT atlas cat: %s | %s\n", f == std::string::npos ? "-" : midgard::ui_last_reply.substr(f, 60).c_str(), p == std::string::npos ? "-" : midgard::ui_last_reply.substr(p, 30).c_str());
		}
		check("atlas: catalogo com mapas, monstros e itens", has("ok|{\"lv\":") &&has("[\"prt_fild08\",1,1,") && has("\"mobs\":[[") && has("\"items\":[") && has("[\"prontera\",0,"));
		check("atlas: Niflheim e lugar de caca, nao cidade (#1817)", has("[\"niflheim\",1,1,") && !has("[\"niflheim\",0,"));
		{  // #386: as gramas de HP 10 do hero_dun1 não podem dominar o EXP por dano (antes ≈ 125.920).
			long long exp_hp = -1;
			if (const size_t f = midgard::ui_last_reply.find("[\"hero_dun1\","); f != std::string::npos) {
				size_t p = f + 1;
				for (int k = 0; k < 13 && p != std::string::npos; ++k)
					p = midgard::ui_last_reply.find(',', p + 1);
				if (p != std::string::npos)
					exp_hp = std::atoll(midgard::ui_last_reply.c_str() + p + 1);
			}
			ShowInfo("MGT atlas hero_dun1 exp/dano x100: %lld\n", exp_hp);
			check("atlas: EXP por dano sem distorcao no hero_dun1", exp_hp > 0 && exp_hp < 2000);
			// apply-mobfix-server.py: as gramas viram plantas (1 de dano por golpe) sem EXP.
			const std::shared_ptr<s_mob_db> grass = mob_db.find(21895);
			check("mobfix: grama do hero_dun1 e planta sem EXP", grass != nullptr && grass->base_exp == 0 && grass->job_exp == 0
				&& status_has_mode(&grass->status, MD_IGNOREMELEE) && status_has_mode(&grass->status, MD_IGNOREMAGIC));
		}
		at("2 map prt_fild08");
		check("atlas: ficha com monstros e drops", has("ok|{\"mobs\":[[1002,") && has("\"drops\":[[") && has("\"hist\":"));
		at("3 item 909");
		check("atlas: onde cai o Jellopy", has("[\"prt_fild08\","));
		at("4 title prt_fild08 " + hex("Farm de jellopy é bom"));
		const std::string note = "Levar poção. Cuidado com o Poporing; ação rápida, ótimo para começar. 0123456789 abcdefghij klmnopqrst uvwxyz ÀÉÍÓÚ àéíóú ç";
		const std::string nh = hex(note);
		at("5 note prt_fild08 1 2 " + nh.substr(0, 200));
		const bool first = has("ok|0");
		at("6 note prt_fild08 2 2 " + nh.substr(200));
		at("7 data");
		check("atlas: titulo e nota em duas partes, com acento", first && has("[\"prt_fild08\",\"Farm de jellopy é bom\",\"" + note + "\"]"));
		check("atlas: tres grupos para comecar", has("[1,\"Farm\",\"#e0a33a\"]") && has("[3,\"MVP\",\"#e05a5a\"]"));
		at("8 fav prt_fild08 1 1");
		at("9 targets prt_fild08 1002,1113");
		at("10 data");
		check("atlas: favorito do personagem com alvos", has("[\"prt_fild08\",1,1,0,[1002,1113]]"));
		at("11 group 0 #112233 " + hex("Teste"));
		check("atlas: grupo novo", has("ok|4"));
		at("12 move prt_fild08 4 0");
		at("13 fav prt_fild08 0 4");
		at("14 data");
		check("atlas: mover e trocar para a conta mantem os alvos", has("[\"prt_fild08\",0,4,0,[1002,1113]]") && !has("[\"prt_fild08\",1,"));
		at("15 ungroup 4");
		at("16 data");
		check("atlas: apagar grupo deixa o favorito sem grupo", has("[\"prt_fild08\",0,0,") && !has("[4,\"Teste\""));
		at("17 title prt_fild08 zz");
		const bool bad_hex = has("err|");
		at("18 map naoexiste");
		const bool bad_map = has("err|");
		at("19 targets prt_fild08 1,2,3,4,5,6,7,8,9,10,11,12,13");
		const bool many = has("err|");
		at("20 title prt_fild08 " + hex(std::string(41, 'a')));
		check("atlas: recusas (hex, mapa, alvos demais, titulo longo)", bad_hex && bad_map && many && has("err|"));
		at("21 visit");
		midgard::atlas_map_loaded(*sd);  // gancho do clif_parse_LoadEndAck (#356)
		at("22 data");
		check("atlas: recente gravado com origem 0", has("\"recent\":[[\"prt_fild08\",") && has(",0]]}") && !has(",1]]}"));
		at("22 clearrecent 1");
		at("22 data");
		const bool kept = has("\"recent\":[[\"prt_fild08\",");
		at("22 clearrecent 0");
		at("22 data");
		check("atlas: limpar recentes por origem", kept && has("\"recent\":[]"));
		at("23 sugg");
		check("atlas: sugestoes", has("ok|{\"level\":[") && has("\"cards\":[") && has("\"rank\":["));
		{	// #1746: a lista inteira começa pelos mesmos mapas e traz mais; o client filtra
			auto conta = [](const std::string& t, const char* de) { size_t n = 0; for (size_t p = t.find(de); p != std::string::npos && (p = t.find("[\"", p)) != std::string::npos; ++p) ++n; return n; };
			const std::string curta = midgard::ui_last_reply;
			at("23 sugg todos");
			const std::string toda = midgard::ui_last_reply;
			const size_t rc = conta(curta, "\"rank\":"), rt = conta(toda, "\"rank\":");
			ShowInfo("MGT atlas sugg: curta %zu bytes e %zu do bestiario, toda %zu bytes e %zu\n", curta.size(), rc, toda.size(), rt);
			check("atlas: sugestoes de todos os mapas", has("ok|{\"level\":[") && has("\"cards\":[") && rc <= 8 && rt > rc);
		}
		at("24 title prt_fild08 -");
		at("25 note prt_fild08 1 1 -");
		at("26 unfav prt_fild08");
		at("27 data");
		check("atlas: apagar titulo, nota e favorito", has("\"titles\":[]") && has("\"favs\":[]"));
		sd->m = here;
	}
	{	// Viagem (épico 102, viagem.hpp): rastro, onde parei, ida e volta, célula livre e recusas.
		auto vi = [](const std::string& s) { midgard::ui_last_reply.clear(); midgard::viagem_ui(0, sd, s.c_str()); };
		auto has = [](const std::string& text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
		const int16 m0 = sd->m, x0 = sd->x, y0 = sd->y;
		const uint16 i0 = sd->mapindex;
		const auto st0 = sd->state;   // o teleporte deixa warping e changemap ligados até o client avisar que carregou; aqui não há client
		const auto sv0 = sd->status.save_point;
		safestrncpy(sd->status.save_point.map, "prontera", sizeof(sd->status.save_point.map));
		sd->status.save_point.x = 156;
		sd->status.save_point.y = 191;
		auto em = [](const char* nome, int16 x, int16 y) { sd->m = map_mapname2mapid(nome); sd->mapindex = map_id2index(sd->m); sd->x = x; sd->y = y; };
		auto sai = [&](const char* nome, int16 x, int16 y) { em(nome, x, y); midgard::viagem_saindo(*sd); };
		const int16 field = map_mapname2mapid("prt_fild08"), town = map_mapname2mapid("prontera");
		check("viagem: campo e lugar de caca, cidade nao", midgard::atlas_caca(field) && !midgard::atlas_caca(town) && !midgard::atlas_caca(-1));
		check("viagem: Niflheim tem monstros e e lugar de caca (#1817)", midgard::atlas_caca(map_mapname2mapid("niflheim")));
		// duas células livres e vizinhas de nada especial, achadas pelo próprio pedido
		vi("1 perto prt_fild08 100 100");
		int fx = 0, fy = 0;
		const bool near_ok = std::sscanf(midgard::ui_last_reply.c_str(), "ok|%d|%d", &fx, &fy) == 2 && !map_getcell(field, fx, fy, CELL_CHKNOPASS);
		vi("1 perto prt_fild08 9999 9999");
		int cx = 0, cy = 0;
		const bool edge_ok = std::sscanf(midgard::ui_last_reply.c_str(), "ok|%d|%d", &cx, &cy) == 2 && !map_getcell(field, cx, cy, CELL_CHKNOPASS);
		check("viagem: celula livre mais proxima, tambem fora do mapa", near_ok && edge_ok);
		em("prontera", 150, 150);
		vi("2 volta - 0 0 0");
		check("viagem: volta sem farm explica", has("err|Ainda"));
		sai("prt_fild08", static_cast<int16>(fx), static_cast<int16>(fy));
		sai("prontera", 150, 151);
		vi("3 estado prt_fild08,naoexiste,prontera");
		const std::string farm = "\"prt_fild08\"," + std::to_string(fx) + "," + std::to_string(fy);
		check("viagem: estado com farm, rastro na ordem, medidas e grupos", has("ok|{\"m\":[\"prontera\",150,151,0]") && has("\"l\":[" + farm) && has("\"t\":[[\"prontera\",150,151,")
			&& has("[\"naoexiste\",0,0,0,0]") && has("[\"prt_fild08\",400,400,1,1]") && has("\"g\":["));
		vi("4 volta - 0 0 0");
		check("viagem: na cidade volta para a celula exata do farm", has("ok|farm|prt_fild08|" + std::to_string(fx) + "|" + std::to_string(fy) + "|0"));
		check("viagem: o personagem foi para la", sd->m == field && sd->x == fx && sd->y == fy);
		em("prt_fild08", static_cast<int16>(fx), static_cast<int16>(fy));
		vi("5 volta prontera 150 150 0");
		check("viagem: no farm vai para a casa", has("ok|casa|prontera|") && has("|0") && sd->m == town);
		em("prt_fild08", static_cast<int16>(fx), static_cast<int16>(fy));
		vi("6 volta - 0 0 0");
		check("viagem: sem casa vai para o ponto de save", has("ok|casa|prontera|156|191|0"));
		em("prontera", 150, 150);
		vi("7 ir prt_fild08 10 10 1");
		const bool parei = has("ok|prt_fild08|" + std::to_string(fx) + "|" + std::to_string(fy));
		em("prontera", 150, 150);
		vi("8 ir prt_fild08 0 0 0");
		const bool sorteia = has("ok|prt_fild08|0|0") && sd->m == field && sd->x > 0;
		check("viagem: onde parei usa o rastro; sem celula sorteia", parei && sorteia);
		em("prontera", 150, 150);
		vi("9 ir naoexiste 1 1 0");
		const bool e1 = has("err|");
		vi("10 ir prontera -5 1 0");
		const bool e2 = has("err|");
		vi("11 ir prontera'; 1 1 0");
		const bool e3 = has("err|");
		vi("12 nada");
		check("viagem: recusas", e1 && e2 && e3 && has("err|") && sd->m == town);
		for (int16 m = 0, n = 0; m < map_num && n < 40; ++m)   // mais mapas que o limite: ficam os 30 últimos
			if (midgard::mapa_aberto(m) && map_getmapdata(m)->name[0] != '\0') {
				em(map_getmapdata(m)->name, 50, 50);
				midgard::viagem_saindo(*sd);
				++n;
			}
		char* d = nullptr;
		int rows = 0;
		if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT COUNT(*) FROM `midgard_viagem_rastro`") && SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			rows = d ? atoi(d) : 0;
		}
		Sql_FreeResult(mmysql_handle);
		check("viagem: rastro guarda 30 mapas", rows == 30);
		sd->m = m0; sd->mapindex = i0; sd->x = x0; sd->y = y0;
		sd->state = st0;
		sd->status.save_point = sv0;
		sd->ud.to_x = x0;
		sd->ud.to_y = y0;
	}
	{	// Builds de habilidade (épico 43, skill_builds.hpp). O apply de verdade mexe no personagem ativo: aqui só as recusas.
		auto sk = [](const std::string& s) { midgard::skill_builds_ui(0, sd, s.c_str()); };
		auto has = [](const std::string& text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
		sk("1 list");
		check("skillbuild: lista vazia", has("ok|{\"active\":0,\"b\":[]}"));
		sk("2 begin");
		sk("3 part 4257.0.UmFqYWRh.QW9F.~.5334:10,5330:5.5330:5,5334:10");
		sk("4 save 0");
		const std::string saved = midgard::ui_last_reply;
		const std::string id = saved.rfind("ok|", 0) == 0 ? saved.substr(3) : "0";
		sk("5 list");
		check("skillbuild: gravada e lida (nome, etiqueta, alvo, passos)", id != "0" && has("\"UmFqYWRh\",\"QW9F\",\"~\",\"5334:10,5330:5\",\"5330:5,5334:10\"") && has("\"voce\""));
		sk("6 rename " + id + " Tm92bw");
		sk("7 clone " + id + " Q29waWE");
		const bool cloned = has("ok|");
		sk("8 auto " + id + " 1");
		sk("9 active " + id);
		sk("10 list");
		check("skillbuild: renomear, clonar, aplicar sozinho e carregada", cloned && has("\"Tm92bw\"") && has("\"Q29waWE\"") && has("\"active\":" + id) && has("[" + id + ",4257,\"voce\",1,"));
		sk("11 begin");
		sk("12 part 4257.0.bad name.~.~.1:1.~");
		sk("13 save 0");
		const bool bad = has("err|");
		sk("14 begin");
		sk("15 part 999999:1");
		sk("16 apply");
		const bool unknown = has("err|");
		sd->status.skill[skill_get_index(NV_BASIC)].lv = 9;
		sk("17 begin");
		sk("18 part 1:0");
		sk("19 apply");
		sd->status.skill[skill_get_index(NV_BASIC)].lv = 0;
		check("skillbuild: recusas (texto inválido, skill desconhecida, Basic Skill)", bad && unknown && has("não pode perder pontos"));
		mkdir("/tmp/skillbuilds", 0777);
		{ std::ofstream f("/tmp/skillbuilds/selftest.txt"); f << "put 2000001 0 4257 1 Q2xhdWRl ~ ~ 5334:1 ~\ndel 2000001 " << id << "\nput 2000001 0 4257 1 ~ ~ ~ 1:1 ~\n"; }
		midgard::skill_builds_inbox();
		std::ifstream res("/tmp/skillbuilds/selftest.res");
		const std::string r((std::istreambuf_iterator<char>(res)), std::istreambuf_iterator<char>());
		sk("20 list");
		check("skillbuild: caixa de entrada do Claude (gravar, apagar, recusar)", r.rfind("ok ", 0) == 0 && r.find("\nok " + id + "\nerr ") != std::string::npos
			&& has("\"claude\",1,") && !has("\"Tm92bw\""));
		std::remove("/tmp/skillbuilds/selftest.res");
		sk("21 active 0");
	}
	{   // Filtro de Loot (épico 48): regras da conta, transições, carta e proteção por raridade de afixo
		auto lf = [](const std::string& line) { midgard::lootf_ui(0, sd, line.c_str()); };
		auto has = [](const char* text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
		const int16 m = map_mapname2mapid("prontera");
		item it{};
		it.nameid = 909;
		it.amount = 1;
		lf("1 set 909 prontera never");
		const bool never = has("\"g\":[909]") && midgard::lootf_blocks(sd, it, m);
		lf("2 set 909 prontera take");
		const bool allow = has("[\"prontera\",[[909,3]]]") && !midgard::lootf_blocks(sd, it, m);
		lf("3 set 909 prontera here");
		const bool here = has("\"g\":[]") && has("[\"prontera\",[[909,2]]]") && midgard::lootf_blocks(sd, it, m);
		check("lootfiltro: nunca, liberado aqui e só neste mapa", m >= 0 && never && allow && here);
		int32 opt = 0;
		for (const auto& t : midgard::AFFIX_TIERS)
			if (t.tier >= 2) { opt = t.id; break; }
		it.option[0].id = static_cast<int16>(opt);
		it.option[0].value = 1;
		lf("4 opt tier 2");
		const bool tier_on = !midgard::lootf_blocks(sd, it, m);
		lf("5 opt tier 0");
		const bool tier_off = midgard::lootf_blocks(sd, it, m);
		check("lootfiltro: afixo a partir da raridade passa", opt > 0 && tier_on && tier_off);
		{   // #1325: "Nunca, mesmo com afixo"
			lf("20 opt tier 2");
			lf("21 set 909 prontera hard");
			const bool hard = has("\"g\":[909],\"h\":[909],\"m\":[]") && midgard::lootf_blocks(sd, it, m);
			lf("22 set 909 prontera never");
			const bool kept = has("\"h\":[909]") && midgard::lootf_blocks(sd, it, m);
			midgard::lootf_final();   // relê do banco
			lf("23 get");
			const bool saved = has("\"g\":[909],\"h\":[909]") && midgard::lootf_blocks(sd, it, m);
			lf("24 set 909 prontera take");
			const bool exc = has("\"h\":[909]") && has("[\"prontera\",[[909,3]]]") && !midgard::lootf_blocks(sd, it, m);
			lf("25 set 909 prontera soft");
			const bool soft = has("\"g\":[909],\"h\":[]") && has("[[909,3]]");
			lf("26 set 909 prontera never");
			const bool normal = has("\"h\":[]") && !midgard::lootf_blocks(sd, it, m);   // volta a valer a raridade
			lf("27 set 909 prontera hard");
			lf("28 set 909 prontera here");
			const bool cleared = has("\"g\":[],\"h\":[]") && !midgard::lootf_blocks(sd, it, m);
			lf("29 opt tier 0");
			check("lootfiltro: nunca, mesmo com afixo (liga, grava, exceção, desliga)", hard && kept && saved && exc && soft && normal && cleared);
		}
		it.option[0].id = 0;
		lf("6 set 4001 prontera never");
		const bool card = has("err|Carta");
		lf("7 on 0");
		const bool off = !midgard::lootf_blocks(sd, it, m);
		lf("8 on 1");
		lf("9 del 909 prontera");
		check("lootfiltro: carta recusada, desligado pega tudo, regra tirada", card && off && has("\"m\":[]") && !midgard::lootf_blocks(sd, it, m));
		lf("10 info 909,4001");
		check("lootfiltro: preço no NPC e tipo", has("[909,") && has(",6]"));
	}
	{   // Cartões de EXP (#1670): o drop do NPC segue o autoloot, o Filtro de Loot e o peso, como o drop normal
		auto lf = [](const std::string& line) { midgard::lootf_ui(0, sd, line.c_str()); };
		const auto quantos = [] {   // cartões base e de classe na mochila
			int32 n = 0;
			for (const item& s : sd->inventory.u.items_inventory)
				if ((s.nameid >= 50051 && s.nameid <= 50070) || (s.nameid >= 50101 && s.nameid <= 50119))
					n += s.amount;
			return n;
		};
		static int32 chao;
		const auto no_chao = [] {
			chao = 0;
			map_foreachinmap([](block_list* bl, va_list) -> int32 {
				const auto* f = static_cast<flooritem_data*>(bl);
				if ((f->item.nameid >= 50051 && f->item.nameid <= 50070) || (f->item.nameid >= 50101 && f->item.nameid <= 50119))
					++chao;
				return 0;
			}, sd->m, BL_ITEM);
			return chao;
		};
		const int16 m0 = sd->m, x0 = sd->x, y0 = sd->y;
		const auto auto0 = sd->state.autoloot;
		const int32 peso0 = sd->max_weight, rid0 = sd->killedrid, gid0 = sd->killedgid;
		const auto idle0 = sd->idletime;
		sd->m = map_mapname2mapid("prontera");
		sd->x = 156;
		sd->y = 180;
		sd->max_weight = 2000000000;
		sd->idletime = last_tick;
		sd->killedrid = 1002;   // Poring: cartão Nv 1
		mob_data* md = mob_once_spawn_sub(sd, sd->m, 156, 185, "Poring", 1002, "", SZ_SMALL, AI_NONE);
		if (md != nullptr)
			mob_spawn(md);
		sd->killedgid = md != nullptr ? md->id : 0;
		midgard::set_config_int("expcard", "chance_1", 100000, "teste");
		map_addiddb(sd);
		const auto abate = [] { npc_event(sd, "expcard_ctrl::OnNPCKillEvent", 0); };
		int32 tem = quantos(), piso = no_chao();
		sd->state.autoloot = 10000;
		abate();
		const bool ligado = quantos() == tem + 1 && no_chao() == piso;
		check("expcard: com autoloot o cartão entra na mochila", ligado);
		tem = quantos();
		sd->state.autoloot = 0;
		abate();
		check("expcard: sem autoloot cai no chão", quantos() == tem && no_chao() == piso + 1);
		sd->state.autoloot = 10000;
		sd->max_weight = 0;
		abate();
		check("expcard: com peso demais cai no chão", quantos() == tem && no_chao() == piso + 2);
		sd->max_weight = 2000000000;
		sd->state.autoloot = 500;   // @autoloot 5%: a chance do cartão (100%) é maior, então não pega
		abate();
		check("expcard: respeita o limite de chance do autoloot", quantos() == tem && no_chao() == piso + 3);
		sd->state.autoloot = 10000;
		lf("1 set 50051 prontera never");
		lf("2 set 50061 prontera never");
		abate();
		check("expcard: o Filtro de Loot tira o cartão", md != nullptr && quantos() == tem && no_chao() == piso + 3);
		lf("3 set 50051 prontera take");
		lf("4 set 50061 prontera take");
		lf("5 del 50051 prontera");
		lf("6 del 50061 prontera");
		map_deliddb(sd);
		midgard::set_config_int("expcard", "chance_1", 4000, "teste");
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const t_itemid id = sd->inventory.u.items_inventory[i].nameid;
			if (id >= 50051 && id <= 50119)
				pc_delitem(sd, i, sd->inventory.u.items_inventory[i].amount, 0, 0, LOG_TYPE_SCRIPT);
		}
		if (md != nullptr)
			unit_free(md, CLR_OUTSIGHT);
		sd->m = m0;
		sd->x = x0;
		sd->y = y0;
		sd->state.autoloot = auto0;
		sd->max_weight = peso0;
		sd->killedrid = rid0;
		sd->killedgid = gid0;
		sd->idletime = idle0;
	}
	{   // Editor de itens (#928): ficha, salvar com View ao vivo, histórico, desfazer, voltar ao original e só GM
		auto ie = [](const std::string& line) { midgard::itemedit_ui(0, sd, line.c_str()); };
		auto has = [](const char* text) { return midgard::ui_last_reply.find(text) != std::string::npos; };
		const auto group = sd->group;
		sd->group = player_group_db.find(99);
		const uint32 look0 = itemdb_search(2220)->look;   // Hat
		ie("1 get 2220");
		const bool get = has("\"aegis\":\"Hat\"") && has("\"ed\":{}");
		ie("2 set 2220 n=Chap%C3%A9u%20novo d=Linha%201%0ALinha%202 w=17");
		const bool set = has("\"n\":\"Chap%C3%A9u%20novo\"") && has("\"w\":17") && itemdb_search(2220)->look == 17
			&& has(("\"look0\":" + std::to_string(look0)).c_str());
		ie("3 set 2220 n=a'b");
		const bool bad = has("err|Valor");
		ie("4 since 0");
		const bool since = has("[2220,{\"n\":");
		ie("5 hist 2220");
		const bool hist = has("\"d\":[[");
		ie("6 undo 2220");
		const bool undo = has("\"ed\":{}") && itemdb_search(2220)->look == look0;
		ie("7 set 2220 w=18 i=ro_2220_ab12");
		ie("8 reset 2220");
		const bool reset = has("\"ed\":{}") && itemdb_search(2220)->look == look0;
		check("itemedit: ficha, salvar com View, recusa, since, histórico, desfazer e original", get && set && bad && since && hist && undo && reset);
		// #983: excluir versão do histórico; a do original (sem campos) fica
		ie("81 hist 2220");
		const std::string hl = midgard::ui_last_reply;
		// linhas: [hid,versão,"data","autor",{campos}]; devolve o hid da 1ª linha com campos vazios (original) ou não
		auto hid_of = [&](bool want_empty) {
			size_t p = hl.find("\"d\":[[");
			if (p == std::string::npos) return std::string();
			for (p += 5; p < hl.size() && hl[p] == '[';) {
				const size_t end = hl.find("}]", p);
				if (end == std::string::npos) break;
				const std::string row = hl.substr(p, end - p + 2);
				if ((row.find(",{}]") != std::string::npos) == want_empty) return row.substr(1, row.find(',') - 1);
				p = end + 3;
			}
			return std::string();
		};
		const std::string orig = hid_of(true), edited = hid_of(false);
		ie("82 histdel 2220 " + orig);
		const bool keep = has("err|A versão do original");
		ie("83 histdel 2220 " + edited);
		const bool gone = has("\"aegis\"");
		check("itemedit: exclui versão do histórico, a do original fica", !orig.empty() && !edited.empty() && keep && gone);
		// #934: scripts ao vivo. Texto original guardado, validar sem gravar, erro com linha, aplicar e voltar ao compilado original.
		script_code* const s0 = itemdb_search(2220)->script;
		ie("84 get 2220");
		const bool src = has("\"src\":{\"s\":\"") && has("\"cb\":[");
		ie("85 check s=bonus%20bStr%2C2%3B e=");
		const bool chk_ok = has("\"e\":[]");
		ie("86 check s=bonus%20bStr%2C2%3B%0Abonus%20bAgi%202");
		const bool chk_bad = has("[\"s\",2,");
		ie("87 set 2220 s=bonus%20bStr%2C2%0Abonus");
		const bool set_bad = has("err|Script, linha") && itemdb_search(2220)->script == s0;
		ie("88 set 2220 s=bonus%20bStr%2C5%3B u=");
		const bool set_ok = has("\"s\":\"bonus%20bStr%2C5%3B\"") && itemdb_search(2220)->script != s0 && itemdb_search(2220)->script != nullptr
			&& itemdb_search(2220)->unequip_script == nullptr;
		ie("89 uses bStr");
		const bool uses = has("\"n\":") && has("2220");
		ie("90 src 2220");
		const bool other = has("\"ed\":{\"s\":");
		ie("91 reset 2220");
		const bool back = itemdb_search(2220)->script == s0;
		check("itemedit: scripts (texto original, validar, erro com linha, aplicar, uses, src, voltar)",
			src && chk_ok && chk_bad && set_bad && set_ok && uses && other && back);
		// #936: dados do item_db ao vivo (peso, slots, quem equipa), recusa de campo inválido e volta ao original
		const uint32 w0 = itemdb_search(2220)->weight;
		const uint16 sl0 = itemdb_search(2220)->slots;
		ie("92 set 2220 x=w.123_sl.2_j0.-1");
		const bool d_ok = has("\"x\":\"w.123_sl.2_j0.-1\"") && has("\"dt\":{") && has(("\"w\":" + std::to_string(w0)).c_str())
			&& itemdb_search(2220)->weight == 123 && itemdb_search(2220)->slots == 2 && itemdb_search(2220)->class_base[0] == UINT64_MAX;
		ie("93 set 2220 x=zz.1");
		const bool d_bad = has("err|Dados");
		ie("94 set 2220 x=sl.99");
		const bool d_range = has("err|Dados") && itemdb_search(2220)->slots == 2;
		ie("95 reset 2220");
		const bool d_back = itemdb_search(2220)->weight == w0 && itemdb_search(2220)->slots == sl0;
		check("itemedit: dados do item_db (aplicar, recusar, voltar)", d_ok && d_bad && d_range && d_back);
		{	// Tipo da carta (#1699): 4001 Poring Card (normal, de monstro), 59717 Hadrian Card (só do baú, MVP no cartas_mvp.hpp)
			const bool c_base = midgard::album_tier(4001) == 1 && midgard::itemedit_card_type(4001) == 0 && midgard::itemedit_card_type(59717) == 3 && midgard::itemedit_card_type(59719) == 3 && midgard::itemedit_card_type(59970) == 3
				&& (midgard::album_source(59717) == -1 || midgard::album_tier(59717) == 3)
				&& midgard::album_tier(4480) == 3 && midgard::album_tier(4590) == 3 && midgard::album_tier(4547) == 1;   // selada e caveira com selo; sem selo fica normal
			ie("95 set 4001 x=ct.3");
			const bool c_set = has("\"x\":\"ct.3\"") && has("\"tier\":3") && midgard::album_tier(4001) == 3;
			midgard::itemedit_reapply();   // @reloaditemdb: o editado não pode virar o original
			const bool c_reload = midgard::album_tier(4001) == 3 && (ie("96 get 4001"), has("\"tier\":3"));
			ie("97 set 4001 x=ct.4");
			const bool c_bad = has("err|");
			ie("98 reset 4001");
			const bool c_back = has("\"tier\":1") && midgard::album_tier(4001) == 1 && midgard::itemedit_card_type(4001) == 0;
			check("itemedit: Tipo da carta (aplicar no Álbum, recarregar, recusar, voltar)", c_base && c_set && c_reload && c_bad && c_back);
		}
		// #938: combos. Lista, criar (liga nas peças), recusar peça inexistente e script com erro, editar um nativo e voltar.
		auto combos_of = [](t_itemid id) { return itemdb_search(id)->combos.size(); };
		const size_t c0 = combos_of(2220);
		ie("96 combos");
		const bool c_list = has("\"d\":[[");
		ie("97 comboset 0 n=Teste p=2220,2104 s=bonus%20bStr%2C3%3B");
		const bool c_new = has("\"gid\":1000") && combos_of(2220) == c0 + 1;
		const std::string made = midgard::ui_last_reply;
		const size_t gp = made.find("\"gid\":");
		const std::string gid = gp == std::string::npos ? "0" : made.substr(gp + 6, made.find(',', gp) - gp - 6);
		ie("98 comboset " + gid + " p=2220,99999999");
		const bool c_bad = has("err|O item");
		ie("99 comboset " + gid + " s=bonus%20bStr");
		const bool c_badscript = has("err|Script do combo, linha");
		ie("100 combodel " + gid);
		const bool c_gone = has("\"gid\":0") && combos_of(2220) == c0;
		// nativo: o 1º conjunto da lista; editar o script troca os combos das peças e combodel devolve os originais
		ie("101 combos");
		const std::string lst = midgard::ui_last_reply;
		const size_t a = lst.find("[[");
		const std::string first = a == std::string::npos ? "0" : lst.substr(a + 2, lst.find(',', a) - a - 2);
		const uint16 nid = static_cast<uint16>(std::atoi(first.c_str()));
		const auto native = itemdb_combo.find(nid);
		const t_itemid piece = native != nullptr ? native->nameid.front() : 0;
		auto linked = [&](uint16 id) { for (const auto& c : itemdb_search(piece)->combos) if (c->id == id) return true; return false; };
		ie("102 comboset " + first + " s=bonus%20bLuk%2C1%3B");
		const bool c_edit = native != nullptr && !linked(nid) && has("\"f\":1");
		ie("103 combodel " + first);
		const bool c_back = native != nullptr && linked(nid) && has("\"f\":0");
		check("itemedit: combos (lista, criar, recusar, apagar, editar nativo e voltar)", c_list && c_new && c_bad && c_badscript && c_gone && c_edit && c_back);
		// #940: itens criados (rascunho, criar, desativar com cópias, excluir sem cópias, reload)
		ie("110 novo costume 0 n=Elmo%20do%20Drag%C3%A3o i=abc");
		const bool n_new = has("\"id\":2912345") && has("\"st\":0") && has("\"k\":\"costume\"") && item_db.find(2912345) == nullptr;
		ie("111 rasc 2912345 x=w.70_sl.1 s=bonus%20bStr");
		ie("112 criar 2912345");
		const bool n_badscript = has("err|Script, linha") && item_db.find(2912345) == nullptr;
		ie("113 rasc 2912345 s=bonus%20bStr%2C2%3B ae=Hat");
		const bool n_dup = has("err|J");
		ie("114 rasc 2912345 s=bonus%20bStr%2C2%3B");
		ie("115 criar 2912345");
		auto nd = item_db.find(2912345);
		const bool n_made = nd != nullptr && nd->weight == 70 && nd->slots == 1 && nd->type == IT_ARMOR && nd->script != nullptr && has("\"st\":1")
			&& item_db.search_aegisname("Elmo_do_Drago") == nd;
		ie("116 since 0");
		const bool n_since = has("[2912345,{") && has("\"z\":1,\"k\":\"t.4_");
		ie("117 reset 2912345");
		const bool n_reset = has("err|Item criado");
		check("itemedit: criar item (rascunho, script com erro, nome repetido, criar, since, reset recusado)", n_new && n_badscript && n_dup && n_made && n_since && n_reset);
		// cópia de item do jogo: traz os scripts como campo e não divide o compilado; cópia de criado parte do mesmo modelo
		ie("118 novo - 2220 n=Copia");
		const bool cp_kind = has("\"base\":2220") && has("\"k\":\"armadura\"");
		ie("119 criar 2912346");
		auto cd = item_db.find(2912346);
		const bool cp_ok = cd != nullptr && cd->def == itemdb_search(2220)->def && cd->look == itemdb_search(2220)->look
			&& (cd->script == nullptr || cd->script != itemdb_search(2220)->script);
		ie("120 novo - 2912345 n=Copia2");
		const bool cp_new = has("\"base\":0") && has("\"k\":\"costume\"") && has("\"x\":\"w.70_sl.1\"");
		ie("121 rascdel 2912347");
		const bool cp_del = has("\"del\":1");
		check("itemedit: copiar item do jogo e item criado, descartar rascunho", cp_kind && cp_ok && cp_new && cp_del);
		// uma cópia na mochila (como carta de outro item), uma na Kafra 2 e uma anunciada no Mercado
		auto sql = [](const char* q) { if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q)) Sql_ShowDebug(mmysql_handle); };
		sql("INSERT INTO `inventory` (`char_id`,`nameid`,`amount`,`card0`) VALUES (999999,1201,1,2912345)");
		sql("INSERT INTO `storage` (`account_id`,`nameid`,`amount`) VALUES (999999,2912345,3)");
		sql("REPLACE INTO `mod_store` (`mod_name`,`scope`,`owner`,`path`,`kind`,`num`,`str`) VALUES ('mercado-central',0,0,'a.99','s',0,'7|Fulano|2912345:1:500:0|0'),"
			"('mercado-central',0,0,'a.98','s',0,'7|Fulano|12912345:1:500:0|0')");
		ie("122 excluir 2912345");
		const bool x_off = has("\"st\":2") && has("\"copias\":[[\"Kafra\",1],[\"Mercado\",1],[\"mochila\",1]]") && item_db.find(2912345) != nullptr;
		sql("DELETE FROM `inventory` WHERE `char_id` = 999999");
		sql("DELETE FROM `storage` WHERE `account_id` = 999999");
		sql("DELETE FROM `mod_store` WHERE `path` IN ('a.98','a.99')");
		ie("123 reativar 2912345");
		const bool x_on = has("\"st\":1");
		ie("124 excluir 2220");
		const bool x_game = has("err|S") && item_db.find(2220) != nullptr;
		nd = nullptr;
		itemdb_reload();
		midgard::itemedit_reapply();
		nd = item_db.find(2912345);
		const bool x_reload = nd != nullptr && nd->weight == 70 && nd->script != nullptr && item_db.find(2912346) != nullptr;
		nd = nullptr;
		cd = nullptr;
		ie("125 excluir 2912345");
		const bool x_del = has("\"del\":1") && item_db.find(2912345) == nullptr && item_db.search_aegisname("Elmo_do_Drago") == nullptr;
		ie("126 since 0");
		const bool x_since = has("[2912345,{\"z\":3}]");
		ie("127 novo etc 0 n=Outro");
		const bool x_id = has("\"id\":2912347");
		ShowInfo("MGT excluir: %d%d%d%d%d%d%d\n", x_off, x_on, x_game, x_reload, x_del, x_since, x_id);
		check("itemedit: excluir (com cópia desativa, item do jogo nunca, reload, sem cópia apaga, ID não volta)",
			x_off && x_on && x_game && x_reload && x_del && x_since && x_id);
		{   // botão "Pegar um": item do jogo entra na mochila; rascunho não
			auto have = [](t_itemid id) { int32 n = 0; for (const auto& i : sd->inventory.u.items_inventory) if (i.nameid == id) n += i.amount; return n; };
			const int32 n0 = have(501);
			ie("130 dar 501");
			const bool g_ok = has("ok|") && have(501) == n0 + 1;
			ie("131 dar 2912347");
			const bool g_draft = has("err|Este item ainda");
			ie("132 dar 99999999");
			check("itemedit: pegar um (item do jogo, rascunho e inexistente recusados)", g_ok && g_draft && has("err|Item"));
		}
		{   // #941: desenho próprio (View a partir de 9123, trocar o arquivo, histórico com o arquivo, o que está em uso)
			const uint32 l0 = itemdb_search(2220)->look;
			ie("140 set 2220 sp=h.ro_2220_0000000a.0 n=Pr%C3%B3prio");
			const bool v_new = has("\"vw\":[9123,\"h\",\"ro_2220_0000000a\",1,\"a\"]") && itemdb_search(2220)->look == 9123 && has("\"n\":\"Pr%C3%B3prio\"");
			ie("141 set 2220 sp=h.ro_2220_0000000b.9123");
			const bool v_swap = has("\"vw\":[9123,\"h\",\"ro_2220_0000000b\",1,\"a\"]") && itemdb_search(2220)->look == 9123;
			ie("142 hist 2220");
			const bool v_hist = has("\"f\":\"ro_2220_0000000a\"");
			ie("143 usados 2220");
			const bool v_use = has("\"m\":[\"ro_2220_0000000a\",\"ro_2220_0000000b\"]");
			ie("144 undo 2220");
			const bool v_undo = has("\"ro_2220_0000000a\",1,\"a\"]") && itemdb_search(2220)->look == 9123;
			ie("145 usados 2220");
			const bool v_free = has("\"m\":[\"ro_2220_0000000a\"]");
			ie("146 since 0");
			const bool v_since = has("\"vw\":[[9123,\"h\",\"ro_2220_0000000a\",\"a\"]]");
			ie("147 set 2220 sp=r.ro_2220_0000000c.9123");
			const bool v_kind = has("err|O View 9123");
			ie("148 set 2220 sp=h.ro_2220_0000000c.17");
			const bool v_game = has("err|O View 17");
			ie("149 set 2220 sp=h.../x.0");
			const bool v_name = has("err|Desenho");
			ie("150 set 501 sp=r.ro_501_0000000d.0");
			const bool v_next = has("\"vw\":[9124,\"r\",\"ro_501_0000000d\",1,\"a\"]");
			ie("151 rasc 2912347 sp=h.ro_2912347_0000000e.9123 w=5");
			const bool v_draft = has("\"vw\":[9123,\"h\",\"ro_2912347_0000000e\",2,\"a\"]") && has("\"w\":9123");
			ie("152 reset 2220");
			const bool v_reset = itemdb_search(2220)->look == l0;
			ie("153 hist 2220");
			const std::string hv = midgard::ui_last_reply;
			const size_t hp = hv.find("\"d\":[[");
			ie("154 restore 2220 " + (hp == std::string::npos ? std::string("0") : hv.substr(hp + 6, hv.find(',', hp) - hp - 6)));
			const bool v_restore = has("\"vw\":[9123,\"h\",\"ro_2912347_0000000e\",2,\"a\"]") && itemdb_search(2220)->look == 9123;
			midgard::itemedit_final();
			itemdb_reload();   // como no boot: o item_db volta com os originais antes do init
			midgard::itemedit_init();
			ie("155 get 2220");
			const bool v_boot = has("\"vw\":[9123,") && itemdb_search(2220)->look == 9123;
			// camada (schema v39): só ela muda, o arquivo novo mantém, desfazer volta, valor errado é recusado, fica no banco
			ie("158 set 2220 sp=h.ro_2912347_0000000e.9123.f");
			const bool c_set = has("\"ro_2912347_0000000e\",2,\"f\"]");
			ie("159 set 2220 sp=h.ro_2220_0000000f.9123");
			const bool c_keep = has("\"ro_2220_0000000f\",2,\"f\"]");
			ie("160 hist 2220");
			const bool c_hist = has("\"f\":\"ro_2912347_0000000e\",\"fc\":\"f\"}");
			ie("161 set 2220 sp=h.ro_2220_0000000f.9123.t");
			ie("162 undo 2220");
			const bool c_undo = has("\"ro_2220_0000000f\",2,\"f\"]");
			ie("163 set 2220 sp=h.ro_2220_0000000f.9123.x");
			const bool c_bad = has("err|Desenho");
			midgard::itemedit_final();
			itemdb_reload();
			midgard::itemedit_init();
			ie("164 since 0");
			const bool c_boot = has("[9123,\"h\",\"ro_2220_0000000f\",\"f\"]");
			ShowInfo("MGT camada: %d%d%d%d%d%d\n", c_set, c_keep, c_hist, c_undo, c_bad, c_boot);
			check("itemedit: camada do desenho próprio (mudar, manter na troca, histórico, desfazer, recusa, boot)", c_set && c_keep && c_hist && c_undo && c_bad && c_boot);
			ie("156 reset 2220");
			ie("157 reset 501");
			ShowInfo("MGT sprite: %d%d%d%d%d%d%d%d%d%d%d%d%d%d%d\n", v_new, v_swap, v_hist, v_use, v_undo, v_free, v_since, v_kind, v_game, v_name, v_next, v_draft, v_reset, v_restore, v_boot);
			check("itemedit: desenho próprio (View novo, trocar arquivo, histórico, desfazer, em uso, since, boot)", v_new && v_swap && v_hist && v_use && v_undo && v_free
				&& v_since && v_reset && v_restore && v_boot);
			check("itemedit: desenho próprio recusa peça errada, View do jogo e nome inválido; capa e rascunho", v_kind && v_game && v_name && v_next && v_draft);
			// #1044: desenho próprio de arma e escudo: View novo, peça guardada, troca só pela mesma peça, desfazer
			ie("701 set 1201 sp=a.ro_1201_0a1b2c3d.0.a");
			const bool g_new = has(",\"a\",\"ro_1201_0a1b2c3d\",1,") && itemdb_search(1201)->look >= 9123;
			const std::string g_view = std::to_string(itemdb_search(1201)->look);
			ie("702 set 2101 sp=e.ro_2101_0a1b2c3d." + g_view + ".a");
			const bool g_bad = has("é de arma");
			ie("703 set 2101 sp=e.ro_2101_0a1b2c3d.0.a");
			const bool g_shield = has(",\"e\",\"ro_2101_0a1b2c3d\",1,");
			ie("704 set 1201 sp=x.ro_1201_0a1b2c3d.0.a");
			const bool g_kind = has("err|Desenho inválido");
			ie("705 since 0");
			const bool g_since = has((g_view + ",\"a\",\"ro_1201_0a1b2c3d\"").c_str());
			midgard::itemedit_final();
			itemdb_reload();   // como no boot
			midgard::itemedit_init();
			ie("706 get 1201");
			const bool g_keep = has(",\"a\",\"ro_1201_0a1b2c3d\",1,");
			ie("707 reset 1201");
			const bool g_back = has("\"ed\":{}") && itemdb_search(1201)->look < 9000;
			ie("708 reset 2101");
			check("itemedit: desenho próprio de arma e escudo", g_new && g_bad && g_shield && g_kind && g_since && g_keep && g_back);
		}
		{   // #942: onde cai (drops ao vivo): criar, prêmio de MVP, mudar, tirar, voltar, histórico, desfazer, reload, desativado, excluir
			auto find = [](uint32 mob, bool mvp, t_itemid id) -> std::shared_ptr<s_mob_drop> {
				const auto db = mob_db.find(mob);
				if (db != nullptr)
					for (const auto& d : mvp ? db->mvpitem : db->dropitem)
						if (d != nullptr && d->nameid == id)
							return d;
				return nullptr;
			};
			auto rate = [&](uint32 mob, bool mvp, t_itemid id) { const auto d = find(mob, mvp, id); return d != nullptr ? static_cast<int32>(d->rate) : -1; };
			const int32 j0 = rate(1002, false, 909);   // Jellopy do Poring
			const size_t len0 = mob_db.find(1002)->dropitem.size();
			const t_itemid first0 = mob_db.find(1002)->dropitem.front()->nameid;
			ie("200 monstros");
			const bool m_list = has("[1002,\"Poring\",1,") && has("[1039,\"Baphomet\",") && has("\"prt_fild08\"");
			ie("201 set 2912346 dr=1002.n.20.0_1039.m.500.1");
			const bool m_new = rate(1002, false, 2912346) == 20 && rate(1039, true, 2912346) == 500 && has("\"dr\":\"1002.n.20.0_1039.m.500.1\"") && has("\"ds\":[]")
				&& has("\"dh\":1") && itemdb_search(2912346)->maxchance == 51 && itemdb_search(2912346)->mob[0].id == 1002;
			ie("202 set 2912346 dr=1002.m.500.0");
			const bool e_mvp = has("err|Prêmio de MVP");
			ie("203 set 2912346 dr=1002.n.10001.0");
			const bool e_rate = has("err|A chance");
			ie("204 set 2912346 dr=99999.n.10.0");
			const bool e_mob = has("err|O monstro 99999");
			ie("205 set 2912346 dr=1002.n.10");
			const bool e_txt = has("err|Lista") && rate(1002, false, 2912346) == 20;
			ShowInfo("MGT drops criar: %d%d%d%d%d%d\n", m_list, m_new, e_mvp, e_rate, e_mob, e_txt);
			check("mobedit: criar drop e prêmio de MVP, recusas, lista de monstros", m_list && m_new && e_mvp && e_rate && e_mob && e_txt);
			// drop do jogo: mudar (com proteção), a ficha guarda o original, tirar, igual ao do jogo não é edição, voltar no mesmo lugar
			ie("206 set 909 dr=1002.n.1234.1");
			const auto jd = find(1002, false, 909);
			const bool n_edit = jd != nullptr && jd->rate == 1234 && jd->steal_protected && has("\"dr\":\"1002.n.1234.1\"")
				&& has(("[1002,0," + std::to_string(j0) + ",0,1]").c_str());
			ie("207 set 909 n=Geleia dr=1002.n.0.0");
			const bool n_out = rate(1002, false, 909) == -1 && has("\"n\":\"Geleia\"") && mob_db.find(1002)->dropitem.size() == len0 && has("\"dh\":2");   // -1 Jellopy, +1 o criado
			ie("208 hist 909");
			const bool n_hist = has("\"dr\":[[") && has("[[1002,0,1234,1,0,0]]") && has("[[1002,0,-1,0,1234,1]]");
			ie("209 undo 909");   // ficha e drops do mesmo salvamento voltam juntos
			const bool n_undo = rate(1002, false, 909) == 1234 && has("\"ed\":{}") && has("\"dh\":1");
			ie("210 set 909 n=Geleia");
			ie("211 undo 909");   // o último foi só a ficha: os drops ficam
			const bool n_undo2 = rate(1002, false, 909) == 1234 && has("\"ed\":{}");
			ie("212 undo 909");
			const bool n_undo3 = rate(1002, false, 909) == j0 && has("\"dr\":\"\"") && has("\"dh\":0");
			ie("213 undo 909");
			const bool n_none = has("\"ed\":{}") || has("err|Nada");
			ie(("214 set 909 dr=1002.n." + std::to_string(j0) + ".0").c_str());
			const bool n_same = has("\"dr\":\"\"") && has("\"dh\":0");
			ie("215 set 909 dr=1002.n.0.0");
			ie("216 set 909 dr=1002.n.50.0");
			ie("217 hist 909");
			const std::string dh = midgard::ui_last_reply;
			const size_t p1 = dh.find("\"dr\":[["), p2 = p1 == std::string::npos ? p1 : dh.find("]],[", p1);
			ie("218 drestore 909 " + (p2 == std::string::npos ? std::string("0") : dh.substr(p2 + 4, dh.find(',', p2 + 4) - p2 - 4)));
			const bool n_rest = rate(1002, false, 909) == j0 && has("\"dh\":3");
			ie("219 set 909 dr=1002.n.77.0");
			ie("220 reset 909");
			const bool n_reset = rate(1002, false, 909) == j0 && has("\"dr\":\"\"") && mob_db.find(1002)->dropitem.front()->nameid == first0;
			ShowInfo("MGT drops do jogo: %d%d%d%d%d%d%d%d%d%d\n", n_edit, n_out, n_hist, n_undo, n_undo2, n_undo3, n_none, n_same, n_rest, n_reset);
			check("mobedit: mudar e tirar drop do jogo, histórico, desfazer, voltar a uma versão e ao original",
				n_edit && n_out && n_hist && n_undo && n_undo2 && n_undo3 && n_none && n_same && n_rest && n_reset);
			// Álbum (DEC-40): carta de MVP posta num monstro comum continua com o tier dela, e a origem passa a ser um mapa
			const int32 t0 = midgard::album_tier(4147);
			ie("221 set 4147 dr=1002.n.10.0");
			const bool a_tier = t0 == 3 && midgard::album_tier(4147) == 3 && (midgard::album_source(4147) & midgard::ALBUM_MAP) != 0 && rate(1002, false, 4147) == 10;
			midgard::album_chefes_changed();
			check("mobedit: tier da carta no Álbum não muda com drop editado", a_tier && midgard::album_tier(4147) == 3);
			// recarregar o mob_db (taxas mudadas no jogo) e reiniciar
			ie("222 set 909 dr=1002.n.1234.0");
			const int32 r0 = battle_config.item_rate_common;
			battle_config.item_rate_common = r0 * 2;
			mob_reload();
			const bool r_reload = rate(1002, false, 909) == 1234 && rate(1002, false, 2912346) == 20 && rate(1039, true, 2912346) == 500 && rate(1002, false, 4147) == 10;
			battle_config.item_rate_common = r0;
			mob_reload();
			itemdb_reload();
			midgard::itemedit_reapply();
			const bool r_items = rate(1002, false, 2912346) == 20 && itemdb_search(2912346)->mob[0].id == 1002;
			midgard::mobedit_final();
			midgard::itemedit_final();
			mob_reload();
			const bool r_off = rate(1002, false, 909) == j0;
			midgard::itemedit_init();
			midgard::mobedit_init();
			const bool r_boot = rate(1002, false, 909) == 1234 && rate(1002, false, 2912346) == 20;
			ie("223 since 0");
			const bool r_since = has("\"gm\":1,\"dd\":[909,4147,2912346]");
			ShowInfo("MGT drops reload: %d%d%d%d%d\n", r_reload, r_items, r_off, r_boot, r_since);
			check("mobedit: de pé depois do mob_reload com outra taxa, do itemdb_reload e do reinício", r_reload && r_items && r_off && r_boot && r_since);
			// item criado: desativado não cai, reativado volta, excluído some do banco
			ie("224 desativar 2912346");
			const bool d_off = rate(1002, false, 2912346) == -1 && rate(1039, true, 2912346) == -1 && has("\"dr\":\"1002.n.20.0_1039.m.500.1\"");
			mob_reload();
			const bool d_off2 = rate(1002, false, 2912346) == -1;
			ie("225 reativar 2912346");
			const bool d_on = rate(1002, false, 2912346) == 20 && rate(1039, true, 2912346) == 500;
			ie("226 excluir 2912346");
			const bool d_del = has("\"del\":1") && rate(1002, false, 2912346) == -1 && midgard::mobedit_ops(midgard::DROPS_OF_ITEM, 2912346) == 0;
			ShowInfo("MGT drops desativado: %d%d%d%d\n", d_off, d_off2, d_on, d_del);
			check("mobedit: item desativado para de cair, reativado volta, excluído perde os drops", d_off && d_off2 && d_on && d_del);
			// o mesmo cadastro visto do lado do monstro (base do Editor de monstros, #1046)
			using namespace midgard;
			const uint32 op = mobedit_last_op(DROPS_OF_ITEM, 909) + 1000;
			const bool k_read = mobedit_edits(DROPS_OF_MOB, 1002) == "909.n.1234.0_4147.n.10.0" && mobedit_originals(DROPS_OF_MOB, 1002).find("[909,0," + std::to_string(j0) + ",0,1]") != std::string::npos;
			const bool k_set = mobedit_set(DROPS_OF_MOB, 1002, "909.n.0.0_501.n.300.1", op, "x") == 3 && rate(1002, false, 909) == -1 && rate(1002, false, 501) == 300
				&& rate(1002, false, 4147) == -1 && mobedit_edits(DROPS_OF_ITEM, 501) == "1002.n.300.1";
			const bool k_undo = mobedit_undo(DROPS_OF_ITEM, 501) && rate(1002, false, 501) == -1 && rate(1002, false, 909) == -1 && mobedit_undo(DROPS_OF_MOB, 1002)
				&& rate(1002, false, 909) == 1234 && rate(1002, false, 4147) == 10;
			ie("227 reset 909");
			ie("228 reset 4147");
			ShowInfo("MGT drops monstro: %d%d%d\n", k_read, k_set, k_undo);
			check("mobedit: ler, gravar e desfazer pelo lado do monstro", k_read && k_set && k_undo && mobedit_items() == "[]" && rate(1002, false, 909) == j0);

			// equipamento: um item por abate, na chance do drop, parte com afixos (o affix-forge não entrega a 2ª cópia).
			// O NPC é o do mod de verdade (test-schema.sh); mob_dead de verdade, sem jogador: os itens ficam no mob_delayed_drops.
			npc_event_do("AffixForge_Drops::OnInit");
			struct s_kills { int32 none = 0, one = 0, more = 0, affix = 0, bad = 0, ident = 0; };
			auto kills = [&](int32 n, t_itemid id) {
				s_kills out;
				const int16 m = map_mapname2mapid("prt_fild08");
				for (int32 i = 0; i < n; ++i) {
					const int32 gid = mob_once_spawn(nullptr, m, 150, 150, "--ja--", 1002, 1, "", SZ_SMALL, AI_NONE);
					mob_data* md = map_id2md(gid);
					if (md == nullptr)
						continue;
					mob_dead(md, nullptr, 0);
					int32 got = 0;
					if (const auto l = mob_delayed_drops.find(gid); l != mob_delayed_drops.end()) {
						for (const auto& d : l->second->items) {
							if (d->item_data.nameid != id)
								continue;
							++got;
							const item& it = d->item_data;
							out.affix += it.option[0].id != 0;
							out.ident += it.identify != 0;
							const bool weapon = itemdb_type(id) == IT_WEAPON;
							for (int32 a = 0; a < 5; ++a) {
								out.bad += it.option[a].id != 0 && (it.option[a].value < 1 || a == 4 || it.identify != 1);
								const int32 op = it.option[a].id;   // só de arma num chapéu, só de armadura numa arma
								out.bad += weapon ? op == 186 || (op >= 501 && op <= 504) || (op >= 76 && op <= 85) : op == 185 || op == 186 || op == 163 || (op >= 175 && op <= 184);
								for (int32 b = 0; b < a; ++b)
									out.bad += it.option[a].id != 0 && it.option[a].id == it.option[b].id;
							}
						}
						mob_delayed_drops.erase(l);
					}
					++(got == 0 ? out.none : got == 1 ? out.one : out.more);
				}
				return out;
			};
			ie("229 set 2220 dr=1002.n.10000.0");
			const bool x_share = has("\"af\":50");
			const s_kills all = kills(600, 2220);
			ie("230 set 2220 dr=1002.n.5000.0");
			const s_kills half = kills(600, 2220);
			ie("231 set 909 dr=1002.n.10000.0");   // não é equipamento: nunca com afixos
			const bool x_etc = has("\"af\":0");
			const s_kills etc = kills(60, 909);
			ShowInfo("MGT um sorteio: 100%% %d/%d/%d afixos %d ruins %d | 50%% %d/%d/%d afixos %d | etc %d afixos %d | af %d%d\n", all.none, all.one, all.more, all.affix, all.bad,
				half.none, half.one, half.more, half.affix, etc.one, etc.affix, x_share, x_etc);
			check("mobedit: equipamento editado cai um por abate, na chance digitada, metade com afixos", x_share && x_etc && all.one == 600 && all.affix > 230 && all.affix < 370
				&& all.bad == 0 && half.more == 0 && half.one > 230 && half.one < 370 && half.affix > 90 && half.affix < 210 && etc.one == 60 && etc.affix == 0);
			const int32 forge = npc_name2id("AffixForge_Drops")->id, outro = npc_name2id("MidgardTest")->id;
			check("mobedit: affix-forge não vê os equipamentos, só o resto; os outros NPCs veem tudo", mobedit_one_roll(forge, 1002, 2220) && mobedit_one_roll(forge, 1002, 1202)
				&& !mobedit_one_roll(outro, 1002, 1202) && !mobedit_one_roll(forge, 1002, 909));
			{   // drop do jogo, sem edição (Knife do Poring): na chance dele, a 100%, duas vezes na lista e com atributos próprios
				auto pdb = mob_db.find(1002);
				const auto knife = find(1002, false, 1202);
				const int32 k0 = knife->rate;
				const uint16 g0 = knife->randomopt_group;
				const s_kills game = kills(4000, 1202);
				knife->rate = 10000;
				const s_kills sure = kills(600, 1202);
				pdb->dropitem.push_back(std::make_shared<s_mob_drop>(*knife));
				const s_kills rep = kills(600, 1202);
				pdb->dropitem.pop_back();
				for (const auto& [gid, group] : random_option_group)
					if (group != nullptr && !group->slots.empty()) {
						knife->randomopt_group = gid;
						break;
					}
				const bool has_group = knife->randomopt_group != 0;
				const s_kills own = kills(300, 1202);
				knife->randomopt_group = g0;
				knife->rate = k0;
				ShowInfo("MGT drop do jogo: %d em 10000 = %d/%d/%d afixos %d | 100%% %d/%d/%d afixos %d ruins %d | repetido %d/%d/%d afixos %d | próprios %d afixos %d ident %d\n", k0, game.none, game.one,
					game.more, game.affix, sure.none, sure.one, sure.more, sure.affix, sure.bad, rep.none, rep.one, rep.more, rep.affix, own.one, own.affix, own.ident);
				const double mean = 4000 * k0 / 10000.0;
				check("mobedit: equipamento do jogo sem edição cai um por abate, na chance do drop, metade com afixos", k0 > 0 && game.more == 0 && game.one > mean * 0.7 && game.one < mean * 1.3
					&& game.affix > game.one * 0.3 && game.affix < game.one * 0.7 && sure.one == 600 && sure.affix > 230 && sure.affix < 370 && sure.bad == 0 && sure.ident == sure.affix);
				check("mobedit: equipamento repetido na lista cai um só; o que já tem atributos próprios fica com eles", rep.one == 600 && rep.more == 0 && has_group
					&& own.one == 300 && own.affix == 300 && own.ident == 0);
			}
			{   // regra dos afixos (épico 84): costume e shadow não ganham afixo no abate, nem pelo grupo de atributos do rAthena
				ie("234 set 31620 dr=1002.n.10000.0");
				const bool c_share = has("\"af\":0");
				const s_kills cos = kills(300, 31620);
				ie("235 set 24792 dr=1002.n.10000.0");
				const s_kills sha = kills(300, 24792);
				int32 groups = 0, dirty = 0, repeated = 0, plain = 0;
				for (const auto& [gid, group] : random_option_group) {
					if (group == nullptr || (group->slots.empty() && group->random_options.empty()))
						continue;
					++groups;
					for (int32 n = 0; n < 5; ++n) {
						item s{}, w{};
						s.nameid = 24792;
						w.nameid = 1201;
						group->apply(s);
						group->apply(w);
						dirty += s.option[0].id != 0;
						plain += w.option[0].id != 0;
						repeated += midgard::affix_rule(*item_db.find(1201), w.option) != midgard::AFFIX_OK;
					}
				}
				ShowInfo("MGT afixo abate: costume %d/%d shadow %d/%d | grupos %d: shadow com afixo %d, repetidos %d, arma com afixo %d\n", cos.one, cos.affix, sha.one, sha.affix, groups, dirty, repeated, plain);
				check("afixo: costume e shadow caem sempre sem afixo", c_share && cos.one == 300 && cos.affix == 0 && sha.one == 300 && sha.affix == 0);
				check("afixo: grupos de atributos do rAthena respeitam a regra", groups > 20 && dirty == 0 && repeated == 0 && plain > 0);
				ie("236 reset 31620");
				ie("237 reset 24792");
			}
			ie("232 reset 2220");
			ie("233 reset 909");
			// drop do jogo repetido na lista do monstro: editado, vira uma linha só; ao voltar, as duas no mesmo lugar
			auto poring = mob_db.find(1002);
			const auto before = poring->dropitem;
			poring->dropitem.push_back(std::make_shared<s_mob_drop>(*before.front()));
			const auto twice = poring->dropitem;
			const t_itemid rep = before.front()->nameid;
			ie(("234 set " + std::to_string(rep) + " dr=1002.n.9000.0").c_str());
			const bool w_one = std::count_if(poring->dropitem.begin(), poring->dropitem.end(), [&](const auto& d) { return d->nameid == rep; }) == 1 && rate(1002, false, rep) == 9000;
			ie(("235 reset " + std::to_string(rep)).c_str());
			const bool w_back = poring->dropitem == twice;
			poring->dropitem = before;
			check("mobedit: item repetido na lista do jogo vira um sorteio só e volta como era", w_one && w_back);

			// comando da janela do Editor de monstros (#1046)
			auto me = [](const std::string& line) { midgard::mobedit_ui(0, sd, line.c_str()); };
			me("300 get 1002");
			const bool g_ficha = has("ok|{\"id\":1002,") && has("\"aegis\":\"PORING\"") && has("\"dr\":\"\"") && has("[\"prt_fild08\",") && has("\"909\":[") && has("\"zn\":") && has("\"cp\":[]");
			me("301 set 1002 dr=909.n.0.0_501.n.300.1");
			const bool g_set = has("\"dr\":\"501.n.300.1_909.n.0.0\"") && has("\"dh\":") && rate(1002, false, 501) == 300 && rate(1002, false, 909) == -1;
			me("302 lista");
			const bool g_list = has("ok|{\"d\":[1002]}");
			ie("303 get 501");   // o mesmo cadastro visto pelo item, com o mesmo número de salvamento
			const bool g_item = has("\"dr\":\"1002.n.300.1\"");
			me("304 hist 1002");
			const bool g_hist = has("[501,0,-1,0,300,1]") && has("[909,0,-1,0,0,0]");
			const uint32 g_op = mobedit_last_op(DROPS_OF_MOB, 1002);
			me("305 set 1002 dr=501.n.900.0");
			me("306 undo 1002");
			const bool g_undo = rate(1002, false, 501) == 300 && rate(1002, false, 909) == -1;
			me("307 drestore 1002 " + std::to_string(g_op));
			const bool g_rest = has("\"dr\":\"\"") && rate(1002, false, 501) == -1 && rate(1002, false, 909) == j0;
			me("308 undo 1002");
			const bool g_undo2 = rate(1002, false, 501) == 300;
			me("309 reset 1002");
			const bool g_reset = rate(1002, false, 501) == -1 && mobedit_edits(DROPS_OF_MOB, 1002).empty();
			me("310 onde 909,2220");
			const bool g_where = has("\"909\":[") && has("\"2220\":[") && has(",50]");
			me("313 niveis");   // EXP por nível (#1143): Novice, nível 1, a tabela do próprio servidor
			const bool g_lv = has(("[0,[" + std::to_string(job_db.get_baseExp(JOB_NOVICE, 1)) + ",").c_str()) && has("[4252,[") && has("\"ml\":") && job_db.get_baseExp(JOB_NOVICE, 1) > 0;
			check("mobedui: EXP que cada nível pede, por classe", g_lv);
			me("311 set 1002 dr=501.m.300.0");
			const bool g_mvp = has("err|Prêmio de MVP");
			me("312 get 99999");
			const bool g_none = has("err|Esse monstro");
			ShowInfo("MGT mobedui: %d%d%d%d%d%d%d%d%d%d%d%d\n", g_ficha, g_set, g_list, g_item, g_hist, g_undo, g_rest, g_undo2, g_reset, g_where, g_mvp, g_none);
			check("mobedui: ficha, gravar, lista, histórico, desfazer, voltar, original e recusas", g_ficha && g_set && g_list && g_item && g_hist && g_undo && g_rest && g_undo2 && g_reset && g_where && g_mvp && g_none);

			// monstros criados e aparência (#1048, #1049)
			{
				using namespace midgard;
				auto alive = [](uint32 id) { int32 n = 0; static uint32 want; static int32* out; want = id; out = &n;
					map_foreachmob([](mob_data* md, va_list) { *out += static_cast<uint32>(md->mob_id) == want && md->status.hp > 0 && md->prev != nullptr; return 0; }); return n; };
				// num campo de verdade: no mapa 0 falta chão livre e o nascimento fica esperando vaga
				const int16 was_m = sd->m, was_x = sd->x, was_y = sd->y;
				block_list inside{};
				block_list* const was_prev = sd->prev;
				sd->m = map_mapname2mapid("prt_fild08");
				sd->x = 170;
				sd->y = 200;
				sd->prev = &inside;
				const std::string home = "prt_fild08";
				me("330 set 1039 dr=501.n.300.0 at=lv.150 ex=z=150");
				const bool n_look = has("\"ex\":\"z=150\"") && has("\"nv\":0");
				me("331 criar 1039 Drag%C3%A3o%20Velho");
				const std::shared_ptr<s_mob_db> novo = mob_db.find(MOB_NEW_FIRST), base = mob_db.find(1039);
				const bool n_make = has("ok|{\"id\":31234,") && has("\"nv\":3") && has("\"nb\":1039") && has("\"dr\":\"501.n.300.0\"") && has("\"at\":\"lv.150\"") && has("\"ex\":\"n=Drag%C3%A3o%20Velho;z=150\"")
					&& has("\"dh\":0") && novo != nullptr && novo->lv == 150 && novo->jname == "Dragão Velho" && novo->vd.look[LOOK_BASE] == 31234 && novo->skill.size() == base->skill.size()
					&& novo->status.max_hp == base->status.max_hp && novo->get_bosstype() == BOSSTYPE_MVP;
				me("332 reset 1039");
				const bool n_free = base->lv != 150 && novo->lv == 150 && rate(31234, false, 501) == 300 && rate(1039, false, 501) == -1;   // mexer na base não mexe na cópia
				me("333 criar 0 Bolha");
				const std::shared_ptr<s_mob_db> zero = mob_db.find(31235);
				const bool n_zero = has("\"id\":31235") && zero != nullptr && zero->dropitem.empty() && zero->skill.empty() && zero->lv == 1 && zero->status.race == RC_FORMLESS;
				bool n_no = true;
				for (const char* bad : { "criar 99999 X", "criar 1002 ", "criar 1002 NomeGrandeDemaisParaCaberNoJogo", "criar 1002 a%22b", "set 1002 ex=n=Outro", "set 1002 ex=w=prontera:1:5", "set 31234 ex=z=150",
						"set 31234 ex=n=A;w=nao_existe:1:5", "set 31234 ex=n=A;w=prontera:0:5", "set 31234 ex=n=A;w=prontera:1:5,prontera:2:5", "set 31234 ex=n=A;w=1@tower:1:5", "set 31234 ex=n=A;s=99999", "set 31234 ex=n=A;s=../x",
						"set 31234 ex=n=A;z=5000", "desativar 1002" }) {
					me(std::string("334 ") + bad);
					if (!has("err|")) {
						n_no = false;
						ShowInfo("MGT novo aceitou: %s\n", bad);
					}
				}
				me("3341 invocar 31235");
				n_no = n_no && has("err|") && alive(31235) == 0;   // ainda é rascunho (#1216)
				me("3342 publicar 31234");
				me("3343 publicar 31235");
				n_no = n_no && has("\"nv\":1");
				me("335 invocar 31235");
				me("336 invocar 31235");
				const bool n_call = has("\"iv\":2") && alive(31235) == 2;
				if (!n_call)
					ShowInfo("MGT novo invocar: vivos %d prev %d morto %d: %.200s\n", alive(31235), sd->prev != nullptr, pc_isdead(sd), ui_last_reply.c_str());
				me("337 tirar 31235");
				const bool n_back = has("\"iv\":0") && alive(31235) == 0;
				map_getmapdata(sd->m)->users += 1;   // com gente no mapa, nasce na hora
				me("338 set 31235 ex=n=Bolha%20Azul;s=1039;w=" + home + ":7:30");
				const bool n_map = has(("[\"" + home + "\",7]").c_str()) && alive(31235) == 7 && mobnovo_spawns_step() == 0 && zero->jname == "Bolha Azul";
				if (!n_map) {
					const size_t at = ui_last_reply.find("\"maps\"");
					ShowInfo("MGT novo mapa: vivos %d nome %s casa %s: %.120s\n", alive(31235), zero->jname.c_str(), home.c_str(), at == std::string::npos ? ui_last_reply.c_str() : ui_last_reply.c_str() + at);
				}
				const bool n_out = mob_spawns().at(map_getmapdata(sd->m)->index).count(31235) == 0 && mob_spawns(true).at(map_getmapdata(sd->m)->index).at(31235) == 7;
				me("339 set 31235 ex=n=Bolha%20Azul;s=1039;w=" + home + ":3:30");
				const bool n_less = alive(31235) == 3;
				me("340 undo 31235");
				const bool n_undo = alive(31235) == 7;
				me("341 desativar 31235");
				const bool n_off = has("\"nv\":2") && alive(31235) == 0;
				me("342 invocar 31235");
				const bool n_off2 = has("err|") && !mobedit_try_check(31235, "").empty();
				me("343 reativar 31235");
				const bool n_on = has("\"nv\":1") && alive(31235) == 7;
				me("344 visual");
				const bool n_vis = has("[31234,\"Drag%C3%A3o%20Velho\",\"\",150,1039,1,\"\",\"\"]") && has("[31235,\"Bolha%20Azul\",\"1039\",0,1002,1,\"\",\"\"]");
				me("345 set 31234 ex=n=Drag%C3%A3o;s=ro_m31234_0a1b2c3d at=lv.99");
				me("346 arquivos");
				const bool n_file = has("ok|{\"f\":[\"ro_m31234_0a1b2c3d\"]}") && novo->lv == 99;
				me("347 undo 31234");   // nome, desenho e nível juntos: um Desfazer só
				const bool n_undo2 = novo->jname == "Dragão Velho" && novo->lv == 150 && mobnovo_extra(31234) == "n=Drag%C3%A3o%20Velho;z=150";
				me("348 reset 31235");
				const bool n_reset = mobnovo_extra(31235) == "n=Bolha%20Azul;w=" + home + ":7:30" && alive(31235) == 7;
				mobedit_final();
				mob_reload();        // sem o cadastro: os criados somem e voltam com o init (como num reinício)
				mobedit_init();
				const std::shared_ptr<s_mob_db> again = mob_db.find(31234);
				const bool n_boot = again != nullptr && again->lv == 150 && again->jname == "Dragão Velho" && rate(31234, false, 501) == 300 && mobnovo_spawns_step() >= 0;
				mob_reload();
				const bool n_reload = mob_db.find(31234) != nullptr && mob_db.find(31234)->lv == 150 && mob_db.find(31235)->jname == "Bolha Azul";
				// habilidades, tipo e fases (#1050, #1051)
				{
					const std::shared_ptr<s_mob_db> boss = mob_db.find(31234), plain = mob_db.find(31235), game = mob_db.find(1002);
					const size_t had = boss->skill.size();
					const std::string all = luta_native_text(*boss);
					me("360 skills");
					const bool l_list = has("ok|{\"d\":[[") && has("\"NPC_SUMMONSLAVE\"") && has("\"WZ_VERMILION\"");
					me("361 set 31234 lu=k=" + all);   // igual ao do jogo não é edição
					const bool l_same = luta_text(31234).empty() && boss->skill.size() == had;
					me("362 set 31234 lu=k=" + all + ";4,196,3,10000,0,5000,0,2,0,0,1002.1113.0.0.0,-1,Venham%2C%20todos%21");
					const bool l_add = has("ok|") && boss->skill.size() == had + 1 && boss->skill.back()->skill_id == NPC_SUMMONSLAVE && boss->skill.back()->skill_lv == 3 && boss->skill.back()->val[1] == 1113
						&& boss->skill.back()->msg_id != 0 && mob_db.find(1039)->skill.size() == had;
					me("363 set 1002 lu=k=4,85,10,3000,1000,5000,1,0,1,50,0.0.0.0.0,29,|f=50,200,50,200,200,678.679,150,Agora%20chega,1113:2");
					const bool l_game = has("ok|") && game->skill.size() == 1 && game->skill[0]->skill_id == 85 && game->skill[0]->cond1 == MSC_MYHPLTMAXRATE && game->skill[0]->cond2 == 50;
					bool l_no = true;
					for (const char* bad : { "set 1002 lu=t=2", "set 31234 lu=t=3", "set 1002 lu=k=4,99999,1,1,0,0,0,0,0,0,0.0.0.0.0,-1,", "set 1002 lu=k=4,85,10,3000,1000,5000,1,0,1,50,0.0.0.0.0,29",
							"set 1002 lu=k=4,85,10,0,0,0,1,0,0,0,0.0.0.0.0,-1,", "set 1002 lu=k=4,196,3,10000,0,0,0,2,0,0,1002.0.0.0.0,-1,", "set 1002 lu=k=4,196,3,10000,0,0,0,2,0,0,0.0.0.0.0,-1,",
							"set 31235 lu=k=4,196,3,10000,0,0,0,2,0,0,31234.0.0.0.0,-1,|x=1", "set 1002 lu=f=50,200,50,200,200,,0,,;50,100,100,100,100,,0,,", "set 1002 lu=f=0,200,50,200,200,,0,,",
							"set 1002 lu=k=4,196,1,10000,0,0,0,2,0,0,31234.0.0.0.0,-1," }) {   // o último: 31234 já chama 1002
						me(std::string("364 ") + bad);
						if (!has("err|")) {
							l_no = false;
							ShowInfo("MGT luta aceitou: %s\n", bad);
						}
					}
					me("365 set 31235 dr=501.m.5000.0 lu=t=2");   // vira MVP e ganha prêmio no mesmo salvamento
					const bool l_mvp = has("\"ch\":2") && plain->get_bosstype() == BOSSTYPE_MVP && plain->mvpitem.size() == 1;
					me("366 set 31235 dr= lu=t=1");
					const bool l_mini = plain->get_bosstype() == BOSSTYPE_MINIBOSS && plain->mvpitem.empty();
					me("367 undo 31235");
					const bool l_undo = plain->get_bosstype() == BOSSTYPE_MVP && plain->mvpitem.size() == 1;
					me("368 set 31235 ex=n=Bolha%20Azul;e=678.679");
					me("369 visual");
					const bool l_fx = has("\"678.679\",\"\"]");
					// fases: um Poring de verdade, apanhando
					const int32 gid = mob_once_spawn(sd, sd->m, 175, 200, "--ja--", 1002, 1, "", SZ_SMALL, AI_NONE);
					mob_data* pig = map_id2md(gid);
					bool l_phase = false, l_heal = false;
					if (pig != nullptr) {
						const status_data was = pig->status;
						const int32 before = alive(1113);
						pig->status.hp = pig->status.max_hp * 60 / 100;
						luta_hit(*pig);
						const bool none = luta_phase(*pig) == 0;
						pig->status.hp = pig->status.max_hp * 40 / 100;
						luta_hit(*pig);
						l_phase = none && luta_phase(*pig) == 1 && pig->status.rhw.atk2 == was.rhw.atk2 * 2 && pig->status.speed == was.speed / 2 && pig->status.def == was.def / 2 && alive(1113) == before + 2
							&& game->status.rhw.atk2 == was.rhw.atk2;
						pig->status.hp = pig->status.max_hp;
						luta_hit(*pig);
						l_heal = luta_phase(*pig) == 1;
						ShowInfo("MGT fase: %d atk %d->%d vel %d->%d def %d->%d drops %d->%d\n", luta_phase(*pig), was.rhw.atk2, pig->status.rhw.atk2, was.speed, pig->status.speed, was.def, pig->status.def, before, alive(1113));
						mob_deleteslave(pig);
						unit_free(pig, CLR_OUTSIGHT);
					}
					// rascunho num monstro só (Campo de Treino): o cadastro e os outros não mudam
					bool l_try = false;
					if (mob_data* one = map_id2md(mob_once_spawn(sd, sd->m, 176, 200, "--ja--", 1113, 1, "", SZ_SMALL, AI_NONE)); one != nullptr) {
						const size_t drops_had = mob_db.find(1113)->skill.size();
						std::string draft = "k=4,85,10,3000,1000,5000,1,0,0,0,0.0.0.0.0,-1,Teste|f=90,300,100,100,100,,0,,";
						const bool fine = mobedit_try_check(1113, "hp.5000", draft).empty();
						mobedit_try(*one, "hp.5000", draft);
						const int32 atk = one->status.rhw.atk2;
						one->status.hp = 4000;
						luta_hit(*one);
						l_try = fine && one->db != mob_db.find(1113) && one->db->skill.size() == 1 && one->db->skill[0]->msg_id != 0 && one->status.max_hp == 5000 && luta_phase(*one) == 1
							&& one->status.rhw.atk2 == atk * 3 && mob_db.find(1113)->skill.size() == drops_had && luta_text(1113).empty();
						unit_free(one, CLR_OUTSIGHT);
					}
					mobedit_final();
					mob_reload();
					mobedit_init();
					const bool l_boot = mob_db.find(31234)->skill.size() == had + 1 && mob_db.find(31235)->get_bosstype() == BOSSTYPE_MVP && mob_db.find(1002)->skill.size() == 1;
					me("370 reset 1002");
					me("371 reset 31234");
					const bool l_reset = luta_text(1002).empty() && mob_db.find(1002)->skill.size() != 1 && mob_db.find(31234)->skill.size() == had;
					ShowInfo("MGT luta: %d %d%d%d%d%d%d%d%d%d%d%d%d%d\n", l_try, l_list, l_same, l_add, l_game, l_no, l_mvp, l_mini, l_undo, l_fx, l_phase, l_heal, l_boot, l_reset);
					check("mobluta: habilidades, falas, capangas, chefe, MVP, fases, histórico, reinício", l_try && l_list && l_same && l_add && l_game && l_no && l_mvp && l_mini && l_undo && l_fx && l_phase && l_heal && l_boot && l_reset);
				}
				// onde cada criado conta (#1139): Bestiário, Álbum, Chefes, Bossnia e o relógio das Caçadas
				{
					const uint32 acc = 2000001;
					auto cat = []() { midgard::bestiary_ui(0, sd, "400 cat"); return ui_last_reply.find("[31235,") != std::string::npos; };
					auto one_of = [](uint32 id) { static mob_data* got; static uint32 want; got = nullptr; want = id;
						map_foreachmob([](mob_data* md, va_list) { if (static_cast<uint32>(md->mob_id) == want && md->status.hp > 0 && md->prev != nullptr) got = md; return 0; }); return got; };
					me("401 set 31235 ex=n=Bolha%20Azul;w=" + home + ":3:30 lu=t=1");   // chefe comum, nasce pela lista do mapa
					mob_data* blob = one_of(31235);
					bool c_best = blob != nullptr && !cat();
					if (blob != nullptr) {
						bestiary_kill(*blob, sd);
						c_best = c_best && bestiary_rank(acc, 31235).kills == 0;
						me("402 conta 31235 b 1");
						c_best = c_best && has("\"ex\":\"n=Bolha%20Azul;c=b;w=") && cat();
						for (int32 i = 0; i < 30; ++i)
							bestiary_kill(*blob, sd);
						const s_bestiary_rank up = bestiary_rank(acc, 31235);
						me("403 conta 31235 b 0");
						const bool gone = bestiary_rank(acc, 31235).kills == 0 && !cat();
						me("404 undo 31235");
						c_best = c_best && up.kills == 30 && up.rank == 1 && gone && bestiary_rank(acc, 31235).kills == 30 && mobnovo_extra(31235).find("c=b") != std::string::npos;
					}
					// carta própria: entra no Álbum só enquanto um criado que conta nele a derruba; a do jogo não muda de tier
					auto card = std::make_shared<item_data>(*item_db.find(4147));
					card->nameid = 2999990;
					item_db.TypesafeYamlDatabase<t_itemid, item_data>::put(2999990, card);   // direto no mapa, como o editor: o put do item_db estica o cache e esconde os itens criados
					const int32 game_tier = album_tier(4147);
					me("405 set 31235 dr=2999990.n.100.0_4147.n.100.0");
					bool c_album = has("ok|") && album_tier(2999990) == 0;
					me("406 conta 31235 a 1");
					c_album = c_album && album_tier(2999990) == 2 && (album_source(2999990) & ALBUM_MAP) != 0 && album_tier(4147) == game_tier;
					me("407 desativar 31235");
					c_album = c_album && album_tier(2999990) == 0 && bestiary_rank(acc, 31235).kills == 0;
					me("408 reativar 31235");
					c_album = c_album && album_tier(2999990) == 2;
					const bool c_boss = chefes_list(sd).find("[31235,") != std::string::npos;
					bool c_no = true;
					for (const char* bad : { "conta 1002 b 1", "conta 31235 x 1", "conta 31235 b", "set 1002 ex=c=b", "set 31235 ex=n=A;c=bz" }) {
						me(std::string("409 ") + bad);
						if (!has("err|")) {
							c_no = false;
							ShowInfo("MGT conta aceitou: %s\n", bad);
						}
					}
					// MVP: Bossnia pela chave dele
					auto in_pool = []() { const auto ids = bossnia_pool(); return std::count(ids.begin(), ids.end(), 31234) == 1; };
					const bool was_in = in_pool();
					me("410 conta 31234 o 1");
					bool c_pool = !was_in && in_pool() && mob_db.find(31234)->get_bosstype() == BOSSTYPE_MVP;
					// MVP com o relógio das Caçadas (NPC de verdade, quando o teste o carrega)
					bool c_clock = false, c_ran = false;
					if (npc_name2id("cacadas_mvp") != nullptr) {
						c_ran = true;
						if (mapreg_readreg(reference_uid(add_str("$@ccm_base"), 0)) == 0) {
							npc_event_do("cacadas_ctrl::OnInit");
							npc_event_do("cacadas_mvp::OnInit");
						}
						const uint32 base_rows = static_cast<uint32>(mapreg_readreg(reference_uid(add_str("$@ccm_base"), 0)));
						auto row = [&](uint32 i) { return mapreg_readreg(reference_uid(add_str("$@ccm_mob"), base_rows + i)); };
						auto flags = [&](uint32 i) { const char* t = mapreg_readregstr(reference_uid(add_str("$@ccm_fl$"), base_rows + i)); return std::string(t != nullptr ? t : ""); };
						auto listed = []() { for (uint32 i = 0; i < 600; ++i) if (mapreg_readreg(reference_uid(add_str("$@cc_mvp"), i)) == 31234) return static_cast<int32>(i); return -1; };
						me("411 set 31234 ex=n=Drag%C3%A3o;c=co;w=" + home + ":2:600");
						const bool r1 = base_rows > 50 && row(0) == 31234 && row(1) == 31234 && row(2) == 0 && alive(31234) == 2 && listed() > 0;
						npc_event_do("MidgardTest::OnOwnMvp");
						const bool r2 = flags(0).compare(0, 3, "co.") == 0 && mapreg_readreg(reference_uid(add_str("$@mgt_own"), 0)) == 1;
						const auto all_here = mob_spawns(true), game_here = mob_spawns();
						const uint16 idx = map_getmapdata(sd->m)->index;
						const bool r3 = all_here.at(idx).count(31234) != 0 && all_here.at(idx).at(31234) == 2 && (game_here.count(idx) == 0 || game_here.at(idx).count(31234) == 0);
						const bool r4 = mobnovo_spawns_step() == 0;   // nada mudou: não entrega de novo
						const int32 kept = one_of(31234) != nullptr ? one_of(31234)->id : 0;
						me("412 set 31234 ex=n=Drag%C3%A3o;c=co;w=" + home + ":2:900");
						const bool r5 = alive(31234) == 2 && one_of(31234)->id == kept && mapreg_readreg(reference_uid(add_str("$@ccm_d1"), base_rows)) == 900;   // só o tempo: os vivos ficam
						me("413 desativar 31234");
						const bool r6 = alive(31234) == 0 && row(0) == 0 && listed() < 0 && !in_pool();
						me("414 reativar 31234");
						const bool r7 = alive(31234) == 2 && row(1) == 31234;
						me("415 set 31234 ex=n=Drag%C3%A3o;c=co;w=" + home + ":25:600");   // em bando: lista do mapa
						const bool r8 = alive(31234) == 25 && row(0) == 0 && listed() > 0;
						npc_event_do("cacadas_mvp::OnInit");   // como num @reloadscript
						me("416 set 31234 ex=n=Drag%C3%A3o;c=co;w=" + home + ":1:600");
						const bool r9 = alive(31234) == 1 && row(0) == 31234 && row(1) == 0;
						me("417 set 31234 ex=n=Drag%C3%A3o");
						const bool r10 = alive(31234) == 0 && row(0) == 0 && listed() < 0;
						ShowInfo("MGT relogio: %d%d%d%d%d%d%d%d%d%d base %u\n", r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, base_rows);
						c_clock = r1 && r2 && r3 && r4 && r5 && r6 && r7 && r8 && r9 && r10;
					}
					ShowInfo("MGT conta: %d%d%d%d%d\n", c_best, c_album, c_boss, c_no, c_pool);
					check("mobnovo: onde conta (Bestiário, Álbum, Chefes, Bossnia, recusas)", c_best && c_album && c_boss && c_no && c_pool);
					check("mobnovo: MVP no relógio das Caçadas", c_ran && c_clock);
					item_db.erase(2999990);
				}
				// Mercado com itens criados e drops editados (#1072)
				{
					auto it = [](const std::string& line) { midgard::itemedit_ui(0, sd, line.c_str()); };
					auto api = [](const char* op, const std::string& arg = "") { return mercado_api(op, arg.empty() ? std::vector<std::string>{} : std::vector<std::string>{ arg }); };
					it("500 novo carta 0 n=Carta%20Nova");
					const size_t at = ui_last_reply.find("\"id\":");
					const std::string cid = at == std::string::npos ? "0" : std::to_string(std::atoi(ui_last_reply.c_str() + at + 5));
					it("501 mercado " + cid);   // rascunho já tem sugestão
					const bool k_draft = has("ok|{\"p\":") && has("\"on\":0");
					it("502 criar " + cid);
					if (!has("ok|"))
						ShowInfo("MGT mercado criar %s: %.200s\n", cid.c_str(), ui_last_reply.c_str());
					me("503 set 31235 dr=" + cid + ".n.1000.0 ex=n=Bolha%20Azul;w=" + home + ":3:86400");
					const bool k_no = api("criados").find(cid) == std::string::npos;   // sem a chave ninguém vende
					it("504 set " + cid + " x=mk.5000000");
					if (api("criados").empty())
						ShowInfo("MGT mercado set: %.300s\n", ui_last_reply.c_str());
					const bool k_on = has("\"mk\":5000000") && api("criados").find(cid + ":5000000:5:2:0") != std::string::npos && std::atoll(api("p", cid).c_str()) > 0;
					it("505 mercado " + cid);
					const std::string full = ui_last_reply;
					const size_t lam_at = full.find("\"lam\":");
					const double day = lam_at == std::string::npos ? 0 : std::atof(full.c_str() + lam_at + 6);
					const bool k_lam = has("\"on\":1") && day > 0.28 && day <= 0.3001;   // 3 por dia, 10%
					me("506 set 31235 dr=" + cid + ".n.1000.0 ex=n=Bolha%20Azul;w=" + home + ":3:172800");
					it("507 mercado " + cid);
					const size_t lam2 = ui_last_reply.find("\"lam\":");
					const double half = lam2 == std::string::npos ? 0 : std::atof(ui_last_reply.c_str() + lam2 + 6);
					const bool k_half = half > day * 0.45 && half < day * 0.55;
					it("508 novo - " + cid + " n=Copia");
					const bool k_copy = has("ok|") && !has("mk.5000000");
					it("509 mercado 501");
					const bool k_game = has("err|");
					it("510 set " + cid + " x=tr.2_mk.5000000");   // não pode negociar
					const bool k_trade = api("criados").find(cid) == std::string::npos;
					it("511 undo " + cid);
					const bool k_back = api("criados").find(cid + ":5000000:") != std::string::npos;
					bool k_npc = true;
					if (npc_name2id("mercado_ctrl") != nullptr) {
						const uint32 id = static_cast<uint32>(std::atoi(cid.c_str()));
						npc_event_do("mercado_ctrl::OnCriados");
						auto num = [&](const char* n) { return mapreg_readreg(reference_uid(add_str(n), id)); };
						k_npc = num("$@mci_r") == 5000000 && num("$@mci_cat") == 5 && num("$@mci_sub") == 2;
						it("512 desativar " + cid);
						k_npc = k_npc && num("$@mci_r") == 0;
						it("513 reativar " + cid);
						k_npc = k_npc && num("$@mci_r") == 5000000;
						ShowInfo("MGT mercado: script conferido\n");
					}
					// anúncio do jogador: o item sai de venda e o servidor reinicia; o anúncio continua no livro até ele cancelar
					// #1281: custo do refino pela Forja; minério a 1.000 z fixo. Arma nv 4 de nível 151+ (Oridecon, 20.000 z, faixa 5).
					{
						auto custo = [](t_itemid id, int32 n) { return forge_refine_cost(id, n, [](t_itemid) -> int64 { return 1000; }); };
						t_itemid arma = 0;
						for (const auto& [nid, it] : item_db)
							if (it->type == IT_WEAPON && it->weapon_level == 4 && it->elv >= 151 && it->elv < 200 && it->flag.no_refine == 0) { arma = nid; break; }
						set_config_int("refine", "tzeny_5", 700, "teste");
						// um teste da Forja lá em cima deixa o +5 com chance 0 e +100 por falha: 1 + 1 + 0,15 = 2,15 tentativas
						const int64 dif = custo(arma, 5) - custo(arma, 4);
						set_config_int("refine", "base_5", 80, "teste");
						set_config_int("refine", "inc_5", 10, "teste");
						const int64 c4 = custo(arma, 4), c5 = custo(arma, 5), c10 = custo(arma, 10);
						set_config_int("refine", "tzeny_5", 100, "teste");
						const int64 b4 = custo(arma, 4);
						ShowInfo("MGT mercado refino: item %u +4 %lld (nativo %lld) +5 %lld +10 %lld\n", arma, (long long)c4, (long long)b4, (long long)c5, (long long)c10);
						// +1 a +4 com 100%: 4 × (20.000 × 7 + 1.000); +5 com 80% × 85% = 68% e +8,5% por falha: 1,407213 tentativa
						check("mercado: custo do refino segue a Forja", arma != 0 && c4 == 4 * 141000 && b4 == 4 * 21000 && dif == 303150 && c5 - c4 >= 198416 && c5 - c4 <= 198418 && c10 > c5);
						// minério pelo preço do Mercado, mesmo com a receita (5 Rough Oridecon) mais barata; a receita só quando ele não vende
						const int64 loja = forge_refine_cost(arma, 1, [](t_itemid o) -> int64 { return o == 984 ? 3591 : o == 756 ? 373 : 0; });
						const int64 receita = forge_refine_cost(arma, 1, [](t_itemid o) -> int64 { return o == 756 ? 373 : 0; });
						check("mercado: minério do refino pelo preço do Mercado", loja == 20000 + 3591 && receita == 20000 + 5 * 373);
						check("mercado: refino não vale para carta, poção e +0", custo(4001, 5) == 0 && custo(501, 5) == 0 && custo(arma, 0) == 0);
						const std::string ex = mercado_api("refino", { std::to_string(arma), "7" });
						check("mercado: extra do refino responde", std::atoll(ex.c_str()) > 0 && mercado_api("refino", { std::to_string(arma), "0" }) == "0");
					}
					mercado_api("anuncio", { "77", cid, "1", "90000000", "0" });
					it("514 desativar " + cid);
					mercado_final();
					mercado_init();
					const bool k_keep = mercado_api("cancela", { "a", "77", cid }) == "1";
					it("515 reativar " + cid);
					const bool k_boot = std::atoll(api("p", cid).c_str()) > 0;
					// drop editado em monstro do jogo muda a oferta do item da tabela
					auto ref = [&](const std::string& id) { const std::string t = api("ref", id); return std::atoll(t.c_str() + t.rfind('|') + 1); };
					const int64 was = ref("4001");
					me("516 set 1002 dr=4001.n.5000.0");
					const int64 more = ref("4001");
					me("517 undo 1002");
					const bool k_game_drop = more > was * 2 && ref("4001") == was;
					const t_tick t0 = gettick_nocache();
					for (int32 i = 0; i < 20; ++i)
						mercado_sync();
					ShowInfo("MGT mercado: %d%d%d%d%d%d%d%d%d%d%d%d lam %.2f/%.2f ref %d->%d sync %d ms/20\n", k_draft, k_no, k_on, k_lam, k_half, k_copy, k_game, k_trade, k_back, k_keep, k_boot, k_game_drop,
						day, half, static_cast<int32>(was), static_cast<int32>(more), static_cast<int32>(DIFF_TICK(gettick_nocache(), t0)));
					check("mercado: item criado à venda, oferta pelos drops e pelo tempo, sair de venda, reinício", k_draft && k_no && k_on && k_lam && k_half && k_copy && k_game && k_trade && k_back && k_npc && k_keep && k_boot && k_game_drop);
					it("518 rascdel " + std::to_string(std::atoi(cid.c_str()) + 1));   // não deixa nada para os testes seguintes
					it("519 excluir " + cid);
				}
				// caixas criadas no Editor de itens (#943)
				{
					auto it = [](const std::string& line) { midgard::itemedit_ui(0, sd, line.c_str()); };
					auto cx = [](const std::string& line) { midgard::caixas_ui(0, sd, line.c_str()); };
					auto made = []() { const size_t at = ui_last_reply.find("\"id\":"); return at == std::string::npos ? std::string("0") : std::to_string(std::atoi(ui_last_reply.c_str() + at + 5)); };
					auto qty = [](t_itemid id) { int32 n = 0; for (const item& i : sd->inventory.u.items_inventory) if (i.nameid == id) n += i.amount; return n; };
					auto wipe = [](t_itemid id) { for (int32 i = 0; i < MAX_INVENTORY; ++i) if (sd->inventory.u.items_inventory[i].nameid == id) pc_delitem(sd, i, sd->inventory.u.items_inventory[i].amount, 0, 0, LOG_TYPE_OTHER); };
					// o itemdb_reload dos testes acima refaz os ponteiros só de quem está no mapit; o personagem falso ficava com inventory_data de
					// memória liberada, o wipe descontava um peso qualquer e, às vezes, tudo dizia "sem peso"
					pc_setinventorydata(*sd);
					sd->weight = 0;   // o put() não soma peso
					for (int32 i = 0; i < MAX_INVENTORY; ++i)
						if (sd->inventory_data[i] != nullptr)
							sd->weight += sd->inventory_data[i]->weight * sd->inventory.u.items_inventory[i].amount;
					it("600 novo caixa 0 n=Caixa%20Teste");
					const std::string box = made();
					const t_itemid bid = static_cast<t_itemid>(std::atoi(box.c_str()));
					const bool x_script = has(("caixas_abrir%20%22" + box + "%22%2C%20" + box + "%3B").c_str()) || has(("caixas_abrir \\\"" + box).c_str());
					if (!x_script)
						ShowInfo("MGT caixa ficha: %.900s\n", ui_last_reply.c_str());
					cx("601 pool " + box + " 0");
					const bool x_draft = has("err|");   // rascunho ainda não é caixa
					it("602 criar " + box);
					cx("603 cfg");
					const bool x_new = itemedit_is_box(bid) && has(("\"n" + box + "_rate\":100").c_str()) && has(("\"n" + box + "_on\":0").c_str()) && item_db.find(bid)->script != nullptr;
					// lista vazia: a caixa volta
					wipe(bid);
					caixas_abrir(sd, box.c_str(), bid);
					const bool x_empty = qty(bid) == 1;
					wipe(bid);
					cx("604 add " + box + " 501,1101," + box);   // ela mesma não entra
					const bool x_add = has("\"n\":2");
					cx("605 q " + box + " 5 10 501,1101");   // a espada não empilha
					const bool x_q = has("\"n\":1");
					cx("606 q " + box + " 5 1001 501");
					const bool x_qbad = has("err|");
					cx("607 pool " + box + " 0");
					const bool x_pool = has("[501,1000,1,5,10]") && has("[1101,1000,1,1,1]");
					cx("608 w " + box + " 0 1101");
					wipe(501);
					bool x_open = true;
					for (int32 i = 0; i < 20; ++i) {
						const int32 was = qty(501);
						caixas_abrir(sd, box.c_str(), bid);
						const int32 got = qty(501) - was;
						x_open = x_open && got >= 5 && got <= 10;
					}
					wipe(501);
					// afixos e "só o que pode usar"
					cx("609 w " + box + " 1000 1101");
					cx("610 on " + box + " 0 501");
					wipe(1101);
					caixas_abrir(sd, box.c_str(), bid);
					auto sword = []() -> const item* { for (const item& i : sd->inventory.u.items_inventory) if (i.nameid == 1101) return &i; return nullptr; };
					const bool x_plain = sword() != nullptr && sword()->option[0].id == 0;
					wipe(1101);
					cx("611 set n" + box + "_afixo 3 n" + box + "_classe 1");
					const bool x_set = has(("\"n" + box + "_afixo\":3").c_str());
					cx("612 set n" + box + "_afixo 7");
					const bool x_lim = has("err|");
					const auto sw = item_db.find(1101);
					const uint16 elv0 = sw->elv;
					sw->elv = 999;   // acima do nível de quem abre
					caixas_abrir(sd, box.c_str(), bid);
					const bool x_class = sword() == nullptr && qty(bid) == 1;
					sw->elv = elv0;
					wipe(bid);
					cx("613 set n" + box + "_classe 0");
					caixas_abrir(sd, box.c_str(), bid);
					const bool x_afx = sword() != nullptr && sword()->option[0].id != 0;
					wipe(1101);
					{   // regra dos afixos (épico 84): quatro afixos diferentes por caixa; costume e shadow sem nenhum; rede geral; recusas
						cx("630 set n" + box + "_afixo 6");
						int32 full = 0, rep = 0, r166 = 0;
						for (int32 i = 0; i < 400; ++i) {
							caixas_abrir(sd, box.c_str(), bid);
							if (const item* s = sword(); s != nullptr) {
								full += s->option[3].id != 0 && s->option[4].id == 0;
								rep += midgard::affix_rule(*sw, s->option) != midgard::AFFIX_OK;
								for (const auto& o : s->option)
									r166 += o.id == 166;
							}
							wipe(1101);
						}
						cx("631 add " + box + " 31620,24792");
						cx("632 on " + box + " 0 1101");
						int32 worn = 0, dirty = 0;
						for (int32 i = 0; i < 30; ++i) {
							caixas_abrir(sd, box.c_str(), bid);
							for (const item& s : sd->inventory.u.items_inventory)
								if (s.nameid == 31620 || s.nameid == 24792) {
									++worn;
									dirty += s.option[0].id != 0;
								}
							wipe(31620);
							wipe(24792);
						}
						cx("633 on " + box + " 1 1101");
						cx("634 del " + box + " 31620,24792");
						cx("635 set n" + box + "_afixo 3");
						ShowInfo("MGT afixo caixas: 400 abertas, %d com quatro, %d repetidos, %d com 166 | costume/shadow %d, com afixo %d\n", full, rep, r166, worn, dirty);
						check("afixo: caixa dá quatro afixos diferentes, e nenhum em costume e shadow", full == 400 && rep == 0 && r166 > 60 && worn == 30 && dirty == 0);
						// limpar: o mais forte fica no lugar do primeiro; costume e shadow perdem tudo
						item a{};
						a.nameid = 1101;
						const int16 ids[] = { 7, 166, 1, 166, 7 }, vals[] = { 10, 8, 200, 12, 9 };
						for (int32 i = 0; i < 5; ++i) {
							a.option[i].id = ids[i];
							a.option[i].value = vals[i];
						}
						item b = a, c = a;
						const int32 out = midgard::affix_clean(*sw, b), all_out = midgard::affix_clean(*item_db.find(24792), c);
						check("afixo: do repetido fica o mais forte, no lugar do primeiro", out == 2 && b.option[0].id == 7 && b.option[0].value == 10 && b.option[1].id == 166 && b.option[1].value == 12
							&& b.option[2].id == 1 && b.option[3].id == 0 && all_out == 5 && c.option[0].id == 0);
						// alterar no lugar: tirar pode sempre; pôr proibido, não
						item less = a, more = b, worse = b;
						less.option[4] = {};
						more.option[3].id = 5;
						worse.option[3].id = 7;
						const item_data& shadow = *item_db.find(24792);
						check("afixo: alterar o item recusa repetido, costume e shadow, e deixa tirar", midgard::affix_refuse(*sw, a, less) == 0 && midgard::affix_refuse(*sw, b, more) == 0
							&& midgard::affix_refuse(*sw, b, worse) == midgard::AFFIX_REPEATED && midgard::affix_refuse(shadow, c, b) == midgard::AFFIX_BANNED && midgard::affix_refuse(shadow, b, c) == 0);
						// rede geral: item recriado (Descartes, NPC) chega limpo; o que já existe (id próprio) não é mexido
						item born = a, kept = a, sh = a;
						born.identify = kept.identify = sh.identify = 1;
						kept.unique_id = 778899;
						sh.nameid = 24792;
						pc_additem(sd, &born, 1, LOG_TYPE_SCRIPT);
						const bool n_born = sword() != nullptr && sword()->option[1].value == 12 && sword()->option[3].id == 0;
						wipe(1101);
						pc_additem(sd, &kept, 1, LOG_TYPE_STORAGE);
						const bool n_kept = sword() != nullptr && sword()->option[4].id == 7;
						wipe(1101);
						pc_additem(sd, &sh, 1, LOG_TYPE_SCRIPT);
						bool n_sh = false;
						for (const item& s : sd->inventory.u.items_inventory)
							n_sh = n_sh || (s.nameid == 24792 && s.option[0].id == 0);
						wipe(24792);
						check("afixo: item novo chega à mochila dentro da regra", n_born && n_kept && n_sh);
						// comandos de script: setitemidx recusa e afixoregra explica (NPC do test-schema.sh)
						mapreg_setreg(reference_uid(add_str("$@mgt_afx"), 0), 0);
						map_addiddb(sd);
						npc_event(sd, "MidgardTest::OnAfixo", 0);
						map_deliddb(sd);
						check("afixo: setitemidx e afixoregra no script", mapreg_readreg(reference_uid(add_str("$@mgt_afx"), 0)) == 1111111);
						wipe(1101);
						wipe(24792);
					}
					// item criado: entra em caixa do jogo, desativado não sai, excluído some da lista
					it("614 novo etc 0 n=Coisa");
					const std::string thing = made();
					it("615 criar " + thing);
					cx("616 add " + box + " " + thing);
					cx("617 add cos_comum " + thing);
					cx("618 de " + thing);
					const bool x_of = has(("[\"" + box + "\",1000,1,1,1,500000]").c_str()) && has("[\"cos_comum\",1000,1,1,1,");
					it("619 desativar " + thing);
					cx("620 de " + thing);
					const bool x_off = has(("[\"" + box + "\",1000,1,1,1,0]").c_str());
					it("621 excluir " + thing);
					cx("622 pool " + box + " 0");
					const bool x_gone = !has(thing.c_str()) && has("[501,1000,0,5,10]");
					// cai de qualquer monstro a partir do nível, só ligada e ativa
					static mob_data* seen;
					seen = nullptr;
					map_foreachmob([](mob_data* m, va_list) { if (m->mob_id == 31235 && m->status.hp > 0 && m->prev != nullptr) seen = m; return 0; });
					mob_data* md = seen;
					bool x_drop = md != nullptr;
					if (md != nullptr) {
						const int32 lv0 = md->level;
						md->level = 50;
						const auto kill = [&]() { const int32 was = qty(bid); caixas_kill(*md, sd, 0, false); return qty(bid) - was; };
						const int32 k_off = kill();
						cx("623 set n" + box + "_on 1 n" + box + "_rate 100000 n" + box + "_mob 51");
						const int32 k_low = kill();
						cx("624 set n" + box + "_mob 50");
						const int32 k_yes = kill();
						it("625 desativar " + box);
						const int32 k_dis = kill();
						it("626 reativar " + box);
						const int32 k_back = kill();
						ShowInfo("MGT caixa abate: %d %d %d %d %d\n", k_off, k_low, k_yes, k_dis, k_back);
						x_drop = k_off == 0 && k_low == 0 && k_yes == 1 && k_dis == 0 && k_back == 1;
						md->level = lv0;
						wipe(bid);
					}
					cx("627 reset " + box);
					const bool x_reset = has("err|");
					cx("628 stats");
					const bool x_stats = has(("\"" + box + "\":[2,1]").c_str());
					// reinício: a lista e a quantidade voltam do banco
					caixas_final();
					caixas_init();
					cx("629 pool " + box + " 0");
					const bool x_boot = has("[501,1000,0,5,10]") && has("[1101,1000,1,1,1]");
					// cópia de caixa: abre a lista dela, não a da original
					it("630 novo - " + box + " n=Copia");
					const std::string dup = made();
					const bool x_dup = dup != box && has(("%22" + dup + "%22").c_str()) && !has(("%22" + box + "%22").c_str());
					it("631 rascdel " + dup);
					// em que caixas do jogo o item já vem (#1162): grupo, getitem no script, pacote, edição do script, dá para conseguir
					const t_tick v0 = gettick_nocache();
					cx("640 de 450216");   // 102778 dá por getitem
					const bool v_script = has("[102778,");
					const int32 v_ms = static_cast<int32>(DIFF_TICK(gettick_nocache(), v0));
					cx("641 de 603");
					const bool v_group = has("[12023,");
					cx("642 de 840039");
					const bool v_none = has("\"j\":[]");
					cx("643 de 909");
					const bool v_reach = has("[603,1]") || has("[617,1]") || has("[644,1]");
					it("644 set 512 s=getitem%20840039%2C1%3B%20%2F%2F%20getitem%20501%2C1%3B");
					const t_tick v2 = gettick_nocache();
					cx("645 de 840039");
					const int32 v_ms3 = static_cast<int32>(DIFF_TICK(gettick_nocache(), v2));
					const bool v_edit = has("[512,1]");
					cx("646 de 501");
					const bool v_comment = !has("[512,");
					it("647 undo 512");
					cx("648 de 840039");
					const bool v_undo = has("\"j\":[]");
					const t_tick v1 = gettick_nocache();
					cx("649 vem");
					const int32 v_ms2 = static_cast<int32>(DIFF_TICK(gettick_nocache(), v1));
					const std::string all = ui_last_reply;
					const bool v_all = all.compare(0, 6, "ok|{\"n") == 0 && has(("\"" + box + "\":\"").c_str()) && all.size() > 50000 && all.size() < 400000 && has("\",\"r\":\"");
					ShowInfo("MGT caixas do jogo: %d%d%d%d%d%d%d%d %u bytes, %d ms na 1a, %d ms, %d ms depois de salvar, %u caixas, %u dá para conseguir\n", v_script, v_group, v_none, v_reach, v_edit, v_comment, v_undo, v_all,
						static_cast<uint32>(all.size()), v_ms, v_ms2, v_ms3, static_cast<uint32>(caixas_jogo_lista().size()), static_cast<uint32>(caixas_jogo_alcance({}).size()));
					check("caixas do jogo: grupo, script, edição, dá para conseguir, tudo de uma vez", v_script && v_group && v_none && v_reach && v_edit && v_comment && v_undo && v_all);
					// administrar caixa do jogo (#1163): sorteio por script, por grupo, um item só, recusas, voltar ao original
					cx("649 volta 400287,460050,19272,490206,420093");   // o que a semente tirou deste pacote (#1855)
					cx("650 jogo");
					const std::string gl = ui_last_reply;
					int32 g_all = 0, g_ok = 0, g_cash = 0, g_cash_ok = 0;
					const size_t g_from = gl.find("\"b\":[["), g_end = gl.find("],\"w\"");
					for (size_t p = g_from == std::string::npos ? g_from : g_from + 5; p != std::string::npos && p < g_end;) {
						int32 gid = 0, why = 0, n = 0, c = 0;
						if (std::sscanf(gl.c_str() + p, "[%d,%d,%d,%d]", &gid, &why, &n, &c) != 4)
							break;
						++g_all; g_ok += why < 0; g_cash += c; g_cash_ok += c && why < 0;
						p = gl.find(",[", p);
						if (p != std::string::npos)
							++p;
					}
					const bool j_list = g_all > 100 && g_ok > 50;
					cx("651 assumir 102778");
					const bool j_take = has("\"n\":15") && itemedit_is_box(102778);
					cx("652 pool 102778 0");
					const bool j_rows = has("[450216,34,1,1,1]") && has("[480341,102,1,1,1]") && has("[22819,1913,1,10,10]") && has("[6635,1912,1,5,5]");
					cx("653 cfg");
					const bool j_cfg = has("\"n102778_on\":0") && has("\"n102778_afixo\":0");
					cx("654 assumir 102778");
					const bool j_twice = has("err|");
					std::set<int32> want;
					{ std::vector<s_jogo_row> l; caixas_jogo_sorteio(102778, l); for (const auto& r : l) want.insert(static_cast<int32>(r.item)); }
					bool j_open = want.size() == 15;
					for (int32 i = 0; i < 30 && j_open; ++i) {
						std::map<t_itemid, int32> was;
						for (const int32 w : want) was[w] = qty(w);
						caixas_abrir(sd, "102778", 102778);
						int32 kinds = 0;
						for (const int32 w : want) if (qty(w) > was[w]) { ++kinds; if (w == 22819) j_open = j_open && qty(w) - was[w] == 10; }
						j_open = j_open && kinds == 1;
						for (const int32 w : want) wipe(w);
					}
					cx("655 del 102778 450216");
					cx("656 set n102778_afixo 3");
					cx("657 reset 102778");
					const bool j_reset = has("\"n\":15");
					cx("658 soltar 102778");
					const bool j_back = has("ok|") && !itemedit_is_box(102778) && itemedit_script(102778).find("getitem 450216") != std::string::npos && item_db.find(102778)->script != nullptr;
					cx("659 pool 102778 0");
					const bool j_gone = has("err|");
					cx("660 assumir 102778");
					cx("661 cfg");
					const bool j_clean = has("\"n102778_afixo\":0");
					it("662 reset 102778");   // voltar ao original pelo Editor de itens também devolve a caixa
					const bool j_editor = !itemedit_is_box(102778);
					cx("663 assumir 101892");   // dá um item garantido antes do sorteio
					const bool j_token = has("err|") && !itemedit_is_box(101892);
					cx("664 assumir 616");   // Old Card Album: por grupo
					bool j_group = has("ok|") && itemedit_is_box(616);
					{
						int64 v = 0;
						script_get_constant("IG_CardAlbum", &v);
						const auto g = itemdb_group.find(static_cast<uint16>(v));
						std::vector<s_jogo_row> l;
						const std::string e = caixas_jogo_sorteio(616, l);
						int64 a = 0, b = 0;
						for (const auto& r : l) a += r.weight;
						if (g != nullptr) for (const auto& [i, x] : g->random.begin()->second->data) b += x->rate;
						ShowInfo("MGT album %s: %u itens, pesos %d e %d\n", e.c_str(), static_cast<uint32>(l.size()), static_cast<int32>(a), static_cast<int32>(b));
						j_group = j_group && g != nullptr && a == b && a > 0;
					}
					it("665 novo - 616 n=Meu%20Album");   // cópia de assumida: caixa nova, com a lista dela
					const std::string alb = made();
					const bool j_copy = has("\"k\":\"caixa\"") && has(("%22" + alb + "%22").c_str());
					it("666 rascdel " + alb);
					cx("667 soltar 616");
					cx("668 soltar " + box);
					const bool j_mine = has("err|") && itemedit_is_box(bid);
					ShowInfo("MGT assumir: %d%d%d%d%d%d %d%d%d%d%d%d%d%d%d | %d caixas, %d dao; loja %d, %d dao\n", j_list, j_take, j_rows, j_cfg, j_twice, j_open, j_reset, j_back, j_gone, j_clean, j_editor,
						j_token, j_group, j_copy, j_mine, g_all, g_ok, g_cash, g_cash_ok);
					check("caixas do jogo: assumir com as chances do jogo, abrir, lista de candidatas", j_list && j_take && j_rows && j_cfg && j_twice && j_open);
					check("caixas do jogo: voltar ao original, recusas, grupo, cópia", j_reset && j_back && j_gone && j_clean && j_editor && j_token && j_group && j_copy && j_mine);
					cx("669 fora 400287,460050,19272,490206,420093");
					it("632 excluir " + box);
					cx("633 pool " + box + " 0");
					const bool x_del = has("err|") && !itemedit_is_box(bid);
					ShowInfo("MGT caixas: %d%d%d%d%d%d%d%d%d %d%d%d%d%d %d%d%d%d %d%d%d%d%d\n", x_script, x_draft, x_new, x_empty, x_add, x_q, x_qbad, x_pool, x_open,
						x_plain, x_set, x_lim, x_class, x_afx, x_of, x_off, x_gone, x_drop, x_reset, x_stats, x_boot, x_dup, x_del);
					check("caixas criadas: rascunho, lista, quantidade, abrir, vazia", x_script && x_draft && x_new && x_empty && x_add && x_q && x_qbad && x_pool && x_open);
					check("caixas criadas: afixos, só o que pode usar, limites", x_plain && x_set && x_lim && x_class && x_afx);
					check("caixas criadas: item criado, desativado e excluído, queda por nível", x_of && x_off && x_gone && x_drop);
					check("caixas criadas: reinício, cópia, sem padrão, exclusão", x_reset && x_stats && x_boot && x_dup && x_del);
				}
				{   // rascunho (#1216): não é invocado, não nasce, não conta e não vira capanga de quem já está no jogo; descartar apaga tudo
					me("700 criar 1113 Rascunho s=ro_m31236_0a1b2c3d;z=150");
					const bool d_new = has("\"id\":31236,") && has("\"nv\":3") && has("\"ex\":\"n=Rascunho;s=ro_m31236_0a1b2c3d;z=150\"");
					bool d_no = true;
					for (const char* bad : { "criar 1113 Outro s=../x", "criar 1113 Outro z=5000", "criar 1113 Outro w=prontera:1:5", "criar 1113 Outro n=X", "invocar 31236", "desativar 31236", "reativar 31236", "publicar 1113", "publicar 31234",
							"descartar 1113", "descartar 31234", "set 31234 lu=k=4,196,1,10000,0,0,0,2,0,0,31236.0.0.0.0,-1," }) {
						me(std::string("701 ") + bad);
						if (!has("err|")) {
							d_no = false;
							ShowInfo("MGT rascunho aceitou: %s\n", bad);
						}
					}
					d_no = d_no && mob_db.find(31237) == nullptr;
					me("702 criar 0 Capanga");
					me("703 set 31236 dr=501.n.300.0 at=lv.77 ex=n=Rascunho;c=b;w=" + home + ":4:30 lu=k=4,196,1,10000,0,0,0,2,0,0,31237.0.0.0.0,-1,");
					const bool d_set = has("ok|{") && mob_db.find(31236)->lv == 77 && alive(31236) == 0 && !mobnovo_counts(31236, 'b') && mobedit_try_check(31236, "").empty();
					me("704 publicar 31236");
					const bool d_call = has("err|") && has("Capanga");
					me("705 descartar 31237");
					const bool d_used = has("err|") && has("Rascunho");
					me("706 descartar 31236");
					const bool d_gone = has("ok|{") && mob_db.find(31236) == nullptr && mobnovo_state(31236) == 0 && luta_text(31236).empty() && mobnovo_extra(31236).empty() && mobedit_edits(DROPS_OF_MOB, 31236).empty();
					me("707 descartar 31237");
					me("708 criar 1113 Rascunho");   // o número volta limpo
					const bool d_clean = has("\"id\":31236,") && has("\"dh\":0") && has("\"dr\":\"\"") && has("\"at\":\"\"") && has("\"ex\":\"n=Rascunho\"") && mob_db.find(31236)->lv == mob_db.find(1113)->lv;
					me("709 set 31236 ex=n=Rascunho;c=b;w=" + home + ":4:30");
					mobedit_final();
					mob_reload();
					mobedit_init();
					mobnovo_spawns_step();
					const bool d_boot = mobnovo_state(31236) == MOB_DRAFT && alive(31236) == 0;
					me("710 publicar 31236");
					const bool d_pub = has("\"nv\":1") && alive(31236) == 4 && mobnovo_counts(31236, 'b');
					me("711 descartar 31236");
					const bool d_keep = has("err|") && mob_db.find(31236) != nullptr;
					me("712 desativar 31236");
					ShowInfo("MGT rascunho: %d%d%d%d%d%d%d%d%d%d\n", d_new, d_no, d_set, d_call, d_used, d_gone, d_clean, d_boot, d_pub, d_keep);
					check("mobnovo: rascunho, publicar e descartar", d_new && d_no && d_set && d_call && d_used && d_gone && d_clean && d_boot && d_pub && d_keep);
				}
				me("349 desativar 31235");
				map_getmapdata(sd->m)->users -= 1;
				me("350 lista");
				const bool n_list = has("31234") && has("31235");
				sd->m = was_m;
				sd->x = was_x;
				sd->y = was_y;
				sd->prev = was_prev;
				// não deixa nada para os testes seguintes
				for (const char* t : { "luta", "luta_hist", "novo", "extra", "extra_hist", "attr", "attr_hist", "drop", "hist" })
					Sql_Query(mmysql_handle, "DELETE FROM `midgard_mobedit_%s` WHERE `mob_id` IN (1002, 1039, 31234, 31235, 31236)", t);
				mob_db.erase(31236);
				mob_db.erase(31234);
				mob_db.erase(31235);
				mobedit_final();
				mobedit_init();
				ShowInfo("MGT novo: %d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d%d\n", n_look, n_make, n_free, n_zero, n_no, n_call, n_back, n_map, n_out, n_less, n_undo, n_off, n_off2, n_on, n_vis, n_file, n_undo2, n_reset, n_boot, n_reload, n_list);
				check("mobnovo: criar, aparência, mapas, invocar, desativar, histórico, reinício", n_look && n_make && n_free && n_zero && n_no && n_call && n_back && n_map && n_out && n_less && n_undo && n_off && n_off2 && n_on
					&& n_vis && n_file && n_undo2 && n_reset && n_boot && n_reload && n_list);
			}

			// prêmio de MVP (#1081): três prêmios a 100% saem um terço das vezes cada; com 2 sorteios saem dois diferentes
			auto baph = mob_db.find(1039);
			mob_data prize_md = {};
			prize_md.db = baph;
			prize_md.mob_id = 1039;
			const auto prizes0 = baph->mvpitem;
			for (auto& d : baph->mvpitem) {
				d = std::make_shared<s_mob_drop>(*d);
				d->rate = 10000;
			}
			struct s_prizes { std::map<t_itemid, int32> hit; int32 total = 0, repeat = 0; bool on = true; };
			auto draw = [&](int32 n) {
				s_prizes out;
				for (int32 i = 0; i < n; ++i) {
					auto l = baph->mvpitem;
					out.on = mobedit_mvp_roll(prize_md, *sd, l) && out.on;
					std::set<t_itemid> seen;
					for (const auto& d : l) {
						++out.hit[d->nameid];
						++out.total;
						out.repeat += !seen.insert(d->nameid).second;
					}
				}
				return out;
			};
			const size_t kinds = baph->mvpitem.size();
			const s_prizes one = draw(3000);
			bool even = one.hit.size() == kinds;
			for (const auto& [id, n] : one.hit)
				even = even && n > 3000 / static_cast<int32>(kinds) * 85 / 100 && n < 3000 / static_cast<int32>(kinds) * 115 / 100;
			me("313 set 1039 dr=0.m.2.0");
			const bool p_set = has("\"dr\":\"0.m.2.0\"") && mobedit_draws(1039) == 2 && mobedit_items() == "[]";
			const s_prizes two = draw(1000);
			me("314 set 1039 dr=0.m.9.0");
			const s_prizes nine = draw(100);
			baph->mvpitem.back()->rate = 0;   // chance 0 não sai (sem o drop_rate0item, 0,01%)
			baph->mvpitem.front()->rate = 5000;
			me("315 set 1039 dr=0.m.1.0");   // um é o padrão: não é edição
			const bool p_one = has("\"dr\":\"\"") && mobedit_draws(1039) == 0;
			s_prizes low = draw(3000);
			const int32 half_hit = low.hit[baph->mvpitem.front()->nameid];   // 50% contra um de 100%: sai em 25% das mortes
			baph->mvpitem = prizes0;
			const int32 mode0 = battle_config.item_drop_mvp_mode;
			battle_config.item_drop_mvp_mode = 2;
			auto untouched = baph->mvpitem;
			const bool p_mode2 = !mobedit_mvp_roll(prize_md, *sd, untouched) && untouched == prizes0;
			battle_config.item_drop_mvp_mode = mode0;
			me("316 set 1039 dr=0.m.11.0");
			const bool p_big = has("err|O MVP faz");
			me("317 set 1002 dr=0.m.2.0");
			const bool p_not = has("err|Sorteios");
			ie("318 set 2220 dr=0.m.2.0");
			const bool p_item = has("err|");
			me("319 get 1039");
			const bool p_call = has("[0,4,[1101],\"nasce\",0]") && has("[0,6,[1431],\"ate\",3]");
			ShowInfo("MGT premio: tipos %d um %d/%d par %d | dois %d rep %d | nove %d | 50%% %d | %d%d%d%d%d%d%d\n", static_cast<int32>(kinds), one.total, one.repeat, even, two.total, two.repeat, nine.total, half_hit,
				p_set, p_one, p_mode2, p_big, p_not, p_item, p_call);
			check("mobedit: prêmio de MVP em ordem sorteada, um por morte", one.on && one.total == 3000 && even && half_hit > 630 && half_hit < 870 && p_mode2);
			check("mobedit: mais de um sorteio por MVP, sem repetir, no histórico e no Desfazer", p_set && two.total == 2000 && two.repeat == 0 && nine.total == 100 * static_cast<int32>(kinds) && p_one && p_big && p_not && p_item);
			check("mobedui: capangas do Baphomet na ficha", p_call);
			me("320 reset 1039");

			// atributos ao vivo (#1047): cadastro, monstro que já está no mapa, histórico comum com os drops, progresso pelo original
			const auto por = mob_db.find(1002);
			const s_mob_db por0 = *por;
			const int32 live_id = mob_once_spawn(nullptr, map_mapname2mapid("prt_fild08"), 150, 150, "--ja--", 1002, 1, "", SZ_SMALL, AI_NONE);
			mob_data* live = map_id2md(live_id);
			live->status.hp = live->status.max_hp / 2;
			me("330 get 1002");
			const bool a_get = has("\"at\":\"\"") && has("\"o\":{\"lv\":1,") && has(("\"eu\":[" + std::to_string(sd->status.base_level) + ",").c_str()) && has("\"dt\":100");
			const uint32 a_op0 = mobedit_last_op(DROPS_OF_MOB, 1002);
			me("331 set 1002 at=lv.200_hp.1000000_dt.50_at.60000_ma.3000_df.500_de.300_ra.6_el.7_ev.4_sz.2_sp.120_xb.123456789012_mo.67 dr=501.n.300.0");
			const status_data& ps = por->status;
			const bool a_db = por->lv == 200 && ps.max_hp == 1000000 && por->damagetaken == 50 && ps.def == 500 && ps.dex == 300 && ps.race == RC_DEMON && ps.def_ele == ELE_DARK && ps.ele_lv == 4 && ps.size == SZ_BIG
				&& ps.speed == 120 && por->base_exp == 123456789012 && ps.rhw.atk == 54612 * 80 / 100 && ps.rhw.atk2 == 54612 * 120 / 100 && ps.batk == 60000 - 54612 + 200 + ps.str && ps.hit == 200 + 300 + 150
				&& ps.matk_max == ps.int_ + 200 + 3000 * 130 / 100 && (ps.mode & MD_AGGRESSIVE) != 0 && (ps.mode & MD_CANMOVE) == 0 && (ps.mode & MD_IGNOREMELEE) != 0 && rate(1002, false, 501) == 300;
			const bool a_live = live->level == 200 && live->status.max_hp == 1000000 && live->status.hp >= 480000 && live->status.hp <= 520000 && live->damagetaken == 50 && live->status.race == RC_DEMON
				&& live->status.def == 500 && live->status.speed == 120 && live->status.rhw.atk2 == ps.rhw.atk2 && live->status.batk == ps.batk && live->status.matk_max == ps.matk_max && live->status.hit == ps.hit;
			const bool a_orig = mobedit_original_level(*por) == 1 && mobedit_original_race(*por) == RC_PLANT;
			me("332 lista");
			const bool a_list = has("[1002]");
			me("333 hist 1002");
			const bool a_hist = has("\"at\":[[") && has(",\"\",\"lv.200_hp.1000000_") && has("[501,0,-1,0,300,0]");
			me("334 undo 1002");   // um salvamento dos dois volta inteiro
			const bool a_undo = has("\"at\":\"\"") && std::memcmp(&por->status, &por0.status, sizeof(status_data)) == 0 && por->lv == 1 && por->base_exp == por0.base_exp && rate(1002, false, 501) == -1 && live->level == 1
				&& mobedit_last_op(DROPS_OF_MOB, 1002) == a_op0;
			me("335 set 1002 at=hp.777");
			me("336 set 1002 at=hp.777 dr=501.n.300.0");
			me("337 undo 1002");
			const bool a_undo2 = has("\"at\":\"hp.777\"") && rate(1002, false, 501) == -1 && ps.max_hp == 777;
			me("338 set 1002 at=hp.999999_lv.1");
			const bool a_norm = has("\"at\":\"hp.999999\"");
			mob_reload();
			const auto por2 = mob_db.find(1002);
			const bool a_reload = por2->status.max_hp == 999999 && por2->lv == 1;
			midgard::mobedit_final();
			midgard::mobedit_init();
			const bool a_boot = mob_db.find(1002)->status.max_hp == 999999;
			me("339 set 1002 at=hp.0");
			const bool a_min = has("err|O HP vai de");
			me("340 set 1002 at=zz.5");
			const bool a_key = has("err|Lista de atributos");
			me("341 todos");
			const bool a_all = has(("[1002,1,0," + std::to_string(por0.status.max_hp) + ",100,").c_str()) && has("[1039,81,2,");
			me("342 reset 1002");
			const bool a_reset = has("\"at\":\"\"") && mob_db.find(1002)->status.max_hp == por0.status.max_hp && std::memcmp(&mob_db.find(1002)->status, &por0.status, sizeof(status_data)) == 0;
			// rascunho num monstro só (Campo de Treino): o cadastro e os outros não mudam
			const s_mob_db try0 = *mob_db.find(1002);
			const int32 try_id = mob_once_spawn(nullptr, map_mapname2mapid("prt_fild08"), 152, 150, "--ja--", 1002, 1, "", SZ_SMALL, AI_NONE);
			mob_data* tried = map_id2md(try_id);
			mobedit_try(*tried, "lv.250_hp.5000000_dt.10_df.900");
			status_calc_bl(tried, { SCB_DEF });   // um debuff recalcula pela base dele
			const bool t_one = tried->level == 250 && tried->status.max_hp == 5000000 && tried->status.hp == 5000000 && tried->damagetaken == 10 && tried->status.def == 900 && tried->status.hit == 250 + try0.status.dex + 150;
			const bool t_db = std::memcmp(&mob_db.find(1002)->status, &try0.status, sizeof(status_data)) == 0 && mob_db.find(1002)->lv == try0.lv && mobedit_edits(DROPS_OF_MOB, 1002).empty();
			const bool t_bad = !mobedit_try_check(1002, "hp.0").empty() && !mobedit_try_check(99999, "").empty() && mobedit_try_check(1002, "").empty();
			ShowInfo("MGT rascunho: %d%d%d\n", t_one, t_db, t_bad);
			check("mobedui: testar o rascunho muda só o monstro do Campo de Treino", t_one && t_db && t_bad);
			unit_free(tried, CLR_OUTSIGHT);
			const std::string trial = midgard::treino_trial_test();
			ShowInfo("MGT alvo do teste: %s\n", trial.c_str());
			check("treino: alvo do Testar morre e não volta; renasce só com a opção; parado não ataca; imortal luta e não morre; tirar tira", trial == "1111111111");
			{
				block_list* const was_prev = sd->prev;
				block_list inside{};
				const int16 was_m = sd->m;
				sd->m = map_mapname2mapid("prt_fild08");
				sd->prev = &inside;
				const std::string alive_again = midgard::treino_revive_test(*sd);
				ShowInfo("MGT renascer: %s\n", alive_again.c_str());
				check("treino: renascer de graça só morto e só no Campo", alive_again == "1111");
				{   // Monstros do mapa (#1055), num mapa sem ninguém e com linhas nossas, para as contas serem exatas
					const int16 m = map_mapname2mapid("new_1-1");
					map_data& md = *map_getmapdata(m);
					const int16 at_m = sd->m;
					std::vector<spawn_data*> before(std::begin(md.moblist), std::end(md.moblist));
					std::fill(std::begin(md.moblist), std::end(md.moblist), nullptr);
					int16 cx = 0, cy = 0;
					map_search_freecell(nullptr, m, &cx, &cy, -1, -1, 1);
					auto line = [&](int16 id, uint16 qty, int16 x, int16 y, int16 span, uint32 delay) {
						auto* s = static_cast<spawn_data*>(aCalloc(1, sizeof(spawn_data)));
						s->id = id;
						s->m = m;
						s->x = x;
						s->y = y;
						s->xs = s->ys = span;
						s->num = s->num_base = qty;
						s->delay1 = delay;
						s->state.dynamic = true;
						safestrncpy(s->name, "--ja--", NAME_LENGTH);
						safestrncpy(s->filepath, "npc/teste.txt", sizeof(s->filepath));
						map_addmobtolist(m, s);
						mob_add_spawn(id, spawn_info{ md.index, qty });
					};
					auto fill = [&]() {
						line(1002, 5, -1, -1, 0, 5000);
						line(1002, 7, -1, -1, 0, 5000);   // igual à de cima: só a ordem separa
						line(1063, 4, cx, cy, 6, 60000);
						line(1115, 1, -1, -1, 0, 7200000);
					};
					auto mm = [&](const std::string& s) { midgard::mapmobs_ui(0, sd, s.c_str()); };
					auto rev = []() { const std::string& r = midgard::ui_last_reply; const size_t p = r.find("\"rev\":\""); return p == std::string::npos ? std::string("0") : r.substr(p + 7, r.find('"', p + 7) - p - 7); };
					auto alive = [m](int32 id) {
						static int32 want, where, n;
						want = id;
						where = m;
						n = 0;
						map_foreachmob([](mob_data* b, va_list) { n += b->mob_id == want && b->m == where && b->prev != nullptr; return 0; });
						return n;
					};
					auto listed = [&](uint16 id) { const auto s = midgard::mob_spawns(true); const auto it = s.find(md.index); return it == s.end() || it->second.count(id) == 0 ? 0u : it->second.at(id); };
					const uint32 c0 = listed(1002), l0 = listed(1063), d0 = listed(1113);
					const std::shared_ptr<s_player_group> who = sd->group;
					sd->m = m;
					const std::string a0 = "1002:-1:-1:0:0:5000:0:0", a1 = "1002:-1:-1:0:0:5000:0:1", lu = "1063:" + std::to_string(cx) + ":" + std::to_string(cy) + ":6:6:60000:0:0", ed = "1115:-1:-1:0:0:7200000:0:0";
					fill();
					md.users += 1;
					map_spawnmobs(m);
					mm("400 aqui");
					const bool m_read = has(("[\"" + a0 + "\",1002,5,-1,-1,0,0,5,0,").c_str()) && has(("[\"" + a1 + "\",1002,7,").c_str()) && has((lu + "\",1063,4," + std::to_string(cx) + "," + std::to_string(cy) + ",10,10,60,0,").c_str())
						&& has((ed + "\",1115,1,-1,-1,0,0,7200,4,").c_str()) && alive(1002) == 12;
					const std::string r0 = rev(), home = "new_1-1";
					mm("401 salvar " + home + " " + r0 + " e" + a0 + "=9,-,30;r" + a1 + ";a1=1113,6," + std::to_string(cx) + "." + std::to_string(cy) + ".4,20");
					const bool m_set = has("ok|{") && alive(1002) == 9 && alive(1113) == 6 && listed(1002) == c0 + 9 && listed(1113) == d0 + 6 && has((a1 + "\",1002,7,-1,-1,0,0,5,2,").c_str()) && has("\",1113,6,") && rev() != r0;
					const std::string r1 = rev();
					mm("402 salvar " + home + " " + r0 + " -");
					const bool m_rev = has("err|Outro GM") && alive(1002) == 9;
					// menos monstros: os que ficam são os mesmos
					mm("403 salvar " + home + " " + r1 + " e" + a0 + "=3,-,30;e" + lu + "=-,m,-;a1=1113,8," + std::to_string(cx) + "." + std::to_string(cy) + ".4,20");
					const bool m_less = has("ok|{") && alive(1002) == 10 && alive(1113) == 8 && alive(1063) == 4 && listed(1063) == l0 + 4 && has((lu + "\",1063,4,-1,-1,0,0,60,1,").c_str()) && midgard::mapmobs_step() == 0;
					bool m_no = true;
					const std::string r2 = rev();
					for (const std::string& bad : std::initializer_list<std::string>{ "e" + a0 + "=0,-,-", "e" + a0 + "=9999,-,-", "e" + a0 + "=5,-,0", "a1=1002,5,m,-", "a1=1115,1,m,60", "a1=9,5,m,5", "r" + ed, "e" + ed + "=2,-,-", std::string("x1=1"), "e" + a0 + "=5,1.1.61,5",
							"a1=1002,5,m',5", "e" + a0 + "=5,-,5;e" + a0 + "=6,-,5" }) {
						mm("404 salvar " + home + " " + r2 + " " + bad);
						if (!has("err|")) {
							m_no = false;
							ShowInfo("MGT mapa aceitou: %s\n", bad.c_str());
						}
					}
					mm("405 salvar prontera " + r2 + " -");
					m_no = m_no && has("err|Você mudou de mapa");
					sd->group = player_group_db.find(0);
					mm("406 aqui");
					m_no = m_no && has("err|Só GM");
					sd->group = who;
					// @reloadscript: as linhas do jogo voltam como eram e recebem tudo de novo
					auto wipe = [&]() {
						std::vector<int32> gids;
						static std::vector<int32>* out;
						static int32 where;
						out = &gids;
						where = m;
						map_foreachmob([](mob_data* b, va_list) { if (b->m == where) out->push_back(b->id); return 0; });
						for (const int32 id : gids)
							if (mob_data* b = map_id2md(id); b != nullptr)
								unit_free(b, CLR_OUTSIGHT);
						for (spawn_data*& s : md.moblist)
							if (s != nullptr) {
								midgard::mapmobs_count(static_cast<uint32>(s->id), md.index, -static_cast<int32>(s->num));
								aFree(s);
								s = nullptr;
							}
						midgard::mapmobs_reset();
					};
					wipe();
					fill();
					map_spawnmobs(m);
					const bool m_boot = midgard::mapmobs_step() > 0 && alive(1002) == 10 && alive(1113) == 8 && listed(1002) == c0 + 10 && midgard::mapmobs_step() == 0;
					wipe();
					midgard::mapmobs_init();   // reinício do servidor: vem do banco
					fill();
					map_spawnmobs(m);
					const bool m_db = midgard::mapmobs_step() > 0 && alive(1002) == 10 && alive(1113) == 8;
					mm("407 aqui");
					mm("408 salvar " + home + " " + rev() + " e" + a0 + "=5,-,5");   // igual ao jogo: não fica nada gravado
					const bool m_orig = has("ok|{") && alive(1002) == 12 && alive(1113) == 0 && alive(1063) == 4 && listed(1002) == c0 + 12 && listed(1113) == d0 && rev() == r0 && !has("\",1113,");
					ShowInfo("MGT mapa: ler %d gravar %d rev %d menos %d recusas %d reload %d banco %d original %d (1002 %d, 1113 %d, 1063 %d)\n", m_read, m_set, m_rev, m_less, m_no, m_boot, m_db, m_orig, alive(1002), alive(1113), alive(1063));
					if (!m_read)
						ShowInfo("MGT mapa resposta: %.900s\n", midgard::ui_last_reply.c_str());
					check("mapmobs: ler, mudar, tirar, por, recusar, reload, reinicio e voltar ao original", m_read && m_set && m_rev && m_less && m_no && m_boot && m_db && m_orig);
					{   // Editor de NPCs (#1204), no mesmo mapa vazio
						auto ne = [&](const std::string& t) { midgard::npcedit_ui(0, sd, t.c_str()); };
						auto nid = []() { const std::string& r = midgard::ui_last_reply; const size_t q = r.find("\"id\":"); return q == std::string::npos ? std::string("0") : std::to_string(std::atoi(r.c_str() + q + 5)); };
						auto nrev = [](const std::string& id) { const std::string& r = midgard::ui_last_reply; size_t q = r.find("[" + id + ","); if (q == std::string::npos) return std::string("0"); q = r.find(",\"", q) + 2; return r.substr(q, r.find('"', q) - q); };
						auto nd_of = [](const std::string& id) { return npc_name2id(("midgard_npc_" + id).c_str()); };
						const std::string at = std::to_string(cx) + "." + std::to_string(cy), beside = std::to_string(cx + 1) + "." + std::to_string(cy);
						const int32 count0 = md.npc_num;
						ne("500 salvar 0 0 e=1;n=Mestre%20Jos%C3%A9;m=" + home + ";p=" + at + ";d=4;z=2;s=744;f=janela;w=Alquimia;t=Diz%20%22oi%22%20%5C%0A%0Ae%20'tchau'%20%2F%2F%20fim%20%7D");
						const std::string id = nid();
						npc_data* nd = nd_of(id);
						const bool n_new = has("ok|{") && nd != nullptr && nd->m == m && nd->x == cx && nd->y == cy && nd->ud.dir == 4 && nd->size == 2 && nd->class_ == 744 && std::string(nd->name) == "Mestre Jos\xC3\xA9" && nd->u.scr.script != nullptr && md.npc_num == count0 + 1;
						const std::string rv = nrev(id);
						bool n_no = true;
						for (const std::string& bad : std::initializer_list<std::string>{ "e=1;n=B;m=" + home + ";p=" + at + ";d=4;z=0;s=744;f=enfeite", "e=1;n=;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=enfeite", "e=1;n=B;m=nao_existe;p=5.5;d=4;z=0;s=744;f=enfeite",
								"e=1;n=B;m=" + home + ";p=9999.5;d=4;z=0;s=744;f=enfeite", "e=1;n=B;m=" + home + ";p=" + beside + ";d=8;z=0;s=744;f=enfeite", "e=1;n=B;m=" + home + ";p=" + beside + ";d=4;z=0;s=32767;f=enfeite", "e=1;n=B;m=" + home + ";p=" + beside + ";d=4;z=0;s=4001;f=enfeite",
								"e=1;n=B;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=fala", "e=1;n=B;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=janela;w=a%22b", "e=1;n=B%23x;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=enfeite", "e=1;n=B;n=C;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=enfeite", "x" }) {
							ne("501 salvar 0 0 " + bad);
							if (!has("err|")) {
								n_no = false;
								ShowInfo("MGT npc aceitou: %s\n", bad.c_str());
							}
						}
						ne("502 salvar " + id + " 1 e=0;n=B;m=" + home + ";p=" + at + ";d=4;z=0;s=744;f=enfeite");
						n_no = n_no && has("err|Outro GM") && md.npc_num == count0 + 1;
						sd->group = player_group_db.find(0);
						ne("503 lista");
						n_no = n_no && has("err|");
						sd->group = who;
						// vira personagem sentado, ao lado; o antigo sai do mapa
						ne("504 salvar " + id + " " + rv + " e=1;n=Ana;m=" + home + ";p=" + beside + ";d=2;z=0;s=4259;a=0.5.3.2.0.100.0.0.0.0.0.1;f=fala;t=Oi");
						nd = nd_of(id);
						const bool n_look = has("ok|{") && nd != nullptr && nd->x == cx + 1 && nd->vd.look[LOOK_BASE] == 4259 && nd->vd.sex == 0 && nd->vd.look[LOOK_HAIR] == 5 && nd->vd.look[LOOK_HAIR_COLOR] == 3 && nd->vd.look[LOOK_CLOTHES_COLOR] == 2 && nd->vd.look[LOOK_HEAD_TOP] == 100 && nd->vd.dead_sit == 2 && md.npc_num == count0 + 1;
						// @reloadscript e reinício: voltam sozinhos
						if (nd != nullptr)
							npc_unload(nd, true);
						const bool n_back = nd_of(id) == nullptr && midgard::npcedit_step() == 1 && nd_of(id) != nullptr && midgard::npcedit_step() == 0;
						if (nd_of(id) != nullptr)
							npc_unload(nd_of(id), true);
						midgard::npcedit_init();
						const bool n_db = midgard::npcedit_step() >= 1 && nd_of(id) != nullptr && nd_of(id)->vd.dead_sit == 2;
						ne("505 lista");
						ne("506 salvar " + id + " " + nrev(id) + " e=0;n=Ana;m=" + home + ";p=" + beside + ";d=2;z=0;s=1002;f=enfeite");
						const bool n_hide = has(("[" + id + ",0,").c_str()) && nd_of(id) == nullptr && md.npc_num == count0;
						ne("507 salvar " + id + " " + nrev(id) + " e=1;n=Ana;m=" + home + ";p=" + beside + ";d=2;z=1;s=1002;f=enfeite");
						const bool n_mob = nd_of(id) != nullptr && nd_of(id)->class_ == 1002 && nd_of(id)->size == 1;
						const std::string last = nrev(id);
						ne("508 hist " + id);
						const bool n_hist = has("n=Mestre%20Jos%C3%A9;") && has("%27tchau%27");
						ne("509 apagar " + id + " " + last);
						const bool n_del = has("ok|{") && nd_of(id) == nullptr && md.npc_num == count0;
						ne("510 apagados");
						const bool n_gone = has(("[" + id + ",\"").c_str());
						ne("511 lista");
						const bool n_seed = has("Mestre%20Alquimista;m=arpg_hub;p=161.124;d=4;");
						ShowInfo("MGT npc: novo %d recusas %d visual %d volta %d banco %d esconder %d monstro %d hist %d apagar %d apagados %d alquimia %d\n", n_new, n_no, n_look, n_back, n_db, n_hide, n_mob, n_hist, n_del, n_gone, n_seed);
						check("npcedit: criar, recusar, trocar visual, voltar sozinho, esconder, historico e apagar", n_new && n_no && n_look && n_back && n_db && n_hide && n_mob && n_hist && n_del && n_gone && n_seed);
						// Conversa por blocos e arte de canto (#1208, #1209)
						const std::string talk = "e=1;n=Vendedora;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;f=conversa;c=2,kafra_01.bmp;b=";
						const std::string pages = "u=1&t=Oi%0A%22voc%C3%AA%22&o=2:-:Comprar%20po%C3%A7%C3%A3o,3:n10:Presente,4:i501x2:Trocar,5:z100:Viajar,w.Alquimia:-:Fazer%20alquimia,m.prontera.156.180:-:Ir,0:-:Nada|u=2&t=Aqui!&c=0,ep18_maram_01.png&x=z:100&g=i:501:3,h&f=p:1"
							"|u=3&t=Toma&g=z:500&l=1|u=4&t=Feito&x=i:501:2&g=z:50&l=4&f=w:Alquimia|u=5&t=Tchau&f=m:prontera:156:180";
						ne("520 salvar 0 0 " + talk + pages);
						const std::string cid = nid();
						const bool c_new = has("ok|{") && nd_of(cid) != nullptr && nd_of(cid)->u.scr.script != nullptr && has("c=2,kafra_01.bmp;b=u=1&t=Oi%0A%22voc%C3%AA%22&o=2:-:Comprar%20po%C3%A7%C3%A3o,3:nivel~10:Presente,4:item~501~2:Trocar,5:zeny~100:Viajar,w.Alquimia:-:Fazer%20alquimia,m.prontera.156.180:-:Ir,0:-:Nada|u=2&t=Aqui%21&c=0,ep18_maram_01.png&A=cobraz~100,da~501~3,cura~&f=p:1|");
						bool c_no = true;
						for (const std::string& bad : std::initializer_list<std::string>{ "u=1&t=", "u=1&t=a&f=p:9", "u=1&t=a|u=1&t=b", "u=1&t=a&o=0:nivel~0:x", "u=1&t=a&A=nada~1", "u=1&t=a&A=da~501", "u=1&t=a&A=marca~99", "u=1&t=a&A=kafra~&o=0:-:x", "u=1&t=a&A=codigo~mes%20(", "u=1&t=a&A=codigo~%7D", "u=1&t=a&o=0:codigo~1%3B:x", "u=1&t=a&A=ondas~0~5", "u=1&t=a&A=bencao~bless~11~5", "u=1&t=&o=0:-:a", "u=1&t=a&o=0:-:a%3Ab", "u=1&t=a&o=7:-:a", "u=1&t=a&o=w.:-:a", "u=1&t=a&o=w.a-b:-:a", "u=1&t=a&o=m.nao_existe.5.5:-:a", "u=1&t=a&o=m.prontera.0.0:-:a", "u=1&t=a&o=x.a:-:a", "u=1&t=a&x=i:1201:1", "u=1&t=a&g=i:99999999:1", "u=1&t=a&g=z:0",
								"u=1&t=a&x=h", "u=1&t=a&c=0,../x.png", "u=1&t=a&c=3,x.png", "u=1&t=a&f=m:nao_existe:5:5", "u=1&t=a&f=w:a-b", "u=1&t=a&g=i:501:1,i:501:2", "u=1&t=a&l=5", "u=1&t=a&o=0:-:a&f=p:1", "" }) {
							ne("521 salvar " + cid + " " + nrev(cid) + " " + talk + bad);
							if (!has("err|")) {
								c_no = false;
								ShowInfo("MGT conversa aceitou: %s\n", bad.c_str());
							}
							ne("522 lista");
						}
						// roda de verdade: a mesma página como primeira, para não depender de cliques
						const int32 real_id = sd->id;
						const bool was_there = map_id2sd(sd->id) == sd;
						if (!was_there) {
							sd->id = sd->status.account_id;
							sd->type = BL_PC;
							map_addiddb(sd);
						}
						const int32 zeny0 = sd->status.zeny;
						auto talk_to = [&](const std::string& first) {
							ne("523 lista");
							ne("524 salvar " + cid + " " + nrev(cid) + " " + talk + first);
							for (int32 i = 0; i < 2; ++i) {
								if (npc_data* who_npc = nd_of(cid); who_npc != nullptr)
									run_script(who_npc->u.scr.script, 0, sd->id, who_npc->id);
								if (sd->st != nullptr)
									script_free_state(sd->st);
							}
							return sd->status.zeny;
						};
						sd->status.zeny = 1000;
						const int32 once = talk_to("u=31&t=a&g=z:500&l=1"), daily = talk_to("u=32&t=a&x=z:100&g=z:30&l=2"), poor = talk_to("u=33&t=a&x=z:900&g=z:1"), free_ = talk_to("u=34&t=a&g=z:5"), broke = talk_to("u=35&t=a&x=z:99999&g=z:7");
						sd->status.zeny = zeny0;
						// NPC com ofício (#1437): o que abre a janela já atende; falar com ele libera perto dele, nos dois módulos, e a marca manual vence
						bool o_auto = false, o_far = false, o_man = false, o_no = true, o_cfg = false, o_hand = false;
						{
							const int16 m0 = sd->m, x0 = sd->x, y0 = sd->y;
							const int32 npc0 = sd->npc_id;
							sd->m = m;
							sd->x = static_cast<int16>(cx + 5);
							sd->y = static_cast<int16>(cy);
							midgard::set_config_int("alquimia", "npc", 1, "teste");
							midgard::set_config_int("cozinha", "npc", 1, "teste");
							midgard::set_config_int("alquimia", "longe", 275, "teste");   // o Biolo 260 daqui dispensaria o NPC (DEC-106)
							int32 turn = 0;
							auto shut = [&](const std::string& mod) {   // o make recusa por estar longe do NPC?
								sd->npc_id = 0;
								const std::string line = "1 make 1 1 0 0 " + std::string(mod == "cozinha" ? "0 " : "") + "of" + std::to_string(++turn);
								mod == "cozinha" ? midgard::cozinha_ui(0, sd, line.c_str()) : midgard::alquimia_ui(0, sd, line.c_str());
								return has("err|Fale com um ");
							};
							auto click = [&]() {
								if (npc_data* who_npc = nd_of(cid); who_npc != nullptr)
									run_script(who_npc->u.scr.script, 0, sd->id, who_npc->id);
								if (sd->st != nullptr)
									script_free_state(sd->st);
							};
							auto keep = [&](const std::string& what) {
								ne("600 lista");
								ne("601 salvar " + cid + " " + nrev(cid) + " " + talk + what);
								return has("ok|{");
							};
							const std::string both = "u=41&t=a&o=w.Alquimia:-:A,w.Cozinha:-:B,0:-:C", one = "u=41&t=a&o=w.Alquimia:-:A,0:-:C";
							midgard::oficio_clear();
							keep(both);
							const bool before = shut("alquimia") && shut("cozinha");
							const std::string json = midgard::oficio_json(*sd, "cozinha", true);
							click();
							o_auto = before && !shut("alquimia") && !shut("cozinha") && json.find("\"on\":1,\"ok\":0,\"l\":[[") != std::string::npos && json.find("\"" + home + "\"") != std::string::npos;
							sd->x = static_cast<int16>(cx + midgard::OFICIO_PERTO + 5);
							o_far = shut("alquimia") && shut("cozinha");
							midgard::oficio_tick();
							sd->x = static_cast<int16>(cx + 5);
							o_far = o_far && shut("alquimia");   // afastou-se: precisa falar de novo
							midgard::oficio_clear();
							o_man = keep(one) && (click(), !shut("alquimia")) && shut("cozinha");
							o_man = o_man && keep(one + ";O=cozinha") && has(";O=cozinha") && shut("alquimia");   // trocou o NPC: o que ele liberou acabou
							click();
							o_man = o_man && shut("alquimia") && !shut("cozinha") && keep(both + ";O=-") && has(";O=-") && (click(), shut("alquimia")) && shut("cozinha");
							for (const char* bad : { ";O=", ";O=pedreiro", ";O=cozinha,cozinha", ";O=cozinha," })
								o_no = o_no && !keep(both + bad);
							midgard::set_config_int("cozinha", "npc", 0, "teste");
							o_cfg = !shut("cozinha") && shut("alquimia") && midgard::oficio_json(*sd, "cozinha", false) == "{\"on\":0,\"ok\":1,\"l\":[]}";
							midgard::set_config_int("cozinha", "npc", 1, "teste");
							if (npc_data* who_npc = nd_of(cid); who_npc != nullptr) {   // NPC escrito à mão
								midgard::oficio_falou(who_npc->id, sd, "cozinha");
								o_hand = !shut("cozinha") && shut("alquimia");
							}
							midgard::oficio_clear();
							midgard::set_config_int("alquimia", "longe", 260, "teste");
							midgard::set_config_int("alquimia", "npc", 0, "teste");
							midgard::set_config_int("cozinha", "npc", 0, "teste");
							sd->m = m0;
							sd->x = x0;
							sd->y = y0;
							sd->npc_id = npc0;
						}
						ShowInfo("MGT oficio: abre %d longe %d marca %d recusas %d config %d a mao %d\n", o_auto, o_far, o_man, o_no, o_cfg, o_hand);
						check("npcedit: NPC com oficio libera so perto dele, e a configuracao desliga", o_auto && o_far && o_man && o_no && o_cfg && o_hand);
						if (!was_there) {
							map_deliddb(sd);
							sd->id = real_id;
						}
						const bool c_run = once == 1500 && daily == 1430 && poor == 531 && free_ == 541 && broke == 541;
						ne("525 lista");
						// Desenho próprio (#1210)
						auto put_own = [&](const std::string& t) { ne("530 desenho " + t); };
						put_own("0 ro_n_0a1b2c3d Bancada%20de%20alquimia 0");
						const std::string own = nid();
						const int32 own_id = std::atoi(own.c_str());
						const bool s_new = own_id >= 19123 && own_id <= 19998 && has(("[" + own + ",\"ro_n_0a1b2c3d\",\"Bancada%20de%20alquimia\",0]").c_str());
						ne("531 lista");
						ne("532 salvar " + cid + " " + nrev(cid) + " e=1;n=Bancada;m=" + home + ";p=" + beside + ";d=4;z=0;s=" + own + ";f=enfeite");
						const bool s_use = has("ok|{") && nd_of(cid) != nullptr && nd_of(cid)->class_ == own_id && nd_of(cid)->vd.look[LOOK_BASE] == own_id;
						ne("533 tirardesenho " + own);
						bool s_no = has("err|Este desenho está em uso por: Bancada.");
						for (const std::string& bad : std::initializer_list<std::string>{ "0 ro_n_0a1b2c3 X 0", "0 ro_m_0a1b2c3d X 0", "0 ro_n_0a1b2c3G X 0", "0 ro_n_0a1b2c3d %20 0", "0 ro_n_0a1b2c3d X 2", "0 ro_n_0a1b2c3d", "19999 ro_n_0a1b2c3d X 0" }) {
							put_own(bad);
							s_no = s_no && has("err|");
						}
						ne("534 lista");
						ne("535 salvar 0 0 e=1;n=B;m=" + home + ";p=" + at + ";d=4;z=0;s=19900;f=enfeite");
						s_no = s_no && has("err|Este servidor não tem esse desenho.");
						put_own(own + " ro_n_ffffffff Outra%27 1");
						const bool s_swap = has(("[" + own + ",\"ro_n_ffffffff\",\"Outra%27\",1]").c_str()) && nid() == own;
						sd->group = player_group_db.find(0);
						ne("536 desenhos");
						const bool s_all = has("ro_n_ffffffff");
						put_own("0 ro_n_0a1b2c3d X 0");
						s_no = s_no && has("err|Só GM");
						sd->group = who;
						midgard::npcedit_init();
						ne("537 desenhos");
						const bool s_db = has("ro_n_ffffffff");
						midgard::npcedit_step();
						ne("538 lista");
						ne("526 apagar " + cid + " " + nrev(cid));
						ne("539 tirardesenho " + own);
						const bool s_del = has("ok|{") && !has("ro_n_ffffffff");
						put_own("0 ro_n_0a1b2c3d X 0");
						const bool s_fresh = std::atoi(nid().c_str()) == own_id + 1;
						ne("540 tirardesenho " + nid());
						ShowInfo("MGT desenho: novo %d usar %d recusas %d trocar %d todos %d banco %d tirar %d numero novo %d (%d)\n", s_new, s_use, s_no, s_swap, s_all, s_db, s_del, s_fresh, own_id);
						check("npcedit: desenho proprio", s_new && s_use && s_no && s_swap && s_all && s_db && s_del && s_fresh);
						ShowInfo("MGT conversa: nova %d recusas %d rodar %d (%d %d %d %d %d)\n", c_new, c_no, c_run, once, daily, poor, free_, broke);
						check("npcedit: conversa por blocos, arte, limites e cobranca", c_new && c_no && c_run && nd_of(cid) == nullptr);
						// Modelos prontos, script livre, gestos, andar e cena (#1211 a #1214)
						const std::string base = "e=1;n=Modelo;m=" + home + ";p=" + beside + ";d=4;z=0;s=744;";
						ne("550 salvar 0 0 " + base + "f=loja;t=Bem-vindo;l=0,501:50,502:1");
						const std::string mid = nid();
						const auto save = [&](const std::string& t) { ne("551 lista"); ne("552 salvar " + mid + " " + nrev(mid) + " " + t); return has("ok|{"); };
						const auto shop = [&]() { return npc_name2id(("midgard_shop_" + mid).c_str()); };
						const bool m_shop = has("ok|{") && has("lucro") && shop() != nullptr && shop()->subtype == NPCTYPE_SHOP && shop()->u.shop.count == 2 && shop()->u.shop.shop_item[0].nameid == 501 && shop()->u.shop.shop_item[0].value == 50 && npc_shop_discount(shop());
						const bool m_go = save(base + "f=teleporte;g=500.prontera.156.180.Prontera,0.prontera.150.150.Pra%C3%A7a%20%22norte%22") && shop() == nullptr && nd_of(mid) != nullptr;
						const bool m_heal = save(base + "f=curandeiro;t=Pronto;h=1500.1.10,bless,agi,kyrie,magni,gloria,impo,angelus,assum,aspd") && save(base + "f=curandeiro;h=0.1.5,bless");
						const bool m_sign = save(base + "f=placa;t=N%C3%A3o%20pise%20na%20grama");
						ne("553 script " + mid + " " + base + "f=fala;t=Oi");
						const bool m_view = has("ok|{\"s\":\"%09mes%20");
						const bool m_script = save(base + "f=script;k=mes%20%22oi%22%3B%0Aclose%3B%0AOnInit%3A%0A%24%40mgt_oninit%20%3D%207%3B%0Aend%3B") && mapreg_readreg(add_str("$@mgt_oninit")) == 7;
						bool m_no = !save(base + "f=script;k=mes%20%22oi%22%3B%0Aif%20(%20%7B%0Aclose%3B%0A%7D") && has("err|Linha 2: ");
						m_no = m_no && !save(base + "f=script;k=mes%20%22oi%22%3B%0A%7D%0Aclose%3B") && has("err|Linha 2: sobra um }.");
						for (const std::string& bad : std::initializer_list<std::string>{ "f=loja;l=0", "f=loja;l=0,501:0", "f=loja;l=0,501:5,501:6", "f=loja;l=0,99999999:5", "f=teleporte;g=0.nao_existe.5.5.X", "f=teleporte;g=0.prontera.156.180.a%3Ab", "f=teleporte;g=", "f=curandeiro;h=0.0.5", "f=curandeiro;h=0.1.0", "f=curandeiro;h=0.1.5,nada", "f=placa;t=%20", "f=script;k=",
								"f=enfeite;o=31", "f=enfeite;v=a.wav,,b.wav", "f=enfeite;v=a%0A.wav", "f=enfeite;i=1.61.-.", "f=enfeite;i=1.2.999.", "f=enfeite;j=0.1.0.-.", "f=enfeite;j=5.61.1.30", "f=enfeite;y=r.200.9-2.c,5.5,6.6", "f=enfeite;y=a.200.2,5.5.3,9.9", "f=enfeite;r=4.0,1.0.-.", "f=enfeite;y=a.200.2,5.5", "f=enfeite;y=r.200.2.c,5.5", "f=enfeite;y=a.10.2,5.5,9.9", "f=enfeite;y=a.200.2,1.1,2.2", "f=enfeite;y=r.200.2.v,9000.5,5.5" }) {
							if (save(base + bad)) {
								m_no = false;
								ShowInfo("MGT modelo aceitou: %s\n", bad.c_str());
							}
						}
						const std::string spot = ".4.-.";
						const std::string life = "o=2;u=1;i=3.99.2.Oi%21;x=-.0.5.;v=1;j=5.3.1.30,4.2.1.Ol%C3%A1;r=5.1,2.1.-.,-.0.3.Pre%C3%A7o%20bom;y=a.150.0-4," + std::to_string(cx - 3) + "." + std::to_string(cy - 3) + "," + std::to_string(cx + 4) + "." + std::to_string(cy + 3);
						const bool v_save = save(base + "f=enfeite;" + life) && has((";f=enfeite;" + life + "\"").c_str());
						const int32 id_before = sd->id;
						const bool in_db = map_id2sd(sd->id) == sd;
						if (!in_db) {
							sd->id = sd->status.account_id;
							sd->type = BL_PC;
							map_addiddb(sd);
						}
						const int16 m_was = sd->m, x_was = sd->x, y_was = sd->y;
						sd->m = m;
						sd->x = static_cast<int16>(cx + 1);
						sd->y = static_cast<int16>(cy + 2);
						midgard::npcvida_testing = true;
						npc_data* vd = nd_of(mid);
						const std::string gid = vd != nullptr ? std::to_string(vd->id) : "0";
						midgard::npcvida_tick();   // cumprimenta: para e olha
						const bool v_near = midgard::npcvida_last == "@@event npcpose " + gid + " 4 2000 Ol%C3%A1" && vd->ud.dir == 0;
						midgard::npcvida_click(vd->id, sd);
						const bool v_click = midgard::npcvida_last == "@@event npcpose " + gid + " 3 600000 Oi%21" && vd->ud.dir == 0;
						sd->npc_id = vd->id;
						midgard::npcvida_tick();
						const bool v_talk = midgard::npcvida_debug(std::atoi(mid.c_str())).compare(0, 4, "1.0.") == 0;
						sd->npc_id = 0;
						ne("555 vida");
						bool v_base = has(("[" + gid + ",2,1]").c_str());
						// só alguns sons calados (#1255)
						v_base = v_base && save(base + "f=enfeite;v=kafra%20a.wav,b.wav") && has(";v=kafra%20a.wav,b.wav\"") && nd_of(mid) != nullptr && midgard::npcvida_last == "@@event npcpose " + std::to_string(nd_of(mid)->id) + " -3 2";
						ne("556 vida");
						v_base = v_base && has((",0,\"kafra%20a.wav,b.wav\"]"));
						// de novo sem os gestos: sai andando, e parado para quem clica
						const bool v_walk0 = save(base + "f=enfeite;y=a.150.0," + std::to_string(cx - 3) + "." + std::to_string(cy - 3) + "," + std::to_string(cx + 4) + "." + std::to_string(cy + 3));
						const auto walks = [&]() { for (int32 i = 0; i < 80; ++i) { midgard::npcvida_tick(); if (midgard::npcvida_debug(std::atoi(mid.c_str())).compare(0, 4, "0.1.") == 0) return true; usleep(100000); } return false; };
						vd = nd_of(mid);
						const bool v_walk = v_walk0 && walks();
						midgard::npcvida_click(vd->id, sd);
						const bool v_stop = midgard::npcvida_debug(std::atoi(mid.c_str())).compare(0, 4, "1.0.") == 0;
						bool v_route = save(base + "f=enfeite;y=r.150.1-3.c," + beside + "," + at + ".0," + std::to_string(cx + 1) + "." + std::to_string(cy + 2) + ".2-5") && has(".2-5\"") && walks();
						// passa direto: o destino muda antes de ele parar no ponto
						v_route = v_route && save(base + "f=enfeite;y=r.150.0.c," + beside + "," + at + "," + std::to_string(cx + 1) + "." + std::to_string(cy + 2)) && walks();
						vd = nd_of(mid);
						const int16 to_x = vd->ud.to_x, to_y = vd->ud.to_y;
						vd->ud.walkpath.path_pos = static_cast<unsigned char>(vd->ud.walkpath.path_len - 1);
						midgard::npcvida_flow();
						v_route = v_route && vd->ud.state.change_walk_target == 1 && (vd->ud.to_x != to_x || vd->ud.to_y != to_y);
						// o formato antigo de "alguém por perto" continua lido
						v_route = v_route && save(base + "f=enfeite;j=5.4.2.1.Ol%C3%A1") && has(";j=5.0.0.30,4.2.1.Ol%C3%A1\"");
						midgard::npcvida_testing = false;
						sd->m = m_was;
						sd->x = x_was;
						sd->y = y_was;
						if (!in_db) {
							map_deliddb(sd);
							sd->id = id_before;
						}
						// cena: os dois mudam juntos, um para a célula do outro
						const bool q_a = save(base + "f=enfeite;q=Bancada");
						ne("560 salvar 0 0 e=1;n=Par;m=" + home + ";p=" + at + ";d=4;z=0;s=744;f=enfeite;q=Bancada");
						const std::string pid = nid();
						ne("561 lista");
						ne("562 levar " + pid + " " + nrev(pid) + " " + home + " " + std::to_string(cx + 1) + " " + std::to_string(cy));
						const bool q_move = q_a && has("ok|{") && nd_of(pid) != nullptr && nd_of(pid)->x == cx + 1 && nd_of(mid) != nullptr && nd_of(mid)->x == cx + 2;
						ne("563 levar " + pid + " " + nrev(pid) + " nao_existe 5 5");
						const bool q_no = has("err|") && nd_of(mid) != nullptr && nd_of(mid)->x == cx + 2;
						// artes de canto com nome, trocar e apagar
						ne("570 arte ro_c_0a1b2c3d.png Mestre%20%C3%A0%20mesa");
						bool a_ok = has("[\"ro_c_0a1b2c3d.png\",\"Mestre%20%C3%A0%20mesa\",0]") && save("e=1;n=Modelo;m=" + home + ";p=" + std::to_string(cx + 2) + "." + std::to_string(cy) + ";d=4;z=0;s=744;f=conversa;c=2,ro_c_0a1b2c3d.png;b=u=1&t=Oi&c=0,ro_c_0a1b2c3d.png");
						ne("571 trocararte ro_c_0a1b2c3d.png ro_c_ffffffff.png");
						a_ok = a_ok && has("\"n\":1") && has("[\"ro_c_0a1b2c3d.png\",\"Mestre%20%C3%A0%20mesa\",1]") && has("[\"ro_c_ffffffff.png\",\"Mestre%20%C3%A0%20mesa\",0]");
						ne("572 lista");
						a_ok = a_ok && has("c=2,ro_c_ffffffff.png;b=u=1&t=Oi&c=0,ro_c_ffffffff.png") && !has("ro_c_0a1b2c3d.png");
						ne("573 tirararte ro_c_ffffffff.png");
						a_ok = a_ok && has("\"n\":1");
						midgard::npcedit_init();
						ne("574 artes");
						a_ok = a_ok && has("[\"ro_c_ffffffff.png\",\"Mestre%20%C3%A0%20mesa\",1]");
						midgard::npcedit_step();
						ne("575 lista");
						a_ok = a_ok && !has("ro_c_ffffffff") && nd_of(mid) != nullptr;
						for (const std::string& bad : std::initializer_list<std::string>{ "arte kafra_01.bmp X", "arte ro_c_0a1b2c3d.png %20", "arte ro_c_0a1b2c3G.png X", "trocararte ro_c_0a1b2c3d.png ro_c_0a1b2c3d.png", "tirararte ../x.png" }) {
							ne("576 " + bad);
							a_ok = a_ok && has("err|");
						}
						check("npcedit: artes com nome, trocar e apagar", a_ok);
						// vários lugares (#1505): um NPC só; os limites são os mesmos em todos, e a loja é uma só
						ne("580 lista");
						const std::string spots = "e=1;n=Modelo;m=" + home + ";p=" + std::to_string(cx + 2) + "." + std::to_string(cy) + ";d=4;z=0;s=744;", more = ";P=" + home + "." + std::to_string(cx + 3) + "." + std::to_string(cy) + ".2," + home + "." + std::to_string(cx + 4) + "." + std::to_string(cy) + ".6";
						const auto at_of = [&](int32 k) { return npc_name2id(("midgard_npc_" + mid + "_" + std::to_string(k)).c_str()); };
						const int32 k_count = md.npc_num;
						const bool k_ok = save(spots + "f=conversa;b=u=7&t=a&g=z:500&l=1" + more) && has((more + "\",\"11\"]").c_str()) && md.npc_num == k_count + 2 && at_of(1) != nullptr && at_of(1)->x == cx + 3 && at_of(1)->ud.dir == 2 && at_of(2) != nullptr && at_of(2)->x == cx + 4;
						const int32 k_sd = sd->id, k_zeny = sd->status.zeny;
						const bool k_db = map_id2sd(sd->id) == sd;
						if (!k_db) {
							sd->id = sd->status.account_id;
							sd->type = BL_PC;
							map_addiddb(sd);
						}
						sd->status.zeny = 1000;
						for (npc_data* who_npc : { at_of(1), nd_of(mid), at_of(2) }) {   // "uma vez" vale para os três juntos
							if (who_npc != nullptr)
								run_script(who_npc->u.scr.script, 0, sd->id, who_npc->id);
							if (sd->st != nullptr)
								script_free_state(sd->st);
						}
						const bool k_run = sd->status.zeny == 1500;
						sd->status.zeny = k_zeny;
						if (!k_db) {
							map_deliddb(sd);
							sd->id = k_sd;
						}
						bool k_no = true;
						for (const std::string& bad : std::initializer_list<std::string>{ ";P=nao_existe.5.5.4", ";P=" + home + "." + std::to_string(cx + 2) + "." + std::to_string(cy) + ".4", ";P=" + home + ".9000.5.4", ";P=" + home + ".5.5", ";P=" + home + ".5.5.8", ";P=" + home + "." + std::to_string(cx + 1) + "." + std::to_string(cy) + ".4" }) {
							if (save(spots + "f=enfeite" + bad)) {
								k_no = false;
								ShowInfo("MGT lugares aceitou: %s\n", bad.c_str());
							}
						}
						if (at_of(1) != nullptr)
							npc_unload(at_of(1), true);
						const bool k_back = at_of(1) == nullptr && midgard::npcedit_step() == 1 && at_of(1) != nullptr && midgard::npcedit_step() == 0;
						ne("581 ir " + mid + " 3");
						k_no = k_no && has("err|");
						ne("586 quem " + std::to_string(at_of(2) != nullptr ? at_of(2)->id : 0));
						const bool k_who_is = has(("ok|{\"id\":" + mid + ",\"k\":2}").c_str()) && (ne("587 quem 110000000"), has("ok|{\"id\":0,\"k\":0}"));
						const bool k_less = save(spots + "f=loja;l=0,501:50;P=" + home + "." + std::to_string(cx + 3) + "." + std::to_string(cy) + ".2") && at_of(1) != nullptr && at_of(2) == nullptr && md.npc_num == k_count + 1 && midgard::npcedit_step() == 0;
						midgard::s_oficio_npc k_who;
						const bool k_shop = shop() != nullptr && midgard::npcedit_loja("midgard_shop_" + mid, k_who) && k_who.name == "Modelo" && !midgard::npcedit_loja("nada", k_who);
						// as cópias da primeira versão viram lugares do original; a que o GM tinha mudado vira um NPC à parte
						Sql_QueryStr(mmysql_handle, ("INSERT INTO `midgard_npcedit` (`x`, `por`, `at`) VALUES ('e=1;n=Modelo;m=" + home + ";p=" + std::to_string(cx + 4) + "." + std::to_string(cy) + ";d=6;z=0;s=744;f=copia;I=" + mid + "','npcedit',UTC_TIMESTAMP()),('e=1;n=Outro;m=" + home + ";p=" + std::to_string(cx + 5) + "." + std::to_string(cy) + ";d=6;z=0;s=744;f=copia;I=" + mid + "','npcedit',UTC_TIMESTAMP())").c_str());
						ne("582 lista");
						midgard::npcedit_init();
						midgard::npcedit_step();
						ne("583 lista");
						const bool k_join = at_of(2) != nullptr && at_of(2)->x == cx + 4 && at_of(2)->ud.dir == 6 && !has("f=copia") && has("n=Outro;") && has((";p=" + std::to_string(cx + 5) + "." + std::to_string(cy) + ";d=6;z=0;s=744;f=loja;l=0,501:50\"").c_str());
						bool k_free = false;
						{   // tira o "Outro"
							const std::string& r = midgard::ui_last_reply;
							const size_t o_at = r.rfind('[', r.find("n=Outro;"));
							const std::string oid = std::to_string(std::atoi(r.c_str() + o_at + 1));
							// um NPC desligado por script (o Tool Dealer do mod, 2026-12-27) não ocupa a célula
							npc_data* o_nd = npc_name2id(("midgard_npc_" + oid).c_str());
							const std::string o_cell = spots + "f=enfeite;P=" + home + "." + std::to_string(cx + 5) + "." + std::to_string(cy) + ".4";
							k_free = o_nd != nullptr && !save(o_cell) && npc_enable(*o_nd, NPCVIEW_DISABLE) && save(o_cell);
							save(spots + "f=enfeite");
							ne("585 lista");
							ne("584 apagar " + oid + " " + nrev(oid));
						}
						ShowInfo("MGT lugares: por %d rodar %d recusas %d volta %d tirar %d loja %d juntar %d livre %d\n", k_ok, k_run, k_no, k_back, k_less, k_shop, k_join, k_free);
						check("npcedit: um NPC em varios lugares", k_ok && k_run && k_no && k_back && k_who_is && k_less && k_shop && k_join && k_free);
						{   // #1576: um pacote cortado ao meio espera o resto; antes, o rAthena derrubava a conexao
							int32 f_fd = MAXCONN - 1;
							while (f_fd > 1 && session[f_fd] != nullptr)
								--f_fd;
							socket_data* const f_old = session[f_fd];
							socket_data f_s{};
							std::vector<uint8> f_buf(32768, 0);
							f_buf[0] = 0xf0;
							f_buf[1] = 0x0c;
							f_buf[2] = 8511 & 0xff;
							f_buf[3] = 8511 >> 8;
							f_s.rdata = f_buf.data();
							f_s.max_rdata = f_buf.size();
							f_s.session_data = sd;
							session[f_fd] = &f_s;
							block_list* const f_prev = sd->prev;
							const auto f_key = sd->cryptKey;
							const auto f_sdfd = sd->fd;
							sd->prev = nullptr;   // fora do mapa: o pacote inteiro e lido e jogado fora
							sd->cryptKey = 0;
							f_s.rdata_size = 3732;
							default_func_parse(f_fd);
							const bool f_wait = f_s.flag.eof == 0 && f_s.rdata_pos == 0;
							f_s.rdata_size = 8511;
							sd->cryptKey = 0;
							default_func_parse(f_fd);
							const bool f_done = f_s.flag.eof == 0 && f_s.rdata_pos == 8511;
							sd->prev = f_prev;
							sd->cryptKey = f_key;
							sd->fd = f_sdfd;
							session[f_fd] = f_old;
							ShowInfo("MGT pacote cortado: espera %d le %d\n", f_wait, f_done);
							check("ponte: pacote cortado ao meio espera o resto", f_wait && f_done);
						}
						ne("585 lista");
						save(spots + "f=enfeite");
						// peças da conversa (épico 94): condições, ações, marcas, código, missões, ondas, quem vê e conversa que começa sozinha
						{
							const int32 p_sd = sd->id, p_zeny = sd->status.zeny, p_lv = sd->status.base_level;
							const int16 p_m = sd->m, p_x = sd->x, p_y = sd->y;
							const bool p_db = map_id2sd(sd->id) == sd;
							if (!p_db) {
								sd->id = sd->status.account_id;
								sd->type = BL_PC;
								map_addiddb(sd);
							}
							sd->m = m;
							sd->x = static_cast<int16>(cx);
							sd->y = static_cast<int16>(cy);
							const auto play = [&](const std::string& what) {
								ne("590 lista");
								if (!save(spots + "f=conversa;" + what)) {
									ShowInfo("MGT pecas recusou %s: %.200s\n", what.c_str(), midgard::ui_last_reply.c_str());
									return false;
								}
								if (npc_data* who_npc = nd_of(mid); who_npc != nullptr)
									run_script(who_npc->u.scr.script, 0, sd->id, who_npc->id);
								if (sd->st != nullptr)
									script_free_state(sd->st);
								return true;
							};
							ne("591 marca 0 Ajudou%20o%20ferreiro 0 0");
							const std::string mk = nid();
							bool g_mark = has(("[" + mk + ",\"Ajudou%20o%20ferreiro\",0,0]").c_str());
							ne("592 marca 0 Ajudou%20o%20ferreiro 1 1");
							g_mark = g_mark && has("err|Já existe");
							ne("593 marca 0 Di%C3%A1ria 1 1");
							const std::string md2 = nid();
							const auto val = [&](const std::string& what) { return midgard::mark_get(*sd, std::atoi(what.c_str())); };
							const auto cond = [&](const std::string& what) { return midgard::conds_ok(*sd, what, 0); };
							sd->status.zeny = 1000;
							g_mark = g_mark && play("b=u=1&t=a&A=marca~" + mk + ",soma~" + mk + "~4,marca~" + md2 + ",daz~50") && val(mk) == 5 && val(md2) == 1 && sd->status.zeny == 1050 && cond("marca~" + mk + "+conta~" + mk + "~5") && !cond("semmarca~" + mk);
							g_mark = g_mark && pc_setreg2(sd, ("#NM" + md2 + "d").c_str(), 20200101) && val(md2) == 0;   // de outro dia: não vale mais
							g_mark = g_mark && play("b=u=1&t=a&A=tira~" + mk) && val(mk) == 0;
							ne("594 tiramarca " + mk);
							g_mark = g_mark && has("err|Está em uso por: Modelo.");
							sd->status.base_level = 60;
							const bool g_cond = cond("nivel~60") && !cond("nivel~61") && cond("zeny~1050+nivel~10") && !cond("zeny~1051") && cond("codigo~Zeny%20%3E%201000") && !cond("codigo~Zeny%20%3E%202000") && cond("dia~1111111") && cond("hora~0~24") && cond("sorte~100") && !cond("item~501~30000")
								&& !cond("nada~1") && cond("sexo~" + std::to_string(sd->status.sex)) && !cond("cla~") && [&]() {
									const uint64 was = sd->class_;
									sd->class_ = pc_jobid2mapid(JOB_RUNE_KNIGHT);
									const bool got = cond("classe~7") && cond("classe~1") && cond("classe~4054") && !cond("classe~4252") && !cond("classe~2") && !cond("classe~14") && cond("grau~2") && !cond("grau~3");
									sd->class_ = was;
									return got;
								}();
							// tudo ou nada: falta o item, e nem o zeny sai
							bool g_act = play("b=u=1&t=a&A=cobraz~100,cobra~501~30000,daz~7") && sd->status.zeny == 1050;
							g_act = g_act && play("b=u=1&t=&A=cobraz~50,codigo~Zeny%20%2B%3D%205%3B") && sd->status.zeny == 1005;
							// desvio: a fala muda conforme o jogador, e o código enxerga as variáveis da conversa
							g_act = g_act && play("b=u=1&t=Ol%C3%A1%20%7Bnome%7D%2C%20%7B%3DBaseLevel%2B1%7D&D=2:nivel~60,3:sorte~100&f=p:3|u=2&t=&A=daz~1,codigo~.%40x%20%3D%2010%3B&f=p:4|u=3&t=&A=daz~500|u=4&t=&D=5:codigo~.%40x%20%3D%3D%2010&A=daz~500|u=5&t=&A=daz~2") && has("&D=2:nivel~60,3:sorte~100&") && sd->status.zeny == 1008;
							// prepara (#1578): o codigo roda antes dos desvios da mesma fala
							g_act = g_act && play("b=u=1&t=&D=2:codigo~.%40y%20%3D%3D%207&A=prepara~.%40y%20%3D%207%3B,daz~500|u=2&t=&A=daz~2") && has("prepara~") && sd->status.zeny == 1010;
							sd->status.zeny = 1005;
							ne("595 peca 0 Pagar%20dez Zeny%20%2B%3D%2010%3B");
							const std::string pc_id = nid();
							g_act = g_act && has("ok|{") && play("b=u=1&t=&A=meu~" + pc_id) && sd->status.zeny == 1015;
							ne("596 peca " + pc_id + " Pagar%20vinte Zeny%20%2B%3D%2020%3B");
							midgard::npcedit_step();
							if (npc_data* who_npc = nd_of(mid); who_npc != nullptr)
								run_script(who_npc->u.scr.script, 0, sd->id, who_npc->id);
							if (sd->st != nullptr)
								script_free_state(sd->st);
							g_act = g_act && sd->status.zeny == 1035;   // mudou no catálogo, mudou no NPC
							ne("597 tirapeca " + pc_id);
							g_act = g_act && has("err|Está em uso");
							ne("598 peca 0 Ruim mes%20(");
							g_act = g_act && has("err|");
							// todas as ações viram um script que compila
							ne("599 lista");
							const std::string every = "b=u=1&t=a&A=exp~10~10,sorteio~501~1~50~502~2~50,troca~501~2~502~1,senha~abra,pede~" + mk + "~1~9,bencao~bless~10~5,zera~3,muda~7,montaria~,carrinho~,falcao~,salva~-~0~0,salva~prontera~156~180,ident~,mapa~prontera~156~180,efeito~42,espera~2,avisa~Oi%20%22voc%C3%AA%22&f=p:2|u=2&t=b&A=kafra~";
							const bool g_all = save(spots + "f=conversa;" + every) || (ShowInfo("MGT pecas: %.300s\n", midgard::ui_last_reply.c_str()), false);
							// missão: aceitar, matar, entregar, repetir amanhã
							ne("600 missao 0 n=Ca%C3%A7ar%20Poring;d=Traga;k=1002.2;i=;r=1;h=0");
							const std::string qs = nid();
							const int32 qid = std::atoi(qs.c_str());
							bool g_quest = qid >= 970001 && quest_search(qid) != nullptr && midgard::mission_state(*sd, qid) == 0;
							g_quest = g_quest && play("b=u=1&t=a&A=missao~" + qs) && midgard::mission_state(*sd, qid) == 1 && cond("missao~" + qs + "~1") && midgard::mission_missing(*sd, qid).find("2 Poring") != std::string::npos;
							g_quest = g_quest && play("b=u=1&t=a&A=entrega~" + qs + ",daz~100") && sd->status.zeny == 1035;
							for (int32 i = 0; i < sd->num_quests; ++i)
								if (sd->quest_log[i].quest_id == qid)
									sd->quest_log[i].count[0] = 2;
							g_quest = g_quest && midgard::mission_state(*sd, qid) == 2 && play("b=u=1&t=a&A=entrega~" + qs + ",daz~100") && sd->status.zeny == 1135 && midgard::mission_state(*sd, qid) == 3;
							pc_setreg2(sd, ("NQ" + qs).c_str(), 20200101);
							g_quest = g_quest && midgard::mission_state(*sd, qid) == 0;
							ne("601 missao 0 n=Vazia;d=;r=0;h=0");
							g_quest = g_quest && has("err|Diga o que a missão pede");
							ne("602 lista");
							save(spots + "f=enfeite");
							ne("603 tiramissao " + qs);
							g_quest = g_quest && has("ok|{");
							// quem vê: some só para quem não cumpre; e a conversa que começa sozinha
							midgard::npcvida_testing = true;
							bool g_see = save(spots + "f=conversa;b=u=1&t=&A=daz~3;V=nivel~61;H=0!nivel~1;T=5.1000.1");
							const int32 z0 = sd->status.zeny;
							midgard::npcedit_visto();
							g_see = g_see && nd_of(mid) != nullptr && npc_is_cloaked(nd_of(mid), sd) && sd->status.zeny == z0;
							sd->status.base_level = 61;
							midgard::npcedit_visto();
							g_see = g_see && !npc_is_cloaked(nd_of(mid), sd) && sd->status.zeny == z0 + 3;
							midgard::npcedit_visto();
							g_see = g_see && sd->status.zeny == z0 + 3;
							midgard::npcvida_testing = false;
							// migração: acha o corpo certo no meio do arquivo
							std::string body;
							const bool g_from = midgard::npcmigra_corpo("// {\nprontera,1,1,4\tscript\tA#1::Outro\t1,{\n\tmes \"}\"; // }\n}\nprontera,2,2,4\tscript\tB\t2,{\n\tmes \"b\";\n\tif (1) { close; }\n}\n", "B", body) && body == "\n\tmes \"b\";\n\tif (1) { close; }\n"
								&& midgard::npcmigra_corpo("prontera,1,1,4\tscript\tA#1::Outro\t1,1,1,{\n\tmes \"}\"; // }\n}\n", "Outro", body) && body == "\n\tmes \"}\"; // }\n" && !midgard::npcmigra_corpo("x", "Outro", body);
							// o NPC do jogo some com o nosso no mapa e tambem com o nosso desligado; volta quando deixa de ser substituido (#1579)
							// nome interno repetido: o rAthena renomeia o segundo, e o arquivo so se acha pelo lugar (os dois "Job Master", #1580)
							const std::string twice = "yuno,150,150,4\tscript\tDois\t1,{\n\tmes \"a\";\n}\nyuno,151,150,4\tscript\tDois\t1,{\n\tmes \"b\";\n}\n";
							bool g_twin = midgard::npcmigra_corpo(twice, "1_9_151_150", body, "yuno,151,150") && body == "\n\tmes \"b\";\n" && !midgard::npcmigra_corpo(twice, "1_9_151_150", body) && !midgard::npcmigra_corpo(twice, "1_9_151_15", body, "yuno,151,15");
							if (npc_data* k = npc_name2id("kaf_yuno"); k != nullptr) {
								char k_ex[NPC_NAME_LENGTH + 1];
								safestrncpy(k_ex, k->exname, sizeof(k_ex));
								const std::string k_at = "=yuno," + std::to_string(k->x) + "," + std::to_string(k->y);
								g_twin = g_twin && midgard::npcmigra_nome(*k) == "kaf_yuno";
								safestrncpy(k->exname, "1_9_152_187", sizeof(k->exname));
								g_twin = g_twin && midgard::npcmigra_nome(*k) == k_at && midgard::npcmigra_acha(k_at) == k && midgard::npcmigra_acha("=yuno,1,1") == nullptr;
								safestrncpy(k->exname, k_ex, sizeof(k->exname));
							}
							// texto grande, em pedacos
							const std::string long_text = spots + "f=script;k=" + std::string(45000, 'a') + "%3D1%3B";
							ne("604 lista");
							for (size_t i = 0; i * 28000 < long_text.size(); ++i)
								ne("605 parte " + std::to_string(i) + " " + long_text.substr(i * 28000, 28000));
							ne("606 script 0 *");
							g_twin = g_twin && has("ok|{\"s\":\"aaaa") && midgard::ui_last_reply.size() > 45000 && (ne("607 script 0 *"), has("err|"));
							const auto kafra_gone = [&]() { midgard::npcedit_step(); const npc_data* k = npc_name2id("kaf_yuno"); return k != nullptr && k->is_invisible; };
							const bool g_swap = !kafra_gone() && save(spots + "f=enfeite;X=kaf_yuno") && kafra_gone() && save("e=0" + spots.substr(3) + "f=enfeite;X=kaf_yuno") && nd_of(mid) == nullptr && kafra_gone()
								&& save(spots + "f=enfeite") && !kafra_gone();
							sd->status.zeny = p_zeny;
							sd->status.base_level = p_lv;
							sd->m = p_m;
							sd->x = p_x;
							sd->y = p_y;
							if (!p_db) {
								map_deliddb(sd);
								sd->id = p_sd;
							}
							ShowInfo("MGT pecas: marcas %d condicoes %d acoes %d todas %d missao %d ver %d migrar %d trocar %d\n", g_mark, g_cond, g_act, g_all, g_quest, g_see, g_from, g_swap && g_twin);
							check("npcedit: pecas da conversa", g_mark && g_cond && g_act && g_all && g_quest && g_see && g_from && g_swap && g_twin);
							ne("604 lista");
							save(spots + "f=enfeite");
						}
						if (std::ifstream mig("npc/test/migrados.txt"); mig) {   // #1514: as conversas que o conversor monta compilam?
							int32 good = 0, bad = 0;
							for (std::string line; std::getline(mig, line);) {
								ne("604 lista");
								if (save(spots + line))
									++good;
								else if (++bad <= 60)
									ShowInfo("MGT migrado recusado: %.160s || %.300s\n", midgard::ui_last_reply.c_str(), line.c_str());
							}
							ShowInfo("MGT migrados: %d compilam, %d nao\n", good, bad);
							ne("604 lista");
							save(spots + "f=enfeite");
						}
						// NPCs do arpg_hub (#1506): todos no mundo, com script que compila, e o Master Buffer achado pelo nome antigo
						{
							const char* const names[] = { "Master Buffer", "Tool Dealer", "Reset Girl", "Plagiarism Master", "Kafra", "Return to Prontera" };
							bool h_all = true;
							const int16 hm = map_mapname2mapid("arpg_hub");
							const auto on_map = [](int16 at_m, const char* what) {
								const map_data* there = at_m >= 0 ? map_getmapdata(at_m) : nullptr;
								for (int32 i = 0; there != nullptr && i < there->npc_num; ++i)
									if (std::strcmp(there->npc[i]->name, what) == 0 && std::strncmp(there->npc[i]->exname, "midgard_npc_", 12) == 0)
										return true;
								return false;
							};
							for (const char* what : names)
								if (!on_map(hm, what)) {
									h_all = false;
									ShowInfo("MGT hub falta: %s\n", what);
								}
							const int16 pm = map_mapname2mapid("prontera");
							for (const char* what : { "Master Buffer", "Tool Dealer", "Reset Girl", "Plagiarism Master", "ARPG Hub Teleporter" })
								if (!on_map(pm, what)) {
									h_all = false;
									ShowInfo("MGT prontera falta: %s\n", what);
								}
							npc_data* buf = midgard::npcedit_acha(midgard::NPC_BUFFER);
							const bool h_buf = buf != nullptr && buf->m == hm && midgard::npcedit_acha("Master Buffer") != nullptr && midgard::npcedit_acha("nada disso") == nullptr;
							const bool h_run = buf != nullptr && [&]() {
								const int32 old_id = sd->id;
								const bool db = map_id2sd(sd->id) == sd;
								if (!db) {
									sd->id = sd->status.account_id;
									sd->type = BL_PC;
									map_addiddb(sd);
								}
								sd->battle_status.hp = std::max<uint32>(sd->battle_status.hp, 1);
								run_script(buf->u.scr.script, 0, sd->id, buf->id);
								const bool got = sd->sc.getSCE(SC_BLESSING) != nullptr && sd->sc.getSCE(SC_ANGELUS) != nullptr;
								if (sd->st != nullptr)
									script_free_state(sd->st);
								if (!db) {
									map_deliddb(sd);
									sd->id = old_id;
								}
								return got;
							}();
							// salvar de novo cada um, so com a direcao trocada: nenhum pode esbarrar num lugar em que ninguem mexeu (o de Yuno divide a celula com uma Kafra)
							int32 h_saved = 0;
							bool h_yuno = false;
							for (const char* what : { "n=Master%20Buffer;", "n=Tool%20Dealer;", "n=Reset%20Girl;", "n=Plagiarism%20Master;", "n=ARPG%20Hub%20Teleporter;", "n=Kafra;" }) {
								ne("590 lista");
								const std::string all = midgard::ui_last_reply;
								const size_t from = all.find(std::string("\"e=1;") + what);
								if (from == std::string::npos)
									continue;
								const size_t row = all.rfind('[', from);
								std::string text = all.substr(from + 1, all.find('"', from + 1) - from - 1);
								const std::string hid = std::to_string(std::atoi(all.c_str() + row + 1));
								h_yuno = h_yuno || text.find("yuno.152.187") != std::string::npos;
								const size_t dir = text.find(";d=");
								text[dir + 3] = text[dir + 3] == '2' ? '6' : '2';
								ne("591 salvar " + hid + " " + nrev(hid) + " " + text);
								if (has("ok|{"))
									++h_saved;
								else
									ShowInfo("MGT hub nao salva %s %.200s\n", what, midgard::ui_last_reply.c_str());
							}
							int32 h_kafra = 0;
							if (const int16 ym = map_mapname2mapid("yuno"); ym >= 0)
								for (int32 i = 0; i < map_getmapdata(ym)->npc_num; ++i)
									if (const npc_data* yn = map_getmapdata(ym)->npc[i]; yn != nullptr && yn->x == 152 && yn->y == 187)
										++h_kafra;
							ShowInfo("MGT hub salvar de novo: %d de 6, yuno no texto %d, npcs na celula de yuno %d\n", h_saved, h_yuno, h_kafra);
							ShowInfo("MGT hub: todos %d nome antigo %d buffs %d\n", h_all, h_buf, h_run);
							check("npcedit: NPCs do arpg_hub", h_all && h_buf && h_run && h_saved == 6 && h_yuno && h_kafra >= 2);
						}
						ne("564 lista");
						ne("565 apagar " + pid + " " + nrev(pid));
						ne("566 apagar " + mid + " " + nrev(mid));
						ShowInfo("MGT modelos: loja %d teleporte %d cura %d placa %d ver %d script %d recusas %d\n", m_shop, m_go, m_heal, m_sign, m_view, m_script, m_no);
						check("npcedit: modelos prontos e script livre", m_shop && m_go && m_heal && m_sign && m_view && m_script && m_no);
						ShowInfo("MGT vida: gravar %d perto %d clicar %d conversa %d normal %d andar %d parar %d rota %d cena %d recusa %d\n", v_save, v_near, v_click, v_talk, v_base, v_walk, v_stop, v_route, q_move, q_no);
						check("npcedit: gestos, andar e cena", v_save && v_near && v_click && v_talk && v_base && v_walk && v_stop && v_route && q_move && q_no && nd_of(mid) == nullptr);
					}
					wipe();
					md.users -= 1;
					std::copy(before.begin(), before.end(), std::begin(md.moblist));
					sd->m = at_m;
				}
				if (npc_name2id("cacadas_ctrl") != nullptr) {   // Caçadas: #1095 e #1186
					const int32 was_id = sd->id;
					sd->id = sd->status.account_id;
					sd->type = BL_PC;
					map_addiddb(sd);
					auto ok = []() { return mapreg_readreg(reference_uid(add_str("$@mgt_cac"), 0)); };
					npc_do_atcmd_event(sd, "@cacadasui", "1 status", "cacadas_ctrl::OnRequest");   // sorteia o quadro e a semana de agora
					npc_event(sd, "MidgardTest::OnCacMorte", 0);
					npc_event(sd, "cacadas_ctrl::OnPCDieEvent", 0);
					npc_event(sd, "MidgardTest::OnCacMorteVer", 0);
					npc_event(sd, "MidgardTest::OnCacMapa", 0);
					check("cacadas: o sorteio segue os monstros mudados do mapa", ok() == 1111);
					npc_event(sd, "MidgardTest::OnCacMorteVer", 0);
					check("cacadas: sem morrer so falha no mapa dela ou no do campeao vivo", ok() == 111111);
					npc_event(sd, "MidgardTest::OnCacTudo", 0);
					npc_do_atcmd_event(sd, "@cacadasui", "2 claim-all", "cacadas_ctrl::OnRequest");
					npc_event(sd, "MidgardTest::OnCacTudoVer", 0);
					check("cacadas: coletar tudo paga as prontas e deixa as outras", ok() == 11111111);
					npc_do_atcmd_event(sd, "@cacadasui", "3 claim-all", "cacadas_ctrl::OnRequest");
					npc_event(sd, "MidgardTest::OnCacTudoVer", 0);
					check("cacadas: coletar de novo nao paga duas vezes", ok() == 11111111);
					{   // bônus de EXP de cada personagem; morto não recebe e a caçada fica
						const status_data st = sd->battle_status;
						const mmo_charstatus cs = sd->status;
						sd->battle_status.max_hp = 1000;
						sd->battle_status.hp = 0;
						npc_event(sd, "MidgardTest::OnCacExp", 0);
						npc_do_atcmd_event(sd, "@cacadasui", "4 claim-all", "cacadas_ctrl::OnRequest");
						npc_event(sd, "MidgardTest::OnCacExpMorto", 0);
						check("cacadas: morto nao recebe EXP e a cacada fica", ok() == 11);
						sd->battle_status.hp = 1000;
						npc_do_atcmd_event(sd, "@cacadasui", "5 claim-all", "cacadas_ctrl::OnRequest");
						npc_event(sd, "MidgardTest::OnCacExpVer", 0);
						check("cacadas: EXP com o bonus do personagem, a que da bonus primeiro", ok() == 111);
						status_change_end(sd, SC_EXPBOOST);
						// #1389: EXP gravada acima de 32 bits (diária e semanal)
						npc_event(sd, "MidgardTest::OnCacExpGrande", 0);
						npc_do_atcmd_event(sd, "@cacadasui", "6 claim-all", "cacadas_ctrl::OnRequest");
						npc_event(sd, "MidgardTest::OnCacExpGrandeVer", 0);
						check("cacadas: EXP acima de 32 bits e paga inteira", ok() == 11111);
						sd->battle_status = st;
						sd->status = cs;
					}
					sd->id = was_id;
				}
				sd->prev = was_prev;
				sd->m = was_m;
			}
			if (mob_data* gone = map_id2md(live_id); gone != nullptr)
				unit_free(gone, CLR_OUTSIGHT);
			ShowInfo("MGT atributos: %d%d%d%d%d%d%d%d%d%d%d%d%d%d%d\n", a_get, a_db, a_live, a_orig, a_list, a_hist, a_undo, a_undo2, a_norm, a_reload, a_boot, a_min, a_key, a_all, a_reset);
			check("mobedui: atributos no cadastro e em quem está no mapa, com a mesma parte do HP", a_get && a_db && a_live);
			check("mobedui: atributos no histórico, Desfazer junto com os drops, original, recusas", a_list && a_hist && a_undo && a_undo2 && a_norm && a_min && a_key && a_reset);
			check("mobedui: atributos depois do mob_reload e do reinício; comparação e progresso pelo original", a_orig && a_reload && a_boot && a_all);
		}
		sd->group = player_group_db.find(0);
		midgard::mobedit_ui(0, sd, "321 get 1002");
		check("mobedui: só GM 99", has("err|Só GM"));
		ie("9 set 2220 n=x");
		const bool gm = has("err|Só GM");
		ie("10 since 0");
		check("itemedit: só GM grava, todo jogador lê o since", gm && has("\"v\":"));
		sd->group = group;
	}
	{  // Banco de itens (épico 82, #1310): origens, grupos, motivos, marcas e refazer a conta depois de uma mudança.
		auto bk = [sd](const std::string& r) { midgard::banco_ui(0, sd, r.c_str()); };
		auto has = [](const std::string& t) { return midgard::ui_last_reply.find(t) != std::string::npos; };
		const t_tick t0 = gettick_nocache();
		const int32 pocao = midgard::banco_grupo(501);
		ShowInfo("MGT banco: primeira conta em %d ms (com a leitura dos NPCs)\n", static_cast<int32>(DIFF_TICK(gettick_nocache(), t0)));
		bk("1 tudo");
		const std::string all = midgard::ui_last_reply;
		const std::string v = all.substr(all.find("\"v\":") + 4, all.find(',', all.find("\"v\":")) - all.find("\"v\":") - 4);
		check("banco: resumo tem grupos, origens e motivos", all.compare(0, 3, "ok|") == 0 && has("\"s\":[\"") && has("\"k\":{") && has("\"nomob\"") && all.size() < 500000);
		bk("2 melhor");
		check("banco: melhor caminho cabe numa resposta", has("ok|{\"b\":[[") && midgard::ui_last_reply.size() < 500000);
		ShowInfo("MGT banco: tudo %u bytes, melhor %u bytes\n", static_cast<uint32>(all.size()), static_cast<uint32>(midgard::ui_last_reply.size()));
		int32 n[3] = {};
		for (const auto& [id, d] : item_db)
			++n[midgard::banco_grupo(id)];
		ShowInfo("MGT banco: da %d depende %d sem caminho %d\n", n[0], n[1], n[2]);
		check("banco: ha itens nos tres grupos", n[0] > 3000 && n[1] > 100 && n[2] > 3000);
		check("banco: pocao de loja da para conseguir", pocao == 0);
		bk("3 item 501");
		check("banco: ficha traz a loja com lugar e preco", has("\"shop\":[[\"") && has("\"s\":0"));
		bk("4 item 4001");
		check("banco: ficha traz o monstro, o mapa e a chance", has("\"mob\":[[") && has("[1002,\"Poring\"") && midgard::banco_grupo(4001) == 0);
		// a leitura de um NPC: segue a variável até a lista certa e não confunde com preço nem com o que ele recebe
		const std::string H = "prontera,1,2,3\tscript\tFulano#x\t100,{\n";
		struct { const char* what; std::string npc, want; } ler[] = {
			{ "direto, pede e comentario", H + "\tdelitem 909,5; // getitem 999,1\n\tgetitem 501,1;\n}\n", "da:501 pede:909;" },
			{ "lista certa", H + "\tsetarray .@p[0],1500,2500;\n\tsetarray .@i[0],5170,5171;\n\tZeny -= .@p[.@s];\n\tgetitem .@i[.@s],1;\n}\n", "da:5170,5171;" },
			{ "por outra variavel e OnInit", H + "\t.@x = .premio[.@s];\n\tgetitem .@x,1;\n\tend;\nOnInit:\n\tsetarray .premio[0],607,608;\n\tsetarray .recebe[0],4001,4002;\n}\n", "da:607,608;" },
			{ "texto id,qtd com explode", H + "\texplode(.@f$, .s$[.@k], \";\");\n\tgetitem atoi(.@f$[0]),1;\n\tend;\nOnInit:\n\tsetarray .s$[0],\"501,1;502,20\",\"503,1\";\n}\n", "da:501,502,503;" },
			{ "pede algo escolhido", H + "\tif (countitem(.@need) < 1) end;\n\tdelitem .@need,1;\n\tgetitem 501,1;\n}\n", "da:501 incerto;" },
			{ "pede por variavel de um valor", H + "\t.@need = 909;\n\tdelitem .@need,1;\n\tgetitem 501,1;\n}\n", "da:501 pede:909;" },
			{ "nome montado com getd", H + "\tset .@d,getd(\".@hg_\"+.@t+\"[\"+.@c+\"]\");\n\tgetitem .@d,1;\n\tend;\nL_X:\n\tsetarray .@hg_1[0],5194,5195;\n\tsetarray .@hx[0],9001;\n}\n", "da:5194,5195;" },
			{ "lista passada para a sub-rotina", H + "\tsetarray .@l[0],2101,2102;\n\tcallsub S_Da, .@l, 7;\n\tend;\nS_Da:\n\t.@id = getelementofarray(getarg(0), .@i);\n\tgetitem .@id,1;\n\treturn;\n}\n", "da:2101,2102;" },
			{ "funcao que entrega a lista que recebe", "function\tscript\tF_Da\t{\n\t.@id = getelementofarray(getarg(1), .@i);\n\t.@g[.@n] = .@id;\n\tgetitem .@g[.@i],1;\n}\n" + H + "\tsetarray .@l[0],2101,2102;\n\tcallfunc(\"F_Da\", 777, .@l);\n}\n", "da:2101,2102;" },
			{ "encantar devolve a mesma peca", H + "\t.@id = getequipid(EQI_ARMOR);\n\tsetarray .@card[0],4807,4808;\n\tdelitem .@id,1;\n\tgetitem2 .@id,1,1,0,0,.@card[0],0,0,0;\n}\n", "" },
			{ "quest, callfunc e monstro", H + "\tsetquest 1;\n\tgetitem callfunc(\"F_Rand\",501,502),1;\n\tmonster \"prontera\",0,0,\"--ja--\",.@m,1,\"X::OnY\";\n\t.@m = 1002;\n\tcallshop \"loja_x\",1;\n}\n", "da:501,502 quest;mob:1002;loja:loja_x=Fulano@prontera;" },
		};
		for (const auto& l : ler) {
			const std::string got = midgard::banco_ler(l.npc);
			if (got != l.want) ShowInfo("MGT banco leu '%s', esperado '%s'\n", got.c_str(), l.want.c_str());
			check(("banco le NPC: " + std::string(l.what)).c_str(), got == l.want);
		}
		bk("5 item 99999999");
		check("banco: item desconhecido", has("err|"));
		bk("6 dentro 603");
		check("banco: mostra o que sai de uma caixa do jogo", has("ok|[["));
		bk("7 dentro 59923");
		check("banco: mostra o que sai de uma caixa nossa", has("ok|[["));
		bk("8 tudo " + v);
		check("banco: versao igual responde curto", has("\"same\":1"));
		// drop tirado de todos os monstros: o item deixa de ter caminho por monstro
		t_itemid alvo = 0;
		for (const auto& [id, d] : item_db) {
			if (d->type != IT_ARMOR || midgard::banco_grupo(id) != 0) continue;
			bk("9 item " + std::to_string(id));
			const std::string& r = midgard::ui_last_reply;
			if (r.find("\"mob\":[[") != std::string::npos && r.find("\"shop\"") == std::string::npos && r.find("\"box\"") == std::string::npos && r.find("\"swap\"") == std::string::npos
				&& r.find("\"own\"") == std::string::npos && r.find("\"npc\"") == std::string::npos && r.find("\"map\"") == std::string::npos && r.find("\"cash\"") == std::string::npos) { alvo = id; break; }
		}
		std::vector<std::pair<std::shared_ptr<s_mob_drop>, uint32>> was;
		for (const auto& [id, mob] : mob_db)
			for (auto* list : { &mob->dropitem, &mob->mvpitem })
				for (const auto& d : *list)
					if (d != nullptr && d->nameid == alvo) { was.emplace_back(d, d->rate); d->rate = 0; }
		midgard::banco_changed();
		check("banco: sem o drop, o item fica sem caminho", alvo != 0 && !was.empty() && midgard::banco_grupo(alvo) == 2);
		for (auto& [d, rate] : was) d->rate = rate;
		midgard::banco_changed();
		check("banco: com o drop de volta, da para conseguir", midgard::banco_grupo(alvo) == 0);
		bk("10 marca 1 501,502");
		const bool marcou = has("\"n\":2");
		bk("11 marca 2 502");
		bk("12 marca 0 501");
		bk("13 tudo");
		check("banco: marcas da conta", marcou && has("\"m\":[\"\",\"dy\"]"));
		bk("14 marca 3 501");
		check("banco: marca invalida e recusada", has("err|"));
		bk("15 marca 0 502");
		const t_tick t1 = gettick_nocache();
		midgard::banco_changed();
		midgard::banco_grupo(501);
		const int32 ms = static_cast<int32>(DIFF_TICK(gettick_nocache(), t1));
		ShowInfo("MGT banco: refazer a conta %d ms\n", ms);
		check("banco: refazer nao trava o servidor", ms < 1500);
	}
	{  // Armário de visuais (épico 69): registrar, escolher, mapas, conjuntos, membro do grupo sem client, troca sozinha, desejos.
		auto ar = [](map_session_data* s, const std::string& t) { midgard::armario_ui(0, s, t.c_str()); };
		auto has = [](const std::string& t) { return midgard::ui_last_reply.find(t) != std::string::npos; };
		auto id_of = []() { return midgard::ui_last_reply.substr(midgard::ui_last_reply.find(':') + 1, midgard::ui_last_reply.find('}') - midgard::ui_last_reply.find(':') - 1); };
		// três chapéus de topo com desenhos diferentes, um de vários lugares, um costume de topo e uma capa
		t_itemid h1 = 0, h2 = 0, h3 = 0, multi = 0, cos = 0, capa = 0;
		for (const auto& [id, d] : item_db) {
			if (d->type != IT_ARMOR || d->look == 0) continue;
			if (d->equip == EQP_HEAD_TOP) { if (!h1) h1 = id; else if (!h2 && d->look != itemdb_search(h1)->look) h2 = id; else if (!h3 && h2 && d->look != itemdb_search(h1)->look && d->look != itemdb_search(h2)->look) h3 = id; }
			if (!multi && d->equip == (EQP_HEAD_TOP | EQP_HEAD_MID)) multi = id;
			if (!cos && d->equip == EQP_COSTUME_HEAD_TOP) cos = id;
			if (!capa && (d->equip == EQP_GARMENT || d->equip == EQP_COSTUME_GARMENT)) capa = id;
		}
		auto look = [](t_itemid id) { return static_cast<int32>(itemdb_search(id)->look); };
		auto L = [&](t_itemid id) { return std::to_string(look(id)); };
		ShowInfo("MGT armario: itens %u %u %u multi %u costume %u capa %u\n", h1, h2, h3, multi, cos, capa);
		block_list* was_prev = sd->prev;
		const int16 was_m = sd->m;
		const auto was_state = sd->state;
		const mmo_charstatus was_status = sd->status;
		block_list fim{};
		const int16 cidade = map_mapname2mapid("prontera"), campo = map_mapname2mapid("prt_fild08");
		const bool town = map_getmapflag(cidade, MF_TOWN) != 0;
		map_setmapflag(cidade, MF_TOWN, true);
		sd->prev = &fim;
		sd->m = campo;
		sd->state.active = sd->state.pc_loaded = true;
		sd->id = sd->status.account_id;
		sd->vd.look[LOOK_BASE] = 1;
		for (int32 i = 0; i < MAX_INVENTORY; ++i) put(i, 0, 0, 0);
		std::fill(std::begin(sd->equip_index), std::end(sd->equip_index), static_cast<int16>(-1));
		map_addiddb(sd);
		put(0, h1, 1, 7001); put(1, h2, 2, 7002); put(2, capa, 1, 7003);
		sd->inventory.u.items_inventory[1].refine = 4;
		ar(sd, "1 tenho");
		check("armario: mostra o que a conta tem, com refino a parte", has("[" + std::to_string(h1) + ",1,0]") && has("[" + std::to_string(h2) + ",2,2]") && has("[" + std::to_string(capa) + ",1,0]"));
		ar(sd, "2 reg 0." + L(h3));
		check("armario: recusa visual que a conta nao tem", has("err|"));
		ar(sd, "3 vestir " + std::to_string(sd->status.char_id) + " " + L(h1) + " 0 0 0");
		check("armario: so usa visual registrado", has("err|"));
		ar(sd, "4 reg 0." + L(h1) + ",0." + L(h2) + ",3." + L(capa));
		const bool tres = has("\"n\":3");
		ar(sd, "5 reg 0." + L(h1));
		check("armario: registra de uma vez, repetir nao faz nada e o item fica", tres && has("\"n\":0") && sd->inventory.u.items_inventory[0].nameid == h1 && sd->inventory.u.items_inventory[1].refine == 4);
		// visual novo até ser clicado (#1470)
		auto novo = [](int32 p, t_itemid id) {
			const std::string& r = midgard::ui_last_reply;
			const size_t i = r.find("\"novos\":[");
			return i != std::string::npos && r.find("[" + std::to_string(p) + "," + std::to_string(itemdb_search(id)->look) + "]", i + 8) != std::string::npos;
		};
		ar(sd, "5 get");
		const bool nasce = novo(0, h1) && novo(0, h2) && novo(3, capa);
		ar(sd, "5 visto 0." + L(h1) + ",0.32000");
		const bool visto = has("ok|");
		ar(sd, "5 get");
		const bool um = !novo(0, h1) && novo(0, h2) && novo(3, capa);
		ar(sd, "5 visto 1;DROP");
		const bool torto = has("err|");
		ar(sd, "5 visto");
		check("armario: registrado nasce novo, clicado deixa de ser, pedido torto recusado", nasce && visto && um && torto && has("err|"));
		midgard::set_config_int("armario", "preco", 1000, "teste");
		put(3, h3, 1, 7004);
		sd->status.zeny = 999;
		ar(sd, "6 reg 0." + L(h3));
		const bool pobre = has("err|Faltam 1 z");
		sd->status.zeny = 5000;
		ar(sd, "7 reg 0." + L(h3));
		check("armario: preco cobra uma vez e recusa sem zeny", pobre && has("\"n\":1,\"z\":1000") && sd->status.zeny == 4000);
		midgard::set_config_int("armario", "preco", 0, "teste");
		const std::string me = std::to_string(sd->status.char_id);
		sd->equip_index[EQI_HEAD_TOP] = 0;   // veste o h1
		pc_set_costume_view(sd);
		const bool puro = sd->status.head_top == look(h1);
		ar(sd, "8 vestir " + me + " " + L(h2) + " 0 0 " + L(capa));
		check("armario: aparece por cima do equipamento e com o lugar vazio", puro && has("ok|") && sd->status.head_top == look(h2) && sd->status.robe == look(capa) && sd->vd.look[LOOK_HEAD_TOP] == look(h2));
		sd->equip_index[EQI_HEAD_TOP] = -1;
		pc_set_costume_view(sd);
		check("armario: tirar o item nao tira o visual", sd->status.head_top == look(h2));
		sd->equip_index[EQI_HEAD_TOP] = 0;
		ar(sd, "9 vestir " + me + " -1 0 0 0");
		check("armario: escondido nao mostra nem o equipamento", sd->status.head_top == 0 && sd->status.robe == 0);
		ar(sd, "10 vestir " + me + " " + L(h2) + " 0 0 0");
		map_setmapflag(campo, MF_NOCOSTUME, true);
		pc_set_costume_view(sd);
		const bool nocos = sd->status.head_top == look(h1);
		map_setmapflag(campo, MF_NOCOSTUME, false);
		pc_set_costume_view(sd);
		sd->setlook_head_top = 77;
		pc_set_costume_view(sd);
		check("armario: mapa sem costume mostra o equipamento e o script fica por cima", nocos && sd->status.head_top == 77);
		sd->setlook_head_top = 0;
		pc_set_costume_view(sd);
		midgard::set_config_int("armario", "ligado", 0, "teste");
		pc_set_costume_view(sd);
		const bool off = sd->status.head_top == look(h1);
		midgard::set_config_int("armario", "ligado", 1, "teste");
		pc_set_costume_view(sd);
		check("armario: desligado volta ao equipamento", off && sd->status.head_top == look(h2));
		if (multi != 0) {
			put(4, multi, 1, 7005);
			sd->equip_index[EQI_HEAD_TOP] = sd->equip_index[EQI_HEAD_MID] = 4;
			ar(sd, "11 vestir " + me + " 0 0 0 0");
			check("armario: peca de dois lugares desenha so no de cima", sd->status.head_top == look(multi) && sd->status.head_mid == 0);
			sd->equip_index[EQI_HEAD_TOP] = sd->equip_index[EQI_HEAD_MID] = -1;
		}
		// conjuntos
		ar(sd, "12 salvar 0 UGFzc2Vpbw " + L(h1) + " 0 0 0");
		const std::string c1 = id_of();
		ar(sd, "13 salvar 0 QmF0YWxoYQ " + L(h2) + " -1 0 " + L(capa));
		const std::string c2 = id_of();
		ar(sd, "14 salvar 0 a'b " + L(h2) + " 0 0 0");
		const bool nome = has("err|");
		ar(sd, "15 get");
		check("armario: conjuntos na conta e nome conferido", nome && c1 != c2 && has("[" + c1 + ",\"UGFzc2Vpbw\"," + L(h1) + ",0,0,0,\"\",\"\"]") && has("[" + c2 + ",\"QmF0YWxoYQ\"," + L(h2) + ",-1,0," + L(capa) + ",\"\",\"\"]"));
		ar(sd, "16 vestir " + me + " conj " + c1);
		const bool veste = sd->status.head_top == look(h1);
		ar(sd, "17 salvar " + c1 + " UGFzc2Vpbw " + L(h3) + " 0 0 0");
		check("armario: mudar o conjunto muda quem esta usando", veste && sd->status.head_top == look(h3));
		// membro do grupo sem client: outra conta de login, ligada à principal; nunca passa pela conexão
		map_session_data* m2 = new map_session_data();
		m2->status.account_id = 2000009;
		m2->status.char_id = 150998;
		safestrncpy(m2->status.name, "Membro", NAME_LENGTH);
		m2->id = 2000009;
		m2->type = BL_PC;
		m2->fd = 0;
		m2->vars_ok = true;
		m2->group = player_group_db.find(0);
		m2->regs.vars = i64db_alloc(DB_OPT_BASE);
		m2->prev = &fim;
		m2->m = campo;
		m2->state.active = m2->state.pc_loaded = true;
		m2->vd.look[LOOK_BASE] = 1;
		std::fill(std::begin(m2->equip_index), std::end(m2->equip_index), static_cast<int16>(-1));
		Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `midgard_grupo_conta` (`account_id`, `principal_id`, `char_id`, `criado`) VALUES (2000009, 2000001, 150998, NOW())");
		Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150998, 2000009, 0, 'Membro', 4256, 200)");
		Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150997, 2000001, 5, 'Fora', 4255, 190)");
		Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150996, 2000077, 0, 'Alheio', 0, 1)");
		sd->group = player_group_db.find(99);
		midgard::grupo_ui(0, sd, "19 estado");   // relê as contas ligadas
		sd->group = player_group_db.find(0);
		map_addiddb(m2);
		check("armario: membro e da mesma conta", midgard::conta_de(*m2) == 2000001);
		ar(sd, "20 vestir 150998 conj " + c2);
		check("armario: membro sem client muda na hora, sem trocar para ele", has("ok|") && m2->status.head_top == look(h2) && m2->status.robe == look(capa) && m2->vd.look[LOOK_HEAD_TOP] == look(h2) && sd->status.head_top == look(h3));
		ar(sd, "21 auto 150998 1 " + c1 + " " + c2);
		const bool fica = m2->status.head_top == look(h2);
		m2->m = cidade;
		midgard::armario_tick(gettick());
		const bool foi = m2->status.head_top == look(h3) && m2->status.robe == 0;
		m2->m = campo;
		midgard::armario_tick(gettick());
		check("armario: troca sozinha do membro na cidade e na caca, pelo servidor", fica && foi && m2->status.head_top == look(h2) && m2->status.robe == look(capa));
		{   // Comida que serve os personagens da conta (#1342)
			const int16 m_sd = sd->m;
			const uint32 party = sd->status.party_id;
			sd->m = campo;
			sd->status.party_id = 0;
			m2->status.base_level = 200;   // o recálculo dele precisa de nível e classe
			m2->status.job_level = 1;
			m2->regen.sregen = &m2->sregen;
			m2->regen.ssregen = &m2->ssregen;
			m2->class_ = sd->class_;
			m2->status.class_ = sd->status.class_;
			auto usa = [](map_session_data* who, t_itemid id) {
				const std::shared_ptr<item_data> d = item_db.find(id);
				who->itemid = id;
				if (d != nullptr && d->script != nullptr)
					run_script(d->script, 0, who->id, fake_nd->id);
			};
			usa(sd, 59961);   // sobremesa: os dois
			const bool juntos = midgard::mesa_active(*sd, 3) == 59961 && midgard::mesa_active(*m2, 3) == 59961;
			usa(m2, 59958);   // o membro já tem a bebida dele: a minha não passa por cima
			usa(sd, 59960);
			const bool respeita = midgard::mesa_active(*sd, 2) == 59960 && midgard::mesa_active(*m2, 2) == 59958;
			usa(sd, 59955);   // prato principal: só quem come
			const bool prato = midgard::mesa_active(*sd, 1) == 59955 && midgard::mesa_active(*m2, 1) == 0;
			m2->m = cidade;
			usa(sd, 59966);   // em outro mapa não chega
			const bool longe = midgard::mesa_active(*sd, 4) == 59966 && midgard::mesa_active(*m2, 4) == 0;
			m2->m = campo;
			usa(sd, 59964);   // banquete continua servindo todos, com o prato que tiverem
			const bool todos = midgard::mesa_active(*m2, 1) == 59964;
			midgard::mesa_use(sd, 5, 60, "{ bonus bMaxHPrate,1; }", false);
			midgard::mesa_use(sd, 6, 60, "{ bonus bMaxHPrate,1; }", false);
			const bool novos = midgard::mesa_active(*sd, 5) != 0 && midgard::mesa_active(*m2, 5) != 0 && midgard::mesa_active(*sd, 6) != 0 && midgard::mesa_active(*m2, 6) == 0
				&& !midgard::mesa_use(sd, 7, 60, "{ bonus bMaxHPrate,1; }", false);
			ShowInfo("MGT mesa grupo: juntos %d respeita %d prato %d longe %d todos %d novos %d\n", juntos, respeita, prato, longe, todos, novos);
			check("cozinha mesa: bebida, sobremesa, pocao e lanche servem a conta no mapa, so no espaco livre", juntos && respeita && prato && longe && todos && novos);
			pc_bonus_script_clear(sd, BSF_PERMANENT);
			pc_bonus_script_clear(m2, BSF_PERMANENT);
			sd->m = m_sd;
			sd->status.party_id = party;
		}
		{   // Grupo de personagens: lista que não se perde (#1547), Desfazer (#1549) e loot de MVP (#1548)
			using V = std::vector<uint32>;
			check("grupo: a lista guarda o ausente no lugar dele e so perde quem o jogador tira", midgard::grupo_lista_juntar({ 1, 2, 3 }, { 3, 1 }, 0) == V{ 3, 2, 1 }
				&& midgard::grupo_lista_juntar({ 1, 2, 3 }, { 1, 3 }, 2) == V{ 1, 3 } && midgard::grupo_lista_juntar({}, { 5, 6 }, 0) == V{ 5, 6 }
				&& midgard::grupo_lista_juntar({ 1, 2 }, {}, 2) == V{ 1 } && midgard::grupo_lista_juntar({ 1, 2 }, { 1, 9 }, 0) == V{ 1, 2, 9 });
			int32 g_fd = MAXCONN - 1;   // conexão de mentira: o dono do grupo é quem tem fd
			while (g_fd > 1 && session[g_fd] != nullptr)
				--g_fd;
			socket_data* const g_old = session[g_fd];
			socket_data g_s{};
			g_s.max_wdata = 1 << 20;
			CREATE(g_s.wdata, uint8, g_s.max_wdata);   // do alocador do rAthena: o WFIFOSET encolhe e aumenta este bloco
			g_s.session_data = sd;
			session[g_fd] = &g_s;
			const auto g_sdfd = sd->fd;
			const auto g_grp = sd->group;
			const auto g_lv = sd->status.base_level;
			sd->fd = g_fd;
			sd->group = player_group_db.find(99);
			auto lista = [&]() { const char* t = pc_readaccountregstr(sd, add_str("#MG_GRUPO$")); return std::string(t != nullptr ? t : ""); };
			auto gu = [&](const std::string& line) { g_s.wdata_size = 0; midgard::grupo_ui(0, sd, line.c_str()); };
			pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "");
			m2->state.active = false;   // sem isto ele seria posto no mapa ao lado do dono
			gu("90 carregar 150998");
			const std::string com = lista();
			const bool junto = midgard::grupo_mesmo(*sd, *m2);
			// servidor desligando com o jogo aberto: o membro sai pelo map_quit com o dono ainda ligado
			midgard::grupo_on_quit(*m2);
			ShowInfo("MGT grupo: rodando %d, junto %d, lista [%s] -> [%s]\n", global_core->is_running(), junto, com.c_str(), lista().c_str());
			check("grupo: desligar o servidor nao apaga a lista", junto && com == "150999,150998" && !midgard::grupo_mesmo(*sd, *m2) && lista() == com);
			gu("91 carregar 150998");
			m2->state.active = true;
			{   // comida de um membro pela barra (#1749): mochila dele, Kafra e, por fim, a sua
				auto tem = [](const char* t) { return midgard::ui_last_reply.find(t) != std::string::npos; };
				const auto prev = m2->prev;
				const auto carregado = m2->state.pc_loaded;
				const auto peso = m2->max_weight, meu_peso = sd->max_weight;
				const auto hp = m2->battle_status.hp;
				const auto vagas = m2->status.inventory_slots;
				m2->status.inventory_slots = sd->status.inventory_slots;
				const auto bolsa = std::make_unique<s_storage>(sd->inventory), dele = std::make_unique<s_storage>(m2->inventory), cofre = std::make_unique<s_storage>(sd->storage);
				m2->prev = sd->prev != nullptr ? sd->prev : static_cast<block_list*>(sd);
				m2->state.pc_loaded = true;
				m2->max_weight = sd->max_weight = 1000000;
				m2->battle_status.hp = std::max<uint32>(1, hp);
				auto poe = [](map_session_data* s, t_itemid id, int32 n) {
					item it{};
					it.nameid = id;
					it.identify = 1;
					return pc_additem(s, &it, n, LOG_TYPE_NONE) == ADDITEM_SUCCESS;
				};
				auto quantos = [](map_session_data* s, t_itemid id) { const int32 i = pc_search_inventory(s, id); return i < 0 ? 0 : static_cast<int32>(s->inventory.u.items_inventory[i].amount); };
				pc_bonus_script_clear(m2, BSF_PERMANENT);
				const bool posto = poe(sd, 59955, 2) && poe(m2, 59960, 1);
				gu("921 comida 150998 estoque 59955,59960,501");
				const bool conta = tem("\"m\":{\"59960\":1}") && tem("\"s\":{\"59955\":2") && tem("\"k\":{") && !tem("\"501\"");
				gu("922 comida 150998 usar 59960");
				const bool propria = tem("ok|0") && midgard::mesa_active(*m2, 2) == 59960 && quantos(m2, 59960) == 0;
				const int32 tinha = quantos(sd, 59955);
				sd->storage.u.items_storage[4] = {};
				sd->storage.u.items_storage[4].nameid = 59955;
				sd->storage.u.items_storage[4].amount = 1;
				sd->storage.u.items_storage[4].identify = 1;
				gu("923 comida 150998 usar 59955");
				const std::string r1 = midgard::ui_last_reply;
				const bool kafra = tem("ok|1") && midgard::mesa_active(*m2, 1) == 59955 && midgard::mesa_active(*sd, 1) != 59955 && quantos(sd, 59955) == tinha;
				pc_bonus_script_clear(m2, BSF_PERMANENT);
				gu("924 estado g");
				const bool vazio = tem("\"cm\":{");
				gu("925 comida 150998 usar 59955");
				const std::string r2 = midgard::ui_last_reply;
				// outra página da Kafra ainda pode ter o item (ok|1): aí a sua mochila fica como estava
				const bool sua = midgard::mesa_active(*m2, 1) == 59955 && (tem("ok|2") ? quantos(sd, 59955) == tinha - 1 : tem("ok|1") && quantos(sd, 59955) == tinha);
				gu("926 estado g");
				const bool estado = tem("\"150998\":\"1:59955:");
				gu("927 comida 150998 usar 501");
				const bool alheio = tem("err|");
				gu("928 comida 999 usar 59955");
				const bool fora = tem("err|");
				m2->battle_status.hp = 0;
				pc_setdead(m2);
				gu("929 comida 150998 usar 59955");
				const bool caido = tem("err|") && tem("caído");
				pc_setstand(m2, true);
				ShowInfo("MGT grupo comida: posto %d conta %d propria %d kafra %d [%s] vazio %d sua %d [%s] estado %d alheio %d fora %d caido %d\n", posto, conta, propria, kafra, r1.c_str(), vazio, sua, r2.c_str(), estado, alheio, fora, caido);
				check("grupo: comida para um membro sai da mochila dele, da Kafra ou da sua, e vai no estado", posto && conta && propria && kafra && vazio && sua && estado && alheio && fora && caido);
				pc_bonus_script_clear(m2, BSF_PERMANENT);
				sd->inventory = *bolsa;
				m2->inventory = *dele;
				sd->storage = *cofre;
				m2->prev = prev;
				m2->state.pc_loaded = carregado;
				m2->max_weight = peso;
				sd->max_weight = meu_peso;
				m2->battle_status.hp = hp;
				m2->status.inventory_slots = vagas;
			}
			{   // reciclagem automática (#1762) e mochila cheia (#1739) de um membro sem client
				const auto prev = m2->prev;
				const auto carregado = m2->state.pc_loaded;
				const auto peso = m2->max_weight, meu_peso = sd->max_weight, levo = m2->weight, meu_levo = sd->weight;
				const auto hp = m2->battle_status.hp, meu_hp = sd->battle_status.hp;
				const auto vagas = m2->status.inventory_slots;
				const int16 m_sd = sd->m;
				const auto bolsa = std::make_unique<s_storage>(sd->inventory), dele = std::make_unique<s_storage>(m2->inventory);
				m2->status.inventory_slots = sd->status.inventory_slots;
				m2->prev = sd->prev != nullptr ? sd->prev : static_cast<block_list*>(sd);
				m2->state.pc_loaded = true;
				m2->battle_status.hp = m2->battle_status.max_hp = sd->battle_status.hp = std::max<uint32>(1, hp);
				memset(&m2->inventory.u, 0, sizeof(m2->inventory.u));
				auto poe = [&](int32 i, t_itemid id, int32 n, uint64 uid) -> item& {
					item& it = m2->inventory.u.items_inventory[i];
					it = {};
					it.nameid = id;
					it.amount = static_cast<int16>(n);
					it.identify = 1;
					it.unique_id = uid;
					m2->inventory_data[i] = itemdb_search(id);
					return it;
				};
				auto esta = [&](int32 i) { return m2->inventory.u.items_inventory[i].nameid != 0; };
				auto marca = [](const char* k, int32 v) {
					Sql_QueryStr(mmysql_handle, ("REPLACE INTO `midgard_client_data` (`scope`,`owner`,`space`,`k`,`v`,`updated_at`) VALUES (2,150998,'marks','" + std::string(k) + "','" + std::to_string(v) + "',NOW())").c_str());
				};
				Sql_QueryStr(mmysql_handle, "INSERT INTO `midgard_item_origin` (`unique_id`,`nameid`,`origin`,`origin_ref`,`detail`,`created_at`) VALUES"
					" (17620,1201,'mob_drop',1002,'',NOW()),(17621,1201,'mob_drop',1002,'',NOW()),(17622,1201,'mob_drop',1002,'',NOW()),(17623,1201,'mob_drop',1002,'',NOW()),(17624,1201,'mob_drop',1002,'',NOW()),"
					"(17625,1201,'mob_drop',1002,'',NOW()),(17626,1201,'npc_shop',0,'',NOW()),(17627,1201,'mob_drop',1002,'',NOW())");
				int32 comum = 0, epico = 0;
				for (const auto& t : midgard::AFFIX_TIERS) {
					if (comum == 0 && t.tier == 1 && midgard::affix_ceiling(t.id) > 1) comum = t.id;
					if (epico == 0 && t.tier == 4 && midgard::affix_ceiling(t.id) > 1) epico = t.id;
				}
				for (int32 i = 0; i < 6; ++i)
					poe(i, 1201, 1, 17620 + i);
				poe(6, 1201, 1, 17626);                      // de loja: não recicla
				poe(7, 1201, 1, 17627).favorite = 1;         // favorito
				m2->inventory.u.items_inventory[3].option[0].id = static_cast<int16>(comum);
				m2->inventory.u.items_inventory[3].option[0].value = 1;
				m2->inventory.u.items_inventory[4].option[0].id = static_cast<int16>(epico);
				m2->inventory.u.items_inventory[4].option[0].value = 1;
				m2->inventory.u.items_inventory[5].refine = 1;
				poe(9, 4001, 60, 0);
				marca("l:e:1201:0:0.0.0.0::1.0.0.0.0", 1);   // uma das cópias sem afixo
				marca("l:4001", -1);
				midgard::recycling_ui(0, m2, "940 auto set 1201 0 1 1 1 2");   // manter 1, afixos até incomum
				midgard::recycling_ui(0, m2, "941 auto set 4001 0 0 1 0 2");
				midgard::recycling_ui(0, m2, "942 auto on 0");
				const int64 antes = reg("#MG_DUST");
				const bool desligada = midgard::recycling_auto_run(*m2).units == 0 && esta(1);
				midgard::recycling_ui(0, m2, "943 auto on 1");
				m2->fd = 1;
				const bool controlado = midgard::recycling_auto_run(*m2).units == 0 && esta(1);
				m2->fd = 0;
				m2->npc_id = 1;
				const bool ocupado = midgard::recycling_auto_run(*m2).units == 0 && esta(1);
				m2->npc_id = 0;
				const midgard::s_recycled fez = midgard::recycling_auto_run(*m2);
				// 1201 que contam: 1, 2 e 3 (o 0 está travado); mantém 1 e tira de trás para a frente: 3 e 2
				ShowInfo("MGT recmembro: desl %d ctrl %d ocup %d fez %d dust %d->%d itens %d%d%d%d%d%d%d%d carta %d comum %d epico %d\n", desligada, controlado, ocupado, static_cast<int32>(fez.units), static_cast<int32>(antes),
					static_cast<int32>(reg("#MG_DUST")), esta(0), esta(1), esta(2), esta(3), esta(4), esta(5), esta(6), esta(7), m2->inventory.u.items_inventory[9].amount, comum, epico);
				check("membro: sem client o servidor recicla pela regra e respeita trava, afixo, refino, loja e favorito", comum != 0 && epico != 0 && fez.units == 2 && fez.dust >= 2 && esta(0) && esta(1) && !esta(2) && !esta(3) && esta(4) && esta(5)
					&& esta(6) && esta(7) && m2->inventory.u.items_inventory[9].amount == 60 && reg("#MG_DUST") == antes + fez.dust);
				check("membro: desligada, com client ou ocupado nao recicla", desligada && controlado && ocupado);
				check("membro: repetir nao tira mais nada", midgard::recycling_auto_run(*m2).units == 0 && esta(1));
				midgard::recycling_ui(0, sd, "944 auto get");
				ShowInfo("MGT recmembro log: %s\n", midgard::ui_last_reply.substr(midgard::ui_last_reply.find("\"log\"")).substr(0, 300).c_str());
				std::set<int32> t1;
				const bool leu = midgard::locked_copies(*m2, t1);
				m2->inventory.u.items_inventory[1].identify = 0;   // duas versões diferentes com a mesma trava: protege as duas
				std::set<int32> t2;
				midgard::locked_copies(*m2, t2);
				m2->inventory.u.items_inventory[1].identify = 1;
				check("membro: travas lidas do banco, por copia", leu && t1 == std::set<int32>{ 0, 9 } && t2.count(0) && t2.count(1) && t2.count(9));
				{   // Auto Sell do membro: a trava do banco vale, a posição antiga do lslot não
					mod_store::s_target alvo;
					std::string erro;
					mod_store::s_value um, regra;
					um.number = 1;
					regra.is_string = true;
					regra.text = "0:0:1";
					const bool ok = mod_store::target("auto-sell", mod_store::SCOPE_CHAR, m2, alvo, erro) && mod_store::set(alvo, "autosell.rule.1201", regra, erro) && mod_store::set(alvo, "autosell.enabled", um, erro)
						&& mod_store::set(alvo, "autosell.lslot.1", um, erro);
					int32 vendeu = 0, fora = 0;
					int64 z = 0;
					autosell_run(m2, vendeu, z, fora);
					ShowInfo("MGT membro autosell: ok %d vendeu %d fora %d, ficou %d%d\n", ok, vendeu, fora, esta(0), esta(1));
					check("membro: Auto Sell respeita a trava guardada", ok && esta(0) && !esta(1));
					int32 tirou = 0;
					for (const char* k : { "autosell.rule.1201", "autosell.enabled", "autosell.lslot.1" })
						mod_store::remove(alvo, k, tirou, erro);
				}
				// mochila cheia: o loot vai para quem tem espaço
				midgard::recycling_ui(0, m2, "945 auto on 0");
				sd->m = m2->m = campo;
				m2->x = sd->x; m2->y = sd->y;
				const auto g_modo = m2->state.active;
				m2->state.active = true;
				m2->max_weight = sd->max_weight = 100000;
				sd->weight = 1000;
				m2->weight = 88000;
				const bool ligou = autocaca_grupo_cacar(m2, true);
				const bool folga = autocaca_cheia(m2) == 0 && !midgard::grupo_cheio(m2);
				item jelly{};
				jelly.nameid = 909;
				jelly.amount = 1;
				jelly.identify = 1;
				const bool normal = midgard::grupo_loot_livre(m2, jelly) == m2;
				autocaca_test_turno(m2);
				const int32 bits = autocaca_cheia(m2);
				const std::string estado = autocaca_estado(150998);
				const int32 tinha = pc_search_inventory(sd, 909) < 0 ? 0 : sd->inventory.u.items_inventory[pc_search_inventory(sd, 909)].amount;
				const bool vai = midgard::grupo_loot_livre(m2, jelly) == sd && party_share_loot(nullptr, m2, &jelly, 0) == 0 && pc_search_inventory(m2, 909) < 0
					&& pc_search_inventory(sd, 909) >= 0 && sd->inventory.u.items_inventory[pc_search_inventory(sd, 909)].amount == tinha + 1;
				sd->weight = 95000;   // ninguém com espaço: ele mesmo até 89%, depois o chão; carta sempre
				const bool ele = midgard::grupo_loot_livre(m2, jelly) == m2;
				m2->weight = 91000;
				item carta{};
				carta.nameid = 4002;
				carta.amount = 1;
				carta.identify = 1;
				const bool chao = midgard::grupo_loot_livre(m2, jelly) == nullptr && midgard::grupo_loot_livre(m2, carta) == m2;
				const bool trava = (autocaca_cheia(m2) & 2) != 0;
				m2->weight = 85000;   // pouca folga: continua marcado
				autocaca_test_turno(m2, 6000);
				const bool segura = autocaca_cheia(m2) != 0;
				m2->weight = 30000;
				autocaca_test_turno(m2, 12000);
				const bool solta = autocaca_cheia(m2) == 0 && midgard::grupo_loot_livre(m2, jelly) == m2;
				autocaca_test_end(m2);
				ShowInfo("MGT membro cheio: ligou %d folga %d normal %d bits %d estado [%s] vai %d ele %d chao %d trava %d segura %d solta %d\n", ligou, folga, normal, bits, estado.c_str(), vai, ele, chao, trava, segura, solta);
				check("membro: mochila cheia fica marcada ate ter folga e o loot vai para quem tem espaco", ligou && folga && normal && (bits & 1) && (bits & 4) && estado == "mochila cheia" && vai && ele && chao && trava && segura && solta);
				Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_client_data` WHERE `owner` = 150998 AND `space` = 'marks'");
				for (const char* k : { "940 auto del 1201", "941 auto del 4001" })
					midgard::recycling_ui(0, m2, k);
				m2->state.active = g_modo;
				sd->inventory = *bolsa;
				m2->inventory = *dele;
				for (int32 i = 0; i < MAX_INVENTORY; ++i)
					for (map_session_data* s : { sd, m2 }) {
						const t_itemid id = s->inventory.u.items_inventory[i].nameid;
						s->inventory_data[i] = id != 0 ? itemdb_search(id) : nullptr;
					}
				sd->m = m_sd;
				m2->prev = prev;
				m2->state.pc_loaded = carregado;
				m2->max_weight = peso;
				sd->max_weight = meu_peso;
				m2->weight = levo;
				sd->weight = meu_levo;
				m2->battle_status.hp = hp;
				sd->battle_status.hp = meu_hp;
				m2->status.inventory_slots = vagas;
			}
			{   // Arrumar as mochilas roda também o Guardar da Mochila, em você e no membro sem client (#1791)
				const auto prev = m2->prev;
				const bool carregado = m2->state.pc_loaded, ativo = m2->state.active != 0, vars = m2->vars_ok, meu_ativo = sd->state.active != 0, meu_vars = sd->vars_ok;
				const auto hp = m2->battle_status.hp, meu_hp = sd->battle_status.hp;
				const auto levo = m2->weight, meu_levo = sd->weight;
				const bool troca = sd->permissions.test(PC_PERM_TRADE);
				const auto bolsa = std::make_unique<s_storage>(sd->inventory), dele = std::make_unique<s_storage>(m2->inventory), cofre = std::make_unique<s_storage>(sd->storage);
				m2->prev = sd->prev != nullptr ? sd->prev : static_cast<block_list*>(sd);
				m2->state.pc_loaded = true;
				m2->state.active = sd->state.active = 1;
				m2->vars_ok = sd->vars_ok = true;
				m2->battle_status.hp = std::max<uint32>(1, hp);
				sd->battle_status.hp = std::max<uint32>(1, meu_hp);
				sd->permissions.set(PC_PERM_TRADE);
				auto limpa = [&]() {
					for (map_session_data* s : { sd, m2 }) {
						memset(&s->inventory.u, 0, sizeof(s->inventory.u));
						for (int32 i = 0; i < MAX_INVENTORY; ++i)
							s->inventory_data[i] = nullptr;
					}
					memset(&sd->storage.u, 0, sizeof(sd->storage.u));
					sd->storage.amount = 0;
					sd->storage.stor_id = 0;
					sd->storage.max_amount = 100;
				};
				auto poe = [](map_session_data* s, int32 i, t_itemid id, int32 n) -> item& {
					item& it = s->inventory.u.items_inventory[i];
					it = {};
					it.nameid = id;
					it.amount = static_cast<int16>(n);
					it.identify = 1;
					s->inventory_data[i] = itemdb_search(id);
					return it;
				};
				auto soma = [](const item* l, int32 max, t_itemid id) { int32 n = 0; for (int32 i = 0; i < max; ++i) if (l[i].nameid == id) n += l[i].amount; return n; };
				auto mochila = [&](map_session_data* s, t_itemid id) { return soma(s->inventory.u.items_inventory, MAX_INVENTORY, id); };
				auto kafra = [&](t_itemid id) { return soma(sd->storage.u.items_storage, MAX_STORAGE, id); };
				auto marca = [](const char* k) {
					Sql_QueryStr(mmysql_handle, ("REPLACE INTO `midgard_client_data` (`scope`,`owner`,`space`,`k`,`v`,`updated_at`) VALUES (2,150998,'marks','" + std::string(k) + "','-1',NOW())").c_str());
				};
				const uint32 aid = sd->status.account_id;
				auto termina = [&]() {
					for (int32 i = 0; i < 20; ++i) {
						midgard::extra_tique(*sd);
						inventario::lote_gravado(aid, 0, true);
					}
				};
				limpa();
				marca("l:912");
				marca("t:913");
				inventario::casas_ui(0, sd, "1 casa 1 4096 6c617661");   // Etc com preço mora no principal
				inventario::casas_ui(0, sd, "2 fixar 1 909");
				inventario::casas_ui(0, sd, "3 fica 10 911");
				poe(m2, 0, 909, 30);              // fixado: vai
				poe(m2, 1, 911, 12);              // ficam 10: vão 2
				poe(m2, 2, 912, 5);               // travado
				poe(m2, 3, 913, 4);               // lixo
				poe(m2, 4, 914, 6).favorite = 1;  // favorito
				poe(m2, 5, 501, 20);              // Consumíveis em Revisar: fica
				poe(sd, 0, 909, 7);               // o seu vai também
				gu("960 arrumar");
				const std::string r1 = midgard::ui_last_reply;
				termina();
				ShowInfo("MGT arrumar guardar: [%s] kafra 909 %d 911 %d, dele 909 %d 911 %d 912 %d 913 %d 914 %d 501 %d, meu 909 %d, ocupado %d\n", r1.c_str(), kafra(909), kafra(911), mochila(m2, 909), mochila(m2, 911),
					mochila(m2, 912), mochila(m2, 913), mochila(m2, 914), mochila(m2, 501), mochila(sd, 909), inventario::lote_ocupado(aid));
				check("arrumar: o Guardar roda em voce e no membro sem client", r1.rfind("ok|Arrumando", 0) == 0 && kafra(909) == 37 && mochila(m2, 909) == 0 && mochila(sd, 909) == 0 && !inventario::lote_ocupado(aid));
				check("arrumar: Fica na mochila, travado, lixo, favorito e Revisar ficam com o membro", kafra(911) == 2 && mochila(m2, 911) == 10 && mochila(m2, 912) == 5 && mochila(m2, 913) == 4 && mochila(m2, 914) == 6 && mochila(m2, 501) == 20);
				gu("961 arrumar");
				const bool acabou = midgard::ui_last_reply.rfind("ok|Arrumando", 0) == 0;
				termina();
				check("arrumar: termina, e repetir nao tira mais nada", acabou && kafra(909) == 37 && kafra(911) == 2 && mochila(m2, 911) == 10);
				limpa();   // depósito cheio: nada se perde
				sd->storage.max_amount = 1;
				sd->storage.amount = 1;
				sd->storage.u.items_storage[0].nameid = 1201;
				sd->storage.u.items_storage[0].amount = 1;
				sd->storage.u.items_storage[0].identify = 1;
				poe(m2, 0, 909, 30);
				gu("962 arrumar");
				termina();
				check("arrumar: deposito cheio, o item continua com o membro", mochila(m2, 909) == 30 && kafra(909) == 0 && !inventario::lote_ocupado(aid));
				inventario::casas_ui(0, sd, "4 fica - 911");
				Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_client_data` WHERE `owner` = 150998 AND `space` = 'marks'");
				if (!troca)
					sd->permissions.reset(PC_PERM_TRADE);
				sd->inventory = *bolsa;
				m2->inventory = *dele;
				sd->storage = *cofre;
				for (int32 i = 0; i < MAX_INVENTORY; ++i)
					for (map_session_data* s : { sd, m2 }) {
						const t_itemid id = s->inventory.u.items_inventory[i].nameid;
						s->inventory_data[i] = id != 0 ? itemdb_search(id) : nullptr;
					}
				m2->prev = prev;
				m2->state.pc_loaded = carregado;
				m2->state.active = ativo;
				m2->vars_ok = vars;
				sd->state.active = meu_ativo;
				sd->vars_ok = meu_vars;
				m2->battle_status.hp = hp;
				sd->battle_status.hp = meu_hp;
				m2->weight = levo;
				sd->weight = meu_levo;
			}
			{   // limite de nível da EXP dividida (#1737)
				auto tem = [](const char* t) { return midgard::ui_last_reply.find(t) != std::string::npos; };
				const int64 antes = midgard::config_int("grupo", "exp_dif", 15);
				gu("92 expnivel 40");
				const bool grava = tem("ok|") && tem("40 níveis") && midgard::config_int("grupo", "exp_dif", 15) == 40;
				gu("93 estado");
				const bool estado = tem("\"expnivel\":40");
				gu("94 expnivel 0");
				const bool livre = tem("Sem limite") && midgard::config_int("grupo", "exp_dif", 15) == 0;
				gu("95 expnivel 99999");
				const bool teto = midgard::config_int("grupo", "exp_dif", 15) == 1000;
				check("grupo: limite de nivel da EXP dividida grava, vai no estado e tem teto", grava && estado && livre && teto);
				midgard::set_config_int("grupo", "exp_dif", antes, "MGT");
			}
			{   // party com a conta antiga do personagem (#1741): a troca de líder muda a conta de login dele
				const int32 pid = sd->status.party_id;
				struct party velha = {};
				velha.party_id = 987654;
				safestrncpy(velha.name, "MGT conta", sizeof(velha.name));
				velha.member[0].account_id = sd->status.account_id + 77;
				velha.member[0].char_id = sd->status.char_id;
				velha.member[0].leader = 1;
				party_recv_info(&velha, 0);
				sd->status.party_id = velha.party_id;
				party_member_joined(*sd);
				const party_data* pd = party_search(velha.party_id);
				check("grupo: quem trocou de conta continua na party", sd->status.party_id == velha.party_id && pd != nullptr && pd->data[0].sd == sd && pd->party.member[0].account_id == sd->status.account_id);
				velha.party_id = 987655;
				velha.member[0].char_id = sd->status.char_id + 77;
				party_recv_info(&velha, 0);
				sd->status.party_id = velha.party_id;
				party_member_joined(*sd);
				check("grupo: quem nao e da party continua fora dela", sd->status.party_id == 0);
				if (party_data* q = party_search(987654); q != nullptr)
					q->data[0].sd = nullptr;
				sd->status.party_id = pid;
			}
			{   // loot de MVP
				const int16 m_sd = sd->m;
				sd->m = campo;
				auto nasce = [&](int32 id) { return map_id2md(mob_once_spawn(nullptr, campo, 150, 150, "--ja--", id, 1, "", SZ_SMALL, AI_NONE)); };
				mob_data* mvp = nasce(1039);
				mob_data* comum = nasce(1002);
				mob_data* chefe = nullptr;
				for (const uint32 id : midgard::chefes_main())
					if (chefe == nullptr && mob_db.find(id) != nullptr)
						chefe = nasce(static_cast<int32>(id));
				const bool padrao = mvp != nullptr && comum != nullptr && chefe != nullptr && midgard::grupo_loot(*mvp, m2) == sd && midgard::grupo_loot(*mvp, sd) == sd
					&& midgard::grupo_loot(*comum, m2) == nullptr && midgard::grupo_loot(*chefe, m2) == nullptr && midgard::grupo_loot(*mvp, nullptr) == nullptr;
				gu("92 lootchefe 1");
				const bool com_chefe = chefe != nullptr && midgard::grupo_loot(*chefe, m2) == sd;
				gu("93 lootchefe 0");
				sd->m = cidade;
				const bool longe = mvp != nullptr && midgard::grupo_loot(*mvp, m2) == nullptr;
				sd->m = campo;
				gu("94 loot 0");
				const bool desl = mvp != nullptr && midgard::grupo_loot(*mvp, m2) == nullptr;
				gu("95 estado g");
				const bool est = has("\"loot\":0,\"lootc\":0");
				ShowInfo("MGT grupo loot: padrao %d chefe %d longe %d desligado %d estado %d\n", padrao, com_chefe, longe, desl, est);
				check("grupo: loot de MVP so do grupo, no mapa e com a opcao; chefoes a parte", padrao && com_chefe && longe && desl && est);
				// mob_dead de verdade: quem mata e causa o dano é o membro, o bônus de drop é do dono
				struct s_soma { int32 itens = 0, dono = 0, membro = 0; };
				auto mata = [&](int32 n) {
					s_soma r;
					for (int32 i = 0; i < n; ++i) {
						mob_data* md = nasce(1039);
						if (md == nullptr)
							continue;
						const int32 gid = md->id;
						m2->battle_status.hp = m2->battle_status.max_hp = sd->battle_status.hp = sd->battle_status.max_hp = 1000;
						s_dmglog e{};
						e.id = m2->status.char_id;
						e.dmg = 1000;
						md->dmglog.push_back(e);
						g_s.wdata_size = 0;
						mob_dead(md, m2, 2);   // 2 = sem EXP
						if (const auto l = mob_delayed_drops.find(gid); l != mob_delayed_drops.end()) {
							r.itens += static_cast<int32>(l->second->items.size());
							r.dono += l->second->first_charid == sd->status.char_id;
							r.membro += l->second->first_charid == m2->status.char_id;
							mob_delayed_drops.erase(l);
						}
						for (map_session_data* q : { sd, m2 })
							for (int32 k = 20; k < MAX_INVENTORY; ++k)   // prêmio de MVP
								q->inventory.u.items_inventory[k] = item{};
					}
					return r;
				};
				const int32 was_bonus = sd->indexed_bonus.dropaddclass[CLASS_ALL];
				sd->indexed_bonus.dropaddclass[CLASS_ALL] = 400;
				const s_soma normal = mata(150);
				gu("96 loot 1");
				const s_soma novo = mata(150);
				sd->indexed_bonus.dropaddclass[CLASS_ALL] = was_bonus;
				ShowInfo("MGT grupo MVP: normal %d itens (dono %d, membro %d) | com a opcao %d itens (dono %d, membro %d)\n", normal.itens, normal.dono, normal.membro, novo.itens, novo.dono, novo.membro);
				check("grupo: o MVP morto pelo membro cai para o dono, com o bonus dele", normal.dono == 0 && normal.membro > 0 && novo.membro == 0 && novo.dono > 0 && novo.itens > normal.itens * 3 / 2);
				for (mob_data* md : { mvp, comum, chefe })
					if (md != nullptr)
						unit_free(md, CLR_OUTSIGHT);
				sd->m = m_sd;
			}
			{   // Lugares, missões, tempo por dia, composições e o dia a dia (épico 95, #1551 a #1595)
				using namespace midgard;
				check("tempo: 1 h por 80 niveis completos, junta e respeita o limite", tempo_credito(0, 1, 274, 80, 12) == 3 * 3600 && tempo_credito(0, 1, 79, 80, 12) == 0
					&& tempo_credito(3600, 2, 160, 80, 12) == 5 * 3600 && tempo_credito(0, 30, 274, 80, 12) == 12 * 3600 && tempo_credito(50000, 1, 274, 80, 12) == 50000);
				const int16 m_sd = sd->m, x_sd = sd->x, y_sd = sd->y;
				block_list* const p_sd = sd->prev;
				block_list* const p_m2 = m2->prev;
				sd->prev = m2->prev = nullptr;
				sd->next = m2->next = nullptr;
				sd->m = m2->m = campo;
				sd->mapindex = m2->mapindex = map_id2index(campo);   // o personagem de teste nunca passou pelo pc_setpos
				sd->x = sd->y = m2->x = m2->y = 150;
				unit_dataset(sd);
				unit_dataset(m2);
				m2->battle_status.hp = m2->battle_status.max_hp = 1000;
				sd->battle_status.hp = sd->battle_status.max_hp = 1000;
				map_addblock(sd);
				map_addblock(m2);
				auto diga = [&](const char* q) { ShowInfo("MGT e95 %s: %s\n", q, ui_last_reply.substr(0, 900).c_str()); };
				gu("200 missao nova 150998 0;prontera;2;0;0;-1;0;0");
				const bool r1 = has("err|Cidade");
				gu("201 missao nova 150998 0;nao_existe;2;0;0;-1;0;0");
				const bool r2 = has("err|Este mapa");
				gu("202 missao nova 150999 0;prt_fild08;2;0;0;-1;0;0");
				const bool r3 = has("err|") && has("com este personagem");
				gu("203 missao nova 150998 1;;2;0;0;-1;0;0");
				const bool r4 = has("err|Escolha");
				check("missao: recusa cidade, mapa que nao existe, quem voce controla e lista vazia", r1 && r2 && r3 && r4);
				gu("204 tempo");
				diga("tempo");
				check("tempo: todos da conta, com o credito de hoje", has("\"150998\":[7200,7200]") && has("\"150997\":[7200,7200]"));
				// #1625: a trava de teleporte do mapa nao barra a missao nem as outras janelas; a arena da Bossnia continua fora
				const int16 m_travado = map_mapname2mapid("prt_fild08"), m_boss = map_mapname2mapid("bossnia_01");
				for (const e_mapflag f : { MF_NOWARP, MF_NOWARPTO, MF_GVG })
					map_setmapflag(m_travado, f, true);
				check("teleporte: mapa travado e aceito, Bossnia e mapa que nao existe nao", mapa_aberto(m_travado) && can_warp(map_id2index(m_travado)) && !mapa_aberto(-1) && (m_boss < 0 || !mapa_aberto(m_boss)));
				gu("205 missao nova 150998:0 0;prt_fild08;2;0;7200;1;909;5");
				for (const e_mapflag f : { MF_NOWARP, MF_NOWARPTO, MF_GVG })
					map_setmapflag(m_travado, f, false);
				diga("nova");
				const int32 id = missao_id(*m2);
				check("missao: comeca e muda o lugar", has("ok|") && id > 0 && grupo_lugar(*m2) == LUGAR_MISSAO && missao_capitao(*m2) == m2);
				missao_tique(*sd);
				missao_tique(*sd);
				ShowInfo("MGT e95 cacando %d em %s\n", autocaca_is_hunting(150998), map_getmapdata(m2->m)->name);
				check("missao: o membro caca sem client no mapa dela e gasta o tempo dele", autocaca_is_hunting(150998) && !strcmp(map_getmapdata(m2->m)->name, "prt_fild08") && tempo_saldo(*m2) == 7198);
				check("missao: dungeon e chamar do grupo so contam quem esta com voce", grupo_membros(*sd).size() == 1 && grupo_chamar(*sd) == 0 && grupo_lugar(*m2) == LUGAR_MISSAO);
				obs_exp(*m2, nullptr, 1000, 500);
				item it{};
				it.nameid = 909;
				it.amount = 3;
				obs_item(*m2, LOG_TYPE_PICKDROP_PLAYER, 3, &it);
				gu("206 estado g");
				diga("estado");
				{   // % de EXP de cada um (#1748)
					const auto b0 = m2->status.base_exp, j0 = m2->status.job_exp;
					const auto lv0 = m2->status.base_level;
					m2->status.base_level = 50;   // Super Novice: o maximo dele e 99, e o de teste nasce no 200
					m2->status.base_exp = pc_nextbaseexp(m2) / 4;
					m2->status.job_exp = 0;
					gu("206 estado g");
					const bool quarto = has("\"eq\":[[150998,0,2499,") || has("\"eq\":[[150998,0,2500,");
					m2->status.base_level = static_cast<decltype(m2->status.base_level)>(pc_maxbaselv(m2));
					gu("206 estado g");
					const bool maximo = has("\"eq\":[[150998,0,-1,");
					ShowInfo("MGT e95 exp: quarto %d maximo %d\n", quarto, maximo);
					check("missao: a % de EXP de cada um vai no estado", quarto && maximo);
					m2->status.base_level = lv0;
					m2->status.base_exp = b0;
					m2->status.job_exp = j0;
					gu("206 estado g");
				}
				check("missao: o resumo vai no estado", has("\"ms\":[{\"id\":" + std::to_string(id)) && has("\"b\":1000,\"j\":500") && has("\"ni\":3") && has(",2," + std::to_string(id) + ",7198,0," + std::to_string(m2->id) + ",\""));
				check("missao: exp por hora dos ultimos minutos", ritmo_exp(150998) == 60000);
				// queda: conta, espera, descansa e volta
				m2->battle_status.hp = 0;
				m2->state.dead_sit = m2->vd.dead_sit = 1;
				missao_tique(*sd);
				const bool caiu = tempo_saldo(*m2) == 7197 && pc_isdead(m2);
				missao_test_adianta(21000);
				missao_tique(*sd);
				const bool desc = !pc_isdead(m2) && m2->m == lounge_mapa(*sd) && m2->prev != nullptr;
				ShowInfo("MGT e95 queda: caiu %d descanso %d em %s %d,%d\n", caiu, desc, map_getmapdata(m2->m)->name, m2->x, m2->y);
				missao_test_adianta(31000);
				missao_tique(*sd);
				missao_tique(*sd);
				const bool volta = !strcmp(map_getmapdata(m2->m)->name, "prt_fild08") && m2->prev != nullptr;
				check("missao: caiu, descansou no lounge e voltou para o mapa", caiu && desc && volta);
				// item que fecha a missão
				it.amount = 2;
				obs_item(*m2, LOG_TYPE_PICKDROP_PLAYER, 2, &it);
				missao_tique(*sd);
				gu("207 missao ver " + std::to_string(id));
				diga("relatorio");
				check("missao: juntou o item, acabou e foi descansar", has("Juntou 5 ") && has("\"it\":[[909,5]]") && missao_id(*m2) == 0 && grupo_lugar(*m2) == LUGAR_DESCANSO && m2->m == lounge_mapa(*sd));
				// descanso: a pose vai no estado e a vida não quebra com alguém olhando
				map_getmapdata(m2->m)->users++;
				for (int32 k = 0; k < 400; ++k)
					lounge_cuidar(*sd, *m2);
				map_getmapdata(m2->m)->users--;
				gu("208 fala 150998");
				check("lounge: descansa, fala e continua no lugar", has("ok|") && m2->m == lounge_mapa(*sd) && m2->prev != nullptr);
				// chamar, ir sozinho, limite de quedas e o próximo assume
				gu("209 chamar");
				const bool veio = has("ok|1 ") && m2->m == campo && grupo_lugar(*m2) == LUGAR_JUNTO && grupo_membros(*sd).size() == 2;
				gu("210 sozinho");
				const bool foi = has("ok|1 ") && grupo_lugar(*m2) == LUGAR_DESCANSO && m2->m == lounge_mapa(*sd);
				gu("211 sozinho");
				check("lugares: Chamar todos e Ir sozinho", veio && foi && has("err|"));
				// composição: guarda, reconhece e usa
				gu("212 comp salva 0 4661726d 150998:0:1:0:0,150999:1:0:0:0");
				const int32 comp = std::atoi(ui_last_reply.substr(ui_last_reply.find("ok|") + 3).c_str());
				gu("213 comp usa " + std::to_string(comp));
				const bool usou = has("ok|Composição Farm") && grupo_lugar(*m2) == LUGAR_JUNTO && grupo_modo(*m2) == MODO_SOLO;
				gu("214 comp salva " + std::to_string(comp) + " 4661726d 150998:2:0:0:0|0;prt_fild08;2;0;0;0;0;0");
				gu("215 comp usa " + std::to_string(comp));
				const bool mandou = missao_id(*m2) > id;
				gu("216 estado");
				const bool lista = has("\"cp\":[[" + std::to_string(comp) + ",\"Farm\",\"150998:2:0:0:0|0;prt_fild08;2;0;0;0;0;0\"]]");
				check("composicao: guarda, usa e manda em missao", comp > 0 && usou && mandou && lista);
				missao_tique(*sd);
				m2->battle_status.hp = 0;
				m2->state.dead_sit = m2->vd.dead_sit = 1;
				missao_tique(*sd);
				check("missao: passou do limite de quedas, acaba e levanta no descanso", missao_id(*m2) == 0 && !pc_isdead(m2) && grupo_lugar(*m2) == LUGAR_DESCANSO);
				// salva e lê de novo, como no reinício
				gu("217 missao nova 150998 0;prt_fild08;2;0;0;-1;0;0");
				missao_final();
				missao_init();
				check("missao: continua depois de reiniciar o servidor", missao_id(*m2) > 0 && missao_capitao(*m2) == m2);
				gu("218 chamar 150998");
				gu("219 estado g");
				check("missao: chamar o unico da equipe encerra e ele vem", missao_id(*m2) == 0 && grupo_lugar(*m2) == LUGAR_JUNTO && m2->m == campo && has("Você chamou a equipe"));
				// caça de MVPs em missão: a lista é da missão e a do personagem não muda
				gu("220 missao nova 150998 1;1039,1059;2;0;0;-1;0;0");
				missao_tique(*sd);
				const std::string caca = autocaca_test_caca(m2, gettick() + 5000);
				ShowInfo("MGT e95 caca: %s\n", caca.c_str());
				check("missao: caca de MVPs com a lista dela", autocaca_missao_fase(150998) >= 0 && caca.find("1039") == std::string::npos);
				gu("221 chamar 150998");
				check("missao: chamado, larga a caca", autocaca_missao_fase(150998) < 0 && missao_id(*m2) == 0);
				// mandar item: carta, refino e afixo vão juntos; nada some nem duplica
				for (map_session_data* q : { sd, m2 })
					q->max_weight = 1000000, q->status.inventory_slots = 100;
				item arma{};
				arma.nameid = 1201;
				arma.identify = 1;
				arma.refine = 7;
				arma.card[0] = 4001;
				arma.option[0].id = 1;
				arma.option[0].value = 50;
				pc_additem(sd, &arma, 1, LOG_TYPE_SCRIPT);
				auto acha = [](map_session_data* q, t_itemid i) { for (int32 k = 0; k < MAX_INVENTORY; ++k) if (q->inventory.u.items_inventory[k].nameid == i && q->inventory.u.items_inventory[k].refine == 7) return k; return -1; };
				const int32 de = acha(sd, 1201);
				const uint64 uid = de >= 0 ? sd->inventory.u.items_inventory[de].unique_id : 0;
				gu("222 mandar 150998 " + std::to_string(de) + " 1");
				diga("mandar");
				const int32 para = acha(m2, 1201);
				const item* g = para >= 0 ? &m2->inventory.u.items_inventory[para] : nullptr;
				check("mandar item: carta, refino, afixo e identidade vao juntos", de >= 0 && has("ok|") && g != nullptr && g->card[0] == 4001 && g->option[0].value == 50 && g->unique_id == uid && acha(sd, 1201) < 0);
				gu("223 mandar 150998 " + std::to_string(de) + " 1");
				check("mandar item: de novo nao ha o que mandar", has("err|"));
				if (para >= 0)
					pc_delitem(m2, para, 1, 0, 0, LOG_TYPE_SCRIPT);
				gu("224 geral");
				check("visao geral: os dois", has("\"150999\":[") && has("\"150998\":["));
				gu("225 cfg missao_max 2");
				gu("226 estado g");
				check("missao: opcoes do GM", has("\"max\":2,\"hora\":240,\"niveis\":80,\"horas\":12"));
				gu("227 cfg missao_max 4");
				gu("228 levantar 150998");
				const bool de_pe = has("err|") && has("não está caído");
				m2->state.dead_sit = m2->vd.dead_sit = 1;
				m2->battle_status.hp = 0;
				gu("229 levantar 150998");
				check("levantar: recusa quem esta de pe e diz o que falta", de_pe && has("err|Ninguém no mapa"));
				m2->state.dead_sit = m2->vd.dead_sit = 0;
				m2->battle_status.hp = 1000;
				gu("230 usar 501");
				diga("usar");
				gu("231 comp apaga " + std::to_string(comp));
				autocaca_missao_parar(m2);
				grupo_lugar_poe(*m2, LUGAR_JUNTO);
				lounge_solta(150998);
				for (map_session_data* q : { sd, m2 }) {
					unit_stop_walking(q, USW_FIXPOS);
					if (q->prev != nullptr)
						map_delblock(q);
				}
				sd->m = m_sd;
				sd->x = x_sd;
				sd->y = y_sd;
				m2->m = campo;
				sd->prev = p_sd;
				m2->prev = p_m2;
			}
			// tirar, desfazer, quem falta e esquecer. O temporizador da saída não corre aqui: a saída é feita à mão.
			pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "150998,150999");
			gu("97 soltar 150998");
			midgard::grupo_on_quit(*m2);
			pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "150999");
			map_deliddb(m2);
			gu("98 desfazer 150998");
			const bool volta = has("ok|") && lista() == "150998,150999";
			gu("99 estado");
			const bool falta = has("\"f\":[[150998,\"Membro\",4256,200,\"\",0,0,0]]");
			gu("100 desfazer 150998");
			const bool uma = has("err|");
			gu("101 esquecer 150998");
			const bool esquece = lista() == "150999";
			gu("102 adicionar 150998,150996");
			const bool dois = has("ok|Adicionando 1 ");   // o 150996 é de outra conta
			gu("103 estado");
			const bool novo = has("\"f\":[[150998,\"Membro\",4256,200,\"\",0,1,");
			gu("104 cancelar 150998");   // desfaz o adicionar com ele ainda na fila
			gu("105 estado");
			check("grupo: desfazer um adicionar tira da fila e da lista", has("\"f\":[]") && lista() == "150999");
			ShowInfo("MGT grupo: volta %d falta %d uma %d esquece %d dois %d novo %d\n", volta, falta, uma, esquece, dois, novo);
			check("grupo: desfazer volta ao mesmo lugar, a fila aparece no estado e so aceita a propria conta", volta && falta && uma && esquece && dois && novo);
			map_addiddb(m2);
			pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "");
			{   // Moradores do lounge (#1598): no mundo, fora do grupo, sem passar pelo limite de nível
				using namespace midgard;
				const int16 m_sd = sd->m, x_sd = sd->x, y_sd = sd->y;
				block_list* const p_sd = sd->prev;
				block_list* const p_m2 = m2->prev;
				for (map_session_data* q : { sd, m2 }) {
					q->prev = q->next = nullptr;
					q->m = campo;
					q->mapindex = map_id2index(campo);
					q->x = q->y = 150;
					unit_dataset(q);
					q->battle_status.hp = q->battle_status.max_hp = 1000;
					map_addblock(q);
				}
				auto mora = [&]() { const char* t = pc_readaccountregstr(sd, add_str("#MG_GRUPO_MORA$")); return std::string(t != nullptr ? t : ""); };
				const auto lv_sd = sd->status.base_level;
				const uint32 pt_sd = sd->status.party_id, pt_m2 = m2->status.party_id;
				sd->status.party_id = m2->status.party_id = 0;
				gu("300 mora 150996 1");
				const bool alheio = has("err|") && mora().empty();
				gu("301 mora 150998 1");
				const bool poe = has("ok|Membro") && mora() == "150998";
				gu("302 mora 150998 1");
				check("morador: so da propria conta, sem repetir", alheio && poe && mora() == "150998");
				morador_tique(true);   // já estava no mundo sem grupo: vira morador
				morador_tique(true);   // e vai para o lounge
				gu("303 estado");
				ShowInfo("MGT morador: em %s, estado %s\n", map_getmapdata(m2->m)->name, ui_last_reply.substr(0, 900).c_str());
				check("morador: vive no lounge fora do grupo", morador_e(150998) && !grupo_mesmo(*sd, *m2) && m2->m == lounge_mapa(*sd) && m2->prev != nullptr && grupo_membros(*sd).size() == 1
					&& has("\"mr\":[[150998," + std::to_string(m2->id) + ",") && grupo_lugar(*m2) != LUGAR_DESCANSO);
				{   // #1623: quem entra no jogo já no lounge fica onde apareceu; longe da chegada, vai para perto
					auto entra = [&](int16 x, int16 y) {
						lounge_solta(150998);
						pc_setpos(m2, m2->mapindex, x, y, CLR_OUTSIGHT);
						if (m2->prev == nullptr)
							clif_parse_LoadEndAck(0, m2);
						lounge_cuidar(*sd, *m2);
					};
					int16 ax = 162, ay = 118;
					map_search_freecell(nullptr, m2->m, &ax, &ay, 2, 2, 1);
					entra(ax, ay);
					const bool fica = m2->x == ax && m2->y == ay && m2->prev != nullptr && lounge_la(150998);
					int16 lx = 40, ly = 40;
					map_search_freecell(nullptr, m2->m, &lx, &ly, 30, 30, 1);
					entra(lx, ly);
					const bool traz = std::max(std::abs(m2->x - 159), std::abs(m2->y - 120)) <= 12 && m2->prev != nullptr && lounge_la(150998);
					ShowInfo("MGT lounge entrada: perto %d,%d fica %d; longe %d,%d traz %d (%d,%d)\n", ax, ay, fica, lx, ly, traz, m2->x, m2->y);
					// quem ainda não apareceu nasce direto no lugar certo, numa chamada só; e o morador espera carregar tudo
					unit_remove_map_pc(m2, CLR_OUTSIGHT);
					const bool nasce = m2->prev == nullptr && grupo_por_em(*m2, m2->m, ax, ay) && m2->prev != nullptr && std::max(std::abs(m2->x - ax), std::abs(m2->y - ay)) <= 2;
					unit_remove_map_pc(m2, CLR_OUTSIGHT);
					const bool l_carregado = m2->state.pc_loaded;
					m2->state.pc_loaded = false;
					morador_tique();
					const bool espera = m2->prev == nullptr;
					m2->state.pc_loaded = true;
					morador_tique();
					const bool surge = m2->prev != nullptr;
					m2->state.pc_loaded = l_carregado;
					ShowInfo("MGT lounge aparece: nasce %d espera %d surge %d\n", nasce, espera, surge);
					check("lounge: so aparece depois de carregar tudo", nasce && espera && surge && !grupo_espera(*m2));
					check("lounge: quem entra ja no lounge nao teleporta", fica && traz && std::max(std::abs(lx - 159), std::abs(ly - 120)) > 12);
				}
				map_getmapdata(m2->m)->users++;
				for (int32 k = 0; k < 400; ++k)
					lounge_cuidar(*sd, *m2);
				map_getmapdata(m2->m)->users--;
				{   // A prosa do lounge (#1612): dois moradores conversando, com memória que volta do banco
					std::string resumo;
					const std::string ruim = prosa_confere(resumo);
					ShowInfo("MGT prosa: %s\n", resumo.c_str());
					for (size_t a = 0, b; a < ruim.size(); a = b + 1) {
						if ((b = ruim.find('\n', a)) == std::string::npos)
							b = ruim.size();
						ShowInfo("MGT prosa problema %s\n", ruim.substr(a, b - a).c_str());
					}
					check("prosa: todas as cenas estao certas", ruim.empty());
					map_session_data* m3 = new map_session_data();
					m3->status.account_id = m3->id = 2000010;
					m3->status.char_id = 150994;
					safestrncpy(m3->status.name, "Prosador", NAME_LENGTH);
					m3->type = BL_PC;
					m3->vars_ok = true;
					m3->group = player_group_db.find(0);
					m3->regs.vars = i64db_alloc(DB_OPT_BASE);
					m3->regen.sregen = &m3->sregen;
					m3->regen.ssregen = &m3->ssregen;
					m3->class_ = m2->class_;
					m3->status.class_ = m2->status.class_;
					m3->status.base_level = 200;
					m3->status.job_level = 1;
					m3->state.active = m3->state.pc_loaded = true;
					m3->vd.look[LOOK_BASE] = 1;
					std::fill(std::begin(m3->equip_index), std::end(m3->equip_index), static_cast<int16>(-1));
					Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `midgard_grupo_conta` (`account_id`, `principal_id`, `char_id`, `criado`) VALUES (2000010, 2000001, 150994, NOW())");
					Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150994, 2000010, 0, 'Prosador', 4256, 200)");
					m3->m = campo;
					m3->mapindex = map_id2index(campo);
					m3->x = m3->y = 150;
					unit_dataset(m3);
					m3->battle_status.hp = m3->battle_status.max_hp = 1000;
					map_addiddb(m3);
					map_addblock(m3);
					gu("304 estado");   // relê as contas ligadas
					gu("304 mora 150994 1");
					morador_tique(true);
					morador_tique(true);
					const size_t la = lounge_gente(*sd).size();
					const int32 cenas = prosa_test_cenas(*sd, 90);
					const std::string antes = prosa_test_estado(2000001);
					ShowInfo("MGT prosa: %zu no lounge, %d cenas, %s\n", la, cenas, antes.c_str());
					check("prosa: as cenas tocam ate o fim", la == 2 && cenas >= 70);
					prosa_init();   // como no reinício
					check("prosa: jeito, humor, relacoes e memoria voltam do banco", prosa_test_estado(2000001) == antes && antes.find("150994:") != std::string::npos && antes.find("| par 150994-150998:") != std::string::npos);
					item_db.find(4001);
					prosa_item(*m3, 4001, 1);
					prosa_morte(*m3, nullptr);
					const std::string dep = prosa_test_estado(2000001);
					ShowInfo("MGT prosa: depois %s\n", dep.c_str());
					check("prosa: carta e queda viram assunto e mexem no humor", dep != antes && !prosa_humor(150994).empty());
					bool cheia = true;
					for (int32 k = 0; k < 60; ++k) {
						const std::string t = prosa_resposta(*sd, *m3);
						cheia = cheia && !t.empty() && t.find('{') == std::string::npos && t.find('}') == std::string::npos;
					}
					check("prosa: sempre responde, sem troca por preencher", cheia);
					map_getmapdata(m2->m)->users++;   // o diretor de verdade, um segundo por vez
					for (int32 k = 0; k < 300; ++k)
						prosa_tique(*sd);
					map_getmapdata(m2->m)->users--;
					prosa_solta(150994);
					prosa_solta(150998);
					check("prosa: solta quem vai ser assumido", !prosa_ocupado(150994) && !prosa_ocupado(150998) && m3->chatID == 0 && m2->chatID == 0);
					{   // #1623: um lugar marcado e já ocupado: o outro fica onde está; longe, volta andando; com lugar livre, vai até ele
						const int16 l_sd = sd->m;
						sd->m = m2->m;
						const bool l_town = map_getmapflag(m2->m, MF_TOWN) != 0;   // aqui o hub não tem os mapflags do NPC dele
						map_setmapflag(m2->m, MF_TOWN, true);
						int16 px = 158, py = 110;
						map_search_freecell(nullptr, m2->m, &px, &py, 1, 1, 1);
						gu("306 lounge por 0 " + std::to_string(px) + " " + std::to_string(py) + " 0 0 1 4");
						const bool marcou = has("ok|");
						auto entra = [&](map_session_data* q, int16 x, int16 y) {
							lounge_solta(q->status.char_id);
							unit_stop_walking(q, USW_NONE);
							pc_setpos(q, q->mapindex, x, y, CLR_OUTSIGHT);
							if (q->prev == nullptr)
								clif_parse_LoadEndAck(0, q);
							return lounge_ficar(*sd, *q) && q->x == x && q->y == y && lounge_la(q->status.char_id);
						};
						lounge_solta(150998);
						const bool dono_ponto = entra(m3, px, py) && m3->ud.walktimer == INVALID_TIMER;
						int16 ax = px + 6, ay = py + 6;
						map_search_freecell(nullptr, m2->m, &ax, &ay, 2, 2, 1);
						const bool fica = entra(m2, ax, ay) && m2->ud.walktimer == INVALID_TIMER;
						int16 lx = px, ly = py + 16;
						map_search_freecell(nullptr, m2->m, &lx, &ly, 1, 1, 1);
						const bool anda = entra(m2, lx, ly) && m2->ud.walktimer != INVALID_TIMER;
						lounge_solta(150994);
						const bool vai = entra(m2, ax, ay) && m2->ud.walktimer != INVALID_TIMER;
						unit_stop_walking(m2, USW_NONE);
						ShowInfo("MGT lounge lugar ocupado: marcou %d dono %d fica %d anda %d (%d,%d) vai %d\n", marcou, dono_ponto, fica, anda, lx, ly, vai);
						check("lounge: com o lugar ocupado ninguem teleporta", marcou && dono_ponto && fica && anda && vai);
						// marcar outro lugar não muda ninguém de célula na hora: quem vai, vai andando
						lounge_solta(150998);
						entra(m3, px, py);
						entra(m2, ax, ay);
						gu("308 lounge por 0 " + std::to_string(px + 3) + " " + std::to_string(py + 3) + " 2 2 1 4");
						const bool calmo = has("ok|") && m2->x == ax && m2->y == ay && m3->x == px && m3->y == py && lounge_la(150998) && lounge_la(150994);
						ShowInfo("MGT lounge marcar outro: %s calmo %d\n", ui_last_reply.c_str(), calmo);
						check("lounge: marcar lugar nao teleporta quem ja esta la", calmo);
						unit_stop_walking(m2, USW_NONE);
						unit_stop_walking(m3, USW_NONE);
						gu("307 lounge limpa");
						map_setmapflag(m2->m, MF_TOWN, l_town);
						sd->m = l_sd;
					}
					{   // #1738: equipe só de moradores, com party própria (o char-server não existe aqui: as respostas são feitas à mão)
						gu("309 missao nova 150998:0,150994:0 0;prt_fild08;2;0;0;-1;0;0");
						const int32 id = missao_id(*m2);
						const bool foi = has("ok|") && id > 0 && missao_id(*m3) == id && missao_capitao(*m3) == m2 && grupo_mesmo(*m2, *m3) && !grupo_mesmo(*sd, *m2);
						morador_tique(true);
						const bool cria = m2->party_creating && !m3->party_creating && missao_party(*m2) && missao_party(*m3);
						struct party pt = {};
						pt.party_id = 987655;
						safesnprintf(pt.name, sizeof(pt.name), "Equipe em missao %d", id);
						auto poe = [&](int32 k, map_session_data* q) {
							pt.member[k].account_id = q->status.account_id;
							pt.member[k].char_id = q->status.char_id;
							pt.member[k].lv = q->status.base_level;
							pt.member[k].leader = k == 0;
							safestrncpy(pt.member[k].name, q->status.name, NAME_LENGTH);
							pt.member[k].online = 1;
							party_recv_info(&pt, 0);
							q->party_creating = q->party_joining = false;
							q->status.party_id = pt.party_id;
							party_member_joined(*q);
						};
						poe(0, m2);
						morador_tique(true);
						const bool entra = m3->party_joining;
						poe(1, m3);
						morador_tique(true);
						const party_data* pd = party_search(pt.party_id);
						const bool juntos = pd != nullptr && pd->data[0].sd == m2 && pd->data[1].sd == m3 && m2->status.party_id == pt.party_id && m3->status.party_id == pt.party_id;
						const int16 campo2 = map_mapname2mapid("prt_fild08");
						ShowInfo("MGT morador equipe: foi %d cria %d entra %d juntos %d, em %d e %d de %d, bots %d %d\n", foi, cria, entra, juntos, m2->m, m3->m, campo2, autocaca_is_hunting(150998), autocaca_is_hunting(150994));
						check("morador: equipe de moradores ganha party propria", foi && cria && entra && juntos);
						check("morador: a equipe caca junta e segue o capitao", m2->m == campo2 && m3->m == campo2 && autocaca_is_hunting(150998) && autocaca_is_hunting(150994) && grupo_lider_de(*m3) == m2 && grupo_lider_de(*m2) == nullptr);
						gu("309 missao encerrar " + std::to_string(id));
						const bool fim = missao_id(*m2) == 0 && missao_id(*m3) == 0 && m2->m == lounge_mapa(*sd) && m3->m == lounge_mapa(*sd) && morador_e(150998) && morador_e(150994);
						check("morador: a missao acabou, todos no lounge", fim && missao_party(*m2));
						party_broken(pt.party_id);
						m2->status.party_id = m3->status.party_id = 0;
						check("morador: sem a party da missao, a do grupo volta a valer", !missao_party(*m2) && !missao_party(*m3));
						// equipe misturada: o membro sai da party do grupo, que continua com você, e volta para ela no fim
						struct party gp = {};
						gp.party_id = 987656;
						safestrncpy(gp.name, "MGT grupo", sizeof(gp.name));
						for (int32 k = 0; k < 2; ++k) {
							map_session_data* q = k == 0 ? sd : m2;
							gp.member[k].account_id = q->status.account_id;
							gp.member[k].char_id = q->status.char_id;
							gp.member[k].lv = q->status.base_level;
							gp.member[k].leader = k == 0;
							gp.member[k].online = 1;
						}
						party_recv_info(&gp, 0);
						for (map_session_data* q : { sd, m2 }) {
							q->status.party_id = gp.party_id;
							party_member_joined(*q);
						}
						gu("309 carregar 150998");
						const bool membro = grupo_mesmo(*sd, *m2) && !morador_e(150998);
						gu("309 missao nova 150998:0,150994:0 0;prt_fild08;2;0;0;-1;0;0");
						const int32 id2 = missao_id(*m2);
						missao_tique(*sd);
						const bool pede = id2 > 0 && missao_id(*m3) == id2 && missao_party(*m2) && !missao_party(*sd) && !m2->party_creating;
						m2->status.party_id = 0;   // o char-server confirmou a saída: some da lista também, senão a volta seria recusada
						gp.member[1] = {};
						party_recv_info(&gp, 0);
						missao_tique(*sd);
						const bool cria2 = m2->party_creating;
						pt = {};
						pt.party_id = 987657;
						safesnprintf(pt.name, sizeof(pt.name), "Equipe em missao %d", id2);
						poe(0, m2);
						missao_tique(*sd);
						const bool entra2 = m3->party_joining;
						poe(1, m3);
						missao_tique(*sd);
						const bool lutam = grupo_mesmo(*m2, *m3) && grupo_mesmo(*sd, *m2) && !grupo_mesmo(*sd, *m3) && sd->status.party_id == gp.party_id && m3->m == campo2;
						gu("309 missao encerrar " + std::to_string(id2));
						m2->status.party_id = m3->status.party_id = 0;
						missao_tique(*sd);
						const bool volta = m2->party_joining && !m3->party_joining && grupo_lugar(*m2) == LUGAR_DESCANSO && morador_e(150994);
						ShowInfo("MGT morador misturada: membro %d pede %d cria %d entra %d lutam %d volta %d (entrando %d %d, lugar %d)\n", membro, pede, cria2, entra2, lutam, volta, m2->party_joining, m3->party_joining, grupo_lugar(*m2));
						check("morador: equipe misturada tem a sua party, e o membro volta para a do grupo", membro && pede && cria2 && entra2 && lutam && volta);
						m2->party_joining = false;
						party_broken(pt.party_id);
						party_broken(gp.party_id);
						sd->status.party_id = m2->status.party_id = m3->status.party_id = 0;
						pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "");
						grupo_on_quit(*m2);
						morador_fica(*sd, *m2);
					}
					gu("304 mora 150994 0");
					morador_tique(true);
					lounge_solta(150994);
					unit_stop_walking(m3, USW_FIXPOS);
					if (m3->prev != nullptr)
						map_delblock(m3);
					map_deliddb(m3);
					Sql_QueryStr(mmysql_handle, "DELETE FROM `char` WHERE `char_id` = 150994");
					Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_grupo_conta` WHERE `char_id` = 150994");
				}
				gu("304 fala 150998");
				const bool fala = has("ok|");
				gu("305 ficha 150998");
				check("morador: fala, mostra a ficha e continua la", fala && has("ok|{\"cid\":150998") && m2->m == lounge_mapa(*sd));
				m2->battle_status.hp = 0;
				m2->state.dead_sit = m2->vd.dead_sit = 1;
				morador_tique(true);
				check("morador: caido, levanta no lounge", !pc_isdead(m2) && m2->m == lounge_mapa(*sd));
				{   // #1738: morador em missão, com você sem grupo nenhum: quem anda com ela é o tique dos moradores
					gu("306 missao nova 150997 0;prt_fild08;2;0;0;-1;0;0");
					const bool fora = has("err|Só vai quem");
					gu("306 missao nova 150998 0;prt_fild08;2;0;0;-1;0;0");
					const int32 id = missao_id(*m2);
					const bool foi = has("ok|") && id > 0 && !grupo_tem(*sd) && grupo_conexao_de(*m2) == sd && grupo_cuida(*sd, *m2) && !grupo_mesmo(*sd, *m2);
					const int64 saldo = tempo_saldo(*m2);
					morador_tique(true);
					morador_tique(true);
					gu("306 estado g");
					const bool caca = autocaca_is_hunting(150998) && !strcmp(map_getmapdata(m2->m)->name, "prt_fild08") && tempo_saldo(*m2) == saldo - 2;
					ShowInfo("MGT morador missao: fora %d foi %d caca %d em %s party %d\n", fora, foi, caca, map_getmapdata(m2->m)->name, missao_party(*m2));
					check("morador: vai em missao fora do grupo e gasta o tempo dele", fora && foi && caca && !missao_party(*m2) && !m2->party_creating);
					check("morador: em missao, a linha dele vai no estado", has("\"mm\":[[150998,\"Membro\"") && has(",2," + std::to_string(id) + "," + std::to_string(saldo - 2) + ","));
					gu("306 mora 150998 0");
					const bool avisa = has("em missão");
					morador_tique(true);
					const bool segue = morador_e(150998) && missao_id(*m2) == id;
					gu("306 mora 150998 1");
					gu("306 descansar 150998");
					morador_tique(true);
					check("morador: tirado da lista no meio, so sai no fim; mandado descansar, volta a morar la", avisa && segue && has("ok|") && missao_id(*m2) == 0 && morador_e(150998)
						&& m2->m == lounge_mapa(*sd) && !autocaca_is_hunting(150998));
				}
				// Master Buffer (#1602): no arpg_hub atende o grupo, não os moradores
				auto buffa = [&]() {
					npc_data* buf = npcedit_acha(NPC_BUFFER);
					const int16 hub = map_mapname2mapid("arpg_hub");
					if (buf == nullptr || m2->m != hub)
						return -1;
					status_change_end(sd, SC_BLESSING);
					status_change_end(m2, SC_BLESSING);
					const int16 m0 = sd->m;
					map_delblock(sd);
					sd->m = hub;
					sd->mapindex = map_id2index(hub);
					map_addblock(sd);
					run_script(buf->u.scr.script, 0, sd->id, buf->id);
					if (sd->st != nullptr)
						script_free_state(sd->st);
					map_delblock(sd);
					sd->m = m0;
					sd->mapindex = map_id2index(m0);
					map_addblock(sd);
					return (sd->sc.getSCE(SC_BLESSING) != nullptr ? 1 : 0) + (m2->sc.getSCE(SC_BLESSING) != nullptr ? 2 : 0);
				};
				const int32 b_fora = buffa();
				// o limite de nível continua para entrar no grupo
				sd->status.base_level = 100;
				gu("307 nivel 30");
				gu("308 carregar 150998");
				const bool barrou = has("err|Membro (Nv 200)") && morador_e(150998) && !grupo_mesmo(*sd, *m2) && m2->m == lounge_mapa(*sd);
				sd->status.base_level = 190;
				gu("309 carregar 150998");
				const bool entrou = has("ok|") && !morador_e(150998) && grupo_mesmo(*sd, *m2) && m2->m == campo && grupo_lugar(*m2) == LUGAR_JUNTO;
				ShowInfo("MGT morador: barrou %d entrou %d em %s\n", barrou, entrou, map_getmapdata(m2->m)->name);
				check("morador: o limite de nivel vale para entrar no grupo, e dentro dele vem para o lado", barrou && entrou);
				gu("310 nivel 0");
				morador_tique(true);
				gu("310 sozinho");   // agora do grupo, descansando no arpg_hub
				const int32 b_dentro = buffa();
				gu("310 chamar 150998");
				ShowInfo("MGT buffer: morador %d, do grupo %d\n", b_fora, b_dentro);
				check("master buffer: no hub atende o grupo, e nao os moradores", b_fora == 1 && b_dentro == 3);
				check("morador: no grupo, o lounge nao manda nele", !morador_e(150998) && m2->m == campo && mora() == "150998");
				// saiu do grupo: volta para o lounge em vez de sair do jogo (grupo_quit_timer faz os dois passos)
				pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "");
				grupo_on_quit(*m2);
				const bool fica = morador_fica(*sd, *m2);
				check("morador: saiu do grupo e voltou para o lounge", fica && morador_e(150998) && !grupo_mesmo(*sd, *m2) && m2->m == lounge_mapa(*sd));
				{   // Jogar com um morador, sem sair do mundo (#1604)
					const auto gid0 = sd->group_id;
					sd->group_id = 99;
					sd->state.pc_loaded = true;
					auto troca = [&](map_session_data* de, map_session_data* para, bool missao = false, const char* paradas = "") {
						for (map_session_data* q : { de, para }) {
							q->state.warping = q->state.changemap = 0;
							q->battle_status.hp = std::max<uint32>(q->battle_status.hp, 1);
							if (q->prev == nullptr)
								map_addblock(q);
						}
						g_s.wdata_size = 0;
						grupo_test_troca(*de, *para, missao, paradas);
						const bool foi = para->fd == g_fd && de->fd == 0 && g_s.session_data == para;
						para->state.warping = para->state.changemap = 0;   // o "mapa carregado" do client não existe aqui
						if (para->prev == nullptr)
							map_addblock(para);
						return foi;
					};
					auto gv = [&](const char* line) { g_s.wdata_size = 0; grupo_ui(0, m2, line); };
					const bool ida = troca(sd, m2);
					ShowInfo("MGT visita: ida %d, visita %d, eu do grupo %d, fui para %s\n", ida, grupo_visita(*m2), grupo_tem(*sd), map_getmapdata(sd->m)->name);
					check("visita: joga com o morador, fora do grupo, e quem voce deixou descansa no lounge", ida && grupo_visita(*m2) && !grupo_tem(*m2) && !morador_e(150998) && grupo_tem(*sd)
						&& grupo_lugar(*sd) == LUGAR_DESCANSO && sd->m == lounge_mapa(*m2) && grupo_conexao_de(*sd) == m2);
					gv("320 estado");
					const bool est = has("\"me\":150998,\"pr\":") && has(",\"v\":[150998,") && has("\"g\":[[150999,") && !has("\"c\":[[150998,");
					gv("321 chamar");
					const bool nao1 = has("err|Você está com Membro");
					gv("322 adicionar 150997");
					const bool nao2 = has("err|Você está com Membro");
					ShowInfo("MGT visita: estado %d chamar %d adicionar %d\n", est, nao1, nao2);
					check("visita: o estado separa voce do grupo, e o grupo nao vem junto", est && nao1 && nao2 && grupo_membros(*m2).size() == 1 && !grupo_mesmo(*m2, *sd) && grupo_cuida(*m2, *sd));
					const auto lv = sd->status.base_level;
					sd->status.base_level = 100;
					gv("323 nivel 30");
					gv("324 entrar");
					const bool barra = has("err|Membro (Nv 200)") && grupo_visita(*m2);
					sd->status.base_level = 190;
					gv("325 nivel 0");
					const bool volta_foi = troca(m2, sd);
					morador_tique(true);
					ShowInfo("MGT visita: barra %d volta %d morador %d grupo %d\n", barra, volta_foi, morador_e(150998), grupo_tem(*sd));
					check("visita: o limite de nivel vale para entrar no grupo", barra);
					check("visita: volta para quem voce deixou, e o morador fica no lounge", volta_foi && morador_e(150998) && !grupo_tem(*sd) && !grupo_visita(*sd) && grupo_lugar(*sd) == LUGAR_JUNTO && m2->m == lounge_mapa(*sd));
					{   // #1738: jogar com um morador em missão: ela continua, sem gastar o tempo dele, e o grupo só o leva se o nível deixar
						sd->group_id = 99;
						gu("325 missao nova 150998 0;prt_fild08;2;0;0;-1;0;0");
						const int32 id = missao_id(*m2);
						morador_tique(true);
						const bool foi = troca(sd, m2);
						const int64 saldo = tempo_saldo(*m2);
						missao_tique(*m2);
						const bool comigo = foi && id > 0 && missao_id(*m2) == id && grupo_visita(*m2) && grupo_lugar(*m2) == LUGAR_MISSAO && tempo_saldo(*m2) == saldo;
						const bool voltou = troca(m2, sd);
						morador_tique(true);
						const bool segue = voltou && missao_id(*m2) == id && morador_e(150998) && strcmp(map_getmapdata(m2->m)->name, "prt_fild08") == 0 && tempo_saldo(*m2) == saldo - 1;
						ShowInfo("MGT visita missao: foi %d comigo %d voltou %d segue %d em %s\n", foi, comigo, voltou, segue, map_getmapdata(m2->m)->name);
						check("visita: joga com o morador em missao e ela continua", comigo && segue);
						sd->status.base_level = 100;
						gu("325 nivel 30");
						gu("325 carregar 150998");
						const bool barrou = has("err|Membro (Nv 200)") && missao_id(*m2) == id;
						sd->status.base_level = 190;
						gu("325 nivel 0");
						gu("325 descansar 150998");
						check("visita: fora do limite de nivel, a chamada para o grupo nao tira da missao", barrou && missao_id(*m2) == 0 && morador_e(150998));
					}
					// entra no grupo de verdade
					sd->group_id = 99;
					const bool ida2 = troca(sd, m2);
					gv("326 entrar");
					const bool entrou2 = has("ok|") && grupo_mesmo(*sd, *m2) && !grupo_visita(*m2);
					const bool volta2 = troca(m2, sd);
					check("visita: dentro do limite, entra no grupo", ida2 && entrou2 && volta2 && grupo_mesmo(*sd, *m2) && !morador_e(150998));
					{   // #1763: com o Auto Caça ligado, quem você deixa (e quem estava com você) continua caçando no mapa
						map_session_data* m3 = new map_session_data();
						m3->status.account_id = 2000010;
						m3->status.char_id = 150995;
						safestrncpy(m3->status.name, "Terceiro", NAME_LENGTH);
						m3->status.class_ = sd->status.class_;
						m3->class_ = sd->class_;
						m3->status.base_level = sd->status.base_level;
						m3->status.job_level = 1;
						m3->status.inventory_slots = sd->status.inventory_slots;
						m3->id = 2000010;
						m3->type = BL_PC;
						m3->vars_ok = true;
						m3->group = player_group_db.find(0);
						m3->regs.vars = i64db_alloc(DB_OPT_BASE);
						m3->regen.sregen = &m3->sregen;
						m3->regen.ssregen = &m3->ssregen;
						m3->vd.look[LOOK_BASE] = 1;
						std::fill(std::begin(m3->equip_index), std::end(m3->equip_index), static_cast<int16>(-1));
						unit_dataset(m3);
						Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `midgard_grupo_conta` (`account_id`, `principal_id`, `char_id`, `criado`) VALUES (2000010, 2000001, 150995, NOW())");
						Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150995, 2000010, 0, 'Terceiro', 4256, 190)");
						sd->group_id = 99;
						const int16 m_sd = sd->m, x_sd = sd->x, y_sd = sd->y;
						auto poe_em = [&](map_session_data* s, int16 x, int16 y) {
							if (s->prev != nullptr) map_delblock(s);
							s->m = campo;
							s->mapindex = map_id2index(campo);
							s->x = x;
							s->y = y;
							s->max_weight = 1000000;
							s->weight = 0;
							s->battle_status.hp = s->battle_status.max_hp = 5000;
							s->state.active = s->state.pc_loaded = true;
							s->state.warping = s->state.changemap = 0;
							map_addblock(s);
						};
						map_addiddb(m3);
						poe_em(sd, 150, 150);
						poe_em(m3, 151, 150);
						gu("330 estado");
						gu("331 carregar 150995");
						grupo_lugar_poe(*m3, LUGAR_JUNTO);
						poe_em(m3, 151, 150);
						// o tique faz isto quando você sai do lounge; os testes de cima deixaram os dois descansando
						auto prepara = [&]() {
							poe_em(sd, 150, 150);
							poe_em(m3, 151, 150);
							grupo_lugar_poe(*sd, LUGAR_JUNTO);
							grupo_lugar_poe(*m3, LUGAR_JUNTO);
							grupo_lugar_poe(*m2, LUGAR_DESCANSO);
						};
						auto passo = [&]() {
							for (map_session_data* s : { sd, m2, m3 }) {
								s->state.warping = s->state.changemap = 0;
								s->battle_status.hp = std::max<uint32>(s->battle_status.hp, 1);
							}
							grupo_test_tique();
						};
						auto liga = [&](map_session_data* s) { autocaca_test_begin(s, 1002, {}, false); autocaca_test_want(s, {}); };
						const bool montado = grupo_mesmo(*sd, *m3) && grupo_mesmo(*sd, *m2) && sd->fd == g_fd;

						// sem o Auto Caça: como antes, só espera
						prepara();
						autocaca_grupo_parar(sd);
						const bool t1 = troca(sd, m2);
						const bool parado = t1 && grupo_lugar(*sd) == LUGAR_ESPERA && !grupo_frente(*sd) && !grupo_frente(*m3);
						troca(m2, sd);
						check("frente: sem o Auto Caca, quem ficou so espera", montado && parado && grupo_lugar(*sd) == LUGAR_JUNTO && grupo_lugar(*m3) == LUGAR_JUNTO);

						// caçando: os dois continuam no mapa, um atrás do outro
						prepara();
						liga(sd);
						const bool t2 = troca(sd, m2);
						const bool ficam = t2 && grupo_frente(*sd) && grupo_frente(*m3) && !grupo_frente(*m2);
						passo();
						const bool cacam = autocaca_is_hunting(150999) && autocaca_is_hunting(150995) && sd->m == campo && m3->m == campo;
						const bool segue = grupo_lider_de(*m3) == sd && grupo_lider_de(*sd) == nullptr;
						g_s.wdata_size = 0;
						grupo_ui(0, m2, "332 estado g");
						const bool json = has("\"fr\":[150999,150995]") || has("\"fr\":[150995,150999]");
						const auto hp = sd->battle_status.hp;
						sd->battle_status.hp = 0;
						pc_setdead(sd);
						const bool caido = grupo_lider_de(*m3) == nullptr;   // sem o capitão, o outro lidera
						pc_setstand(sd, true);
						sd->battle_status.hp = hp;
						ShowInfo("MGT frente: montado %d parado %d ficam %d cacam %d segue %d json %d caido %d\n", montado, parado, ficam, cacam, segue, json, caido);
						check("frente: com o Auto Caca, o time continua no mapa atras de quem voce deixou", ficam && cacam && segue && json && caido);
						const bool t3 = troca(m2, m3);
						const bool volta3 = t3 && m3->fd == g_fd && autocaca_is_hunting(150995) && !grupo_frente(*m3) && !grupo_frente(*sd) && grupo_lugar(*sd) == LUGAR_JUNTO && grupo_lugar(*m3) == LUGAR_JUNTO;
						passo();
						const bool atras = autocaca_is_hunting(150999) && grupo_lider_de(*sd) == m3;
						ShowInfo("MGT frente: volta %d atras %d\n", volta3, atras);
						check("frente: assumir qualquer um deles junta o time e a caca nao para", volta3 && atras);

						// para um morador (a visita): o mesmo; e chamar desfaz a frente
						troca(m3, sd);
						grupo_on_quit(*m2);
						morador_fica(*sd, *m2);
						prepara();
						liga(sd);
						const bool t4 = troca(sd, m2);
						passo();
						const bool vis = t4 && grupo_visita(*m2) && grupo_frente(*sd) && grupo_frente(*m3) && autocaca_is_hunting(150999) && autocaca_is_hunting(150995) && sd->m == campo && m3->m == campo
							&& grupo_lider_de(*m3) == sd;
						const bool t5 = troca(m2, sd);
						const bool vvolta = t5 && autocaca_is_hunting(150999) && !grupo_frente(*sd) && !grupo_frente(*m3) && !grupo_visita(*sd);
						ShowInfo("MGT frente: visita %d volta %d\n", vis, vvolta);
						check("frente: vale tambem ao jogar com um morador do lounge", vis && vvolta);

						{   // #1809: o morador que você deixa caçando pode ficar em missão ali mesmo
							const std::string onde = map_getmapdata(campo)->name;
							sd->group_id = 99;
							morador_tique(true);   // depois da troca, quem leva o morador de volta ao lounge é o tique
							const bool cidade = m2->m == lounge_mapa(*sd) && missao_mapa(*m2) == 1;
							gu("340 missao aqui 150998");
							const bool recusa = cidade && has("err|O lounge") && missao_id(*m2) == 0;
							prepara();
							troca(sd, m2);
							poe_em(m2, 152, 150);
							autocaca_grupo_parar(m2);
							gv("341 missao sair");
							const bool parado2 = has("ok|0");
							liga(m2);
							gv("342 missao sair");
							const bool pode = has("ok|1|" + std::to_string(tempo_saldo(*m2)) + "|" + onde);
							gv("343 missao aqui 150995");
							const int32 outra = missao_id(*m3);
							const bool dele = has("ok|") && outra > 0 && m3->m == campo && grupo_lugar(*m3) == LUGAR_MISSAO;
							gv("344 cfg missao_max 1");
							gv("345 missao sair");
							const bool limite = has("ok|2|O limite");
							gv("346 trocar 150999 missao");
							const bool nega = has("err|O limite") && !troca(m2, sd, true) && m2->fd == g_fd && grupo_visita(*m2) && missao_id(*m2) == 0;
							gv("347 cfg missao_max 4");
							gv("347 trocar 150999 missao 0;-1;1;0");   // #1819: parada ruim não troca
							const bool ruim = has("err|Item inv") && m2->fd == g_fd && missao_id(*m2) == 0;
							gv("347 trocar 150999 missao 60");
							check("quando para: parada invalida nao troca de personagem", ruim && has("err|Pedido de miss"));
							gv(("348 missao encerrar " + std::to_string(outra)).c_str());
							ShowInfo("MGT deixar: cidade %d parado %d pode %d dele %d limite %d nega %d\n", recusa, parado2, pode, dele, limite, nega);
							check("deixar em missao: so pergunta com o Auto Caca ligado, e diz por que nao da", recusa && parado2 && pode && limite && nega);
							check("deixar em missao: pelo menu, comeca no mapa em que ele esta", dele);

							const bool foi = troca(m2, sd, true, "7200;3;909;50");
							const int32 id = missao_id(*m2);
							gu("349 estado g");
							check("quando para: a missao nasce com as paradas escolhidas na troca", has(";2;0;7200;3;909;50\"") && has("\"para\":1"));
							const int64 saldo = tempo_saldo(*m2);
							const bool ficou = foi && id > 0 && m2->m == campo && m2->fd == 0 && morador_e(150998) && grupo_lugar(*m2) == LUGAR_MISSAO;
							morador_tique(true);
							missao_tique(*sd);
							const bool caca = autocaca_is_hunting(150998) && m2->m == campo && tempo_saldo(*m2) < saldo;
							ShowInfo("MGT deixar: foi %d missao %d ficou %d caca %d em %s\n", foi, id, ficou, caca, map_getmapdata(m2->m)->name);
							check("deixar em missao: o morador continua cacando ali, gastando o tempo dele", ficou && caca);
							sd->group_id = 99;
							{   // #1819: mudar com ela em andamento
								const std::string para = "349 missao para " + std::to_string(id) + " ";
								item it{};
								it.nameid = 909;
								it.amount = 5;
								obs_item(*m2, LOG_TYPE_PICKDROP_PLAYER, 5, &it);
								gu((para + "0;-1;909;5").c_str());
								const bool item_nao = has("err|A equipe j");
								gu((para + "1;-1;0;0").c_str());
								const bool tempo_nao = has("err|A miss");
								gu((para + "0").c_str());
								const bool torto = has("err|Pedido");
								gu("349 estado g");
								const bool igual = has(";2;0;7200;3;909;50\"");
								gu((para + "3600;-1;909;6").c_str());
								const bool mudou = has("ok|");
								gu("349 estado g");
								const bool novo = has(";2;0;3600;-1;909;6\"");
								missao_tique(*sd);
								const bool segue = missao_id(*m2) == id;
								it.amount = 1;
								obs_item(*m2, LOG_TYPE_PICKDROP_PLAYER, 1, &it);
								missao_tique(*sd);
								const bool parou = missao_id(*m2) == 0;
								gu((para + "0;-1;0;0").c_str());
								const bool acabou = has("err|Essa miss");
								ShowInfo("MGT para: item %d tempo %d torto %d igual %d mudou %d novo %d segue %d parou %d acabou %d\n", item_nao, tempo_nao, torto, igual, mudou, novo, segue, parou, acabou);
								check("quando para: recusa limite que ja passou e pedido torto, sem mudar nada", item_nao && tempo_nao && torto && igual);
								check("quando para: muda com a missao em andamento, e ela para no limite novo", mudou && novo && segue && parou && acabou);
							}
							gu(("349 missao encerrar " + std::to_string(id)).c_str());
							morador_tique(true);

							poe_em(m3, 151, 150);
							gu("350 missao aqui 150995,150998");   // com quem o segue: o primeiro é o capitão
							const int32 eq = missao_id(*m3);
							const bool junto = has("ok|") && eq > 0 && missao_id(*m2) == eq && missao_capitao(*m2) == m3 && missao_guia(*m2, 0) == 150995;
							gu(("351 missao encerrar " + std::to_string(eq)).c_str());
							check("deixar em missao: com quem o segue, ele e o capitao", junto && missao_id(*m2) == 0 && missao_id(*m3) == 0);
						}

						for (map_session_data* s : { sd, m3 })
							autocaca_grupo_parar(s);
						grupo_on_quit(*m3);
						map_delblock(m3);
						map_deliddb(m3);
						map_delblock(sd);
						sd->m = m_sd;
						sd->x = x_sd;
						sd->y = y_sd;
						sd->mapindex = map_id2index(m_sd);
						map_addblock(sd);
						sd->group_id = 99;
						Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_grupo_conta` WHERE `char_id` = 150995");
						Sql_QueryStr(mmysql_handle, "DELETE FROM `char` WHERE `char_id` = 150995");
						gu("338 estado");   // relê as contas ligadas
						gu("339 carregar 150998");
					}
					pc_setaccountregstr(sd, add_str("#MG_GRUPO$"), "");
					grupo_on_quit(*m2);
					morador_fica(*sd, *m2);
					// sair do jogo como visita leva o grupo junto
					sd->group_id = 99;
					const bool ida3 = troca(sd, m2);
					const bool antes = grupo_tem(*sd);
					grupo_test_sair(*m2);
					check("visita: ao sair do jogo, o grupo sai junto", ida3 && antes && !grupo_tem(*sd) && !grupo_visita(*m2));
					m2->fd = 0;
					sd->fd = g_fd;
					g_s.session_data = sd;
					sd->group_id = gid0;
					m2->group_id = 0;
					sd->group = player_group_db.find(99);
					m2->group = player_group_db.find(0);
					sd->status.base_level = lv;
					grupo_lugar_poe(*sd, LUGAR_JUNTO);
					lounge_solta(150999);
					morador_fica(*sd, *m2);
				}
				gu("311 mora todos");
				const std::string todos_m = mora();
				gu("312 mora 150998 0");
				morador_tique(true);
				ShowInfo("MGT morador: todos [%s]\n", todos_m.c_str());
				// o 150997 é da conta de login de quem você controla (150999, que não tem linha no banco do teste): não pode morar lá
				check("morador: todos escolhe um por conta de login; tirado da lista, sai do lounge", todos_m == "150998" && !morador_e(150998) && mora().empty());
				Sql_QueryStr(mmysql_handle, "INSERT IGNORE INTO `char` (`char_id`, `account_id`, `char_num`, `name`, `class`, `base_level`) VALUES (150995, 2000001, 6, 'Outro', 0, 1)");
				gu("313 mora 150997 1");
				gu("313 mora 150995 1");
				check("morador: dois da mesma conta de login nao", has("err|") && has("mesma conta de login") && mora() == "150997");
				gu("313 mora 150997 0");
				Sql_QueryStr(mmysql_handle, "DELETE FROM `char` WHERE `char_id` = 150995");
				// quem tem a conexão sai: os moradores saem junto
				gu("314 mora 150998 1");
				morador_tique(true);
				const bool la = morador_e(150998);
				morador_on_quit(*sd);
				check("morador: quem controla saiu, eles saem junto", la && !morador_e(150998) && mora().find("150998") != std::string::npos);
				gu("315 mora ninguem");
				check("morador: ninguem", has("ok|") && mora().empty());
				morador_on_quit(*sd);
				lounge_solta(150998);
				grupo_lugar_poe(*m2, LUGAR_JUNTO);
				for (map_session_data* q : { sd, m2 }) {
					unit_stop_walking(q, USW_FIXPOS);
					if (q->prev != nullptr)
						map_delblock(q);
				}
				sd->status.party_id = pt_sd;
				m2->status.party_id = pt_m2;
				sd->status.base_level = lv_sd;
				sd->m = m_sd;
				sd->x = x_sd;
				sd->y = y_sd;
				m2->m = campo;
				sd->prev = p_sd;
				m2->prev = p_m2;
			}
			sd->fd = g_sdfd;
			sd->group = g_grp;
			sd->status.base_level = g_lv;
			session[g_fd] = g_old;
			aFree(g_s.wdata);
		}
		ar(sd, "22 vestir 150998 0 0 0 0");
		midgard::armario_tick(gettick());
		const bool manual = m2->status.head_top == 0;
		m2->m = cidade;
		pc_set_costume_view(m2);   // caminho do LoadEndAck
		check("armario: escolha a mao vale ate mudar de lugar", manual && m2->status.head_top == look(h3));
		ar(sd, "23 vestir 150996 conj " + c1);
		const bool alheio = has("err|");
		ar(sd, "24 vestir " + me + ",150998,150997 conj " + c2);
		const bool todos = has("ok|") && sd->status.head_top == look(h2) && m2->status.head_top == look(h2);
		ar(sd, "25 grupo");
		check("armario: uniforme vale para todos, tambem para quem esta fora, e so para a conta", alheio && todos && has("[150997,\"Fora\",4255,190,0,") && has("[150998,\"Membro\",") && !has("Alheio")
			&& has("[" + L(h2) + ",-1,0," + L(capa) + "]," + c2 + ",0,0,0,0,\"\",0,0,0,[0,0],[0,0]]"));
		{
			const auto op = m2->sc.option;
			m2->sc.option |= OPTION_MADOGEAR | OPTION_FALCON;
			Sql_QueryStr(mmysql_handle, ("UPDATE `char` SET `option` = " + std::to_string(OPTION_DRAGON1 | OPTION_CART1) + " WHERE `char_id` = 150997").c_str());
			Sql_QueryStr(mmysql_handle, ("INSERT INTO `sc_data` (`account_id`, `char_id`, `type`, `tick`, `val1`) VALUES (2000001, 150997, " + std::to_string(static_cast<int32>(SC_MADOGEAR)) + ", -1, 2), (2000001, 150997, " + std::to_string(static_cast<int32>(SC_ALL_RIDING)) + ", -1, 1)").c_str());
			ar(sd, "125 grupo");
			const bool dentro = has(",\"\"," + std::to_string(OPTION_MADOGEAR) + ",0,0,[0,0],[0,0]]"), fora = has(",\"\"," + std::to_string(OPTION_DRAGON1) + ",2,1,[0,0],[0,0]]");
			check("armario: montaria, tipo do Mado e montaria comprada, no jogo e fora dele", dentro && fora);
			m2->sc.option = op;
			Sql_QueryStr(mmysql_handle, "UPDATE `char` SET `option` = 0 WHERE `char_id` = 150997");
			Sql_QueryStr(mmysql_handle, "DELETE FROM `sc_data` WHERE `char_id` = 150997");
		}
		Sql_QueryStr(mmysql_handle, ("INSERT INTO `inventory` (`char_id`, `nameid`, `amount`, `equip`, `identify`) VALUES (150997, " + std::to_string(h1) + ", 1, 256, 1), (150997, " + std::to_string(cos) + ", 1, 1024, 1)").c_str());
		ar(sd, "26 grupo");
		check("armario: equipamento de quem esta fora, costume por cima", has(",[" + L(cos) + ",0,0,0],[" + L(h2)));
		ar(sd, "27 tenho");
		check("armario: conta tambem o que esta com quem esta fora", has("[" + std::to_string(cos) + ",1,0]"));
		Sql_QueryStr(mmysql_handle, ("INSERT INTO `storage` (`account_id`, `nameid`, `amount`, `identify`, `refine`) VALUES (2000001, " + std::to_string(cos) + ", 1, 1, 7), (2000001, " + std::to_string(cos) + ", 1, 0, 0)").c_str());
		auto kafra = std::make_shared<s_storage_table>();   // no jogo a lista das páginas vem do char-server
		safestrncpy(kafra->table, "storage", sizeof(kafra->table));
		storage_db[0] = kafra;
		ar(sd, "28 tenho");
		storage_db.erase(0);
		check("armario: conta a Kafra, menos o nao identificado", has("[" + std::to_string(cos) + ",2,1]"));
		// só o equipamento, fixo
		ar(sd, "29 auto " + me + " 1 4000000000 " + c1);
		sd->equip_index[EQI_HEAD_TOP] = 0;
		sd->m = cidade;
		midgard::armario_tick(gettick());
		check("armario: na cidade so o equipamento", sd->status.head_top == look(h1));
		sd->m = campo;
		midgard::armario_tick(gettick());
		const bool volta = sd->status.head_top == look(h3);
		// reinício: tudo volta do banco
		midgard::armario_final();
		midgard::armario_init();
		pc_set_costume_view(sd);
		pc_set_costume_view(m2);
		ar(sd, "30 get");
		check("armario: volta igual depois de reiniciar", volta && sd->status.head_top == look(h3) && m2->status.head_top == look(h2) && has("[0," + L(h1) + ",") && has("[" + c1 + ",\"UGFzc2Vpbw\""));
		const bool guardou = !novo(0, h1) && novo(0, h2) && novo(0, h3);
		ar(sd, "30 visto *");
		ar(sd, "30 get");
		const bool todos_vistos = has("\"novos\":[]");
		midgard::armario_final();
		midgard::armario_init();
		pc_set_costume_view(sd);
		pc_set_costume_view(m2);
		ar(sd, "30 get");
		{   // data de registro (#1470): uma por visual, igual depois de reiniciar
			const std::string& r = midgard::ui_last_reply;
			const size_t i = r.find("\"quando\":[");
			const std::string datas = i == std::string::npos ? "" : r.substr(i + 10, r.find(']', i) - i - 10);
			const int64 t = std::strtoll(datas.c_str(), nullptr, 10), dif = static_cast<int64>(time(nullptr)) - t;
			ShowInfo("MGT armario: datas %s\n", datas.c_str());
			check("armario: data de registro de cada visual volta do banco", std::count(datas.begin(), datas.end(), ',') == 3 && dif >= 0 && dif < 600);
		}
		check("armario: o novo volta do banco e marcar todos como vistos fica gravado", guardou && todos_vistos && has("\"novos\":[]"));
		ar(sd, "31 excluir " + c1);
		pc_set_costume_view(sd);
		ar(sd, "32 grupo");
		check("armario: excluir o conjunto mantem a aparencia e tira das trocas", sd->status.head_top == look(h3) && !has("," + c1 + ",1,") && !has(",4000000000," + c1 + ","));
		// desejos
		ar(sd, "33 desejo 0 " + L(h1) + " " + std::to_string(h1) + " 1");
		const bool ja = has("err|");
		ar(sd, "34 desejo 0 " + L(cos) + " " + std::to_string(cos) + " 1");
		ar(sd, "35 get");
		const bool quer = has("\"d\":[[0," + L(cos) + "," + std::to_string(cos) + "]]");
		midgard::armario_tick(gettick() + 61000);   // olha o Mercado sem ninguém conectado
		ar(sd, "36 reg 0." + L(cos));
		ar(sd, "37 get");
		check("armario: desejo entra, e sai ao registrar", ja && quer && has("\"d\":[]") && has("[0," + L(cos) + ","));
		ar(sd, "38 ligar 0");
		const bool gm = has("err|Só GM");
		ar(sd, "39 vestir " + me + " 1;DROP 0 0 0");
		const bool lixo = has("err|");
		ar(sd, "40 reg 0.1');--");
		check("armario: so GM configura e pedido torto e recusado", gm && lixo && has("err|"));
		{   // camadas (#1295): h1, h2, h3, cos e a capa estão registrados
			const std::string x2 = "0." + L(h2), x3 = "0." + L(h3), base = " " + L(h1) + " 0 0 " + L(capa) + " ";
			const std::string p1 = x2 + ",2,0,1,h," + x3 + ",b,3";
			ar(sd, "50 vestir " + me + base + p1);
			const bool usa = has("ok|") && midgard::armario_pilha(sd->id) == p1 && sd->status.head_top == look(h1);
			ar(sd, "51 vestir 150997" + base + p1);   // o do teste não está na tabela char: a lista do grupo mostra o que está fora
			ar(sd, "51 grupo");
			check("armario: camadas entram, aparecem e o lugar continua com o visual dele", usa && has("\"" + p1 + "\",0,0,0,[0,0],[0,0]]"));
			bool recusa = true;
			for (const std::string& t : { x2 + ",2,0,1,h,b", x2 + "," + x2 + ",2,0,1,h,b,3", std::string("0.32000,2,0,1,h,b,3"), std::string("2,0,1,b,h,3"), std::string("2,2,0,1,h,b,3"), std::string("2,0,1,h,b,3,"), std::string("0.01,2,0,1,h,b,3"), std::string("2,0,1,h,b,3');--") }) {
				ar(sd, "52 vestir " + me + base + t);
				if (!has("err|")) { recusa = false; ShowInfo("MGT armario: aceitou %s\n", t.c_str()); }
			}
			check("armario: pilha torta, repetida ou com visual que a conta nao tem e recusada", recusa && midgard::armario_pilha(sd->id) == p1);
			ar(sd, "53 vestir " + me + base + "2,0,1,h,b,3");
			const bool dojogo = has("ok|") && midgard::armario_pilha(sd->id).empty();
			ar(sd, "54 vestir " + me + base + "0,2,1,h,b,3");
			const bool ordem = midgard::armario_pilha(sd->id) == "0,2,1,h,b,3";
			ar(sd, "55 vestir " + me + base + "-" + p1);
			check("armario: a ordem do jogo e nenhuma, outra ordem vale e camada escondida e aceita", dojogo && ordem && midgard::armario_pilha(sd->id) == "-" + p1);
			midgard::set_config_int("armario", "camadas", 1, "teste");
			ar(sd, "56 vestir " + me + base + p1);
			const bool limite = has("err|");
			midgard::set_config_int("armario", "camadas", 0, "teste");
			pc_set_costume_view(sd);
			const bool zero = midgard::armario_pilha(sd->id).empty();
			midgard::set_config_int("armario", "camadas", 6, "teste");
			pc_set_costume_view(sd);
			map_setmapflag(campo, MF_NOCOSTUME, true);
			pc_set_costume_view(sd);
			const bool nc = midgard::armario_pilha(sd->id).empty();
			map_setmapflag(campo, MF_NOCOSTUME, false);
			pc_set_costume_view(sd);
			check("armario: limite, limite zero e mapa sem costume", limite && zero && nc && midgard::armario_pilha(sd->id) == "-" + p1);
			// conjunto leva a pilha, e a troca sozinha do membro sem client também
			ar(sd, "57 salvar 0 UGlsaGE" + base + p1);
			const std::string c3 = id_of();
			ar(sd, "58 auto 150998 1 " + c3 + " " + c2);
			m2->m = campo; midgard::armario_tick(gettick());
			const bool semp = midgard::armario_pilha(m2->id).empty();
			m2->m = cidade; midgard::armario_tick(gettick());
			check("armario: membro sem client troca sozinho com as camadas do conjunto", semp && midgard::armario_pilha(m2->id) == p1 && m2->status.head_top == look(h1));
			{   // as outras telas (#1297): membro no jogo (m2) e personagem fora (150997), os dois com p1
				ar(sd, "58 pilhas");
				const bool pilhas = has("[150998,\"" + p1 + "\"]") && has("[150997,\"" + p1 + "\"]") && !has("150996");
				midgard::legacy_ui(0, sd, "58 chars");
				const bool chars = has("],\"" + p1 + "\"]") && has("\"Fora\"");
				midgard::legacy_ui(0, sd, "58 roster");
				const bool roster = has("\"Fora\",\"" + p1 + "\"]") && has("\"Membro\",\"" + p1 + "\"]");
				sd->group = player_group_db.find(99);   // a janela do Grupo só responde a GM
				midgard::grupo_ui(0, sd, "58 estado");
				sd->group = player_group_db.find(0);
				const bool grupo = has(",\"" + p1 + "\"],");
				if (!pilhas || !chars || !roster || !grupo) ShowInfo("MGT armario: telas %d %d %d %d\n", pilhas, chars, roster, grupo);
				check("armario: Grupo, Personagens, Legado e selecao recebem as camadas, tambem de quem esta fora", pilhas && chars && roster && grupo);
			}
			const std::string p2 = "2,0,1,h,b,3," + x3;
			ar(sd, "59 salvar " + c3 + " UGlsaGE" + base + p2);
			const bool muda = midgard::armario_pilha(m2->id) == p2;
			midgard::armario_final();
			midgard::armario_init();
			pc_set_costume_view(sd);
			pc_set_costume_view(m2);
			ar(sd, "60 get");
			check("armario: mudar a pilha do conjunto muda quem usa, e tudo volta depois de reiniciar", muda && midgard::armario_pilha(m2->id) == p2 && midgard::armario_pilha(sd->id) == "-" + p1 && has(",\"" + p2 + "\",\"\"]") && has("\"camadas\":6"));
			{   // conjunto só dos personagens marcados (#1307)
				ar(sd, "70 salvar 0 U28 " + L(h2) + " 0 0 0 - 150998");
				const std::string c4 = id_of();
				ar(sd, "71 get");
				const bool dono = has("[" + c4 + ",\"U28\"," + L(h2) + ",0,0,0,\"\",\"150998\"]");
				ar(sd, "72 vestir " + me + " conj " + c4);
				const bool nega = has("err|");
				ar(sd, "73 vestir 150998," + me + " conj " + c4);
				const bool junto = has("err|") && m2->status.head_top != look(h2);
				ar(sd, "74 auto " + me + " 1 " + c4 + " 0");
				const bool troca = has("err|");
				ar(sd, "75 vestir 150998 conj " + c4);
				const bool veste = has("ok|") && m2->status.head_top == look(h2);
				ar(sd, "76 salvar 0 U28 " + L(h2) + " 0 0 0 - 150996");
				check("armario: conjunto de personagem marcado so ele veste, na mao e na troca, e o dono tem de ser da conta", dono && nega && junto && troca && veste && has("err|"));
				// da conta para um personagem: os outros ficam com a aparência e param de acompanhar; sem o campo, o dono não muda
				ar(sd, "77 vestir " + me + " conj " + c3);
				ar(sd, "78 auto " + me + " 0 " + c3 + " " + c3);
				ar(sd, "79 salvar " + c3 + " UGlsaGE" + base + p1 + " 150998");
				const bool fica = midgard::armario_pilha(sd->id) == p2;
				ar(sd, "80 salvar " + c3 + " UGlsaGE" + base + p1);
				ar(sd, "81 get");
				const bool mantem = has(",\"" + p1 + "\",\"150998\"]");
				ar(sd, "82 grupo");
				check("armario: passar o conjunto para um personagem solta os outros", fica && mantem && !has("],0,0," + c3) && has("ok|"));
				// vários marcados: os dois vestem juntos; desmarcar um solta só ele
				ar(sd, "84 salvar " + c4 + " U28 " + L(h2) + " 0 0 0 - " + me + ",150998");
				ar(sd, "85 vestir 150998," + me + " conj " + c4);
				const bool dois = has("ok|") && sd->status.head_top == look(h2) && m2->status.head_top == look(h2);
				ar(sd, "86 salvar " + c4 + " U28 " + L(h2) + " 0 0 0 - 150998");
				ar(sd, "87 salvar " + c4 + " U28 " + L(h3) + " 0 0 0 -");
				const bool so = m2->status.head_top == look(h3) && sd->status.head_top == look(h2);
				ar(sd, "88 salvar " + c4 + " U28 " + L(h2) + " 0 0 0 - 150998,150996");
				check("armario: conjunto de varios personagens, e desmarcar um solta so ele", dois && so && has("err|"));
				ar(sd, "89 salvar " + c4 + " U28 " + L(h2) + " 0 0 0 - 150998");
				midgard::armario_final();
				midgard::armario_init();
				ar(sd, "83 get");
				check("armario: os donos do conjunto voltam do banco", has("[" + c4 + ",\"U28\"," + L(h2) + ",0,0,0,\"\",\"150998\"]"));
			}
			sd->group = player_group_db.find(0);
			ar(sd, "61 camadas 3");
			check("armario: so GM muda o limite de camadas", has("err|Só GM"));
		}
		{   // efeito e pegada (#1719): 300152 = efeito 14, 313955 = pegada 259, 400309 = chapéu com desenho e o efeito 176, 29727 e 19433 = efeito 98
			const t_tick t0 = gettick_nocache();
			int32 cartas = 0;
			for (const auto& [id, d] : item_db) cartas += midgard::armario_carta(id);
			ShowInfo("MGT armario: %d cartas de efeito, todos os itens lidos em %d ms\n", cartas, static_cast<int32>(DIFF_TICK(gettick_nocache(), t0)));
			check("armario: acha as cartas de efeito e de pegada", cartas >= 45 && midgard::armario_carta(300152) && midgard::armario_carta(313955) && !midgard::armario_carta(400309) && !midgard::armario_carta(4001));
			const std::string base = "vestir " + me + " " + L(h2) + " 0 0 0 - ", chapeu = L(400309);
			auto mostra = []() { return midgard::armario_mostra(sd->id); };
			put(20, 300152, 1, 7020); put(21, 313955, 1, 7021); put(22, 400309, 1, 7022);
			ar(sd, "100 tenho");
			const bool tem = has("[300152,1,0]") && has("[313955,1,0]");
			ar(sd, "101 " + base + "14 259");
			const bool antes = has("err|");
			ar(sd, "102 reg 4.14,5.259,4.176,0." + chapeu);
			const bool reg = has("\"n\":4") && sd->inventory.u.items_inventory[20].nameid == 300152;
			ar(sd, "103 get");
			check("armario: carta de efeito e de pegada registram sem gastar, e o chapeu registra o desenho e o efeito", tem && antes && reg && has("[4,14,300152]") && has("[5,259,313955]") && has("[4,176,400309]") && has("[0," + chapeu + ",400309]"));
			sd->ud.hatEffects.clear();
			ar(sd, "104 " + base + "14 259");
			const bool usa = has("ok|") && mostra() == "14,259" && sd->status.head_top == look(h2);
			sd->ud.hatEffects = { 176, 227 };   // o que os scripts do equipamento ligam: um efeito e uma pegada
			midgard::armario_efeito(*sd, 176, true);
			const bool tapa = mostra() == "14,259";
			ar(sd, "105 " + base + "0 259");
			const bool meio_a_meio = mostra() == "176,259";
			ar(sd, "106 " + base + "-1 -1");
			const bool some = mostra().empty();
			ar(sd, "107 " + base + "0 0");
			const bool volta = mostra() == "176,227";
			ar(sd, "108 " + base + "176 0");
			sd->ud.hatEffects.clear();           // tirou o item que tinha o mesmo efeito
			midgard::armario_efeito(*sd, 176, false);
			const bool fica = mostra() == "176";
			if (!usa || !tapa || !meio_a_meio || !some || !volta || !fica) ShowInfo("MGT armario: efeito %d %d %d %d %d %d | %s\n", usa, tapa, meio_a_meio, some, volta, fica, mostra().c_str());
			check("armario: efeito e pegada escolhidos tapam os do equipamento, somem, voltam, e tirar o item nao apaga o escolhido", usa && tapa && meio_a_meio && some && volta && fica);
			map_setmapflag(sd->m, MF_NOCOSTUME, true);
			const bool nc = midgard::armario_efeitos(*sd, { 227 }) == std::vector<int16>{ 227 };
			map_setmapflag(sd->m, MF_NOCOSTUME, false);
			check("armario: mapa sem costume usa a lista do equipamento", nc && midgard::armario_efeitos(*sd, { 227 }) == std::vector<int16>({ 227, 176 }));
			bool recusa = true;
			for (const char* t : { "98 0", "259 0", "0 14", "14", "a b", "-2 0" }) {
				ar(sd, "109 " + base + t);
				if (!has("err|")) { recusa = false; ShowInfo("MGT armario: aceitou efeito %s\n", t); }
			}
			ar(sd, "110 vestir " + me + " " + L(h2) + " 0 0 0 4.14,0,1,2,h,b,3");
			check("armario: efeito que a conta nao tem, no lugar errado, torto ou como camada e recusado", recusa && has("err|") && mostra() == "176");
			ar(sd, "111 salvar 0 Rng " + L(h1) + " 0 0 0 - 0 14 259");
			const std::string cf = id_of();
			ar(sd, "112 vestir " + me + " conj " + cf);
			const bool conj = mostra() == "14,259";
			ar(sd, "113 salvar " + cf + " Rng " + L(h1) + " 0 0 0");   // client antigo: sem os campos, não apaga
			const bool guarda = mostra() == "14,259";
			ar(sd, "114 salvar " + cf + " Rng " + L(h1) + " 0 0 0 - 0 176 -1");
			const bool muda = mostra() == "176";
			midgard::armario_final(); midgard::armario_init();
			pc_set_costume_view(sd);
			const bool bd = mostra() == "176";
			ar(sd, "115 get");
			const bool lista = has("\"fx\":[[" + cf + ",176,-1]]");
			const std::string era = midgard::armario_pilha_de(150997), fora = "vestir 150997 " + L(h1) + " 0 0 " + L(capa) + " ";
			ar(sd, "116 " + fora + "- 176 -1");
			ar(sd, "116 grupo");
			if (!conj || !guarda || !muda || !bd || !lista) ShowInfo("MGT armario: conjunto com efeito %d %d %d %d %d | %s\n", conj, guarda, muda, bd, lista, midgard::ui_last_reply.c_str());
			check("armario: o conjunto guarda efeito e pegada, muda quem usa e volta do banco", conj && guarda && muda && bd && lista && has("\"\",0,0,0,[0,0],[176,-1]]"));
			ar(sd, "116 " + fora + (era.empty() ? "-" : era));
			const bool um = midgard::armario_registra(*sd, 29727), dois = !midgard::armario_registra(*sd, 29727) && midgard::armario_tem(*sd, 29727);
			ar(sd, "117 desejo 4 98 19433 1");
			check("armario: o mesmo efeito em outro item conta uma vez", um && dois && has("err|Esse visual"));
			ar(sd, "118 excluir " + cf);
			ar(sd, "119 vestir " + me + " " + L(h1) + " 0 0 0");
			check("armario: pedido sem efeito volta ao do equipamento", has("ok|") && mostra().empty());
			for (int32 i = 20; i < 23; ++i) put(i, 0, 0, 0);
			Sql_QueryStr(mmysql_handle, "DELETE FROM `midgard_armario_visual` WHERE `account_id` = 2000001 AND (`lugar` > 3 OR `item_id` = 400309)");
			midgard::armario_final(); midgard::armario_init();
			pc_set_costume_view(sd);
		}
		{   // sprite trocado no Editor de itens (#1329): a coleção, os conjuntos e quem está usando seguem o item
			sd->group = player_group_db.find(99);
			auto ie = [](const std::string& line) { midgard::itemedit_ui(0, sd, line.c_str()); };
			const int32 A = look(h1);
			auto topo = [](const item_data& d) { return d.type == IT_ARMOR && (d.equip & (EQP_HEAD_TOP | EQP_COSTUME_HEAD_TOP)); };
			std::vector<std::shared_ptr<item_data>> iguais;   // outros itens com o mesmo desenho
			t_itemid h4 = 0, h5 = 0;                          // dois chapéus que a conta não registrou
			for (const auto& [id, d] : item_db) {
				if (!topo(*d) || d->look == 0 || id == h1) continue;
				if (static_cast<int32>(d->look) == A) iguais.push_back(d);
				else if (d->look != itemdb_search(h2)->look && d->look != itemdb_search(h3)->look && d->look != itemdb_search(cos)->look && d->look != itemdb_search(multi)->look) {
					if (!h4) h4 = id; else if (!h5 && d->look != itemdb_search(h4)->look) h5 = id;
				}
			}
			for (const auto& d : iguais) d->look = 0;
			const std::string sA = std::to_string(A), sH = std::to_string(h1), x2 = "0." + L(h2);
			const std::string pA = "0." + sA + "," + x2 + ",0,1,2,h,b,3";
			ar(sd, "90 salvar 0 Rm94 " + sA + " 0 0 0 " + pA);
			const std::string cj = id_of();
			ar(sd, "91 vestir 150998 conj " + cj);
			ar(sd, "92 vestir 150997 " + sA + " 0 0 0 -0." + sA + ",0,1,2,h,b,3");
			const bool antes = m2->status.head_top == A && midgard::armario_pilha(m2->id) == pA;
			ie("93 set " + sH + " sp=h.ro_" + sH + "_000000aa.0");
			const int32 N = look(h1);
			const std::string sN = std::to_string(N), pN = "0." + sN + "," + x2 + ",0,1,2,h,b,3";
			ar(sd, "94 get");
			const bool cole = N != A && has("[0," + sN + "," + sH + "]") && !has("[0," + sA + ",") && has("[" + cj + ",\"Rm94\"," + sN + ",0,0,0,\"" + pN + "\"");
			const bool usa = m2->status.head_top == N && m2->vd.look[LOOK_HEAD_TOP] == N && midgard::armario_pilha(m2->id) == pN;
			const bool fora = midgard::armario_pilha_de(150997) == "-0." + sN + ",0,1,2,h,b,3";
			if (!antes || !cole || !usa || !fora) ShowInfo("MGT armario: sprite %d %d %d %d | %s\n", antes, cole, usa, fora, midgard::ui_last_reply.c_str());
			check("armario: sprite trocado passa para a colecao, o conjunto e quem usa, no jogo e fora", antes && cole && usa && fora);
			midgard::armario_final(); midgard::armario_init();
			ar(sd, "95 get");
			check("armario: sprite trocado continua depois de reiniciar", has("[0," + sN + "," + sH + "]") && has("\"" + pN + "\"") && midgard::armario_pilha_de(150997) == "-0." + sN + ",0,1,2,h,b,3");
			ie("96 set " + sH + " sp=h.ro_" + sH + "_000000bb." + sN);   // outro arquivo no mesmo desenho: nada muda aqui
			ar(sd, "97 get");
			const bool mesmo = look(h1) == N && has("[0," + sN + "," + sH + "]");
			// trocado com o Armário sem saber (versão antiga): o boot acha pelo item de origem
			itemdb_search(h1)->look = A;
			midgard::armario_final(); midgard::armario_init();
			ar(sd, "98 get");
			const bool boot = has("[0," + sA + "," + sH + "]") && !has("[0," + sN + ",") && has("\"" + pA + "\"") && midgard::armario_pilha_de(150997) == "-0." + sA + ",0,1,2,h,b,3";
			itemdb_search(h1)->look = N;
			midgard::armario_desenhos();
			ie("99 reset " + sH);
			ar(sd, "100 get");
			check("armario: mesmo desenho com outro arquivo, conserto no boot e voltar ao original", mesmo && boot && look(h1) == A && has("[0," + sA + "," + sH + "]") && !has("[0," + sN + ","));
			// outro item ainda tem o desenho antigo: o antigo fica e o novo entra registrado
			const uint32 l4 = itemdb_search(h4)->look, l5 = itemdb_search(h5)->look;
			itemdb_search(h4)->look = A;
			itemdb_search(h1)->look = N;
			midgard::armario_desenhos();
			ar(sd, "101 get");
			const bool dois = has("[0," + sA + "," + std::to_string(h4) + "]") && has("[0," + sN + "," + sH + "]") && has("\"" + pA + "\"") && midgard::armario_pilha_de(150998).find("0." + sA) != std::string::npos;
			ar(sd, "102 vestir 150998 0 0 0 0 0." + sN + ",0." + sA + ",0,1,2,h,b,3");
			const bool empilha = has("ok|");
			itemdb_search(h1)->look = A;
			midgard::armario_desenhos();
			ar(sd, "103 get");
			const bool junta = !has("[0," + sN + ",") && midgard::armario_pilha_de(150998) == "0." + sA + ",0,1,2,h,b,3";
			if (!dois || !empilha || !junta) ShowInfo("MGT armario: iguais %d %d %d | %s\n", dois, empilha, junta, midgard::ui_last_reply.c_str());
			check("armario: desenho que outro item ainda usa fica, e a camada nao repete", dois && empilha && junta);
			// desejo segue o item; se o desenho novo já é da conta, some
			ar(sd, "104 desejo 0 " + std::to_string(l5) + " " + std::to_string(h5) + " 1");
			const bool pediu = has("ok|");
			itemdb_search(h5)->look = N;
			midgard::armario_desenhos();
			midgard::armario_final(); midgard::armario_init();
			ar(sd, "105 get");
			const bool segue = has("\"d\":[[0," + sN + "," + std::to_string(h5) + "]]");
			itemdb_search(h5)->look = look(h2);
			midgard::armario_desenhos();
			ar(sd, "106 get");
			check("armario: desejo segue o item e some se o visual ja e da conta", pediu && segue && has("\"d\":[]"));
			itemdb_search(h5)->look = l5;
			itemdb_search(h4)->look = l4;
			for (const auto& d : iguais) d->look = static_cast<uint32>(A);
			const t_tick t2 = gettick_nocache();
			for (int32 i = 0; i < 1000; ++i) midgard::armario_desenhos();
			ShowInfo("MGT armario: mil conferencias de sprite em %d ms\n", static_cast<int32>(DIFF_TICK(gettick_nocache(), t2)));
			sd->group = player_group_db.find(0);
		}
		{   // registrar sozinho (#1386)
			auto q = [](const std::string& s) { Sql_QueryStr(mmysql_handle, s.c_str()); };
			auto conta = [&]() {   // visuais gravados no banco
				int32 n = 0;
				q("SELECT COUNT(*) FROM `midgard_armario_visual` WHERE `account_id` = 2000001");
				if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) { char* d = nullptr; Sql_GetData(mmysql_handle, 0, &d, nullptr); n = d ? atoi(d) : 0; }
				Sql_FreeResult(mmysql_handle);
				return n;
			};
			for (int32 i = 0; i < MAX_INVENTORY; ++i) put(i, 0, 0, 0);
			q("DELETE FROM `midgard_armario_visual` WHERE `account_id` = 2000001");
			q("DELETE FROM `midgard_armario_desejo` WHERE `account_id` = 2000001");
			q("DELETE FROM `inventory` WHERE `char_id` IN (150997, 150998)");
			q("DELETE FROM `storage` WHERE `account_id` = 2000001");
			for (int32 i = 0; i < MAX_INVENTORY; ++i) m2->inventory.u.items_inventory[i] = item{};
			midgard::armario_final(); midgard::armario_init();
			sd->group = player_group_db.find(99);
			auto V = [&](t_itemid id) { return "[0," + L(id) + "," + std::to_string(id) + "]"; };
			auto entra = [&](int32 i, t_itemid id, bool ident) {   // o que o pc_additem chama
				put(i, id, 1, 7100 + i);
				sd->inventory.u.items_inventory[i].identify = ident;
				midgard::armario_item(sd, i, LOG_TYPE_PICKDROP_MONSTER);
			};
			entra(0, h1, true);
			midgard::armario_tick(gettick());
			ar(sd, "110 get");
			check("armario sozinho: vem desligado e nao registra", has("\"sozinho\":0") && has("\"v\":[]") && conta() == 0);
			put(1, h2, 1, 7201); sd->inventory.u.items_inventory[1].identify = 0;
			ar(sd, "111 sozinho 1");
			const bool um = has("\"n\":1");
			ar(sd, "112 get");
			check("armario sozinho: ligar registra o que a conta ja tem, menos o nao identificado", um && has("\"sozinho\":1") && has(V(h1)) && !has(V(h2)) && conta() == 1);
			pc_identifyall(sd, true);   // passa pelo clif_item_identified
			ar(sd, "113 get");
			const bool espera = !has(V(h2));
			midgard::armario_tick(gettick());
			ar(sd, "114 get");
			check("armario sozinho: identificar registra na volta do relogio", espera && has(V(h2)) && conta() == 2);
			ar(sd, "115 desejo 0 " + L(h3) + " " + std::to_string(h3) + " 1");
			entra(2, h3, false);
			midgard::armario_tick(gettick());
			ar(sd, "116 get");
			const bool nao = !has("\"v\":[" + V(h3)) && conta() == 2 && has("\"d\":[" + V(h3));
			entra(2, h3, true); entra(3, cos, true); entra(4, h3, true); entra(5, h1, true);
			midgard::armario_tick(gettick());
			ar(sd, "117 get");
			check("armario sozinho: varios de uma vez, sem repetir, e o desejo sai", nao && has(V(cos)) && has("\"d\":[]") && conta() == 4);
			put(6, capa, 1, 7206);
			midgard::armario_item(sd, 6, LOG_TYPE_STORAGE);
			midgard::armario_tick(gettick());
			const bool kafra2 = conta() == 4;
			midgard::set_config_int("armario", "preco", 0, "teste");
			ar(sd, "118 preco 1000");
			sd->status.zeny = 5000;
			midgard::armario_item(sd, 6, LOG_TYPE_PICKDROP_MONSTER);
			midgard::armario_tick(gettick());
			const bool parado = conta() == 4 && sd->status.zeny == 5000;
			ar(sd, "119 sozinho 1");
			const bool recusa = has("err|O registro custa");
			ar(sd, "120 preco 0");
			ar(sd, "121 get");
			if (!kafra2 || !parado || !recusa) ShowInfo("MGT armario: sozinho %d %d %d %d\n", kafra2, parado, recusa, conta());
			check("armario sozinho: com preco fica parado sem gastar zeny, e volta sozinho quando fica gratis", kafra2 && parado && recusa && has("[3," + L(capa) + ",") && conta() == 5);
			// membro do grupo sem client: vale para a conta principal
			m2->inventory.u.items_inventory[0] = item{}; m2->inventory.u.items_inventory[0].nameid = multi; m2->inventory.u.items_inventory[0].amount = 1; m2->inventory.u.items_inventory[0].identify = 1;
			m2->inventory_data[0] = itemdb_search(multi);
			midgard::armario_item(m2, 0, LOG_TYPE_PICKDROP_MONSTER);
			midgard::armario_final();   // desligar o servidor antes do relógio também grava
			midgard::armario_init();
			ar(sd, "122 get");
			check("armario sozinho: membro do grupo registra na conta, e nada se perde ao desligar", has(V(multi)) && has("\"sozinho\":1") && conta() == 6);
			ar(sd, "123 sozinho 2");
			const bool torto = has("err|");
			// custo: item sem visual, visual que já tem, e a fila com muitos novos
			t_itemid pocao = 501;
			put(7, pocao, 1, 7207);
			t_tick t0 = gettick_nocache();
			for (int32 i = 0; i < 1000000; ++i) midgard::armario_item(sd, 7, LOG_TYPE_PICKDROP_MONSTER);
			const int32 a1 = static_cast<int32>(DIFF_TICK(gettick_nocache(), t0));
			t0 = gettick_nocache();
			for (int32 i = 0; i < 1000000; ++i) midgard::armario_item(sd, 0, LOG_TYPE_PICKDROP_MONSTER);
			const int32 a2 = static_cast<int32>(DIFF_TICK(gettick_nocache(), t0));
			int32 novos = 0;
			for (const auto& [id, d] : item_db)
				if (d->type == IT_ARMOR && d->look != 0 && novos < 500) { entra(8, id, true); ++novos; }
			const int32 antes = conta();
			t0 = gettick_nocache();
			midgard::armario_tick(gettick());
			const int32 a3 = static_cast<int32>(DIFF_TICK(gettick_nocache(), t0));
			ShowInfo("MGT armario sozinho: 1 milhao de pocoes %d ms, 1 milhao de visuais repetidos %d ms, %d visuais novos num INSERT %d ms\n", a1, a2, conta() - antes, a3);
			ar(sd, "124 sozinho 0");
			const int32 fim_n = conta();
			q("DELETE FROM `midgard_armario_visual` WHERE `account_id` = 2000001");
			midgard::armario_final(); midgard::armario_init();
			entra(9, h1, true);
			midgard::armario_tick(gettick());
			ar(sd, "125 get");
			check("armario sozinho: desligar para, pedido torto e recusado", torto && fim_n > antes && has("\"sozinho\":0") && conta() == 0);
			for (int32 i = 0; i < 10; ++i) put(i, 0, 0, 0);
			sd->group = player_group_db.find(0);
		}
		{   // custo do gancho para quem usa
			const t_tick t0 = gettick_nocache();
			for (int32 i = 0; i < 200000; ++i) midgard::armario_view(*sd);
			ShowInfo("MGT armario: 200 mil ganchos em %d ms\n", static_cast<int32>(DIFF_TICK(gettick_nocache(), t0)));
			const t_tick t1 = gettick_nocache();
			ar(sd, "41 tenho");
			ShowInfo("MGT armario: tenho em %d ms\n", static_cast<int32>(DIFF_TICK(gettick_nocache(), t1)));
		}
		map_deliddb(m2);
		map_deliddb(sd);
		map_setmapflag(cidade, MF_TOWN, town);
		sd->status = was_status;
		sd->state = was_state;
		sd->prev = was_prev;
		sd->m = was_m;
		std::fill(std::begin(sd->equip_index), std::end(sd->equip_index), static_cast<int16>(-1));
		for (int32 i = 0; i < 6; ++i) put(i, 0, 0, 0);
	}
	{  // Dungeons (épico 86, #1413): entradas da tabela, o que a janela lê, instância aberta e encerrar.
		auto dg = [](const std::string& r) { midgard::dungeon_ui(0, sd, r.c_str()); };
		auto has = [](const std::string& t) { return midgard::ui_last_reply.find(t) != std::string::npos; };
		int32 portas = 0, ruins = 0;
		for (const auto& p : midgard::DUNGEON_PORTAS) {
			const int16 m = map_mapname2mapid(p.mapa);
			int16 x = p.x, y = p.y;
			if (m >= 0) midgard::celula_ao_lado(m, x, y);
			++portas;
			if (std::max(std::abs(x - p.x), std::abs(y - p.y)) > 4)
				ShowInfo("MGT dungeon: %d.%d %s %d,%d chega em %d,%d\n", p.id, p.n, p.mapa, p.x, p.y, x, y);
			if (m < 0 || (p.n == 0 && instance_db.find(p.id) == nullptr) || !map_getcell(m, x, y, CELL_CHKPASS) || (x == p.x && y == p.y)) {
				++ruins;
				ShowInfo("MGT dungeon: entrada ruim %d.%d %s %d,%d\n", p.id, p.n, p.mapa, p.x, p.y);
			}
		}
		ShowInfo("MGT dungeon: %d entradas\n", portas);
		check("dungeon: toda entrada existe e tem celula livre ao lado", portas > 70 && ruins == 0);
		const auto was_log = sd->quest_log;
		const auto was_n = sd->num_quests;
		const uint32 was_party = sd->status.party_id;
		const uint32 lv = sd->status.base_level;
		struct quest dg_log[3] = {};
		dg_log[0].quest_id = 12317; dg_log[0].state = Q_ACTIVE; dg_log[0].time = static_cast<uint32>(time(nullptr)) + 3600;
		dg_log[1].quest_id = 15006; dg_log[1].state = Q_COMPLETE;
		dg_log[2].quest_id = 99; dg_log[2].state = Q_ACTIVE;
		sd->quest_log = dg_log;
		sd->num_quests = 3;
		sd->status.party_id = 0;
		sd->status.base_level = 273;
		pc_setglobalreg(sd, add_str("ep18_main"), 57);
		put(0, 6436, 2, 0);
		dg("1 estado 12317,15006,40000 ep18_main,ep19_main 6436,6442");
		check("dungeon: estado traz nivel, espera, quest feita, variavel e item", has("ok|{\"lv\":273,") && has("\"q\":[[12317,1,3600],[15006,2,0]]") && has("\"v\":{\"ep18_main\":57}") && has("\"i\":{\"6436\":2}") && has("\"pt\":[0,0]") && has("\"in\":null}"));
		dg("2 estado - - -");
		const bool vazio = has("\"q\":[],\"v\":{},\"i\":{}");
		dg("3 estado 1;2 - -");
		const bool torto = has("err|");
		dg("4 estado - a'b -");
		check("dungeon: lista vazia e pedido torto", vazio && torto && has("err|"));
		dg("5 ir 4444");
		const bool sem = has("err|Essa entrada");
		dg("6 ir 12 9");
		const bool sem_n = has("err|Essa entrada");
		dg("7 encerrar");
		check("dungeon: destino fora da tabela e encerrar sem dungeon sao recusados", sem && sem_n && has("err|Nenhuma"));
		// Entrar direto (#1423): a tabela existe no servidor e o que não pode é recusado
		bool tabela = true;
		for (const auto& d : midgard::DUNGEON_DIRETAS) {
			const auto db = instance_db.find(d.id);
			tabela = tabela && db != nullptr && db->name == d.nome;
			for (const char* l : { d.cd, d.da }) {
				std::istringstream in(l);
				for (std::string q; std::getline(in, q, ',');)
					tabela = tabela && quest_search(std::atoi(q.c_str() + (q[0] == '=' ? 1 : 0))) != nullptr;
			}
		}
		check("dungeon: Entrar direto so tem instancia e quest que existem", tabela);
		dg("71 direto 12");
		const bool so_npc = has("err|Esta dungeon s");
		dg("72 direto 25");
		check("dungeon: Entrar direto recusa a que nao esta na tabela e quem nao tem grupo", so_npc && has("err|Crie um grupo"));
		const auto was_type = sd->type;
		const auto was_id = sd->id;
		sd->type = BL_PC;
		sd->id = sd->status.account_id;
		map_addiddb(sd);
		const int32 inst = instance_create(sd->status.char_id, "Old Glast Heim", IM_CHAR);
		ShowInfo("MGT dungeon: instancia %d\n", inst);
		dg("8 estado - - -");
		const bool aberta = has("\"in\":{\"id\":12,\"in\":0,\"keep\":") && has("\"end\":1}");
		dg("9 encerrar");
		const bool fechou = has("ok|1");
		dg("10 estado - - -");
		check("dungeon: a instancia aberta aparece, e encerrar fecha", inst > 0 && aberta && fechou && has("\"in\":null}"));
		map_deliddb(sd);
		sd->type = was_type;
		sd->id = was_id;
		pc_setglobalreg(sd, add_str("ep18_main"), 0);
		put(0, 0, 0, 0);
		sd->quest_log = was_log;
		sd->num_quests = was_n;
		sd->status.party_id = was_party;
		sd->status.base_level = lv;
	}
	{  // Dungeons próprias (#1415 a #1417): o texto, a luta do Ashen Throne do começo ao fim, o piso da vida, os guardiões, a área e o bot.
		for (const auto& d : midgard::DUNGEON_PROPRIAS) {
			const std::string por = midgard::motor_confere(d.texto);
			if (!por.empty()) ShowInfo("MGT motor: %d %s\n", d.id, por.c_str());
			check("motor: texto da dungeon propria e valido", por.empty());
		}
		std::string torto = midgard::DUNGEON_PROPRIAS[0].texto;
		const auto troca = [&torto](const char* a, const char* b) { std::string t = torto; if (const size_t i = t.find(a); i != std::string::npos) t.replace(i, strlen(a), b); return midgard::motor_confere(t); };
		check("motor: texto torto e recusado", !troca("ate=0", "ate=60").empty() && !troca("ate=0", "ate=10").empty() && !troca("usa=brasa", "usa=brisa").empty() && !troca("chefe=30901", "chefe=29999").empty()
			&& !troca("entra=76,53", "entra=2,2").empty() && !troca("etapa=selos", "etapa=selas").empty());
		const auto was_type = sd->type;
		const auto was_id = sd->id;
		const int16 m0 = sd->m, x0 = sd->x, y0 = sd->y;
		block_list* const was_prev = sd->prev;
		const status_data was_bs = sd->battle_status;
		sd->type = BL_PC;
		sd->id = sd->status.account_id;
		map_addiddb(sd);
		midgard::set_config_int("dungeon", "bot_ms", 0, "teste");
		const int16 m = midgard::motor_teste(*sd, 90001, 0);
		check("motor: abre a instancia no mapa novo", m >= 0 && midgard::dungeon_aqui(m) && !midgard::dungeon_aqui(m0));
		if (m >= 0) {
			sd->m = m;
			sd->x = 76;
			sd->y = 53;
			sd->prev = nullptr;
			sd->ud.walktimer = INVALID_TIMER;
			map_addblock(sd);
			sd->battle_status.max_hp = sd->battle_status.hp = 100000;
			t_tick t = gettick();
			const auto passa = [&](int32 ms) { t += ms; midgard::motor_passo(m, t); return midgard::motor_ver(m); };
			const auto mobs = [&]() {
				std::vector<mob_data*> v;
				s_mapiterator* it = mapit_alloc(MAPIT_NORMAL, BL_MOB);
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == m && !status_isdead(*bl)) v.push_back(BL_CAST(BL_MOB, bl));
				mapit_free(it);
				return v;
			};
			const auto bate = [&](mob_data* md, int32 n) { for (int32 i = 0; i < n && md != nullptr && !status_isdead(*md); ++i) status_damage(sd, md, 2000000000, 0, 0, 0, 0, 0); };
			auto v = passa(0);
			bool ondas = v.estado == 2 && v.etapa == 0;
			for (int32 o = 0; o < 3; ++o) {
				const auto l = mobs();
				ondas = ondas && l.size() == 12 && midgard::motor_ver(m).etapa == 0;
				for (mob_data* md : l) bate(md, 1);
				v = passa(200);
			}
			ShowInfo("MGT motor: depois das ondas estado %d etapa %d vidas %d\n", v.estado, v.etapa, v.vidas);
			check("motor: tres ondas de 12 e so entao o chefe", ondas && v.etapa == 1 && v.chefe != 0 && v.vidas == 3);
			mob_data* boss = map_id2md(v.chefe);
			const bool alvo1 = boss != nullptr && midgard::dungeon_alvo(*boss);
			auto& ib = sd->indexed_bonus;
			const auto was_ib = ib;
			std::fill(std::begin(ib.subrace), std::end(ib.subrace), 0); std::fill(std::begin(ib.subclass), std::end(ib.subclass), 0);
			std::fill(std::begin(ib.subele), std::end(ib.subele), 0); std::fill(std::begin(ib.subele_script), std::end(ib.subele_script), 0);
			sd->battle_status.def_ele = ELE_NEUTRAL; sd->battle_status.ele_lv = 1;
			sd->battle_status.hp = 100000;
			v = passa(3100);   // brasa: uma área, em cima do personagem; e a lança, porque está longe
			check("motor: de longe, a lanca de fogo tira metade do golpe", sd->battle_status.hp == 94000);
			ib.subele[ELE_FIRE] = 40;
			int16 bx = 0, by = 0;
			const int32 bot = midgard::dungeon_bot(*sd, bx, by);
			ShowInfo("MGT motor: %d areas, bot %d para %d,%d\n", v.areas, bot, bx, by);
			check("motor: a area nasce e o bot sai dela", v.areas == 1 && bot == midgard::DBOT_ANDAR && map_getcell(m, bx, by, CELL_CHKPASS) && std::max(std::abs(bx - 76), std::abs(by - 53)) >= 3);
			sd->battle_status.hp = 100000;
			{   // #1454: sair sem perder o alvo, dar a volta, e nao entrar em area
				int16 ax = 0, ay = 0;
				midgard::t_caminho cam;
				const int16 ox = sd->x, oy = sd->y;
				const auto fora = [&](int32 x, int32 y, int32 cx, int32 cy, int32 r) { return (x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r + r; };
				map_moveblock(sd, boss->x + 1, boss->y, t);
				midgard::motor_area(m, sd->x, sd->y, 3, 2600);
				const bool perto = midgard::dungeon_bot(*sd, ax, ay, boss, 2) == midgard::DBOT_ANDAR && fora(ax, ay, sd->x, sd->y, 3) && std::max(std::abs(ax - boss->x), std::abs(ay - boss->y)) <= 3;
				midgard::motor_area(m, sd->x, sd->y, 3, 300);   // sem tempo: a saida mais curta
				const bool corre = midgard::dungeon_bot(*sd, ax, ay, boss, 2) == midgard::DBOT_ANDAR && std::max(std::abs(ax - sd->x), std::abs(ay - sd->y)) <= 4;
				map_moveblock(sd, boss->x - 10, boss->y, t);
				midgard::motor_area(m, boss->x - 5, boss->y, 3, 2600);
				bool volta = midgard::dungeon_caminho(*sd, boss->x, boss->y, 1, cam) && !cam.empty() && std::max(std::abs(cam.back().first - boss->x), std::abs(cam.back().second - boss->y)) <= 1;
				for (const auto& [x, y] : cam) volta = volta && fora(x, y, boss->x - 5, boss->y, 3) && map_getcell(m, x, y, CELL_CHKPASS);
				const size_t passos = cam.size();
				const bool direto = midgard::dungeon_livre(*sd, boss->x - 1, boss->y);
				const bool longe = midgard::dungeon_caminho(*sd, boss->x, boss->y, 14, cam) && cam.empty() && midgard::dungeon_bot(*sd, ax, ay, boss, 14) == midgard::DBOT_LIVRE;
				midgard::motor_area(m, boss->x, boss->y, 6, 2600);
				const bool cercado = midgard::dungeon_caminho(*sd, boss->x, boss->y, 1, cam);
				const bool vai9 = midgard::dungeon_caminho(*sd, boss->x, boss->y, 9, cam);
				ShowInfo("MGT motor: perto %d corre %d volta %d (%d passos) direto %d longe %d cercado %d alcance9 %d\n", perto, corre, volta, static_cast<int32>(passos), direto, longe, cercado, vai9);
				check("motor: sai do circulo para onde ainda alcanca o alvo, e sem tempo pela saida mais curta", perto && corre);
				check("motor: o corpo a corpo da a volta sem pisar em circulo", volta && passos >= 9 && !direto);
				check("motor: quem alcanca de longe segue livre para atacar", longe && !cercado && vai9);
				// o turno de verdade do Auto Caca: cada passo e andado na hora, conferindo se pisa no circulo
				const auto luta = [&](int32 dist, int32 alcance, int32 cx, int32 r, std::string& como) {
					map_moveblock(sd, boss->x - dist, boss->y, t);
					sd->battle_status.rhw.range = static_cast<uint16>(alcance);
					sd->ud.canmove_tick = 0;
					midgard::motor_area(m, cx, boss->y, r, 2600);
					autocaca_test_begin(sd, boss->mob_id, {}, false);
					int32 res = 0, andou = 0;   // 1 = atacou sem pisar em area, 2 = pisou
					for (int32 i = 0; i < 12 && res == 0; ++i) {
						como = autocaca_test_turno(sd);
						if (sd->ud.walktimer != INVALID_TIMER) {
							int32 x = sd->x, y = sd->y;
							for (int32 k = 0; k < sd->ud.walkpath.path_len; ++k) {
								x += dirx[sd->ud.walkpath.path[k]];
								y += diry[sd->ud.walkpath.path[k]];
								++andou;
								if (!fora(x, y, cx, boss->y, r)) res = 2;
							}
							unit_stop_walking(sd, USW_NONE);
							sd->ud.canmove_tick = 0;
							map_moveblock(sd, x, y, t);
						} else if (sd->ud.target == boss->id)
							res = 1;
					}
					unit_stop_attack(sd);
					autocaca_test_end(sd);
					ShowInfo("MGT motor: bot a %d celulas, alcance %d: %d, andou %d, %s\n", dist, alcance, res, andou, como.c_str());
					return res * 100 + andou;
				};
				std::string como;
				unit_dataset(sd);   // temporizadores vazios: com zero, o servidor acha que ele conjura e ataca
				sd->battle_status.mode = static_cast<e_mode>(MD_CANMOVE | MD_CANATTACK);
				sd->battle_status.speed = 150;
				const int32 melee = luta(10, 1, boss->x - 5, 3, como), arco = luta(10, 14, boss->x - 5, 3, como), preso = luta(10, 1, boss->x, 6, como);
				check("motor: o Auto Caca de perto da a volta e ataca, o de longe ataca parado, e so espera se nao ha volta", melee / 100 == 1 && melee % 100 >= 9 && arco == 100 && preso == 0 && como == "esperando a area explodir");
				map_moveblock(sd, ox, oy, t);
				midgard::motor_area(m, ox, oy, 3, 2600);
			}
			v = passa(2700);
			ShowInfo("MGT motor: vida depois da area %u de %u, %d areas\n", sd->battle_status.hp, sd->battle_status.max_hp, v.areas);
			check("motor: a area tira 80% da vida maxima e some", sd->battle_status.hp == 20000 && v.areas == 0);
			sd->battle_status.hp = 100000;
			bate(boss, 60);   // 120 bi: mataria o chefe inteiro
			v = midgard::motor_ver(m);
			ShowInfo("MGT motor: chefe com %lld, barra %u de %u\n", static_cast<long long>(v.total), boss != nullptr ? boss->status.hp : 0, boss != nullptr ? boss->status.max_hp : 0);
			check("motor: a vida para em 75% por maior que seja o dano", v.total == 82500000000LL && boss != nullptr && std::llabs(static_cast<long long>(boss->status.hp) - 1500000000LL) < 5 && alvo1 && !midgard::dungeon_alvo(*boss));
			v = passa(200);
			mob_data* aceso = map_id2md(v.alvo);
			mob_data* outro = nullptr;
			for (mob_data* md : mobs()) if (md != boss && md != aceso) outro = md;
			bate(boss, 1);
			bate(outro, 3);
			check("motor: so o guardiao aceso toma dano, e o bot sabe", v.etapa == 2 && aceso != nullptr && outro != nullptr && !status_isdead(*outro) && midgard::dungeon_alvo(*aceso) && !midgard::dungeon_alvo(*outro)
				&& !midgard::dungeon_alvo(*boss) && midgard::motor_ver(m).total == 82500000000LL);
			for (int32 i = 0; i < 4; ++i) {
				bate(map_id2md(v.alvo), 3);
				v = passa(200);
			}
			check("motor: quatro guardioes e a luta continua", v.etapa == 3 && midgard::dungeon_alvo(*boss));
			v = passa(3100);
			check("motor: a chuva traz tres areas de uma vez", v.areas == 3);
			sd->battle_status.hp = 100000;
			bate(boss, 60);
			v = passa(200);
			check("motor: em 50% vem o eclipse, com escudo", v.etapa == 4 && v.total == 55000000000LL && v.escudo == 6600000000LL && midgard::dungeon_alvo(*boss));
			v = passa(13500);   // faltam 6,3 s para o golpe
			const int32 corre = midgard::dungeon_bot(*sd, bx, by);
			check("motor: no fim do eclipse o bot corre para o circulo claro", corre == midgard::DBOT_ANDAR && std::hypot(bx - 92, by - 80) <= 4.5);
			bate(boss, 4);
			const bool guarda = midgard::motor_ver(m).total == 55000000000LL && midgard::motor_ver(m).escudo == 0;
			v = passa(200);
			check("motor: o escudo recebe no lugar da vida, e quebrado passa", guarda && v.etapa == 5);
			// coroa: o círculo cheio, depois o anel com o miolo livre; e o ajudante, que o bot põe na frente do chefe
			bool cheio = false, anel = false, volta = false, ajuda = false, quente = false, perto = false;
			map_moveblock(sd, 76, 64, t);
			for (int32 i = 0; i < 120 && !(cheio && anel && ajuda && quente); ++i) {
				sd->battle_status.hp = 100000;
				v = passa(200);
				const int32 perdeu = 100000 - static_cast<int32>(sd->battle_status.hp);
				quente = quente || perdeu == 9000 || perdeu == 9000 + 3600 || perdeu == 9000 + 12000;   // 15% com 40 de resistência a Fire
				perto = perto || perdeu == 12000 || perdeu == 9000 + 12000;
				boss = map_id2md(v.chefe);
				if (boss == nullptr) break;
				if (v.coroa == 1 && !cheio) {
					map_moveblock(sd, boss->x, boss->y, t);
					cheio = midgard::dungeon_bot(*sd, bx, by) == midgard::DBOT_ANDAR && std::hypot(bx - boss->x, by - boss->y) > 6;
					if (cheio) map_moveblock(sd, bx, by, t);
				} else if (v.coroa == 2 && !anel) {
					const bool sai = midgard::dungeon_bot(*sd, bx, by) == midgard::DBOT_ANDAR;
					volta = sai && std::hypot(bx - boss->x, by - boss->y) < 5;
					map_moveblock(sd, boss->x, boss->y, t);
					anel = midgard::dungeon_bot(*sd, bx, by) != midgard::DBOT_ANDAR;
				}
				for (mob_data* w : mobs())   // o ajudante nasce no canto, fora do alcance do bot: chega perto dele e confere
					if (!ajuda && w->mob_id == 30907) {
						const bool longe = midgard::dungeon_prioridade(*sd) == 0;
						const int16 ax = sd->x, ay = sd->y;
						map_moveblock(sd, w->x, w->y, t);
						ajuda = longe && map_id2md(midgard::dungeon_prioridade(*sd))->mob_id == 30907;
						map_moveblock(sd, ax, ay, t);
					}
			}
			ShowInfo("MGT motor: coroa cheio %d anel %d volta %d ajudante %d\n", cheio, anel, volta, ajuda);
			check("motor: coroa de fogo manda sair e depois voltar; ajudante vem antes do chefe", cheio && anel && volta && ajuda);
			ShowInfo("MGT motor: calor %d golpe de perto %d\n", quente, perto);
			check("motor: a onda de calor pega a sala e a resistencia a Fire reduz", quente);
			ib = was_ib;
			sd->battle_status.hp = 100000;
			autocaca_test_begin(sd, 1002, {}, true);
			const bool bot_antes = autocaca_is_hunting(sd->status.char_id);
			for (int32 i = 0; i < 40 && midgard::motor_ver(m).estado == 2; ++i) {
				bate(map_id2md(midgard::motor_ver(m).chefe), 2);
				sd->battle_status.hp = 100000;
				v = passa(200);
			}
			ShowInfo("MGT motor: fim estado %d etapa %d\n", v.estado, v.etapa);
			check("motor: a vitoria desliga o Auto Caca de quem joga (#1883)", bot_antes && v.estado == 3 && !autocaca_em_ciclo(sd->status.char_id));
			check("motor: o chefe morre, a dungeon e vencida e nada sobra no mapa", v.estado == 3 && mobs().empty());
			map_delblock(sd);
			midgard::motor_fecha(m);
			check("motor: fecha a instancia", !midgard::dungeon_aqui(m));
		}
		if (const int16 q = midgard::motor_teste(*sd, 90001, 14); q >= 0) {   // Abismo IV (#1828): vida, tempo, golpe acima de 2,1 bilhões e cicatriz
			map_delblock(sd);
			sd->m = q;
			sd->x = 76;
			sd->y = 53;
			sd->prev = nullptr;
			map_addblock(sd);
			sd->battle_status.max_hp = sd->battle_status.hp = 100000;
			t_tick t = gettick();
			const auto passa = [&](int32 ms) { t += ms; midgard::motor_passo(q, t); return midgard::motor_ver(q); };
			const auto mata = [&]() {
				int32 n = 0;
				s_mapiterator* it = mapit_alloc(MAPIT_NORMAL, BL_MOB);
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == q && !status_isdead(*bl) && status_damage(sd, bl, 7500000000LL, 0, 0, 0, 0, 0) != 0) n += status_isdead(*bl);
				mapit_free(it);
				return n;
			};
			auto v = passa(0);
			const int32 vidas = v.vidas, lim = v.lim;
			int32 um_golpe = 0;
			for (int32 o = 0; o < 3; ++o) {
				um_golpe += mata();
				v = passa(200);
			}
			v = passa(200);
			const int64 cheia = v.total;
			if (mob_data* md = map_id2md(v.chefe); md != nullptr)
				status_damage(sd, md, 9000000000LL, 0, 0, 0, 0, 0);
			const int64 tirou = cheia - midgard::motor_ver(q).total;
			const auto erra = [&]() { midgard::motor_area(q, sd->x, sd->y, 3, 100); sd->battle_status.hp = 100000; passa(4000); return midgard::dungeon_cicatriz(*sd); };
			const int32 c1 = erra(), c2 = erra();
			int32 cn = 0;
			for (int32 i = 0; i < 8; ++i) cn = erra();
			midgard::motor_fecha(q);
			ShowInfo("MGT abismo: %d monstros num golpe so, vidas %d, tempo %d, vida %lld, golpe de 9 bi tirou %lld, cicatriz %d %d teto %d, fora %d\n", um_golpe, vidas, lim, static_cast<long long>(cheia), static_cast<long long>(tirou), c1, c2, cn, midgard::dungeon_cicatriz(*sd));
			check("abismo: a vida sobe por nivel, o tempo encurta e o golpe acima de 2,1 bilhoes vale inteiro", um_golpe == 36 && vidas == 1 && lim == 600 && std::llabs(cheia - 768939000000LL) < 200000000LL && tirou == 9000000000LL);
			check("abismo: cada erro tira 10% da vida maxima, com teto, e some fora da luta", c1 == 10 && c2 == 20 && cn == 60 && midgard::dungeon_cicatriz(*sd) == 0);
		}
		{  // Configurar (#1486): só GM, limites, e o que foi gravado vale na dungeon que abre depois
			const std::shared_ptr<s_player_group> grupo = sd->group;
			std::string out;
			const auto ui = [&](const char* verbo, const std::string& resto) { out.clear(); midgard::motor_ui(0, *sd, "1", verbo, resto, out); return out; };
			const auto erro = [&](const std::string& resto) { return ui("cfgset", resto).rfind("err|", 0) == 0; };
			sd->group = player_group_db.find(0);
			const bool so_gm = ui("cfg", "").rfind("err|", 0) == 0 && erro("90001 off=1");
			sd->group = player_group_db.find(99);
			check("motor: configurar e so de administrador", so_gm);
			check("motor: configurar recusa numero fora do limite, chave errada e o que a dungeon nao tem", erro("90001 0.golpe=61") && erro("90001 0.vida=0") && erro("90001 3.vida=90000") && erro("90001 0.vidas=5")
				&& erro("90001 0.coracao_vida=5") && erro("90001 0.vida=x") && erro("90099 0.vida=90000") && erro("0 bot_ms=9999") && erro("0 enabled=0") && midgard::config_str("dungeon", "aj_90001", "nada") == "nada");
			ui("cfgset", "90001 0.vida=50000;0.reviver=5;0.ondas_qtd=50;0.ondas_vida=200;1.tempo=1200;0.dano=50;2.guarda=200;0.prazo=100");
			const std::string gravado = midgard::config_str("dungeon", "aj_90001", "");
			check("motor: configurar grava so o que saiu do padrao", out == "ok|1" && gravado == "0.dano=50;0.ondas_qtd=50;0.ondas_vida=200;0.reviver=5;0.vida=50000;2.guarda=200");
			const std::string lista = ui("nossas", ""), tela = ui("cfg", "");
			check("motor: a ficha e a tela mostram o numero novo ao lado do padrao", lista.find("[50000,180000,260000],[5,3,1],[900,1200,1500]") != std::string::npos && lista.find("\"gm\":1") != std::string::npos
				&& tela.find("\"vida\":[110000,180000,260000,50000,180000,260000]") != std::string::npos && tela.find("\"guarda\":[100,100,100,100,100,200]") != std::string::npos);
			const int16 q = midgard::motor_teste(*sd, 90001, 0);
			if (q >= 0) {
				sd->m = q; sd->x = 76; sd->y = 53; sd->prev = nullptr;
				sd->ud.walktimer = INVALID_TIMER;
				map_addblock(sd);
				sd->battle_status.max_hp = sd->battle_status.hp = 100000;
				const t_tick t = gettick();
				midgard::motor_passo(q, t);
				int32 n = 0, certos = 0;
				s_mapiterator* it = mapit_alloc(MAPIT_NORMAL, BL_MOB);
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == q && !status_isdead(*bl)) { ++n; certos += BL_CAST(BL_MOB, bl)->status.max_hp == 1600000000; }
				mapit_free(it);
				const int32 vidas = midgard::motor_ver(q).vidas;
				midgard::motor_area(q, sd->x, sd->y, 3, 2600);
				midgard::motor_passo(q, t + 2700);
				ShowInfo("MGT motor: configurado: %d monstros (%d com a vida certa), %d vidas, vida %u depois da area\n", n, certos, vidas, sd->battle_status.hp);
				check("motor: a dungeon abre com os numeros do configurar", n == 6 && certos == 6 && vidas == 5 && sd->battle_status.hp == 60000);
				map_delblock(sd);
				midgard::motor_fecha(q);
			}
			ui("cfgset", "90001 off=1");
			const bool fora = ui("nossas", "").find("\"off\":[90001]") != std::string::npos && out.find("Ashen") == std::string::npos && ui("entrar", "90001 0").rfind("err|", 0) == 0 && out.find("desligada") != std::string::npos;
			ui("cfgset", "90001");
			check("motor: desligada some da lista e nao abre; sem texto, volta tudo ao padrao", fora && midgard::config_str("dungeon", "aj_90001", "x").empty() && ui("nossas", "").find("[110000,180000,260000]") != std::string::npos);
			sd->group = grupo;
		}
		map_deliddb(sd);
		sd->battle_status = was_bs;
		sd->prev = was_prev;
		sd->type = was_type;
		sd->id = was_id;
		sd->m = m0;
		sd->x = x0;
		sd->y = y0;
	}
	{  // Dungeons próprias (#1471 a #1477): três personagens jogam cada uma do começo ao fim pelas ordens do Auto Caça, com relógio falso.
	   // Com o bot, quase nenhum golpe grande acerta e a dungeon é vencida; parados, toda mecânica grande acerta.
		struct Fora { block_list* prev; int16 m, x, y; status_data bs; bl_type type; int32 id; };
		const Fora era = { sd->prev, sd->m, sd->x, sd->y, sd->battle_status, sd->type, sd->id };
		std::vector<map_session_data*> gente = { sd };
		for (int32 i = 0; i < 2; ++i) {
			map_session_data* p = new map_session_data();
			p->status.account_id = 2000021 + i;
			p->status.char_id = 150981 + i;
			safestrncpy(p->status.name, i == 0 ? "Segundo" : "Terceiro", NAME_LENGTH);
			p->status.base_level = 260;
			p->vars_ok = true;
			p->group = player_group_db.find(0);
			p->regs.vars = i64db_alloc(DB_OPT_BASE);
			gente.push_back(p);
		}
		for (map_session_data* p : gente) {
			p->type = BL_PC;
			p->id = p->status.account_id;
			unit_dataset(p);
			map_addiddb(p);
			p->battle_status.speed = 130;
			p->battle_status.def_ele = ELE_NEUTRAL;
			p->battle_status.ele_lv = 1;
		}
		midgard::set_config_int("dungeon", "bot_ms", 600, "teste");
		struct Fim { int32 juntos = 0, cica = 0, duplas = 0, estado = -1, etapa = -1, grandes = 0, mortes = 0, agua = 0, seg = 0, frio = 0, coracao = 0, longe = 0; std::map<std::string, int32> viu, feriu; std::vector<int32> etapas; };
		const char* so = std::getenv("MGT_LUTAS");   // "90008,91005": só estas (o contêiner passa a variável)
		const auto joga = [&](int32 id, int32 dif, bool bot, int64 dps, int32 limite) {
			Fim r;
			const int16 m = midgard::motor_teste(*sd, id, dif);
			if (m < 0)
				return r;
			int32 ex = 0, ey = 0;
			for (const auto& d : midgard::DUNGEON_PROPRIAS)
				if (d.id == id)
					sscanf(strstr(d.texto, "entra=") + 6, "%d,%d", &ex, &ey);
			t_tick t = gettick();
			for (map_session_data* p : gente) {
				p->m = m;
				p->x = static_cast<int16>(ex);
				p->y = static_cast<int16>(ey);
				p->prev = nullptr;
				map_addblock(p);
				p->battle_status.max_hp = p->battle_status.hp = 100000;
			}
			std::map<int32, float> folego;   // células que cada um ainda pode andar neste tique
			std::string antes;
			const t_tick ini = t;
			for (int32 n = 0; n < limite * 5; ++n) {
				t += 200;
				const auto v0 = midgard::motor_ver(m);
				midgard::motor_passo(m, t);
				const auto v = midgard::motor_ver(m);
				r.estado = v.estado;
				r.frio = std::max(r.frio, v.frio);
				r.coracao = v.coracao;
				if (v.estado == 2) {
					r.cica = v.cicatrizes;
					r.duplas = v.duplas;
				}
				if (v.etapa != r.etapa) {
					r.etapas.push_back(static_cast<int32>((t - ini) / 1000));
					r.etapa = v.etapa;
				}
				r.juntos += std::all_of(gente.begin(), gente.end(), [](map_session_data* p) { return pc_isdead(p); });   // o grupo inteiro caiu
				for (map_session_data* p : gente) {
					r.longe = std::max<int32>(r.longe, std::max(std::abs(p->x - 100), std::abs(p->y - 98)));   // da flor da 90005
					const int32 perdeu = 100000 - static_cast<int32>(p->battle_status.hp);
					if (pc_isdead(p)) {   // morreu num tique só: conta, e volta de pé
						p->state.dead_sit = 0;
						++r.mortes;
					}
					r.agua += perdeu == 20000;   // água e barreira: 20% por segundo
					if (perdeu >= 26000) {   // golpe grande: o aviso de antes do tique diz qual
						r.grandes += v.aviso != "chegou" && v0.aviso != "cobrir";   // cobrir o portão dói mesmo: é o trabalho
						++r.feriu[v0.aviso.empty() ? antes.empty() ? "chao" : antes : v0.aviso];
					}
					p->battle_status.hp = 100000;
				}
				if (!v.aviso.empty()) {
					++r.viu[v.aviso];
					antes = v.aviso;
				} else if (n % 10 == 0)
					antes.clear();
				if (v.estado != 2)
					break;
				if (so != nullptr && *so != 0 && n % 250 == 249) {   // rodada só de algumas lutas: mostra onde cada um está
					std::string l;
					for (map_session_data* p : gente) l += " p" + std::to_string(p->x) + "." + std::to_string(p->y);
					s_mapiterator* i2 = mapit_alloc(MAPIT_NORMAL, BL_MOB);
					for (block_list* bl = mapit_first(i2); mapit_exists(i2); bl = mapit_next(i2))
						if (bl->m == m && l.size() < 400)
							l += " " + std::to_string(BL_CAST(BL_MOB, bl)->mob_id) + "@" + std::to_string(bl->x) + "." + std::to_string(bl->y) + (midgard::dungeon_alvo(*BL_CAST(BL_MOB, bl)) ? "" : "-") + (status_isdead(*bl) ? "+" : "");
					mapit_free(i2);
					ShowInfo("MGT passo %d dif %d %d s etapa %d %s:%s\n", id, dif, static_cast<int32>((t - ini) / 1000), v.etapa, v.aviso.c_str(), l.c_str());
				}
				std::vector<mob_data*> mobs;
				s_mapiterator* it = mapit_alloc(MAPIT_NORMAL, BL_MOB);
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == m && !status_isdead(*bl))
						mobs.push_back(BL_CAST(BL_MOB, bl));
				mapit_free(it);
				for (mob_data* md : mobs) {   // os temporizadores de andar não correm aqui: anda à mão
					if (md->ud.walktimer == INVALID_TIMER && (md->status.mode & MD_CANMOVE) && (md->status.mode & MD_AGGRESSIVE) && id != 90007 && id != 90004) {   // a IA do monstro não corre aqui: vai até o mais perto
						map_session_data* q = nullptr;
						for (map_session_data* p : gente)
							if (q == nullptr || distance_bl(p, md) < distance_bl(q, md))
								q = p;
						if (distance_bl(q, md) > 2 && distance_bl(q, md) <= 14)
							unit_walktobl(md, q, 2, 0);
					}
					if (md->ud.walktimer == INVALID_TIMER)
						continue;
					float& f = folego[md->id];
					for (f += 200.f / md->status.speed; f >= 1 && md->ud.walkpath.path_pos < md->ud.walkpath.path_len; f -= 1) {
						const auto d = md->ud.walkpath.path[md->ud.walkpath.path_pos++];
						map_moveblock(md, md->x + dirx[d], md->y + diry[d], t);
					}
					if (md->ud.walkpath.path_pos >= md->ud.walkpath.path_len)
						unit_stop_walking(md, USW_NONE);
				}
				for (size_t i = 0; i < gente.size(); ++i) {
					map_session_data* p = gente[i];
					mob_data* alvo = map_id2md(midgard::dungeon_prioridade(*p));
					if (alvo == nullptr)
						for (mob_data* md : mobs)
							if (!status_isdead(*md) && midgard::dungeon_alvo(*md) && (!bot || distance_bl(p, md) <= 40) && (alvo == nullptr || distance_bl(p, md) < distance_bl(p, alvo)))
								alvo = md;
					if (alvo != nullptr && !midgard::dungeon_alvo(*alvo))
						alvo = nullptr;
					if (bot) {
						int16 x = 0, y = 0;
						midgard::t_caminho cam;
						const int32 alcance = i == 1 ? 2 : 9;   // o segundo é corpo a corpo
						if (midgard::dungeon_bot(*p, x, y, alvo, alcance, &cam) != midgard::DBOT_ANDAR) {
							cam.clear();
							if (alvo != nullptr && !midgard::dungeon_caminho(*p, alvo->x, alvo->y, alcance, cam) && distance_bl(p, alvo) > 14) {
								cam.clear();   // longe demais para a busca do motor: no jogo, quem leva é a rota do Auto Caça
								const auto perto = [](int32 d) { return std::clamp(d, -10, 10); };
								walkpath_data w{};
								int16 tx = static_cast<int16>(p->x + perto(alvo->x - p->x)), ty = static_cast<int16>(p->y + perto(alvo->y - p->y));
								bool vai = path_search(&w, m, p->x, p->y, tx, ty, 0, CELL_CHKNOPASS);
								for (int32 k = 0; k < 24 && !vai; ++k) {   // parede no meio: outro ponto por perto que chegue mais perto dele
									tx = static_cast<int16>(p->x + rnd() % 21 - 10);
									ty = static_cast<int16>(p->y + rnd() % 21 - 10);
									vai = distance_xy(tx, ty, alvo->x, alvo->y) < distance_bl(p, alvo) && path_search(&w, m, p->x, p->y, tx, ty, 0, CELL_CHKNOPASS);
								}
								if (vai && midgard::dungeon_livre(*p, tx, ty)) {
									int16 a = p->x, b = p->y;
									for (int32 k = 0; k < w.path_len; ++k)
										cam.emplace_back(a = static_cast<int16>(a + dirx[w.path[k]]), b = static_cast<int16>(b + diry[w.path[k]]));
								}
							}
						}
						float& f = folego[p->id];
						f = std::min(f + 200.f / p->battle_status.speed, 3.f);
						for (const auto& [a, b] : cam) {
							if (f < 1)
								break;
							map_moveblock(p, a, b, t);
							f -= 1;
						}
					}
					if (i == 0 && alvo != nullptr && (!bot || distance_bl(p, alvo) <= 14)) {   // acerta também o que estiver em volta do alvo
						int32 quantos = 0;
						for (mob_data* md : mobs)
							if (!status_isdead(*md) && midgard::dungeon_alvo(*md) && distance_bl(alvo, md) <= 4 && ++quantos <= 6)
								status_damage(p, md, dps / 5, 0, 0, 0, 0, 0);
					}
				}
			}
			r.seg = static_cast<int32>((t - ini) / 1000);
			for (map_session_data* p : gente)
				map_delblock(p);
			midgard::motor_fecha(m);
			return r;
		};
		const auto conta = [](const std::map<std::string, int32>& l) { std::string o; for (const auto& [k, n] : l) o += k + "=" + std::to_string(n) + " "; return o; };
		const std::map<int32, std::vector<const char*>> MEC = { { 90002, { "grade" } }, { 90003, { "ponteiro", "hora", "grade" } }, { 90004, { "polar", "bomba", "juntas" } }, { 90005, { "partilha", "bomba" } }, { 90006, { "xadrez", "salvos" } }, { 90007, { "puxao", "salvos" } },
			{ 90008, { "bomba" } }, { 90009, { "polar", "copias", "sequencia", "investida" } }, { 90010, {} }, { 90011, { "raio", "grade" } }, { 90012, { "sequencia", "salvos", "partilha" } },
			{ 90013, { "chao", "puxao" } }, { 90014, { "ampulheta", "salvos", "ponteiro" } }, { 90015, { "partilha" } }, { 90016, { "muralha", "salvos" } }, { 90017, { "terreno", "puxao" } } };
		const auto quer = [so](int32 id) { return so == nullptr || *so == 0 || strstr(so, std::to_string(id).c_str()) != nullptr; };
		for (const auto& [id, mecs] : MEC)
			for (const int32 dif : { 0, 2 }) {
				if (!quer(id))
					continue;
				Fim f = joga(id, dif, true, dif == 0 ? 475000000 : 700000000, 1500);
				for (int32 n = 0; n < 2 && id == 90005 && dif == 2 && f.estado == 4; ++n) {   // no Pesadelo a flor cai em 1 de cada 20 lutas, sem defeito (#1475)
					ShowInfo("MGT motor: 90005 dif 2 perdida na etapa %d, de novo\n", f.etapa);
					f = joga(id, dif, true, 700000000, 1500);
				}
				std::string et;
				for (const int32 k : f.etapas) et += std::to_string(k) + " ";
				ShowInfo("MGT motor: %d dif %d com bot: estado %d etapa %d em %d s, %d mortes, %d golpes grandes (%s), frio %d, coracao %d, etapas em %s, viu %s\n", id, dif, f.estado, f.etapa, f.seg, f.mortes, f.grandes, conta(f.feriu).c_str(), f.frio, f.coracao, et.c_str(), conta(f.viu).c_str());
				const bool viu = std::all_of(mecs.begin(), mecs.end(), [&f](const char* k) { return f.viu.count(k) != 0; });
				check(("motor: " + std::to_string(id) + " dif " + std::to_string(dif) + ", o Auto Caca joga ate o fim").c_str(), f.estado == 3 && f.mortes == 0 && viu);
				check(("motor: " + std::to_string(id) + " dif " + std::to_string(dif) + ", o Auto Caca escapa das mecanicas").c_str(), f.grandes <= (dif == 0 ? 6 : 20));   // no Pesadelo vai de 2 a 17, conforme a rodada
				if (id == 90005) {   // atrás dos invasores, ele acabava parado na ponta da ponte e a flor caía
					ShowInfo("MGT motor: 90005 dif %d: no maximo a %d celulas da flor\n", dif, f.longe);
					check("motor: na defesa, o Auto Caca nao se afasta do coracao", f.longe <= 32);
				}
			}
		{   // Abismo (#1828): MGT_ABISMO="1,6,10" mede estes níveis; a rodada completa faz o VI. O dano é o que vence a vida do nível em ~7 min
			const char* ab = std::getenv("MGT_ABISMO");
			std::istringstream in(ab != nullptr && *ab != 0 ? ab : "6");
			for (std::string s; std::getline(in, s, ',');) {
				const int32 nv = std::atoi(s.c_str());
				for (const auto& [id, mecs] : MEC) {
					if (!quer(id))
						continue;
					const Fim f = joga(id, 10 + nv, true, static_cast<int64>(700000000 * 1.8 * std::pow(1.18, nv - 1)), 1030);   // acima do tempo da mais longa (90015, 1020 s)
					std::string et;
					for (const int32 k : f.etapas) et += std::to_string(k) + " ";
					ShowInfo("MGT abismo: %d nivel %d: estado %d etapa %d em %d s, %d mortes, %d vezes todos juntos, %d golpes grandes (%s), %d cicatrizes, %d duplas, etapas em %s\n", id, nv, f.estado, f.etapa, f.seg, f.mortes, f.juntos, f.grandes, conta(f.feriu).c_str(), f.cica, f.duplas, et.c_str());
					check(("abismo: " + std::to_string(id) + " nivel " + std::to_string(nv) + ", da para vencer com o Auto Caca").c_str(), f.estado == 3 && f.juntos <= 1);   // do VI em diante ninguém levanta: o bot sozinho, às vezes, perde o grupo
				}
			}
		}
		{   // Arcanos (#1829): MGT_ARCANO="1,2,8" joga as dungeons pedidas com cada um, no nível de MGT_ABISMO (ou VI); a rodada completa faz um por dungeon
			const char* ar = std::getenv("MGT_ARCANO");
			const char* ab = std::getenv("MGT_ABISMO");
			const int32 nv = ab != nullptr && *ab != 0 ? std::atoi(ab) : 6;
			int32 vez = 0;
			for (const auto& [id, mecs] : MEC) {
				++vez;
				if (!quer(id))
					continue;
				for (int32 a = 1; a <= 18; ++a) {   // sem pedido: dois por dungeon, e cada Arcano em pelo menos uma
					if (ar != nullptr && *ar != 0 ? ("," + std::string(ar) + ",").find("," + std::to_string(a) + ",") == std::string::npos : (vez - 1) % 18 + 1 != a && (vez + 8) % 18 + 1 != a)
						continue;
					const Fim f = joga(id, 10 + nv + 100 * a, true, static_cast<int64>(700000000 * 1.8 * std::pow(1.18, nv - 1)), 1030);   // acima do tempo da mais longa (90015, 1020 s)
					std::string et;
					for (const int32 k : f.etapas) et += std::to_string(k) + " ";
					ShowInfo("MGT arcano: %d com %d nivel %d: estado %d etapa %d em %d s, %d mortes, %d vezes todos juntos, %d golpes grandes (%s), %d cicatrizes, etapas em %s\n", id, a, nv, f.estado, f.etapa, f.seg, f.mortes, f.juntos, f.grandes, conta(f.feriu).c_str(), f.cica, et.c_str());
					check(("arcano: " + std::to_string(id) + " com " + std::to_string(a) + ", da para vencer com o Auto Caca").c_str(), f.estado == 3 && f.juntos <= 1);   // do VI em diante ninguém levanta: o bot sozinho, às vezes, perde o grupo
				}
			}
		}
		{   // Provações (#1533): um personagem só, do grau I e do V, com o bot; o dano é o de um personagem fraco e o de um forte
			const std::vector<map_session_data*> todos = gente;
			gente = { sd };
			for (const auto& pv : midgard::PROVAS)
				for (const int32 grau : { 0, 4 }) {
					const int32 id = pv.id;
					if (!quer(id))
						continue;
					const Fim f = joga(id, grau, true, grau == 0 ? 2500000 : id == 91003 ? 120000000 : 300000000, 1600);
					std::string et;
					for (const int32 k : f.etapas) et += std::to_string(k) + " ";
					ShowInfo("MGT motor: %d grau %d: estado %d etapa %d em %d s, %d mortes, %d golpes grandes (%s), coracao %d, etapas em %s, viu %s\n", id, grau + 1, f.estado, f.etapa, f.seg, f.mortes, f.grandes, conta(f.feriu).c_str(), f.coracao, et.c_str(), conta(f.viu).c_str());
					check(("motor: " + std::to_string(id) + " grau " + std::to_string(grau + 1) + ", o Auto Caca vence sozinho").c_str(), f.estado == 3 && f.mortes == 0 && f.grandes <= 12);
				}
			gente = todos;
		}
		for (const auto& [id, mecs] : MEC) {   // parados: as mecânicas acertam de verdade
			if (!quer(id))
				continue;
			const Fim f = joga(id, 0, false, 475000000, 500);
			ShowInfo("MGT motor: %d parados: estado %d etapa %d, agua %d, %s, viu %s\n", id, f.estado, f.etapa, f.agua, conta(f.feriu).c_str(), conta(f.viu).c_str());
			// parado, ninguém sai do lugar: na escolta e no domínio a etapa nem anda
			check(("motor: " + std::to_string(id) + ", parado apanha").c_str(), id == 90007 ? f.etapa == 0 && f.agua >= 30 : id == 90008 || id == 90015 || id == 90010 ? f.estado != 3 : f.grandes >= 6);   // na fuga, quem não corre fica na água e não passa
		}
		for (map_session_data* p : gente)
			map_deliddb(p);
		sd->prev = era.prev;
		sd->m = era.m;
		sd->x = era.x;
		sd->y = era.y;
		sd->battle_status = era.bs;
		sd->type = era.type;
		sd->id = era.id;
	}
	{  // MVPs por abates (#1589): a contagem, a espera e o chefe vivo aguentam reinício, sumiço e morte sem ninguém
		using namespace midgard;
		const auto reg = [](const char* v) { return static_cast<int32>(mapreg_readreg(add_str(v))); };
		const auto monstro = [](const char* mapa, int32 id, const char* ev) { return map_id2md(mob_once_spawn(nullptr, map_mapname2mapid(mapa), 0, 0, "--ja--", id, 1, ev, SZ_SMALL, AI_NONE)); };
		static spawn_data natural;   // só para o monstro parecer nascido no mapa
		const bl_type tipo_antes = sd->type;
		sd->type = BL_PC;
		const auto mata = [&](const char* mapa, int32 id, int32 n) {
			mob_data* md = monstro(mapa, id, mapa == std::string("com_d02_i") ? ("illusion_luanda::OnMob" + std::to_string(id)).c_str() : "");
			if (md == nullptr) return;
			if (md->npc_event[0] == '\0') md->spawn = &natural;
			for (int32 i = 0; i < n; ++i) abates_morte(*md, sd, sd, false);
			md->spawn = nullptr;
			unit_free(md, CLR_OUTSIGHT);
		};
		const auto mata_chefe = [&]() {
			mob_data* md = map_id2md(reg("$@ab_gid"));
			if (md == nullptr) return false;
			abates_morte(*md, sd, sd, false);
			unit_free(md, CLR_OUTSIGHT);
			return true;
		};
		const int64 agora = static_cast<int64>(time(nullptr));
		check("abates: ligado pelo NPC nos 11 mapas", abates_api("liga", "") == 11);
		for (const int32 id : { 3799, 3800, 3801, 3802, 3803 }) mata("tur_d04_i", id, 124);
		abates_passo(agora);
		check("abates: 124 de cada nao chamam o chefe", abates_api("feitos", "tur_d04_i") == 620 && abates_api("vivo", "tur_d04_i") == 0);
		for (const int32 id : { 3799, 3800, 3801, 3802 }) mata("tur_d04_i", id, 50);
		abates_passo(agora);
		check("abates: sobra de um tipo nao compensa outro", abates_api("feitos", "tur_d04_i") == 624 && abates_api("vivo", "tur_d04_i") == 0);
		{
			mob_data* escravo = monstro("tur_d04_i", 3803, "");
			escravo->master_id = 1;
			abates_morte(*escravo, sd, sd, false);
			escravo->master_id = 0;
			abates_morte(*escravo, sd, sd, false);
			unit_free(escravo, CLR_OUTSIGHT);
			check("abates: escravo e invocado nao contam", abates_api("feitos", "tur_d04_i") == 624);
		}
		abates_passo(agora + 11);   // grava
		const std::string meio = abates_texto("tur_d04_i");
		abates_rele();
		check("abates: a contagem volta do banco", abates_texto("tur_d04_i") == meio && abates_api("feitos", "tur_d04_i") == 624);
		mata("tur_d04_i", 3803, 1);
		abates_passo(agora);
		const int32 g1 = reg("$@ab_gid");
		check("abates: meta completa, o chefe nasce e o NPC fica sabendo", abates_api("vivo", "tur_d04_i") == 3804 && map_id2md(g1) != nullptr && map_id2md(g1)->mob_id == 3804 && reg("$@ab_volta") == 0);
		mata("tur_d04_i", 3799, 5);
		check("abates: com o chefe vivo nada muda", abates_api("feitos", "tur_d04_i") == 625);
		mob_dead(map_id2md(g1), nullptr, 0);   // morte de verdade, sem jogador nenhum
		abates_passo(agora);
		const int32 g2 = reg("$@ab_gid");
		check("abates: morto sem ninguem, o chefe volta", g2 != g1 && map_id2md(g2) != nullptr && reg("$@ab_volta") == 1 && abates_api("vivo", "tur_d04_i") == 3804);
		const int16 cx = map_id2md(g2)->x, cy = map_id2md(g2)->y;
		{ midgard::kill_ignore_scope gm; status_kill(map_id2md(g2)); }   // @killmonster
		abates_passo(agora);
		const int32 g3 = reg("$@ab_gid");
		check("abates: @killmonster nao encerra, e ele volta no mesmo lugar", g3 != g2 && map_id2md(g3) != nullptr && map_id2md(g3)->x == cx && map_id2md(g3)->y == cy);
		unit_free(map_id2md(g3), CLR_OUTSIGHT);
		abates_rele();   // reinício com ele vivo
		check("abates: reinicio com o chefe vivo", abates_api("vivo", "tur_d04_i") == 3804);
		abates_passo(agora);
		check("abates: depois do reinicio ele esta no mapa", reg("$@ab_gid") != g3 && map_id2md(reg("$@ab_gid")) != nullptr && map_id2md(reg("$@ab_gid"))->status.hp == map_id2md(reg("$@ab_gid"))->status.max_hp);
		status_damage(sd, map_id2md(reg("$@ab_gid")), 1000000000, 0, 0, 0, 0, 0);   // o jogador mata, pelo mob_dead
		check("abates: morto por jogador, zera e comeca a espera", abates_api("vivo", "tur_d04_i") == 0 && abates_api("feitos", "tur_d04_i") == 0 && abates_api("espera", "tur_d04_i") > 7100);
		for (const int32 id : { 3799, 3800, 3801, 3802, 3803 }) mata("tur_d04_i", id, 125);
		abates_passo(agora + 11);
		check("abates: na espera conta, mas o chefe nao nasce", abates_api("feitos", "tur_d04_i") == 625 && abates_api("vivo", "tur_d04_i") == 0);
		abates_rele();
		check("abates: a espera tambem volta do banco", abates_api("espera", "tur_d04_i") > 7100);
		abates_passo(agora + 7300);
		check("abates: acabou a espera, ele nasce sozinho", abates_api("vivo", "tur_d04_i") == 3804 && mata_chefe());

		// Moonlight: 50 abates e depois 10% por abate, sem espera
		mata("pay_d03_i", 3759, 49);
		abates_passo(agora);
		const bool cedo = abates_api("vivo", "pay_d03_i") != 0;
		int32 n = 49;
		for (; n < 600 && abates_api("vivo", "pay_d03_i") == 0; ++n) { mata("pay_d03_i", 3759, 1); abates_passo(agora); }
		ShowInfo("MGT abates: Moonlight nasceu com %d abates\n", n);
		check("abates: Moonlight so depois de 50, com sorte", !cedo && n >= 50 && abates_api("vivo", "pay_d03_i") == 3758 && mata_chefe() && abates_api("espera", "pay_d03_i") == 0);

		// Luanda: um chefe de cada vez, cada um com os seus monstros
		mata("com_d02_i", 20274, 80);
		const bool outro = abates_api("feitos", "com_d02_i") == 0;
		mata("com_d02_i", 20270, 75);
		abates_passo(agora);
		const bool gunka = abates_api("vivo", "com_d02_i") == 20273 && mata_chefe();
		check("abates: Luanda comeca no Tao Gunka e passa a vez", outro && gunka && abates_api("vez", "com_d02_i") == 1);
		abates_passo(agora);   // avisa o script do mapa
		mata("com_d02_i", 20275, 75);
		abates_passo(agora + 7300);
		check("abates: depois vem o Wootan Defender", abates_api("vivo", "com_d02_i") == 20277 && mata_chefe() && abates_api("vez", "com_d02_i") == 0);

		// lhz_dun_n: 4 rodadas por tipo, e o mini-chefe vivo não pode se perder
		const auto mini = [&](int32 id) -> mob_data* {
			mob_data* achei = nullptr;
			s_mapiterator* it = mapit_alloc(MAPIT_NORMAL, BL_MOB);
			for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
				if (bl->m == map_mapname2mapid("lhz_dun_n") && static_cast<mob_data*>(bl)->mob_id == id && std::strcmp(static_cast<mob_data*>(bl)->npc_event, "abates::OnMorto") == 0) achei = static_cast<mob_data*>(bl);
			mapit_free(it);
			return achei;
		};
		mata("lhz_dun_n", 3208, 200);
		abates_passo(agora);
		const bool um = abates_api("feitos", "lhz_dun_n") == 110 && mini(3214) != nullptr;
		if (mini(3214) != nullptr) unit_free(mini(3214), CLR_OUTSIGHT);
		abates_rele();
		abates_passo(agora);
		check("abates: mini-chefe do lhz_dun_n volta depois do reinicio", um && mini(3214) != nullptr && abates_api("feitos", "lhz_dun_n") == 110);
		bool rodadas = true;
		for (const int32 id : { 3208, 3209, 3210, 3211, 3212, 3213, 3226, 3227, 3228, 3229, 3230, 3231, 3232 })
			for (int32 r = 0; r < 4; ++r) {
				rodadas = rodadas && abates_api("vivo", "lhz_dun_n") == 0;
				mata("lhz_dun_n", id, 110);
				abates_passo(agora);
				mob_data* m = mini(id + 6 + (id > 3219 ? 1 : 0));
				if (m == nullptr) { rodadas = false; continue; }
				abates_morte(*m, sd, sd, false);
				unit_free(m, CLR_OUTSIGHT);
			}
		check("abates: lhz_dun_n fecha em 5720 com as 52 mortes de mini-chefe", rodadas && abates_api("feitos", "lhz_dun_n") == 5720 && abates_api("total", "lhz_dun_n") == 5720);
		abates_passo(agora);
		const int32 quem = static_cast<int32>(abates_api("vivo", "lhz_dun_n"));
		const std::string chave = "$ccm_n_lhz_dun_n_" + std::to_string(quem) + "_0";
		check("abates: o MVP do lhz_dun_n nasce e as Cacadas sabem qual e", quem >= 3220 && quem <= 3246 && mapreg_readreg(add_str(chave.c_str())) == 0);
		check("abates: morto, as Cacadas contam e a espera e de 100 min", mata_chefe() && abates_api("espera", "lhz_dun_n") > 5900 && abates_api("espera", "lhz_dun_n") <= 6000);
		abates_passo(agora);
		check("abates: as Cacadas fecham o MVP", mapreg_readreg(add_str(chave.c_str())) == 2147483647 && mapreg_readreg(add_str(("$ccm_c_lhz_dun_n_" + std::to_string(quem) + "_0").c_str())) == 1);

		// Ktullanux: nasce pelo script dos orbes; aqui só não pode sumir
		mob_data* k = monstro("ice_d03_i", 3796, "bosseff#frozen::OnBossDead");
		const bool viu = k != nullptr && abates_api("vivo", "ice_d03_i") == 3796;
		if (k != nullptr) unit_free(k, CLR_OUTSIGHT);
		abates_passo(agora);
		abates_rele();
		abates_passo(agora);
		k = map_id2md(reg("$@ab_gid"));
		check("abates: Ktullanux volta com o evento do script dele", viu && k != nullptr && k->mob_id == 3796 && std::strcmp(k->npc_event, "bosseff#frozen::OnBossDead") == 0);
		check("abates: Ktullanux morto por jogador nao volta", mata_chefe() && (abates_passo(agora + 11), abates_api("vivo", "ice_d03_i") == 0));
		mob_data* d = monstro("gef_d01_i", 3757, "ill_vampire_spawn_dracula::OnMobDead");
		check("abates: Dracula guardado, e so com o evento dele", d != nullptr && abates_api("vivo", "gef_d01_i") == 3757 && (abates_morte(*d, sd, sd, false), abates_api("vivo", "gef_d01_i") == 0));
		if (d != nullptr) unit_free(d, CLR_OUTSIGHT);

		check("abates: a meta muda por configuracao", set_config_int("abates", "meta_iz_d04_i", 3, "teste") && (abates_passo(agora), abates_api("total", "iz_d04_i") == 3));
		mata("iz_d04_i", 20803, 3);
		abates_passo(agora);
		check("abates: admin tira o chefe e ele nao volta", abates_api("vivo", "iz_d04_i") == 20811 && abates_api("tira", "iz_d04_i") == 1 && (abates_passo(agora), abates_api("vivo", "iz_d04_i") == 0));
		{   // janela, acesso e as três caças do bot (#1590 a #1593)
			const auto diz = [&](const char* q) { return midgard::ui_last_reply.find(q) != std::string::npos; };
			abates_ui(0, sd, "1 lista");
			ShowInfo("MGT abates lista: %s\n", midgard::ui_last_reply.c_str());
			int32 mapas = 0;
			for (size_t at = 0; (at = midgard::ui_last_reply.find("{\"m\":\"", at)) != std::string::npos; ++at) ++mapas;
			const auto carta = [](const char* n) { const std::shared_ptr<item_data> it = item_db.search_aegisname(n); return std::to_string(it != nullptr ? it->nameid : 0); };
			check("abates: nome e carta de quem o client nao tem", carta("Chaos_Baphomet_Card") != "0" && diz(("[20520,\"Chaos Baphomet\"," + carta("Chaos_Baphomet_Card") + "]").c_str())
				&& diz(("[20260,\"Shining Teddy Bear\"," + carta("Shining_T_Bear_Card") + "]").c_str()) && diz(("[3220,\"Guillotine Cross Eremes\"," + carta("GuillotineCross_Card") + "]").c_str()));
			check("abates: a janela recebe os 9 mapas", mapas == 9 && diz("\"m\":\"lhz_dun_n\",\"c\":1,\"meta\":110,\"rod\":4"));
			map_addiddb(sd);   // online: a caça do bot procura o personagem pelo número dele
			const int32 lv = sd->status.base_level;
			s_abates_bot e;
			sd->status.base_level = 159;
			const bool fora = abates_bot(*sd, "com_d02_i", e) && !e.acesso.empty();
			sd->status.base_level = 260;
			const bool dentro = abates_bot(*sd, "com_d02_i", e) && e.acesso.empty() && abates_bot(*sd, "lhz_dun_n", e) && e.acesso.empty();
			const bool livre = abates_bot(*sd, "tur_d04_i", e) && e.acesso.empty() && abates_api("acesso", "ant_d02_i", sd) == 1;
			sd->status.base_level = 149;
			const bool fraco = abates_bot(*sd, "tur_d04_i", e) && e.acesso == "nível 150";
			sd->status.base_level = 260;
			check("abates: de fabrica basta o nivel, sem a quest", livre && fraco);
			set_config_int("abates", "quest", 1, "teste");
			const bool sem = abates_bot(*sd, "tur_d04_i", e) && !e.acesso.empty();
			pc_setregistry(sd, add_str("ill_turtle"), 1);
			check("abates: com a opcao ligada, a quest volta a ser exigida", fora && dentro && sem && abates_bot(*sd, "tur_d04_i", e) && e.acesso.empty() && abates_api("acesso", "tur_d04_i", sd) == 1 && abates_api("acesso", "ant_d02_i", sd) == 0);

			{	// #1817: o bot liga em Niflheim (sem o mapflag town) e continua recusado numa cidade
				const int16 m_era = sd->m;
				const uint8 vivo_era = sd->state.active;
				sd->state.active = 1;
				sd->m = map_mapname2mapid("prontera");
				autocaca_ui_atcommand(0, sd, "1 on");
				const bool cidade = autocaca_is_hunting(sd->status.char_id);
				sd->m = map_mapname2mapid("niflheim");
				autocaca_ui_atcommand(0, sd, "1 on");
				const bool nif = autocaca_is_hunting(sd->status.char_id);
				check("bot: liga em Niflheim e nao em Prontera (#1817)", nif && !cidade && autocaca_mapa_ok(sd->m));
				autocaca_test_end(sd);
				sd->m = m_era;
				sd->state.active = vivo_era;
			}
			autocaca_papel(sd, "membro");   // sem conexão, a caça usa este perfil: as listas têm de nascer nele, seja qual for o que os testes de cima deixaram
			autocaca_ui_atcommand(0, sd, "1 mvph-set 1 1039,3220,1096 1");
			const std::string l1 = autocaca_test_caca(sd, gettick());
			ShowInfo("MGT caca: %s\n", l1.c_str());
			check("bot: a lista antiga se divide em MVPs, chefes e abates", l1.find("|1039|") != std::string::npos && l1.find("|1096|") != std::string::npos && l1.find("|lhz_dun_n|") != std::string::npos);
			autocaca_ui_atcommand(0, sd, "1 mvph-set 3 lhz_dun_n 0");
			autocaca_ui_atcommand(0, sd, "1 mvph-set 3 tur_d04_i,ant_d02_i 1");
			const block_list* prev0 = sd->prev;
			const int16 m1 = sd->m;
			const bool ativo = sd->state.active;
			abates_api("tira", "tur_d04_i");
			abates_passo(agora);
			abates_api("tira", "tur_d04_i");
			for (const int32 id : { 3799, 3800, 3801, 3802, 3803 }) mata("tur_d04_i", id, 100);
			const auto grupo_antes = sd->group;
			sd->group = player_group_db.find(99);
			abates_cmd(0, sd, "espera tur_d04_i 120");   // os testes de cima adiantam o relógio e já tinham acabado com a espera
			sd->m = map_mapname2mapid("tur_d04_i");   // já está no mapa: o bot não precisa teleportar o personagem de mentira
			sd->state.active = 1;
			autocaca_ui_atcommand(0, sd, "1 mvph-iniciar 3");
			int64 rel = gettick() + 5000;
			const std::string espera = autocaca_test_caca(sd, rel);
			ShowInfo("MGT caca espera: %s\n", espera.c_str());
			check("bot: mapa em espera fica para depois, e o sem acesso nem conta", espera.rfind("0|", 0) == 0 && espera.find("|ok|3|") != std::string::npos);
			abates_cmd(0, sd, "espera tur_d04_i 0");
			rel += 3000;
			const std::string vai = autocaca_test_caca(sd, rel);
			rel += 2000;
			autocaca_test_caca(sd, rel);
			rel += 2000;
			autocaca_test_caca(sd, rel);
			ShowInfo("MGT caca vai: %s (%s)\n", vai.c_str(), autocaca_estado(sd->status.char_id));
			check("bot: vai completar a contagem, com os cinco tipos", vai.rfind("1|tur_d04_i|3799,3800,3801,3802,3803|", 0) == 0);
			mata("tur_d04_i", 3799, 25);
			rel += 3000;
			const std::string menos = autocaca_test_caca(sd, rel);
			check("bot: tipo completo deixa de ser alvo", menos.rfind("1|tur_d04_i|3800,3801,3802,3803|", 0) == 0);
			for (const int32 id : { 3800, 3801, 3802, 3803 }) mata("tur_d04_i", id, 25);
			abates_passo(agora);
			rel += 3000;
			const std::string chefe = autocaca_test_caca(sd, rel);
			check("bot: com o chefe vivo, so ele e o alvo", chefe.rfind("1|tur_d04_i|3804|", 0) == 0);
			const bool caiu = mata_chefe();
			rel += 3000;
			const std::string fim = autocaca_test_caca(sd, rel);
			ShowInfo("MGT caca fim: %s\n", fim.c_str());
			check("bot: chefe morto, larga o mapa em espera e aguarda o proximo", caiu && fim.rfind("0|tur_d04_i|", 0) == 0 && !autocaca_is_hunting(sd->status.char_id));
			autocaca_ui_atcommand(0, sd, "1 mvph-iniciar 2");
			check("bot: ligar outra caca desliga a anterior", autocaca_test_caca(sd, rel).find("|ok|2|") != std::string::npos);
			autocaca_ui_atcommand(0, sd, "1 mvph-iniciar 3 ant_d02_i");
			check("bot: sem acesso, o Ir cacar recusa", autocaca_test_caca(sd, rel).find("|ok|2|") != std::string::npos);
			autocaca_ui_atcommand(0, sd, "1 off");
			// #1626: so o alvo nao grava a lista do mapa; a que as cacadas deixaram presa se limpa uma vez, a escolhida fica
			ShowInfo("MGT bot 1626: estava em %s\n", map_getmapdata(sd->m)->name);
			sd->m = map_mapname2mapid("tur_d04_i");   // a caça de chefes acima pode ter levado o personagem a outro mapa
			sd->state.warping = 0;
			sd->state.active = 1;
			const bool presa = autocaca_test_lista(sd, "3799,3800,3801,3802,3803").rfind("|", 0) == 0;
			const std::string minha = autocaca_test_lista(sd, "3799");
			autocaca_ui_atcommand(0, sd, "1 cacada 2 tur_d04_i -1 3800");
			rel = gettick();
			autocaca_test_caca(sd, rel);
			autocaca_test_caca(sd, rel + 2000);
			const std::string so = autocaca_test_lista(sd);
			ShowInfo("MGT bot 1626: presa %d, minha %s, so o alvo %s\n", presa, minha.c_str(), so.c_str());
			check("bot 1626: lista presa pela cacada se limpa, a sua fica", presa && minha.rfind("3799|", 0) == 0);
			check("bot 1626: so o alvo vale so enquanto ligado e nao grava nada", so.rfind("3799|3800|", 0) == 0 && minha.rfind("3799|3800|", 0) != 0 && so.substr(so.size() - 2) == minha.substr(minha.size() - 2));
			autocaca_ui_atcommand(0, sd, "1 off");
			autocaca_test_lista(sd, "");
			for (const char* q : { "1 mvph-limpar 1", "1 mvph-limpar 2", "1 mvph-limpar 3" }) autocaca_ui_atcommand(0, sd, q);
			sd->m = m1;
			sd->state.active = ativo;
			sd->status.base_level = lv;
			sd->group = grupo_antes;
			pc_setregistry(sd, add_str("ill_turtle"), 0);
			set_config_int("abates", "quest", 0, "teste");
			map_deliddb(sd);
			check("bot: o personagem de teste volta como estava", sd->prev == prev0);
			const std::string ch = chefes_list(sd);
			check("chefes: a janela recebe o respawn minimo e maximo", ch.find(",1,") != std::string::npos && std::count(ch.begin(), ch.end(), '[') > 50);
			ShowInfo("MGT chefes: %s\n", ch.substr(0, 400).c_str());
		}
		sd->type = tipo_antes;
	}
	{  // Auto Caça (#1607 a #1610): alvo escondido, alvo que a lista não fere, abate num golpe só e o Sugerir da Cardinal
		map_session_data* p = new map_session_data();
		p->status.account_id = 2000031;
		p->status.char_id = 150971;
		safestrncpy(p->status.name, "Tiffa", NAME_LENGTH);
		p->status.base_level = 257;
		p->status.class_ = JOB_CARDINAL;
		p->class_ = pc_jobid2mapid(JOB_CARDINAL);
		p->status.weapon = W_STAFF;
		p->vars_ok = true;
		p->group = player_group_db.find(0);
		p->regs.vars = i64db_alloc(DB_OPT_BASE);
		p->type = BL_PC;
		p->id = p->status.account_id;
		p->max_weight = 100000;
		p->vd.look[LOOK_BASE] = JOB_CARDINAL;
		std::fill(std::begin(p->equip_index), std::end(p->equip_index), static_cast<int16>(-1));
		unit_dataset(p);
		p->state.active = p->state.pc_loaded = true;
		p->status.hp = p->status.max_hp = 50000;
		status_data& bs = p->battle_status;
		bs.hp = bs.max_hp = 50000;
		bs.sp = bs.max_sp = 20000;
		bs.max_ap = 200;
		bs.speed = 150;
		bs.mode = static_cast<e_mode>(MD_CANMOVE | MD_CANATTACK);
		bs.def_ele = ELE_NEUTRAL;
		bs.ele_lv = 1;
		const auto learn = [&](uint16 id, uint8 lv) { s_skill& k = p->status.skill[skill_get_index(id)]; k.id = lv != 0 ? id : 0; k.lv = lv; k.flag = SKILL_FLAG_PERMANENT; };
		const int16 m = map_mapname2mapid("prt_fild08");
		int16 x0 = 0, y0 = 0;   // um corredor livre de 16 células
		for (int16 y = 100; y < 300 && x0 == 0; ++y)
			for (int16 x = 60; x < 300 && x0 == 0; ++x) {
				bool livre = true;
				for (int16 d = -2; d < 15 && livre; ++d)
					for (int16 e = -2; e <= 2 && livre; ++e) livre = map_getcell(m, x + d, y + e, CELL_CHKPASS);
				if (livre) { x0 = x; y0 = y; }
			}
		p->m = m; p->x = x0; p->y = y0;
		map_addiddb(p);
		map_addblock(p);
		const auto nasce = [&](int32 id, int16 dx) {
			mob_data* md = map_id2md(mob_once_spawn(nullptr, m, x0 + dx, y0, "--ja--", id, 1, "", SZ_SMALL, AI_NONE));
			if (md != nullptr) map_moveblock(md, x0 + dx, y0, gettick());
			for (const t_tick t = gettick(); gettick_nocache() <= t; ) {}   // a lista de monstros do bot vale pelo milissegundo: sem virar o relogio, ele nao ve este
			return md;
		};
		const auto para = [&]() {
			if (p->ud.skilltimer != INVALID_TIMER) unit_skillcastcancel(p, 0);
			unit_stop_walking(p, USW_NONE);
			p->ud.canact_tick = p->ud.canmove_tick = 0;
		};
		const auto volta = [&]() { para(); map_moveblock(p, x0, y0, gettick()); };
		const auto turnos = [&](int32 n) { std::string e; for (int32 i = 0; i < n; ++i) { e = autocaca_test_turno(p); if (e == "usando habilidade") break; } return e; };
		const auto alvo = [&]() { const std::string s = autocaca_test_placar(p); return std::atoi(s.c_str() + s.find('|') + 1); };
		learn(AB_JUDEX, 10);
		mob_data* perto = nasce(1752, 1);
		mob_data* longe = nasce(1752, 5);
		check("bot 1607: cenario montado", x0 != 0 && perto != nullptr && longe != nullptr);
		if (perto != nullptr && longe != nullptr) {
			perto->sc.option |= OPTION_HIDE;
			autocaca_test_begin(p, 1752, { AB_JUDEX }, false);
			autocaca_test_want(p, { 1752 });
			std::string e = turnos(3);
			ShowInfo("MGT bot 1607: %s (escondido %d, visivel %d) %s\n", autocaca_test_placar(p).c_str(), perto->id, longe->id, e.c_str());
			check("bot 1607: ignora o escondido ao lado e ataca o visivel", e == "usando habilidade" && alvo() == longe->id);
			// #1609: morre no primeiro golpe, sem nunca aparecer com menos HP
			para();
			longe->status.hp = 0;
			autocaca_test_turno(p);
			const std::string placar = autocaca_test_placar(p);
			unit_free(longe, CLR_OUTSIGHT);
			check("bot 1609: abate num golpe so de habilidade conta", placar.rfind("1|", 0) == 0);
			volta();
			e = turnos(2);
			const bool larga = alvo() == 0 && e != "habilidade em recarga" && e != "usando habilidade";
			learn(AL_RUWACH, 1);
			volta();
			e = autocaca_test_turno(p);
			ShowInfo("MGT bot 1607: so o escondido: larga %d, com Ruwach %s, efeito %d\n", larga, e.c_str(), p->sc.getSCE(SC_RUWACH) != nullptr);
			check("bot 1607: so com o escondido, nao fica preso nele; com Ruwach, revela", larga && e == "revelando monstro escondido" && p->sc.getSCE(SC_RUWACH) != nullptr);
			status_change_end(p, SC_RUWACH);
			// o alvo atual se esconde no meio da luta
			perto->sc.option = 0;
			learn(AL_RUWACH, 0);
			volta();
			autocaca_test_end(p);
			autocaca_test_begin(p, 1752, { AB_JUDEX }, false);
			autocaca_test_want(p, { 1752 });
			turnos(3);
			const bool pegou = alvo() == perto->id;
			para();
			perto->sc.option |= OPTION_HIDE;
			autocaca_test_turno(p);
			check("bot 1607: o alvo que se esconde e largado", pegou && alvo() == 0);
			// conjurar na última célula do alcance, ainda andando
			unit_free(perto, CLR_OUTSIGHT);
			volta();
			{  // #1742: só a de longo alcance (Drain Life com Radius, 14) chega e está em recarga; a pronta (Judex, 11) pede chegar mais perto
				learn(WL_DRAINLIFE, 5);
				learn(WL_RADIUS, 3);
				mob_data* fundo = nasce(1752, 13);
				autocaca_test_end(p);
				autocaca_test_begin(p, 1752, { WL_DRAINLIFE, AB_JUDEX }, false);
				autocaca_test_want(p, { 1752 });
				const std::string e1 = turnos(3);
				const bool drenou = p->ud.skill_id == WL_DRAINLIFE;
				para();
				const std::string e2 = autocaca_test_turno(p);
				para();
				map_moveblock(p, x0 + 5, y0, gettick());
				const std::string e3 = turnos(3);
				ShowInfo("MGT bot 1742: %s (drenou %d), %s, perto: %s com %d\n", e1.c_str(), drenou, e2.c_str(), e3.c_str(), p->ud.skill_id);
				check("bot 1742: com a de longo alcance em recarga, chega perto para usar a pronta", fundo != nullptr && e1 == "usando habilidade" && drenou && e2 == "chegando ao alcance da habilidade"
					&& e3 == "usando habilidade" && p->ud.skill_id == AB_JUDEX);
				learn(WL_DRAINLIFE, 0);
				learn(WL_RADIUS, 0);
				autocaca_test_end(p);
				if (fundo != nullptr) unit_free(fundo, CLR_OUTSIGHT);
				volta();
			}
			{  // #1745: juntar AP para a Climax sem parar de atacar
				int32 rev = 0;   // cada gravação sobe a revisão
				const auto climax = [&](const char* sup) {
					for (int32 k = 0; k < 60; ++k, ++rev) {
						autocaca_ui_atcommand(0, p, ("1 set " + std::to_string(rev) + " sup=" + sup).c_str());
						if (midgard::ui_last_reply.rfind("ok", 0) == 0) return true;
					}
					ShowInfo("MGT bot 1745: nao gravou: %s\n", midgard::ui_last_reply.c_str());
					return false;
				};
				learn(AG_CLIMAX, 3);
				{   // monstro do mapa passeando na área da Astral Strike: o bot não a solta em quem não caça
					std::vector<mob_data*> perto_dela;
					s_mapiterator* it = mapit_geteachmob();
					for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
						if (bl->m == m && distance_xy(bl->x, bl->y, x0, y0) <= 25) perto_dela.push_back(reinterpret_cast<mob_data*>(bl));
					mapit_free(it);
					for (mob_data* v : perto_dela) unit_free(v, CLR_OUTSIGHT);
				}
				mob_data* md = nasce(1063, 3);   // neutro: sem elemento forte
				learn(AG_STORM_CANNON, 5);
				learn(AG_ASTRAL_STRIKE, 10);
				const uint32 ap0 = bs.ap;
				const auto usa = [&](const std::vector<uint16>& sk, uint32 ap, int32 n) {   // as n primeiras habilidades que saem
					std::vector<uint16> o;
					volta();
					autocaca_test_end(p);
					autocaca_test_begin(p, 1063, sk, false);
					autocaca_test_want(p, { 1063 });
					bs.ap = ap;
					for (int32 i = 0; i < n; ++i) {
						p->ud.skill_id = 0;
						o.push_back(turnos(4) == "" ? 0 : p->ud.skill_id);
						para();
					}
					return o;
				};
				using V = std::vector<uint16>;
				// posto à mão: este personagem de teste não passa pelo status_calc_pc
				const auto ativa = [&](int32 ms) { p->sc.createSCE(SC_CLIMAX)->timer = add_timer(gettick() + ms, status_change_timer, p->id, SC_CLIMAX); };
				const auto apaga = [&]() { delete_timer(p->sc.getSCE(SC_CLIMAX)->timer, status_change_timer); p->sc.deleteSCE(SC_CLIMAX); };
				const bool g1 = climax("5232:0:1:0:60:0:1");
				const V junta = usa({ AB_JUDEX, AG_STORM_CANNON }, 50, 2);
				const V guarda = usa({ AG_ASTRAL_STRIKE, AB_JUDEX }, 100, 1), unica = usa({ AG_ASTRAL_STRIKE }, 100, 1), cheio = usa({ AB_JUDEX }, 125, 1);
				ativa(300000);
				const V livre = usa({ AG_ASTRAL_STRIKE, AB_JUDEX }, 100, 1);
				apaga();
				ativa(60000);
				const V acaba = usa({ AG_ASTRAL_STRIKE, AB_JUDEX }, 100, 1);
				apaga();
				++rev;
				const bool g2 = climax("5232:0:1:0:60:0");
				const V sem = usa({ AB_JUDEX, AG_STORM_CANNON }, 50, 1), gasta = usa({ AG_ASTRAL_STRIKE, AB_JUDEX }, 100, 1);
				ShowInfo("MGT bot 1745: junta %d,%d guarda %d unica %d cheio %d livre %d acaba %d | desligado %d,%d\n", junta[0], junta[1], guarda[0], unica[0], cheio[0], livre[0], acaba[0], sem[0], gasta[0]);
				check("bot 1745: juntando AP, quem da AP sai primeiro e a seguinte e de dano", g1 && g2 && junta == V{ AG_STORM_CANNON, AB_JUDEX } && sem[0] == AB_JUDEX);
				check("bot 1745: quem gasta AP espera, menos se for a unica que fere", guarda[0] == AB_JUDEX && unica[0] == AG_ASTRAL_STRIKE && gasta[0] == AG_ASTRAL_STRIKE);
				check("bot 1745: com o AP cheio, usa a Climax", cheio[0] == AG_CLIMAX);
				check("bot 1745: com a Climax ativa o AP fica livre, e perto do fim volta a guardar", livre[0] == AG_ASTRAL_STRIKE && acaba[0] == AB_JUDEX);
				autocaca_test_end(p);
				const std::string sug = autocaca_test_sugerir(p, false, false);
				check("bot 1745: o Sugerir junta AP para a Climax e poe quem da AP na lista", sug.find("[5232,0,1,0,60,0,1]") != std::string::npos && sug.find("[5234,") != std::string::npos);
				for (const uint16 id : { AG_CLIMAX, AG_STORM_CANNON, AG_ASTRAL_STRIKE }) learn(id, 0);
				++rev;
				climax("");
				bs.ap = ap0;
				if (md != nullptr) unit_free(md, CLR_OUTSIGHT);
				volta();
			}
			{  // #1730: escolher a magia pelo dano por segundo
				int32 rev = 0;   // a revisão deste personagem já subiu nos testes de cima: a primeira gravação passa por todas até 30
				const auto liga = [&](const char* v) {
					do autocaca_ui_atcommand(0, p, ("1 set " + std::to_string(rev) + " dano=" + v).c_str());
					while (++rev <= 30);
				};
				std::vector<mob_data*> fora;   // monstro do mapa na área muda a conta
				s_mapiterator* it = mapit_geteachmob();
				for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
					if (bl->m == m && distance_xy(bl->x, bl->y, x0, y0) <= 30) fora.push_back(reinterpret_cast<mob_data*>(bl));
				mapit_free(it);
				for (mob_data* v : fora) unit_free(v, CLR_OUTSIGHT);
				for (const uint16 id : { AG_SOUL_VC_STRIKE, AG_ALL_BLOOM, AG_VIOLENT_QUAKE, WL_COMET, AG_STORM_CANNON, AG_MYSTERY_ILLUSION }) learn(id, 5);
				const uint16 mm0 = bs.matk_min, mm1 = bs.matk_max;
				bs.matk_min = bs.matk_max = 1000;
				mob_data* md = nasce(1063, 3);
				uint16 ignora = 0;   // skill marcada para ignorar o elemento
				const auto usa = [&](const std::vector<uint16>& sk, uint32 hp) {
					volta();
					autocaca_test_end(p);
					autocaca_test_begin(p, 1063, sk, false);
					autocaca_test_want(p, { 1063 });
					autocaca_test_noele(p, ignora);
					md->status.hp = md->status.max_hp = hp;
					p->ud.skill_id = 0;
					turnos(4);
					const uint16 id = p->ud.skill_id;
					ShowInfo("MGT bot 1730 pesos: %s\n", autocaca_test_peso(p).c_str());
					para();
					return static_cast<int32>(id);
				};
				const auto marca = [&](sc_type t, bool on) {
					if (on) md->sc.createSCE(t)->timer = add_timer(gettick() + 15000, status_change_timer, md->id, t);
					else { delete_timer(md->sc.getSCE(t)->timer, status_change_timer); md->sc.deleteSCE(t); }
				};
				const std::vector<uint16> par = { AG_STORM_CANNON, AG_ALL_BLOOM }, quatro = { AG_STORM_CANNON, AG_ALL_BLOOM, AG_VIOLENT_QUAKE, AG_MYSTERY_ILLUSION, AG_SOUL_VC_STRIKE, WL_COMET };
				liga("0");
				const int32 lista = usa(par, 1000000000);
				liga("1");
				const int32 forte = usa(par, 1000000000), fraco = usa({ AG_ALL_BLOOM, AG_STORM_CANNON }, 48), cometa = usa(quatro, 1000000000);
				marca(SC_MAGIC_POISON, true);
				const int32 marcado = usa(quatro, 1000000000);
				marca(SC_MAGIC_POISON, false);
				marca(SC_AETERNA, true);
				usa(quatro, 1000000000);
				const bool intacto = md->sc.getSCE(SC_AETERNA) != nullptr && md->status.hp == 1000000000;
				marca(SC_AETERNA, false);
				const uint8 ele0 = md->status.def_ele;
				md->status.def_ele = ELE_DARK;
				const int32 nula = usa({ AG_MYSTERY_ILLUSION, AG_STORM_CANNON }, 1000000000);
				const int32 parada = usa({ AG_MYSTERY_ILLUSION }, 1000000000);
				ignora = AG_MYSTERY_ILLUSION;
				const int32 mandada = usa({ AG_MYSTERY_ILLUSION }, 1000000000);
				ignora = 0;
				check("bot 1730: a que nao fere so sai se voce mandou ignorar o elemento", parada != AG_MYSTERY_ILLUSION && mandada == AG_MYSTERY_ILLUSION);
				learn(AG_ASTRAL_STRIKE, 10);
				const uint32 ap0 = bs.ap;
				const auto peso = [&](uint32 hp) {   // quanto vale a Mystery Illusion (0 de dano contra Dark) com a Astral Strike na lista
					usa({ AG_MYSTERY_ILLUSION, AG_SOUL_VC_STRIKE, AG_ASTRAL_STRIKE }, hp);
					const std::string w = autocaca_test_peso(p);
					const size_t i = w.find(" 5217:0/");
					return i == std::string::npos ? -1LL : std::atoll(w.c_str() + i + 8);
				};
				bs.ap = 0;
				const int64 vale = peso(1000000000), fraca = peso(48);
				bs.ap = bs.max_ap;
				const int64 sobra = peso(1000000000);
				bs.ap = ap0;
				learn(AG_ASTRAL_STRIKE, 0);
				md->status.def_ele = ele0;
				ShowInfo("MGT bot 1730: AP vale %lld, em monstro fraco %lld, com o AP cheio %lld\n", static_cast<long long>(vale), static_cast<long long>(fraca), static_cast<long long>(sobra));
				check("bot 1730: quem da AP vale o dano da Astral Strike, menos em monstro fraco ou com o AP cheio", vale > 0 && fraca == 0 && sobra == 0);
				ShowInfo("MGT bot 1730: lista %d forte %d fraco %d cometa %d marcado %d nula %d intacto %d\n", lista, forte, fraco, cometa, marcado, nula, intacto);
				check("bot 1730: desligado vale a ordem da lista; ligado, a que mais tira por segundo", lista == AG_STORM_CANNON && forte == AG_ALL_BLOOM);
				check("bot 1730: monstro que morre num golpe leva a mais rapida", fraco == AG_STORM_CANNON);
				check("bot 1730: a Comet vale pelo que deixa no alvo, e so quando ele nao tem", cometa == WL_COMET && marcado != WL_COMET && marcado != 0);
				check("bot 1730: magia que nao fere fica de fora", nula == AG_STORM_CANNON);
				check("bot 1730: o ensaio nao mexe no alvo", intacto);
				liga("0");
				autocaca_test_end(p);
				bs.matk_min = mm0;
				bs.matk_max = mm1;
				for (const uint16 id : { AG_SOUL_VC_STRIKE, AG_ALL_BLOOM, AG_VIOLENT_QUAKE, WL_COMET, AG_STORM_CANNON, AG_MYSTERY_ILLUSION }) learn(id, 0);
				if (md != nullptr) unit_free(md, CLR_OUTSIGHT);
				volta();
			}
			mob_data* borda = nasce(1752, 11);
			autocaca_test_end(p);
			autocaca_test_begin(p, 1752, { AB_JUDEX }, false);
			autocaca_test_want(p, { 1752 });
			unit_walktoxy(p, x0 - 2, y0, 0);
			const bool andando = p->ud.walktimer != INVALID_TIMER;
			e = autocaca_test_turno(p);
			ShowInfo("MGT bot 1607: na borda, andando %d: %s\n", andando, e.c_str());
			check("bot 1607: na borda do alcance, para e conjura", borda != nullptr && andando && e == "usando habilidade" && p->ud.skilltimer != INVALID_TIMER);
			if (borda != nullptr) unit_free(borda, CLR_OUTSIGHT);
			{   // #1626: "Defender-se" desligado e nenhum alvo vivo (so um MVP que nao esta aqui): defende-se mesmo assim
				volta();
				mob_data* bate = nasce(1752, 2);
				autocaca_test_end(p);
				autocaca_test_begin(p, 1752, { AB_JUDEX }, false);
				autocaca_test_want(p, { 1039 });
				if (bate != nullptr) bate->target_id = p->id;
				turnos(3);
				const bool defendeu = bate != nullptr && alvo() == bate->id;
				volta();
				mob_data* quero = nasce(1754, 12);
				autocaca_test_end(p);
				autocaca_test_begin(p, 1752, { AB_JUDEX }, false);
				autocaca_test_want(p, { 1754 });
				if (bate != nullptr) bate->target_id = p->id;
				turnos(3);
				const bool ignora = bate != nullptr && alvo() != bate->id;
				ShowInfo("MGT bot 1626: sem alvo vivo defende %d, com alvo vivo respeita o desligado %d (quem bate %d, quem eu quero %d com %d de vida a %d, placar %s)\n", defendeu, ignora,
					bate != nullptr ? bate->id : 0, quero != nullptr ? quero->id : 0, quero != nullptr ? static_cast<int32>(quero->status.hp) : 0, quero != nullptr ? distance_xy(p->x, p->y, quero->x, quero->y) : 0, autocaca_test_placar(p).c_str());
				check("bot 1626: sem alvo vivo, defende-se de quem ataca", defendeu && ignora);
				for (mob_data* md : { bate, quero })
					if (md != nullptr) unit_free(md, CLR_OUTSIGHT);
				volta();
			}
			// #1608: Sagrado, que só o Procella (15 AP) fere
			volta();
			learn(CD_PNEUMATICUS_PROCELLA, 10);
			mob_data* anjo = nasce(1754, 4);
			mob_data* skogul = nasce(1752, 7);
			autocaca_test_end(p);
			autocaca_test_begin(p, 1754, { AB_JUDEX, CD_PNEUMATICUS_PROCELLA }, false);
			autocaca_test_want(p, { 1752, 1754 });
			bs.ap = 0;
			e = turnos(3);
			const bool pula = skogul != nullptr && alvo() == skogul->id && e == "usando habilidade";
			volta();
			if (skogul != nullptr) unit_free(skogul, CLR_OUTSIGHT);
			e = turnos(3);
			const bool sem = alvo() == 0 && e != "sem AP para a habilidade";
			volta();
			bs.ap = 20;
			e = turnos(3);
			ShowInfo("MGT bot 1608: pula %d, sozinho %d, com AP %s\n", pula, sem, e.c_str());
			check("bot 1608: sem AP pula o que so o Procella fere, e com AP ataca", pula && sem && anjo != nullptr && alvo() == anjo->id && e == "usando habilidade");
			volta();
			autocaca_test_end(p);
			// #1610: a sugestão, com o dano medido da TiffaCura e Blue Gemstone na mochila (sem o item, a habilidade nem é candidata)
			p->inventory.u.items_inventory[0].nameid = 717;
			p->inventory.u.items_inventory[0].amount = 50;
			p->inventory.u.items_inventory[0].identify = 1;
			p->inventory_data[0] = item_db.find(717).get();
			p->sc.option = 0;
			for (const uint16 id : { PR_LEXDIVINA, PR_LEXAETERNA, AB_ADORAMUS, AB_JUDEX, CD_ARBITRIUM, CD_FRAMEN, CD_PNEUMATICUS_PROCELLA, AL_HEAL, AB_HIGHNESSHEAL, AB_CHEAL, AB_RENOVATIO,
				CD_DILECTIO_HEAL, PR_SANCTUARY, AL_RUWACH, AL_ANGELUS, PR_IMPOSITIO, PR_MAGNIFICAT, AB_CLEMENTIA, AB_CANTO, CD_RELIGIO, AB_OFFERTORIUM,
				AL_DECAGI, ALL_RESURRECTION, AB_ORATIO, AB_CLEARANCE, AL_CURE, PR_STRECOVERY, AB_LAUDAAGNUS, AB_LAUDARAMUS, MG_SAFETYWALL })
				learn(id, static_cast<uint8>(std::min<int32>(skill_get_max(id), 10)));
			const std::pair<uint16, int64> MED[] = { { CD_PNEUMATICUS_PROCELLA, 26600000 }, { CD_ARBITRIUM, 18500000 }, { CD_FRAMEN, 3700000 }, { AB_ADORAMUS, 2400000 }, { AB_JUDEX, 448000 } };
			mob_data* saco = nasce(1752, 3);
			for (const auto& [id, dano] : MED)
				for (int32 i = 0; i < 6 && saco != nullptr; ++i) {
					midgard::dps_scope s(p, saco, id);
					Damage d{};
					d.damage = dano;
					s.done(d);
					midgard::dps_cast(*p, id, 0, 0);
				}
			if (saco != nullptr) {   // #1729: o pulso no chão (golpe interno) conta na skill usada
				const auto golpe = [&](uint16 id, int64 dano) { midgard::dps_scope s(p, saco, id); Damage d{}; d.damage = dano; s.done(d); };
				for (int32 i = 0; i < 6; ++i) {
					golpe(AG_ASTRAL_STRIKE, 100);
					golpe(AG_ASTRAL_STRIKE_ATK, 50);
					golpe(AG_ASTRAL_STRIKE_ATK, 50);
					golpe(AG_ALL_BLOOM_ATK, 30);
					midgard::dps_cast(*p, AG_ASTRAL_STRIKE, 0, 0);
					midgard::dps_cast(*p, AG_ALL_BLOOM, 0, 0);
				}
				const int32 r = saco->status.race, t = saco->status.size;
				const uint32 c = p->status.char_id;
				check("dps 1729: o pulso no chao soma na skill usada", midgard::dps_measured(c, AG_ASTRAL_STRIKE, r, t) == 200 && midgard::dps_measured(c, AG_ALL_BLOOM, r, t) == 30 && midgard::dps_measured(c, AG_ASTRAL_STRIKE_ATK, r, t) == 0);
			}
			if (saco != nullptr) unit_free(saco, CLR_OUTSIGHT);
			if (mob_data* outro = nasce(1002, 3); outro != nullptr) {   // o último golpe foi noutro tipo de monstro: vale o do mapa
				midgard::dps_scope s(p, outro, AB_JUDEX);
				Damage d{};
				d.damage = 10;
				s.done(d);
				unit_free(outro, CLR_OUTSIGHT);
			}
			if (anjo != nullptr) unit_free(anjo, CLR_OUTSIGHT);
			map_delblock(p);
			p->m = map_mapname2mapid("odin_tem02");
			const std::string com = autocaca_test_sugerir(p, true, true), semp = autocaca_test_sugerir(p, true, false), formula = autocaca_test_sugerir(p, false, true);
			ShowInfo("MGT bot 1610 com preparo: %s\n", com.c_str());
			ShowInfo("MGT bot 1610 sem preparo: %s\n", semp.c_str());
			ShowInfo("MGT bot 1610 pela formula: %s\n", formula.c_str());
			const auto pos = [](const std::string& s, const char* parte, int32 id) {   // -1 = não está na lista
				const size_t a = s.find(parte), f = s.find("]]", a), i = s.find("[" + std::to_string(id) + ",", a);
				return a == std::string::npos || i == std::string::npos || i > f ? -1 : static_cast<int32>(i);
			};
			const auto atk = [&](int32 id) { return pos(com, "\"sk\":", id); };
			const auto sup = [&](const std::string& s, int32 id) { return pos(s, "\"sup\":", id); };
			check("bot 1610: Judex e Adoramus entram, Lex Divina e Lex Aeterna saem", atk(AB_JUDEX) > 0 && atk(AB_ADORAMUS) > 0 && atk(CD_ARBITRIUM) > 0 && atk(CD_FRAMEN) > 0 && atk(PR_LEXDIVINA) < 0 && atk(PR_LEXAETERNA) < 0);
			check("bot 1610: o Procella vem depois de quem gera AP, e cura que fere morto-vivo so onde ha morto-vivo", atk(CD_PNEUMATICUS_PROCELLA) > std::max({ atk(AB_JUDEX), atk(AB_ADORAMUS), atk(CD_ARBITRIUM), atk(CD_FRAMEN) }) && atk(AB_HIGHNESSHEAL) < 0 && atk(PR_SANCTUARY) < 0 && pos(formula, "\"sk\":", PR_SANCTUARY) < 0);
			bool npc = true;
			for (const int32 id : { AL_ANGELUS, PR_IMPOSITIO, PR_MAGNIFICAT, AB_CLEMENTIA, AB_CANTO }) npc = npc && sup(com, id) < 0 && sup(semp, id) > 0;
			check("bot 1610: com o preparo, fica fora o que o Master Buffer da; sem ele, continua", npc && sup(com, AB_RENOVATIO) < 0 && sup(com, CD_RELIGIO) > 0);
			check("bot 1610: Decrease AGI nunca entra, nem pela formula", atk(AL_DECAGI) < 0 && pos(formula, "\"sk\":", AL_DECAGI) < 0);
			check("bot 1610: Resurrection entra depois das curas, mesmo sem grupo", sup(com, ALL_RESURRECTION) > sup(com, AL_HEAL) && sup(com, ALL_RESURRECTION) < sup(com, CD_RELIGIO) && com.find("[2051,0,1,1,60,0]") != std::string::npos);
			check("bot 1610: sem Clearance (apaga os buffs), Oratio, Ruwach e Safety Wall; limpezas sem repetir", sup(com, AB_CLEARANCE) < 0 && sup(com, AB_ORATIO) < 0 && sup(com, AL_RUWACH) < 0 && sup(com, MG_SAFETYWALL) < 0
				&& sup(com, PR_STRECOVERY) > 0 && sup(com, AL_CURE) > 0 && sup(com, AB_LAUDAAGNUS) > 0 && sup(com, AB_LAUDARAMUS) < 0);
			check("bot 1610: tres curas, sem a que gasta gema, e sem Offertorium com o Magnificat", sup(com, AB_HIGHNESSHEAL) > 0 && sup(com, CD_DILECTIO_HEAL) > 0 && sup(com, AL_HEAL) > 0 && sup(com, AB_CHEAL) < 0 && sup(com, PR_SANCTUARY) < 0 && sup(com, AB_OFFERTORIUM) < 0);
			{  // #1850: linha do Alchemist: bola de canhão pelo elemento, escolha pelo dano físico e o Sugerir. Fica por último: vestir a bola recalcula este personagem inteiro
				const auto cls = p->status.class_;
				const auto mapid = p->class_;
				const int16 arma = p->status.weapon, bala = p->equip_index[EQI_AMMO];
				const uint32 nivel = p->status.base_level;
				p->m = m;   // o teste do Sugerir o tirou do mapa
				p->x = x0;
				p->y = y0;
				map_addblock(p);
				p->status.class_ = JOB_GENETIC_T;
				p->class_ = pc_jobid2mapid(JOB_GENETIC_T);
				p->status.base_level = 200;
				p->status.weapon = W_1HSWORD;
				p->sc.createSCE(SC_PUSH_CART)->val1 = 1;
				const status_data luta = p->battle_status, base = p->base_status;   // vestir a bola recalcula os atributos: voltam no fim
				const mmo_charstatus ficha = p->status;
				p->status.str = p->status.int_ = p->status.dex = 120;
				p->status.vit = 50;
				p->status.job_level = 50;   // com 0, a conta dos bônus de classe lê fora da lista
				p->regen.sregen = &p->sregen;   // o login faz isto
				p->regen.ssregen = &p->ssregen;
				std::vector<int32> vagas;
				for (const uint32 id : { 18008u, 18003u, 18006u, 7135u, 7136u, 7137u })
					for (int32 i = 0; i < MAX_INVENTORY; ++i)
						if (item& x = p->inventory.u.items_inventory[i]; x.nameid == 0 && p->inventory_data[i] == nullptr) {
							x = {};
							x.id = 900000 + i;
							x.nameid = id;
							x.amount = 500;
							x.identify = 1;
							p->inventory_data[i] = item_db.find(id).get();
							vagas.push_back(i);
							break;
						}
				const auto arvore = [&](int32 job) {   // a árvore inteira: com menos pontos gastos, recalcular tira as de 3ª
					if (const auto arv = skill_tree_db.find(static_cast<uint16>(job)); arv != nullptr)
						for (const auto& [id, e] : arv->skills) learn(id, static_cast<uint8>(e->max_lv));
				};
				arvore(JOB_GENETIC_T);
				const auto balas = [&](const char* v) {   // municao automatica, e a escolha pelo dano
					int32 r = 0;
					do autocaca_ui_atcommand(0, p, ("1 set " + std::to_string(r) + " mun=" + v + ";dano=" + (v[0] == '1' ? "1" : "0")).c_str());
					while (++r <= 60);
				};
				if (vagas.size() == 6) {
					const bool pos = pc_equipitem(p, static_cast<int16>(vagas[0]), EQP_AMMO);
					balas("1:0:0");
					std::vector<mob_data*> fora;
					s_mapiterator* mi = mapit_geteachmob();
					for (block_list* bl = mapit_first(mi); mapit_exists(mi); bl = mapit_next(mi))
						if (bl->m == m && distance_xy(bl->x, bl->y, x0, y0) <= 30) fora.push_back(reinterpret_cast<mob_data*>(bl));
					mapit_free(mi);
					for (mob_data* v : fora) unit_free(v, CLR_OUTSIGHT);
					mob_data* md = nasce(1063, 4);
					const auto bola = [&](uint8 ele, int32 lv, const std::vector<uint16>& sk, uint32 hp) {   // a bola que ele põe e a habilidade que ele usa
						volta();
						autocaca_test_end(p);
						md->status.def_ele = ele;
						md->status.ele_lv = static_cast<uint8>(lv);
						md->status.hp = md->status.max_hp = hp;
						autocaca_test_begin(p, 1063, sk, false);
						autocaca_test_want(p, { 1063 });
						p->ud.skill_id = 0;
						turnos(4);
						const std::pair<uint32, uint16> r{ p->equip_index[EQI_AMMO] >= 0 ? static_cast<uint32>(p->inventory.u.items_inventory[p->equip_index[EQI_AMMO]].nameid) : 0u, p->ud.skill_id };
						ShowInfo("MGT bot 1850: elemento %d: bola %u, habilidade %d, pesos %s\n", ele, r.first, r.second, autocaca_test_peso(p).c_str());
						para();
						return r;
					};
					const auto fan = bola(ELE_GHOST, 3, { GN_CARTCANNON }, 1000000000), agua = bola(ELE_WATER, 3, { GN_CARTCANNON }, 1000000000), planta = bola(ELE_EARTH, 2, { GN_CARTCANNON }, 1000000000);
					check("bot 1850: cenario montado", pos && md != nullptr);
					check("bot 1850: a bola de canhao acompanha o elemento do monstro", fan.first == 18003 && agua.first == 18006 && planta.first == 18008);
					check("bot 1850: com a bola certa na mochila, o Fantasma e alvo", fan.second == GN_CARTCANNON);
					const auto forte = bola(ELE_NEUTRAL, 1, { GN_CARTCANNON, CR_ACIDDEMONSTRATION }, 1000000000), fraco = bola(ELE_NEUTRAL, 1, { CR_ACIDDEMONSTRATION, GN_CARTCANNON }, 1);
					check("bot 1850: um alvo forte leva o Acid Demonstration; o que morre num golpe, o Cart Cannon", forte.second == CR_ACIDDEMONSTRATION && fraco.second == GN_CARTCANNON);
					{   // a dungeon fechou com o bot ainda nela: o mapa fica sem as células
						struct map_data* mapa = map_getmapdata(m);
						struct mapcell* celulas = mapa->cell;
						const bool antes = autocaca::nav_grid(m) != nullptr;
						mapa->cell = nullptr;
						const bool fechado = autocaca::nav_grid(m) == nullptr;
						mapa->cell = celulas;
						check("bot 1850: mapa de dungeon fechada nao derruba o servidor, e reaberto volta a valer", antes && fechado && autocaca::nav_grid(m) != nullptr);
					}
					md->sc.createSCE(SC_MAXPAIN)->val2 = -7;   // com ele, um golpe de verdade grava aqui o dano que levou (battle_do_reflect)
					md->sc.createSCE(SC_KYOMU);
					bola(ELE_NEUTRAL, 1, { GN_CARTCANNON, CR_ACIDDEMONSTRATION }, 1000000000);
					check("bot 1850: o ensaio do golpe fisico nao reflete nem mexe no alvo", md->sc.getSCE(SC_MAXPAIN)->val2 == -7 && md->status.hp == 1000000000);
					md->sc.deleteSCE(SC_MAXPAIN);
					md->sc.deleteSCE(SC_KYOMU);
					const std::string gen = autocaca_test_sugerir(p, false, false);
					ShowInfo("MGT bot 1850: %s\n", gen.c_str());
					check("bot 1850: o Sugerir da Genetic poe Cart Cannon e Acid Demonstration, pelo dano, e o Hell's Plant no Suporte", gen.find("\"dano\":1") != std::string::npos && gen.find("[2477,0,1,-1,-1,-1,-1") != std::string::npos
						&& gen.find("[490,0,1") != std::string::npos && gen.find("[2490,0,1,0") != std::string::npos);
					check("bot 1850: sem Summon Flora (gasta a garrafa da Hell's Plant) nem Acid Terror", gen.find("[232,") == std::string::npos && gen.find("[230,") == std::string::npos);
					p->status.class_ = JOB_BIOLO;
					p->class_ = pc_jobid2mapid(JOB_BIOLO);
					learn(BO_EXPLOSIVE_POWDER, 5);   // as de 4ª entram uma a uma
					const std::string cedo = autocaca_test_sugerir(p, false, false);
					for (const auto& [id, lv] : std::vector<std::pair<uint16, uint8>>{ { BO_MYSTERY_POWDER, 5 }, { BO_DUST_EXPLOSION, 5 }, { BO_RESEARCHREPORT, 1 }, { BO_MAYHEMIC_THORNS, 10 }, { BO_ACIDIFIED_ZONE_WATER, 5 }, { BO_ACIDIFIED_ZONE_GROUND, 5 },
						{ BO_ACIDIFIED_ZONE_WIND, 5 }, { BO_ACIDIFIED_ZONE_FIRE, 5 } }) learn(id, lv);
					const std::string bio = autocaca_test_sugerir(p, false, false);
					ShowInfo("MGT bot 1850: cedo %s | %s\n", cedo.c_str(), bio.c_str());
					check("bot 1850: o Biolo no comeco continua com o Cart Cannon; com a Dust Explosion, so as de 4a", cedo.find("[2477,") != std::string::npos && bio.find("[2477,") == std::string::npos && bio.find("[490,") == std::string::npos
						&& bio.find("[6510,") != std::string::npos && bio.find("[6509,") != std::string::npos);
					check("bot 1850: a skill sem o consumivel entra na lista, depois das que ja podem sair, e com o item que falta", bio.find("[6005,0,") != std::string::npos && bio.find("[6006,0,") != std::string::npos && bio.find("[5343,0,") != std::string::npos
						&& bio.find("[6006,0,") < bio.find("[5343,0,") && bio.find("[5343,1000276,2,0]") != std::string::npos && gen.find("[2481,0,") != std::string::npos && gen.find("[2481,6212,1,0]") != std::string::npos);
					check("bot 1850: o Research Report vale em qualquer alvo", bio.find("[5347,0,1,0,60,0]") != std::string::npos);
					balas("0:0:0");
					autocaca_test_end(p);
					if (md != nullptr) unit_free(md, CLR_OUTSIGHT);
				}
				p->equip_index[EQI_AMMO] = bala;
				for (const int32 i : vagas) {
					p->inventory.u.items_inventory[i] = {};
					p->inventory_data[i] = nullptr;
				}
				p->sc.deleteSCE(SC_PUSH_CART);
				p->status = ficha;
				p->battle_status = luta;
				p->base_status = base;
				p->status.class_ = cls;
				p->class_ = mapid;
				p->status.base_level = nivel;
				p->status.weapon = arma;
				para();
				map_delblock(p);
			}
		} else
			map_delblock(p);
		map_deliddb(p);
	}
	{  // Tudo que eu tenho (épico 97): usos pelas receitas em vigor, lugares com versão e mover com a Kafra fechada
		using namespace midgard;
		auto tu = [sd](const std::string& r) { tudo_ui(0, sd, r.c_str()); return ui_last_reply; };
		auto tem = [](const std::vector<uint8>& l, uint8 s) { return std::find(l.begin(), l.end(), s) != l.end(); };
		check("tudo: poção, arma, carta e Etc sem uso", tudo_secoes(501)[0] == US_CURA && tudo_secoes(1201) == std::vector<uint8>{ US_ARMA } && tudo_secoes(4001) == std::vector<uint8>{ US_CARTA });
		bool coz = !cozinha_pratos().empty(), feito = true;
		for (const auto& p : cozinha_pratos()) {
			for (const auto& [m, n] : p.need)
				if (const auto d = item_db.find(m); d != nullptr && d->type != IT_CARD && d->type != IT_AMMO)
					coz = coz && tem(tudo_secoes(m), US_COZINHA);
			if (const auto d = item_db.find(p.item); d != nullptr && (d->type == IT_HEALING || d->type == IT_USABLE || d->type == IT_DELAYCONSUME))
				feito = feito && tudo_secoes(p.item)[0] == US_FEITO_COZ;
		}
		check("tudo: todo ingrediente de prato serve para a Cozinha, e o prato é Feito na Cozinha", coz && feito);
		check("tudo: domador e comida de pet", tem(tudo_secoes(619), US_PET_DOMAR) && tem(tudo_secoes(537), US_PET_COMIDA));
		const std::string cid = std::to_string(sd->status.char_id);
		auto& bolsa = sd->inventory.u.items_inventory;
		auto& caixa = sd->storage.u.items_storage;
		auto& carro = sd->cart.u.items_cart;
		const auto guarda_i = std::make_unique<s_storage>(sd->inventory), guarda_s = std::make_unique<s_storage>(sd->storage), guarda_c = std::make_unique<s_storage>(sd->cart);
		const auto peso = sd->weight, peso_max = sd->max_weight;
		std::memset(&sd->storage.u, 0, sizeof(sd->storage.u));
		std::memset(&sd->cart.u, 0, sizeof(sd->cart.u));
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			std::memset(&bolsa[i], 0, sizeof(item));
			sd->inventory_data[i] = nullptr;
		}
		const bool ativo = sd->state.active, vars = sd->vars_ok;
		const int32 bl_id = sd->id, vagas = sd->status.inventory_slots;
		sd->type = BL_PC; sd->permissions.set(PC_PERM_TRADE); sd->state.active = 1; sd->vars_ok = true; sd->id = sd->status.account_id; sd->status.inventory_slots = MAX_INVENTORY;
		map_addiddb(sd);
		sd->storage.max_amount = 100;
		sd->storage.stor_id = 0;
		sd->storage.amount = 2;
		sd->weight = 0;
		sd->max_weight = 1000000;
		caixa[3].nameid = 909; caixa[3].amount = 40; caixa[3].identify = 1;
		caixa[5].nameid = 1201; caixa[5].amount = 1; caixa[5].identify = 1; caixa[5].refine = 7; caixa[5].option[0].id = 500; caixa[5].option[0].value = 20;
		carro[2].nameid = 909; carro[2].amount = 6; carro[2].identify = 1;
		const std::string us = tu("1 usos 501,537,619,1201");
		ShowInfo("MGT tudo usos: %s\n", us.c_str());
		check("tudo: pedido de usos", us.rfind("ok|{\"v\":\"u", 0) == 0 && us.find("[501,[11") != std::string::npos && us.find("\"b\":[") != std::string::npos);
		auto versao = [&]() { const std::string r = tu("2 lugares"); const size_t a = r.find("\"k\":[[1,\""); return a == std::string::npos ? std::string() : r.substr(a, r.find(']', a) - a); };
		const std::string v1 = versao();
		check("tudo: lugares com a Kafra, a mochila e o carrinho", !v1.empty() && v1.find("\",2,") != std::string::npos && ui_last_reply.find("[" + cid + ",") != std::string::npos);
		const std::string it = tu("3 itens k1,c" + cid);
		check("tudo: itens de um lugar, com refino e afixo só em quem tem", it.find("[\"s3\",909,40]") != std::string::npos && it.find("[\"s5\",1201,1,7,0,[0,0,0,0],0,\"500.20.0\",0,0]") != std::string::npos
			&& it.find("[\"s2\",909,6]") != std::string::npos && it.find("\"falta\":[]") != std::string::npos);
		check("tudo: personagem de outra conta é recusado", tu("4 itens m9").rfind("err|", 0) == 0 && tu("5 mover m m9:s0.909.1").rfind("err|Este item", 0) == 0);
		tu("6 mover m k1:s3.909.15");
		const int32 na_bolsa = bolsa[0].nameid == 909 ? bolsa[0].amount : 0;
		check("tudo: tira uma parte da pilha com a Kafra fechada", ui_last_reply.rfind("ok|{\"vao\":1", 0) == 0 && caixa[3].amount == 25 && na_bolsa == 15);
		check("tudo: a versão do lugar mudou", versao() != v1 && !inventario::lote_ocupado(sd->status.account_id));
		check("tudo: item que já não está ali", tu("7 mover m k1:s9.909.1").rfind("err|Esse item", 0) == 0 && tu("8 mover m k1:s3.910.1").rfind("err|Esse item", 0) == 0);
		tu("9 mover k1 m" + cid + ":s0.909.15");
		inventario::lote_gravado(sd->status.account_id, 0, true);
		check("tudo: guarda no depósito escolhido", caixa[3].amount == 40 && bolsa[0].nameid == 0 && !inventario::lote_ocupado(sd->status.account_id));
		check("tudo: sem carrinho, nada sai dele", tu("13 mover m c" + cid + ":s2.909.6").rfind("err|", 0) == 0 && carro[2].amount == 6);
		sd->sc.createSCE(SC_PUSH_CART);
		tu("10 mover m c" + cid + ":s2.909.6");
		check("tudo: tira do próprio carrinho", ui_last_reply.find("\"feito\":1") != std::string::npos && carro[2].nameid == 0 && bolsa[0].amount == 6);
		sd->sc.deleteSCE(SC_PUSH_CART);
		check("tudo: destino inválido", tu("11 mover k99 k1:s3.909.1").rfind("err|", 0) == 0 && tu("12 mover k1 k1:s3.909.1").rfind("err|", 0) == 0);
		map_deliddb(sd);
		sd->permissions.reset(PC_PERM_TRADE); sd->state.active = ativo; sd->vars_ok = vars; sd->id = bl_id; sd->status.inventory_slots = vagas;
		sd->inventory = *guarda_i;
		sd->storage = *guarda_s;
		sd->cart = *guarda_c;
		for (int32 i = 0; i < MAX_INVENTORY; ++i)
			sd->inventory_data[i] = bolsa[i].nameid ? itemdb_search(bolsa[i].nameid) : nullptr;
		sd->weight = peso;
		sd->max_weight = peso_max;
	}
	{  // Banco (#1424): item que o script põe no chão conta como caminho
		const std::string got = midgard::banco_ler("prontera,1,2,3\tscript\tFenda#x\t100,{\n\tmakeitem 2022,1,\"this\",10,10;\n\tmakeitem2 15066,1,\"this\",10,10,1,0,0,0,0,0,0;\n}\n");
		check("banco le NPC: makeitem e makeitem2", got == "da:15066,2022;");
	}
	teste_fora();
	int32 count = 0;
	for (const auto& [id, data] : item_db)
		count += data->flag.gradable ? 1 : 0;
	ShowInfo("MGT itens com grade nativa: %d\n", count);
}
