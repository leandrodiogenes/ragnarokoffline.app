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
ab_mais=110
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
	// As dez de 29/12 (#1648 a #1657): cada uma com uma mecânica que as outras não têm.
	// As dez de 29/12 (#1651 a #1660): cada uma com uma mecânica que as outras não têm.
	{ 90008, R"(
nome=The Last Lantern
mapa=dg_lantern
entra=105,36
centro=106,98
nivel=250
chefe=30800
lanterna=30801
luz=7
elem=trevas
sala=22
vida=105000,170000,245000
reviver=3,3,1
tempo=1080,1380,1680
ab_mais=50
reacao=2600,2100,1700
golpe=10,15,20
calor=11,15,19
ajudante=30803
ajudante_vida=350
ajuda_em=106.81,106.116,87.98,125.98
etapa=escolta;por=105.54,62.54,62.98,97.98;mob=30802;mob2=30803;qtd=4,5,6;vida=700,1300,2100;cada=15000,13000,11000;fala=Eu carrego a luz. Vocês me carregam até o fim, está bem?
etapa=chefe;ate=65;usa=luz,brasa,golpe;fala=Apague isso. Os meus olhos já se acostumaram.
etapa=selos;livre=1;usa=luz;prazo=55000,48000,42000;vida=20,14,10;m=30804@97.107,30804@115.107,30804@97.90,30804@115.90;fala=Sombras, fechem os cantos. A luz não passa de hoje.
etapa=chefe;ate=30;usa=luz,linha,ajudantes,golpe,calor;fala=Toda chama que se apagou veio morar comigo.
etapa=chefe;ate=0;usa=luz,bomba,linha,golpe,calor;fala=Uma lanterna contra a noite inteira? Que bonito. Que inútil.
)" },
	{ 90009, R"(
nome=Nine Masks
mapa=dg_nine
entra=39,34
centro=39,44
nivel=250
chefe=30810
elem=trevas
sala=20
placas=160.166,151.157,169.157,160.148,160.157
ajudante=30819
ajudante_vida=250
vida=115000,185000,265000
reviver=4,3,1
tempo=1080,1380,1680
reacao=2600,2100,1700
golpe=9,14,19
calor=11,15,19
etapa=chefe;novo=30810;sala=39.44;vida=70;ate=0;usa=aura,golpe;fala=A primeira máscara é a Fúria. Ela não sabe esperar.
etapa=chefe;novo=30811;sala=99.44;vida=75;ate=0;usa=linha,golpe;fala=A segunda é a Ganância. Tudo o que você tem já é meu.
etapa=chefe;novo=30812;sala=160.44;vida=75;ate=0;usa=ajudantes,brasa,golpe;fala=A terceira é a Paciência. A teia já está pronta.
etapa=chefe;novo=30813;sala=160.99;vida=85;ate=0;usa=investida,golpe;fala=A quarta é a Fome. Corra. Eu gosto quando correm.
etapa=chefe;novo=30814;sala=99.99;vida=80;ate=0;usa=polar,golpe;fala=A quinta é a Vaidade. Olhem para mim, cada um do seu lado.
etapa=chefe;novo=30815;sala=39.99;vida=85;ate=0;usa=copias,golpe;fala=A sexta é a Mentira. Um de nós cinco diz a verdade.
etapa=chefe;novo=30816;sala=39.157;vida=80;ate=0;usa=partilha,brasa,golpe;fala=A sétima é o Luto. Dividam a dor, ou ela escolhe um.
etapa=chefe;novo=30817;sala=99.157;vida=80;ate=0;usa=puxao,golpe,calor;fala=A oitava é a Preguiça. Venham... mais perto... descansem.
etapa=chefe;novo=30818;sala=160.157;vida=370;ate=50;usa=sequencia,brasa,golpe;fala=A nona não tem nome. Adivinhe quem está por baixo.
etapa=chefe;ate=0;usa=sequencia,partilha,linha,golpe,calor;fala=Tire a minha, e verá o seu próprio rosto.
)" },
	{ 90010, R"(
nome=The Hollow Vein
mapa=dg_vein
entra=124,21
centro=124,36
nivel=250
chefe=30820
elem=terra
sala=22
minerio=109.50,139.50,139.20,109.19,124.53,107.36,141.36
forja=124.27
couraca=2,2,3
vida=105000,170000,245000
reviver=3,3,1
tempo=1080,1380,1680
ab_mais=80
reacao=2600,2100,1700
golpe=11,16,21
calor=11,15,19
etapa=ondas;n=2;mob=30821;mob2=30822;qtd=10;vida=900,1700,2800;em=112.50,138.49,110.21,138.21;fala=Eles cavaram até achar o coração. O coração cavou de volta.
etapa=entrega;n=5,6,8;mob=30821;mob2=30822;qtd=5,6,7;vida=600,1100,1800;cada=16000,14000,12000;em=112.50,138.49,110.21,138.21;fala=Larguem isso. Esse minério ainda é meu osso.
etapa=chefe;ate=60;usa=couraca,brasa,golpe;fala=Minha casca é a montanha inteira.
etapa=entrega;n=6,8,10;mob=30822;mob2=30821;qtd=6,7,8;vida=650,1200,2000;cada=15000,13000,11000;em=112.50,138.49,110.21,138.21;fala=Mais fundo. Tragam mais. Vamos ver quem cansa primeiro.
etapa=chefe;ate=0;usa=couraca,linha,golpe,calor;fala=Se a mina fechar, fecha com todos dentro.
)" },
	{ 90011, R"(
nome=Vigil of Storms
mapa=dg_storm
entra=99,86
centro=99,104
nivel=250
chefe=30830
elem=vento
sala=28
pararaio=85.116,113.116,85.92,113.92
vida=100000,165000,240000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
ajudante=30832
ajudante_vida=350
ajuda_em=80.104,118.104,99.123
etapa=ondas;n=2;mob=30831;mob2=30832;qtd=10;vida=900,1700,2800;em=84.116,114.116,84.92,114.92;fala=Contem os segundos entre a luz e o trovão. Estão acabando.
etapa=chefe;ate=70;usa=raio,brasa,golpe;fala=Eu era um homem até o céu me escolher.
etapa=raios;fala=Subam as hastes, então. Vamos ver quantos raios vocês aguentam.
etapa=chefe;ate=35;usa=raio,linha,ajudantes,golpe,calor;fala=O trovão tem fome de quem fica parado.
etapa=chefe;ate=0;usa=raio,grade,linha,golpe,calor;fala=Quando a tempestade acaba, só sobra o silêncio. E eu.
)" },
	{ 90012, R"(
nome=The Final Act
mapa=dg_stage
entra=50,34
centro=50,50
nivel=250
chefe=30840
elem=trevas
sala=23
placas=42.58,58.58,42.42,58.42,50.60,50.40
vida=105000,170000,245000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
etapa=ondas;n=3;mob=30841;mob2=30842;qtd=8;vida=900,1700,2800;em=34.66,66.66,34.34,66.34;fala=Senhoras e senhores, o elenco chegou! E nem ensaiou.
etapa=chefe;ate=70;usa=sequencia,brasa,golpe;fala=Primeiro ato: a marcação. Pisem onde a luz pisou, na mesma ordem.
etapa=salvos;n=3,4,5;tipo=ilhas;ilhas=2,2,1;raio=3;em=36.64,64.64,36.36,64.36,50.62,50.38;prazo=7000,6000,5200;some=0,2500,1800;pct=85;fala=Segundo ato: os holofotes. Quem ficar no escuro sai de cena.
etapa=chefe;ate=35;usa=sequencia,partilha,golpe,calor;fala=Terceiro ato: a tragédia. Sempre a preferida do público.
etapa=chefe;ate=0;usa=sequencia,grade,bomba,golpe,calor;fala=Último ato. Cortem os meus fios. Por favor.
)" },
	{ 90013, R"(
nome=Edge of the Fallen Star
mapa=dg_star
entra=99,72
centro=99,92
nivel=250
chefe=30850
elem=fogo
sala=50
vida=110000,180000,260000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=11,16,21
calor=12,16,20
etapa=ondas;n=2;mob=30851;mob2=30852;qtd=12;vida=900,1700,2800;em=70.115,128.115,78.68,125.66;fala=Um pedaço do céu caiu aqui. Eu vim dentro.
etapa=chefe;ate=70;chao=34;usa=chuva,golpe;fala=O chão é emprestado. Estou cobrando.
etapa=ondas;chao=34;n=2;mob=30852;mob2=30851;qtd=12;vida=1000,1900,3100;em=80.98,118.88,99.110,99.74;fala=Venham, sombras. Sobrou pouco lugar, apertem-se.
etapa=chefe;ate=35;chao=24;usa=puxao,chuva,golpe,calor;fala=Mais uma volta, e a beira chega mais perto.
etapa=chefe;ate=0;chao=17;encolhe=20000,16000,13000;usa=puxao,brasa,linha,golpe,calor;fala=Quando não houver mais chão, só um de nós vai flutuar.
)" },
	{ 90014, R"(
nome=The Unspent Hour
mapa=dg_sand
entra=150,136
centro=150,151
nivel=250
chefe=30860
elem=tempo
sala=29
ampulheta=136.151,164.151,150.165,150.137
relogio_mob=30863
relogio_vida=9,10,11
vida=100000,165000,240000
reviver=3,3,1
tempo=1080,1380,1680
ab_mais=50
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
etapa=ondas;n=2;mob=30861;mob2=30862;qtd=10;vida=900,1700,2800;em=136.164,164.164,136.138,164.138;fala=Vocês já me venceram ontem. Eu guardei esse dia comigo.
etapa=chefe;ate=70;usa=ampulheta,brasa,golpe;fala=Vire a ampulheta, e a minha ferida nunca aconteceu.
etapa=salvos;n=3,4,5;tipo=ilhas;ilhas=3,2,2;raio=3;em=138.160,162.160,138.142,162.142,150.151,150.166;prazo=8000,6800,5800;some=0;pct=90;fala=A areia sobe. Achem uma hora firme para pisar.
etapa=chefe;ate=35;usa=ampulheta,linha,golpe,calor;fala=Eu tenho todas as horas que os outros jogaram fora.
etapa=chefe;ate=0;usa=ampulheta,ponteiro,brasa,golpe,calor;fala=Mais um grão. Só mais um. Sempre há mais um.
)" },
	{ 90015, R"(
nome=The Ember Front
mapa=dg_ember
entra=104,32
centro=80,81
nivel=250
chefe=30870
elem=fogo
sala=24
vida=105000,170000,245000
reviver=4,3,1
tempo=1200,1500,1800
ab_mais=200
reacao=2600,2100,1700
golpe=11,16,21
calor=11,15,19
ajudante=30872
ajudante_vida=350
ajuda_em=80.103,80.59
etapa=dominar;em=98.42,80.81,63.118;de=82.56,80.102,54.104;raio=5;precisa=12000,14000,17000;mob=30871;mob2=30872;qtd=5,6,7;vida=750,1400,2300;cada=14000,12500,11000;fala=Três estandartes, e nenhum é seu. Tente fincar um.
etapa=chefe;ate=60;usa=brasa,ajudantes,golpe;fala=Tiraram a minha coroa. Ninguém tirou a minha espada.
etapa=dominar;em=80.72,80.90;de=80.98,80.62;raio=5;precisa=10000,12000,15000;mob=30872;mob2=30871;qtd=6,7,8;vida=750,1400,2300;cada=13000,11500,10000;fala=Homens! Retomem a praça!
etapa=chefe;ate=0;usa=partilha,linha,ajudantes,golpe,calor;fala=Um rei sem reino ainda morre de pé.
)" },
	{ 90016, R"(
nome=The Ferryman's Toll
mapa=dg_ferry
entra=50,35
centro=50,45
nivel=250
chefe=30880
elem=mar
sala=21
vida=100000,165000,240000
reviver=3,3,1
tempo=960,1260,1560
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
etapa=ondas;n=3;mob=30881;mob2=30882;qtd=8;vida=900,1700,2800;em=36.63,63.63,36.36,63.36;fala=Todos a bordo. A passagem se paga na chegada.
etapa=chefe;ate=70;usa=muralha,golpe;fala=Ondas deste tamanho têm sempre um vão. Achem.
etapa=salvos;n=3,4,5;tipo=ilhas;ilhas=3,2,2;raio=3;em=37.37,62.37,37.62,62.62,50.61,37.50,62.50;prazo=7500,6500,5600;some=0;pct=90;fala=O barco vai adernar. Segurem-se no que for firme.
etapa=chefe;ate=35;usa=muralha,bomba,golpe,calor;fala=Uma moeda por alma. Vocês me devem muitas.
etapa=chefe;ate=0;usa=muralha,puxao,linha,golpe,calor;fala=Ninguém volta da outra margem. Nem eu voltei.
)" },
	{ 90017, R"(
nome=The Fourfold Crown
mapa=dg_prism
entra=105,280
centro=105,293
nivel=250
chefe=30890
elem=luz
sala=22
terreno=188.203,210.203,199.211,199.196
vida=120000,190000,270000
reviver=4,3,1
tempo=1080,1380,1680
reacao=2600,2100,1700
golpe=10,15,20
calor=12,16,20
etapa=chefe;novo=30890;sala=105.293;vida=130;ate=0;usa=chuva,golpe;fala=Primeira joia: a que queima. Pyrra a usa no peito.
etapa=chefe;novo=30891;sala=257.265;vida=130;ate=0;usa=puxao,golpe;fala=Segunda joia: a que afoga. Marea não a empresta.
etapa=chefe;novo=30892;sala=286.113;vida=130;ate=0;usa=linha,golpe;fala=Terceira joia: a que corta. Zefira a perdeu no próprio vento.
etapa=chefe;novo=30893;sala=106.109;vida=130;ate=0;usa=bomba,brasa,golpe;fala=Quarta joia: a que apodrece. Terragon já não a sente.
etapa=chefe;novo=30894;sala=199.203;vida=480;ate=50;usa=terreno,brasa,golpe;fala=Quatro joias, uma coroa, uma cabeça só. A minha.
etapa=chefe;ate=0;usa=terreno,partilha,linha,golpe,calor;fala=Escolham um elemento para morrer. Eu tenho todos.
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
vida=200,800,3000,9000,30000
reviver=1,1,1,0,0
tempo=900,900,1020,1200,1500
reacao=2600,2400,2200,2000,1700
golpe=6,8,11,14,18
calor=6,8,10,13,17
coracao=30973@100.98
coracao_vida=24,18,15,14,14
coracao_cura=8000,9000,10000,11000,12000
coracao_fim=O peregrino não chegou ao fim da noite.
ajudante=30974
ajudante_vida=3,7,16,32,60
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
	// As 14 Provações de 29/12 (#1572 a #1575).
	{ 91005, R"(
nome=High Noon
classe=Night Watch
mapa=dg_ferry
entra=50,36
centro=50,45
nivel=250
chefe=30979
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=mar
sala=20
etapa=ondas;n=2;mob=30980;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=37.62,62.62,37.36,62.36;fala=Meio-dia no convés. Quem pisca, perde.
etapa=chefe;ate=60;usa=linha,golpe;fala=Dez passos, vire e atire.
etapa=salvos;n=3,3,4,4,5;tipo=ilhas;ilhas=2,2,1;raio=3;em=36.36,63.36,36.63,63.63,50.62;prazo=7500,6800,6000;some=0;pct=70;fala=Doze badaladas. Ache um mastro para se esconder.
etapa=selos;livre=1;usa=linha;prazo=45000,40000,35000;vida=30,24,18;m=30981@38.40,30981@62.40,30981@50.63;fala=Cartas na mesa: derrube os três antes de mim.
etapa=chefe;ate=0;usa=linha,salvos,golpe,calor;tipo=ilhas;ilhas=2,2,1;raio=3;em=36.36,63.36,36.63,63.63,50.62;prazo=7500,6800,6000;some=0;pct=70;fala=A última bala é sempre minha.
)" },
	{ 91006, R"(
nome=Moonlit Duel
classe=Shinkiro / Shiranui
mapa=dg_lantern
entra=106,87
centro=106,98
nivel=250
chefe=30982
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=4,5,7,9,12
calor=6,8,11,15,20
chefe2=30983
elem=luz
sala=20
etapa=ondas;n=2;mob=30984;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=97.108,115.108,97.89,115.89;fala=A lua não tem sombra. Nós somos a dela.
etapa=chefe;ate=50;usa=linha,golpe;fala=Um de nós sangra pelos dois.
etapa=chefe;ate=0;usa=linha,brasa,golpe;fala=Se cairmos, será no mesmo passo.
)" },
	{ 91007, R"(
nome=Garden of Hunger
classe=Biolo
mapa=dg_grove
entra=100,90
centro=100,104
nivel=250
chefe=30985
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2900,2700,2500,2300
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=vento
sala=30
ajudante=30986
ajudante_vida=3,8,20,55,130
ajuda_em=100.132,100.68
etapa=defender;n=2,2,3,3,3;mob=30986;qtd=4,4,5,5,6;vida=3,8,20,55,130;em=100.140,100.56;para=100.108,100.90;chega=22,26,30;cada=20000,18000,16000;fala=Semeie, e o jardim vem até você.
etapa=chefe;ate=50;usa=ajudantes,brasa,golpe;fala=Cada semente que volta para mim é uma ferida a menos.
etapa=chefe;ate=0;usa=ajudantes,brasa,golpe,calor;fala=Tudo aqui tem fome. Até o chão.
)" },
	{ 91008, R"(
nome=The Silent Choir
classe=Troubadour / Trouvere
mapa=dg_stage
entra=50,34
centro=50,50
nivel=250
chefe=30987
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=vento
sala=23
placas=42.58,58.58,42.42,58.42,50.60,50.40
etapa=ondas;n=2;mob=30988;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=34.66,66.66,34.34,66.34;fala=O coro calou quando você entrou. Cante por eles.
etapa=chefe;ate=55;usa=sequencia,golpe;fala=Escute o compasso. Depois, repita.
etapa=chefe;ate=0;usa=sequencia,linha,golpe,calor;fala=De novo. Do começo. Até não haver mais voz.
)" },
	{ 91009, R"(
nome=The Watcher's Eye
classe=Shadow Cross
mapa=dg_clock
entra=50,33
centro=50,50
nivel=250
chefe=30989
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=trevas
parado=1
sala=42
etapa=ondas;n=2;mob=30990;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=50.72,72.50,50.28,28.50;fala=Ele vê todos os lados. Menos o que já passou.
etapa=chefe;ate=60;usa=ponteiro,golpe;fala=Meu olhar nunca fecha.
etapa=escudo;prazo=22000;vida=60,50,40;segura=50.66.4;fala=Você chegou perto demais.
etapa=chefe;ate=0;usa=ponteiro,brasa,golpe,calor;fala=Olhe para mim uma última vez.
)" },
	{ 91010, R"(
nome=A Thousand Fists
classe=Inquisitor
mapa=demonspace
entra=76,53
centro=76,64
nivel=250
chefe=30991
vida=300,1100,4500,17000,65000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=terra
sala=26
etapa=ondas;n=2;mob=30992;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=58.82,94.82,58.45,94.45;fala=Mil golpes por penitência. Comece a contar.
etapa=chefe;ate=55;usa=perto,golpe;fala=De longe, nada do que você faz chega a mim.
etapa=selos;prazo=60000,50000,40000;vida=30,24,18;m=30993@76.76,30993@87.64,30993@65.64;fala=Três selos. Um punho para cada.
etapa=chefe;ate=0;usa=perto,brasa,golpe,calor;fala=Mais perto. Fique. Aguente.
)" },
	{ 91011, R"(
nome=The Last Charge
classe=Dragon Knight
mapa=dg_sand
entra=150,137
centro=150,151
nivel=250
chefe=30994
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=trevas
sala=28
etapa=ondas;n=2;mob=30995;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=136.164,164.164,136.138,164.138;fala=Dragões não desviam. Eles atravessam.
etapa=chefe;ate=55;usa=investida,golpe;fala=Fique na minha frente, se tiver coragem.
etapa=chefe;ate=0;usa=investida,brasa,golpe,calor;fala=Uma última corrida. Sem freio.
)" },
	{ 91012, R"(
nome=The Unbroken Gate
classe=Imperial Guard
mapa=dg_storm
entra=99,92
centro=99,110
nivel=250
chefe=30996
vida=300,1300,5500,20000,75000
reviver=2,1,1,0,0
tempo=900,900,1020,1200,1500
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=gelo
sala=28
coracao=30998@99.84
coracao_vida=32,24,16,12,10
coracao_fim=O portão caiu.
ajudante=30997
ajudante_vida=3,8,25,80,260
ajuda_em=79.104,119.104
etapa=defender;n=2,2,3,3,3;mob=30997;qtd=4,4,5,5,6;vida=3,8,25,80,260;em=79.104,119.104,99.124;cada=22000,21000,20000,19000,18000;fala=Já derrubei cem portões. Este range igual.
etapa=chefe;ate=50;usa=cobrir,golpe;fala=Saia da frente do portão, sentinela.
etapa=chefe;ate=0;usa=cobrir,ajudantes,golpe,calor;fala=Então os dois caem juntos: você e ele.
)" },
	{ 91013, R"(
nome=Scrap Colossus
classe=Meister
mapa=dg_vein
entra=124,22
centro=124,36
nivel=250
chefe=30963
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=fogo
sala=22
etapa=ondas;n=2;mob=30967;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=109.50,139.50,109.21,139.21;fala=SISTEMA LIGADO. INTRUSO NA OFICINA.
etapa=selos;livre=1;liga=linha,brasa,calor;usa=linha,brasa,calor;prazo=100000,95000,90000;vida=60,55,40;m=30964@113.42,30965@135.42,30966@124.24;fala=TRÊS MÓDULOS ATIVOS. DESMONTE É PROIBIDO.
etapa=chefe;ate=45;usa=brasa,golpe;fala=MÓDULOS PERDIDOS. MODO DE REPARO.
etapa=selos;livre=1;liga=linha,chuva,calor;usa=linha,chuva,calor;prazo=100000,95000,90000;vida=60,50,38;m=30964@113.42,30965@135.42,30966@124.24;fala=PEÇAS REPOSTAS. POTÊNCIA MÁXIMA.
etapa=chefe;ate=0;usa=linha,brasa,golpe,calor;fala=ERRO. ERRO. NÃO DESLIGUE.
)" },
	{ 91014, R"(
nome=House of Masks
classe=Abyss Chaser
mapa=dg_nine
entra=99,88
centro=99,99
nivel=250
chefe=30968
vida=300,1100,4500,17000,65000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=trevas
sala=20
etapa=ondas;n=2;mob=30969;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=88.110,110.110,88.88,110.88;fala=Entre. Escolha um rosto. Todos são meus.
etapa=chefe;ate=50;usa=copias,golpe;fala=Cinco de mim, um de verdade. Preste atenção.
etapa=chefe;ate=0;usa=copias,brasa,golpe,calor;fala=Você tem certeza de que é você?
)" },
	{ 91015, R"(
nome=Domain of the Four
classe=Elemental Master
mapa=dg_star
entra=99,74
centro=99,92
nivel=250
chefe=30953
vida=300,1100,4500,17000,65000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=terra
sala=40
terreno=82.92,116.92,99.108,99.76
etapa=ondas;n=2;mob=30954;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=76.106,120.108,84.72,114.70;fala=Quatro terras, quatro senhores. Todas são minhas.
etapa=chefe;ate=50;usa=terreno,golpe;fala=Pise onde eu piso, e talvez me alcance.
etapa=chefe;ate=0;usa=terreno,brasa,golpe,calor;fala=A terra troca de dono. Eu não.
)" },
	{ 91016, R"(
nome=The Hundred Souls
classe=Soul Ascetic
mapa=dg_lantern
entra=106,87
centro=106,98
nivel=250
chefe=30955
vida=150,700,3000,14000,55000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=trevas
sala=20
ajudante=30956
ajudante_vida=1,5,16,45,100
ajuda_em=95.108,117.108,95.88,117.88
etapa=ondas;n=2;mob=30956;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=97.108,115.108,97.89,115.89;fala=Elas me seguem porque ninguém mais as chamou.
etapa=chefe;ate=50;usa=ajudantes,almas,golpe;fala=Cada uma que você solta, eu chamo de volta.
etapa=chefe;ate=0;usa=ajudantes,almas,brasa,golpe,calor;fala=Cem almas. Falta a sua.
)" },
	{ 91017, R"(
nome=Three Old Spirits
classe=Spirit Handler
mapa=dg_grove
entra=100,90
centro=100,104
nivel=250
chefe=30957
vida=500,2000,8000,30000,110000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=vento
sala=30
astros=91.98,109.98,100.110
etapa=ondas;n=2;mob=30944;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=100.140,140.98,100.56,60.98;fala=Pequeno amigo, os velhos acordaram de mau humor.
etapa=chefe;novo=30957;vida=300;ate=0;usa=astros,golpe;fala=A montanha não desce. Suba você.
etapa=chefe;novo=30958;vida=300;ate=0;usa=astros,brasa,golpe;fala=O mar sobe devagar, e nunca pede licença.
etapa=chefe;novo=30959;vida=400;ate=0;usa=astros,linha,golpe,calor;fala=Tudo volta para mim. Raiz, osso e fogo.
)" },
	{ 91018, R"(
nome=The Impossible Exam
classe=Hyper Novice
mapa=dg_clock
entra=50,33
centro=50,50
nivel=250
chefe=30945
vida=300,1100,4500,17000,65000
reviver=2,1,1,0,0
tempo=720,720,840,960,1200
reacao=3200,2700,2300,2000,1700
golpe=6,8,11,15,20
calor=6,8,11,15,20
elem=tempo
sala=42
relogio=13
placas=50.59,59.50,50.41,41.50,57.57
etapa=ondas;n=1;mob=30946;qtd=4,5,6,7,8;vida=5,20,70,250,900;em=50.72,72.50,50.28,28.50;fala=Primeira questão. Quem você pensa que é?
etapa=salvos;n=2,2,3,3,4;tipo=horas;prazo=8500,7500,6500;some=0,1,1;pct=70;fala=Segunda questão. Que horas são?
etapa=selos;livre=1;prazo=70000,60000,50000;vida=30,26,22;m=30947@42.58,30947@58.58,30947@42.42,30947@58.42;fala=Terceira questão. Quatro respostas, todas trancadas.
etapa=chefe;ate=50;usa=ponteiro,golpe;fala=Quarta questão. Acompanhe o raciocínio.
etapa=chefe;ate=0;usa=sequencia,brasa,golpe,calor;fala=Última questão. Repita tudo o que aprendeu.
)" },
};

}  // namespace midgard
