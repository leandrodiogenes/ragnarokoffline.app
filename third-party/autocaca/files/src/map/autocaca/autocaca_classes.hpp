// Auto Caca -- catalogo de classes (#480): o papel de cada habilidade para o bot.
//
// O que o skill_db ja diz (alvo, chao, em volta, dano, status, requisitos, AP) vem dele, na hora. Este arquivo guarda o que
// o banco NAO diz: combo (so depois de X), gerador de recurso, debuff, amplificador (Lex Aeterna), perigosa, cura que fere
// morto-vivo, encanto de arma, cancao, invocacao, furtividade e alternancia que gasta SP. Cada regra foi conferida no
// rAthena (skill.cpp: skill_check_condition_castbegin, skill_castend_nodamage_id; unit.cpp: unit_skilluse_id2).
// Estudo e motores: ro-source/docs/BOT-CLASSES.md. Guia por classe para jogar: ro-source/docs/classes/.
#pragma once

#include <unordered_map>

#include "../skill.hpp"
#include "../status.hpp"

namespace autocaca {

// Papeis (bits). Os de cima saem do skill_db; os de baixo, das regras escritas a mao.
enum : uint32 {
	ROLE_TARGET = 1u << 0,    // dano num alvo
	ROLE_AREA = 1u << 1,      // dano em area (chao ou em volta)
	ROLE_FINISH = 1u << 2,    // finalizador (golpe que gasta tudo)
	ROLE_CBUFF = 1u << 3,     // buff de combate (em voce)
	ROLE_OBUFF = 1u << 4,     // buff do grupo / fora da luta
	ROLE_DEBUFF = 1u << 5,    // efeito no monstro: sai uma vez por alvo (#482)
	ROLE_COMBO = 1u << 6,     // so depois de outra (janela do combo ou status) (#483)
	ROLE_GEN = 1u << 7,       // gera recurso: esferas, moedas, amuletos (#484)
	ROLE_DANGER = 1u << 8,    // perigosa ou cara: protecao padrao (#486)
	ROLE_HEALATK = 1u << 9,   // cura que fere morto-vivo (#481)
	ROLE_AMP = 1u << 10,      // amplificador: logo antes do golpe forte, nunca sozinho (#482)
	ROLE_ENDOW = 1u << 11,    // encanta a arma com um elemento (#485)
	ROLE_SONG = 1u << 12,     // cancao/danca que fica tocando (#487)
	ROLE_SUMMON = 1u << 13,   // invocacao (#488)
	ROLE_STEALTH = 1u << 14,  // furtividade para andar entre alvos (#489)
	ROLE_STANCE = 1u << 15,   // alternancia que gasta SP: ligada so lutando (#490)
	ROLE_UNDEAD = 1u << 16,   // so contra morto-vivo
	ROLE_DEMON = 1u << 17,    // ... ou demonio (com ROLE_UNDEAD)
	ROLE_BOSS = 1u << 18,     // padrao: so em chefe/MVP
	ROLE_KEEP = 1u << 19,     // postura que fica sempre ligada (Taekwon, Star Emperor)
};

/// Perigosa: a protecao padrao que o bot aplica (#486).
enum class Danger : uint8 {
	None = 0,
	HpCost = 1,    // custa HP: so com o seu HP acima de hp_min
	Berserk = 2,   // bloqueia pocao: so com HP quase cheio e contra chefe
	Finisher = 3,  // gasta tudo (Asura): so em chefe ou com o alvo pela metade
	Zeny = 4,      // gasta zeny: limite por hora (atk.zeny)
	Root = 5,      // prende voce no lugar: so em chefe
	Never = 6,     // nunca no automatico (teleporta, se mata, tira voce do lugar)
};

/// Recurso que a habilidade gasta ou gera (#484). Esferas e moedas sao o mesmo contador do servidor (spiritball).
enum class Res : uint8 { None = 0, Sphere = 1, Coin = 2, Soul = 3, Servant = 4, Charm = 5 };

/// Invocacao: como saber se ainda esta ai (#488).
enum class Summon : uint8 { None = 0, Mob = 1, Elemental = 2 };

struct ClassRule {
	uint32 roles = 0;
	uint16 after[3] = { 0, 0, 0 };                     // combo: so na janela do SC_COMBO aberto por uma destas
	sc_type self_sc[3] = { SC_NONE, SC_NONE, SC_NONE };  // precisa de um destes em voce (o banco nao lista)
	sc_type tgt_sc = SC_NONE;                           // precisa deste no alvo
	uint16 gen = 0;                                     // habilidade que cria o status/recurso que falta
	bool gen_on_target = false;                         // o gerador sai no alvo (Crimson Marker), nao em voce
	sc_type debuff_sc = SC_NONE;                        // efeito que o debuff deixa no alvo (quando o banco nao diz)
	Danger danger = Danger::None;
	int8 hp_min = 0;                                    // perigosa: seu HP minimo (%)
	Res res = Res::None;                                // gerador: que recurso ele cria
	int8 amp_ele = -1;                                  // amplificador so antes de habilidade deste elemento
	int8 endow_ele = -1;                                // encanto: elemento que poe na arma
	Summon summon = Summon::None;
};

namespace classes_detail {

inline std::unordered_map<uint16, ClassRule> build() {
	std::unordered_map<uint16, ClassRule> m;
	auto add = [&m](uint16 id, uint32 roles) -> ClassRule& {
		ClassRule& r = m[id];
		r.roles |= roles;
		return r;
	};
	auto combo = [&](uint16 id, std::initializer_list<uint16> after, uint32 extra = 0) -> ClassRule& {
		ClassRule& r = add(id, ROLE_COMBO | extra);
		size_t k = 0;
		for (uint16 a : after)
			if (k < 3)
				r.after[k++] = a;
		return r;
	};
	auto needs_self = [&](uint16 id, std::initializer_list<sc_type> sc, uint16 gen) -> ClassRule& {
		ClassRule& r = add(id, ROLE_COMBO);
		size_t k = 0;
		for (sc_type s : sc)
			if (k < 3)
				r.self_sc[k++] = s;
		r.gen = gen;
		return r;
	};
	auto danger = [&](uint16 id, Danger d, int8 hp_min = 0) -> ClassRule& {
		ClassRule& r = add(id, ROLE_DANGER);
		r.danger = d;
		r.hp_min = hp_min;
		return r;
	};

	// ---- Combos na janela do SC_COMBO (skill_check_condition_castbegin; val1 = a habilidade anterior) ----
	// Monk/Champion: o Triple Attack sai sozinho no ataque basico e abre a janela.
	combo(MO_CHAINCOMBO, { MO_TRIPLEATTACK });
	combo(MO_COMBOFINISH, { MO_CHAINCOMBO });
	combo(CH_TIGERFIST, { MO_COMBOFINISH });
	combo(CH_CHAINCRUSH, { MO_COMBOFINISH, CH_TIGERFIST });
	// Sura: Dragon Combo -> Fallen Empire -> Tiger Cannon / Gate of Hell
	combo(SR_FALLENEMPIRE, { SR_DRAGONCOMBO });
	// Archer/Hunter: Beast Strafing so depois do Double Strafe
	combo(HT_POWER, { AC_DOUBLE });
	// Star Emperor: Solar Burst depois do Prominence Kick
	combo(SJ_SOLARBURST, { SJ_PROMINENCEKICK });
	// Taekwon: com a postura ligada (Ready Storm/Down/Turn/Counter), o ataque basico as vezes abre a janela do chute
	// (battle.cpp: SC_COMBO com val1 = o proprio chute). O chute so sai se for lancado nessa janela.
	combo(TK_STORMKICK, { TK_STORMKICK });
	combo(TK_DOWNKICK, { TK_DOWNKICK });
	combo(TK_TURNKICK, { TK_TURNKICK });
	combo(TK_COUNTER, { TK_COUNTER });

	// ---- Status em voce que o banco nao lista (checado no codigo) ----
	needs_self(SL_SMA, { SC_SMA, SC_USE_SKILL_SP_SHA }, SL_STUN);                         // Esma: depois de Estin/Estun
	needs_self(SP_SWHOO, { SC_USE_SKILL_SP_SPA }, SP_SPA);                                // Eswhoo: depois de Espa
	needs_self(SJ_FULLMOONKICK, { SC_NEWMOON }, SJ_NEWMOONKICK);                         // Full Moon Kick: depois do New Moon Kick
	// Sky Emperor (#634): os finalizadores so saem com a corrente aberta ou o Enchanting Sky (skill.cpp,
	// skill_check_condition_castbegin). Cada Rising Sun avanca RISING -> NOON -> SUNSET (o Moon igual): o bot lanca o
	// Rising antes, e o Sunset/Dawn pedem dois.
	needs_self(SKE_NOON_BLAST, { SC_RISING_SUN, SC_NOON_SUN, SC_SKY_ENCHANT }, SKE_RISING_SUN);
	needs_self(SKE_SUNSET_BLAST, { SC_SUNSET_SUN, SC_NOON_SUN, SC_SKY_ENCHANT }, SKE_RISING_SUN);
	needs_self(SKE_MIDNIGHT_KICK, { SC_RISING_MOON, SC_MIDNIGHT_MOON, SC_SKY_ENCHANT }, SKE_RISING_MOON);
	needs_self(SKE_DAWN_BREAK, { SC_DAWN_MOON, SC_MIDNIGHT_MOON, SC_SKY_ENCHANT }, SKE_RISING_MOON);
	// Star Burst / Star Cannon: so com voce dentro do seu Twinkling Galaxy (slot_ready confere a unidade, como o
	// skill.cpp); o bot lanca o Galaxy (em voce) antes.
	add(SKE_STAR_BURST, ROLE_COMBO).gen = SKE_TWINKLING_GALAXY;
	add(SKE_STAR_CANNON, ROLE_COMBO).gen = SKE_TWINKLING_GALAXY;
	needs_self(IQ_SECOND_FAITH, { SC_FIRST_FAITH_POWER, SC_SECOND_JUDGE, SC_THIRD_EXOR_FLAME }, IQ_FIRST_FAITH_POWER);
	needs_self(IQ_THIRD_PUNISH, { SC_FIRST_FAITH_POWER, SC_SECOND_JUDGE, SC_THIRD_EXOR_FLAME }, IQ_FIRST_FAITH_POWER);
	needs_self(IQ_SECOND_JUDGEMENT, { SC_SECOND_JUDGE, SC_THIRD_EXOR_FLAME }, IQ_JUDGE);
	needs_self(IQ_THIRD_CONSECRATION, { SC_SECOND_JUDGE, SC_THIRD_EXOR_FLAME }, IQ_JUDGE);
	needs_self(IQ_SECOND_FLAME, { SC_THIRD_EXOR_FLAME }, IQ_THIRD_EXOR_FLAME);
	needs_self(IQ_THIRD_FLAME_BOMB, { SC_THIRD_EXOR_FLAME }, IQ_THIRD_EXOR_FLAME);
	// Gerador do status que o banco ja lista (Requires.Status): o bot lanca o gerador antes.
	add(WZ_SIGHTRASHER, ROLE_COMBO).gen = MG_SIGHT;                 // Sight Rasher pede Sight ativo
	add(GC_CROSSRIPPERSLASHER, ROLE_COMBO).gen = GC_ROLLINGCUTTER;  // pede as pilhas do Rolling Cutter
	{
		ClassRule& r = add(BO_DUST_EXPLOSION, ROLE_COMBO);        // #1850: Biolo: so com o Mystery Powder em voce (60 s), que sai batendo no alvo
		r.gen = BO_MYSTERY_POWDER;
		r.gen_on_target = true;
	}
	{
		ClassRule& r = add(RL_HAMMER_OF_GOD, ROLE_COMBO);         // Hammer of God: no alvo marcado pelo Crimson Marker
		r.tgt_sc = SC_C_MARKER;
		r.gen = RL_C_MARKER;
		r.gen_on_target = true;
	}

	// ---- Recursos (#484) ----
	add(MO_CALLSPIRITS, ROLE_GEN).res = Res::Sphere;
	add(CH_SOULCOLLECT, ROLE_GEN).res = Res::Sphere;
	add(GS_GLITTERING, ROLE_GEN).res = Res::Coin;
	add(KO_KAHU_ENTEN, ROLE_GEN).res = Res::Charm;
	add(KO_HYOUHU_HUBUKI, ROLE_GEN).res = Res::Charm;
	add(KO_KAZEHU_SEIRAN, ROLE_GEN).res = Res::Charm;
	add(KO_DOHU_KOUKAI, ROLE_GEN).res = Res::Charm;
	// Soul Collect (Soul Reaper) e Servant Weapon (Dragon Knight) sao buffs que geram o recurso com o tempo: vao no Suporte.
	add(SP_SOULCOLLECT, ROLE_GEN).res = Res::Soul;
	add(DK_SERVANTWEAPON, ROLE_GEN).res = Res::Servant;

	// ---- Cura que fere morto-vivo (#481; skill_castend_nodamage_id converte as quatro em dano) ----
	add(AL_HEAL, ROLE_HEALATK | ROLE_UNDEAD);
	add(AB_HIGHNESSHEAL, ROLE_HEALATK | ROLE_UNDEAD);
	add(ALL_RESURRECTION, ROLE_HEALATK | ROLE_UNDEAD);
	add(PR_ASPERSIO, ROLE_HEALATK | ROLE_UNDEAD | ROLE_ENDOW).endow_ele = ELE_HOLY;
	add(PR_SANCTUARY, ROLE_HEALATK | ROLE_UNDEAD | ROLE_DEMON);     // UNT_SANCTUARY: fere morto-vivo e demonio
	add(PR_TURNUNDEAD, ROLE_UNDEAD);                                // falha fora de morto-vivo (skill_check_target)

	// ---- Debuffs e amplificadores (#482) ----
	add(SM_PROVOKE, ROLE_DEBUFF);
	add(AL_DECAGI, ROLE_DEBUFF);
	add(AL_CRUCIS, ROLE_DEBUFF | ROLE_UNDEAD | ROLE_DEMON).debuff_sc = SC_SIGNUMCRUCIS;
	add(WZ_QUAGMIRE, ROLE_DEBUFF).debuff_sc = SC_QUAGMIRE;
	add(PF_MINDBREAKER, ROLE_DEBUFF);
	add(SA_DISPELL, ROLE_DEBUFF | ROLE_BOSS);
	add(RG_STRIPWEAPON, ROLE_DEBUFF | ROLE_BOSS).debuff_sc = SC_STRIPWEAPON;
	add(RG_STRIPSHIELD, ROLE_DEBUFF | ROLE_BOSS).debuff_sc = SC_STRIPSHIELD;
	add(RG_STRIPARMOR, ROLE_DEBUFF | ROLE_BOSS).debuff_sc = SC_STRIPARMOR;
	add(RG_STRIPHELM, ROLE_DEBUFF | ROLE_BOSS).debuff_sc = SC_STRIPHELM;
	add(ST_FULLSTRIP, ROLE_DEBUFF | ROLE_BOSS).debuff_sc = SC_STRIPWEAPON;
	add(SC_ENERVATION, ROLE_DEBUFF);
	add(SC_GROOMY, ROLE_DEBUFF);
	add(SC_IGNORANCE, ROLE_DEBUFF);
	add(SC_LAZINESS, ROLE_DEBUFF);
	add(SC_UNLUCKY, ROLE_DEBUFF);
	add(SC_WEAKNESS, ROLE_DEBUFF);
	add(RL_C_MARKER, ROLE_DEBUFF).debuff_sc = SC_C_MARKER;
	add(RA_UNLIMIT, ROLE_CBUFF);
	add(PR_LEXAETERNA, ROLE_AMP).debuff_sc = SC_AETERNA;
	add(PF_SPIDERWEB, ROLE_AMP).amp_ele = ELE_FIRE;                 // prende e dobra o dano de fogo
	add(HW_MAGICPOWER, ROLE_AMP);                                   // Mystical Amplification: em voce, antes da magia forte

	// ---- Perigosas (#486) ----
	danger(CR_GRANDCROSS, Danger::HpCost, 70);
	danger(PA_SACRIFICE, Danger::HpCost, 70);
	danger(MO_BALKYOUNG, Danger::HpCost, 50);
	danger(GC_HALLUCINATIONWALK, Danger::HpCost, 70);
	danger(LK_BERSERK, Danger::Berserk, 90);
	danger(MO_EXTREMITYFIST, Danger::Finisher).roles |= ROLE_FINISH;
	m[MO_EXTREMITYFIST].after[0] = MO_COMBOFINISH;  // pode sair na janela do Combo Finish / Chain Crush (sem andar)
	m[MO_EXTREMITYFIST].after[1] = CH_CHAINCRUSH;
	danger(MC_MAMMONITE, Danger::Zeny);
	danger(WS_CARTTERMINATION, Danger::Zeny);
	danger(NJ_ZENYNAGE, Danger::Zeny);
	danger(KO_MUCHANAGE, Danger::Zeny);
	danger(RL_RICHS_COIN, Danger::Zeny);
	danger(HW_GRAVITATION, Danger::Root, 50).roles |= ROLE_BOSS;
	danger(SR_CURSEDCIRCLE, Danger::Root, 50).roles |= ROLE_BOSS;
	danger(NC_SELFDESTRUCTION, Danger::Never);
	danger(SC_FATALMENACE, Danger::Never);
	danger(SC_FEINTBOMB, Danger::Never);
	danger(RG_INTIMIDATE, Danger::Never);
	danger(TF_BACKSLIDING, Danger::Never);
	danger(SC_ESCAPE, Danger::Never);
	danger(SA_ABRACADABRA, Danger::Never);
	danger(HVAN_EXPLOSION, Danger::Never);
	danger(WL_STASIS, Danger::Never);        // cala tambem quem conjura, por 60 s (BCT_SELF): a Arch Mage do laboratorio parava de atacar (#1729)

	// ---- Encantos de arma (#485) ----
	add(SA_FLAMELAUNCHER, ROLE_ENDOW).endow_ele = ELE_FIRE;
	add(SA_FROSTWEAPON, ROLE_ENDOW).endow_ele = ELE_WATER;
	add(SA_LIGHTNINGLOADER, ROLE_ENDOW).endow_ele = ELE_WIND;
	add(SA_SEISMICWEAPON, ROLE_ENDOW).endow_ele = ELE_EARTH;
	add(TK_SEVENWIND, ROLE_ENDOW);  // Mild Wind: o elemento vem do nivel (ver endow_level)

	// ---- Furtividade (#489) ----
	add(AS_CLOAKING, ROLE_STEALTH);
	add(GC_CLOAKINGEXCEED, ROLE_STEALTH);
	add(RA_CAMOUFLAGE, ROLE_STEALTH);
	add(ST_CHASEWALK, ROLE_STEALTH);

	// ---- Alternancias e posturas (#490) ----
	add(BS_MAXIMIZE, ROLE_STANCE);           // Maximize Power: gasta SP enquanto ligado
	add(PA_GOSPEL, ROLE_STANCE);             // Gospel: gasta SP e prende o Paladin no lugar
	add(LG_FORCEOFVANGUARD, ROLE_STANCE);    // Force of Vanguard: gasta SP
	add(IG_GUARD_STANCE, ROLE_STANCE);
	add(IG_ATTACK_STANCE, ROLE_STANCE);
	add(TK_READYSTORM, ROLE_KEEP);
	add(TK_READYDOWN, ROLE_KEEP);
	add(TK_READYTURN, ROLE_KEEP);
	add(TK_READYCOUNTER, ROLE_KEEP);
	add(SJ_LUNARSTANCE, ROLE_KEEP);
	add(SJ_STARSTANCE, ROLE_KEEP);
	add(SJ_UNIVERSESTANCE, ROLE_KEEP);
	add(SJ_SUNSTANCE, ROLE_KEEP);

	// ---- Invocacoes (#488) ----
	for (uint16 id : { SO_SUMMON_AGNI, SO_SUMMON_AQUA, SO_SUMMON_VENTUS, SO_SUMMON_TERA, EM_SUMMON_ELEMENTAL_ARDOR,
		EM_SUMMON_ELEMENTAL_DILUVIO, EM_SUMMON_ELEMENTAL_PROCELLA, EM_SUMMON_ELEMENTAL_TERREMOTUS, EM_SUMMON_ELEMENTAL_SERPENS })
		add(id, ROLE_SUMMON).summon = Summon::Elemental;
	for (uint16 id : { MT_SUMMON_ABR_BATTLE_WARIOR, MT_SUMMON_ABR_DUAL_CANNON, MT_SUMMON_ABR_MOTHER_NET, MT_SUMMON_ABR_INFINITY,
		BO_WOODENWARRIOR, BO_WOODEN_FAIRY, BO_CREEPER, BO_HELLTREE, AM_CANNIBALIZE, AM_SPHEREMINE })
		add(id, ROLE_SUMMON).summon = Summon::Mob;
	return m;
}

}  // namespace classes_detail

/// Regra escrita a mao para a habilidade (nullptr = so o que o skill_db diz).
inline const ClassRule* class_rule(uint16 id) {
	static const std::unordered_map<uint16, ClassRule> table = classes_detail::build();
	auto it = table.find(id);
	return it == table.end() ? nullptr : &it->second;
}

inline Danger skill_danger(uint16 id) {
	const ClassRule* r = class_rule(id);
	return r != nullptr ? r->danger : Danger::None;
}

/// Mild Wind (TK_SEVENWIND): o nivel escolhe o elemento. 0 = nenhum nivel da esse elemento.
inline uint16 sevenwind_level(int32 ele) {
	switch (ele) {
		case ELE_EARTH: return 1;
		case ELE_WIND: return 2;
		case ELE_WATER: return 3;
		case ELE_FIRE: return 4;
		case ELE_GHOST: return 5;
		case ELE_DARK: return 6;
		case ELE_HOLY: return 7;
		default: return 0;
	}
}

}  // namespace autocaca
