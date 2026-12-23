// Bossnia nativa (#221-#228, #253). O cliente so apresenta; o map-server valida tudo.
#include "bossnia.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <cstring>
#include <ctime>
#include <map>
#include <memory>
#include <random>
#include <sstream>
#include <string>
#include <vector>

#include <common/strlib.hpp>
#include <common/malloc.hpp>
#include <common/mapindex.hpp>
#include <common/timer.hpp>
#include "../instance.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "bestiary.hpp"
#include "album.hpp"
#include "midgard.hpp"
#include "mobedit.hpp"
#include "mobnovo.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {
constexpr const char* MODULE = "bossnia";
constexpr const char* INSTANCE = "Bossnia Midgard";
constexpr int32 INSTANCE_DB_ID = 11018;
constexpr int32 BOSS_SLOTS = 8;
// MVPs do standart-npc + 51 de instância, quest e biolab (2026-12-11); pool() filtra os IDs válidos nesta era.
constexpr const char* DEFAULT_POOL = "1039,1046,1059,1087,1190,1112,1115,1252,1272,1373,1583,1623,1157,1038,1159,1147,1086,1150,1251,1511,1492,1685,1688,1630,1418,1312,1389,1779,1785,1832,1708,1719,1734,1751,1768,1871,1874,2022,1956,2068,1646,1647,1648,1649,1650,1651,2165,2251,2253,2255,2362,2236,2237,2238,2239,2240,2241,20273,20277,3796,20340,20346,20381,20419,20421,20422,20601,20648,20811,20843,20934,20943,21301,21395,1658,1885,1917,1957,2188,2189,2194,2235,2319,2475,2476,2529,2942,2996,3000,3029,3073,3097,3124,3181,3254,3426,3427,3428,3429,3430,3450,3473,3621,3628,3659,3757,3758,3804,20620,20642,20659,20667,20668,21314,21533,3220,3221,3222,3223,3224,3225,3240,3241,3242,3243,3244,3245,3246";

