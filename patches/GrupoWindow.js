/**
 * Janela do Grupo (épico 55, #792). Prévia aprovada: ro-source/docs/grupo-personagens/preview.html.
 *
 * Esquerda: os personagens da conta em cards com o desenho (como a janela Personagens); os do grupo vêm primeiro e em
 * destaque, na ordem da barra e das teclas (arraste para mudar). Clique num card = a ficha dele; fora do grupo, "Adicionar".
 * As opções do grupo ficam na aba "Opções do grupo". O desenho segue a aparência do servidor: trocar item ou costume muda o card sozinho. Direita: a ficha do escolhido com as abas Personagem, Classe, Skills e Auto Caça. O modo e quem ele segue
 * são do grupo; como ele luta é o Auto Caça de sempre ("Configurar no Auto Caça…" abre a janela já nesse personagem).
 *
 * Servidor: @grupoui (ver GrupoWidget.js). Dados: `estado` (lista completa ao abrir) e `ficha <cid>` do escolhido, a cada 3 s
 * só com a janela aberta. Alt+Y, ☰ da barra ou Esc → Personagem. Instalado por scripts/mochila/grupo.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { fichaDoJob } from 'UI/Components/GuiaClasse/GuiaFichas.js';
import { drawChar, loadChar, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';
import { grupoEstado, aoMudar, pedir, acao, trocar, perguntar, esc, jobName, corDe, MODOS, ASSUMIR, assumirDe, assumirPara } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import css from './GrupoWindow.css?raw';

const POLL = 3000;
const ATR = ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK'], TRAIT = ['POW', 'STA', 'WIS', 'SPL', 'CON', 'CRT'];
const skillNome = id => DB.getSkillName?.(id) || SkillInfo[id]?.SkillName || `Skill #${id}`;

let keepOpen = false, sel = 0, escolhido = 0, rolar = false, aba = 'p', ficha = null, fichaDe = 0, timer = null, arrastando = 0;

/** Tamanho e divisória (#815): largura e altura da janela e a largura da coluna dos cards; 0 = padrão do CSS. */
const prefs = Preferences.get('GrupoWindow', { w: 0, h: 0, left: 0 }, 1.0);
const SIZE = { minW: 760, minH: 480, minLeft: 200, minRight: 420 };

const win = new GUIComponent('GrupoWindow', css);
win.render = () => `<div id="GrupoWindow" class="ui-win">
	<div class="ui-win-title gwn-title"><span class="ui-title-text">Grupo de personagens</span>
		<button class="ui-titlebtn" data-a="help" title="Como funciona">?</button>
		<button class="ui-titlebtn ui-x" data-a="close" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body gwn-body">
		<div class="gwn-l">
			<div class="gwn-h5">No grupo <span class="ui-muted gwn-cnt"></span><span class="grow"></span><span class="gwn-note">arraste para ordenar</span></div>
			<div class="gwn-cards gwn-in"></div>
			<div class="gwn-h5">Na conta <span class="ui-muted gwn-cnt2"></span><span class="grow"></span><span class="gwn-note" title="A ordem vale na seleção de personagem do login e na janela Personagens">arraste para ordenar</span></div>
			<div class="gwn-cards gwn-out"></div>
		</div>
		<div class="gwn-split" title="Arraste para mudar a largura das colunas (clique duplo: padrão)"></div>
		<div class="gwn-r">
			<div class="gwn-who"></div>
			<div class="ui-tabs gwn-tabs"><button data-t="p" class="on">Personagem</button><button data-t="c">Classe</button><button data-t="s">Skills</button><button data-t="a">Auto Caça</button><button data-t="o">Opções do grupo</button></div>
			<div class="gwn-pane" data-p="p"></div>
			<div class="gwn-pane" data-p="c" hidden></div>
			<div class="gwn-pane" data-p="s" hidden></div>
			<div class="gwn-pane" data-p="a" hidden></div>
			<div class="gwn-pane gwn-opcoes" data-p="o" hidden>
				<label class="ui-switch" title="A câmera sobe às nuvens na troca e desce no personagem novo."><input type="checkbox" data-o="voo"><i></i>Voo de câmera na troca</label>
				<label class="ui-switch" title="Ao entrar no jogo, quem estava no grupo volta ao seu lado."><input type="checkbox" data-o="volta"><i></i>Voltar com o grupo ao entrar no jogo</label>
				<label class="ui-switch" title="Ao chegar numa cidade (inclui o arpg_hub), quem do grupo está caído ressuscita com a vida cheia e vem para o seu lado."><input type="checkbox" data-o="revive"><i></i>Ressuscitar os caídos ao chegar na cidade</label>
				<label class="ui-switch" title="A barra com os personagens do grupo na tela."><input type="checkbox" data-o="barra"><i></i>Barra do Grupo na tela</label>
				<span class="gwn-note">Cabeçalho da barra</span>
				<span class="ui-seg gwn-lado" title="Automático: em cima do painel na metade de cima da tela e embaixo na metade de baixo (troca ao arrastar)."><button data-lado="auto">Automático</button><button data-lado="cima">Sempre em cima</button><button data-lado="baixo">Sempre embaixo</button></span>
				<span class="gwn-note">Diferença máxima de nível no grupo</span>
				<span class="gwn-nivel" title="Ninguém novo entra se o grupo passar desta diferença entre o menor e o maior nível base. Quem já está no grupo continua.">
					<input class="ui-input" type="number" min="0" max="1000" step="1" data-nivel> <span class="gwn-note">níveis (0 = sem limite; quem já está no grupo continua)</span></span>
				<span class="gwn-note">Aviso da barra (resultado das ações)</span>
				<span class="ui-seg gwn-aviso" title="O aviso flutua colado na barra e some em 6 s, sem mexer nos cartões."><button data-aviso="baixo">Embaixo</button><button data-aviso="cima">Em cima</button></span>
				<span class="gwn-note">EXP da party</span>
				<span class="ui-seg gwn-exp"><button data-exp="0">Cada um a sua</button><button data-exp="1">Dividir igual</button></span>
				<div class="gwn-foot">
					<button class="ui-btn sm" data-a="call" title="Todos para o seu lado">⤓ Chamar todos</button>
					<button class="ui-btn sm" data-a="soltar" title="Todos os outros saem do jogo; voltam no próximo login se a opção estiver ligada">Soltar todos</button>
				</div>
			</div>
		</div>
	</div>
	<div class="gwn-help" hidden><div class="ui-dialog">
		<b>Grupo de personagens</b>
		<p>Os personagens do grupo ficam no mundo ao mesmo tempo. Você controla um; os outros jogam pelo Auto Caça no modo de cada um:</p>
		<p><b>Seguir</b>: caça perto de você e vem junto. <b>Solo</b>: caça sozinho no mapa. <b>Parado</b>: fica onde está. Em qualquer modo, quando você troca de mapa todos vão junto.</p>
		<p>Clique num personagem da barra para jogar com ele. A ordem da lista é a da barra e das teclas (Esc → Atalhos de teclado, grupo Personagem).</p>
		<div class="ui-win-foot"><span class="grow"></span><button class="ui-btn sm pri" data-a="help-ok">Entendi</button></div>
	</div></div>
	<div class="gwn-rs" data-d="e" title="Arraste para mudar a largura (clique duplo: padrão)"></div>
	<div class="gwn-rs" data-d="s" title="Arraste para mudar a altura (clique duplo: padrão)"></div>
	<div class="gwn-rs" data-d="se" title="Arraste para mudar o tamanho (clique duplo: padrão)"></div>
</div>`;
win.needFocus = true;
const root = () => win.getRoot();
const $ = s => root()?.querySelector(s);
const st = () => grupoEstado();
const membro = cid => st()?.g?.find(m => m[0] === cid);

