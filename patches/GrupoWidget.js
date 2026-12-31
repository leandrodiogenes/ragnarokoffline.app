/**
 * Barra do Grupo (épico 55, #792; nasceu como o widget de troca da #799). Fica na HUD com um cartão por personagem do grupo:
 * retrato, nome, líder, Lv/Job, HP/SP, o que o bot faz, modo e tecla. Clique troca; clique direito abre o menu (jogar, modo,
 * chamar, ficha, tirar do grupo). ☰ abre a janela do Grupo (GrupoWindow.js), que também é Alt+Y e Esc → Personagem.
 *
 * Servidor: módulo Midgard `grupo` (third-party/midgard/.../grupo.hpp), pela ponte @grupoui:
 *   estado [g] · ficha <cid> · trocar <cid> · carregar <cid> · modo <cid> <0|1|2> · chamar [cid] · soltar <cid|todos>
 *   ordem <cid,cid,...> · volta <0|1> · exp <0|1> · loot <0|1> · lootchefe <0|1>
 *   adicionar <cid,...> · desfazer <cid,...> · cancelar <cid,...> · retentar <cid|todos> · esquecer <cid> (fila de quem falta entrar, `f` do estado)
 *   @@event grupoui mudou | ok <texto> | erro <texto>
 * Desempenho (DESEMPENHO.md): sem grupo não pede nada (espera o `mudou`). Com grupo e a barra visível, `estado g` (sem ir ao
 * banco) a cada `intervalo()` (0,5 / 1 / 2 / 3 s, padrão 3 s, escolhido na engrenagem do rastreador das Caçadas, #904); um pedido não
 * começa antes do anterior responder; os cartões só são refeitos quando a resposta muda.
 * Desenhos (#1749): o jogador escolhe entre seis, cada um com as suas opções, e a escolha é de cada tamanho de tela (placeSize). O Clássico é o
 * #GrupoWidget de sempre (GrupoWidgetCard.js); os outros são o #GrupoNovo (GrupoDesenhos.js e .css). `box()` é o que está em uso. Configurar:
 * GrupoBarraConfig.js, por `config()` e `configura()`. Comida dos membros: GrupoMesa.js; retratos: CharRetrato.js.
 * Instalado por scripts/mochila/grupo.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import { mobName, nomeDoServidor } from 'UI/Components/CacadasWindow/CacadasShared.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { hotkeyLabel } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Client from 'Core/Client.js';
import Mesa from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import { pinta, lookDe } from 'UI/Components/CharRetrato/CharRetrato.js';
import css from './GrupoWidget.css?raw';
import cssNovo from './GrupoDesenhos.css?raw';
import { DESENHOS, opcoesDe, barra, aplicar } from './GrupoDesenhos.js';
import * as Comida from './GrupoMesa.js';
import * as Paradas from './MissaoParadas.js';   // quando a missão para (#1819)
import { esc, pct, MODOS, LUGARES, lugarDe, dura, lista, comFaltas, faltaTexto } from './GrupoWidgetCard.js';   // cartões (#843), também usados pela prévia

const POLL = 3000;
/** #904: intervalos que a engrenagem do rastreador oferece (ms). */
export const INTERVALOS = [500, 1000, 2000, 3000];
// horiz: #843 (cartões lado a lado); baixo: cabeçalho embaixo do painel; lado: 'auto' (pela posição na tela), 'cima' ou 'baixo'
// aviso: onde aparece o resultado das ações ('baixo' ou 'cima' do painel, flutuando: não mexe nos cartões)
// #1749: d = desenho; cor de nascença ('escura', 'clara' ou 'tema'; a escolha de hoje é o tema do widget, #1775); zoom em %; cols = por linha, deitada (h) e em pé (v), 0 = automático; op = opções mudadas de cada desenho
const PADRAO = { d: 'e', cor: 'escura', zoom: 100, cols: { h: 0, v: 0 }, op: {} };
const prefs = Preferences.get('GrupoWidget', { bar: true, compact: false, horiz: false, baixo: false, lado: 'auto', aviso: 'baixo', ...structuredClone(PADRAO) }, 2.0);
if (!DESENHOS[prefs.d]) prefs.d = PADRAO.d;
const ladoFixo = () => (prefs.lado === 'cima' || prefs.lado === 'baixo' ? prefs.lado : '');
const save = () => prefs.save();
export { esc, pct, MODOS, LUGARES, lugarDe, dura, comFaltas, faltaTexto };
export const jobName = job => String(MonsterTable[job] || `Classe ${job}`);   // mesmo nome da janela Personagens
/** Cor da classe: uma das cores do tema, fixa por classe (janela do Grupo e Caçadas). */
const CORES = ['--ui-ac', '--ui-ok', '--ui-warn', '--ui-info', '--ui-gold', '--ui-trait', '--ui-mod', '--ui-hp'];
export const corDe = job => `var(${CORES[Math.abs(Number(job) || 0) % CORES.length]})`;
const TECLAS = 12;   // #1561: o grupo aceita doze

let ask = null, readyAt = 0, timer = null, last = '', state = null, busy = false;
const ouvintes = new Set();
/** A janela do Grupo e o Auto Caça leem o mesmo estado (sem pedir de novo). */
export function grupoEstado() { return state; }
export function aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function avisarOuvintes() { for (const fn of ouvintes) { try { fn(state); } catch (e) { console.error('[Grupo]', e); } } }

const widget = new GUIComponent('GrupoWidget', css + cssNovo);
widget.render = () => `<div id="GrupoBarra" class="ui-widget"><div id="GrupoWidget" hidden>
	<div class="gw-bar"><b>Grupo</b><span class="gw-n"></span><span class="grow"></span>
		<button data-a="comps" class="txt" title="Composições">▤<span class="tx"> Composições</span></button>
		<button data-a="solo" class="txt" title="Ir sozinho: quem está com você vai descansar. Quem está em missão continua.">☾<span class="tx"> Ir sozinho</span></button>
		<button data-a="call" class="txt" title="Chamar todos: quem descansa ou espera vem para o seu lado, no modo em que estava. Quem está em missão continua.">⤓<span class="tx"> Chamar todos</span></button>
		<button data-a="win" title="Janela do Grupo (Alt+Y)">☰</button>
		<button data-a="horiz" title="Horizontal / vertical">⇆</button>
		<button data-a="compact" title="Compacta / normal">▭</button></div>
	<div class="gw-list"></div><div class="gw-foot" hidden></div></div>
	<div id="GrupoNovo" hidden><div class="gn-z"></div><div class="gw-foot" hidden></div></div></div>`;
