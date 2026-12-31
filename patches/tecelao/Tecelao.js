/**
 * UI/Components/TecelaoWindow/Tecelao.js — os dados e as contas do Tecelão (épico 91), sem tela. A janela (TecelaoWindow.js) e o admin (TecelaoAdmin.js) leem daqui.
 * O servidor confere e gasta tudo; aqui se refaz a mesma conta para mostrar. Protocolo: tecelao.hpp.
 *
 *   T.load()   T.onChange(fn)   T.ask(linha)   T.gastar(linha) = com senha
 *   T.visuais Map id -> { id, raro: 0 comum | 1 raro | 2 lendário, on }   T.fios [{ id, tec, mobs: [[monstro, mapa]] }] (sem mobs = vem de dungeon)   T.tecidos [id, id, id, brocado]   T.v(chave) = configuração de agora
 *   T.tec(chave) = valor da técnica no nível de agora, 0 = não aprendeu; T.nvTec(chave) = o nível dela   T.st.desfia = { visual: quantos dá para desfiar }
 *   T.RARO = nomes das raridades; T.pedeTxt(id, raro?) = os tecidos em texto; T.menuRaro(id, agora, fn) = as três opções para o PopupMenu
 *   T.direto(id) = { gasta: [[material, qtd]], teceu: [3 tecidos e brocado], falta } = o que o Fazer gasta tecendo antes o que falta (#1778)
 *   T.contaMeta(ids) = { total: Map, nt: tecidos que faltam, fios: [{ f, q: precisa, h: tem }] }   T.colecoes() = [{ n, nome, lend, ids, tem: [ids], recebeu }] (#1782)
 *   T.pede(id, raro?) e T.pedeTec(k, n) -> [[material, qtd]], com DUST e ZENY no lugar do id   T.falta(lista)   T.tem(id) = já está no Armário
 */
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import { stockOf } from 'UI/Components/CraftKit/CraftKit.js';
import { DUST, ZENY } from 'UI/Components/CraftKit/OficioTela.js';
import { mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';

/** O fio do brocado: vem do baú da Dawn and Dusk. */
export const ECLIPSE = 59874;
let transport = null, loading = null, stock = null;
export let cat = null, st = null, visuais = new Map(), fios = [], tecidos = [], error = '';
const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of listeners) { try { fn(what); } catch (e) { console.error('[Tecelao]', e); } } };
export function setTransport(fn) { transport = fn; }
export async function ask(line, timeout = 20000) {
	if (!transport) throw Error('Servidor indisponível.');
	const text = String(await transport('tecui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '1');
}
export async function gastar(line) {
	const key = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
	try { return await ask(`${line} ${key}`); } catch (e) {
		if (!/timeout|tempo|timed/i.test(e.message)) throw e;
		return ask(`${line} ${key}`);
	}
}
/** Kafra ligada ou não: preferência da janela. */
export const prefs = { kafra: true };
export function load() {
	return loading ||= (async () => {
		const now = await ask(`estado ${prefs.kafra ? 1 : 0}`);
		if (!cat || cat.v !== now.cat) {
			cat = await ask('catalogo');
			fios = cat.f.map(([id, tec, mobs]) => ({ id, tec, mobs }));
			tecidos = cat.b ? [...cat.t, cat.b[0]] : cat.t;   // o 4º é o dos lendários (#1521); servidor antigo não tem
			if (cat.b) fios.push({ id: ECLIPSE, tec: 3, mobs: [] });
			visuais = new Map(cat.i.map(([id, raro, on]) => [id, { id, raro: +raro, on: !!on }]));
		}
		st = now;
		stock = stockOf(now, prefs.kafra);
		error = '';
		emit('estado');
		return now;
	})().catch(e => { error = e.message; emit('erro'); throw e; }).finally(() => { loading = null; });
}
let later = 0;
export function catalogChanged() { if (!cat) return; clearTimeout(later); later = setTimeout(() => load().catch(() => {}), 500); }
export function forget() { st = null; stock = null; }

// ---------------------------------------------------------------- contas (as mesmas do servidor)
export const v = k => cat?.cfg[k]?.[0] ?? 0;
/** Quanto vale uma técnica (#1711) no nível de agora; 0 = ainda não aprendeu. */
export const tec = k => { const t = cat?.tec?.find(x => x[1] === k); return t && st && st.lv >= t[0] ? t[2] : 0; };
export const nvTec = k => cat?.tec?.find(x => x[1] === k)?.[0] || 0;
/** O fio cai 1 em N mortes, já com o Olho de fio. */
export const chanceFio = () => Math.round(v('chance') * 100 / (100 + tec('olho')));
const menos = (n, k) => Math.floor(n * (100 - tec(k)) / 100);
export const nome = m => (m === DUST ? 'Essence Dust' : m === ZENY ? 'Zeny' : Banco.name(m));
export const tecDe = id => id % 3;
const list = l => l.filter(([, n]) => n > 0);
export function pede(id, raro = visuais.get(id)?.raro || 0) {
	if (raro === 2) return list([[tecidos[3], v('lend')], [DUST, menos(v('ldust'), 'fregues')], [ZENY, menos(v('lzeny'), 'fregues')]]);
	const n = v(raro ? 'raro' : 'comum');
	return list([...tecidos.slice(0, 3).map((t, k) => [t, raro ? Math.floor(n / 3) + (k < n % 3 ? 1 : 0) : tecDe(id) === k ? n : 0]), [DUST, menos(v(raro ? 'rdust' : 'cdust'), 'fregues')], [ZENY, menos(v(raro ? 'rzeny' : 'czeny'), 'fregues')]]);
}
export const RARO = ['Comum', 'Raro', 'Lendário'];
export const pedeTxt = (id, raro = visuais.get(id)?.raro || 0) => [`${v('comum')} ${nome(tecidos[tecDe(id)])}`, 'os três tecidos', `${v('lend')} ${nome(tecidos[3])}`][raro];
/** As três raridades como opções de menu, com o que cada uma pede; a de agora ganha o ✓. */
export const menuRaro = (id, agora, fn) => RARO.map((label, r) => ({ label, checked: r === agora, note: pedeTxt(id, r), action: () => { if (r !== agora) fn(r); } }));
export const pedeTec = (k, n = 1) => (k === 3 ? list([...cat.b[1].map(([m, q]) => [m, q * n]), [DUST, v('bdust') * n]]) : list([...fios.filter(f => f.tec === k).map(f => [f.id, v('fio') * n]), [DUST, menos(v('tdust'), 'linha') * n]]));
export const have = m => (m === DUST ? st?.dust : m === ZENY ? st?.zeny : stock?.have(m)) || 0;
export const falta = l => l.filter(([m, n]) => have(m) < n);
export const dapara = k => Math.max(0, Math.min(...pedeTec(k).map(([m, n]) => Math.floor(have(m) / n))));
export const tem = id => { const l = Armario.look(id); return !!l && !!Armario.data?.have.has(l.key); };
/** O que o Fazer gasta: os tecidos que faltam viram os fios e o Dust que os fazem (a mesma conta do tece_o_que_falta). Servidor antigo não tece junto. */
export function direto(id) {
	const teceu = [0, 0, 0, 0], g = new Map(pede(id));
	for (const k of cat?.c ? [3, 0, 1, 2] : []) {   // o brocado primeiro: ele também pede tecido
		const t = tecidos[k], n = g.get(t) || 0, lack = Math.max(0, n - have(t));
		if (!lack) continue;
		if (n > lack) g.set(t, n - lack); else g.delete(t);
		for (const [m, q] of pedeTec(k, lack)) g.set(m, (g.get(m) || 0) + q);
		teceu[k] = lack;
	}
	const gasta = [...g].sort((a, b) => (typeof b[0] === 'number') - (typeof a[0] === 'number'));   // Dust e zeny no fim
	return { gasta, teceu, falta: falta(gasta) };
}
/** Tudo o que a meta pede e os fios que ainda faltam para ela. */
export function contaMeta(ids) {
	const total = new Map();
	for (const id of ids) for (const [m, n] of pede(id)) total.set(m, (total.get(m) || 0) + n);
	const broc = tecidos[3] ? Math.max(0, (total.get(tecidos[3]) || 0) - have(tecidos[3])) : 0;
	if (broc) for (const [m, n] of pedeTec(3, broc)) if (tecidos.includes(m)) total.set(m, (total.get(m) || 0) + n);   // o brocado também pede tecido
	const lack = tecidos.map(t => Math.max(0, (total.get(t) || 0) - have(t)));
	return { total, nt: lack.reduce((a, b) => a + b, 0), fios: fios.map(f => ({ f, q: lack[f.tec] * v(f.tec === 3 ? 'bfio' : 'fio'), h: have(f.id) })).filter(x => x.q) };
}
/** As coleções com algum visual que o Tecelão ainda faz. `n` = o número dela no servidor. */
export const colecoes = () => (cat?.c || []).map(([nome, lend, ids], n) => ({ n, nome, lend: !!lend, ids, tem: ids.filter(tem), recebeu: !!st?.col?.includes(n) })).filter(c => c.ids.length);
/** 2 já tem, 1 dá para fazer agora (tecendo o que falta), 0 falta material. */
export const marca = id => (tem(id) ? 2 : direto(id).falta.length ? 0 : 1);
/** Mortes do monstro certo, do zero. */
export const abatesTec = () => fios.filter(f => f.tec === 0).length * v('fio') * chanceFio();
export const abates = id => pede(id).reduce((n, [m, q]) => n + (m === tecidos[3] ? q * 2 : tecidos.includes(m) ? q : 0), 0) * abatesTec();
export const mapa = m => mapLabel(m);
export const mob = m => mobName(m);
export const longe = () => !!st?.npc.on && !st.npc.ok;

/** O fio, para mostrar: quem dá e onde. */
export const mobs = f => f.mobs.map(([m]) => mobName(m)).join(' e ');
export const onde = f => [...new Set(f.mobs.map(([, m]) => mapLabel(m)))].join(' e ');
export function origem(m) {
	const f = fios.find(x => x.id === m);
	if (m === ECLIPSE) return 'baú da Dawn and Dusk';
	return f ? `${mobs(f)}, 1 em ${chanceFio().toLocaleString('pt-BR')}` : tecidos.includes(m) ? 'aba Tear' : m === DUST ? 'Reciclagem' : '';
}

const T = {
	get cat() { return cat; }, get st() { return st; }, get visuais() { return visuais; }, get fios() { return fios; }, get tecidos() { return tecidos; }, get error() { return error; },
	setTransport, ask, gastar, load, onChange, catalogChanged, forget, prefs, v, tec, nvTec, chanceFio, nome, tecDe, RARO, pedeTxt, menuRaro, pede, pedeTec, have, falta, dapara, tem, marca, direto, contaMeta, colecoes, abatesTec, abates, longe, mapa, mob, mobs, onde, origem,
};
export default T;