function toast(texto, tipo = 'ok') { try { UiTheme.winToast(win, texto, tipo); } catch { /* sem tema */ } }

// ---------------------------------------------------------------- desenho dos personagens (CharSprite, como a janela Personagens)
const FRAME = 120;          // ~8 quadros por segundo, só com a janela aberta (DESEMPENHO.md)
const LOOK = ['sex', 'head', 'headpalette', 'bodypalette', 'body', 'weapon', 'shield', 'accessory', 'accessory2', 'accessory3', 'robe'];
const lookDe = (job, v) => { const o = { job }; LOOK.forEach((k, i) => { o[k] = Number(v?.[i]) || 0; }); return o; };
const pessoas = new Map();  // aparência -> { entity, ready, loading, retryAt }
let pessoasN = 0;
function pessoa(look) {
	const key = JSON.stringify(look);
	if (!pessoas.has(key)) {
		const p = { entity: makeChar(look, `grupo${pessoasN++}`), ready: false, loading: false, retryAt: 0 };
		pessoas.set(key, p);
		carregar(p);
	}
	return pessoas.get(key);
}
function carregar(p) {
	p.loading = true;
	loadChar(p.entity).then(ok => { p.ready = ok; p.loading = false; p.retryAt = ok ? 0 : Date.now() + 2000; })
		.catch(() => { p.loading = false; p.retryAt = Date.now() + 2000; });
}
const figuras = new Map();  // canvas -> pessoa
let ultimoQuadro = 0, raf = 0;
function animar() {
	raf = 0;
	if (!win.__active) return;
	const agora = Date.now();
	if (agora - ultimoQuadro >= FRAME) {
		ultimoQuadro = agora;
		for (const [canvas, p] of figuras) {
			if (!canvas.isConnected) { figuras.delete(canvas); continue; }
			if (p.ready) drawChar(canvas, p.entity, { action: 0, time: agora });
			else if (!p.loading && agora >= p.retryAt) carregar(p);
		}
	}
	raf = requestAnimationFrame(animar);
}
/** Liga o canvas à aparência; aparência nova (item, costume) troca o desenho. */
function desenho(canvas, look) {
	const key = JSON.stringify(look);
	if (canvas.dataset.look === key) return;
	canvas.dataset.look = key;
	figuras.set(canvas, pessoa(look));
	if (!raf && win.__active) raf = requestAnimationFrame(animar);
}
const nomeMapa = map => { try { return DB.getMapName?.(`${map}.rsw`, '') || map; } catch { return map; } };

// ---------------------------------------------------------------- esquerda
/** Todos os personagens da conta: os do grupo (na ordem) e os de fora. */
/**
 * Mudança na hora (pedido do usuário): tirar ou adicionar move o card já, com o selo "saindo…" / "entrando…", sem esperar os
 * 3-4 s do servidor (o personagem sai do mapa e a lista da conta só muda depois). Some quando o estado confirma, ou em 15 s.
 */
const pendentes = new Map();   // cid -> { tipo: 'saindo' | 'entrando', ate, dado }
function resolverPendentes(g, c) {
	const agora = Date.now();
	for (const [cid, x] of pendentes) {
		const noGrupo = g.some(m => m[0] === cid);
		const fora = c.find(v => v[0] === cid);
		const pronto = x.tipo === 'saindo' ? !noGrupo && fora && !fora[4] : noGrupo;
		if (pronto || agora > x.ate) pendentes.delete(cid);
	}
}
/**
 * Ligar e Desligar da conta (pedido do usuário): o card já mostra o resultado, sem esperar a lista nova. Depois da volta pela
 * seleção os pedidos ficam presos ~2,5 s e o card ficava 2-3 s como antes (aceso com Desligar, ou apagado com Ligar).
 * cid -> { pode, ate }: vale até o servidor mostrar o mesmo `pode` (só depois da seleção) ou por 30 s.
 */