widget.needFocus = false;
const classico = () => prefs.d === 'classico';
const box = () => widget.getRoot()?.querySelector(classico() ? '#GrupoWidget' : '#GrupoNovo');
/** #1604: você joga com um morador do lounge, fora do grupo (a visita): a linha dele, no formato de `g`, ou null. O grupo segue em `g`, sem você. */
export const visita = () => (Array.isArray(state?.v) && state.v[0] === state.me ? Object.assign([...state.v], { visita: true }) : null);
export const FORA_DO_GRUPO = 'Você está com um personagem de fora do grupo. Volte para alguém do grupo, ou entre no grupo';
const visivel = () => prefs.bar && (state?.g?.length || 0) + (state?.f?.length || 0) >= (visita() ? 1 : 2);

function teclaDe(i) {
	try { const k = teclas[i]?.key?.(); return k ? hotkeyLabel(k) : ''; } catch { return ''; }
}

/**
 * #843 (desenho aprovado pelo usuário): painel com os cartões; o cartão e a moldura do subgrupo estão no GrupoWidgetCard.js,
 * que a prévia docs/grupo-personagens/preview.html também usa.
 */
function draw() {
	const b = box();
	if (!b) return;
	const outro = widget.getRoot().querySelector(classico() ? '#GrupoNovo' : '#GrupoWidget');   // #1749
	if (!outro.hidden) outro.hidden = true;
	b.hidden = !visivel();
	// tema de todo widget (#1775), por cima da cor antiga da barra; "Sem painel" é sempre escura, porque o texto fica direto no jogo
	const solta = !classico() && prefs.d === 'c';
	UiTheme.widget('GrupoWidget', widget._host, classico() || (prefs.cor === 'tema' && !solta) ? 'app' : prefs.cor === 'clara' && !solta ? 'claro' : 'escuro', solta);
	Comida.sou(state?.me || 0);
	if (!classico()) return drawNovo(b);
	b.classList.toggle('compact', !!prefs.compact);
	b.classList.toggle('horiz', !!prefs.horiz);
	if (ladoFixo()) prefs.baixo = ladoFixo() === 'baixo';   // posição fixa escolhida nas opções do Grupo
	b.classList.toggle('baixo', !!prefs.baixo);
	b.classList.toggle('aviso-cima', prefs.aviso === 'cima');
	const hb = b.querySelector('[data-a="horiz"]');
	if (hb) hb.textContent = prefs.horiz ? '⇅' : '⇆';
	if (b.hidden) return;
	const g = state.g;
	b.querySelector('.gw-n').textContent = `${g.length}/12`;
	b.querySelector('[data-a="solo"]').disabled = !podeSozinho();
	b.querySelector('[data-a="call"]').disabled = !podeChamar();
	const eu = visita();   // no fim da lista: os cartões do grupo não mudam de lugar
	const html = lista({ me: state.me, g: [...comFaltas(state), ...(eu ? [eu] : [])], classe: jobName, tecla: teclaDe, missao: textoMissao });
	const list = b.querySelector('.gw-list');
	if (list.innerHTML !== html) peParado(() => { list.innerHTML = html; });
	if (!arrasto) cabecalhoNaTela();
}
/** Na metade de baixo da tela a barra cresce para cima: o pé dela fica parado. */
function peParado(muda) {
	const pe0 = prefs.baixo ? widget._host.getBoundingClientRect().bottom : NaN;
	muda();
	if (!Number.isFinite(pe0)) return;
	const d = widget._host.getBoundingClientRect().bottom - pe0;
	if (Math.abs(d) >= 1) widget._host.style.top = `${widget._host.offsetTop - d}px`;
}

// ---------------------------------------------------------------- #1749: os desenhos novos
const iconesJob = new Map();   // classe -> endereço ('' enquanto não chega)
function iconeJob(job) {
	if (!iconesJob.has(job)) {
		iconesJob.set(job, '');
		Client.loadFile(`${DB.INTERFACE_PATH}renewalparty/icon_jobs_${job}.bmp`, url => { iconesJob.set(job, url); logo(); });
	}
	return iconesJob.get(job);
}
let marcado = 0;
/** Uma imagem chegou: redesenha uma vez só, no próximo quadro. */
function logo() { if (!marcado) marcado = requestAnimationFrame(() => { marcado = 0; draw(); }); }
/** O que os desenhos precisam saber (GrupoDesenhos.js). */
function contexto() {
	const eu = visita();   // no fim da lista: os cartões do grupo não mudam de lugar
	return { me: state.me, g: [...comFaltas(state), ...(eu ? [eu] : [])], op: opcoesDe(prefs.d, prefs.op?.[prefs.d]), pe: !prefs.horiz, cols: prefs.cols?.[prefs.horiz ? 'h' : 'v'] || 0,
		classe: jobName, icone: iconeJob, tecla: teclaDe, missao: textoMissao, item: id => Comida.icone(id, logo), mesa: Comida.de, semSozinho: !podeSozinho(), semChamar: !podeChamar() };
}
function drawNovo(b) {
	if (ladoFixo()) prefs.baixo = ladoFixo() === 'baixo';
	b.classList.toggle('baixo', !!prefs.baixo);
	b.classList.toggle('aviso-cima', prefs.aviso === 'cima');
	if (b.hidden) return;
	const ctx = contexto(), z = b.querySelector('.gn-z'), zoom = Math.max(WidgetSize.SCALE.min, Math.min(WidgetSize.SCALE.max, prefs.zoom || 100));
	peParado(() => {
		if (z.style.zoom !== String(zoom / 100)) z.style.zoom = String(zoom / 100);
		aplicar(z, barra(prefs.d, ctx));
	});
	// o retrato segue a aparência que o servidor manda: trocou de chapéu ou de visual, ele muda junto
	const nitidez = uiScale() * zoom / 100 * (window.devicePixelRatio || 1);
	for (const c of z.querySelectorAll('canvas[data-r]')) {
		const m = ctx.g.find(x => x[0] === +c.dataset.r);
		if (m?.[14]) pinta(c, lookDe(m[2], m[14]), { w: +c.dataset.w, h: +c.dataset.h, zoom: +c.dataset.z, y: +c.dataset.y, nitidez });
	}
}
/** A configuração desta tela: { d, horiz, compact, cor, zoom, cols, op }. */
const CONFIG = ['d', 'horiz', 'compact', 'cor', 'zoom', 'cols', 'op'];
export const config = () => structuredClone(Object.fromEntries(CONFIG.map(k => [k, prefs[k]])));
/** Muda o que vier em `novo` e guarda para o tamanho de tela de agora. `opcao`: [nome, valor] do desenho em uso. */
export function configura(novo = {}, opcao = null) {
	for (const k of CONFIG) if (novo[k] !== undefined) prefs[k] = structuredClone(novo[k]);
	if (opcao) prefs.op = { ...prefs.op, [prefs.d]: { ...prefs.op?.[prefs.d], [opcao[0]]: opcao[1] } };
	save();
	draw();
	syncTimer();
	WindowPlace.sizeChanged(widget);
	requestAnimationFrame(() => { ladoPelaPosicao(); cabecalhoNaTela(); });
}
// #1753: o tamanho da barra é da configuração dela (com `zoom`, que redesenha os retratos na resolução certa), não do UIScale
WidgetSize.adapt('GrupoWidget', { get: () => (classico() ? 100 : prefs.zoom || 100), set: zoom => { configura({ zoom }); widget._fixPositionOverflow?.(); },
	off: () => (classico() ? 'O desenho Clássico não muda de tamanho. Escolha outro em Configurar a barra…' : '') });
