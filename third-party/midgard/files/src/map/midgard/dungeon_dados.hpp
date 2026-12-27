// Gerado por ro-source/docs/dungeons/gerar.py. Não edite à mão.
// Entradas das instâncias oficiais: o "Ir até a entrada" da janela de Dungeons só leva a estes pontos.
#pragma once

#include <common/cbasetypes.hpp>

namespace midgard {

struct s_dungeon_porta {
	int32 id;          ///< Instance DB ID
	int32 n;           ///< 0 = NPC de entrada; 1 em diante = quem resolve o que falta (campo ir do need)
	const char* mapa;
	int16 x, y;
};
constexpr s_dungeon_porta DUNGEON_PORTAS[] = {
	{ 1, 0, "e_tower", 81, 105 },
	{ 2, 0, "monk_test", 309, 146 },
	{ 3, 0, "gef_fild10", 242, 202 },
	{ 4, 0, "nyd_dun02", 100, 201 },
	{ 5, 0, "bif_fild01", 158, 340 },
	{ 6, 0, "mal_in01", 160, 34 },
	{ 6, 1, "malangdo", 218, 165 },
	{ 7, 0, "mal_dun01", 151, 235 },
	{ 7, 1, "malangdo", 218, 165 },
	{ 8, 0, "ma_dun01", 147, 10 },
	{ 9, 0, "ma_fild02", 312, 317 },
	{ 10, 0, "ma_scene01", 174, 179 },
	{ 11, 0, "lhz_dun04", 151, 276 },
	{ 11, 1, "lighthalzen", 303, 303 },
	{ 12, 0, "glast_01", 204, 273 },
	{ 13, 0, "ecl_hub01", 132, 12 },
	{ 14, 0, "dali", 139, 118 },
	{ 14, 1, "dali", 130, 107 },
	{ 16, 0, "xmas", 237, 303 },
	{ 17, 0, "dali", 80, 60 },
	{ 18, 0, "dali02", 43, 129 },
	{ 19, 0, "dali02", 137, 121 },
	{ 19, 1, "dali02", 134, 119 },
	{ 20, 0, "dali02", 142, 81 },
	{ 10000, 0, "dali02", 142, 81 },
	{ 21, 0, "dali02", 97, 142 },
	{ 24, 0, "moc_para01", 29, 95 },
	{ 24, 1, "moc_para01", 26, 95 },
	{ 25, 0, "moro_cav", 50, 64 },
	{ 25, 1, "moro_cav", 45, 60 },
	{ 26, 0, "moro_cav", 61, 69 },
	{ 27, 0, "moro_cav", 41, 73 },
	{ 27, 1, "moro_vol", 108, 88 },
	{ 28, 0, "verus01", 149, 155 },
	{ 29, 0, "un_myst", 163, 38 },
	{ 30, 0, "verus04", 81, 112 },
	{ 30, 1, "verus04", 75, 114 },
	{ 31, 0, "prt_lib", 91, 85 },
	{ 32, 0, "prt_lib_q", 91, 85 },
	{ 33, 0, "prt_q", 249, 79 },
	{ 34, 0, "ein_fild04", 281, 337 },
	{ 35, 0, "ein_fild04", 281, 337 },
	{ 36, 0, "slabw01", 236, 91 },
	{ 37, 0, "slabw01", 236, 91 },
	{ 38, 0, "cmd_fild07", 58, 278 },
	{ 39, 0, "lighthalzen", 55, 278 },
	{ 40, 0, "ein_fild03", 278, 269 },
	{ 41, 0, "sp_cor", 163, 56 },
	{ 42, 0, "sp_cor", 160, 55 },
	{ 43, 0, "sp_cor", 113, 130 },
	{ 44, 0, "rachel", 174, 138 },
	{ 45, 0, "pay_arche", 44, 124 },
	{ 46, 0, "gef_tower", 57, 170 },
	{ 47, 0, "prt_fild05", 145, 235 },
	{ 53, 0, "ba_in01", 51, 157 },
	{ 54, 0, "ba_in01", 28, 255 },
	{ 55, 0, "ba_maison", 311, 206 },
	{ 56, 0, "ba_maison", 238, 44 },
	{ 57, 0, "ba_maison", 238, 44 },
	{ 58, 0, "ba_maison", 120, 321 },
	{ 59, 0, "ba_maison", 120, 321 },
	{ 60, 0, "ba_maison", 120, 321 },
	{ 67, 0, "ra_fild10", 179, 176 },
	{ 68, 0, "que_thr", 133, 53 },
	{ 69, 0, "rachel", 169, 245 },
	{ 70, 0, "rachel", 167, 244 },
	{ 71, 0, "oz_dun01", 219, 117 },
	{ 72, 0, "wolfvill", 79, 260 },
	{ 73, 0, "wolfvill", 79, 260 },
	{ 74, 0, "jor_dun03", 57, 63 },
	{ 75, 0, "jor_que", 32, 37 },
	{ 76, 0, "icecastle", 23, 115 },
	{ 77, 0, "jor_nest", 22, 255 },
	{ 78, 0, "jor_nest", 66, 260 },
	{ 79, 0, "pay_fild09", 108, 346 },
	{ 10001, 0, "gef_fild08", 54, 101 },
	{ 10002, 0, "prt_cas", 181, 10 },
	{ 10003, 0, "ve_fild05", 317, 235 },
	{ 10004, 0, "ve_fild05", 313, 110 },
};

/// Entrar direto (#1423): o que o NPC da porta faz. `cd` = quests de espera; `da` = quests que ele dá ('=' dá de novo).
struct s_dungeon_direta {
	int32 id;
	const char* nome;  ///< Name no instance_db
	int32 nivel, gente;
	const char* cd;
	const char* da;
};
constexpr s_dungeon_direta DUNGEON_DIRETAS[] = {
	{ 6, "Culvert", 90, 1, "12254", "12254" },
	{ 7, "Octopus Cave", 0, 1, "4197", "4197" },
	{ 10, "Bakonawa Lake", 140, 1, "12278", "12279,=12278" },
	{ 25, "Isle of Bios", 160, 1, "15005", "15005,15007" },
	{ 29, "Last room", 150, 1, "11379", "=11379,11380" },
	{ 55, "Farm Lost in Time", 150, 1, "8587", "=8587,=8588" },
	{ 56, "Water Garden", 0, 1, "16439", "=16437,=16439" },
	{ 57, "Water Garden Hard", 180, 1, "16439", "=16438,=16439" },
	{ 72, "Villa of Deception", 170, 1, "12522", "=12520,=12522" },
	{ 77, "Airship Destruction", 0, 1, "12560", "12561,=12560" },
};

}  // namespace midgard
