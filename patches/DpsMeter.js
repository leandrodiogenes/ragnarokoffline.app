/**
 * Medidor de DPS nativo (épico 36, #598-#601): a conta. A janela (DpsWindow.js) só desenha o que está aqui.
 *
 * Fonte: os pacotes que o client já recebe (golpe, skill, cura, recuperação, morte), repassados pela ponte
 * (patches/client/ExtensionBridge.mjs → globalThis.__dpsFeed). Nada a mais vem do servidor por golpe.
 * Desempenho: cada golpe só soma em mapas (O(1)); a janela redesenha no máximo 2x/s e só aberta.
 *
 *   DpsMeter.on(fn)            fn(kind, data): 'change' | 'fightEnd' (resumo) | 'testEnd' (resumo) | 'server'
 *   DpsMeter.fight / .totals   luta atual e soma desde o Reset (mesma forma: ver newAgg)
 *   DpsMeter.armTest({ dur, solo, dummy })   teste cronometrado: começa no 1º golpe seu
 *   DpsMeter.history()         últimas 20 lutas deste personagem (resumos)
 *   DpsMeter.setPower(on)      liga/desliga tudo (#614); 'power' avisa os ouvintes
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import SkillId from 'DB/Skills/SkillConst.js';
import { PAIS, DESC, SOMA } from './DpsSkillNames.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import UIManager from 'UI/UIManager.js';

export const SIDE = new Set(['me', 'homun', 'merc', 'party', 'companion-pet']);
const HEALS = new Set([SkillId.AL_HEAL, SkillId.AB_HIGHNESSHEAL, SkillId.AB_CHEAL, SkillId.HLIF_HEAL, SkillId.CD_MEDIALE_VOTUM, SkillId.AB_RENOVATIO].filter(Number.isFinite));
const KIND_LABEL = { me: 'Você', homun: 'Homúnculo', merc: 'Mercenário', party: 'Grupo', 'companion-pet': 'Pet do companheiro' };
const HIST_MAX = 20, MARK_MAX = 3000, SEC_MAX = 3600, AREA_MARK_MS = 1500;

export const prefs = Preferences.get('DpsMeter', { idle: 5, party: true, hist: {}, strip: true, tab: 'geral' }, 1.0);

const listeners = new Set();
function emit(kind, data) { for (const fn of listeners) { try { fn(kind, data); } catch (e) { console.error('[DpsMeter]', e); } } }

const nomeCliente = id => DB.getSkillName?.(id) || SkillInfo[id]?.SkillName || '';
/** Nome da skill. Golpe interno do servidor (o client não conhece) leva o nome da skill de origem; senão, a descrição do rAthena. */
export const skillName = id => (id ? (nomeCliente(id) || (PAIS[id] && nomeCliente(PAIS[id])) || DESC[id] || `Skill #${id}`) : 'Ataque básico');
const now = () => performance.now();

/** Um agregado por fonte (você, cada companheiro…): skills e o ataque básico dela. */
function newSrc(key, by, label) {
	return { key, by, label, dmg: 0, hits: 0, max: 0, maxSkill: 0, skills: new Map(), areaAt: new Map(),
		basic: { n: 0, dmg: 0, max: 0, miss: 0, normal: { n: 0, dmg: 0 }, crit: { n: 0, dmg: 0 }, dbl: { n: 0, dmg: 0 }, left: { n: 0, dmg: 0 } } };
}
function newAgg(t) {
	return { start: t, last: t, ended: false, dmg: 0, hits: 0, map: MapRenderer.currentMap || '', test: null,
		sec: [], secMe: [], marks: [], src: new Map(), tgt: new Map(), maxHit: { amt: 0, skill: 0, crit: false, key: '' },
		recv: { dmg: 0, n: 0, miss: 0, max: 0, maxSrc: '', by: new Map() }, heal: { amt: 0, n: 0, by: new Map() }, deaths: 0 };
}

let fight = null, totals = newAgg(now()), test = null, recent = [], server = null, timer = 0;