const ligacao = new Map();
function todos() {
	const s = st(), g = s?.g || [], c = s?.c || [];
	resolverPendentes(g, c);
	for (const [cid, x] of ligacao) {
		const v = c.find(y => y[0] === cid);
		if ((v && !!v[5] === x.pode) || Date.now() > x.ate) ligacao.delete(cid);
	}
	const pend = cid => pendentes.get(cid)?.tipo || '';
	const dentro = g.filter(m => pend(m[0]) !== 'saindo').map((m, i) => ({ cid: m[0], nome: m[1], job: m[2], base: m[3], jl: m[4], mapa: m[9], dead: !!m[11],
		modo: m[12] || 0, look: lookDe(m[2], m[14]), grupo: true, ordem: i + 1, eu: m[0] === s.me }));
	for (const [cid, x] of pendentes)
		if (x.tipo === 'entrando' && !g.some(m => m[0] === cid)) {
			const v = x.dado;
			dentro.push({ cid, nome: v[1], job: v[2], base: v[3], jl: v[6] || 0, mapa: v[8] || '', modo: 0, look: lookDe(v[2], v[7]), grupo: true,
				ordem: dentro.length + 1, pend: 'entrando…' });
		}
	const ids = new Set(dentro.map(p => p.cid));   // a lista da conta pode estar velha (pedida antes de uma troca)
	const fora = c.filter(v => !ids.has(v[0])).map(v => ({ cid: v[0], nome: v[1], job: v[2], base: v[3], jl: v[6] || 0, mapa: v[8] || '', online: !!v[4], pode: ligacao.has(v[0]) ? ligacao.get(v[0]).pode : !!v[5],
		look: lookDe(v[2], v[7]), grupo: false, pend: pend(v[0]) === 'saindo' ? 'saindo…' : '' }));
	for (const [cid, x] of pendentes)
		if (x.tipo === 'saindo' && !fora.some(p => p.cid === cid)) {
			const m = x.dado;
			fora.unshift({ cid, nome: m[1], job: m[2], base: m[3], jl: m[4], mapa: m[9], online: true, pode: true, look: lookDe(m[2], m[14]), grupo: false, pend: 'saindo…' });
		}
	return { dentro, fora };
}
/** #864: motivo para não poder entrar no grupo pelo limite de diferença de nível ('' = pode). */
function foraDoLimite(base) {
	const s = st(), lim = s?.o?.nivel || 0, lv = (s?.g || []).map(m => m[3]).filter(Boolean);
	if (!lim || !lv.length || !base) return '';
	const de = Math.max(1, Math.max(...lv) - lim), ate = Math.min(...lv) + lim;
	if (base >= de && base <= ate) return '';
	return de > ate ? `o grupo de agora já passa do limite de ${lim} níveis de diferença: ninguém novo entra`
		: `fora do limite de ${lim} níveis de diferença do grupo (entra do Nv ${de} ao ${ate})`;
}
const cards = new Map();    // cid -> elemento (o canvas do desenho fica entre as atualizações)
function card(p) {
	let el = cards.get(p.cid);
	if (!el) {
		el = document.createElement('div');
		el.className = 'gwn-card';
		el.dataset.cid = p.cid;
		el.innerHTML = '<span class="gwn-ord"></span><span class="gwn-badge"></span><div class="gwn-art"><canvas width="150" height="120"></canvas></div>'
			+ '<b class="gwn-nome"></b><span class="gwn-classe"></span><span class="gwn-nv"></span><span class="gwn-mapa"></span>';
		cards.set(p.cid, el);
	}
	const por = p.pend ? '' : p.grupo ? '' : p.online ? 'já está no jogo sem ser do grupo' : !p.pode ? 'mesma conta de login de quem está no mapa: precisa ir para uma conta ligada' : foraDoLimite(p.base);
	el.className = `gwn-card${p.grupo ? ' in' : ''}${p.eu ? ' eu' : ''}${p.cid === sel ? ' sel' : ''}${p.dead ? ' dead' : ''}${por ? ' off' : ''}${p.pend ? ' pend' : ''}`;
	el.draggable = !p.pend;   // grupo: ordem da barra; "Na conta": ordem da conta (#816)
	el.title = p.grupo ? (p.eu ? 'Você está com este personagem' : `${p.nome}: clique para ver a ficha, arraste para mudar a ordem`) : por || `${p.nome}: clique para ver e adicionar ao grupo`;
	el.querySelector('.gwn-ord').textContent = p.grupo ? p.ordem : '';
	el.querySelector('.gwn-badge').innerHTML = p.pend ? `<span class="ui-tag">${p.pend}</span>` : p.eu ? '<span class="ui-tag ac">♛ você</span>' : p.grupo ? `<span class="ui-tag">${MODOS[p.modo]?.[0] || ''}</span>` : '';
	el.querySelector('.gwn-nome').textContent = p.nome;
	el.querySelector('.gwn-classe').textContent = jobName(p.job);
	el.querySelector('.gwn-nv').textContent = `Nv ${p.base}${p.jl ? ` / ${p.jl}` : ''}`;
	el.querySelector('.gwn-mapa').textContent = p.dead ? 'caído' : nomeMapa(p.mapa);
	desenho(el.querySelector('canvas'), p.look);
	return el;
}
function encher(box, lista) {
	const quer = lista.map(card);
	if (quer.length === box.children.length && quer.every((el, i) => box.children[i] === el)) return;
	box.replaceChildren(...quer);
}
function drawList() {
	const s = st();
	const { dentro, fora } = todos();
	$('.gwn-cnt').textContent = `${dentro.length}/12`;
	$('.gwn-cnt2').textContent = s?.c ? `${fora.length}` : '';
	// Quem você escolheu fica escolhido mesmo se some da lista por um instante (volta pela seleção, lista ainda velha).
	const existe = cid => dentro.some(p => p.cid === cid) || fora.some(p => p.cid === cid);
	if (escolhido && existe(escolhido) && sel !== escolhido) { sel = escolhido; ficha = null; fichaDe = 0; rolar = true; }
	if (!sel || !existe(sel)) sel = s?.me || dentro[0]?.cid || 0;
	const vivos = new Set([...dentro, ...fora].map(p => p.cid));
	for (const cid of [...cards.keys()]) if (!vivos.has(cid)) cards.delete(cid);
	encher($('.gwn-in'), dentro);
	if (s?.c) encher($('.gwn-out'), fora);
	if (rolar && cards.get(sel)?.isConnected) { rolar = false; cards.get(sel).scrollIntoView({ block: 'nearest' }); }
	else if (!$('.gwn-out').children.length) $('.gwn-out').innerHTML = '<div class="ui-sk gwn-sk-card"></div><div class="ui-sk gwn-sk-card"></div>';
	const o = s?.o || {};
	const p = globalThis.__grupoTrocaPrefs;
	$('[data-o="voo"]').checked = !!(p ? p.voo : true);
	$('[data-o="volta"]').checked = o.volta !== 0;
	$('[data-o="revive"]').checked = !!o.revive;   // #869
	const ni = $('[data-nivel]');   // #864 (não mexe enquanto o jogador digita)
	if (ni && root().activeElement !== ni) ni.value = String(o.nivel || 0);
	$('[data-o="barra"]').checked = UIManager.getComponent('GrupoWidget')?.barraLigada?.() !== false;
	const lado = UIManager.getComponent('GrupoWidget')?.ladoCabecalho?.() || 'auto';   // #843
	root().querySelectorAll('[data-lado]').forEach(b => b.classList.toggle('on', b.dataset.lado === lado));
	const lav = UIManager.getComponent('GrupoWidget')?.ladoAviso?.() || 'baixo';
	root().querySelectorAll('[data-aviso]').forEach(b => b.classList.toggle('on', b.dataset.aviso === lav));
	root().querySelectorAll('[data-exp]').forEach(b => {
		b.classList.toggle('on', +b.dataset.exp === (o.exp || 0));
		b.disabled = !o.party;
		b.title = o.party ? '' : 'Sem party ainda: ela é criada quando o grupo tem dois ou mais.';
	});
}

