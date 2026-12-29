/**
 * UI/Components/TudoWindow/TudoUso.js — a visão "Uso" dos itens (épico 97, #1614): abas, seções, uso principal e "Mudar uso".
 *
 *   import Uso, { TABS, SECAO } from 'UI/Components/TudoWindow/TudoUso.js';
 *   Uso.of(id, auto)          // { sec: [códigos], main: código ou 0, mine: o jogador mudou? }   auto = as seções que o servidor mandou
 *   Uso.home(id, auto, tab)   // a ÚNICA seção em que o item sai na aba (tab = '*': a tela inteira). Nenhum item sai duas vezes na mesma tela.
 *   Uso.serves(id, auto, codigo)   // serve para esta seção, sendo ou não o uso principal? (filtro)
 *   Uso.toggle(id, auto, codigo) / Uso.setMain(id, auto, codigo) / Uso.reset(id)   Uso.onChange(fn)
 *
 * Quem diz o uso automático é o servidor (@tudoui usos, com as receitas em vigor). O que o jogador muda vale para a conta e fica no @cdata, espaço `usos`:
 * item -> "a15.t3.m20" (a = pôs, t = tirou, m = principal). Guarda só a diferença, então receita nova continua valendo.
 * Os números das seções são os de e_secao (midgard/tudo.hpp) e do docs/itens-por-uso/gerar_servidor.py. Regras: docs/itens-por-uso/PLANO.md.
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

export const MANY = 1;   // Vários ofícios: não é uso de ninguém, é onde fica quem serve para mais de um
export const SECAO = {
	1: 'Vários ofícios', 2: 'Cozinha', 3: 'Alquimia', 4: 'Ferreiro', 5: 'Tecelão', 6: 'Refino', 7: 'Outras produções', 8: 'Change Material',
	11: 'Cura', 12: 'Buffs', 13: 'EXP e drop', 14: 'Feitos na Cozinha', 15: 'Feitos na Alquimia', 16: 'Pergaminhos e habilidades', 17: 'Teleporte', 18: 'Refino e melhoria',
	19: 'Invocar monstro', 20: 'Gastos por habilidades', 21: 'Ferramentas e outros usos',
	31: 'De equipamento e visual', 32: 'Cartões de EXP e tickets', 33: 'Aljavas e cartuchos', 34: 'Outras caixas',
	41: 'Para domar', 42: 'Equipamentos de pet', 43: 'Comida de pet', 44: 'Ovos',
	51: 'Armas', 52: 'Cabeça', 53: 'Armaduras', 54: 'Escudos', 55: 'Capas', 56: 'Calçados', 57: 'Acessórios', 58: 'Shadow gear', 59: 'Costumes', 60: 'Munição',
	61: 'Cartas e encantamentos', 62: 'Outros equipamentos',
	71: 'Quest ou troca', 72: 'Moedas e vales', 73: 'Sem uso conhecido, o NPC compra', 74: 'Sem uso conhecido, o NPC não compra',
};
/** Abas e a ordem das seções na tela. */
export const TABS = [
	['of', 'Ofícios', [1, 2, 3, 4, 5, 6, 7, 8]],
	['cons', 'Consumíveis', [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]],
	['caixa', 'Caixas', [31, 32, 33, 34]],
	['pet', 'Pets', [41, 42, 43, 44]],
	['eq', 'Equipamentos', [51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62]],
	['resto', 'Quest e outros', [71, 72, 73, 74]],
];
/** Ofícios com selo no slot: letra e a chave da lista "usado em" do servidor. */
export const OFICIOS = [[2, 'C', 'coz'], [3, 'A', 'alq'], [4, 'F', 'fer'], [5, 'T', 'tec']];
const TAB_OF = Object.fromEntries(TABS.flatMap(([k, , l]) => l.map(s => [s, k])));
const CRAFT = new Set(OFICIOS.map(o => o[0]));
/** Do uso mais direto para o mais fraco: o que se usa vem antes do material, e o que só uma habilidade gasta fica por último. */
const RANK = [41, 42, 44, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 31, 32, 33, 34, 14, 15, 11, 12, 13, 16, 17, 18, 19, 21, 2, 3, 4, 5, 6, 7, 8, 43, 20, 71, 72, 73, 74];
const FIRST = { 537: 43 };   // Pet Food também cura, mas é comida de pet