function srcOf(agg, h) {
	const key = h.by === 'me' ? 'me' : String(h.source);
	let s = agg.src.get(key);
	if (!s) agg.src.set(key, s = newSrc(key, h.by, h.by === 'me' ? 'Você' : (h.name || KIND_LABEL[h.by] || 'Outro')));
	else if (h.name && h.by !== 'me') s.label = h.name;
	return s;
}
/** Soma um golpe seu ou do seu lado (h.amt > 0 ou erro) no agregado. */
function addOut(agg, h, t, timed) {
	const s = srcOf(agg, h);
	if (h.skill === 0) {
		const b = s.basic;
		if (h.miss) { b.miss++; return; }
		b.n++; b.dmg += h.amt; b.max = Math.max(b.max, h.amt);
		(h.crit ? b.crit : h.dbl ? b.dbl : b.normal).n++;
		(h.crit ? b.crit : h.dbl ? b.dbl : b.normal).dmg += h.main;
		if (h.left) { b.left.n++; b.left.dmg += h.left; }
	}
	let k = s.skills.get(h.skill);
	if (!k) s.skills.set(h.skill, k = { dmg: 0, n: 0, max: 0, crit: 0, miss: 0 });
	if (h.miss) { k.miss++; return; }
	k.dmg += h.amt; k.n++; k.max = Math.max(k.max, h.amt); if (h.crit) k.crit++;
	s.dmg += h.amt; s.hits++;
	if (h.amt > s.max) { s.max = h.amt; s.maxSkill = h.skill; }
	agg.dmg += h.amt; agg.hits++;
	if (h.amt > agg.maxHit.amt) agg.maxHit = { amt: h.amt, skill: h.skill, crit: h.crit, key: s.key };
	let g = agg.tgt.get(h.target);
	if (!g) agg.tgt.set(h.target, g = { gid: h.target, name: h.targetName || 'Monstro', job: h.targetJob, dmg: 0, hits: 0, kills: 0, ttk: [], life: t });
	g.dmg += h.amt; g.hits++; if (g.life == null) g.life = t;
	if (!timed) return;
	const i = Math.min(SEC_MAX, Math.floor((t - agg.start) / 1000));
	agg.sec[i] = (agg.sec[i] || 0) + h.amt;
	if (h.by === 'me') {
		agg.secMe[i] = (agg.secMe[i] || 0) + h.amt;
		// Magia no chão pulsa várias vezes por segundo: uma marca por sequência de pulsos, não por pulso (#1729).
		const last = s.areaAt.get(h.skill) ?? -Infinity;
		if (h.area) s.areaAt.set(h.skill, t);
		if (h.skill && agg.marks.length < MARK_MAX && !(h.area && t - last < AREA_MARK_MS)) agg.marks.push([t - agg.start, h.skill]);
	}
}

function counted(by) { return by === 'me' || (prefs.party && SIDE.has(by)); }

function onHit(p) {
	const t = now(), mine = SIDE.has(p.by) && !SIDE.has(p.targetBy);
	const miss = p.damage <= 0 && p.left <= 0;
	if (mine) {
		if (!counted(p.by)) return;
		if (test?.armed && p.by === 'me' && !miss) { endFight(); test.armed = false; fight = newAgg(t); fight.test = test; }
		if (test && !test.armed && test.solo && p.by !== 'me') return;
		if (!fight || fight.ended || t - fight.last > prefs.idle * 1000) {
			if (miss) return;   // erro sozinho não começa luta
			endFight(); fight = newAgg(t);
		}
		const h = { ...p, amt: p.damage + p.left, main: p.damage, miss, crit: p.action === 10, dbl: !p.skill && (p.action === 8 || p.action === 9) };
		if (!miss) { fight.last = t; recent.push([t, h.amt, p.by === 'me']); }
		addOut(fight, h, t, true);
		addOut(totals, h, t, false);
		emit('change');
		return;
	}
	if (p.targetBy === 'me' && !SIDE.has(p.by) && fight && !fight.ended) {
		const r = fight.recv, label = `${p.name || 'Monstro'} · ${p.skill ? skillName(p.skill) : 'Ataque'}`;
		r.n++;
		if (miss) { r.miss++; return; }
		const amt = p.damage + p.left;
		r.dmg += amt;
		if (amt > r.max) { r.max = amt; r.maxSrc = label; }
		let b = r.by.get(label); if (!b) r.by.set(label, b = { dmg: 0, n: 0, max: 0 });
		b.dmg += amt; b.n++; b.max = Math.max(b.max, amt);
	}
}
function addHeal(label, amt) {
	if (!fight || fight.ended || !(amt > 0)) return;
	const hl = fight.heal; hl.amt += amt; hl.n++;
	let b = hl.by.get(label); if (!b) hl.by.set(label, b = { amt: 0, n: 0 });
	b.amt += amt; b.n++;
}