// ---------------------------------------------------------------- direita
function drawWho() {
	const s = st(), m = membro(sel);
	const who = $('.gwn-who');
	const fora = !m ? todos().fora.find(p => p.cid === sel) : null;
	if (!m && !fora) { who.innerHTML = '<div class="ui-empty">Escolha um personagem à esquerda.</div>'; return; }
	const p = m ? todos().dentro.find(x => x.cid === sel) : fora;
	const mine = !!m && p.eu;
	const por = !m && (p.online ? 'já está no jogo sem ser do grupo' : !p.pode ? 'mesma conta de login de quem está no mapa: precisa ir para uma conta ligada (tools/grupo_contas.py)' : foraDoLimite(p.base));
	const acts = m ? (mine ? '<span class="ui-tag">você está com ele</span>'
		: `<button class="ui-btn sm pri" data-a="play" ${p.dead ? 'disabled' : ''}>Jogar com ele</button><button class="ui-btn sm" data-a="chamar1">⤓ Chamar</button><button class="ui-btn sm" data-a="ir" title="Você vai até onde ele está; o grupo vem junto">➜ Ir até ele</button><button class="ui-btn sm" data-a="tirar">Tirar do grupo</button><button class="ui-btn sm" data-a="lider" title="Ele passa a ser o personagem da conta principal: você volta à seleção e entra com ele (o grupo volta junto)">♛ Tornar líder</button>`)
		: !p.online && !p.pode
			? `<button class="ui-btn sm pri" data-ligar="${p.cid}" title="Cria uma conta interna para ${esc(p.nome)} (a Kafra, o cash e as variáveis continuam na conta principal). Você volta à seleção e entra de novo em alguns segundos.">Ligar à conta</button><span class="gwn-note">Para entrar no grupo, ${esc(p.nome)} precisa de uma conta ligada.</span>`
			: `<button class="ui-btn sm pri" data-carrega="${p.cid}" ${por ? 'disabled' : ''}>Adicionar ao grupo</button>${por ? `<span class="gwn-note">${esc(por)}</span>` : ''}`
				+ (!p.online && p.pode && !p.pend ? `<button class="ui-btn sm" data-desligar="${p.cid}" title="Devolve ${esc(p.nome)} à conta principal, para jogar com ele do jeito normal pela seleção de personagem. Você volta à seleção e entra de novo em alguns segundos.">Desligar da conta</button>` : '');
	let canvas = who.querySelector('canvas');
	if (!canvas) {
		who.innerHTML = '<div class="gwn-sprite"><canvas width="110" height="120"></canvas></div><div class="gwn-who-tx"></div>';
		canvas = who.querySelector('canvas');
	}
	who.querySelector('.gwn-who-tx').innerHTML = `<h3>${esc(p.nome)}</h3><div class="gwn-sub">${esc(jobName(p.job))} · Nv ${p.base}${p.jl ? ` / ${p.jl}` : ''} · ${esc(nomeMapa(p.mapa))}${p.dead ? ' · <span class="ui-bad-tx">caído</span>' : ''}${m ? '' : ' · fora do grupo'}</div>
		<div class="gwn-acts">${acts}</div>`;
	desenho(canvas, p.look);
}

function paneP() {
	const f = ficha && fichaDe === sel ? ficha : null;
	const p = $('[data-p="p"]');
	if (!f) { p.innerHTML = '<div class="ui-sk gwn-sk-lg"></div><div class="ui-sk gwn-sk-lg"></div>'; return; }
	const n = v => Number(v).toLocaleString('pt-BR');
	const temTrait = f.tr.some(v => v > 0);
	const salvo = f.banco ? '<div class="gwn-note">Dados salvos da última vez que ele jogou (ele está fora do mundo).</div>' : '';
	p.innerHTML = `${salvo}<div class="gwn-stats">${ATR.map((k, i) => `<span class="gwn-st"><b>${f.st[i]}</b><small>${k}</small></span>`).join('')}
		${temTrait ? TRAIT.map((k, i) => `<span class="gwn-st trait"><b>${f.tr[i]}</b><small>${k}</small></span>`).join('') : ''}</div>
		<div class="gwn-grid2">
			<div class="gwn-kv"><span>HP</span><span>${n(f.hp)} / ${n(f.hpm)}</span><span>SP</span><span>${n(f.sp)} / ${n(f.spm)}</span>
				<span>Peso</span><span>${f.peso < 0 ? '—' : `${n(f.peso)} / ${n(f.pesom)}`}</span><span>Zeny</span><span class="ui-zeny">${n(f.zeny)}</span></div>
			<div class="gwn-kv"><span>Mapa</span><span>${esc(f.mapa)} ${f.x},${f.y}</span>
				<span>Base</span><span><div class="ui-progress exp" style="--v:${f.bexp / 10}%" title="${(f.bexp / 10).toFixed(1)}%"><i></i></div></span>
				<span>Classe</span><span><div class="ui-progress exp" style="--v:${f.jexp / 10}%" title="${(f.jexp / 10).toFixed(1)}%"><i></i></div></span></div>
		</div>
		<div class="gwn-h5">Equipamento</div><div class="gwn-eq"></div>
		<p class="gwn-note">Mochila, equipar e distribuir pontos: <b>Jogar com ele</b> (troca e abre a janela de sempre).</p>`;
	const eq = p.querySelector('.gwn-eq');
	if (!f.eq.length) eq.innerHTML = '<span class="gwn-note">Nada equipado.</span>';
	for (const [, id, ref] of f.eq) {
		const row = document.createElement('div');
		row.className = 'gwn-eqi';
		const slot = document.createElement('span');
		slot.className = 'gwn-slot';
		ItemSlot.fill(slot, { ITID: id, IsIdentified: 1, RefiningLevel: ref, count: 1 }, { count: false });
		const txt = document.createElement('span');
		txt.textContent = `${DB.getItemInfo?.(id)?.identifiedDisplayName || `Item #${id}`}${ref ? ` +${ref}` : ''}`;
		row.append(slot, txt);
		eq.append(row);
	}
}

