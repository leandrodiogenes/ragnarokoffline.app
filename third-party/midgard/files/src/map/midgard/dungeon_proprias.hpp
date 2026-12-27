// As dungeons próprias, no formato do dungeon_motor.hpp. Guia de cada uma: ragnarokoffline.app/patches/dungeons/DungeonNossas.js (mesmas etapas, mesma ordem;
// scripts/midgard/test-dungeons.mjs confere). Monstros: patches/dungeons/server/db/mob_db_nativo.yml. Mapas: patches/mapas/.
#pragma once

#include <common/cbasetypes.hpp>

namespace midgard {

struct s_dungeon_propria { int32 id; const char* texto; };
constexpr s_dungeon_propria DUNGEON_PROPRIAS[] = {
	{ 90001, R"(
nome=Ashen Throne
mapa=demonspace
entra=76,53
centro=76,64
nivel=250
chefe=30901
vida=110000,180000,260000
reviver=3,3,1
tempo=900,1200,1500
reacao=2600,2000,1600
etapa=ondas;n=3;mob=30906;qtd=12;vida=800,1500,2500;em=58.82,94.82,58.45,94.45;fala=Quem ousa pisar nas minhas cinzas?
etapa=chefe;ate=75;usa=brasa;fala=O trono ainda queima. Venha.
etapa=selos;prazo=45000,38000,32000;vida=12;m=30902@76.76,30903@87.64,30904@76.52,30905@65.64;fala=Meus guardiões não vão deixar você me tocar!
etapa=chefe;ate=50;usa=chuva,ajudantes;fala=Então que tudo vire cinza!
etapa=escudo;prazo=20000;vida=60;segura=92.80.4;fala=Eclipse!
etapa=chefe;ate=0;usa=brasa,coroa,ajudantes;fala=Vocês vão queimar comigo...
)" },
};

}  // namespace midgard