/** Entrada única da ponte (ExtensionBridge). */
function feed(p) {
	try {
		if (p.kind === 'hit') onHit(SOMA[p.skill] ? { ...p, skill: SOMA[p.skill] } : p);   // golpe interno soma na skill usada (All Bloom, Astral Strike...)
		else if (p.kind === 'useskill') { if (p.target === Session.Entity?.GID && HEALS.has(p.skill)) addHeal(`${p.by === 'me' ? 'Você' : p.name || 'Aliado'} · ${skillName(p.skill)}`, p.amount); }
		else if (p.kind === 'recovery') { if (p.varID === 5) addHeal('Poções e regeneração', p.amount); }
		else if (p.kind === 'vanish' && p.type === 1 && fight && !fight.ended) {
			if (p.gid === Session.Entity?.GID) { fight.deaths++; return; }
			const g = fight.tgt.get(p.gid);
			if (g) { g.kills++; if (g.life != null) g.ttk.push(now() - g.life); g.life = null; }
		}
	} catch (e) { console.error('[DpsMeter] feed', e); }
}
globalThis.__dpsFeed = feed;

// ---------------------------------------------------------------- leituras
export function fightSecs(f = fight) {
	if (!f) return 0;
	const end = f.ended || !active(f) ? f.last : now();
	return Math.max(1, (end - f.start) / 1000);
}
export function active(f = fight) { return !!f && !f.ended && now() - f.last <= prefs.idle * 1000; }
/** DPS dos últimos 3 s (o número grande). */
export function dpsNow(meOnly = false) {
	const t = now();
	while (recent.length && t - recent[0][0] > 3000) recent.shift();
	if (!active()) return 0;
	let s = 0; for (const [, a, me] of recent) if (!meOnly || me) s += a;
	return s / Math.min(3, Math.max(1, (t - fight.start) / 1000));
}
/** O DPS do widget: o dos últimos 3 s na luta; parado, a média da última. O placar dos números de dano mostra o mesmo (#1692). */
export function dpsShown() { return active() ? dpsNow() : fight ? fight.dmg / fightSecs() : 0; }
/** Ataque básico de uma fonte: golpes/s, média, crítico, duplo, erros, fatia. */
export function basicStats(src, secs) {
	if (!src) return null;
	const b = src.basic, tries = b.n + b.miss;
	return { ...b, tries, rate: b.n / Math.max(1, secs), avg: b.n ? b.dmg / b.n : 0, share: src.dmg ? b.dmg / src.dmg : 0, dps: b.dmg / Math.max(1, secs),
		missPct: tries ? b.miss / tries : 0, critPct: b.n ? b.crit.n / b.n : 0, dblPct: b.n ? b.dbl.n / b.n : 0 };
}
/**
 * #648: aberturas de combo. Elas quase não dão dano, mas sem elas a skill forte não sai: não são "não paga" quando a skill
 * que liberam deu dano na mesma luta (mesmas regras do catálogo do Auto Caça, autocaca_classes.hpp).
 */