export const tabOf = code => TAB_OF[code] || 'resto';

const pref = Preferences.get('TudoUso', { items: {} }, 1.0);
if (!pref.items || typeof pref.items !== 'object') pref.items = {};
const listeners = new Set();
let cache = new Map();
const emit = () => { cache = new Map(); listeners.forEach(fn => { try { fn(); } catch (e) { console.error('[TudoUso]', e); } }); };
const store = () => { try { pref.save(); } catch (_e) { /* cheio */ } ClientData.touch('usos'); emit(); };

ClientData.bind('usos', {
	owner: () => Number(Session.AID) || 0,
	read: () => Object.fromEntries(Object.entries(pref.items).filter(([k, v]) => /^\d+$/.test(k) && /^[atm0-9.]+$/.test(v))),
	apply(data) {
		pref.items = {};
		for (const k of Object.keys(data)) if (/^\d+$/.test(k)) pref.items[k] = String(data[k]);
		try { pref.save(); } catch (_e) { /* cheio */ }
		emit();
	},
});

function change(id) {
	const out = { add: new Set(), del: new Set(), main: 0 };
	for (const p of String(pref.items[id] || '').split('.')) {
		const n = Number(p.slice(1));
		if (!SECAO[n]) continue;
		if (p[0] === 'a') out.add.add(n);
		else if (p[0] === 't') out.del.add(n);
		else if (p[0] === 'm') out.main = n;
	}
	return out;
}
function write(id, c) {
	const text = [...[...c.add].map(n => `a${n}`), ...[...c.del].map(n => `t${n}`), ...(c.main ? [`m${c.main}`] : [])].join('.');
	if (text) pref.items[id] = text; else delete pref.items[id];
	store();
}

export function of(id, auto) {
	const hit = cache.get(id);
	if (hit && hit.auto === auto) return hit;
	const c = pref.items[id] ? change(id) : null;
	let sec = c ? [...auto.filter(s => !c.del.has(s)), ...[...c.add].filter(s => !auto.includes(s))] : auto;
	if (!sec.length) sec = auto;
	const out = { auto, sec, main: c && sec.includes(c.main) ? c.main : 0, mine: !!c };
	cache.set(id, out);
	return out;
}
const many = u => u.sec.filter(s => CRAFT.has(s)).length > 1;
export function home(id, auto, tab = '*') {
	const u = of(id, auto), l = tab === '*' ? u.sec : u.sec.filter(s => TAB_OF[s] === tab);
	const mine = l.find(s => s === u.main) || (!u.main && l.find(s => s === FIRST[id]));
	if (mine) return mine;
	let best = 0, rank = 999;
	for (const s of l) { const r = RANK.indexOf(s); if (r >= 0 && r < rank) { rank = r; best = s; } }
	return best && CRAFT.has(best) && many(u) ? MANY : best;
}
export function serves(id, auto, code) {
	const u = of(id, auto);
	return code === MANY ? many(u) : u.sec.includes(code);
}
export const inTab = (id, auto, tab) => tab === '*' || of(id, auto).sec.some(s => TAB_OF[s] === tab);

/** Põe ou tira um uso. false = tirou o último: voltou ao automático. */
export function toggle(id, auto, code) {
	const c = change(id), on = of(id, auto).sec.includes(code);
	if (on) { if (auto.includes(code)) c.del.add(code); c.add.delete(code); if (c.main === code) c.main = 0; }
	else { if (!auto.includes(code)) c.add.add(code); c.del.delete(code); }
	const left = auto.some(s => !c.del.has(s)) || c.add.size > 0;
	write(id, left ? c : { add: new Set(), del: new Set(), main: 0 });
	return left;
}
export function setMain(id, auto, code) {
	const c = change(id);
	if (!of(id, auto).sec.includes(code)) return;
	c.main = code;
	write(id, c);
}
export function reset(id) { if (pref.items[id]) { delete pref.items[id]; store(); } }
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

const Uso = { TABS, SECAO, OFICIOS, MANY, tabOf, of, home, serves, inTab, toggle, setMain, reset, onChange };
globalThis.__tudoUso = Uso;
export default Uso;
