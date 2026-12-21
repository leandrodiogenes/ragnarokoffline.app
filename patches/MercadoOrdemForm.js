/**
 * UI/Components/MercadoWindow/MercadoOrdemForm.js — comprar um item: "Comprar agora" e "Criar ordem", compartilhado (#1020).
 *
 * Regras (usadas também pela linha "Criar ordem de compra" do Comprar, na MercadoWindow):
 *   PCTS                                   atalhos do preço em % do mercado
 *   dicaOrdem({ ref, m, q, p, v, curta })  o texto da dica: mercado, quanto aparece, o que os anúncios têm, ordens acima, reserva
 *
 * Formulário compacto (janela Mercado do item), duas linhas de altura fixa:
 *   const f = MercadoOrdemForm.create(box, { lista, mensagem: (texto, tipo) => ..., depois: () => ... });
 *     lista = a MercadoOfertas do item (varredura do "Comprar agora" e as linhas que ele levaria)
 *   f.set({ id, ref, m })   // ref = precoref; m = @mercado item
 *   f.desliga('motivo')
 *
 * Comprar agora (#875) = `comprarlote <item> <qtd> <preço>`: as ofertas mais baratas até a quantidade, sem passar do preço;
 * o que faltar não vira ordem. Criar ordem = `ordem <item> <qtd> <preço>`: o zeny sai do saldo na hora e volta se cancelar (#721).
 * Visual: `formCss` do MercadoVendaForm.
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import MercadoApi from './MercadoApi.js';
import { botaoConfirma } from './MercadoOfertas.js';
import { aparece } from './MercadoItem.js';

const fmt = n => Number(n || 0).toLocaleString('pt-BR');
export const PCTS = [0.8, 1, 1.3, 1.6, 2];

/** Dica da ordem de compra. `curta`: sem o preço de mercado e a reserva (a janela pequena mostra os dois à parte). */
export function dicaOrdem({ ref, m, q, p, v, curta = false }) {
	const bids = m?.b || [];
	const frente = bids.filter(b => b[0] > p).length;
	const partes = [];
	if (!curta) { partes.push(`mercado ~${fmt(ref.P)} z`); if (m) partes.push(`aparece ${aparece(m.lam)}`); }
	if (v.q) partes.push(v.q >= q ? `os anúncios têm as ${fmt(q)}: ${fmt(v.total)} z (média ${fmt(Math.round(v.total / v.q))}, até ${fmt(v.topo)} z)`
		: `os anúncios têm ${fmt(v.q)} de ${fmt(q)} até esse preço: ${fmt(v.total)} z`);
	else if (m) partes.push(frente ? `${frente} ordem(ns) acima da sua` : 'a sua seria a maior ordem');
	if (curta && m) partes.push(`aparece ${aparece(m.lam)}`);
	if (!curta) partes.push(`ordem reserva ${fmt(p * q)} z (volta se cancelar)`);
	return partes.join(' · ');
}