/** Volta o desenho em uso ao padrão, nesta tela. */
export function configuraPadrao() { const op = { ...prefs.op }; delete op[prefs.d]; configura({ cor: PADRAO.cor, zoom: PADRAO.zoom, cols: PADRAO.cols, op }); }

// ---------------------------------------------------------------- lugares, missões e composições (épico 95)
const outros = () => (state?.g || []).filter(m => m[0] !== state.me);
export const podeSozinho = () => !visita() && outros().some(m => [0, 3, 4].includes(lugarDe(m)));
export const podeChamar = () => !visita() && outros().some(m => lugarDe(m) !== 2);
/** Moradores do lounge (#1598): [cid, id no mapa (0 = não está lá), pose, nome, classe, base, motivo], um por personagem da lista da conta. */
export const moradores = () => state?.mr || [];
/** #1738: os moradores que já estão no mundo, no formato de `g`. O lugar (22) não vale para eles: em missão é o 23 (id da missão). */
export const moradoresNoMundo = () => state?.mm || [];
/** Missão em que o morador está (0 = no lounge). */
export const missaoDoMorador = cid => moradoresNoMundo().find(m => m[0] === +cid)?.[23] || 0;
export const missaoDe = id => (state?.ms || []).find(x => x.id === id);
const nomeMapa = map => { const t = WorldData.title(map); try { return t || DB.getMapName?.(`${map}.rsw`, '') || map; } catch { return t || map; } };
export { nomeMapa };
/** Nome curto do monstro (o mesmo das Caçadas). */
export { nomeDoServidor };
export const nomeMob = id => { const n = mobName(id); return n.startsWith('Monstro #') ? WorldData.mobInfo(id)?.name || n : n; };
/** Onde a missão está e há quanto tempo: o cartão e a lista de missões usam. */
export function ondeMissao(x) {
	const [tipo, alvo] = x.sp.split(';');
	return +tipo === 0 ? nomeMapa(alvo) : x.mob ? `${nomeMob(x.mob)} · ${nomeMapa(x.mp)}` : x.fim ? ['', 'MVPs', 'Chefes', 'Por abates'][+tipo] : 'esperando um alvo';
}
function textoMissao(id) { const x = missaoDe(id); return x ? `${ondeMissao(x)} · ${dura(x.s)}` : 'missão'; }
/** #1604: a visita passa a ser do grupo, se o nível deixar. */
export async function entrarNoGrupo() { return acao('entrar'); }
export async function irSozinho() { return acao('sozinho'); }
export async function chamarTodos() { return acao('chamar'); }
/** Composições (#1554): a lista vem no estado completo e fica guardada entre os pedidos curtos. */
export const comps = () => state?.cp || [];
export async function usarComp(id) { const r = await acao(`comp usa ${id}`); setTimeout(() => pedir(true), 900); return r; }
async function menuComps(e) {
	if (!state?.cp) await pedir(true);
	const v = comps();
	PopupMenu.open(e.clientX, e.clientY, [{ title: 'Composições' },
		...v.map((c, i) => ({ label: c[1], note: teclaComp(i), action: () => usarComp(c[0]) })),
		!v.length && { label: 'Nenhuma ainda', disabled: true, hint: 'Salve a de agora, ou monte uma na janela do Grupo' }, '-',
		{ label: 'Salvar a de agora…', icon: '＋', action: () => janela()?.salvarComp?.() },
		{ label: 'Editar composições…', icon: '☰', action: () => janela()?.abrirTela?.('c') }]);
}
export function teclaComp(i) { try { const k = teclasComp[i]?.key?.(); return k ? hotkeyLabel(k) : ''; } catch { return ''; } }

// ---------------------------------------------------------------- #843: cabeçalho para o lado da borda mais perto
// O cabeçalho flutua fora do painel (some sem o mouse, como as abas do chat, sem empurrar os cartões). Na metade de cima da
// tela ele fica em cima do painel; na metade de baixo, embaixo (pedido do usuário).
const uiScale = () => { const h = widget._host; return h?.offsetWidth ? h.getBoundingClientRect().width / h.offsetWidth : 1; };
function ladoPelaPosicao(folga = 0) {
	const h = widget._host, b = box();
	if (!h || !b || b.hidden || ladoFixo()) return;
	const r = h.getBoundingClientRect(), mid = r.top + r.height / 2, H = innerHeight;
	const baixo = prefs.baixo ? mid >= H / 2 - folga : mid > H / 2 + folga;
	if (baixo !== !!prefs.baixo) {
		prefs.baixo = baixo;
		b.classList.toggle('baixo', baixo);
		save();
	}
}
/**
 * Arrastando pelo cabeçalho: passou da metade da tela (24 px de folga), ele troca de lado na hora. Como no Contador de Loot,
 * o cabeçalho fica parado embaixo do cursor e o painel é que vai para o outro lado (antes o cabeçalho pulava para longe do
 * cursor). A decisão é pelo meio do cabeçalho, que não anda na troca: sem ir e voltar.
 */
let arrasto = null;
let engolirClique = false;   // #843: o clique que termina um arrasto
function startDragWatch() {
	if (arrasto) return;
	arrasto = { seen: false, shift: 0 };
	requestAnimationFrame(dragWatch);
}
function dragWatch() {
	if (!arrasto) return;
	if (!widget._cancelDrag) { if (arrasto.seen) { endDragWatch(); return; } requestAnimationFrame(dragWatch); return; }
	arrasto.seen = true;
	const b = box(), hd = b?.querySelector('.gw-bar');
	if (b && hd && !ladoFixo()) {
		const r0 = hd.getBoundingClientRect(), mid = r0.top + r0.height / 2, H = innerHeight;
		const baixo = prefs.baixo ? mid >= H / 2 - 24 : mid > H / 2 + 24;
		if (baixo !== !!prefs.baixo) {
			prefs.baixo = baixo;
			b.classList.toggle('baixo', baixo);
			const d = (r0.top - hd.getBoundingClientRect().top) / uiScale();   // quanto o cabeçalho andou: o painel anda ao contrário
			arrasto.shift += d;
			b.style.transform = arrasto.shift ? `translateY(${arrasto.shift}px)` : '';
		}
	}
	requestAnimationFrame(dragWatch);
}
/**
 * Fim do arrasto. Chamado pelo onDragStop, ANTES de o WindowPlace gravar a posição: se o deslocamento só fosse passado para o
 * `top` um quadro depois, a posição lembrada ficava a de antes da troca de lado, e a barra pulava a cada mapa recarregado
 * (troca de membro do grupo, teleporte).
 */