const OPENS = {
	[SkillId.SJ_PROMINENCEKICK]: [SkillId.SJ_SOLARBURST], [SkillId.SJ_NEWMOONKICK]: [SkillId.SJ_FULLMOONKICK],
	[SkillId.SKE_RISING_SUN]: [SkillId.SKE_NOON_BLAST, SkillId.SKE_SUNSET_BLAST], [SkillId.SKE_RISING_MOON]: [SkillId.SKE_MIDNIGHT_KICK, SkillId.SKE_DAWN_BREAK],
	[SkillId.SKE_TWINKLING_GALAXY]: [SkillId.SKE_STAR_BURST, SkillId.SKE_STAR_CANNON], [SkillId.SKE_ENCHANTING_SKY]: [SkillId.SKE_SKY_SUN, SkillId.SKE_SKY_MOON, SkillId.SKE_STAR_LIGHT_KICK],
	[SkillId.SL_STUN]: [SkillId.SL_SMA], [SkillId.SP_SPA]: [SkillId.SP_SWHOO], [SkillId.GC_ROLLINGCUTTER]: [SkillId.GC_CROSSRIPPERSLASHER],
	[SkillId.MG_SIGHT]: [SkillId.WZ_SIGHTRASHER], [SkillId.RL_C_MARKER]: [SkillId.RL_HAMMER_OF_GOD], [SkillId.AC_DOUBLE]: [SkillId.HT_POWER],
	[SkillId.SR_DRAGONCOMBO]: [SkillId.SR_FALLENEMPIRE], [SkillId.MO_CHAINCOMBO]: [SkillId.MO_COMBOFINISH], [SkillId.MO_COMBOFINISH]: [SkillId.CH_TIGERFIST, SkillId.CH_CHAINCRUSH],
};
/** Custo: dano por SP de cada skill sua (SP gasto vem do servidor, por uso de verdade). */
export function costRows(src) {
	const sv = server?.skills || {};
	const rows = [];
	for (const [id, k] of src?.skills || []) {
		const s = sv[id];
		if (!id || !s || !(s.sp + s.ap > 0)) continue;
		rows.push({ id, dmg: k.dmg, casts: s.casts, sp: s.sp, ap: s.ap, perSp: k.dmg / (s.sp + s.ap), share: src.dmg ? k.dmg / src.dmg : 0 });
	}
	const spAll = rows.reduce((n, r) => n + r.sp + r.ap, 0), best = Math.max(0, ...rows.map(r => r.perSp));
	for (const r of rows) { r.spShare = (r.sp + r.ap) / (spAll || 1); r.bad = rows.length > 1 && r.perSp < best * 0.5 && r.spShare > r.share; }
	for (const r of rows) {
		const pay = (OPENS[r.id] || []).find(id => (src.skills.get(id)?.dmg || 0) > 0);
		if (pay) { r.opens = pay; r.bad = false; }   // abre a skill forte: o custo dela é o da dupla
	}
	rows.sort((a, b) => b.perSp - a.perSp);
	return { rows, best: rows[0] || null };
}
export function topSkill(src) {
	let best = null;
	for (const [id, k] of src?.skills || []) if (!best || k.dmg > best[1]) best = [id, k.dmg];
	return best ? { id: best[0], name: skillName(best[0]), pct: src.dmg ? Math.round(best[1] * 100 / src.dmg) : 0 } : null;
}

// ---------------------------------------------------------------- equipamento (guardado em cada luta, #600)
const SLOT_BITS = [[2, 'Arma'], [32, 'Escudo'], [32768, 'Munição'], [256, 'Cabeça (topo)'], [512, 'Cabeça (meio)'], [1, 'Cabeça (baixo)'],
	[16, 'Armadura'], [4, 'Capa'], [64, 'Calçado'], [8, 'Acessório esq.'], [128, 'Acessório dir.']];
/** O que está vestido agora (#613): a lista do Equipamento, não a mochila (lá o WearState de carta e flecha é só
 *  "onde pode ir"). Cada item entra uma vez, no 1º encaixe dele (arma de duas mãos = Arma; chapéu de 2 partes = topo). */