// Especiais: só saem no Alvo escolhido, nunca em sorteio. O aviso padrão pode ser trocado pelo GM (chave note.<id>).
// Aviso que fala da carta: confira nos drops do mob_db do servidor, pelo nome do item (#318). O nome interno engana:
// Apocalips_H_Card é a Vesper Card (o Vesper é APOCALIPS_H), não a do Apocalypse.
/// life: vida em milhões já contando a redução de dano (0 = a original); strip: tira a imunidade a dano. Trocáveis pelo GM (life.<id>, strip.<id>).
struct Special { int32 id; const char* note; int32 life; int32 strip; };
constexpr int32 LIFE_MAX = 200000; // milhões
constexpr uint64 HP_MAX = 2000000000; // acima disso a vida vira redução de dano (mínimo 1%)
const Special SPECIALS[] = {
    {1399, "Versão de evento, sem carta.", 0, 0},
    {1502, "Evento: a carta é a do Santa Poring.", 0, 0},
    {1518, "Versão de evento, sem carta.", 0, 0},
    {1766, "Versão de evento, sem carta.", 0, 0},
    {1767, "Versão de evento, sem carta.", 0, 0},
    {1813, "Versão de evento, sem carta.", 0, 0},
    {1817, "Versão de evento, sem carta.", 0, 0},
    {1876, "Evento, quase sem drops.", 0, 0},
    {1980, "Versão de evento, sem carta.", 0, 0},
    {2052, "Cópia de evento: mesma carta do original.", 0, 0},
    {2075, "Imune no jogo normal; aqui dá para matar.", 5000, 1},
    {2094, "Cópia de evento: mesma carta do original.", 0, 0},
    {2095, "Cópia de evento: a carta é a do Bigfoot, não a do Eddga.", 0, 0},
    {2096, "Cópia de evento: mesma carta do original.", 0, 0},
    {2097, "Cópia de evento: mesma carta do original.", 0, 0},
    {2098, "Cópia de evento: a carta é a do Nightmare, não a do Doppelganger.", 0, 0},
    {2099, "Cópia de evento: mesma carta do original.", 0, 0},
    {2100, "Cópia de evento: mesma carta do original.", 0, 0},
    {2101, "Cópia de evento: a carta é a do Wanderer, não a do Lord of the Dead.", 0, 0},
    {2102, "Cópia de evento: a carta é a do Dark Illusion, não a do Dark Lord.", 0, 0},
    {2103, "Cópia de evento: mesma carta do original.", 0, 0},
    {2104, "Cópia de evento: mesma carta do original.", 0, 0},
    {2105, "Cópia de evento: a carta é a do Assaulter, não a do Turtle General.", 0, 0},
    {2106, "Cópia de evento: mesma carta do original.", 0, 0},
    {2107, "Cópia de evento: mesma carta do original.", 0, 0},
    {2108, "Cópia de evento: a carta é a do Echio, não a do Gloom Under Night.", 0, 0},
    {2109, "Cópia de evento: mesma carta do original.", 0, 0},
    {2110, "Cópia de evento: mesma carta do original.", 0, 0},
    {2111, "Cópia de evento: mesma carta do original.", 0, 0},
    {2112, "Versão de evento, sem carta.", 0, 0},
    {2113, "Cópia de evento: mesma carta do original.", 0, 0},
    {2131, "Versão de evento, sem carta.", 0, 0},
    {2187, "Só magia funciona no jogo normal; aqui tudo funciona.", 2000, 1},
    {2190, "Só magia funciona no jogo normal; aqui tudo funciona.", 2000, 1},
    {2212, "Cópia de evento: mesma carta do original.", 0, 0},
    {2306, "Cópia de evento: mesma carta do original.", 0, 0},
    {2341, "Versão de evento, sem carta.", 0, 0},
    {2352, "Versão de evento, sem carta.", 0, 0},
    {2441, "Versão de evento, sem carta.", 0, 0},
    {2442, "Versão de evento, sem carta.", 0, 0},
    {2483, "Cópia de evento: mesma carta do original.", 0, 0},
    {2532, "Cópia: mesma carta da Faceworm Queen.", 0, 0},
    {2533, "Cópia: mesma carta da Faceworm Queen.", 0, 0},
    {2534, "Cópia: mesma carta da Faceworm Queen.", 0, 0},
    {2535, "Cópia: mesma carta da Faceworm Queen.", 0, 0},
    {2564, "Uma das cartas cai com 5% de base.", 0, 0},
    {3188, "Versão fraca do Ferlock, com a mesma carta.", 0, 0},
    {3190, "Imune nas instâncias; aqui dá para matar.", 15000, 1},
    {3658, "Versão fraca do Lich Lord, com a mesma carta.", 0, 0},
    {3810, "Versão de evento, sem carta.", 0, 0},
    {20621, "Muita vida.", 0, 0},
    {21316, "Luta longa e perigosa.", 0, 0},
    {21317, "Luta longa e perigosa.", 0, 0},
    {21360, "Versão difícil: luta longa e muito perigosa.", 30000, 0},
    {21361, "Versão difícil: luta longa e muito perigosa.", 30000, 0},
    {21532, "Sem drops: só pelo combate.", 0, 0},
    {21588, "Muita vida e não dá nada.", 0, 0},
    {26710, "Defesa alta e golpes muito fortes.", 25000, 0},
};
struct Setting { const char* key; const char* label; int32 fallback, lo, hi; };
const Setting SETTINGS[] = {
    {"enabled", "Bossnia ligada (0/1)", 1, 0, 1},
    {"reset_utc", "Reinício diário (hora UTC)", 3, 0, 23},
    {"daily_free", "Caça livre por conta/dia", 1, 0, 20},
    {"daily_target", "Alvo por conta/dia", 1, 0, 20},
    {"daily_theme", "Temática por conta/dia", 1, 0, 20},
    {"daily_challenge", "Desafio por conta/dia", 1, 0, 20},
    {"mobs_free", "MVPs na caça livre", 3, 1, BOSS_SLOTS},
    {"mobs_target", "MVPs no alvo", 1, 1, BOSS_SLOTS},
    {"mobs_theme", "MVPs na temática", 3, 1, BOSS_SLOTS},
    {"mobs_challenge", "MVPs no desafio", 2, 1, BOSS_SLOTS},
    {"cost_free", "Preço da caça livre (z)", 1000000, 0, 1000000000},
    {"cost_target", "Preço do alvo (z)", 2000000, 0, 1000000000},
    {"cost_theme", "Preço da temática (z)", 1000000, 0, 1000000000},
    {"cost_challenge", "Preço do desafio (z)", 1500000, 0, 1000000000},
    {"minutes_free", "Duração livre (min)", 15, 1, 60},
    {"minutes_target", "Duração alvo (min)", 15, 1, 60},
    {"minutes_theme", "Duração temática (min)", 15, 1, 60},
    {"minutes_challenge", "Duração desafio (min)", 15, 1, 60},
    {"repeat_mvp", "Repetir MVP no mesmo dia (0/1)", 0, 0, 1},
    {"challenge_hp", "HP dos MVPs no desafio (%)", 150, 100, 500},
};
const char* MODE_KEY[] = {"free", "target", "theme", "challenge"};
std::map<uint32, int32> g_instance; // personagem -> instância viva; registro do personagem guarda a rodada.
bool g_timer_started = false;