function endDragWatch() {
	if (!arrasto) return;
	const b = box(), shift = arrasto.shift;
	arrasto = null;
	if (b) b.style.transform = '';
	if (shift) widget._host.style.top = `${widget._host.offsetTop + shift * uiScale()}px`;
	cabecalhoNaTela();
	save();
}
/**
 * O cabeçalho flutua fora do painel: com o painel encostado na borda de cima ou de baixo da tela, ele ficaria fora dela. Aí vai
 * para o outro lado (no Automático fica gravado; numa posição fixa, só enquanto não couber).
 */
function cabecalhoNaTela() {
	const b = box(), hd = b?.querySelector('.gw-bar');
	if (!b || !hd || b.hidden) return;
	const r = hd.getBoundingClientRect();
	if (!r.height) return;
	const baixo = b.classList.contains('baixo');
	const vira = baixo ? r.bottom > innerHeight : r.top < 0;
	if (!vira) return;
	b.classList.toggle('baixo', !baixo);
	if (!ladoFixo()) { prefs.baixo = !baixo; save(); }
}

/**
 * Resultado de ação do Grupo, num aviso colado na barra (#843: em cima ou embaixo, escolha nas opções do Grupo). Ele flutua
 * fora do painel, como o cabeçalho: aparecer e sumir não mexe nos cartões nem na posição da barra. Some em 6 s.
 */
let avisoTimer = null;
export function aviso(texto, tipo, botao = null, evento = false) {
	const f = box()?.querySelector('.gw-foot');
	if (f && visivel() && texto) {
		f.textContent = texto;
		f.className = `gw-foot ${tipo}${botao ? ' com-acao' : ''}`;
		if (botao) {   // #1549: { label, run }
			const tx = document.createElement('span'), b = document.createElement('button');
			tx.textContent = texto;
			b.textContent = botao.label;
			b.addEventListener('click', e => { e.stopPropagation(); f.hidden = true; botao.run(); });
			f.replaceChildren(tx, b);
		}
		f.hidden = false;
		// encostada na borda da tela, o aviso iria para fora dela: desta vez aparece do outro lado
		const b = box();
		b.classList.toggle('aviso-cima', prefs.aviso === 'cima');
		const r = f.getBoundingClientRect();
		if (r.bottom > innerHeight || r.top < 0) b.classList.toggle('aviso-cima');
		clearTimeout(avisoTimer);
		avisoTimer = setTimeout(() => { f.hidden = true; }, botao ? 12000 : 6000);
	}
	for (const fn of ouvintes) { try { fn(state, { texto, tipo, evento }); } catch { /* janela fechada */ } }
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
	if (!completo && state?.cp) novo.cp = state.cp;   // as composições também
	for (const x of novo.ms || []) nomeDoServidor(x.mob, x.mn);
	for (const m of novo.g || []) if (m[22] === 3 && novo.o?.fr?.includes(m[0])) m[22] = 4;   // #1763: esperando, mas caçando
	// #1749: os tempos da comida mudam a cada pedido; eles vão no fim, fora da comparação
	const corte = body.lastIndexOf(',"cm":{'), agora = (corte > 0 ? body.slice(0, corte) : body) + Comida.chave(novo.cm);
	const mudou = agora !== last || completo;
	last = agora;
	state = novo;
	Comida.recebe(novo.cm, novo.me);
	if (mudou) { draw(); avisarOuvintes(); }
	syncTimer();
	return state;
}

/** Pedido cru ao @grupoui (a janela do Grupo pede a ficha por aqui). */
export function perguntar(line, timeout = 8000) {
	if (!ask) return Promise.reject(new Error('sem ponte'));
	return ask('grupoui', line, timeout);
}

/** Pedido de ação (@grupoui). Devolve { ok, texto }. `quieto`: sem aviso quando dá certo (a troca já tem o voo de câmera). */
export async function acao(line, okMsg, quieto = false) {
	if (!ask) return { ok: false, texto: 'Servidor indisponível.' };
	let r = '';
	try { r = await ask('grupoui', line, 10000); } catch { r = 'err|O servidor não respondeu.'; }
	const ok = r.startsWith('ok|');
	if (!ok && /^trocar /.test(line)) globalThis.__grupoVoo?.cancela?.();
	const texto = ok ? okMsg || r.slice(3) : r.slice(4) || 'Não deu certo.';
	if (!ok || !quieto) aviso(texto, ok ? 'ok' : 'bad');
	last = '';
	setTimeout(() => pedir(), 600);
	return { ok, texto };
}