export function equipNow() {
	const out = {};
	try {
		for (const it of UIManager.getComponent('Equipment').getWornList?.() || []) {
			const loc = it?.__worn || it?.WearState || it?.location || 0;
			const slot = SLOT_BITS.find(([bit, label]) => loc & bit && !out[label]);
			if (slot) out[slot[1]] = DB.getItemName?.(it) || `Item ${it.ITID}`;
		}
	} catch { /* Equipamento ainda não montado */ }
	return Object.fromEntries(SLOT_BITS.filter(([, l]) => out[l]).map(([, l]) => [l, out[l]]));
}

// ---------------------------------------------------------------- fim de luta e histórico
function charKey() { return String(Session.GID || Session.Character?.GID || 'x'); }
export function history() { return prefs.hist[charKey()] || []; }
function saveHist(list) { prefs.hist[charKey()] = list.slice(0, HIST_MAX); prefs.save(); }
export function renameFight(id, name) { const h = history().find(x => x.id === id); if (h) { h.name = String(name).slice(0, 60); prefs.save(); } }

function summary(f) {
	const me = f.src.get('me'), secs = fightSecs(f), bs = basicStats(me, secs), top = topSkill(me);
	const tg = [...f.tgt.values()].sort((a, b) => b.dmg - a.dmg)[0];
	const label = f.test ? (f.test.dur >= 60 ? `${f.test.dur / 60} min` : `${f.test.dur} s`) : '';
	return {
		id: Date.now(), when: Date.now(), map: f.map, secs: Math.round(secs), dmg: Math.round(f.dmg), my: Math.round(me?.dmg || 0), hits: f.hits,
		name: f.test?.dummy ? `${f.test.dummy.name} (teste)` : tg ? (f.tgt.size > 1 ? `${tg.name} e outros` : tg.name) : 'Luta',
		mob: f.test?.dummy?.mobId || tg?.job || 0,   // o alvo com mais dano: o Editor de monstros desconta a defesa dele (#1047)
		test: label, dummy: f.test?.dummy || null, solo: !!f.test?.solo,
		top: top ? `${top.name} ${top.pct}%` : '—', crit: me ? Math.round(sumCrit(me) * 100) : 0,
		bAvg: bs ? Math.round(bs.avg) : 0, bRate: bs ? +bs.rate.toFixed(2) : 0, bShare: bs ? Math.round(bs.share * 100) : 0,
		skills: me ? [...me.skills].filter(([, k]) => k.dmg > 0).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 6).map(([id, k]) => [id, Math.round(k.dmg)]) : [],
		eq: equipNow(),
	};
}
function sumCrit(src) {
	let n = 0, c = 0;
	for (const k of src.skills.values()) { n += k.n; c += k.crit; }
	return n ? c / n : 0;
}
function endFight() {
	if (!fight || fight.ended) return;
	fight.ended = true;
	if (fight.hits < 5 || fight.dmg <= 0) return;
	const s = summary(fight);
	saveHist([s, ...history()]);
	emit(fight.test ? 'testEnd' : 'fightEnd', s);
}

/** Testar a rotação do Campo de Treino (#606): o resultado entra no Histórico como um teste. */
export function addRotation({ dummy, secs, rot, rows }) {
	const best = rows.find(r => r[0]);
	saveHist([{ id: Date.now(), when: Date.now(), map: 'Campo de Treino', secs, dmg: Math.round(rot * secs), my: Math.round(rot * secs), hits: 0,
		name: `Rotação: ${dummy?.name || 'dummy'}`, test: 'rotação', dummy: dummy || null, solo: true,
		top: best ? `${skillName(best[0])} sozinha ${Math.round(best[1]).toLocaleString('pt-BR')} DPS` : '—', crit: 0, bAvg: 0, bRate: 0, bShare: 0,
		skills: rows, eq: equipNow() }, ...history()]);
	emit('fightEnd', null);
}

