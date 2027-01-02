/**
 * ItemGuard — proteções de item contra a reciclagem automática e o Auto Sell (#284, #285, #288).
 *
 * Quem decide é o servidor (third-party/midgard/.../item_guard.hpp, ponte @guardui). Aqui ficam a cópia
 * das proteções da conta, para a janela avisar e o slot mostrar a marca laranja (ItemBadges, #287). Quem edita é a janela
 * Proteções (patches/protecoes/, #1885), a mesma para a Reciclagem, o Auto Sell e o Filtro de Loot.
 *
 *   import ItemGuard, { RECYCLE, SELL } from 'UI/Components/ItemGuard/ItemGuard.js';
 *   ItemGuard.reasons(item, RECYCLE)   // [{ code: 'kafra' | 'card' | 'affix' | 'perfect' | 'pct' | 'combo' | 'refine', text }]
 *   ItemGuard.guarded(item)            // algum motivo, em qualquer módulo
 *   ItemGuard.active(LOOT)             // alguma regra de afixo vale neste módulo?
 *   ItemGuard.openPanel(RECYCLE)       // abre a janela Proteções, contando para este módulo
 *   ItemGuard.onChange(fn)             // fn('rules') = regras lidas ou mudadas; fn('inv') = só as marcas da mochila
 *
 * Motivos:
 *  - kafra: equipamento da mochila que já saiu da Kafra ou foi marcado à mão no menu do item (#290); o servidor diz
 *    quais posições; liga/desliga por módulo;
 *  - affix: afixo da lista da conta, com valor mínimo opcional, nos módulos marcados;
 *  - perfect / pct: qualquer afixo a partir de X% do máximo que dá para alcançar (100% = perfect), nos módulos marcados (#319, #1885);
 *  - combo: N ou mais afixos favoritos (★) no mesmo item, cada um com pelo menos X% do máximo (#1885);
 *  - refine: refinado (+1 ou mais). A automática e o Auto Sell por ID já não tocavam nele; aqui só aparece.
 *  - card: equipamento com carta, encantamento ou Selo (#1282). Uma chave só para a conta, ligada de fábrica, e a única que vale
 *    também para a ação À MÃO: vender no NPC, Mercado, descartar, chão e extrair afixos. Janela que faz o item sair do jogador
 *    pergunta por `ItemGuard.cardLock(item)` ('' ou o texto do aviso); o servidor recusa de novo.
 * A marca da Kafra vale para o objeto da Mochila e para o item vestido (getWorn, scripts/mochila/cartas.py).
 * A transport vem da ReciclagemWindow (setTransport). Instalado por scripts/mochila/item_slot.py.
 */
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import Session from 'Engine/SessionStorage.js';
import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';
import { affixesOf, isPerfect, META } from 'UI/Components/AffixRarity/AffixRarity.js';
import { affixName } from 'UI/Components/ItemGrid/ItemGrid.js';

export const RECYCLE = 1, SELL = 2, BOTH = 3;
/** Filtro de Loot (épico 48): afixo protegido e afixo perfeito passam pelo filtro. A marca da Kafra não vale nele. */
export const LOOT = 4, ALL = 7;
const INDEX = 2;                    // índice do client = servidor + 2
const GEAR = new Set([4, 5, 12]);   // armadura, arma, shadow
const COLOR = '#ff8a1f';            // marca laranja do slot (#287)

let ask = null, gid = 0, busy = false, off = false, invTimer = 0, hooked = null;
const state = { kafra: BOTH, any: { on: false, mods: BOTH, pct: 100 }, combo: { on: false, mods: BOTH, pct: 70, n: 2 }, fav: new Set(), card: true, affix: new Map(), inv: new Set() };
const listeners = new Set();

function changed(what) {
	ItemBadges.refreshFlags();
	for (const fn of listeners) try { fn(what); } catch (e) { console.error('[ItemGuard]', e); }
}
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setTransport(fn) { ask = fn; }

async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('guardui', line, 10000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}
function take(raw) {
	state.kafra = Number(raw.kafra) & BOTH;
	const [on, mods, pct] = raw.geral || [Number(raw.perfect) > 0 ? 1 : 0, Number(raw.perfect) || BOTH, 100];   // servidor sem #1885: só o perfeito
	state.any = { on: !!on, mods: mods & ALL, pct };
	if (raw.combo) state.combo = { on: !!raw.combo[0], mods: raw.combo[1] & ALL, pct: raw.combo[2], n: raw.combo[3] };
	state.fav = new Set(raw.fav || []);
	state.card = raw.card === undefined || !!Number(raw.card);   // servidor sem #1282 não manda: ligada, só o client segura
	state.affix = new Map((raw.affix || []).map(([opt, min, mods]) => [opt, { min, mods }]));
	state.inv = new Set((raw.inv || []).map(i => i + INDEX));
	changed('rules');
}
export async function load() {
	const mine = Session.GID;
	try {
		const raw = await request('get');
		if (mine !== Session.GID) return;
		gid = mine;
		take(raw);
	} catch (error) {
		// Servidor sem @guardui (build antigo): para de perguntar. Outra falha (troca de mapa) tenta de novo.
		if (/desconhecid|unknown/i.test(error.message)) { off = true; gid = mine; }
		throw error;
	}
}
async function readInv() {
	if (!ask || off || !gid || gid !== Session.GID) return;
	try {
		const list = await request('inv');
		if (gid !== Session.GID) return;
		state.inv = new Set(list.map(i => i + INDEX));
		changed('inv');
	} catch (_e) { /* troca de mapa: a próxima mudança da mochila pergunta de novo */ }
}
/** Relê as posições marcadas logo depois de entrar equipamento; 200 ms ainda juntam uma retirada em lote numa leitura. */
function soon(ms = 200) { clearTimeout(invTimer); invTimer = setTimeout(readInv, ms); }

