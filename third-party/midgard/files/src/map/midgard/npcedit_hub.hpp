// Midgard -- os NPCs do arpg_hub levados para o Editor de NPCs (#1506): o que cada um faz e os outros lugares dele pelo mundo.
// Só serve de semente: na primeira subida viram NPCs comuns do editor (npcedit_hub, no npcedit.cpp). Depois disso, mudar aqui não muda nada no jogo.
// Substituem os do mod arpg-equipments e as cópias do standart-npc (desligadas em Settings → Mods → standart-npc, chave npc_off).
// Recuo com espaços: a janela do editor troca tab por espaço ao salvar.
#pragma once

#include <common/cbasetypes.hpp>

namespace midgard::hub {

struct s_lugar { const char* map; int32 x, y, dir; };

/// Cura e bênçãos de 30 minutos, sem conversa. O Campo de Treino e o preparo do Auto Caça também usam este script.
/// O começo do script do Master Buffer até 2026-12-28: atendia o mapa inteiro, e com os moradores do lounge (#1598) isso pegava todo mundo.
/// O `buffer_grupo` do npcedit.cpp troca este trecho pelo novo no NPC que já existe, sem mexer no resto do script.
constexpr const char* BUFFER_ANTES = "// No arpg_hub ele atende todos os personagens do mapa, inclusive os membros do grupo. Fora dali, só quem clicou.\n"
	"if (strcharinfo(3) == \"arpg_hub\") {\n"
	"  dispbottom \"Master Buffer: cura e buffs para os \" + getmapusers(\"arpg_hub\") + \" personagens do mapa.\";\n"
	"  addrid(1, 1);\n"
	"}\n";
constexpr const char* BUFFER_COMECO = "// No arpg_hub ele atende você e os membros do seu grupo que estão no mapa. Fora dali, só quem clicou.\n"
	"if (strcharinfo(3) == \"arpg_hub\") {\n"
	"  dispbottom \"Master Buffer: cura e buffs para você e o seu grupo.\";\n"
	"  $@buffer_quem = getcharid(0);\n"
	"  addrid(1, 1);\n"
	"  if (!grupochar($@buffer_quem)) end; // morador do lounge, ou de outro grupo\n"
	"}\n";
constexpr const char* BUFFER = R"NPC(.@ms = 1800000; // duração: 30 minutos

specialeffect2 EF_BLESSING; sc_start SC_BLESSING,.@ms,10;
specialeffect2 EF_INCAGILITY; sc_start SC_INCREASEAGI,.@ms,10;
specialeffect2 EF_ASSUMPTIO; sc_start SC_ASSUMPTIO,.@ms,5;
specialeffect2 EF_KYRIE; sc_start SC_KYRIE,.@ms,10;
specialeffect2 EF_MAGNIFICAT; sc_start SC_MAGNIFICAT,.@ms,5;
specialeffect2 EF_POEMBRAGI; sc_start4 SC_POEMBRAGI,.@ms,10,BA_POEMBRAGI,0,0;
specialeffect2 EF_SPEEDUP; sc_start SC_SpeedUp1,.@ms,1000;
specialeffect2 EF_IMPOSITIO; sc_start SC_IMPOSITIO,.@ms,5;
specialeffect2 EF_GLORIA; sc_start SC_GLORIA,.@ms,5;
specialeffect2 EF_ANGELUS; sc_start SC_ANGELUS,.@ms,10;
specialeffect2 EF_SUFFRAGIUM; sc_start SC_SUFFRAGIUM,.@ms,3;
specialeffect2 EF_PROVIDENCE; sc_start SC_PROVIDENCE,.@ms,5;
specialeffect2 EF_WEAPONPERFECT; sc_start SC_WEAPONPERFECTION,.@ms,10;
specialeffect2 EF_OVERTHRUST; sc_start SC_OVERTHRUST,.@ms,5;
sc_start SC_RENOVATIO,.@ms,4;
sc_start SC_EXPIATIO,.@ms,5;
sc_start SC_SECRAMENT,.@ms,5;

// Soul Link da classe de quem recebe
switch (BaseJob) {
  case Job_Swordman:
  case Job_Mage:
  case Job_Acolyte:
  case Job_Merchant:
  case Job_Archer:
  case Job_Thief: if (eaclass()&EAJL_UPPER) .@link = 494; break;
  case Job_Knight: .@link = 452; break;
  case Job_Priest: .@link = 454; break;
  case Job_Wizard: .@link = 453; break;
  case Job_Blacksmith: .@link = 458; break;
  case Job_Hunter: .@link = 460; break;
  case Job_Assassin: .@link = 457; break;
  case Job_Crusader: .@link = 450; break;
  case Job_Monk: .@link = 447; break;
  case Job_Sage: .@link = 449; break;
  case Job_Rogue: .@link = 456; break;
  case Job_Alchemist: .@link = 445; break;
  case Job_Bard:
  case Job_Dancer: .@link = 455; break;
  case Job_Star_Gladiator: .@link = 448; break;
  case Job_Soul_Linker: .@link = 461; break;
  case Job_Super_Novice: .@link = 451; break;
}
if (.@link) sc_start4 SC_SPIRIT,.@ms,5,.@link,0,0;
sc_start SC_KAUPE,.@ms,3;
sc_start SC_KAIZEL,.@ms,7;

// a cura fica por último, depois do que aumenta o HP máximo
specialeffect2 EF_HEAL2;
percentheal 100,100;
dispbottom "HP e SP cheios, com os buffs por 30 minutos.";)NPC";