// ---------------------------------------------------------------- #1549: Desfazer a última mudança, tirar ou adicionar
const DESFAZER = 115000;   // o servidor aceita por 2 min
let ultimo = null;         // { tirou, cids, nome, em }
const nomeDe = v => (v.length === 1 ? v[0][1] : `${v.length} personagens`);
/** A última mudança que ainda dá para desfazer: { tirou, cids, nome } ou null. Uma mudança já revertida de outro jeito não conta. */
export function podeDesfazer() {
	const u = ultimo, faz = u ? Date.now() - u.em : 0;
	if (!u || faz > DESFAZER) return null;
	if (faz < 2000) return u;   // o estado do servidor ainda pode ser o de antes
	const aqui = cid => [...(state?.g || []), ...(state?.f || [])].some(m => m[0] === cid);
	return u.cids.some(cid => (u.tirou ? !aqui(cid) : aqui(cid))) ? u : null;
}
const botaoDesfazer = () => ({ label: 'Desfazer', run: () => desfazer() });
/** Adiciona um ou vários: `quem` = linhas da lista "Na conta" ([cid, nome, ...]). O Desfazer passa a ser desta mudança. */
export async function adicionar(quem) {
	const x = await acao(`adicionar ${quem.map(v => v[0]).join(',')}`, '', true);
	if (!x.ok) return x;
	ultimo = { tirou: false, cids: quem.map(v => v[0]), nome: nomeDe(quem), em: Date.now() };
	x.texto = `Adicionando ${ultimo.nome} ao grupo...`;
	aviso(x.texto, 'ok', botaoDesfazer());
	avisarOuvintes();
	return x;
}
/** Tira um membro (cid) ou todos ('todos'). O aviso da barra traz o Desfazer; a janela do Grupo tem o botão dela. */
export async function tirar(quem) {
	const sai = (state?.g || []).filter(m => m[0] !== state.me && (quem === 'todos' || m[0] === quem));
	const jan = janela();
	for (const m of sai) jan?.marcarSaindo?.(m[0]);   // #819: o card já vai para "Na conta"
	const x = await acao(`soltar ${quem}`, '', true);
	if (!x.ok) { for (const m of sai) jan?.desmarcarSaindo?.(m[0]); return x; }
	const nome = nomeDe(sai);
	x.texto = `${nome} ${sai.length === 1 ? 'saiu' : 'saíram'} do grupo.`;
	ultimo = { tirou: true, cids: sai.map(m => m[0]), nome, em: Date.now() };
	aviso(x.texto, 'ok', botaoDesfazer());
	avisarOuvintes();
	return x;
}
/** Desfaz a última mudança: quem saiu volta ao mesmo lugar da barra; quem foi adicionado sai, mesmo no meio da entrada. */
export async function desfazer() {
	const t = podeDesfazer();
	if (!t) return { ok: false, texto: 'Não há mudança recente no grupo para desfazer.' };
	ultimo = null;
	for (const cid of t.cids) if (t.tirou) janela()?.desmarcarSaindo?.(cid); else janela()?.marcarSaindo?.(cid);
	const x = await acao(`${t.tirou ? 'desfazer' : 'cancelar'} ${t.cids.join(',')}`, t.tirou ? `${t.nome}: voltando para o grupo...` : `${t.nome}: fora do grupo de novo.`);
	if (!x.ok && !t.tirou) for (const cid of t.cids) janela()?.desmarcarSaindo?.(cid);
	avisarOuvintes();
	return x;
}

// ---------------------------------------------------------------- #1809: deixar em missão no mapa em que está
/** Quem está no Seguir de `cid` (e quem segue esses), no mesmo lugar que ele: iria junto. */
export function seguidores(cid) {
	const g = outros(), lug = lugarDe(g.find(m => m[0] === cid) || []), v = [];
	for (let i = -1; i < v.length; i++) {
		const guia = i < 0 ? cid : v[i][0];
		v.push(...g.filter(m => m[0] !== cid && !m[12] && m[16] === guia && lugarDe(m) === lug && !v.includes(m)));
	}
	return v;
}
/** Por que a equipe `v` (linhas do estado; a primeira é o capitão) não pode ficar em missão onde ele está. '' = pode. */
function naoFica(v) {
	const caido = v.find(m => m[11]), sem = v.find(m => m[24] <= 0), max = state?.o?.max || 4;
	const ja = (state?.ms || []).reduce((n, x) => n + (x.fim ? 0 : x.eq?.length || 0), 0);
	return caido ? `${caido[1]} está no chão` : v[0][30] === 1 ? 'Cidade não serve para missão' : v[0][30] === 2 ? 'Dungeon não serve para missão'
		: sem ? `${sem[1]} está sem tempo de missão hoje` : ja + v.length > max ? (ja >= max ? `Já são ${ja} em missão, o limite` : `Só cabe${max - ja > 1 ? 'm' : ''} mais ${max - ja} em missão`) : '';
}
/** As entradas do menu do cartão: ele, e ele com quem o segue. */
function menuFica(m) {
	const v = seguidores(m[0]);
	const entrada = (label, quem) => {
		const por = naoFica(quem);
		return { label, icon: '⚑', disabled: !!por, detail: por || (quem.length > 1 ? `Vão junto: ${quem.slice(1).map(x => x[1]).join(', ')}` : `Tem ${dura(m[24])} de missão`),
			action: () => acao(`missao aqui ${quem.map(x => x[0]).join(',')}`, `${quem.map(x => x[1]).join(', ')} em missão em ${nomeMapa(m[9])}.`) };
	};
	return [entrada('Deixar em missão aqui', [m]), v.length && entrada(`Em missão com quem o segue (+${v.length})`, [m, ...v])];
}
/**
 * Saindo de um morador do lounge que está caçando: ele fica em missão, volta para o lounge ou você desiste da troca? O servidor diz se cabe
 * perguntar. Devolve { ir, missao, motivo } (motivo = queria, mas não dá; missao = o fim do pedido de troca, com quando ela para, #1819).
 */
const ultima = Preferences.get('MissaoParadas', { seg: 120, segOn: false, qd: 5, qdOn: false }, 1.0);   // a última escolha; o item depende do mapa, não fica
async function perguntarDeixar() {
	const eu = visita();
	if (!eu) return { ir: true };
	let r = '';
	try { r = await ask('grupoui', 'missao sair', 3000); } catch { return { ir: true }; }
	const [ok, como, a, mapa] = r.split('|');
	if (ok !== 'ok' || como === '0') return { ir: true };
	if (como === '2') return { ir: true, motivo: a };
	const v = state?.o?.para ? { seg: { on: ultima.segOn, n: ultima.seg }, qd: { on: ultima.qdOn, n: ultima.qd }, item: { on: false, id: 0, n: 100 } } : null;   // servidor antigo: sem escolher
	const x = await UiTheme.gameConfirm({ title: `Deixar ${eu[1]} em missão aqui?`,
		text: [`Continua caçando em ${nomeMapa(mapa)} enquanto você joga com outro personagem. Gasta o tempo de missão: tem ${dura(+a)}.`],
		...(v && { corpo: Paradas.bloco(v, { mapa }), nota: 'Ligue o que deve encerrar a missão. Ela para também quando você chamar ou quando o tempo acabar.', confirma: () => Paradas.falta(v) }),
		ok: 'Deixar em missão', alt: 'Voltar para o lounge' });
	if (x !== true) return { ir: !!x, missao: '' };
	if (v) { Object.assign(ultima, { seg: v.seg.n, segOn: v.seg.on, qd: v.qd.n, qdOn: v.qd.on }); ultima.save?.(); }
	return { ir: true, missao: ` missao${v ? ` ${Paradas.texto(v)}` : ''}` };
}