function paneC() {
	const m = membro(sel), c = $('[data-p="c"]');
	const fora = !m ? todos().fora.find(p => p.cid === sel) : null;   // #822: quem está fora do grupo também
	if (!m && !fora) { c.innerHTML = ''; return; }
	const job = m ? m[2] : fora.job, fc = fichaDoJob(job), mine = !!m && m[0] === st()?.me;
	c.innerHTML = `<div class="gwn-kv"><span>Classe</span><span>${esc(jobName(job))}</span>
		<span>Ficha do Guia</span><span>${fc ? esc(fc.ficha.classes[fc.key]?.nome || jobName(job)) : 'ainda não há ficha para esta classe'}</span></div>
		${fc ? `<div><button class="ui-btn sm" data-a="guia" ${mine ? '' : 'disabled title="O Guia de Classe abre com o personagem que você controla: troque para ele."'}>Abrir o Guia de Classe</button></div>` : ''}
		<p class="gwn-note">O Guia de Classe (Esc → Personagem) explica como a classe joga e como configurar o Auto Caça dela.</p>`;
}

function paneS() {
	const f = ficha && fichaDe === sel ? ficha : null, s = $('[data-p="s"]');
	if (!f) { s.innerHTML = '<div class="ui-sk gwn-sk-lg"></div>'; return; }
	const sk = [...f.sk].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
	s.innerHTML = `<div class="gwn-h5">${sk.length} skills aprendidas</div>
		<div class="gwn-skills">${sk.map(([id, lv]) => `<span title="#${id}">${esc(skillNome(id))} <b>${lv}</b></span>`).join('') || '<span class="gwn-note">Nenhuma.</span>'}</div>
		<p class="gwn-note">Builds e distribuir pontos: Habilidades (Esc → Personagem), com o personagem que você controla.</p>`;
}

function paneA() {
	const s = st(), m = membro(sel), a = $('[data-p="a"]');
	if (!m) { a.innerHTML = ''; return; }
	const [cid, , , , , , , , , , , , modo = 0, faz = ''] = m;
	const mine = cid === s.me, segue = m[16] || 0;
	if (root().activeElement?.classList?.contains('gwn-segue')) return;   // #803: não fecha o seletor aberto a cada atualização
	const guias = (s.g || []).filter(x => x[0] !== cid);   // inclui quem você controla agora: a escolha é por nome e continua depois da troca
	a.innerHTML = `<div class="gwn-live"><span class="gwn-dot${mine || modo === 2 || !faz ? ' off' : ''}"></span><span>${mine ? 'Você está com este personagem: o Auto Caça dele é o seu (janela de sempre).'
			: modo === 2 ? 'Parado onde está.' : `Auto Caça: ${esc(faz || 'esperando')}`}</span></div>
		${mine ? '' : `<div class="gwn-kv"><span>Modo</span><span class="ui-seg">${MODOS.map(([nome, dica], i) => `<button data-modo="${i}" class="${i === modo ? 'on' : ''}" title="${esc(dica)}">${nome}</button>`).join('')}</span>
			<span>Segue</span><span><select class="ui-select gwn-segue" data-segue="${cid}" title="No modo Seguir: quem ele acompanha. Outro membro forma um subgrupo (ex.: ela caça em Solo e ele vai junto dela)."${modo === 0 ? '' : ' disabled'}>
				<option value="0">Quem você controla (troca junto)</option>${guias.map(x => `<option value="${x[0]}"${segue === x[0] ? ' selected' : ''}>${esc(x[1])}${x[0] === s.me ? ' (você agora)' : ''}</option>`).join('')}</select></span></div>`}
		<div class="gwn-kv"><span title="Quando você troca para ele enquanto ele caça como membro: ele não para">Ao assumir caçando</span><span class="ui-seg">${ASSUMIR.map(([v, nome, dica]) =>
			`<button data-assumir="${v}" class="${assumirDe(cid) === v ? 'on' : ''}" title="${esc(dica)}">${nome}</button>`).join('')}</span></div>
		<p class="gwn-note">O modo e quem ele segue são do grupo. Como ele luta (postura, skills, suporte, poções, Asa, coleta) é o <b>Auto Caça</b> de sempre,
			com dois perfis: <b>Jogando</b> (quando você joga com ele) e <b>Como membro</b> (quando ele caça no grupo). A janela abre já neste personagem,
			com o seletor "Perfil" no alto, sem precisar trocar.</p>
		<div><button class="ui-btn sm pri" data-a="bot">Configurar no Auto Caça…</button></div>`;
}