export function create(box, opts = {}) {
	const o = Object.assign({ lista: null, mensagem() {}, depois() {} }, opts);
	box.classList.add('mf', 'mf-ordem');
	box.innerHTML = `<div class="mf-l1"><label>Qtd</label><input class="mf-q" type="number" min="1"><label>Preço un.</label><input class="mf-p" type="number" min="1">
		<span class="mf-chips">${PCTS.map(f => `<button class="mw-sub" data-f="${f}" title="${Math.round(f * 100)}% do preço de mercado">${Math.round(f * 100)}%</button>`).join('')}</span>
		<span class="mf-total">Reserva <b>—</b></span></div>
		<div class="mf-l2"><span class="mf-dica">&nbsp;</span></div>`;
	const $ = s => box.querySelector(s);
	const iq = $('.mf-q'), ip = $('.mf-p'), dica = $('.mf-dica');
	UiTheme.numMask?.(iq, { min: 1 });
	UiTheme.numMask?.(ip, { min: 1 });
	for (const i of [iq, ip]) i.addEventListener('keydown', e => e.stopPropagation());
	let cur = null, busy = false;   // { id, ref, m }

	const qtd = () => Math.max(1, Math.floor(+iq.value || 1));
	const preco = () => Math.max(1, Math.floor(+ip.value || 0));
	const varre = () => o.lista?.varredura(qtd(), preco()) || { q: 0, total: 0, linhas: new Map() };

	const agora = botaoConfirma('Comprar agora', () => { const v = varre(); return `${fmt(v.q)} por ${fmt(v.total)} z?`; }, comprarAgora, 'mw-btn mf-agora');
	const ordem = botaoConfirma('Criar ordem', () => `Reservar ${fmt(qtd() * preco())} z?`, criarOrdem, 'mw-btn buy mf-go');
	agora.title = 'Compra os anúncios mais baratos até a quantidade, sem passar do preço. O que faltar não vira ordem.';
	ordem.title = 'O zeny sai do saldo do Mercado (o resto da mochila) agora e volta se você cancelar. Quem dropar vende primeiro para a ordem mais alta.';
	$('.mf-l2').append(agora, ordem);

	function calc() {
		if (!cur) return;
		const q = qtd(), p = preco(), v = varre();
		$('.mf-total b').textContent = `${fmt(q * p)} z`;
		dica.textContent = dicaOrdem({ ref: cur.ref, m: cur.m, q, p, v, curta: true });
		dica.title = dica.textContent;
		o.lista?.marca(v);
		agora.disabled = busy || !v.q;
		ordem.disabled = busy;
	}
	iq.addEventListener('input', () => { agora.solta(); ordem.solta(); calc(); });
	ip.addEventListener('input', () => { agora.solta(); ordem.solta(); calc(); });
	box.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => {
		if (!cur) return;
		ip.value = String(Math.max(1, Math.round(cur.ref.P * +b.dataset.f)));
		agora.solta(); ordem.solta(); calc();
	}));

	function desliga(motivo) {
		cur = null;
		iq.value = ''; ip.value = '';
		box.querySelectorAll('input, button').forEach(x => { x.disabled = true; });
		agora.solta(); ordem.solta();
		$('.mf-total b').textContent = '—';
		dica.textContent = motivo || ' ';
		dica.title = motivo || '';
		o.lista?.marca(null);
	}

	function set({ id, ref, m } = {}) {
		if (!id || !ref?.P) { desliga(ref && !ref.P ? 'O mercado ainda não negocia este item.' : ''); return; }
		const mesmo = cur?.id === id;
		cur = { id, ref, m };
		box.querySelectorAll('input, button').forEach(x => { x.disabled = false; });
		if (!mesmo) { iq.value = '1'; ip.value = String(Math.round(ref.P)); }
		calc();
	}

	async function comprarAgora() {
		const v = varre();
		if (!cur || busy || !v.q) return;
		const id = cur.id, q = qtd(), p = preco();
		busy = true; calc();
		o.mensagem('Comprando em lote...', '');
		const r = await MercadoApi.acao(`comprarlote ${id} ${q} ${p}`, 30000);
		busy = false;
		// resposta: ok|qtd|total|topo|texto
		if (r.ok) o.mensagem(r.parts.slice(4).join('|'), +r.parts[1] < q ? 'warn' : 'ok');
		else o.mensagem(r.text, 'error');
		await o.lista?.recarregar();   // o mouse está no rodapé, não nas linhas
		calc();
		o.depois(r);
	}

	async function criarOrdem() {
		if (!cur || busy) return;
		busy = true; calc();
		const r = await MercadoApi.acao(`ordem ${cur.id} ${qtd()} ${preco()}`);
		busy = false;
		o.mensagem(r.text, r.ok ? 'ok' : 'error');
		await o.lista?.recarregar();   // #874: a ordem pode ter levado anúncios na hora
		calc();
		o.depois(r);
	}

	desliga('');
	return { set, desliga, calc, get ocupado() { return busy; } };
}

const MercadoOrdemForm = { create, dicaOrdem, PCTS };
export default MercadoOrdemForm;