/** Troca (#791): com o voo de câmera, sobe primeiro e pede a troca lá em cima (o mapa recarrega escondido). */
export async function trocar(cid, nome) {
	if (!ask || busy || globalThis.__grupoVoo?.ativo?.()) return;
	// #806: ele caçava como membro? Depois da troca o bot dele parou: pergunta (ou faz o que ficou escolhido) se continua.
	const cacava = !!(state?.g?.find(m => m[0] === cid) || moradoresNoMundo().find(m => m[0] === cid && m[23]))?.[13];
	busy = true;
	const de = visita()?.[1], deixa = await perguntarDeixar().catch(() => ({ ir: true }));   // #1809
	if (!deixa.ir) { busy = false; return; }
	try { await globalThis.__grupoVoo?.antes?.(); } catch { /* sem voo: troca direto */ }
	busy = false;
	cancelarAssumir();   // #806: uma troca nova cancela a pergunta da anterior (o bot seria ligado no personagem errado)
	const r = await acao(`trocar ${cid}${deixa.missao || ''}`, `Trocando para ${nome}...${deixa.missao ? ` ${de} fica em missão.` : ''}`);
	if (r.ok && deixa.motivo) try { NotifyCenter.aviso({ icon: '☾', title: `${de} parou de caçar`, text: `Voltou para o lounge. ${deixa.motivo}` }); } catch { /* só o aviso */ }
	if (!r.ok || !cacava) return;
	const como = assumirDe(cid);
	if (como === 'membro') return;   // #823: ele já segue caçando como membro
	const pronto = e => {
		if (Number(e.detail?.gid) !== Number(cid)) return;
		removeEventListener('ro-personagem-pronto', pronto);
		clearTimeout(assumindo.desiste);
		assumindo.depois = setTimeout(async () => {
			// #867: o servidor para o bot de quem estava em Seguir quando você estava parado, e de quem está em cidade. Aí não
			// há o que perguntar (e "Meu perfil" não pode religar o bot).
			try {
				const g = await ask('botui', 'get', 6000);
				const st = g.startsWith('ok|{') ? JSON.parse(g.slice(3))?.st : null;
				if (st && (!st.on || st.s === 'desligado')) return;
			} catch { /* sem resposta: segue como antes */ }
			if (como === 'perguntar') perguntarAssumir(cid, nome);
			else continuarCacando(cid, nome, como);
		}, 600);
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


/** #904: intervalo do estado do grupo (ms), salvo nas preferências da barra. */
export function intervalo() { return INTERVALOS.includes(prefs.poll) ? prefs.poll : POLL; }
export function setIntervalo(ms) {
	if (!INTERVALOS.includes(ms) || ms === intervalo()) return;
	prefs.poll = ms;
	save();
	syncTimer();
}
let relogio = 0;   // #1749: os tempos da comida andam sozinhos na barra, sem pedir nada
let emVoo = false;   // com 0,5 s, o pedido seguinte não sai antes do anterior responder
function syncTimer() {
	clearInterval(timer);
	timer = null;
	const anda = widget.__active && visivel() && !classico();
	if (anda !== !!relogio) { clearInterval(relogio); relogio = anda ? setInterval(draw, 5000) : 0; }   // não recomeça a cada pedido: com o estado de 3 em 3 s, nunca chegaria aos 5
	if (widget.__active && (visivel() || moradores().length)) timer = setInterval(() => {
		if (emVoo) return;
		emVoo = true;
		pedir().finally(() => { emVoo = false; });
	}, intervalo());
}

const janela = () => UIManager.getComponent('GrupoWindow');

function menu(e, cid) {
	const fora = visita(), m = fora?.[0] === cid ? fora : state?.g?.find(x => x[0] === cid);
	if (!m) return;
	const [, name, , , , , , , , , , dead, modo = 0] = m;
	const mine = cid === state.me, segue = m[16] || 0, lug = lugarDe(m), naMissao = lug === 2;
	// #803: subgrupo: no Seguir, segue você (quem você controla) ou outro membro
	const guias = mine ? [] : state.g.filter(x => x[0] !== cid)
		.map(x => ({ label: `Seguir ${x[1]}${x[0] === state.me ? ' (mesmo depois de trocar)' : ''}`, checked: modo === 0 && segue === x[0], action: async () => { await acao(`segue ${cid} ${x[0]}`); if (modo !== 0) acao(`modo ${cid} 0`); } }));
	PopupMenu.open(e.clientX, e.clientY, [
		{ title: name },
		fora === m && { label: 'Entrar no grupo', icon: '＋', hint: janela()?.limite?.(m[3]) || 'Você passa a jogar com o grupo', disabled: !!janela()?.limite?.(m[3]), action: entrarNoGrupo },
		!mine && { label: `Jogar com ${name}`, icon: '⇄', disabled: !!dead, hint: dead ? 'Está caído' : '', action: () => trocar(cid, name) },
		!mine && dead && { label: 'Levantar', icon: '✚', hint: 'Ressurreição de quem tiver no mapa, ou um Token of Siegfried', action: () => acao(`levantar ${cid}`) },
		!mine && '-',
		!mine && { label: 'Vir com você', icon: '⤓', disabled: !!fora, hint: fora ? 'Você está fora do grupo' : lug ? '' : 'Traz para o seu lado', action: () => acao(`chamar ${cid}`) },
		!mine && { label: 'Deixar descansando', icon: '☾', disabled: lug === 1, hint: lug === 1 ? 'Já está descansando' : '', action: () => acao(`descansar ${cid}`) },
		!mine && (naMissao ? { label: 'Ver a missão', icon: '⚔', action: () => janela()?.verMissao?.(m[23]) } : { label: 'Mandar caçar…', icon: '⚔', hint: 'Escolher mapa, alvos e quando parar', action: () => janela()?.mandarCacar?.({ quem: [cid, ...seguidores(cid).map(x => x[0])] }) }),
		...(mine || naMissao ? [] : menuFica(m)),
		!mine && '-',
		!mine && naMissao && { label: 'O modo dele se escolhe na missão', disabled: true },
		!mine && !naMissao && { label: 'Seguir quem você controla', hint: 'Troca junto com você', checked: modo === 0 && !segue, action: async () => { if (segue) await acao(`segue ${cid} 0`); if (modo !== 0) acao(`modo ${cid} 0`); } },
		...(naMissao ? [] : guias),
		!mine && !naMissao && { label: 'Solo', checked: modo === 1, action: () => acao(`modo ${cid} 1`) },
		!mine && !naMissao && { label: 'Parado', checked: modo === 2, action: () => acao(`modo ${cid} 2`) },
		'-',
		mine && { label: 'Ir sozinho', icon: '☾', disabled: !podeSozinho(), hint: fora ? 'Você está fora do grupo' : podeSozinho() ? 'Os outros vão descansar' : 'Ninguém está com você', action: irSozinho },
		mine && { label: 'Chamar todos', icon: '⤓', disabled: !podeChamar(), action: chamarTodos },
		mine && { label: 'Todos no meu alvo', icon: '⌖', disabled: !!fora, action: () => acao('alvo') },
		mine && { label: 'Segurem a posição', icon: '⚓', disabled: !!fora, checked: !!state.o?.segura, action: () => acao('segurar') },
		mine && { label: 'Configurar a barra…', icon: '⚙', action: () => UIManager.getComponent('GrupoBarraConfig')?.open?.() },
		...(mine ? WidgetSize.entries('GrupoWidget').slice(0, 2) : []),   // tema e tamanho
		mine && { label: 'Arrumar as mochilas de todos', icon: '▣', hint: 'Auto Sell, reciclagem, Auto Store e o Guardar da Mochila de cada um, agora', action: () => acao('arrumar') },
		!mine && { label: `Ir até ${name}`, icon: '➜', hint: 'Você vai até onde ele está; quem está com você vem junto', action: () => acao(`ir ${cid}`) },
		{ label: 'Ficha do personagem', icon: '☰', action: () => janela()?.abrir?.(cid) },
		!mine && { label: 'Configurar no Auto Caça…', icon: '⚙', action: () => UIManager.getComponent('BotWindow')?.openFor?.(cid, name) },
		!mine && '-',
		!mine && { label: 'Tirar do grupo', danger: true, action: () => tirar(cid) },
	]);
}

widget.init = function () {
	// #843: arrasta por qualquer parte da barra. Só vira arrasto depois de 6 px (antes disso é clique); o clique que vem no fim
	// de um arrasto (mouse ou toque) é engolido, para não trocar de personagem nem mudar o modo sem querer.
	this.draggable('#GrupoBarra');
	this.dragThreshold = 6;
	this.placeSize = {   // #1370: compacta/normal e horizontal/vertical de cada tela; #1749: o desenho e as opções também
		get: config,
		set: s => {
			for (const k of CONFIG) if (s[k] !== undefined) prefs[k] = structuredClone(s[k]);
			if (!DESENHOS[prefs.d]) prefs.d = PADRAO.d;
			if (CONFIG.some(k => s[k] === undefined)) queueMicrotask(() => WindowPlace.sizeChanged(this));   // tela guardada antes da #1749: completa o que falta
			syncTimer();
			const baixo = prefs.baixo;
			draw();
			// ainda fora do lugar (o WindowPlace põe em seguida): o lado do cabeçalho não pode mudar por causa desta posição
			if (prefs.baixo !== baixo) { prefs.baixo = baixo; box()?.classList.toggle('baixo', !!baixo); }
			save();
		},
	};
	this.canStartDrag = () => { startDragWatch(); return true; };
	this.onDragStop = (ev, { moved }) => {
		endDragWatch();   // antes de o WindowPlace gravar a posição (senão ela fica a de antes da troca de lado)
		if (!moved) return;
		engolirClique = true;
		setTimeout(() => { engolirClique = false; }, 400);
	};
	this._host.style.left = '12px';   // só a 1ª vez: depois vale a âncora do WindowPlace
	this._host.style.top = '180px';
	const r = this.getRoot();
	r.addEventListener('click', e => {
		if (engolirClique) { engolirClique = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
		const a = e.target.closest('[data-a]')?.dataset.a;
		if (a === 'win') return janela()?.toggle?.();
		if (a === 'call') return chamarTodos();
		if (a === 'solo') return irSozinho();
		if (a === 'comps') return menuComps(e);
		if (a === 'cfg') return UIManager.getComponent('GrupoBarraConfig')?.open?.();   // #1749
		const lugar = e.target.closest('[data-mesa]');   // #1749: espaço de comida: o que dar
		if (lugar) {
			e.stopPropagation();
			lugar.blur();
			const [cid, slot] = lugar.dataset.mesa.split(':').map(Number), quem = [...(state?.g || []), visita()].find(m => m?.[0] === cid);
			return quem && Comida.menu({ cid, nome: quem[1], slot, seat: lugar, ask, aviso, depois: () => { last = ''; pedir(); } });
		}
		const lug = e.target.closest('[data-lugar]');   // #1551: o selo do lugar
		if (lug) { e.stopPropagation(); return +lug.dataset.l === 2 ? janela()?.verMissao?.(state?.g?.find(m => m[0] === +lug.dataset.lugar)?.[23]) : acao(`chamar ${lug.dataset.lugar}`); }
		if (a === 'compact') { prefs.compact = !prefs.compact; save(); draw(); WindowPlace.sizeChanged(widget); return; }
		if (a === 'horiz') { prefs.horiz = !prefs.horiz; save(); draw(); WindowPlace.sizeChanged(widget); return; }   // #843
		const ret = e.target.closest('[data-retentar]')?.dataset.retentar, esq = e.target.closest('[data-esquecer]')?.dataset.esquecer;   // #1547
		if (ret) return acao(`retentar ${ret}`);
		if (esq) return acao(`esquecer ${esq}`);
		const modo = e.target.closest('[data-modo]');
		if (modo) { e.stopPropagation(); return acao(`modo ${modo.dataset.modo} ${(+modo.dataset.v + 1) % MODOS.length}`); }
		const m = e.target.closest('.gw-m');
		if (m && !m.classList.contains('me') && !m.classList.contains('dead') && !m.classList.contains('morto') && !m.classList.contains('falta')) trocar(+m.dataset.cid, [...(state?.g || []), visita()].find(x => x?.[0] === +m.dataset.cid)?.[1] || '');
	});
	// toque e caneta: não há hover; o cabeçalho acende por 4 s
	let toque = 0;
	r.addEventListener('pointerdown', e => {
		if (e.pointerType === 'mouse') return;
		box()?.classList.add('acesa');
		clearTimeout(toque);
		toque = setTimeout(() => box()?.classList.remove('acesa'), 4000);
	});
	Comida.ligaDicas(r, cid => { const ctx = state && contexto(), m = ctx?.g.find(x => x[0] === cid); return m ? { m, ctx, mapa: nomeMapa(m[9]) } : null; });
	r.addEventListener('contextmenu', e => {
		const m = e.target.closest('.gw-m,.gr');
		if (!m) return;
		e.preventDefault();
		e.stopPropagation();
		menu(e, +m.dataset.cid);
	});
};
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	readyAt = 0;                      // #1191: sem espera; a ponte segura o pedido feito no meio da troca de mapa
	last = '';
	draw();                           // mantém os cartões de antes (troca e teleporte remontam a barra)
	requestAnimationFrame(() => { ladoPelaPosicao(); cabecalhoNaTela(); });   // #843: o WindowPlace já pôs a barra no lugar dela
	syncTimer();
	pedir();
	try { dispatchEvent(new CustomEvent('ro-grupo-barra-montada')); } catch { /* sem janela */ }
};
widget.onRemove = () => { clearInterval(timer); clearInterval(relogio); timer = null; relogio = 0; Comida.dica.hide(); };
/** `@@event grupoui mudou` (alguém entrou ou saiu) ou `ok <texto>` / `erro <texto>`: avisa e pede o estado. */
widget.serverEvent = function (text) {
	const t = String(text).trim();
	const av = /^aviso (\w+) (\d+) (.+)$/.exec(t);   // #1555
	if (av) return avisoDoGrupo(av[1], +av[2], av[3]);
	const m = /^(ok|erro) (.+)$/.exec(t);
	if (m) aviso(m[2], m[1] === 'ok' ? 'ok' : 'bad', m[1] === 'ok' && podeDesfazer() ? botaoDesfazer() : null, true);   // "entrou ao seu lado" não tira o Desfazer
	if (m && m[1] === 'erro') globalThis.__grupoVoo?.cancela?.();   // troca recusada: a câmera desce no mesmo personagem
	if (t === 'mudou' || m) { last = ''; pedir(janela()?.__active); }
};
/** #1555: aviso com a ação no próprio cartão, no topo. O servidor já filtra os tipos desligados. */
function avisoDoGrupo(tipo, id, texto) {
	const nome = state?.g?.find(m => m[0] === id)?.[1] || '';
	const faz = { morte: ['Levantar', () => acao(`levantar ${id}`)], mochila: ['Arrumar mochilas', () => acao('arrumar')], parou: ['Chamar', () => acao(`chamar ${id}`)],
		pontos: [`Jogar com ${nome}`, () => trocar(id, nome)], missao: ['Ver', () => janela()?.verMissao?.(id)] }[tipo];
	const longe = lugarDe(state?.g?.find(m => m[0] === id) || []) === 2;
	NotifyCenter.aviso({ icon: { morte: '☠', mochila: '▣', parou: '⏸', buff: '⌛', pontos: '✦', missao: '⚔' }[tipo] || '•', title: 'Grupo', text: texto, cls: tipo === 'morte' ? '' : 'rank',
		...(faz && !(tipo === 'morte' && longe) ? { button: faz[0], action: faz[1] } : {}) });
	last = '';
	pedir(janela()?.__active);
}
/** GrupoTroca: a conexão passou para `gid`. Os cartões ficam e só o "você" muda; o estado novo chega depois do mapa. */
widget.trocou = gid => { if (state?.g?.some(m => m[0] === gid) || moradores().some(m => m[0] === gid)) { state = { ...state, me: gid, v: 0 }; last = ''; draw(); avisarOuvintes(); } };
/** Troca de personagem do grupo (#801): pede o estado na hora. */
widget.onTrocaPersonagem = () => { readyAt = 0; pedir(); };
/** #813: o GrupoTroca lê o estado (quem é o líder) e pede a troca antes da seleção de personagem. */
widget.estado = () => state;
widget.trocarPara = (cid, nome) => trocar(cid, nome);
widget.setTransport = fn => { ask = fn; };
/** #843: lado do cabeçalho (opção da janela do Grupo): 'auto', 'cima' ou 'baixo'. */
widget.ladoCabecalho = v => {
	if (v === undefined) return prefs.lado || 'auto';
	prefs.lado = v === 'cima' || v === 'baixo' ? v : 'auto';
	save();
	draw();
	if (prefs.lado === 'auto') ladoPelaPosicao();
	return prefs.lado;
};
/** #843: onde aparece o aviso de resultado (opção da janela do Grupo): 'baixo' ou 'cima' da barra. */
widget.ladoAviso = v => {
	if (v === undefined) return prefs.aviso === 'cima' ? 'cima' : 'baixo';
	prefs.aviso = v === 'cima' ? 'cima' : 'baixo';
	save();
	draw();
	return prefs.aviso;
};
/** Mostrar/esconder a barra (opção da janela do Grupo). */
widget.mostrarBarra = on => { prefs.bar = !!on; save(); draw(); syncTimer(); };
widget.barraLigada = () => !!prefs.bar;

// Teclas de troca: membro 1..6 na ordem da barra (a ordem muda arrastando na janela). Sem tecla padrão: escolha em Esc → Atalhos.
const teclas = [];
for (let i = 0; i < TECLAS; i++) {
	teclas.push(Hotkeys.register({ id: `grupo.membro${i + 1}`, label: `Jogar com o ${i + 1}º do grupo`, module: 'Grupo de personagens', group: 'personagem',
		run: () => { const m = comFaltas(state)[i]; if (m && !m.falta && m[0] !== state.me && !m[11]) trocar(m[0], m[1]); } }));
}
// #1561: trocar pela ordem e voltar ao último; #1551 e #1554: lugares e composições; ordens rápidas. Tudo sem tecla padrão.
let anterior = 0, euAgora = 0;
aoMudar(() => { const me = state?.me || 0; if (me && me !== euAgora) { if (euAgora) anterior = euAgora; euAgora = me; } });
const vizinho = passo => () => {
	const g = (state?.g || []).filter(m => !m[11]), i = g.findIndex(m => m[0] === state?.me);
	const m = g.length > 1 ? g[(i + passo + g.length) % g.length] : null;
	if (m) trocar(m[0], m[1]);
};
const atalho = (id, label, run) => Hotkeys.register({ id: `grupo.${id}`, label, module: 'Grupo de personagens', group: 'personagem', run });
atalho('proximo', 'Jogar com o próximo do grupo', vizinho(1));
atalho('antes', 'Jogar com o anterior do grupo', vizinho(-1));
atalho('ultimo', 'Voltar ao último personagem que você usou', () => {
	const m = state?.g?.find(x => x[0] === anterior), mora = moradores().find(x => x[0] === anterior && x[1]);
	if (m ? !m[11] : mora) trocar(anterior, m ? m[1] : mora[3]);
});
atalho('sozinho', 'Grupo: ir sozinho', irSozinho);
atalho('chamar', 'Grupo: chamar todos', chamarTodos);
atalho('alvo', 'Grupo: todos no meu alvo', () => acao('alvo'));
atalho('segurar', 'Grupo: segurem a posição (liga e desliga)', () => acao('segurar'));
atalho('arrumar', 'Grupo: arrumar as mochilas de todos', () => acao('arrumar'));
const teclasComp = [];
for (let i = 0; i < 6; i++) teclasComp.push(atalho(`comp${i + 1}`, `Usar a ${i + 1}ª composição do grupo`, async () => { if (!state?.cp) await pedir(true); const c = comps()[i]; if (c) usarComp(c[0]); }));
Mesa.onChange(() => { if (widget.__active && !classico()) draw(); });   // a sua comida, na hora
addEventListener('ro-hotkey-changed', e => { if (String(e.detail?.id || '').startsWith('grupo.membro')) { last = ''; draw(); } });

export default UIManager.addComponent(widget);