/**
 * O mesmo objeto que a mochila guarda nessa posição, ou o item vestido (a janela de Equipamento tem a lista dela,
 * mas o índice é o mesmo da mochila no servidor). A Kafra e o carrinho têm os seus objetos: ali a marca da Kafra não vale.
 */
function inBag(item) {
	if (!item) return false;
	try { if (Inventory.getItemByIndex(item.index) === item) return true; } catch (_e) { /* mochila ainda não montada */ }
	try { return Equipment.getUI().getWorn(item.index) === item; } catch (_e) { return false; }
}
const isGear = item => GEAR.has(Number(item?.type));

/** Maior valor que alguma fonte do jogo alcança, nunca acima do perfeito (0 = efeito fixo). O servidor usa o mesmo: affix_top. */
export const topOf = opt => Number(META?.[opt]?.top || META?.[opt]?.ceil) || 0;
/** Valor que vale `pct`% do máximo do afixo; 0 = efeito fixo (igual ao affix_at do item_guard.cpp). */
export const affixAt = (opt, pct) => { const top = topOf(opt); return top > 0 ? Math.max(1, Math.floor((top * pct + 99) / 100)) : 0; };
const optText = (opt, value) => affixName(opt).replace(/\bN\b/, String(value));

const SPECIAL = new Set([0x00ff, 0x00fe, 0xff00]);   // forjado, criado e pet: a posição guarda outra coisa, não carta
/** Tem carta, encantamento ou Selo em alguma das quatro posições? */
export function hasCard(item) {
	const s = item?.slot;
	return !!s && !SPECIAL.has(Number(s.card1)) && ['card1', 'card2', 'card3', 'card4'].some(k => Number(s[k]) > 0);
}
/** #1282: '' = pode sair do jogador; senão, o aviso para mostrar. Vale para qualquer origem (mochila, Kafra, Armazém do Mercado). */
export const cardLock = item => state.card && isGear(item) && hasCard(item)
	? 'Item com carta está protegido: tire a carta ou desligue em Proteções (janela Reciclagem ou Auto Sell).' : '';
export const cardOn = () => state.card;
export async function setCard(on) {
	try { take(await request(`card ${on ? 1 : 0}`)); }
	catch (error) { throw /desconhecid/i.test(error.message) ? Error('O servidor ainda não tem esta opção: ele precisa ser atualizado.') : error; }
}

/** Por que o módulo (RECYCLE, SELL ou BOTH = qualquer um) não mexe sozinho neste item. */
export function reasons(item, module = BOTH) {
	const out = [];
	if (!item || !isGear(item)) return out;
	if ((state.kafra & module) && inBag(item) && state.inv.has(item.index)) out.push({ code: 'kafra', text: 'marcado (saiu da Kafra ou à mão)' });
	if ((module & BOTH) && cardLock(item)) out.push({ code: 'card', text: 'tem carta equipada' });
	for (const o of affixesOf(item)) {
		const rule = state.affix.get(Number(o.index));
		if (rule && (rule.mods & module) && Number(o.value) >= rule.min) out.push({ code: 'affix', opt: Number(o.index), text: `afixo protegido: ${optText(o.index, o.value)}` });
	}
	const top = state.any.on && (state.any.mods & module) && affixesOf(item).find(o => { const least = affixAt(Number(o.index), state.any.pct); return least > 0 && Number(o.value) >= least; });
	if (top) out.push({ code: state.any.pct === 100 ? 'perfect' : 'pct', opt: Number(top.index), text: `afixo ${isPerfect(top) ? 'perfeito' : `a ${Math.floor(Number(top.value) / topOf(Number(top.index)) * 100)}% do máximo`}: ${optText(top.index, top.value)}` });
	const good = state.combo.on && (state.combo.mods & module) ? affixesOf(item).filter(o => state.fav.has(Number(o.index)) && Number(o.value) >= affixAt(Number(o.index), state.combo.pct)) : [];
	if (good.length >= state.combo.n) out.push({ code: 'combo', opt: Number(good[0].index), text: `${good.length} afixos favoritos juntos` });
	const refine = Number(item.RefiningLevel) || 0;
	if (refine > 0) out.push({ code: 'refine', text: `refinado +${refine}` });
	return out;
}
export const guarded = (item, module = BOTH) => reasons(item, module).length > 0;
export const describe = (item, module = BOTH) => reasons(item, module).map(r => r.text).join('; ');
export const kafraBits = () => state.kafra;
export const affixRules = () => [...state.affix].map(([opt, r]) => ({ opt, ...r }));

