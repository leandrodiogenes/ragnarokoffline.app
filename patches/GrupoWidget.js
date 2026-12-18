/**
 * Barra do Grupo (épico 55, #792; nasceu como o widget de troca da #799). Fica na HUD com um cartão por personagem do grupo:
 * retrato, nome, líder, Lv/Job, HP/SP, o que o bot faz, modo e tecla. Clique troca; clique direito abre o menu (jogar, modo,
 * chamar, ficha, tirar do grupo). ☰ abre a janela do Grupo (GrupoWindow.js), que também é Alt+Y e Esc → Personagem.
 *
 * Servidor: módulo Midgard `grupo` (third-party/midgard/.../grupo.hpp), pela ponte @grupoui:
 *   estado [g] · ficha <cid> · trocar <cid> · carregar <cid> · modo <cid> <0|1|2> · chamar [cid] · soltar <cid|todos>
 *   ordem <cid,cid,...> · volta <0|1> · exp <0|1>
 *   @@event grupoui mudou | ok <texto> | erro <texto>
 * Desempenho (DESEMPENHO.md): sem grupo não pede nada (espera o `mudou`). Com grupo e a barra visível, `estado g` (sem ir ao
 * banco) a cada 3 s; os cartões só são refeitos quando a resposta muda.
 * Instalado por scripts/mochila/grupo.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { hotkeyLabel } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import css from './GrupoWidget.css?raw';

const POLL = 3000;
const prefs = Preferences.get('GrupoWidget', { bar: true, compact: false }, 2.0);
const save = () => prefs.save();
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const jobName = job => String(MonsterTable[job] || `Classe ${job}`);   // mesmo nome da janela Personagens
export const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);
/** Cor do retrato: uma das cores do tema, fixa por classe. */
const CORES = ['--ui-ac', '--ui-ok', '--ui-warn', '--ui-info', '--ui-gold', '--ui-trait', '--ui-mod', '--ui-hp'];
export const corDe = job => `var(${CORES[Math.abs(Number(job) || 0) % CORES.length]})`;
/** Modo do membro sem client (#789): o que ele faz quando você não o controla. */
export const MODOS = [['Seguir', 'Caça perto de você e vem junto (Auto Caça com "seguir"). Em cidade só anda atrás.'],
	['Solo', 'Caça sozinho no mapa com a configuração de Auto Caça dele. Vem junto quando você troca de mapa.'],
	['Parado', 'Fica onde está. Vem junto quando você troca de mapa.']];
const TECLAS = 6;

let ask = null, readyAt = 0, timer = null, last = '', state = null, busy = false;
const ouvintes = new Set();
/** A janela do Grupo e o Auto Caça leem o mesmo estado (sem pedir de novo). */
export function grupoEstado() { return state; }
export function aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function avisarOuvintes() { for (const fn of ouvintes) { try { fn(state); } catch (e) { console.error('[Grupo]', e); } } }

const widget = new GUIComponent('GrupoWidget', css);
widget.render = () => `<div id="GrupoWidget" hidden>
	<div class="gw-bar"><b>Grupo</b><span class="gw-n"></span><span class="grow"></span>
		<button data-a="win" title="Janela do Grupo (Alt+Y)">☰</button>
		<button data-a="call" title="Chamar todos para o seu lado">⤓</button>
		<button data-a="compact" title="Compacta / normal">▭</button></div>
	<div class="gw-list"></div><div class="gw-foot" hidden></div></div>`;
widget.needFocus = false;
const box = () => widget.getRoot()?.querySelector('#GrupoWidget');
const visivel = () => prefs.bar && (state?.g?.length || 0) >= 2;

function teclaDe(i) {
	try { const k = teclas[i]?.key?.(); return k ? hotkeyLabel(k) : ''; } catch { return ''; }
}