function drawPanes() {
	root().querySelectorAll('.gwn-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === aba));
	root().querySelectorAll('.gwn-pane').forEach(p => { p.hidden = p.dataset.p !== aba; });
	if (aba === 'o') return;   // opções do grupo: fixas, valem para todos
	if (!membro(sel)) {
		// #822: fora do grupo, a ficha salva no banco (Personagem, Classe e Skills); o Auto Caça ao vivo só no grupo
		if (!todos().fora.some(p => p.cid === sel)) {
			root().querySelectorAll('.gwn-pane:not([data-p="o"])').forEach(p => { p.innerHTML = '<div class="ui-empty">Escolha um personagem à esquerda.</div>'; });
			return;
		}
		if (aba === 'a') {
			$('[data-p="a"]').innerHTML = '<div class="ui-empty">O Auto Caça dele aparece quando ele está no grupo (no mundo ao seu lado). A configuração dele continua no Auto Caça, com ele no grupo ou jogando com ele.</div>';
			return;
		}
		if (!ficha || fichaDe !== sel) lerFicha();
	}
	if (aba === 'p') paneP();
	else if (aba === 'c') paneC();
	else if (aba === 's') paneS();
	else paneA();
}

function draw() {
	if (!win.__active) return;
	drawList();
	drawWho();
	drawPanes();
}

async function lerFicha() {
	if (!win.__active || !sel) return;
	if (!membro(sel) && fichaDe === sel && ficha) return;   // #822: fora do grupo a ficha vem do banco e não muda: uma vez só
	const pedido = sel;
	let r = '';
	try { r = await perguntar(`ficha ${pedido}`); } catch { return; }
	if (!r.startsWith('ok|') || pedido !== sel) return;
	try { ficha = JSON.parse(r.slice(3)); fichaDe = pedido; } catch { return; }
	if (aba === 'p' || aba === 's' || aba === 'c') drawPanes();
}

function escolher(cid) {
	escolhido = cid;
	if (cid === sel) return;
	sel = cid;
	ficha = null;
	fichaDe = 0;
	draw();
	lerFicha();
}

function syncTimer() {
	clearInterval(timer);
	timer = null;
	if (win.__active) timer = setInterval(() => { pedir(); lerFicha(); }, POLL);
}

// ---------------------------------------------------------------- abrir/fechar
win.abrir = function (cid) {
	keepOpen = true;
	if (cid) { sel = cid; ficha = null; fichaDe = 0; aba = 'p'; }
	if (!this.__active) this.append(); else { this.focus?.(); draw(); lerFicha(); }
};
win.open = function () { this.abrir(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.abrir(); };

// ---------------------------------------------------------------- tamanho e divisória (#815)
/** Tamanho em px inline no #GrupoWindow (largura e altura), como pede o fitToViewport (#348). */
function applySize(w, h) {
	const box = $('#GrupoWindow');
	if (!box) return;
	box.style.width = w ? `${Math.max(SIZE.minW, Math.min(window.innerWidth - 20, w))}px` : '';
	box.style.height = h ? `${Math.max(SIZE.minH, Math.min(window.innerHeight - 20, h))}px` : '';
	box.classList.toggle('alto', !!h);
	applySplit();
}
/** A coluna dos cards guarda a largura; a ficha acompanha o tamanho da janela. Mais largura = mais cards por linha. */
function applySplit() {
	const body = $('.gwn-body');
	if (!body) return;
	const livre = body.clientWidth - 24 - 18;
	const left = !prefs.left ? 0 : body.clientWidth ? Math.max(SIZE.minLeft, Math.min(livre - SIZE.minRight, prefs.left)) : prefs.left;
	if (left) body.style.setProperty('--gwn-left', `${left}px`); else body.style.removeProperty('--gwn-left');
}
/** Arraste com ponteiro (mouse, dedo e caneta), corrigido pela escala da HUD. */
function dragWith(handle, start, move, end) {
	handle.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault(); event.stopPropagation();
		const host = win._host, scale = host.getBoundingClientRect().width / host.offsetWidth || 1, sx = event.clientX, sy = event.clientY, s0 = start();
		try { handle.setPointerCapture(event.pointerId); } catch (_e) { /* ponteiro sintético */ }
		$('#GrupoWindow').classList.add('gwn-resizing');
		const onMove = ev => move(s0, (ev.clientX - sx) / scale, (ev.clientY - sy) / scale);
		const up = () => {
			handle.removeEventListener('pointermove', onMove); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
			$('#GrupoWindow').classList.remove('gwn-resizing');
			end(); prefs.save?.();
		};
		handle.addEventListener('pointermove', onMove); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
	});
}
function initResize() {
	const box = $('#GrupoWindow'), split = $('.gwn-split');
	root().querySelectorAll('.gwn-rs').forEach(handle => {
		const dx = handle.dataset.d.includes('e'), dy = handle.dataset.d.includes('s');
		dragWith(handle, () => ({ w: box.offsetWidth, h: box.offsetHeight }),
			(s0, x, y) => applySize(dx ? s0.w + x : (prefs.w ? s0.w : 0), dy ? s0.h + y : (prefs.h ? s0.h : 0)),
			() => { if (dx) prefs.w = box.offsetWidth; if (dy) prefs.h = box.offsetHeight; });
		handle.addEventListener('dblclick', () => { prefs.w = 0; prefs.h = 0; prefs.save?.(); applySize(0, 0); });
	});
	dragWith(split, () => $('.gwn-l').offsetWidth, (left, x) => { prefs.left = Math.round(left + x); applySplit(); split.classList.add('drag'); },
		() => split.classList.remove('drag'));
	split.addEventListener('dblclick', () => { prefs.left = 0; prefs.save?.(); applySplit(); });
}