int64 reg(map_session_data* sd, const char* key, bool account = false) {
    return account ? pc_readaccountreg(sd, add_str(key)) : pc_readglobalreg(sd, add_str(key));
}
void set(map_session_data* sd, const char* key, int64 value, bool account = false) {
    if (account) pc_setaccountreg(sd, add_str(key), value);
    else pc_setglobalreg(sd, add_str(key), value); // pc_setreg seria temporária: relogar zeraria os limites.
}
std::string slot_key(const char* prefix, int32 slot) { return std::string(prefix) + std::to_string(slot); }
int32 cfg(const char* key) {
    for (const Setting& s : SETTINGS)
        if (std::string(s.key) == key)
            return static_cast<int32>(config_int(MODULE, key, s.fallback));
    return 0;
}
int32 today() {
    const std::time_t now = std::time(nullptr) - cfg("reset_utc") * 3600;
    const std::tm* d = std::gmtime(&now);
    return (d->tm_year + 1900) * 10000 + (d->tm_mon + 1) * 100 + d->tm_mday;
}
void daily(map_session_data* sd) {
    const int32 day = today();
    // Cota de cada modo é da conta (#320): trocar de personagem não dá entradas novas.
    if (reg(sd, "#BG_DAY", true) != day) {
        set(sd, "#BG_DAY", day, true);
        for (int32 i = 0; i < 4; ++i) set(sd, slot_key("#BG_USED", i).c_str(), 0, true);
    }
}
std::string seen_key(int32 id) { return "#BG_M" + std::to_string(id); }
std::string json(const std::string& in) {
    std::string out = "\"";
    for (unsigned char c : in) {
        if (c == '"' || c == '\\') out += '\\';
        if (c >= 32 && c < 127) out += static_cast<char>(c);
        else if (c >= 128) out += static_cast<char>(c);
    }
    return out + '"';
}
std::string default_specials() {
    std::string out;
    for (const Special& x : SPECIALS) out += (out.empty() ? "" : ",") + std::to_string(x.id);
    return out;
}
std::vector<int32> parse_ids(const std::string& raw) {
    std::istringstream in(raw);
    std::string part;
    std::vector<int32> ids;
    while (std::getline(in, part, ',')) {
        if (part.empty() || part.find_first_not_of("0123456789") != std::string::npos) continue;
        const int32 id = std::atoi(part.c_str());
        const auto mob = mob_db.find(id);
        if (mob && mob->get_bosstype() == BOSSTYPE_MVP && std::find(ids.begin(), ids.end(), id) == ids.end()) ids.push_back(id);
    }
    return ids;
}
/// Os do jogo vêm da configuração; os criados no editor, da chave de cada um (#1139).
std::vector<int32> game_pool() {
    auto ids = parse_ids(config_str(MODULE, "pool", DEFAULT_POOL));
    ids.erase(std::remove_if(ids.begin(), ids.end(), [](int32 id) { return mob_created(static_cast<uint32>(id)); }), ids.end());
    return ids;
}
std::vector<int32> pool() {
    auto ids = game_pool();
    for (uint32 id : mobnovo_counting('o')) ids.push_back(static_cast<int32>(id));
    return ids;
}
std::vector<int32> specials() { return parse_ids(config_str(MODULE, "specials", default_specials())); }
bool has(const std::vector<int32>& ids, int32 id) { return std::find(ids.begin(), ids.end(), id) != ids.end(); }
std::string special_note(int32 id) {
    const char* fallback = "";
    for (const Special& x : SPECIALS) if (x.id == id) fallback = x.note;
    return config_str(MODULE, ("note." + std::to_string(id)).c_str(), fallback);
}
int32 special_int(int32 id, const char* prefix, int32 Special::*field) {
    int32 fallback = 0;
    for (const Special& x : SPECIALS) if (x.id == id) fallback = x.*field;
    return static_cast<int32>(config_int(MODULE, (prefix + std::to_string(id)).c_str(), fallback));
}
int32 special_life(int32 id) { return special_int(id, "life.", &Special::life); }
bool special_strip(int32 id) { return special_int(id, "strip.", &Special::strip) != 0; }
constexpr int32 IMMUNE = MD_IGNOREMELEE | MD_IGNORERANGED | MD_IGNOREMAGIC | MD_IGNOREMISC;
/// Monstro comum não tem base_status próprio (nullptr); sem ele, um debuff recalcularia tudo do banco.
status_data& own_status(mob_data& md) {
    if (md.base_status == nullptr) {
        md.base_status = static_cast<status_data*>(aCalloc(1, sizeof(status_data)));
        memcpy(md.base_status, &md.db->status, sizeof(status_data));
    }
    return *md.base_status;
}
void set_hp(mob_data& md, uint32 hp) {
    status_data& base = own_status(md);
    base.hp = base.max_hp = hp;
    status_set_maxhp(&md, hp, 0);
    status_set_hp(&md, hp, 0);
}
/// Vida e imunidade do Especial, só neste monstro da arena: o banco e as instâncias não mudam.
void tune(mob_data& md) {
    if (special_strip(md.mob_id)) {
        status_data& base = own_status(md);
        base.mode = static_cast<e_mode>(base.mode & ~IMMUNE);
        md.status.mode = static_cast<e_mode>(md.status.mode & ~IMMUNE);
    }
    if (const int32 life = special_life(md.mob_id); life > 0) {
        const uint64 total = static_cast<uint64>(life) * 1000000;
        uint64 percent = 100;
        if (total > HP_MAX) percent = std::max<uint64>(1, HP_MAX * 100 / total);
        md.damagetaken = static_cast<uint16>(percent);
        set_hp(md, static_cast<uint32>(std::min<uint64>(HP_MAX, total * percent / 100)));
    }
}
void shuffle(std::vector<int32>& ids) {
    std::random_device device;
    std::mt19937 rng(device());
    std::shuffle(ids.begin(), ids.end(), rng);
}
int32 run_mode(map_session_data* sd) { return static_cast<int32>(reg(sd, "BG_MODE")); }
bool cleared(map_session_data* sd) {
    for (int32 i = 0; i < reg(sd, "BG_COUNT") && i < BOSS_SLOTS; ++i)
        if (reg(sd, slot_key("BG_K", i).c_str()) == 0) return false;
    return true;
}
bool active_run(map_session_data* sd) { return reg(sd, "BG_END") > std::time(nullptr) && reg(sd, "BG_COUNT") > 0; }
void destroy(map_session_data* sd) {
    auto it = g_instance.find(sd->status.char_id);
    if (it != g_instance.end()) {
        if (instances.find(it->second) != instances.end()) instance_destroy(it->second);
        g_instance.erase(it);
    }
}
bool ensure_instance(map_session_data* sd) {
    if (!active_run(sd)) return false;
    auto it = g_instance.find(sd->status.char_id);
    if (it != g_instance.end() && instances.find(it->second) != instances.end()) return true;
    g_instance.erase(sd->status.char_id);
    // IM_NONE: sem a janela nativa Memorial Dungeon (que voltava a cada teleporte) e sem ocupar a vaga de instância do
    // personagem. Quem controla o dono e o prazo é este módulo.
    const int32 id = instance_create(sd->status.char_id, INSTANCE, IM_NONE);
    if (id <= 0) return false;
    g_instance[sd->status.char_id] = id;
    // instance_create já cria o mapa quando a fila está vazia; aqui só força se ficou esperando a vez.
    const int16 base = map_mapname2mapid("bossnia_01");
    int16 m = instance_mapid(base, id);
    if (m < 0 && instance_addmap(id) > 0) m = instance_mapid(base, id);
    if (m < 0) { destroy(sd); return false; }
    for (int32 i = 0; i < reg(sd, "BG_COUNT") && i < BOSS_SLOTS; ++i) {
        if (reg(sd, slot_key("BG_K", i).c_str()) != 0) continue;
        const int32 mob = static_cast<int32>(reg(sd, slot_key("BG_M", i).c_str()));
        if (mob_db.find(mob)) {
            mob_data* md = mob_once_spawn_sub(nullptr, m, 0, 0, nullptr, mob, "", 0, AI_NONE);
            if (md != nullptr) {
                mob_spawn(md);
                if (run_mode(sd) == 1 && has(specials(), mob)) tune(*md);
                if (run_mode(sd) == 3 && reg(sd, "BG_HP") > 100)
                    set_hp(*md, static_cast<uint32>(std::min<uint64>(INT32_MAX, static_cast<uint64>(md->status.max_hp) * reg(sd, "BG_HP") / 100)));
            }
        }
    }
    return true;
}
void expire(map_session_data* sd) {
    if (!sd->vars_ok || reg(sd, "BG_END") == 0 || active_run(sd)) return;
    auto it = g_instance.find(sd->status.char_id);
    if (it != g_instance.end() && sd->m >= 0 && map[sd->m].instance_id == it->second)
        pc_setpos(sd, mapindex_name2id("prontera"), 140, 178, CLR_TELEPORT);
    destroy(sd);
    set(sd, "BG_END", 0);
}
void migrate_pass(map_session_data* sd) {
    if (active_run(sd) || reg(sd, "BG_END") != 0) return;
    const int64 old_end = reg(sd, "CHEFFENIA_EXPIRE");
    if (old_end <= std::time(nullptr)) return;
    auto ids = pool();
    if (ids.empty()) return;
    shuffle(ids);
    const int32 n = std::min<int32>(cfg("mobs_free"), ids.size());
    set(sd, "BG_MODE", 0); set(sd, "BG_COUNT", n); set(sd, "BG_END", old_end);
    set(sd, "BG_FALL", 0); set(sd, "BG_HP", 100);
    for (int32 i = 0; i < BOSS_SLOTS; ++i) {
        set(sd, slot_key("BG_M", i).c_str(), i < n ? ids[i] : 0);
        set(sd, slot_key("BG_K", i).c_str(), 0);
    }
    if (!ensure_instance(sd)) { set(sd, "BG_END", 0); return; }
    set(sd, "CHEFFENIA_EXPIRE", 0);
    for (int32 i = 0; i < n; ++i) set(sd, seen_key(ids[i]).c_str(), today(), true);
}
std::string state(map_session_data* sd) {
    daily(sd); expire(sd); migrate_pass(sd);
    const int32 mode = run_mode(sd), count = static_cast<int32>(reg(sd, "BG_COUNT"));
    std::map<t_itemid, int32> album;
    const bool album_on = album_copies(sd, album);
    std::ostringstream out;
    out << "ok|{\"gm\":" << (pc_get_group_level(sd) >= 99 ? 1 : 0)
        << ",\"now\":" << std::time(nullptr) << ",\"end\":" << reg(sd, "BG_END")
        << ",\"mode\":" << mode << ",\"today\":" << today() << ",\"falls\":" << reg(sd, "BG_FALL")
        << ",\"used\":[";
    for (int32 i = 0; i < 4; ++i) { if (i) out << ','; out << reg(sd, slot_key("#BG_USED", i).c_str(), true); }
    out << "],\"mobs\":[";
    for (int32 i = 0; i < count && i < BOSS_SLOTS; ++i) {
        if (i) out << ',';
        out << '[' << reg(sd, slot_key("BG_M", i).c_str()) << ',' << reg(sd, slot_key("BG_K", i).c_str()) << ']';
    }
    out << "],\"pool\":[";
    const auto rows = [&](const std::vector<int32>& ids, bool notes) {
        for (size_t i = 0; i < ids.size(); ++i) {
            if (i) out << ',';
            auto mob = mob_db.find(ids[i]);
            t_itemid card = 0;
            for (const auto& drop : mob->dropitem) {
                const auto item = drop ? itemdb_search(drop->nameid) : nullptr;
                if (item && item->type == IT_CARD) { card = drop->nameid; break; }
            }
            const bool missing = card != 0 && album_on && album[card] < album_need(3);
            out << '[' << ids[i] << ',' << json(mob->name) << ',' << static_cast<int32>(mob->status.race) << ',' << reg(sd, seen_key(ids[i]).c_str(), true)
                << ',' << card << ',' << (missing ? 1 : 0);
            if (notes) {
                const uint64 base = static_cast<uint64>(mob->status.max_hp) * 100 / std::max<uint16>(1, mob->damagetaken) / 1000000;
                const int32 mode = mob->status.mode;
                out << ',' << json(special_note(ids[i])) << ',' << special_life(ids[i]) << ',' << (special_strip(ids[i]) ? 1 : 0) << ',' << base
                    << ',' << ((mode & MD_IGNOREMELEE ? 1 : 0) | (mode & MD_IGNORERANGED ? 2 : 0) | (mode & MD_IGNOREMAGIC ? 4 : 0) | (mode & MD_IGNOREMISC ? 8 : 0));
            }
            out << ']';
        }
    };
    rows(pool(), false);
    out << "],\"specials\":[";
    rows(specials(), true);
    out << "],\"settings\":[";
    for (size_t i = 0; i < std::size(SETTINGS); ++i) {
        if (i) out << ',';
        const Setting& s = SETTINGS[i];
        out << '[' << json(s.key) << ',' << json(s.label) << ',' << cfg(s.key) << ',' << s.lo << ',' << s.hi << ']';
    }
    out << "]}";
    return out.str();
}
std::string start(map_session_data* sd, int32 mode, int32 choice) {
    if (!cfg("enabled")) return "err|A Bossnia está desligada pelo GM.";
    if (mode < 0 || mode >= 4) return "err|Modo inválido.";
    daily(sd); expire(sd);
    const bool over = active_run(sd) && cleared(sd); // todos derrotados: pode começar outra sem esperar o prazo.
    if (active_run(sd) && !over) return "err|Você já tem uma rodada ativa. Continue nela.";
    if (sd->m >= 0 && map[sd->m].instance_id > 0 && !over) return "err|Saia da instância atual antes de entrar na Bossnia.";
    // Sem exigir distância do NPC: ele só abre a janela, que também abre pelo atalho da HUD.
    if (pc_isdead(sd)) return "err|Reviva antes de começar a rodada.";
    if (sd->state.trading || sd->state.vending || sd->state.buyingstore) return "err|Feche a loja ou a troca antes de começar.";
    const std::string suffix = MODE_KEY[mode];
    if (reg(sd, slot_key("#BG_USED", mode).c_str(), true) >= cfg(("daily_" + suffix).c_str()))
        return "err|As entradas deste modo acabaram hoje.";
    const int32 cost = cfg(("cost_" + suffix).c_str());
    if (sd->status.zeny < cost) return "err|Zeny insuficiente.";
    int32 needed = cfg(("mobs_" + suffix).c_str());
    std::vector<int32> candidates;
    for (int32 id : pool()) {
        auto mob = mob_db.find(id);
        if (!mob || (!cfg("repeat_mvp") && reg(sd, seen_key(id).c_str(), true) == today())) continue;
        if (mode == 2 && mob->status.race != choice) continue;
        candidates.push_back(id);
    }
    shuffle(candidates);
    if (mode == 1 && !has(candidates, choice) && has(specials(), choice) && (cfg("repeat_mvp") || reg(sd, seen_key(choice).c_str(), true) != today()))
        candidates.push_back(choice);
    if (candidates.empty()) return "err|Não há MVPs disponíveis para esta escolha hoje.";
    needed = std::min<int32>(needed, static_cast<int32>(candidates.size())); // um disponível já basta.
    if (mode == 1) {
        const auto target = std::find(candidates.begin(), candidates.end(), choice);
        if (target == candidates.end()) return "err|O MVP escolhido não está disponível hoje.";
        std::iter_swap(candidates.begin(), target);
    }
    candidates.resize(needed);
    if (over) destroy(sd);
    const int32 end = static_cast<int32>(std::time(nullptr)) + cfg(("minutes_" + suffix).c_str()) * 60;
    set(sd, "BG_MODE", mode); set(sd, "BG_COUNT", needed); set(sd, "BG_END", end); set(sd, "BG_FALL", 0);
    set(sd, "BG_HP", mode == 3 ? cfg("challenge_hp") : 100);
    for (int32 i = 0; i < BOSS_SLOTS; ++i) {
        set(sd, slot_key("BG_M", i).c_str(), i < needed ? candidates[i] : 0);
        set(sd, slot_key("BG_K", i).c_str(), 0);
    }
    if (!ensure_instance(sd)) { set(sd, "BG_END", 0); set(sd, "BG_COUNT", 0); return "err|Não foi possível criar a arena. Nada foi cobrado."; }
    if (pc_payzeny(sd, cost, LOG_TYPE_NPC) != 0) {
        destroy(sd); set(sd, "BG_END", 0); set(sd, "BG_COUNT", 0);
        return "err|Não foi possível cobrar a entrada.";
    }
    set(sd, "BG_COST", cost);
    set(sd, slot_key("#BG_USED", mode).c_str(), reg(sd, slot_key("#BG_USED", mode).c_str(), true) + 1, true);
    for (int32 id : candidates) set(sd, seen_key(id).c_str(), today(), true);
    return state(sd);
}
} // namespace

