/**
 * UI/Components/CaixasWindow/CaixasApi.js — a conversa com o módulo `caixas` (#943), usada pela janela Caixas e pela aba Caixas do
 * Editor de itens. As listas moram só no servidor (caixas.hpp); quem muda avisa a outra janela por aqui.
 *
 *   await CaixasApi.call('pool 2912355 0')      // JSON da resposta; lança o erro do servidor
 *   await CaixasApi.load()                      // lê a config (e descobre as caixas criadas); CaixasApi.learn(cfg) se já a tem
 *   CaixasApi.boxes()                           // [{ k: 't6' | 'arsenal' | '2912355'..., t: nome, g: 'ARPG' | 'Novas' | 'Criadas', rule?, own? }]
 *   CaixasApi.stacks(id)                        // o item empilha? (só então vale a quantidade)
 *   CaixasApi.onChange(fn)  CaixasApi.changed(quem)   // fn(quem) quando uma lista muda pela outra janela
 *
 * O transporte chega pela ponte (`setTransport` da CaixasWindow, registrada no ExtensionBridge).
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';

export const CMD = 'caixasui';
const FIXED = [
	...[1, 2, 3, 4, 5, 6].map(t => ({ k: `t${t}`, t: `Caixa ARPG T${t}`, g: 'ARPG' })),
	{ k: 'arsenal', t: 'Arsenal', g: 'Novas', rule: 'ars' },
	{ k: 'relicario', t: 'Relicário', g: 'Novas', rule: 'rel' },
	{ k: 'cos_comum', t: 'Costume · comum', g: 'Novas' },
	{ k: 'cos_raro', t: 'Costume · raro', g: 'Novas' },
	{ k: 'shadow', t: 'Caixa de Shadow', g: 'Novas' },
];
let ask = null, own = [];
const listeners = new Set();

export function setTransport(fn) { ask = fn; }
export async function call(line, timeout = 8000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, timeout));
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar), body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body ? JSON.parse(body) : {};
}
/** Acha as caixas criadas numa resposta do `cfg` (chaves n<ID>_on). */
export function learn(cfg) {
	own = Object.keys(cfg?.c || {}).map(k => /^n(\d+)_on$/.exec(k)?.[1]).filter(Boolean).sort((a, b) => a - b);
	return cfg;
}
export const load = async () => learn(await call('cfg'));
export const boxes = () => [...FIXED, ...own.map(k => ({ k, t: itemName(Number(k)) || `Caixa #${k}`, g: 'Criadas', own: true }))];
const NO_STACK = new Set(['Weapon', 'Armor', 'Shadowgear', 'Petegg', 'Petarmor']);
export const stacks = id => !NO_STACK.has(ItemMeta.get(id)?.type);
/** Arsenal e Relicário sorteiam pela classe e pelo nível de quem abre: só equipamento. '' = pode entrar. */
export const refuses = (box, id) => (box.k === String(id) ? 'é a própria caixa' : box.rule && !ItemMeta.isEquip(id) ? 'só equipamento' : '');
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function changed(who) { for (const fn of listeners) { try { fn(who); } catch (e) { console.error('[Caixas]', e); } } }

export default { CMD, setTransport, call, learn, load, boxes, stacks, refuses, onChange, changed };