export async function setAffix(opt, min, mods) { take(await request(`set ${opt} ${Math.max(0, Math.floor(min) || 0)} ${mods & ALL}`)); }
export async function setKafra(bits) { take(await request(`kafra ${bits & BOTH}`)); }

// ---- regras da #1885. Servidor de antes dela responde "Pedido desconhecido".
const modern = async line => { try { return await request(line); } catch (error) { throw /desconhecid/i.test(error.message) ? Error('O servidor ainda não tem esta opção: ele precisa ser atualizado.') : error; } };
/** Alguma regra de afixo ligada neste módulo? */
export const active = module => (state.any.on && !!(state.any.mods & module)) || (state.combo.on && !!(state.combo.mods & module)) || [...state.affix.values()].some(r => r.mods & module);
export const anyRule = () => ({ ...state.any });
export const comboRule = () => ({ ...state.combo });
export const favs = () => new Set(state.fav);
export async function setAny({ on, mods, pct }) { take(await modern(`geral ${on ? 1 : 0} ${mods & ALL} ${pct}`)); }
export async function setCombo({ on, mods, pct, n }) { take(await modern(`combo ${on ? 1 : 0} ${mods & ALL} ${pct} ${n}`)); }
export async function setFav(opts, on) { if (opts.length) take(await modern(`fav ${on ? 1 : 0} ${opts.join(',')}`)); }
/** Várias linhas num pedido: [{ opt, min, mods }]; mods 0 apaga. */
export async function setBatch(rules) { if (rules.length) take(await modern(`lote ${rules.map(r => `${r.opt}:${Math.max(0, Math.floor(r.min) || 0)}:${r.mods & ALL}`).join(',')}`)); }
/** O que veio para a conta em até 30 dias: { monstros, caixas, uso }. monstros e caixas = { dias, itens: [[[opção, valor], ...], ...] }; uso = Map(opção → peças vestidas). */
export async function history() {
	const raw = await modern('caiu');
	const le = (dias, texto) => ({ dias: dias || 0, itens: texto ? texto.split(';').map(i => i.split(',').map(a => a.split(':').map(Number))) : [] });
	return { monstros: le(raw.dias, raw.itens), caixas: le(raw.dcaixas, raw.caixas), uso: new Map(raw.uso) };
}

/** Menu do item (#290): equipamento da Mochila ou vestido pode receber ou perder a marca à mão. */
export const canMark = item => !!item && isGear(item) && inBag(item);
export const isMarked = item => canMark(item) && state.inv.has(item.index);
export async function setMark(item, on) {
	if (!canMark(item)) throw Error('Só equipamento da mochila ou vestido.');
	const list = await request(`mark ${item.index - INDEX} ${on ? 1 : 0}`);
	state.inv = new Set(list.map(i => i + INDEX));
	changed('inv');
}

// ---------------------------------------------------------------- mochila e personagem
function hook() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hooked) return;
	// Só a entrada de equipamento relê do servidor. A saída não mexe na marca: equipar também tira o item da lista
	// da Mochila do client, e a posição no servidor continua a mesma (apagar aqui sumia com a marca ao equipar).
	// Posição que ficou vaga e recebeu outra coisa não confunde: só equipamento ganha a marca, e equipamento novo relê.
	for (const key of ['addItem', 'setItems']) {
		const original = ui[key];
		if (typeof original !== 'function') continue;
		ui[key] = function (...args) {
			const result = original.apply(this, args);
			if (key === 'setItems' || isGear(args[0])) soon();
			return result;
		};
	}
	hooked = ui;
}
setInterval(() => {
	hook();
	if (!ask || busy || !Session.Entity || !Session.GID || Session.GID === gid) return;
	if (off && gid === Session.GID) return;
	busy = true;
	load().catch(() => {}).finally(() => { busy = false; });
}, 1500);

ItemBadges.addFlag('guard', { color: COLOR, rank: 10, label: 'Protegido da venda e da reciclagem automáticas (com carta: também à mão)', test: item => guarded(item) });

/** Abre a janela Proteções (patches/protecoes/, #1885). `from` = de onde veio: RECYCLE, SELL ou LOOT (a conta do rodapé e o destaque). */
export function openPanel(from = RECYCLE) { globalThis.__protecoesWindow?.open(from); }

const ItemGuard = { RECYCLE, SELL, BOTH, LOOT, ALL, reasons, guarded, describe, active, kafraBits, affixRules, anyRule, comboRule, favs, topOf, affixAt, setAffix, setBatch, setFav, setAny, setCombo, history, setKafra, hasCard, cardLock, cardOn, setCard, canMark, isMarked, setMark, load, setTransport, onChange, openPanel };
globalThis.__itemGuard = ItemGuard;
export default ItemGuard;