/** Números curtos (12,9 M · 38 k). */
const curto = n => {
	n = Number(n) || 0;
	if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')} M`;
	if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace('.', ',')} k`;
	return String(n);
};

/**
 * Cartão (#828, prévia docs/grupo-personagens/barra-v2.html): faixa da cor da classe na borda (no lugar do círculo com a
 * letra), você em destaque (fundo, borda e selo JOGANDO), barras mais grossas com o número à direita, e uma linha com nível,
 * zeny, mochila e peso. `nivel` > 0 = segue outro membro (subgrupo, #803): recuo e linha até quem ele segue.
 */
function card(m, me, i, nivel = 0, continua = false) {
	const [cid, name, job, blvl, jlvl, hp, hpMax, sp, spMax, map, , dead, modo = 0, faz = ''] = m;
	const [zeny = 0, inv = 0, invMax = 0, peso = 0, pesoMax = 0] = m.slice(17, 22);
	const mine = cid === me, md = MODOS[modo] || MODOS[0];
	// Quem ele segue, mesmo que seja quem você controla agora (escolha feita por nome: continua depois da troca).
	// quem ele segue (subgrupo); também você, se o personagem que você controla segue um membro (#835)
	const guia = modo === 0 && m[16] && m[16] !== cid ? state?.g?.find(x => x[0] === m[16]) : null;
	const lider = state?.g?.some(x => x[16] === cid && x[0] !== cid && (x[12] || 0) === 0);
	const k = teclaDe(i);
	const low = hpMax > 0 && hp / hpMax < 0.3;
	const pp = pct(peso, pesoMax), pc = pp >= 90 ? ' bad' : pp >= 50 ? ' warn' : '';
	const cls = `gw-m${mine ? ' me' : ''}${dead ? ' dead' : ''}${lider ? ' lider' : ''}${nivel ? ` sub${continua ? ' cont' : ''}` : ''}`;
	return `<div class="${cls}" data-cid="${cid}" style="--c:${corDe(job)}" title="${mine ? 'Você está com este personagem' : `Jogar com ${esc(name)}${k ? ` (${esc(k)})` : ''}\nClique direito: mais opções`}">
		<div class="gw-l1"><b>${esc(name)}</b><span class="gw-cls">${esc(jobName(job))}</span><span class="grow"></span>
			${mine ? '<span class="gw-joga" title="Você está com este personagem (líder da party)">JOGANDO</span>'
				: `<button class="gw-modo m${modo}" data-modo="${cid}" data-v="${modo}" title="${esc(md[1])}\nClique para mudar.">${md[0]}</button>`}
			<span class="gw-key${k ? '' : ' off'}" title="${k ? `Atalho: ${esc(k)}` : 'Sem atalho: defina em Esc → Atalhos de teclado (grupo Personagem)'}">${k ? esc(k) : i + 1}</span></div>
		<div class="gw-bars"><span class="gw-bar-hp${low ? ' low' : ''}" style="--v:${pct(hp, hpMax)}%"><i></i></span><span class="gw-num${low ? ' low' : ''}" title="HP ${hp} / ${hpMax}">${curto(hp)} / ${curto(hpMax)}</span>
			<span class="gw-bar-sp" style="--v:${pct(sp, spMax)}%"><i></i></span><span class="gw-num" title="SP ${sp} / ${spMax}">${curto(sp)} / ${curto(spMax)}</span></div>
		<div class="gw-st"><span title="Nível de base / classe">Nv ${blvl}/${jlvl}</span><span class="z" title="Zeny: ${Number(zeny).toLocaleString('pt-BR')}">◉ ${curto(zeny)}</span>
			<span title="Mochila: slots usados / total">▣ ${inv}/${invMax}</span><span class="${pc.trim()}" title="Peso: ${peso} / ${pesoMax} (50%: não regenera; 90%: não ataca)">⚖ ${pp}%</span></div>
		<div class="gw-act">${dead ? 'caído' : mine ? `${guia ? `↳ ${esc(guia[1])} · ` : ''}${esc(map)}` : `${guia ? `↳ ${esc(guia[1])} · ` : ''}${esc(faz || md[0].toLowerCase())} · ${esc(map)}`}</div>
	</div>`;
}

/** Ordem da barra com subgrupos (#828): quem segue outro membro vem logo embaixo dele; a tecla continua a da ordem do grupo. */
function ordemComSub(g, me) {
	const idx = new Map(g.map((m, i) => [m[0], i]));
	const segue = m => ((m[12] || 0) === 0 && m[16] && m[16] !== m[0] && idx.has(m[16]) ? m[16] : 0);   // inclui você (#835)
	const out = [], visto = new Set();
	const poe = (m, nivel) => {
		if (visto.has(m[0])) return;
		visto.add(m[0]);
		out.push([m, idx.get(m[0]), nivel]);
		for (const f of g) if (segue(f) === m[0]) poe(f, nivel + 1);
	};
	for (const m of g) if (!segue(m)) poe(m, 0);
	for (const m of g) poe(m, 0);   // quem sobrou (ciclo): no nível de cima
	return out;
}

function draw() {
	const b = box();
	if (!b) return;
	b.hidden = !visivel();
	b.classList.toggle('compact', !!prefs.compact);
	if (b.hidden) return;
	const g = state.g;
	b.querySelector('.gw-n').textContent = `${g.length}/12`;
	const ordem = ordemComSub(g, state.me);
	const html = ordem.map(([m, i, nivel], k) => card(m, state.me, i, nivel, nivel > 0 && (ordem[k + 1]?.[2] || 0) >= nivel)).join('');
	const list = b.querySelector('.gw-list');
	if (list.innerHTML !== html) list.innerHTML = html;
}

/** Resultado de ação no rodapé (#781 tem a exceção da barra: um aviso por cima cobria os cartões). */
let avisoTimer = null;
export function aviso(texto, tipo) {
	const f = box()?.querySelector('.gw-foot');
	if (f && visivel()) {
		f.textContent = texto;
		f.className = `gw-foot ${tipo}`;
		f.hidden = false;
		clearTimeout(avisoTimer);
		avisoTimer = setTimeout(() => { f.hidden = true; }, 6000);
	}
	for (const fn of ouvintes) { try { fn(state, { texto, tipo }); } catch { /* janela fechada */ } }
}

export async function pedir(completo = false) {
	if (!ask || !widget.__active || Date.now() < readyAt) return null;
	let r = '';
	try { r = await ask('grupoui', completo ? 'estado' : 'estado g', 8000); } catch { return null; }
	if (!r.startsWith('ok|')) return null;
	const body = r.slice(3);
	let novo;
	try { novo = JSON.parse(body); } catch { return null; }
	if (!completo && state?.c) novo.c = state.c;   // a lista da conta só vem no pedido completo (janela)
	const mudou = body !== last || completo;
	last = body;
	state = novo;
	if (mudou) { draw(); avisarOuvintes(); }
	syncTimer();
	return state;
}

/** Pedido cru ao @grupoui (a janela do Grupo pede a ficha por aqui). */
export function perguntar(line, timeout = 8000) {
	if (!ask) return Promise.reject(new Error('sem ponte'));
	return ask('grupoui', line, timeout);
}

/** Pedido de ação (@grupoui). Devolve { ok, texto }. */
export async function acao(line, okMsg) {
	if (!ask) return { ok: false, texto: 'Servidor indisponível.' };
	let r = '';
	try { r = await ask('grupoui', line, 10000); } catch { r = 'err|O servidor não respondeu.'; }
	const ok = r.startsWith('ok|');
	if (!ok && /^trocar /.test(line)) globalThis.__grupoVoo?.cancela?.();
	const texto = ok ? okMsg || r.slice(3) : r.slice(4) || 'Não deu certo.';
	aviso(texto, ok ? 'ok' : 'bad');
	last = '';
	setTimeout(() => pedir(), 600);
	return { ok, texto };
}

/** Troca (#791): com o voo de câmera, sobe primeiro e pede a troca lá em cima (o mapa recarrega escondido). */
export async function trocar(cid, nome) {
	if (!ask || busy || globalThis.__grupoVoo?.ativo?.()) return;
	// #806: ele caçava como membro? Depois da troca o bot dele parou: pergunta (ou faz o que ficou escolhido) se continua.
	const cacava = !!state?.g?.find(m => m[0] === cid)?.[13];
	busy = true;
	try { await globalThis.__grupoVoo?.antes?.(); } catch { /* sem voo: troca direto */ }
	busy = false;
	cancelarAssumir();   // #806: uma troca nova cancela a pergunta da anterior (o bot seria ligado no personagem errado)
	const r = await acao(`trocar ${cid}`, `Trocando para ${nome}...`);
	if (!r.ok || !cacava) return;
	const como = assumirDe(cid);
	if (como === 'membro') return;   // #823: ele já segue caçando como membro
	const pronto = e => {
		if (Number(e.detail?.gid) !== Number(cid)) return;
		removeEventListener('ro-personagem-pronto', pronto);
		clearTimeout(assumindo.desiste);
		assumindo.depois = setTimeout(() => (como === 'perguntar' ? perguntarAssumir(cid, nome) : continuarCacando(cid, nome, como)), 600);
	};
	assumindo = { pronto, desiste: setTimeout(() => removeEventListener('ro-personagem-pronto', pronto), 20000), depois: 0, cartao: null };
	addEventListener('ro-personagem-pronto', pronto);
}

// ---------------------------------------------------------------- #806: assumir um membro que estava caçando
/** O que fazer ao assumir, por personagem: 'perguntar' (cartão no alto, 8 s), 'jogo', 'membro' ou 'parar'. */
export const ASSUMIR = [
	['perguntar', 'Perguntar', 'Ele continua caçando como membro e um cartão no alto pergunta; sem resposta, continua como membro'],
	['jogo', 'Meu perfil', 'Continua caçando, já com o perfil Jogando'],
	['membro', 'Como membro', 'Continua caçando com o perfil Como membro'],
	['parar', 'Parar', 'O bot dele para ao assumir'],
];
export function assumirDe(cid) { return prefs.assumir?.[cid] || 'perguntar'; }
export function assumirPara(cid, valor) {
	prefs.assumir = { ...(prefs.assumir || {}), [cid]: valor };
	prefs.save?.();
}
/** A pergunta da troca em andamento: { pronto, desiste, depois, cartao: { feito, no } }. */
let assumindo = null;
function cancelarAssumir() {
	if (!assumindo) return;
	removeEventListener('ro-personagem-pronto', assumindo.pronto);
	clearTimeout(assumindo.desiste);
	clearTimeout(assumindo.depois);
	const c = assumindo.cartao;
	if (c && !c.feito) {
		c.feito = true;
		clearTimeout(c.relogio);
		c.no.closest('.nc-t')?.click();   // fecha o cartão pela própria central (o clique encerra o aviso)
	}
	assumindo = null;
}
/**
 * #823: o servidor não desliga o bot na troca: ele segue caçando, como o seu bot, no perfil de membro. A escolha só muda o
 * perfil (o servidor recarrega a configuração com o bot ligado) ou desliga. Uma troca nova antes disso cancela tudo.
 */
async function continuarCacando(cid, nome, como) {
	if (!ask || como === 'membro') return;
	let r = '';
	try {
		r = await ask('botui', como === 'parar' ? 'off' : 'papel jogo', 8000);
		const st = r.startsWith('ok|{') ? JSON.parse(r.slice(3))?.st : null;
		if (como === 'jogo' && st && st.s === 'desligado') r = await ask('botui', 'on', 8000);   // tinha parado por outro motivo
	} catch { r = r || 'erro|O servidor não respondeu.'; }
	const ok = r.startsWith('ok');
	const texto = !ok ? `Não deu certo com o Auto Caça de ${nome}: ${r.split('|')[1] || 'use a janela do Auto Caça'}.`
		: como === 'parar' ? `O Auto Caça de ${nome} parou.` : `${nome} continua caçando com o seu perfil.`;
	try { NotifyCenter.aviso({ icon: ok ? '⚔' : '⚠', title: ok ? 'Auto Caça' : 'Auto Caça não ligou', text: texto }); } catch { aviso(texto, ok ? 'ok' : 'bad'); }
}
let estiloAssumir = false;
function perguntarAssumir(cid, nome) {
	if (!estiloAssumir) {
		estiloAssumir = true;
		NotifyCenter.addStyle(`.gw-ask{display:flex;flex-direction:column;gap:6px}.gw-ask small{color:var(--ui-tx-2)}