/** Teste cronometrado (#601): arma; o tempo começa no 1º golpe seu. dummy: { name, mobId, slot, desc } (Campo de Treino). */
export function armTest(opts) { test = { dur: Math.max(5, +opts.dur || 30), solo: !!opts.solo, dummy: opts.dummy || null, armed: true }; ensureTimer(); emit('change'); }
export function cancelTest() { test = null; emit('change'); }
export function testState() {
	if (!test) return null;
	if (test.armed) return { armed: true, dur: test.dur };
	return { armed: false, dur: test.dur, left: Math.max(0, test.dur - (now() - fight.start) / 1000) };
}
export function reset() { endFight(); fight = null; totals = newAgg(now()); recent = []; test = null; emit('change'); }
// Grupo de personagens (#791): cada personagem com a sua contagem. A troca fecha a luta do anterior (gravada no histórico dele,
// antes de o Session mudar) e zera a de agora; sem isso o "Desde o Reset" e o filtro "Você" misturavam os dois.
/**
 * Troca de personagem do grupo (#801): a luta e o total são do grupo e continuam. Só muda quem é "Você": o anterior vira um
 * participante com o nome dele (chave = id na tela, como os outros membros) e o novo, que já contava como membro, vira "Você".
 * O que é só do personagem (histórico de lutas por personagem, gráfico de "você") segue a chave dele.
 */
function trocarEu(agg, de, novo) {
	if (!agg) return;
	const eu = agg.src.get('me'), ele = novo ? agg.src.get(novo) : null;
	agg.src.delete('me');
	if (ele) agg.src.delete(novo);
	if (eu && de.key) { eu.key = de.key; eu.by = 'party'; eu.label = de.name || 'Membro'; agg.src.set(de.key, eu); }
	if (ele) { ele.key = 'me'; ele.by = 'me'; ele.label = 'Você'; agg.src.set('me', ele); }
	if (agg.maxHit.key === 'me') agg.maxHit.key = de.key || '';
	else if (novo && agg.maxHit.key === novo) agg.maxHit.key = 'me';
	agg.secMe = [];
	agg.marks = [];
}
addEventListener('ro-personagem-trocando', e => {
	const d = e.detail || {};
	const de = { key: d.de?.aid ? String(d.de.aid) : '', name: d.de?.name || '' };
	const novo = d.aid ? String(d.aid) : '';
	trocarEu(fight, de, novo);
	trocarEu(totals, de, novo);
	emit('change');
});

function tick() {
	if (test && !test.armed && fight?.test === test && (now() - fight.start) / 1000 >= test.dur) {
		fight.last = fight.start + test.dur * 1000;
		test = null;
		endFight();
		emit('change');
	} else if (fight && !fight.ended && now() - fight.last > prefs.idle * 1000 && !fight.test) {
		endFight();
		emit('change');
	}
}
function ensureTimer() { if (!timer && !prefs.off) timer = setInterval(tick, 250); }

/**
 * Ligar e desligar (#614). Desligado não sobra nada rodando aqui: a ponte para de repassar pacotes (__dpsFeed nulo),
 * o relógio para e a luta em andamento vai para o Histórico. O servidor é avisado pela janela (@dpsui power).
 */
export const isOn = () => !prefs.off;
export function setPower(on) {
	if (!!on === isOn()) return;
	prefs.off = !on; prefs.save();
	if (on) { globalThis.__dpsFeed = feed; ensureTimer(); }
	else {
		globalThis.__dpsFeed = null;
		endFight(); fight = null; test = null; recent = []; server = null;
		clearInterval(timer); timer = 0;
	}
	emit('power', !!on);
	emit('change');
}
if (prefs.off) globalThis.__dpsFeed = null;
ensureTimer();

/** Dados do servidor (#603): uso real das skills (SP/AP) e os detalhes do golpe, 1x/s com a janela aberta. */
export function setServer(data) { server = data; emit('server', data); }
export function serverData() { return server; }

const DpsMeter = {
	on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
	get fight() { return fight; },
	get totals() { return totals; },
	feed, armTest, cancelTest, testState, reset, history, renameFight, equipNow, setServer, serverData, addRotation, isOn, setPower, dpsShown,
};
globalThis.__dpsMeter = DpsMeter;
export default DpsMeter;
