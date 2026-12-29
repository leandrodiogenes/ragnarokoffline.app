/**
 * UI/Components/MercadoWindow/MercadoOfertas.js — a lista de anúncios de um item, compartilhada (#1019).
 * Usada no Comprar → detalhe (MercadoWindow) e na janela Mercado do item (MercadoRapido).
 *
 *   const lista = MercadoOfertas.create(box, {
 *     nome: true,                       // coluna com o nome do item (o detalhe do Comprar mostra; a janela do item não)
 *     mensagem: (texto, tipo) => ...,   // 'ok' | 'error' | '' (resultado das compras)
 *     depoisDeComprar: () => ...,       // ex.: atualizar saldo e a lista de itens
 *     aoMudar: () => ...,               // a lista ou as ofertas novas mudaram (resumo, dica da ordem)
 *     itemInfo: (item, event) => ...,   // clique direito numa linha
 *     vazio: 'texto quando ninguém vende',
 *   });
 *   await lista.abrir(id)      // carrega do zero; lista.recarregar() refaz em ordem de preço (⟳, "N novas · Mostrar")
 *   await lista.vivo()         // atualiza SEM mexer embaixo do mouse (#876)
 *   lista.agenda(() => aberta) // atualização viva a cada 15 s enquanto a condição valer; lista.para()
 *   lista.varredura(q, max)    // o que o "Comprar agora" levaria: { q, total, topo, linhas: Map(slot -> unidades) }
 *   lista.marca(v)             // pinta na lista as linhas da varredura ("8 de 26"), sem mudar tamanho nem lugar
 *   lista.ofertas / lista.novas / lista.resumo() / lista.ocupada() / lista.limpa()
 *
 * Regras (#876): anúncio vendido fica na linha, cinza, "vendido"; quantidade muda no lugar e pisca; preço que mudou conta como
 * vendido e volta como novo; anúncio novo não entra no meio, fica em `novas` (quem usa mostra "N novas · Mostrar").
 * A compra vai com o preço que a linha mostra (#877): o servidor recusa se o anúncio estiver mais caro.
 * Visual: `.mw-orow`, `.mw-buy`, `.mw-gone`, `.mw-pisca`, `.mw-ovai`, `.mw-olote` no MercadoWindow.css.
 */
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import MercadoApi from './MercadoApi.js';

const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const VIVO_MS = 15000;

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** Ícone de item no padrão das listas do Mercado. */
export function iconBox(id, className = 'mw-icon') {
	const box = el('span', className);
	const img = el('img');
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; });
	box.append(img);
	return box;
}

