/**
 * UI/Components/MercadoWindow/MercadoVendaForm.js — vender um item da mochila no Mercado, compartilhado (#1020).
 *
 * Regras (usadas também pelo Vender da MercadoWindow):
 *   sellCount(item), sellStackable(item)   quantidade da pilha (pacote pode omitir `count`) e se o item empilha
 *   suggestPrice(item, ref)                um pouco abaixo da menor oferta, mais o que o refino vale (#1281: `ref.extra`)
 *   valorDe(ref)                           preço de mercado do item limpo + refino: é com ele que o comerciante compara
 *   precoBaixo(p, ref)                     abaixo de 70% do mercado: o Anunciar pede o 2º clique (#530)
 *
 * Formulário compacto (janela Mercado do item), duas linhas de altura fixa:
 *   const f = MercadoVendaForm.create(box, { mensagem: (texto, tipo) => ..., depois: () => ... });
 *   f.set({ item, ref, m, ordens })   // item = o da mochila (com index); ref = precoref; m = @mercado item; ordens = do item
 *   f.desliga('motivo')               // sem item para vender: campos desligados, o motivo no lugar da dica
 *
 * Vender na hora = vender para as ordens de compra dos comerciantes, as mais altas primeiro (só item simples da mochila).
 * Anunciar = `anunciar m<index> <qtd> <preço> <trava>`; o servidor confere tudo de novo. Item travado não vende.
 * Visual: `formCss` (somar no CSS do GUIComponent) + `.mw-btn`/`.mw-sub` do MercadoWindow.css.
 */
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';   // #1282: carta equipada
import MercadoApi, { saleLock } from './MercadoApi.js';
import { botaoConfirma } from './MercadoOfertas.js';
import { filaVenda } from './MercadoItem.js';

const fmt = n => Number(n || 0).toLocaleString('pt-BR');

// ---------------------------------------------------------------------------- regras
/** Itens que não empilham ocupam um slot; o pacote do inventário pode omitir `count`. */
export function sellCount(item) {
	return Number.isInteger(item?.count) && item.count > 0 ? item.count : 1;
}
export function sellStackable(item) {
	const type = Number.isFinite(item?.type) ? item.type : DB.getItemInfo(item?.ITID)?.type;
	return item?.count != null && ![4, 5, 7, 8, 12].includes(type);
}
/** Preço de mercado do item limpo + o que o refino vale (80% do custo médio na Forja, #1281). */
export const valorDe = ref => (ref?.P || 0) + (ref?.extra || 0);
/** Sugestão: um pouco abaixo da menor oferta limpa (ou o preço de mercado), mais o refino. */
export function suggestPrice(item, ref) {
	const base = ref.min ? Math.min(ref.min - 1, Math.round(ref.P * 1.1)) : ref.P;
	return Math.max(1, base + (item.RefiningLevel ? ref.extra || 0 : 0));
}
export const precoBaixo = (p, ref) => !!(ref?.P && p < valorDe(ref) * 0.7);
const simples = it => !it.RefiningLevel && !it.slot?.card1 && !ItemGuard.hasCard(it);

/** CSS dos dois formulários (venda e ordem): `.mf-*`. Sem crase aqui dentro (quebra o build). */
export const formCss = `
.mf { display: flex; flex-direction: column; gap: 6px; }
.mf-l1, .mf-l2 { display: flex; align-items: center; gap: 6px; height: 28px; min-width: 0; }
.mf-l1 label { color: var(--ui-tx-2); font-size: calc(var(--ui-fs) - 2px); white-space: nowrap; }
.mf-l1 input { height: 26px; padding: 0 6px; border-radius: var(--ui-r-md); border: 1px solid var(--ui-line); background: var(--ui-panel); color: var(--ui-tx); text-align: right; font: inherit; font-variant-numeric: tabular-nums; }
.mf-l1 input:disabled { opacity: .45; }
.mf-q { width: 64px; }
.mf-p { width: 104px; }
.mf-chips { display: inline-flex; gap: 3px; }
.mf-chips .mw-sub { padding: 2px 7px; font-size: calc(var(--ui-fs) - 2.5px); }
.mf-chips .mw-sub:disabled { opacity: .4; cursor: default; }
.mf-total { margin-left: auto; text-align: right; white-space: nowrap; color: var(--ui-tx-2); font-size: calc(var(--ui-fs) - 2px); }
.mf-total b { display: inline-block; min-width: 110px; color: var(--ui-zeny); font-size: calc(var(--ui-fs) + 1px); font-variant-numeric: tabular-nums; }
.mf-dica { flex: 1; min-width: 0; color: var(--ui-tx-2); font-size: calc(var(--ui-fs) - 2px); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mf-dica.aviso { color: var(--ui-warn, var(--ui-gold)); }
.mf-l2 .mw-btn, .mf-chips .mw-sub { flex: none; white-space: nowrap; }
.mf-l2 .mw-btn { min-width: 108px; }
`;