TIMER_FUNC(bossnia_expire_timer) {
    std::vector<uint32> chars;
    for (const auto& [character, instance] : g_instance) chars.push_back(character);
    for (uint32 character : chars)
        if (map_session_data* sd = map_charid2sd(character); sd != nullptr) expire(sd);
    return 0;
}

void bossnia_init() {
    auto db = std::make_shared<s_instance_db>();
    db->id = INSTANCE_DB_ID; db->name = INSTANCE;
    db->limit = 3700; db->timeout = 3700; db->nonpc = true; db->nomapflag = false;
    db->destroyable = false; db->infinite_limit = false; db->infinite_timeout = false;
    db->enter.map = map_mapname2mapid("bossnia_01"); db->enter.x = 100; db->enter.y = 150;
    if (db->enter.map >= 0) instance_db.put(INSTANCE_DB_ID, db);
    if (!g_timer_started) {
        add_timer_func_list(bossnia_expire_timer, "bossnia_expire_timer");
        add_timer_interval(gettick() + 5000, bossnia_expire_timer, 0, 0, 5000);
        g_timer_started = true;
    }
}
void bossnia_final() { g_instance.clear(); }
bool bossnia_counts(const mob_data& md) { return bossnia_spawn(md) && (has(pool(), md.mob_id) || bestiary_lists(md.mob_id)); }
std::vector<int32> bossnia_pool() { return cfg("enabled") ? pool() : std::vector<int32>{}; }
bool bossnia_sc_blocked(const mob_data& md, int32 type) { return type == SC_INVINCIBLE && bossnia_spawn(md); }
bool bossnia_spawn(const mob_data& md) {
    if (md.m < 0 || map[md.m].instance_id <= 0) return false;
    for (const auto& [character, instance] : g_instance)
        if (instance == map[md.m].instance_id) return true;
    return false;
}
void bossnia_kill(const mob_data& md, map_session_data* sd) {
    if (sd == nullptr || !bossnia_spawn(md)) return;
    if (population_engine_is_population_pc(sd->id)) sd = population_engine_companion_loot_owner(sd);
    if (sd == nullptr) return;
    auto it = g_instance.find(sd->status.char_id);
    if (it == g_instance.end() || it->second != map[md.m].instance_id) return;
    for (int32 i = 0; i < reg(sd, "BG_COUNT") && i < BOSS_SLOTS; ++i)
        if (reg(sd, slot_key("BG_M", i).c_str()) == md.mob_id && !reg(sd, slot_key("BG_K", i).c_str())) {
            set(sd, slot_key("BG_K", i).c_str(), 1);
            break;
        }
}
void bossnia_death(map_session_data& sd) {
    auto it = g_instance.find(sd.status.char_id);
    if (active_run(&sd) && it != g_instance.end() && sd.m >= 0 && map[sd.m].instance_id == it->second)
        set(&sd, "BG_FALL", reg(&sd, "BG_FALL") + 1);
}
int32 bossnia_ui(int32 fd, map_session_data* sd, const char* message) {
    if (sd == nullptr || message == nullptr) return -1;
    std::istringstream in(message); std::string req, verb, out; in >> req >> verb;
    if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos) return -1;
    if (!ready() || !sd->vars_ok || population_engine_is_population_pc(sd->id)) out = "err|Personagem ainda carregando.";
    else if (verb == "state") out = state(sd);
    else if (verb == "start") {
        int32 mode = -1, choice = -1; in >> mode >> choice;
        out = in.fail() ? "err|Escolha inválida." : start(sd, mode, choice);
    } else if (verb == "enter") {
        expire(sd);
        if (pc_isdead(sd)) out = "err|Reviva antes de entrar na arena.";
        else if (sd->state.trading || sd->state.vending || sd->state.buyingstore) out = "err|Feche a loja ou a troca antes de entrar.";
        else if (!ensure_instance(sd)) out = "err|Nenhuma rodada ativa para continuar.";
        else {
            ui_reply(fd, req.c_str(), "ok|1");
            if (instance_enter(sd, g_instance[sd->status.char_id], INSTANCE, -1, -1) != IE_OK)
                clif_displaymessage(fd, "Bossnia: não foi possível entrar na arena.");
            return 0;
        }
    } else if (verb == "leave") {
        expire(sd);
        auto it = g_instance.find(sd->status.char_id);
        if (it == g_instance.end() || sd->m < 0 || map[sd->m].instance_id != it->second) out = "err|Você não está na arena.";
        else {
            ui_reply(fd, req.c_str(), "ok|1");
            pc_setpos(sd, mapindex_name2id("prontera"), 140, 178, CLR_TELEPORT);
            return 0;
        }
    } else if (verb == "cfg") {
        if (pc_get_group_level(sd) < 99) out = "err|Somente GM 99 pode configurar.";
        else {
            std::string key, value; in >> key >> value;
            if (key == "tune") { // vida em milhões (0 = original) e imunidade (1 = tira)
                const int32 id = std::atoi(value.c_str());
                int64 life = -1; int32 strip = -1;
                in >> life >> strip;
                if (in.fail() || !has(specials(), id) || life < 0 || life > LIFE_MAX || (strip != 0 && strip != 1)) out = "err|Vida ou imunidade inválida.";
                else out = set_config_int(MODULE, ("life." + std::to_string(id)).c_str(), life, sd->status.name)
                    && set_config_int(MODULE, ("strip." + std::to_string(id)).c_str(), strip, sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
            } else if (key == "note") { // texto em hex: o acento não sobrevive ao chat.
                const int32 id = std::atoi(value.c_str());
                std::string hex, text;
                in >> hex;
                if (hex == "-") hex.clear();
                if (!has(specials(), id) || hex.size() > 180 || hex.size() % 2 != 0 || hex.find_first_not_of("0123456789abcdef") != std::string::npos)
                    out = "err|Aviso inválido.";
                else {
                    for (size_t i = 0; i < hex.size(); i += 2) text += static_cast<char>(std::stoi(hex.substr(i, 2), nullptr, 16));
                    out = set_config_str(MODULE, ("note." + std::to_string(id)).c_str(), text, sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
                }
            } else if (key == "mob" || key == "special") {
                const bool special = key == "special";
                int32 id = std::atoi(value.c_str()), selected = -1;
                in >> selected;
                auto mob = mob_db.find(id);
                if (value.empty() || value.find_first_not_of("0123456789") != std::string::npos || !mob || mob->get_bosstype() != BOSSTYPE_MVP || (selected != 0 && selected != 1))
                    out = "err|ID de MVP ou escolha inválida.";
                else if (!special && mob_created(static_cast<uint32>(id)))   // a chave dele, a mesma do admin das Caçadas e do editor
                    out = mobedit_count_set(static_cast<uint32>(id), 'o', selected != 0, sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
                else {
                    auto ids = special ? specials() : game_pool();
                    ids.erase(std::remove(ids.begin(), ids.end(), id), ids.end());
                    if (selected) ids.push_back(id);
                    std::ostringstream serialized;
                    for (size_t i = 0; i < ids.size(); ++i) { if (i) serialized << ','; serialized << ids[i]; }
                    out = set_config_str(MODULE, special ? "specials" : "pool", serialized.str(), sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
                }
            } else if (key == "pool") {
                if (value.size() > 1024 || value.find_first_not_of("0123456789,") != std::string::npos)
                    out = "err|Lista inválida.";
                else out = set_config_str(MODULE, "pool", value, sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
            } else {
                const Setting* found = nullptr;
                for (const Setting& s : SETTINGS) if (key == s.key) found = &s;
                if (!found || value.empty() || value.find_first_not_of("0123456789") != std::string::npos) out = "err|Parâmetro inválido.";
                else {
                    const int64 n = std::atoll(value.c_str());
                    if (n < found->lo || n > found->hi) out = "err|Valor fora do intervalo.";
                    else out = set_config_int(MODULE, key.c_str(), n, sd->status.name) ? state(sd) : "err|Não foi possível salvar.";
                }
            }
        }
    } else out = "err|Pedido desconhecido.";
    ui_reply(fd, req.c_str(), out);
    return 0;
}
} // namespace midgard