constexpr const char* RESET = R"NPC(// preço de zerar: skills, status, os dois
setarray .@preco, 5000, 5000, 9000;

mes "[Reset Girl]";
mes "Posso zerar seus pontos:";
mes "Skills: " + replacestr(callfunc("F_InsertComma", .@preco[0]), ",", ".") + " zeny";
mes "Status: " + replacestr(callfunc("F_InsertComma", .@preco[1]), ",", ".") + " zeny";
mes "Os dois: " + replacestr(callfunc("F_InsertComma", .@preco[2]), ",", ".") + " zeny";
next;
.@i = select("Zerar as skills", "Zerar os status", "Zerar os dois", "Cancelar");
if (.@i == 4) close;
mes "[Reset Girl]";
if (Zeny < .@preco[.@i-1]) {
  mes "Você não tem zeny suficiente.";
  close;
}
Zeny -= .@preco[.@i-1];
if (.@i&1) { sc_end_class; ResetSkill; }
if (.@i&2) ResetStatus;
mes "Pronto!";
close;)NPC";

constexpr const char* KAFRA = R"NPC(cutin "kafra_01",2;
mes "[Kafra]";
mes "Bem-vindo à Kafra Corp.";
mes "Em que posso ajudar?";
next;
switch (select("Salvar aqui", "Abrir a Kafra", "Identificar tudo", "Cancelar")) {
  case 1:
    savepoint "arpg_hub",159,120;
    mes "[Kafra]";
    mes "Seu ponto de retorno agora é o ARPG Hub.";
    break;
  case 2:
    mes "[Kafra]";
    mes "Aqui está a sua Kafra.";
    close2;
    cutin "",255;
    openstorage;
    end;
  case 3:
    identifyall;
    mes "[Kafra]";
    mes "Todos os seus itens foram identificados.";
    break;
  case 4:
    mes "[Kafra]";
    mes "Obrigada por usar a Kafra Corp.!";
    break;
}
close2;
cutin "",255;)NPC";

/// Cada texto é um grupo: nome|ID,nível,nome da skill|... As de 1ª e 2ª classe vão para o Plagiarism; as de 3ª, para o Reproduce.
constexpr const char* PLAGIO = R"NPC(if (BaseJob != Job_Rogue) {
  mes "[Plagiarism Master]";
  mes "Só atendo Rogue, Stalker, Shadow Chaser e Abyss Chaser.";
  close;
}
if (getskilllv("RG_PLAGIARISM") < 1) {
  mes "[Plagiarism Master]";
  mes "Aprenda Plagiarism primeiro.";
  close;
}
.@repro = getskilllv("SC_REPRODUCE");
.@lugar = 1;
if (.@repro > 0) {
  mes "[Plagiarism Master]";
  mes "Skill de 1ª e 2ª classe vai para o Plagiarism; de 3ª classe, para o Reproduce.";
  next;
  .@lugar = select("Plagiarism (1ª e 2ª classe)", "Reproduce (3ª classe)", "Cancelar");
  if (.@lugar == 3) close;
}

