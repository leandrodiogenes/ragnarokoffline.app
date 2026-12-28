// Gerado por docs/dungeons/premios.py. Não editar: mude lá e gere de novo.
#ifndef MIDGARD_DUNGEON_PREMIO_DADOS_HPP
#define MIDGARD_DUNGEON_PREMIO_DADOS_HPP

#include <array>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

namespace midgard {

constexpr uint32 DG_CORACAO = 59870, DG_SEAL = 59878, DG_PASSE = 59879, DG_MINUTO = 59881, DG_OSSO = 59876;

/// O baú padrão de uma dungeon. dias: bit 0 = segunda. eq: por dificuldade. cartas: do Difícil e do Pesadelo.
struct s_bau_padrao {
	int32 id;
	uint32 material, carta;
	int32 dias;
	std::array<std::vector<uint32>, 3> eq;
	std::array<std::vector<uint32>, 2> cartas;
	std::vector<uint32> visuais;
	uint32 raro;
};
inline const std::vector<s_bau_padrao> BAUS = {
	{ 90001, 59871, 59970, 127, { { { 490466 }, { 420174 }, { 470306 } } }, { { { 27326 }, { 27334 } } }, { 400460, 31690, 31089, 420109, 400158 }, 31979 },
	{ 90002, 59872, 59971, 73, { { { 490596 }, { 480453 }, { 480526, 480454 } } }, { { { 4636 }, { 27113 } } }, { 19826, 31588, 410220, 20235, 420103 }, 400373 },
	{ 90003, 59873, 59972, 73, { { { 490576 }, { 470283, 470182 }, { 470289 } } }, { { { 27152 }, { 27089 } } }, { 410471, 20380, 20501, 480630 }, 480629 },
	{ 90004, 59874, 59973, 100, { { { 490595, 470205 }, { 480338 }, { 400699 } } }, { { { 4610 }, { 300227, 300228 } } }, { 19555, 20241, 31313, 420177, 15836 }, 480246 },
	{ 90005, 59875, 59974, 82, { { { 490218 }, { 490492 }, { 400401 } } }, { { { 300099 }, { 300100 } } }, { 19763, 19776, 410430, 31046, 31093 }, 31598 },
	{ 90006, 59876, 59975, 82, { { { 410136 }, { 460015 }, { 410362 } } }, { { { 4601 }, { 27327 } } }, { 410201, 20009, 20798, 420336, 480618 }, 480617 },
	{ 90007, 59877, 59976, 100, { { { 490669 }, { 480174 }, { 400710 } } }, { { { 4529, 4528 }, { 300151, 300145 } } }, { 19466, 31504, 31785, 31599 }, 31672 },
};
/// Consumíveis: item, quantos, peso, a partir de que dificuldade.
struct s_uso { uint32 item; int32 n, peso, dif; };
inline constexpr s_uso USOS[] = { { 7621, 3, 20, 0 }, { 607, 5, 20, 0 }, { 6635, 1, 12, 0 }, { 9896, 2, 12, 0 }, { 9908, 2, 12, 0 }, { 9909, 2, 12, 0 }, { 11592, 3, 6, 0 }, { 55004, 2, 6, 0 }, { 59901, 1, 5, 1 }, { 55005, 1, 14, 1 }, { 12411, 2, 10, 1 }, { 59922, 1, 14, 2 }, { 6635, 5, 10, 2 } };
/// Provações: a classe, a Marca e as peças do Ferreiro (item, Marcas).
struct s_prova {
	int32 id;
	const char* classe;
	uint32 marca;
	std::vector<std::pair<uint32, int32>> pecas;
};
inline const std::vector<s_prova> PROVAS = {
	{ 91001, "Windhawk", 59890, { { 490609, 6 }, { 400116, 12 }, { 700042, 16 }, { 59894, 30 } } },
	{ 91002, "Sky Emperor", 59891, { { 59898, 6 }, { 400547, 12 }, { 540034, 16 }, { 59895, 30 } } },
	{ 91003, "Cardinal", 59892, { { 490610, 6 }, { 490525, 8 }, { 400118, 12 }, { 550041, 16 }, { 59896, 30 } } },
	{ 91004, "Arch Mage", 59893, { { 490608, 6 }, { 490502, 8 }, { 400094, 12 }, { 640024, 16 }, { 59897, 30 } } },
};

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_PREMIO_DADOS_HPP