/** Pilhas simples do item na mochila (sem refino/carta, não travadas). */
function pilhas(id) {
	let list = [];
	try { list = UIManager.getComponent('Inventory')?.list || []; } catch (e) { list = []; }
	return list.filter(it => it && it.ITID === id && it.IsIdentified && !it.HireExpireDate && simples(it) && !ItemMarks.isLocked(it));
}

// ---------------------------------------------------------------------------- formulário
export function create(box, opts = {}) {
	const o = Object.assign({ mensagem() {}, depois() {} }, opts);
	box.classList.add('mf', 'mf-venda');
	box.innerHTML = `<div class="mf-l1"><label>Qtd</label><input class="mf-q" type="number" min="1"><label>Preço un.</label><input class="mf-p" type="number" min="1">
		<span class="mf-chips"><button class="mw-sub" data-c="menor" title="Um zeny abaixo do anúncio mais barato">Menor −1</button><button class="mw-sub" data-c="mercado" title="O preço de mercado">Mercado</button><button class="mw-sub" data-c="ordem" title="O que a melhor ordem de compra paga">Ordem</button></span>
		<span class="mf-total">Você recebe <b>—</b></span></div>
		<div class="mf-l2"><span class="mf-dica">&nbsp;</span></div>`;
	const $ = s => box.querySelector(s);
	const iq = $('.mf-q'), ip = $('.mf-p'), dica = $('.mf-dica');
	UiTheme.numMask?.(iq, { min: 1 });
	UiTheme.numMask?.(ip, { min: 1 });
	for (const i of [iq, ip]) i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter' && !go.disabled) go.click(); });
	let cur = null, busy = false;   // { item, sig, ref, m, ordens }

	const qtd = () => !cur?.item ? 1 : sellStackable(cur.item) ? Math.max(1, Math.min(sellCount(cur.item), Math.floor(+iq.value || 1))) : 1;
	const preco = () => Math.max(1, Math.floor(+ip.value || 0));
	const melhores = () => (cur?.ordens || []).filter(x => x.qty > 0).sort((a, b) => b.price - a.price);

	const agora = botaoConfirma('Vender na hora', () => { const p = plano(); return `+${fmt(p.z)} z?`; }, venderNaHora, 'mw-btn mf-agora');
	const go = botaoConfirma('Anunciar', () => `Abaixo do mercado: ${fmt(qtd() * preco())} z?`, anunciar, 'mw-btn buy mf-go', () => precoBaixo(preco(), cur?.ref));
	$('.mf-l2').append(agora, go);

	/** As ordens mais altas primeiro até acabar a quantidade: { linhas: [[ordem, qtd]], n, z }. */
	function plano() {
		let falta = qtd(), n = 0, z = 0;
		const linhas = [];
		for (const x of melhores()) { if (falta <= 0) break; const k = Math.min(falta, x.qty); linhas.push([x, k]); falta -= k; n += k; z += k * x.price; }
		return { linhas, n, z };
	}

	function calc() {
		if (!cur?.item) return;
		const q = qtd(), p = preco();
		$('.mf-total b').textContent = `${fmt(q * p)} z`;
		const baixo = precoBaixo(p, cur.ref), valor = valorDe(cur.ref), alto = cur.ref?.P && p > valor * 1.3;
		dica.classList.toggle('aviso', baixo || alto);
		dica.innerHTML = baixo ? `Bem abaixo do mercado (${fmt(valor)} z): o Anunciar pede o 2º clique.`
			: alto ? `Bem acima do mercado (${fmt(valor)} z): vai demorar${cur.ref.extra ? ' ou não vender' : ''}.`
			: cur.ref.extra ? `O comerciante compara com ${fmt(valor)} z: item ${fmt(cur.ref.P)} + refino ${fmt(cur.ref.extra)}.` : filaVenda(cur.m, p);
		dica.title = dica.textContent;
		const pl = plano(), refinado = !simples(cur.item);
		agora.disabled = busy || refinado || !pl.n;
		agora.title = refinado ? 'Item com refino ou carta não vai para ordem de compra: anuncie.'
			: pl.n ? `Vende ${fmt(pl.n)} para ${pl.linhas.length} ordem(ns) de compra por ${fmt(pl.z)} z (as mais altas primeiro).` : 'Ninguém quer comprar agora.';
		if (!agora.armado()) agora.solta();
		go.disabled = busy;
	}
	iq.addEventListener('input', () => { agora.solta(); go.solta(); calc(); });
	ip.addEventListener('input', () => { agora.solta(); go.solta(); calc(); });
	box.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => {
		if (!cur?.item) return;
		const c = b.dataset.c, menor = cur.m?.a?.[0]?.[0] || cur.ref?.min || 0;
		ip.value = String(c === 'menor' ? Math.max(1, (menor || cur.ref?.P || 1) - 1 + (cur.ref?.extra || 0)) : c === 'mercado' ? Math.round(valorDe(cur.ref) || 1) : melhores()[0]?.price || ip.value);
		calc();
	}));

	function desliga(motivo) {
		cur = null;
		iq.value = ''; ip.value = '';
		box.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
		agora.solta(); go.solta();
		$('.mf-total b').textContent = '—';
		dica.classList.remove('aviso');
		dica.textContent = motivo || ' ';
		dica.title = motivo || '';
	}

	function set({ item, ref, m, ordens } = {}) {
		if (!item || !ref?.P) { desliga(!ref?.P ? 'O mercado ainda não negocia este item.' : ''); return; }
		const mesmo = cur?.item && cur.item.index === item.index && cur.item.ITID === item.ITID;
		cur = { item, sig: ItemMarks.signature(item), ref, m, ordens: (ordens || []).filter(x => x.id === item.ITID) };
		box.querySelectorAll('input, button').forEach(x => { x.disabled = false; });
		iq.disabled = !sellStackable(item);
		iq.max = String(sellCount(item));
		if (!mesmo) {
			iq.value = String(sellStackable(item) ? sellCount(item) : 1);
			ip.value = String(suggestPrice(item, ref));
		} else if (+iq.value > sellCount(item)) iq.value = String(sellCount(item));
		$('[data-c="ordem"]').disabled = !melhores().length || !simples(item);
		calc();
	}

	/** O item ainda é o mesmo na mochila (não foi vendido, trocado, travado)? */
	function confere() {
		let inv = null;
		try { inv = UIManager.getComponent('Inventory')?.list?.find(x => x.index === cur.item.index); } catch (e) { inv = null; }
		if (!inv || ItemMarks.signature(inv) !== cur.sig) { o.mensagem('O item mudou na mochila. Abra-o de novo.', 'error'); return false; }
		if (ItemMarks.isLocked(inv)) { o.mensagem('Esse item está travado (Alt+clique na mochila destrava).', 'error'); return false; }
		if (ItemGuard.cardLock(inv)) { o.mensagem(ItemGuard.cardLock(inv), 'error'); return false; }
		if (saleLock() && inv.PlaceETCTab > 0) { o.mensagem('A trava de venda dos Favoritos está ligada (botão da aba Fav da mochila).', 'error'); return false; }
		return true;
	}

	async function anunciar() {
		if (!cur?.item || busy || !confere()) return;
		busy = true; calc();
		const r = await MercadoApi.acao(`anunciar m${cur.item.index} ${qtd()} ${preco()} ${saleLock()}`);
		busy = false;
		o.mensagem(r.text, r.ok ? 'ok' : 'error');
		o.depois(r);
	}

	/** Para as ordens mais altas primeiro; cada venda pede a quantidade numa pilha só (a maior), como o Vender tudo (#760). */
	async function venderNaHora() {
		if (!cur?.item || busy || !confere()) return;
		const id = cur.item.ITID, pl = plano();
		if (!pl.n) return;
		busy = true; calc();
		const naMochila = () => pilhas(id).reduce((t, x) => t + sellCount(x), 0);
		let feitas = 0, unid = 0, z = 0, erro = '';
		for (const [x, q] of pl.linhas) {
			const n = Math.min(q, Math.max(0, ...pilhas(id).map(sellCount)));
			if (n < 1) break;
			const antes = naMochila();
			const r = await MercadoApi.acao(`venderordem ${x.person} ${x.slot} ${n} ${saleLock()}`);
			if (!r.ok) { erro = r.text; break; }
			const k = +(/Vendido: (\d+)x/.exec(r.parts[1] || '')?.[1] || n);   // a ordem pode ter levado menos
			feitas++; unid += k; z += k * x.price;
			for (let i = 0; i < 25 && naMochila() > antes - k; i++) await new Promise(ok => setTimeout(ok, 80));   // a mochila reflete a venda
		}
		busy = false;
		if (feitas) o.mensagem(`Vendido: ${fmt(unid)}x para ${feitas} ordem(ns) por ${fmt(z)} z.${erro ? ` Parou: ${erro}` : ''}`, erro ? 'error' : 'ok');
		else o.mensagem(erro || 'Nada vendido.', 'error');
		o.depois({ ok: !!feitas });
	}

	desliga('');
	return { set, desliga, get ocupado() { return busy; } };
}

const MercadoVendaForm = { create, sellCount, sellStackable, suggestPrice, precoBaixo, valorDe, formCss };
export default MercadoVendaForm;