// grupo|ID,nível,nome|ID,nível,nome...
if (.@lugar == 1)
  setarray .@g$,
    "Swordsman / Knight / Crusader|5,10,Bash|7,10,Magnum Break|62,10,Bowling Bash|1001,1,Charge Attack|250,5,Smite|251,5,Shield Boomerang|253,10,Holy Cross|254,10,Grand Cross",
    "Mage / Wizard / Sage|11,10,Napalm Beat|13,10,Soul Strike|14,10,Cold Bolt|15,10,Frost Diver|17,10,Fire Ball|18,10,Fire Wall|19,10,Fire Bolt|20,10,Lightning Bolt|21,10,Thunderstorm|80,10,Fire Pillar|81,10,Sightrasher|83,10,Meteor Storm|84,10,Jupitel Thunder|85,10,Lord of Vermilion|86,5,Water Ball|88,10,Frost Nova|89,10,Storm Gust|90,5,Earth Spike|91,5,Heaven's Drive|1006,1,Sight Blaster",
    "Acolyte / Priest / Monk|24,1,Ruwach|28,10,Heal|54,4,Resurrection|68,5,Aspersio|69,5,B.S. Sacramenti|70,10,Sanctuary|77,10,Turn Undead|79,10,Magnus Exorcismus|156,1,Holy Light|263,10,Raging Trifecta Blow|266,5,Occult Impaction|267,5,Throw Spirit Sphere|271,5,Asura Strike|272,5,Raging Quadruple Blow|1015,1,Ki Translation",
    "Archer / Hunter / Bard / Dancer|46,10,Double Strafe|47,10,Arrow Shower|116,5,Land Mine|121,5,Freezing Trap|122,5,Blast Mine|123,5,Claymore Trap|148,1,Arrow Repel|1009,1,Phantasmic Arrow",
    "Merchant / Blacksmith / Alchemist|42,10,Mammonite|229,5,Bomb|230,5,Acid Terror",
    "Thief / Assassin / Rogue|52,10,Envenom|141,10,Venom Splasher|152,1,Stone Fling|212,10,Back Stab|1004,1,Throw Venom Knife",
    "Ninja / Kagerou / Oboro|526,10,Throw Zeny|527,5,Improvised Defense|528,10,Vanishing Slash|529,5,Shadow Leap|530,5,Shadow Slash|531,5,Cicada Skin Sheeding|534,10,Crimson Fire Petal|535,10,Crimson Fire Formation|536,5,Raging Fire Dragon|537,10,Spear of Ice|539,5,Ice Meteor|540,10,Wind Blade|541,5,Lightning Strike of Destruction|542,5,Kamaitachi|3008,10,Rapid Throw",
    "Taekwon / Other|421,7,Flying Kick|337,1,Throw Tomahawk";
else
  setarray .@g$,
    "Rune Knight|2002,10,Sonic Wave|2005,5,Wind Cutter|2006,5,Ignition Break",
    "Warlock|2202,5,Soul Expansion|2203,5,Frost Misty|2204,5,Jack Frost|2210,5,Drain Life|2211,5,Crimson Rock|2212,5,Hell Inferno|2213,5,Comet|2214,5,Chain Lightning|2216,5,Earth Strain|2217,10,Tetra Vortex|2222,2,Summon Fire Ball|2223,2,Summon Lightning Ball|2224,2,Summon Water Ball|2229,2,Summon Stone",
    "Guillotine Cross|2022,5,Cross Impact|2023,5,Dark Illusion|2034,1,Phantom Menace|5001,5,Dark Claw",
    "Arch Bishop|2038,10,Judex|2040,10,Adoramus|2050,4,Renovatio|2051,5,Highness Heal|2054,10,Duple Light",
    "Ranger|2233,10,Arrow Storm|2236,10,Aimed Bolt|2239,5,Cluster Bomb|2253,5,Firing Trap|2254,5,Icebound Trap",
    "Mechanic|5006,5,Magma Eruption",
    "Royal Guard|2310,10,Shield Press|2316,5,Exceed Break|2320,5,Moon Slasher|2323,5,Earth Drive",
    "Sura|2326,10,Dragon Combo|2327,5,Sky Net Blow|2328,5,Earth Shaker|2330,10,Tiger Cannon|2332,5,Rampage Blaster|2336,10,Knuckle Arrow|2337,1,Windmill|2343,10,Gate of Hell|2344,5,Gentle Touch - Quiet|2517,5,Howling of Lion|2518,5,Ride In Lightning",
    "Minstrel / Wanderer|2413,10,Metallic Sound|2414,5,Reverberation|2418,5,Severe Rainstorm",
    "Sorcerer|2443,5,Fire Walk|2444,5,Electric Walk|2446,5,Earth Grave|2447,5,Diamond Dust|2448,5,Poison Buster|2449,5,Psychic Wave|2450,5,Cloud Kill|2454,10,Varetyr Spear",
    "Genetic|2479,5,Thorn Trap|2480,5,Blood Sucker|2481,10,Spore Explosion|2482,5,Wall of Thorns|2483,10,Crazy Weed|2490,5,Hell's Plant|5003,5,Illusion Doping";