.gw-ask-b{display:flex;gap:6px;flex-wrap:wrap}.gw-ask-b button{font:inherit;padding:3px 10px;border-radius:var(--ui-r-sm);cursor:pointer;
background:var(--ui-btn-bg);color:var(--ui-tx);border:1px solid var(--ui-line-2)}.gw-ask-b button.pri{background:var(--ui-ac);color:var(--ui-on-ac);border-color:var(--ui-ac)}
.gw-ask-b button:hover{filter:brightness(1.12)}`);
	}
	const cartao = { feito: false, no: null, relogio: 0 };
	const body = document.createElement('div');
	cartao.no = body;
	if (assumindo) assumindo.cartao = cartao;
	body.className = 'gw-ask';
	body.innerHTML = `<b>${esc(nome)} continua caçando como membro</b><small>Sem resposta, ele segue assim.</small>
		<span class="gw-ask-b"><button class="pri" data-c="jogo">Usar meu perfil</button><button data-c="membro">Continuar como membro</button><button data-c="parar">Parar</button></span>`;
	body.addEventListener('click', e => {
		const c = e.target.closest('[data-c]')?.dataset.c;
		if (!c || cartao.feito) return;
		cartao.feito = true;
		clearTimeout(cartao.relogio);
		continuarCacando(cid, nome, c);
	});
	NotifyCenter.aviso({ icon: '⚔', body, secs: 8 });
	cartao.relogio = setTimeout(() => { cartao.feito = true; }, 8200);   // sem resposta: continua como membro (nada a fazer)
}


function syncTimer() {
	clearInterval(timer);
	timer = null;
	if (widget.__active && visivel()) timer = setInterval(() => pedir(), POLL);
}

const janela = () => UIManager.getComponent('GrupoWindow');

function menu(e, cid) {
	const m = state?.g?.find(x => x[0] === cid);
	if (!m) return;
	const [, name, , , , , , , , , , dead, modo = 0] = m;
	const mine = cid === state.me, segue = m[16] || 0;
	// #803: subgrupo: no Seguir, segue você (quem você controla) ou outro membro
	const guias = mine ? [] : state.g.filter(x => x[0] !== cid)
		.map(x => ({ label: `Seguir ${x[1]}${x[0] === state.me ? ' (mesmo depois de trocar)' : ''}`, checked: modo === 0 && segue === x[0], action: async () => { await acao(`segue ${cid} ${x[0]}`); if (modo !== 0) acao(`modo ${cid} 0`); } }));
	PopupMenu.open(e.clientX, e.clientY, [
		{ title: name },
		!mine && { label: `Jogar com ${name}`, icon: '⇄', disabled: !!dead, hint: dead ? 'Está caído' : '', action: () => trocar(cid, name) },
		!mine && '-',
		!mine && { label: 'Seguir quem você controla', hint: 'Troca junto com você', checked: modo === 0 && !segue, action: async () => { if (segue) await acao(`segue ${cid} 0`); if (modo !== 0) acao(`modo ${cid} 0`); } },
		...guias,
		!mine && { label: 'Solo', checked: modo === 1, action: () => acao(`modo ${cid} 1`) },
		!mine && { label: 'Parado', checked: modo === 2, action: () => acao(`modo ${cid} 2`) },
		'-',
		mine ? { label: 'Chamar todos ao meu lado', icon: '⤓', action: () => acao('chamar') }
			: { label: 'Chamar ao meu lado', icon: '⤓', action: () => acao(`chamar ${cid}`) },
		!mine && { label: `Ir até ${name}`, icon: '➜', hint: 'Você vai até onde ele está; o grupo vem junto', action: () => acao(`ir ${cid}`) },
		{ label: 'Ficha do personagem', icon: '☰', action: () => janela()?.abrir?.(cid) },
		!mine && { label: 'Configurar no Auto Caça…', icon: '⚙', action: () => UIManager.getComponent('BotWindow')?.openFor?.(cid, name) },
		!mine && '-',
		!mine && { label: 'Tirar do grupo', danger: true, action: () => {
			janela()?.marcarSaindo?.(cid);   // #819: a janela do Grupo mostra ele em "Na conta" e pede a lista de novo
			return acao(`soltar ${cid}`).then(x => { if (!x.ok) janela()?.desmarcarSaindo?.(cid); return x; });
		} },
	]);
}

widget.init = function () {
	this.draggable('.gw-bar');
	this._host.style.left = '12px';   // só a 1ª vez: depois vale a âncora do WindowPlace
	this._host.style.top = '180px';
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a;
		if (a === 'win') return janela()?.toggle?.();
		if (a === 'call') return acao('chamar');
		if (a === 'compact') { prefs.compact = !prefs.compact; save(); draw(); return; }
		const modo = e.target.closest('[data-modo]');
		if (modo) { e.stopPropagation(); return acao(`modo ${modo.dataset.modo} ${(+modo.dataset.v + 1) % MODOS.length}`); }
		const m = e.target.closest('.gw-m');
		if (m && !m.classList.contains('me') && !m.classList.contains('dead')) trocar(+m.dataset.cid, m.querySelector('b')?.textContent || '');
	});
	r.addEventListener('contextmenu', e => {
		const m = e.target.closest('.gw-m');
		if (!m) return;
		e.preventDefault();
		e.stopPropagation();
		menu(e, +m.dataset.cid);
	});
};
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	readyAt = Date.now() + 2500;      // pedido feito no meio da troca de mapa se perde
	last = '';
	draw();                           // mantém os cartões de antes (troca e teleporte remontam a barra)
	syncTimer();
	setTimeout(() => pedir(), 2600);
	try { dispatchEvent(new CustomEvent('ro-grupo-barra-montada')); } catch { /* sem janela */ }
};
widget.onRemove = () => { clearInterval(timer); timer = null; };
/** `@@event grupoui mudou` (alguém entrou ou saiu) ou `ok <texto>` / `erro <texto>`: avisa e pede o estado. */
widget.serverEvent = function (text) {
	const t = String(text).trim();
	const m = /^(ok|erro) (.+)$/.exec(t);
	if (m) aviso(m[2], m[1] === 'ok' ? 'ok' : 'bad');
	if (m && m[1] === 'erro') globalThis.__grupoVoo?.cancela?.();   // troca recusada: a câmera desce no mesmo personagem
	if (t === 'mudou' || m) { last = ''; pedir(janela()?.__active); }
};
/** GrupoTroca: a conexão passou para `gid`. Os cartões ficam e só o "você" muda; o estado novo chega depois do mapa. */
widget.trocou = gid => { if (state?.g?.some(m => m[0] === gid)) { state = { ...state, me: gid }; last = ''; draw(); avisarOuvintes(); } };
/** Troca de personagem do grupo (#801): pede o estado na hora. */
widget.onTrocaPersonagem = () => { readyAt = 0; pedir(); };
/** #813: o GrupoTroca lê o estado (quem é o líder) e pede a troca antes da seleção de personagem. */
widget.estado = () => state;
widget.trocarPara = (cid, nome) => trocar(cid, nome);
widget.setTransport = fn => { ask = fn; };
/** Mostrar/esconder a barra (opção da janela do Grupo). */
widget.mostrarBarra = on => { prefs.bar = !!on; save(); draw(); syncTimer(); };
widget.barraLigada = () => !!prefs.bar;

// Teclas de troca: membro 1..6 na ordem da barra (a ordem muda arrastando na janela). Sem tecla padrão: escolha em Esc → Atalhos.
const teclas = [];
for (let i = 0; i < TECLAS; i++) {
	teclas.push(Hotkeys.register({ id: `grupo.membro${i + 1}`, label: `Jogar com o ${i + 1}º do grupo`, module: 'Grupo de personagens', group: 'personagem',
		run: () => { const m = state?.g?.[i]; if (m && m[0] !== state.me && !m[11]) trocar(m[0], m[1]); } }));
}
addEventListener('ro-hotkey-changed', e => { if (String(e.detail?.id || '').startsWith('grupo.membro')) { last = ''; draw(); } });

export default UIManager.addComponent(widget);
