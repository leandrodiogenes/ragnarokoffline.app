/**
 * Comida dos membros na barra do Grupo (#1749): os seis espaços de cada um, o menu "o que dar" e as dicas do mouse.
 *
 * Estado: `cm` do @grupoui estado = { cid: "espaço:item:faltam:ao todo,..." } (mesa_text do servidor). O seu vem na hora pelo CozinhaMesa.
 * Pedidos: `@grupoui comida <cid> estoque <ids>` e `comida <cid> usar <id>` (grupo_extra.cpp): a mochila dele, a Kafra e, por fim, a sua.
 * No seu personagem o menu é o da barra de buffs (BuffBar.menu).
 */
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { createTip, footer, section } from 'UI/Components/Tooltips/HoverCard.js';
import Mesa, { SLOT, SLOTS } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import { EFFECT as COZINHA } from 'UI/Components/CozinhaWindow/CozinhaDados.js';
import { EFFECT as ALQUIMIA } from 'UI/Components/AlquimiaWindow/AlquimiaDados.js';
import { MODOS, LUGARES, lugarDe, pct } from './GrupoWidgetCard.js';
import { ORDEM, guiaDe } from './GrupoDesenhos.js';

const plain = id => ({ ITID: id, IsIdentified: 1 });
const nameOf = id => itemName(plain(id));
const effectOf = id => (ALQUIMIA[id] || COZINHA[id] || '').replace(/ por 60 min$/, '');
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const tempo = ms => { const s = Math.max(0, Math.round(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : m ? `${m} min` : `${s} s`; };
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// ---------------------------------------------------------------- estado
let deles = new Map(), eu = 0;   // cid -> { espaço: { item, fim, total } }
/** O `cm` que chegou agora. */
export function recebe(cm, me) {
	eu = me;
	deles = new Map(Object.entries(cm || {}).map(([cid, texto]) => [Number(cid), Object.fromEntries(String(texto).split(',').map(p => p.split(':').map(Number)).filter(p => p[0] && p[1])
		.map(([k, item, falta, total]) => [k, { item, fim: Date.now() + falta, total: Math.max(total || 0, falta) }]))]));
}
/** Quem você joga agora: os espaços dele vêm do CozinhaMesa. */
export const sou = me => { eu = me; };
/** O que está em cada espaço, sem os tempos: só isto muda o desenho na hora. */
export const chave = cm => Object.entries(cm || {}).map(([cid, t]) => `${cid}=${String(t).split(',').map(p => p.split(':').slice(0, 2).join(':'))}`).join(';');
/** { espaço: { item, falta, total } } de um personagem. */
export function de(cid) {
	const out = {}, agora = Date.now();
	for (const k of ORDEM) {
		const x = cid === eu ? Mesa.active(k) : deles.get(cid)?.[k];
		const fim = x?.fim ?? x?.end;
		if (x && fim > agora) out[k] = { item: x.item, falta: fim - agora, total: x.total };
	}
	return out;
}

const urls = new Map();   // item -> endereço do ícone ('' enquanto não chega)
/** Ícone do item, para pôr no HTML; `pronto` roda quando o endereço chega. */
export function icone(id, pronto) {
	if (!urls.has(id)) {
		urls.set(id, '');
		Promise.resolve(ItemSlot.iconUrl(plain(id))).then(u => { if (u) { urls.set(id, u); pronto?.(); } }).catch(() => {});
	}
	return urls.get(id);
}

// ---------------------------------------------------------------- menu
let vez = 0, usando = false;
const alquimia = k => k === 4 || k === 6;
/**
 * Abre a lista do que dar a um personagem neste espaço. `ask(cmd, linha)` = ponte; `aviso(texto, tipo)` = resultado na barra; `depois()` = pede o estado.
 */
export async function menu({ cid, nome, slot, seat, ask, aviso, depois }) {
	dica.hide();
	const r = seat.getBoundingClientRect(), emBaixo = r.top + r.height / 2 > innerHeight / 2;
	const lugar = { x: r.left, y: r.bottom + 6, ...(emBaixo ? { bottom: r.top - 6 } : {}) };
	if (cid === eu) return globalThis.__buffBar?.menu?.(slot, seat, lugar);
	const dono = `[data-mesa="${cid}:${slot}"]`;   // seletor, e não o elemento: a barra se redesenha com o menu aberto
	if (PopupMenu.fechou(dono)) return undefined;   // o clique no espaço com o menu aberto só fecha (#1921)
	const minha = ++vez, ids = Object.keys(SLOT).filter(id => SLOT[id] === slot);
	seat.classList.add('espere');
	let got = null, erro = '';
	try {
		const t = String(await ask('grupoui', `comida ${cid} estoque ${ids.join(',')}`, 8000)), corte = t.indexOf('|');
		if (t.slice(0, corte) === 'ok') got = JSON.parse(t.slice(corte + 1)); else erro = t.slice(corte + 1);
	} catch { erro = 'O servidor não respondeu.'; }
	seat.classList.remove('espere');
	if (minha !== vez) return undefined;
	if (!got) return aviso(erro || 'O servidor não respondeu.', 'bad');
	const agora = de(cid)[slot], lista = new Map();
	const soma = (id, campo, n) => { if (!lista.has(id)) lista.set(id, { id, dele: 0, kafra: 0, sua: 0 }); lista.get(id)[campo] += n; };
	for (const [id, n] of Object.entries(got.m || {})) soma(Number(id), 'dele', n);
	for (const [id, paginas] of Object.entries(got.k || {})) for (const [, n] of paginas) soma(Number(id), 'kafra', n);
	for (const [id, n] of Object.entries(got.s || {})) soma(Number(id), 'sua', n);
	const linhas = [...lista.values()].filter(x => x.dele + x.kafra + x.sua > 0)
		.sort((a, b) => (b.id === agora?.item) - (a.id === agora?.item) || !!b.dele - !!a.dele || nameOf(a.id).localeCompare(nameOf(b.id)));
	const quanto = x => [x.dele && `Mochila ×${fmt(x.dele)}`, x.kafra && `Kafra ×${fmt(x.kafra)}`, x.sua && `Sua ×${fmt(x.sua)}`].filter(Boolean).join(' · ');
	return PopupMenu.open(lugar.x, lugar.y, [
		{ title: agora ? `${nome} · ${SLOTS[slot]}: ${nameOf(agora.item)}, faltam ${tempo(agora.falta)}` : `${nome} · ${SLOTS[slot]}: espaço livre` },
		...linhas.map(x => ({ label: `${agora ? x.id === agora.item ? 'Renovar' : 'Trocar por' : 'Dar'} ${nameOf(x.id)}`, item: x.id, detail: effectOf(x.id), note: quanto(x), action: () => dar({ cid, nome, id: x.id, ask, aviso, depois }) })),
		!linhas.length && { label: 'Nada nas mochilas nem na Kafra para este espaço', disabled: true },
		got.b ? { label: 'Kafra ocupada: pode faltar item', icon: '⚠', disabled: true } : null,
		'-',
		{ label: `Abrir a ${alquimia(slot) ? 'Alquimia' : 'Cozinha'}`, icon: alquimia(slot) ? '⚗' : '🍲', action: () => (alquimia(slot) ? globalThis.__alquimiaWindow : globalThis.__cozinhaWindow)?.open() },
	], { wide: true, dono, bottom: lugar.bottom });
}
async function dar({ cid, nome, id, ask, aviso, depois }) {
	if (usando) return;
	usando = true;
	let t = '';
	try { t = String(await ask('grupoui', `comida ${cid} usar ${id}`, 8000)); } catch { t = 'err|O servidor não respondeu.'; }
	usando = false;
	const ok = t.startsWith('ok|');
	aviso(ok ? `${nome} usou ${nameOf(id)}${t === 'ok|2' ? ', da sua mochila' : t === 'ok|1' ? ', da Kafra' : ''}.` : t.slice(t.indexOf('|') + 1), ok ? 'ok' : 'bad');
	depois?.();
}

// ---------------------------------------------------------------- dicas do mouse
let fonte = () => null;   // cid -> { m, ctx, mapa }
/** Liga a ficha dos cartões e a dica dos espaços à barra. `quem(cid)` = { m, ctx, mapa } de quem está nela. */
export function ligaDicas(root, quem) {
	fonte = quem;
	dica.delegate(root, '[data-mesa],.est,.bts,.gn [data-cid]', n => (n.dataset.mesa ? `s:${n.dataset.mesa}` : n.classList.contains('est') || n.classList.contains('bts') ? null : `m:${n.dataset.cid}`));
}
export const dica = createTip('grupo', { selector: '[data-tip-grupo]', idOf: n => n.dataset.tipGrupo });
const parte = id => { const [t, cid, k] = String(id).split(':'); return { espaco: t === 's' ? Number(k) : 0, cid: Number(cid), ...(fonte(Number(cid)) || {}) }; };
const linha = (a, b, cls) => { const r = el('div', 'row'); r.append(el('span', 't', a), el('span', `r ${cls || ''}`, b)); return r; };
dica.addSection({ id: 'head', order: 0, label: 'Nome', render(id) {
	const { espaco, cid, m, ctx } = parte(id);
	if (!m) return null;
	const h = el('div', 'h'), n = el('div', 'n');
	const x = espaco ? de(cid)[espaco] : null;
	if (espaco) n.append(el('b', '', x ? nameOf(x.item) : `${SLOTS[espaco]}: espaço livre`), el('div', 'l1', `${m[1]} · ${SLOTS[espaco]}`), el('div', 'l2', x ? `Faltam ${tempo(x.falta)}` : alquimia(espaco) ? 'Espaço da Alquimia' : 'Espaço da Cozinha'));
	else n.append(el('b', '', m[1]), el('div', 'l1', ctx.classe(m[2])), el('div', 'l2', `Nível ${m[3]}/${m[4]}`));
	h.append(n);
	return h;
} });
dica.addSection({ id: 'agora', order: 10, label: 'Situação', render(id) {
	const { espaco, cid, m, ctx, mapa } = parte(id);
	if (!m || m.falta) return null;
	if (espaco) {
		const x = de(cid)[espaco];
		if (!x) return null;
		const s = section('O que está dando');
		s.append(el('div', 'desc', effectOf(x.item)));
		return s;
	}
	const s = el('div', 's'), l = lugarDe(m), q = guiaDe(m, ctx), p = pct(m[20], m[21]);
	s.append(linha('Agora', m[11] ? 'caído' : cid === ctx.me ? 'jogando' : l === 2 ? ctx.missao(m[23]) : l ? LUGARES[l][1].toLowerCase() : m[13] || MODOS[m[12] || 0][0].toLowerCase(), m[11] ? 'bad' : ''));
	if (q) s.append(linha('Segue', q[1]));
	s.append(linha('Mapa', mapa), linha('HP', `${fmt(m[5])} / ${fmt(m[6])}`), linha('SP', `${fmt(m[7])} / ${fmt(m[8])}`), ...(m[29] > 0 ? [linha('AP', `${fmt(m[28])} / ${fmt(m[29])}`)] : []), linha('Zeny', fmt(m[17])), linha('Mochila', `${fmt(m[18])} / ${fmt(m[19])}`), linha('Peso', `${p}%${p >= 90 ? ', não ataca' : p >= 70 ? ', não regenera' : ''}`, p >= 70 ? 'bad' : ''));
	return s;
} });
dica.addSection({ id: 'comida', order: 20, label: 'Comida', render(id) {
	const { espaco, cid, m } = parte(id);
	if (!m || m.falta || espaco) return null;
	const v = de(cid), s = section('Comida');
	for (const k of ORDEM) s.append(linha(v[k] ? nameOf(v[k].item) : SLOTS[k], v[k] ? tempo(v[k].falta) : 'livre'));
	return s;
} });
dica.addSection({ id: 'foot', order: 99, label: 'Linha de atalhos', render: id => footer('grupo', [String(id).startsWith('s:') ? 'Clique para escolher o que usar' : parte(id).cid === eu ? 'Botão direito: mais opções' : 'Clique: jogar com ele · botão direito: mais opções'], { more: false }) });
