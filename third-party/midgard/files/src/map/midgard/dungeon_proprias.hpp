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
golpe=12,18,24
calor=15,20,25
etapa=ondas;n=3;mob=30906;qtd=12;vida=800,1500,2500;em=58.82,94.82,58.45,94.45;fala=Quem ousa pisar nas minhas cinzas?
etapa=chefe;ate=75;usa=brasa,golpe;fala=O trono ainda queima. Venha.
etapa=selos;prazo=45000,38000,32000;vida=30,20,12;m=30902@76.76,30903@87.64,30904@76.52,30905@65.64;fala=Meus guardiões não vão deixar você me tocar!
etapa=chefe;ate=50;usa=chuva,ajudantes,golpe,calor;fala=Então que tudo vire cinza!
etapa=escudo;prazo=20000;vida=60;segura=92.80.4;fala=Eclipse!
etapa=chefe;ate=0;usa=brasa,coroa,ajudantes,golpe,calor;fala=Vocês vão queimar comigo...
)" },
	{ 90002, R"(
nome=Frozen Requiem
mapa=dg_frost
entra=99,92
centro=99,109
nivel=250
chefe=30910
elem=gelo
vida=100000,165000,240000
reviver=3,3,1
tempo=900,1200,1500
reacao=2600,2100,1700
golpe=10,15,20
calor=10,14,18
fogo=85.109,113.109,99.123,99.95
ajudante=30913
ajudante_vida=350
ajuda_em=81.109,117.109,99.129,99.89
etapa=ondas;n=2;mob=30911;qtd=10;vida=900,1700,2800;em=84.118,114.118,84.100,114.100;fala=Quem traz calor para dentro do meu silêncio?
etapa=chefe;ate=75;usa=frio,linha,golpe;fala=Ajoelhe-se. O frio faz o resto.
etapa=selos;livre=1;acende=1;usa=frio;prazo=50000,44000,38000;vida=25,16,11;m=30912@87.121,30912@111.121,30912@87.97,30912@111.97;fala=Apaguem-se, todas as chamas!
etapa=chefe;ate=40;usa=frio,linha,ajudantes,golpe,calor;fala=Meus mortos ainda cantam. Escutem.
etapa=chefe;ate=0;usa=frio,linha,grade,golpe,calor;fala=Então que tudo pare. Até a última respiração.
)" },
	{ 90003, R"(
nome=Clockwork Verdict
mapa=dg_clock
entra=50,33
centro=50,50
nivel=250
chefe=30920
elem=tempo
parado=1
sala=42
relogio=13
vida=105000,170000,245000
reviver=3,3,1
tempo=900,1200,1500
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
etapa=ondas;n=3;mob=30921;qtd=8;vida=900,1700,2800;em=50.72,72.50,50.28,28.50;fala=Vocês chegaram atrasados. Todos chegam.
etapa=chefe;ate=70;usa=ponteiro,brasa,golpe;fala=Os ponteiros não esperam por ninguém.
etapa=salvos;n=3,4,5;tipo=horas;prazo=8500,7000,6000;some=0,1,1;pct=90;fala=O tribunal está reunido. Digam-me: que horas são?
etapa=chefe;ate=35;usa=ponteiro,grade,golpe,calor;fala=Protesto negado.
etapa=chefe;ate=0;usa=ponteiro,salvos,brasa,golpe,calor;tipo=horas;prazo=8500,7000,6000;some=0,1,1;pct=90;fala=A sentença é a mesma para todos: o fim do tempo.
)" },
	{ 90004, R"(
nome=Dawn and Dusk
mapa=dg_twins
entra=49,36
centro=49,50
nivel=250
chefe=30930
chefe2=30931
elem=luz
sala=44
vida=110000,180000,260000
reviver=3,3,1
tempo=900,1200,1500
reacao=2600,2100,1700
golpe=7,10,13
calor=12,16,20
etapa=ondas;n=2;mob=30932;mob2=30933;qtd=10;vida=900,1700,2800;em=36.58,62.58,36.42,62.42;fala=Irmã, temos visitas. Que o dia e a noite os recebam.
etapa=chefe;ate=70;usa=brasa,golpe;fala=O que fere uma, a outra carrega.
etapa=ondas;n=2;mob=30932;mob2=30933;qtd=14;vida=1100,2100,3400;em=36.58,62.58,36.42,62.42;fala=Guardas do céu, de pé!
etapa=chefe;ate=35;usa=polar,linha,golpe;fala=Escolham um lado. Ou nós escolhemos por vocês.
etapa=chefe;ate=0;usa=polar,bomba,linha,golpe,calor;fala=Se uma cair, a outra a levanta. Sempre foi assim.
)" },
	{ 90005, R"(
nome=Heart of the Grove
mapa=dg_grove
entra=100,90
centro=100,106
nivel=250
chefe=30940
elem=fogo
sala=30
vida=110000,175000,250000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=12,17,22
calor=12,16,20
coracao=30943@100.98
coracao_vida=12,10,8
coracao_fim=A flor queimou.
ajudante=30942
ajudante_vida=300
ajuda_em=100.150,150.98,100.46,50.98
etapa=defender;n=3,3,4;mob=30941;mob2=30942;qtd=8;vida=350,600,900;em=100.150,150.98,100.46,50.98;cada=16000,14000,13000;usa=brasa;fala=Queimem tudo. Comecem pela flor.
etapa=chefe;ate=60;usa=partilha,ajudantes,golpe;fala=Então o bosque tem guardiões. Melhor assim.
etapa=defender;n=3,4,4;mob=30941;mob2=30942;qtd=12;vida=350,600,900;em=100.150,150.98,100.46,50.98;cada=17000,15000,13500;usa=brasa;fala=Quatro pontes, quatro fogueiras. Avancem!
etapa=chefe;ate=0;usa=partilha,bomba,ajudantes,golpe,calor;fala=Se eu cair, caio em cima dela!
)" },
	{ 90006, R"(
nome=Bone Gambit
mapa=dg_chess
entra=69,56
centro=69,70
nivel=250
chefe=30950
elem=trevas
tab=52,52,6,6
vida=100000,165000,240000
reviver=3,3,1
tempo=900,1200,1500
reacao=2700,2200,1800
golpe=10,15,20
calor=12,16,20
etapa=defender;n=3;mob=30951;qtd=6;vida=1100,2000,3300;em=55.85,61.85,67.85,73.85,79.85,85.85;para=55.54,61.54,67.54,73.54,79.54,85.54;chega=35,45,55;cada=14000,12000,11000;fala=Peões na frente. É assim que toda guerra começa.
etapa=chefe;ate=70;usa=xadrez,golpe;fala=Minha vez.
etapa=selos;livre=1;usa=xadrez;prazo=50000,44000,38000;vida=22,14,10;m=30952@55.55,30952@84.55,30952@55.84,30952@84.84;fala=Torres, protejam a sua rainha.
etapa=chefe;ate=40;usa=xadrez,golpe,calor;fala=Você joga como quem já perdeu.
etapa=salvos;n=3,4,4;tipo=casas;ilhas=5,4,3;prazo=7500,6500,5500;some=0,2800,2000;pct=90;fala=Xeque.
etapa=chefe;ate=0;usa=xadrez,salvos,golpe,calor;tipo=casas;ilhas=5,4,3;prazo=7500,6500,5500;some=0,2800,2000;pct=90;fala=Uma rainha não se rende. Ela derruba o tabuleiro.
)" },
	{ 90007, R"(
nome=The Drowned Core
mapa=dg_core
entra=62,250
centro=149,57
nivel=250
chefe=30960
elem=mar
vida=100000,165000,240000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=11,16,21
calor=12,16,20
etapa=fuga;ate=149.57;portoes=27.196.9,75.150.7,149.89.15;mob=30961;mob2=30962;qtd=6,7,8;vida=900,1700,2700;folga=11000,9500,8000;passo=1500,1300,1150;largura=11;fala=Ouviram? É o mar. Ele veio buscar vocês.
etapa=chefe;ate=60;usa=puxao,brasa,golpe;fala=Fiquem. Lá embaixo é tão quieto.
etapa=salvos;n=3,4,5;tipo=ilhas;ilhas=3,2,2;raio=3;em=137.65,149.67,162.65,137.52,162.52,149.48,149.38;prazo=8500,7200,6200;some=0;pct=90;fala=Subam nas pedras. Vai durar pouco.
etapa=chefe;ate=0;usa=puxao,salvos,linha,golpe,calor;tipo=ilhas;ilhas=3,2,2;raio=3;em=137.65,149.67,162.65,137.52,162.52,149.48;prazo=8500,7200,6200;some=0;pct=90;fala=Minha canção só termina quando a sua respiração termina.
)" },
	// Provações (#1533): solo, de uma classe só. Toda lista de cinco números é por grau, de I a V.
	{ 91001, R"(
nome=The Endless Hunt
classe=Windhawk
mapa=dg_frost
entra=99,92
centro=99,109
nivel=250
chefe=30970
elem=gelo
vida=500,2000,8000,30000,110000
reviver=1,1,1,0,0
tempo=720,720,840,960,1200
reacao=2600,2400,2200,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
etapa=ondas;n=2;mob=30976;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=84.118,114.118,84.100,114.100;fala=Você corre atrás da lua. Eu também.
etapa=chefe;ate=60;usa=salta,aura,golpe;fala=Mais perto. Se conseguir.
etapa=chefe;ate=0;usa=salta,aura,linha,golpe;fala=Nenhuma flecha volta. Eu volto.
)" },
	{ 91002, R"(
nome=Path of the Heavens
classe=Sky Emperor
mapa=dg_twins
entra=49,36
centro=49,50
nivel=250
chefe=30971
elem=luz
sala=44
astros=41.46,57.46,49.58
vida=500,2000,8000,30000,110000
reviver=1,1,1,0,0
tempo=720,720,840,960,1200
reacao=2600,2400,2200,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
etapa=ondas;n=2;mob=30977;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=36.58,62.58,36.42,62.42;fala=O céu não se conquista. Segue-se.
etapa=chefe;ate=55;usa=astros,golpe;fala=Um astro de cada vez. Só ele responde a você.
etapa=chefe;ate=0;usa=astros,brasa,golpe,calor;fala=E quando todos se apagarem?
)" },
	{ 91003, R"(
nome=Vigil of the Faithful
classe=Cardinal
mapa=dg_grove
entra=100,90
centro=100,106
nivel=250
chefe=30972
elem=trevas
sala=30
vida=300,1000,3000,9000,30000
reviver=1,1,1,0,0
tempo=900,900,1020,1200,1500
reacao=2600,2400,2200,2000,1700
golpe=6,8,11,14,18
calor=6,8,10,13,17
coracao=30973@100.98
coracao_vida=10,10,10,10,10
coracao_cura=8000,9000,10000,11000,12000
coracao_fim=O peregrino não chegou ao fim da noite.
ajudante=30974
ajudante_vida=3,8,20,45,100
ajuda_em=100.150,150.98,100.46,50.98
etapa=defender;n=2,2,3,3,3;mob=30974;qtd=4,4,5,5,6;vida=3,8,20,45,100;em=100.150,150.98,100.46,50.98;cada=22000,21000,20000,19000,18000;fala=Deixe-o. Ninguém reza por quem já está perdido.
etapa=chefe;ate=50;usa=ajudantes,brasa,golpe;fala=A vela dele está no fim. Quer ver?
etapa=chefe;ate=0;usa=ajudantes,brasa,golpe,calor;fala=Então fique acordado comigo, a noite inteira.
)" },
	{ 91004, R"(
nome=Library of Elements
classe=Arch Mage
mapa=dg_clock
entra=50,33
centro=50,50
nivel=250
chefe=30975
elem=tempo
sala=42
vida=500,2000,8000,30000,110000
reviver=1,1,1,0,0
tempo=720,720,840,960,1200
reacao=2600,2400,2200,2000,1700
golpe=5,7,10,13,17
calor=6,8,11,15,20
etapa=ondas;n=2;mob=30978;qtd=5,6,7,8,10;vida=4,15,60,200,700;em=50.72,72.50,50.28,28.50;fala=Silêncio na biblioteca.
etapa=chefe;ate=55;usa=elementos,brasa,golpe;fala=Cada página é um elemento. Você leu a certa?
etapa=chefe;ate=0;usa=elementos,linha,golpe,calor;fala=O último capítulo é sempre em branco.
)" },
};

}  // namespace midgard