win.init = function () {
	this.draggable('.gwn-title');
	initResize();
	const r = this.getRoot();
	r.addEventListener('click', async e => {
		const t = e.target;
		const a = t.closest('[data-a]')?.dataset.a;
		const m = membro(sel);
		if (a === 'close') return this.close();
		if (a === 'help') { $('.gwn-help').hidden = false; return; }
		if (a === 'help-ok') { $('.gwn-help').hidden = true; return; }
		if (a === 'call') { const x = await acao('chamar'); return toast(x.texto, x.ok ? 'ok' : 'bad'); }
		if (a === 'soltar') { const x = await acao('soltar todos'); setTimeout(() => pedir(true), 2500); return toast(x.texto, x.ok ? 'ok' : 'bad'); }
		if (a === 'play' && m) return trocar(m[0], m[1]);
		if (a === 'ir' && m) { const x = await acao(`ir ${m[0]}`); return toast(x.texto, x.ok ? 'ok' : 'bad'); }
		const ass = t.closest('[data-assumir]');
		if (ass && m) { assumirPara(m[0], ass.dataset.assumir); paneA(); return; }   // #806
		const des = t.closest('[data-desligar]');
		if (des) {
			if (!des.dataset.ok) { des.dataset.ok = '1'; des.textContent = 'Confirmar: desligar e voltar à seleção'; return; }
			const x = await acao(`desligar ${des.dataset.desligar}`);
			if (x.ok) { ligacao.set(Number(des.dataset.desligar), { pode: false, ate: Date.now() + 30000 }); draw(); }
			toast(x.texto, x.ok ? 'ok' : 'bad');
			if (x.ok) setTimeout(() => UIManager.getComponent('TrocaPersonagem')?.entrarCom?.(Number(st()?.me), { mesmo: true }), 1500);
			return;
		}
		const lig = t.closest('[data-ligar]');
		if (lig) {
			// Dois cliques: o primeiro pede confirmação no próprio botão.
			if (!lig.dataset.ok) { lig.dataset.ok = '1'; lig.textContent = 'Confirmar: ligar e voltar à seleção'; return; }
			escolhido = Number(lig.dataset.ligar);   // depois da volta pela seleção, ele continua escolhido
			const x = await acao(`ligar ${lig.dataset.ligar}`);
			if (x.ok) { ligacao.set(Number(lig.dataset.ligar), { pode: true, ate: Date.now() + 30000 }); draw(); }
			toast(x.texto, x.ok ? 'ok' : 'bad');
			if (x.ok) setTimeout(() => UIManager.getComponent('TrocaPersonagem')?.entrarCom?.(Number(st()?.me), { mesmo: true }), 1500);
			return;
		}
		if (a === 'lider' && m) {
			// #811: o líder mora na conta principal; entrar com ele pela seleção faz o char-server trocar as contas (#812).
			const ok = await UIManager.getComponent('TrocaPersonagem')?.entrarCom?.(m[0]);
			if (!ok) toast('Não achei esse personagem na lista da conta. Tente pela janela Personagens.', 'warn');
			return;
		}
		if (a === 'chamar1' && m) { const x = await acao(`chamar ${m[0]}`); return toast(x.texto, x.ok ? 'ok' : 'bad'); }
		if (a === 'tirar' && m) {
			win.marcarSaindo(m[0]);
			const x = await acao(`soltar ${m[0]}`);
			if (!x.ok) win.desmarcarSaindo(m[0]);
			return toast(x.texto, x.ok ? 'ok' : 'bad');
		}
		if (a === 'bot' && m) return UIManager.getComponent('BotWindow')?.openFor?.(m[0], m[1]);
		if (a === 'guia') return UIManager.getComponent('GuiaClasseWindow')?.open?.();
		const car = t.closest('[data-carrega]')?.dataset.carrega;
		if (car) {
			const v = (st()?.c || []).find(x => x[0] === Number(car));
			if (v) { pendentes.set(v[0], { tipo: 'entrando', ate: Date.now() + 15000, dado: [...v] }); drawList(); }
			const x = await acao(`carregar ${car}`);
			if (!x.ok && v) { pendentes.delete(v[0]); drawList(); }
			toast(x.texto, x.ok ? 'ok' : 'bad');
			for (const t of [1500, 3500, 6000]) setTimeout(() => pedir(true).then(r => { if (r) draw(); }), t);
			return;
		}
		const ld = t.closest('[data-lado]');   // #843: lado do cabeçalho da barra
		if (ld) {
			const v = UIManager.getComponent('GrupoWidget')?.ladoCabecalho?.(ld.dataset.lado);
			root().querySelectorAll('[data-lado]').forEach(b => b.classList.toggle('on', b.dataset.lado === v));
			toast(`Cabeçalho da barra: ${v === 'cima' ? 'sempre em cima' : v === 'baixo' ? 'sempre embaixo' : 'automático'}.`);
			return;
		}
		const av = t.closest('[data-aviso]');   // #843: lado do aviso da barra
		if (av) {
			const v = UIManager.getComponent('GrupoWidget')?.ladoAviso?.(av.dataset.aviso);
			root().querySelectorAll('[data-aviso]').forEach(b => b.classList.toggle('on', b.dataset.aviso === v));
			toast(`Aviso da barra: ${v === 'cima' ? 'em cima' : 'embaixo'}.`);
			return;
		}
		const ex = t.closest('[data-exp]');
		if (ex && !ex.disabled) {
			const x = await acao(`exp ${ex.dataset.exp}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			// A mudança passa pelo char-server: o estado logo em seguida ainda vem com o valor antigo. Mostra já e confere depois.
			if (x.ok && st()?.o) { st().o.exp = +ex.dataset.exp; drawList(); }
			setTimeout(() => pedir(true), 1500);
			return;
		}
		const md = t.closest('[data-modo]');
		if (md && m) { const x = await acao(`modo ${m[0]} ${md.dataset.modo}`); toast(x.texto, x.ok ? 'ok' : 'bad'); return; }
		const tab = t.closest('.gwn-tabs button');
		if (tab) { aba = tab.dataset.t; drawPanes(); if (aba === 'p' || aba === 's') lerFicha(); return; }
		const row = t.closest('.gwn-card');
		if (row) escolher(+row.dataset.cid);
	});
	r.addEventListener('change', async e => {
		if (e.target?.matches?.('[data-nivel]')) {   // #864: limite de diferença de nível
			const n = Math.max(0, Math.min(1000, Math.round(+e.target.value) || 0));
			e.target.value = String(n);
			const x = await acao(`nivel ${n}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			pedir(true).then(() => drawList());
			return;
		}
		const sg = e.target?.dataset?.segue;
		if (sg) {   // #803: subgrupo
			const x = await acao(`segue ${sg} ${e.target.value}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			e.target.blur();
			pedir().then(() => paneA());
			return;
		}
		const o = e.target?.dataset?.o;
		if (!o) return;
		const on = e.target.checked;
		if (o === 'voo') {
			const p = globalThis.__grupoTrocaPrefs;
			if (p) { p.voo = on; p.save?.(); }
			toast(`Voo de câmera: ${on ? 'ligado' : 'desligado'}.`);
		} else if (o === 'barra') {
			UIManager.getComponent('GrupoWidget')?.mostrarBarra?.(on);
			toast(`Barra do Grupo: ${on ? 'na tela' : 'escondida'}.`);
		} else if (o === 'revive') {   // #869
			const x = await acao(`revive ${on ? 1 : 0}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			pedir(true);
		} else if (o === 'volta') {
			const x = await acao(`volta ${on ? 1 : 0}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			pedir(true);
		}
	});
	// arrastar para ordenar (a ordem é a da barra e das teclas)
	// #816: em "Na conta", a ordem da conta (seleção do login e janela Personagens). Cada lista só aceita os seus.
	let deFora = false;
	// Marca de onde cai (como os depósitos da Kafra, #239): uma linha antes ou depois do card, pela metade dele.
	let marca = null;   // { card, depois }
	const limparMarca = () => { root().querySelectorAll('.gwn-card.ins-antes, .gwn-card.ins-depois').forEach(n => n.classList.remove('ins-antes', 'ins-depois')); };
	r.addEventListener('dragstart', e => { const row = e.target.closest?.('.gwn-card'); if (!row) return; arrastando = +row.dataset.cid; deFora = !row.classList.contains('in'); marca = null; e.dataTransfer.effectAllowed = 'move'; row.classList.add('drag'); });
	r.addEventListener('dragend', e => { e.target.closest?.('.gwn-card')?.classList.remove('drag'); arrastando = 0; marca = null; limparMarca(); });
	r.addEventListener('dragover', e => {
		const c = e.target.closest?.('.gwn-card');
		if (!arrastando || !c || c.classList.contains('in') === deFora) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = 'move';
		const caixa = c.getBoundingClientRect(), depois = e.clientX > caixa.left + caixa.width / 2;
		if (marca?.card === c && marca.depois === depois) return;
		limparMarca();
		marca = { card: c, depois };
		if (+c.dataset.cid !== arrastando) c.classList.add(depois ? 'ins-depois' : 'ins-antes');
	});
	r.addEventListener('dragleave', e => { if (!root().querySelector('.gwn-l')?.contains(e.relatedTarget)) { limparMarca(); marca = null; } });
	r.addEventListener('drop', async e => {
		const card = marca?.card || e.target.closest?.('.gwn-card');
		const depois = marca ? marca.depois : false;
		limparMarca();
		marca = null;
		if (arrastando && deFora && card && !card.classList.contains('in')) {
			e.preventDefault();
			const ids = todos().fora.map(p => p.cid).filter(id => id !== arrastando);
			const at = ids.indexOf(+card.dataset.cid);
			if (+card.dataset.cid === arrastando) { arrastando = 0; return; }
			ids.splice(at < 0 ? ids.length : at + (depois ? 1 : 0), 0, arrastando);
			arrastando = 0;
			const x = await acao(`ordem-conta ${ids.join(',')}`);
			toast(x.texto, x.ok ? 'ok' : 'bad');
			if (x.ok) pedir(true).then(r2 => { if (r2) draw(); });
			return;
		}
		const alvo = card?.classList.contains('in') ? card : null;
		if (!arrastando || !alvo) return;
		e.preventDefault();
		if (+alvo.dataset.cid === arrastando) { arrastando = 0; return; }
		const ids = (st()?.g || []).map(m => m[0]).filter(id => id !== arrastando);
		const at = ids.indexOf(+alvo.dataset.cid);
		ids.splice(at < 0 ? ids.length : at + (depois ? 1 : 0), 0, arrastando);
		arrastando = 0;
		const x = await acao(`ordem ${ids.join(',')}`);
		toast(x.texto, x.ok ? 'ok' : 'bad');
	});
};
win.onAppend = function () {
	applySize(prefs.w || 0, prefs.h || 0);
	draw();
	if (!raf) raf = requestAnimationFrame(animar);
	syncTimer();
	// Logo depois de um mapa a barra segura os pedidos por ~2,5 s (pedido no meio do warp se perde): tenta já e de novo
	// depois. Sem a 2ª tentativa a lista "Na conta" ficava a de antes (ex.: depois do Ligar à conta, o botão continuava).
	const completo = async () => { if (await pedir(true)) { draw(); lerFicha(); return true; } return false; };
	setTimeout(async () => { if (!await completo()) setTimeout(completo, 2600); }, 400);
};
win.onRemove = () => { clearInterval(timer); timer = null; if (raf) cancelAnimationFrame(raf); raf = 0; };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.gwn-help').hidden) $('.gwn-help').hidden = true;
	else this.close();
	return false;
};
/**
 * Tirar do grupo (#819): pela janela ou pelo menu do widget, o card vai já para "Na conta" com o selo "saindo…" e a lista
 * completa é pedida de novo. Sem isso, tirando pelo widget, o personagem sumia da janela até recarregar: a barra só pede
 * `estado g`, que não traz a lista da conta, e a lista velha não tinha ele (estava no grupo).
 */
win.marcarSaindo = cid => {
	const m = membro(cid);
	if (!m) return;
	pendentes.set(cid, { tipo: 'saindo', ate: Date.now() + 15000, dado: [...m] });
	if (win.__active) drawList();
	for (const t of [1500, 3500, 6000]) setTimeout(() => pedir(true).then(r => { if (r && win.__active) draw(); }), t);
};
win.desmarcarSaindo = cid => { pendentes.delete(cid); if (win.__active) drawList(); };
win.onTrocaPersonagem = () => { ficha = null; fichaDe = 0; if (win.__active) { draw(); lerFicha(); pedir(true); } };
aoMudar((s, aviso) => {
	if (!win.__active) return;
	if (aviso) return;   // o resultado já vai no toast da ação
	draw();
});
/** Reabre depois do teleporte se o jogador deixou aberta (a barra volta a cada mapa). */
addEventListener('ro-grupo-barra-montada', () => {
	if (keepOpen && !win.__active) win.append();
	else if (win.__active) setTimeout(() => pedir(true).then(r => { if (r) draw(); }), 2800);   // mapa novo: lista da conta de novo
});

(globalThis.__escTiles ||= []).push(() => ({
	id: 'grupo', c: 'char', l: 'Grupo de personagens', i: 'swap', kw: 'grupo party trocar personagem membros carregar',
	note: (st()?.g?.length || 0) >= 2 ? `${st().g.length} no grupo` : '', run: () => win.toggle(),
}));
Hotkeys.register({ id: 'grupo.toggle', label: 'Abrir ou fechar a janela do Grupo', module: 'Grupo de personagens', group: 'personagem',
	default: { code: 'KeyY', alt: true }, run: () => win.toggle() });

export default UIManager.addComponent(win);