/** 3725 -> "1h02" / 300 -> "5 min". */
export function dur(sec) {
	sec = Math.max(0, Math.round(sec));
	if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min`;
	const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
	return `${h}h${String(m).padStart(2, '0')}`;
}

/**
 * Botão que pede confirmação com um 2º clique (sem diálogo), o padrão das ações do Mercado.
 * `label` pode ser uma função (texto que muda); `need()` falso = 1 clique basta (#530). `btn.solta()` desarma
 * e chama `btn.aoSoltar` (opcional): confirmou, expirou ou foi desarmado.
 */
export function botaoConfirma(label, ask2, run, cls = 'mw-btn buy', need = () => true) {
	const text = () => typeof label === 'function' ? label() : label;
	const btn = el('button', cls, text());
	let armed = 0;
	btn.solta = () => { if (armed) clearTimeout(armed); armed = 0; btn.classList.remove('confirm'); btn.textContent = text(); btn.aoSoltar?.(); };
	btn.armado = () => !!armed;
	btn.addEventListener('click', () => {
		if (btn.disabled) return;
		if (!armed && !need()) { run(); return; }
		if (!armed) {
			armed = setTimeout(btn.solta, 3500);
			btn.classList.add('confirm');
			btn.textContent = ask2();
			return;
		}
		btn.solta();
		run();
	});
	return btn;
}

export function create(box, opts = {}) {
	const o = Object.assign({ nome: true, mensagem() {}, depoisDeComprar() {}, aoMudar() {}, itemInfo: null,
		vazio: 'Ninguém vendendo agora. Crie uma ordem de compra: os vendedores do mercado enchem com o tempo.' }, opts);
	let id = 0, offers = [], novas = [], busy = false, timer = 0, cond = null;

	// ---------------------------------------------------------------- desenho
	function desenha() {
		box.textContent = '';
		if (!offers.length) { box.append(el('div', 'mw-empty', o.vazio)); o.aoMudar(); return; }
		for (const of of offers) box.append(linha(of));
		o.aoMudar();
	}

	function linha(of) {
		const row = el('div', 'mw-orow');
		of._row = row;
		of._btns = [];
		const qty = el('input');
		qty.type = 'number'; qty.min = '1'; qty.max = String(of.qty); qty.value = '1';
		qty.addEventListener('keydown', e => e.stopPropagation());   // o jogo não lê o que se digita aqui
		// confirmação no próprio botão (2 cliques), sem diálogo
		const armado = (label, getQty) => {
			const b = el('button', 'mw-btn buy', label);
			b._label = label;
			let armed = 0;
			b._disarm = () => { if (armed) clearTimeout(armed); armed = 0; b.classList.remove('confirm'); b.textContent = b._label; };
			b.addEventListener('click', () => {
				if (of.gone || Date.now() < (of._lock || 0)) return;   // #876: a linha acabou de mudar; o clique pode ser do que estava antes
				const q = getQty();
				if (!armed) {
					armed = setTimeout(() => b._disarm(), 3500);
					b.classList.add('confirm');
					b.textContent = `${fmt(q * of.price)} z?`;
					return;
				}
				b._disarm();
				compra(of, q);
			});
			of._btns.push(b);
			return b;
		};
		const btn = armado('Comprar', () => Math.max(1, Math.min(of.qty, Math.floor(+qty.value || 1))));
		const btnAll = armado(`Tudo (${fmt(of.qty)})`, () => of.qty);
		btnAll.title = `Comprar as ${fmt(of.qty)} unidades por ${fmt(of.qty * of.price)} z`;
		const buyBox = el('span', 'mw-buy');
		of._buyBox = buyBox;
		if (of.person === 0) buyBox.append(el('span', 'mw-tag mine', 'seu anúncio'));   // não dá para comprar de si mesmo
		else {
			if (of.qty > 1) { buyBox.append(qty); of._qtyIn = qty; }
			buyBox.append(btn);
			if (of.qty > 1) { buyBox.append(btnAll); of._all = btnAll; }
		}
		const seller = el('span', 'mw-seller', of.seller);
		if (of.closes) seller.append(el('small', '', `fecha em ${dur(of.closes)}`));
		of._qtyEl = el('span', '', fmt(of.qty));
		const qcell = el('span', 'mw-oqty');
		of._lote = el('small', 'mw-olote');   // #875: "8 de 26" quando o Comprar agora leva parte
		qcell.append(of._qtyEl, of._lote);
		const icon = iconBox(of.item.ITID);
		if (o.nome) {
			const nome = el('span', 'mw-name', itemName(of.item));
			row.append(icon, nome, seller, qcell, el('span', 'mw-price', `${fmt(of.price)} z`), buyBox);
			ItemTooltip.attach(nome, () => of.item);   // #742: o nome inteiro (a coluna toda, não só as letras)
		} else row.append(icon, seller, qcell, el('span', 'mw-price', `${fmt(of.price)} z`), buyBox);
		ItemTooltip.attach(icon, () => of.item);
		if (o.itemInfo) row.addEventListener('contextmenu', e => o.itemInfo(of.item, e));
		return row;
	}

	/** Some os botões e fica "vendido" (ou "preço mudou"); a linha guarda a altura que tinha. */
	function marcaVendido(of, motivo) {
		of.gone = motivo;
		const row = of._row;
		if (!row) return;
		row.style.height = `${row.offsetHeight}px`;
		row.classList.add('mw-gone');
		row.classList.remove('mw-ovai');
		for (const b of of._btns || []) b._disarm?.();
		of._buyBox.textContent = '';
		of._buyBox.append(el('span', 'mw-tag sold', motivo));
	}

	/** Venda parcial: o número muda no lugar e pisca; botão armado desarma e a linha fica travada por um instante. */
	function mudaQtd(of, q) {
		of.qty = q;
		of.item.count = q;
		of._lock = Date.now() + 600;
		if (!of._row) return;
		of._qtyEl.textContent = fmt(q);
		of._row.classList.remove('mw-pisca');
		void of._row.offsetWidth;   // reinicia a animação
		of._row.classList.add('mw-pisca');
		for (const b of of._btns || []) b._disarm?.();
		if (of._qtyIn) {
			of._qtyIn.max = String(q);
			if (+of._qtyIn.value > q) of._qtyIn.value = String(q);
		}
		if (of._all) {
			of._all._label = `Tudo (${fmt(q)})`;
			of._all.textContent = of._all._label;
			of._all.title = `Comprar as ${fmt(q)} unidades por ${fmt(q * of.price)} z`;
		}
	}

	// ---------------------------------------------------------------- dados
	/** Lista inteira de novo (o jogador pediu, ou o mouse não está nela). */
	async function recarregar() {
		if (!id) return;
		const meu = id;
		try {
			const fresh = await MercadoApi.ofertas(meu);
			if (id !== meu) return;
			offers = fresh;
			novas = [];
			desenha();
		} catch (e) { o.mensagem(e.message, 'error'); }
		if (cond) agenda(cond);
	}

	/** Atualização sem mexer na tela: junta o que chegou com as linhas que já estão desenhadas. */
	async function vivo() {
		if (!id || busy) return;
		const meu = id;
		let fresh;
		try { fresh = await MercadoApi.ofertas(meu); } catch (e) { return; }   // automático: sem aviso de erro
		if (id !== meu || busy) return;
		if (!offers.length) { offers = fresh; novas = []; desenha(); return; }   // lista vazia: nada a empurrar
		const porSlot = new Map(fresh.map(f => [f.slot, f]));
		const naTela = new Set();
		for (const of of offers) {
			naTela.add(of.slot);
			if (of.gone) continue;
			const f = porSlot.get(of.slot);
			if (!f) marcaVendido(of, 'vendido');
			else if (f.price !== of.price) marcaVendido(of, 'preço mudou');
			else if (f.qty !== of.qty) mudaQtd(of, f.qty);
		}
		// novas: o que existe e não está vivo na tela (inclui o anúncio que mudou de preço, com o preço novo)
		novas = fresh.filter(f => !naTela.has(f.slot) || offers.some(x => x.slot === f.slot && x.gone && x.price !== f.price));
		o.aoMudar();
	}

	async function compra(of, q) {
		if (busy) return;
		busy = true;
		o.mensagem('Comprando...', '');
		// #877: vai junto o preço que a linha mostra; o servidor recusa se o anúncio estiver mais caro
		const r = await MercadoApi.acao(`comprarm ${of.person} ${of.slot} ${q} ${of.price}`);
		o.mensagem(r.text, r.ok ? 'ok' : 'error');
		busy = false;
		// #876: o mouse está nesta linha; atualiza sem mexer (vendido/quantidade no lugar), nunca a lista inteira
		await vivo();
		o.depoisDeComprar(r);
	}

	function agenda(c) {
		cond = c;
		clearTimeout(timer);
		timer = setTimeout(async () => {
			timer = 0;
			if (!cond || !cond() || !id) return;   // janela fechada ou outro item: para
			if (!document.hidden) await vivo();
			agenda(cond);
		}, VIVO_MS);
	}
	function para() { clearTimeout(timer); timer = 0; }

	/** "Comprar agora" (#875): as ofertas mais baratas até a quantidade, sem passar do preço (linhas vivas + novas). */
	function varredura(q, max) {
		const todas = offers.filter(x => !x.gone && x.person !== 0).concat(novas.filter(x => x.person !== 0)).sort((a, b) => a.price - b.price);
		const out = { q: 0, total: 0, topo: 0, linhas: new Map() };
		for (const x of todas) {
			if (out.q >= q || x.price > max) break;
			const n = Math.min(q - out.q, x.qty);
			out.q += n; out.total += n * x.price; out.topo = x.price;
			out.linhas.set(x.slot, n);
		}
		return out;
	}
	/** Pinta as linhas que o "Comprar agora" levaria; a última pode ser parcial ("8 de 26"). Só classe e um rótulo. */
	function marca(v) {
		for (const x of offers) {
			if (!x._row) continue;
			const n = v?.linhas?.get(x.slot) || 0;
			x._row.classList.toggle('mw-ovai', n > 0);
			if (x._lote) x._lote.textContent = n > 0 && n < x.qty ? `${fmt(n)} de ${fmt(x.qty)}` : '';
		}
	}

	return {
		async abrir(novo) { id = novo; offers = []; novas = []; box.textContent = ''; await recarregar(); },
		recarregar, vivo, agenda, para, varredura, marca,
		limpa() { para(); id = 0; offers = []; novas = []; box.textContent = ''; },
		get id() { return id; },
		get ofertas() { return offers; },
		get novas() { return novas; },
		ocupada: () => busy,
		/** O que está à venda agora (vivas na tela + novas): { n, unidades, min }, para o resumo do cabeçalho. */
		resumo() {
			const vivas = offers.filter(x => !x.gone).concat(novas);
			return { n: vivas.length, unidades: vivas.reduce((s, x) => s + x.qty, 0), min: vivas.length ? Math.min(...vivas.map(x => x.price)) : 0 };
		},
	};
}

const MercadoOfertas = { create, iconBox, dur, botaoConfirma };
export default MercadoOfertas;