mes "[Plagiarism Master]";
mes "A skill nova entra no lugar da que você copiou antes.";
if (.@lugar == 1)
  mes "^FF0000O seu Preserve vai acabar.^000000";
else
  mes "O nível vai até o do seu Reproduce (^0055FF" + .@repro + "^000000).";
next;
for (.@i = 0; .@i < getarraysize(.@g$); .@i++) {
  explode(.@s$, .@g$[.@i], "|");
  .@menu$ += .@s$[0] + ":";
}
.@i = select(.@menu$ + "Cancelar") - 1;
if (.@i == getarraysize(.@g$)) close;
deletearray .@s$;
explode(.@s$, .@g$[.@i], "|");
.@menu$ = "";
for (.@i = 1; .@i < getarraysize(.@s$); .@i++) {
  explode(.@p$, .@s$[.@i], ",");
  .@menu$ += .@p$[2] + ":";
}
.@i = select(.@menu$ + "Cancelar");
if (.@i == getarraysize(.@s$)) close;
explode(.@p$, .@s$[.@i], ",");
.@id = atoi(.@p$[0]);
.@nv = atoi(.@p$[1]);

if (.@lugar == 1) {
  sc_end SC_PRESERVE; // o Preserve impede a cópia
  .@ok = plagiarizeskill(.@id, .@nv);
} else {
  .@nv = min(.@nv, .@repro);
  // a cópia só entra no Reproduce com o status ligado: ligo só para isso
  sc_start SC__REPRODUCE,1000,.@repro,10000,SCSTART_NOAVOID|SCSTART_NOICON;
  .@ok = plagiarizeskill(.@id, .@nv);
  sc_end SC__REPRODUCE;
}
mes "[Plagiarism Master]";
if (.@ok)
  mes "Pronto! Você aprendeu " + .@p$[2] + " nível " + .@nv + ".";
else
  mes "Não consegui copiar " + .@p$[2] + ".";
close;)NPC";

/// Preço 0 = o preço de compra do item no jogo.
constexpr struct { int32 id, price; } TOOLS[] = { { 6635, 10000 }, { 501, 0 }, { 502, 0 }, { 503, 0 }, { 504, 0 }, { 505, 0 }, { 506, 0 }, { 601, 0 }, { 602, 0 }, { 1750, 0 }, { 1751, 0 }, { 1752, 0 }, { 1753, 0 }, { 1754, 0 }, { 1755, 0 },
	{ 1756, 0 }, { 13200, 0 }, { 13201, 0 }, { 1065, 0 }, { 645, 0 }, { 656, 0 }, { 657, 0 }, { 611, 0 }, { 678, 0 }, { 6123, 0 }, { 7136, 0 }, { 7135, 0 }, { 7139, 0 }, { 7138, 0 },
	{ 7137, 0 } };

constexpr s_lugar BUFFERS[] = { { "prontera", 163, 192, 4 }, { "morocc", 160, 100, 5 }, { "geffen", 120, 110, 5 }, { "payon", 175, 108, 5 }, { "alberta", 115, 60, 5 }, { "aldebaran", 140, 120, 5 },
	{ "izlude", 122, 149, 5 }, { "yuno", 152, 187, 5 }, { "lighthalzen", 158, 130, 5 }, { "einbroch", 242, 203, 5 }, { "rachel", 130, 135, 5 }, { "comodo", 195, 151, 5 },
	{ "xmas", 146, 135, 5 }, { "amatsu", 115, 157, 5 }, { "gonryun", 153, 129, 5 }, { "umbala", 114, 143, 5 }, { "niflheim", 205, 128, 5 }, { "louyang", 215, 111, 5 },
	{ "jawaii", 112, 164, 5 }, { "ayothaya", 239, 129, 5 }, { "moscovia", 202, 159, 5 }, { "veins", 211, 108, 5 }, { "dewata", 185, 130, 5 }, { "manuk", 244, 92, 5 },
	{ "splendide", 200, 152, 5 }, { "eclage", 221, 183, 5 }, { "kindlbrk", 177, 122, 5 } };

}  // namespace midgard::hub
