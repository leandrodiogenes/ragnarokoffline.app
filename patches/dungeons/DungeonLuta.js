/**
 * A luta das dungeons próprias (#1415, #1416): painel no alto da tela (etapa, vida do chefe com a parada marcada, aviso da mecânica, grupo e reviver),
 * áreas no chão (DungeonAreas), falas do chefe (EventSpeech) e o resultado no fim. Tudo chega pelo `@@event dungeon` (dungeon_motor.hpp).
 * Na vitória, o baú (#1418): o sorteio já está guardado no servidor (`premio`); Abrir baú pede `bau <id>` e mostra o que veio. Os lugares existem desde o começo.
 * O painel aparece com o primeiro aviso e some ao sair. O teleporte desmonta tudo: volta sozinho no aviso seguinte (um por segundo durante a luta).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import EntityManager from 'Renderer/EntityManager.js';
import { sayCard } from 'UI/Components/EventKit/EventKit.js';
import DungeonAreas from './DungeonAreas.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { arcano, AVISOS, GUIAS, NOSSAS, nomeDif } from './DungeonNossas.js';
import { GRAUS, nome } from './DungeonPremios.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import css from './DungeonLuta.css?raw';

const prefs = Preferences.get('DungeonLuta', { x: null, y: 96 }, 1.0);
const mmss = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
const big = n => (n >= 1e9 ? `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi` : n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} mi` : Math.round(n).toLocaleString('pt-BR'));
const nivelDe = (m, d) => (d?.prova ? `Grau ${GRAUS[m.d]}${m.mao ? ', na mão' : ''}` : nomeDif(m.d));
let call = null, last = null, at = 0, ring = 0;

const panel = new GUIComponent('DungeonLuta', css);
panel.render = () => `<div class="lt ui-widget">
	<div class="row"><span class="name cut"></span><span class="muted dif"></span><span class="grow"></span><span class="time num" title="Tempo que falta"></span></div>
	<div class="row"><span class="muted num st"></span><span class="goal cut grow"></span><span class="cnt num muted"></span></div>
	<div class="hp"><span class="fill"></span><span class="fill2"></span><span class="sh"></span><span class="stop" title="A vida para aqui até a mecânica ser resolvida"></span><span class="tx"><span class="bn"></span><span class="bp num"></span></span></div>
	<div class="alert"><span class="at cut"></span><i></i></div>
	<div class="row"><div class="who"></div><span class="rev muted num" title="Quantas vezes o grupo ainda pode levantar"></span><button class="ui-btn sm out" title="Sai da dungeon com o grupo todo">Sair</button></div></div>`;
panel.needFocus = false;
panel.placement = false;   // o lugar é o do jogador, guardado aqui, como o quadro do EventKit
const $ = s => panel.getRoot().querySelector(s);
const text = (s, v) => { const n = $(s); if (n.textContent !== v) n.textContent = v; };

/** O aviso da vez: [tom, texto, % da barra de tempo]. Sem mecânica, a dica da etapa, em tom neutro. */
function alertOf(m, guide) {
	const e = guide?.etapas[m.e];
	if (m.st < 2) return ['info', m.st ? `Começa em ${m.s} s` : 'Esperando o grupo', 0];
	if (m.st === 3) return ['info', 'Dungeon vencida!', 0];
	if (m.st === 4) return ['bad', 'A dungeon falhou.', 0];
	const n = guide?.nomes || {}, [key, num, ms, who] = m.av || ['', 0, 0, ''], sec = Math.ceil(ms / 1000), say = AVISOS[key];
	if (m.co === 1) return ['bad', 'Saia de perto dele! E prepare-se para voltar', 100];
	if (m.co === 2) return ['bad', 'Volte para o miolo! O anel de fora vai explodir', 100];
	if (m.pz && m.esc) return m.pz < 8000 ? ['bad', `Corra para o círculo claro: ${Math.ceil(m.pz / 1000)} s`, m.pz / 80] : ['warn', `Quebre o escudo: ${Math.ceil(m.pz / 1000)} s`, 100];
	if (say) { const [tone, words] = say(num, sec, who, n); return [tone, words, ms ? Math.min(100, ms / 80) : 100]; }
	if (m.pz) return [m.pz < 10000 ? 'bad' : 'warn', `${n.selo || 'Só o guardião marcado toma dano'}: ${Math.ceil(m.pz / 1000)} s`, Math.min(100, m.pz / 100)];
	if (m.ca) return ['warn', `${n.onda || 'Onda de calor'} em ${m.ca} s: cure o grupo`, 100];
	if (m.mk.length && !(m.hp2 >= 0)) return ['warn', m.mk.length > 1 ? (n.ajudantes || 'Derrube os {n} Ash Wraiths antes que curem o chefe').replace('{n}', m.mk.length) : n.ajudante || 'Derrube o Ash Wraith antes que cure o chefe', 100];
	return ['', e?.dica || '', 0];
}
function draw() {
	if (!panel.__active || !last) return;
	const m = last, d = NOSSAS.find(x => x.id === m.id), guide = GUIAS[m.id], e = guide?.etapas[m.e];
	text('.name', d?.n || 'Dungeon');
	const arc = arcano(m.arc, m.d - 10);
	text('.dif', `${nivelDe(m, d)}${arc ? `, ${arc.n}` : ''}`);
	$('.dif').title = arc ? `${arc.regra} ${arc.dica}` : '';
	text('.time', m.st === 2 ? mmss(m.lim) : '');
	text('.st', guide ? `${m.e + 1}/${guide.etapas.length}` : '');
	text('.goal', e?.fazer || e?.t || '');
	text('.cnt', m.st === 2 && m.x[1] ? `${m.x[0]}/${m.x[1]}` : '');
	const on = m.hp >= 0, two = on && m.hp2 >= 0, [life, full] = m.cor || [0, 0], heart = !on && full > 0 && m.st === 2, stop = $('.stop'), bar = $('.hp'), pct1 = v => `${(v / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 })}%`;
	bar.classList.toggle('two', two);
	bar.classList.toggle('heart', heart);
	$('.fill').style.width = on ? `${m.hp / 10}%` : heart ? `${life / full * 100}%` : '0';
	$('.fill2').style.width = two ? `${m.hp2 / 10}%` : '0';
	$('.sh').style.width = `${m.esc / 10}%`;
	stop.style.visibility = on && m.piso > 1 ? 'visible' : 'hidden';
	stop.style.left = `${m.piso / 10}%`;
	const guard = guide?.nomes?.coracao || '';
	const chefe = d?.b.find(x => x[0] === m.ch)?.[1] || d?.b[0][1] || '';   // nas de vários chefes, o da vez
	text('.bn', two ? `${d.b[0][1]} ${pct1(m.hp)}` : on ? chefe : heart ? guard : m.st < 2 ? 'O chefe ainda dorme' : m.st === 2 ? 'O chefe ainda não apareceu' : '');
	text('.bp', m.esc ? `escudo ${Math.ceil(m.esc / 10)}%` : two ? `${d.b[1][1]} ${pct1(m.hp2)}` : on ? `${full ? `${guard} ${life}/${full} · ` : ''}${pct1(m.hp)}` : heart ? `${life}/${full}` : '');
	const [tone, words, pct] = alertOf(m, guide), box = $('.alert');
	box.className = `alert ${tone}`;
	text('.at', words);
	$('.at').title = words;
	box.querySelector('i').style.width = `${pct}%`;
	const who = $('.who');
	while (who.children.length > m.g.length) who.lastChild.remove();
	while (who.children.length < m.g.length) who.append(Object.assign(document.createElement('span'), { className: 'cut' }));
	m.g.forEach(([name, hp, dead, tag = 0, cica = 0], i) => {
		const c = who.children[i];
		if (c.textContent !== name) c.textContent = name;
		c.title = dead ? `${name}: caído` : `${name}: ${hp}% de vida`;
		const [mark, tone, why] = dead || !tag ? ['', '', ''] : tag <= 10 ? [String(tag), tag >= 7 ? 'hot' : 'cold', `, frio ${tag} de 10`] : tag === 11 ? ['☀', 'sun', ', lado do Sol'] : tag === 12 ? ['☾', 'moon', ', lado da Lua'] : tag === 14 ? ['◆', 'sun', ', leva um minério'] : tag === 15 ? ['ϟ', 'sun', ', leva o raio'] : ['!', 'hot', ', carrega a marca'];
		c.dataset.tag = mark;
		c.dataset.k = tone;
		c.title += why + (cica ? `, cicatriz: -${cica}% de vida máxima até o fim da luta` : '');
		c.style.setProperty('--ci', cica);   // Abismo: o pedaço da barra que não volta
		c.classList.toggle('dead', !!dead);
		c.style.setProperty('--v', `${hp}%`);
	});
	text('.rev', `Reviver: ${m.v}`);
}
/** A marca no chão embaixo de quem precisa ser derrubado (guardião da vez, Ash Wraiths), acompanhando quem anda. */
const marks = () => last.mk.map(gid => EntityManager.get(gid)?.position).filter(Boolean).map(p => [Math.round(p[0]), Math.round(p[1])]);
DungeonAreas.track(gid => { const p = EntityManager.get(gid)?.position; return p ? [Math.round(p[0]), Math.round(p[1])] : null; });
const follow = () => DungeonAreas.follow(last?.st === 2 && last.mk.length ? marks : null);
function off() {
	last = null;
	clearInterval(ring);
	ring = 0;
	DungeonAreas.show([]);
	DungeonAreas.follow(null);
	if (panel.__active) panel.remove();
	if (result.__active) result.remove();
}
function place() {
	const s = panel._host?.style, w = 640 * panel.scale;
	if (!s) return;
	s.left = `${Math.max(0, Math.min(innerWidth - w, prefs.x ?? (innerWidth - w) / 2))}px`;
	s.top = `${Math.max(0, Math.min(innerHeight - 172 * panel.scale, prefs.y))}px`;
}
async function ask(verb) {
	try { const r = String(await call?.('dungui', verb, 10000) || ''); if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'O servidor não respondeu.'); return ''; } catch (error) { return error.message; }
}
panel.canStartDrag = event => !event.composedPath().some(n => n.tagName === 'BUTTON');
panel.init = function () {
	this.draggable('.lt');
	this.getRoot().querySelector('.out').addEventListener('click', async () => { const why = await ask('sair'); if (why) globalThis.__dungeons?.fail(why); });
	addEventListener('resize', () => { if (panel.__active) place(); });
};
panel.onAppend = function () { this._host.style.zIndex = '49'; place(); draw(); };   // atrás das janelas, como o quadro do EventKit
panel.onScale = place;   // #1753: o tamanho desta tela
panel.onDragStop = function () { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); };

// ---------------------------------------------------------------- resultado
const result = new GUIComponent('DungeonFim', css);
result.render = () => `<div class="fim ui-win"><div class="ui-win-title ft"><span class="ui-title-text">Resultado</span><button class="ui-titlebtn ui-x cl" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="big"></div><p></p><table><thead><tr><th>Personagem</th><th>Dano</th><th>Dano por segundo</th><th>Maior golpe</th><th>Mortes</th></tr></thead><tbody></tbody></table>
	<div class="bau"><div class="bh"><b class="bt"></b><span class="rec"></span></div><div class="bi"></div><div class="ach"></div></div>
	<div class="acts"><button class="ui-btn go">Sair da dungeon</button><button class="ui-btn again">Tentar de novo</button><button class="ui-btn cartas" disabled title="Cada vitória no Abismo com baú põe três cartas na mesa">Escolher carta</button><button class="ui-btn pri abre">Abrir baú</button></div></div></div>`;
let end = null, bau = null, aberto = null, avisar = () => {};   // bau: o que o servidor disse do baú; aberto: os itens que saíram
/** Lugares do baú: o do Abismo traz mais coisas, em três colunas. */
const lugares = () => (end?.d > 10 ? 18 : 10);
/** O baú no resultado: lugares do tamanho final; abrir só preenche. */
function drawBau() {
	const r = result.getRoot(), box = r.querySelector('.bau');
	if (!end) return;
	box.hidden = !end.ok;   // derrota: a janela nasce sem ele
	r.querySelector('.abre').style.visibility = end.ok ? 'visible' : 'hidden';
	r.querySelector('.cartas').style.visibility = end.ok && end.d > 10 ? 'visible' : 'hidden';   // Baralho do Abismo
	r.querySelector('.cartas').disabled = !bau?.cartas;
	r.querySelector('.abre').disabled = !bau?.bau || !!aberto;
	put(r, '.bt', aberto ? 'O que veio no baú' : !bau ? 'Baú' : bau.bau ? 'Um baú espera por você' : 'Treino: os baús acabaram por agora');
	put(r, '.rec', bau?.rec ? (bau.antes ? `Recorde! Antes: ${mmss(bau.antes / 1000)}` : 'Primeira vitória aqui') : bau?.antes ? `Recorde: ${mmss(bau.antes / 1000)}` : '');
	const ach = r.querySelector('.ach');   // Achado do Encantador (#1833): a linha existe desde o começo no Abismo, com ou sem sorte
	ach.hidden = !(end.d > 10);
	ach.classList.toggle('sim', !!bau?.achado);
	ach.textContent = !bau ? 'Achado do Encantador' : bau.achado ? `Achado! ${nome(bau.achado)} foi para os Guardados do Encantador.` : 'Nenhum Achado do Encantador desta vez.';
	const list = r.querySelector('.bi');
	list.classList.toggle('muitos', lugares() > 10);
	list.replaceChildren(...Array.from({ length: lugares() }, (_x, i) => {
		const x = aberto?.it[i], el = document.createElement('div');
		el.className = x ? `bx r${x[2]}` : 'bx vazio';
		if (x) {
			const s = Object.assign(document.createElement('span'), { className: 'dg-slot' }), t = Object.assign(document.createElement('span'), { className: 'tx' });
			ItemSlot.fill(s, x[0], { count: x[1], badges: false });
			t.append(Object.assign(document.createElement('b'), { className: 'cut', textContent: nome(x[0]), title: nome(x[0]) }), Object.assign(document.createElement('small'), { className: 'cut', textContent: x[3] === 'reg' ? 'entrou no Armário' : x[1] > 1 ? `${x[1]} unidades` : '' }));
			el.append(s, t);
			el.style.animationDelay = `${i * 90}ms`;
		}
		return el;
	}));
}
async function abreBau() {
	const id = end?.id, bt = result.getRoot().querySelector('.abre');
	bt.disabled = true;
	try {
		const t = String(await call('dungui', `bau ${id} v${Date.now().toString(36)}`, 15000)), cut = t.indexOf('|');
		if (t.slice(0, cut) !== 'ok') throw Error(t.slice(cut + 1));
		aberto = JSON.parse(t.slice(cut + 1));
		drawBau();
		if (aberto.cheio) UiTheme.winToast(result, 'A mochila encheu. O resto do baú continua guardado na janela Dungeons.', 'warn');
		avisar();
	} catch (error) { bt.disabled = false; UiTheme.winToast(result, error.message || 'O servidor não respondeu.', 'bad'); }
}
const put = (r, s, v) => { r.querySelector(s).textContent = v; };
result.init = function () {
	const r = this.getRoot();
	this.draggable('.ft');
	r.querySelector('.cl').addEventListener('click', () => this.remove());
	r.querySelector('.abre').addEventListener('click', abreBau);
	r.querySelector('.cartas').addEventListener('click', () => { if (bau) bau.cartas = 0; drawBau(); globalThis.__dungeons?.cartas?.(); });
	for (const [s, verb] of [['.go', 'sair'], ['.again', 'repetir']]) r.querySelector(s).addEventListener('click', async () => { const why = await ask(verb); if (why) globalThis.__dungeons?.fail(why); else if (result.__active) result.remove(); });
};
result.onAppend = function () {
	const r = this.getRoot(), d = NOSSAS.find(x => x.id === end.id), n = end.g.length, sec = Math.max(1, end.ms / 1000), box = r.querySelector('.big');
	box.textContent = end.ok ? 'Vitória' : 'Derrota';
	box.className = `big ${end.ok ? 'ok' : 'bad'}`;
	put(r, 'p', `${d?.n || 'Dungeon'}, ${nivelDe(end, d)}: ${mmss(sec)}, ${end.mortes} morte${end.mortes === 1 ? '' : 's'}.${end.ok ? (end.pos?.[0] ? ` ${end.pos[0]}º melhor tempo de ${end.pos[1]} no ranking.` : '') : ` ${end.por} Parou na etapa ${end.e + 1}, ${GUIAS[end.id]?.etapas[end.e]?.t || ''}.`}`);
	const body = r.querySelector('tbody');
	body.replaceChildren(...[...end.g].sort((a, b) => b[2] - a[2]).map(([name, dead, dmg, hit = 0]) => {
		const tr = document.createElement('tr');
		for (const v of [name, big(dmg), big(dmg / sec), big(hit), String(dead)]) tr.append(Object.assign(document.createElement('td'), { textContent: v }));
		return tr;
	}));
	this._host.style.left = `${Math.max(0, (innerWidth - 560) / 2)}px`;
	this._host.style.top = `${Math.max(0, (innerHeight - (end.ok ? (lugares() > 10 ? 610 : 560) : 230) - n * 34) / 2)}px`;
	drawBau();
	this.focus?.();
};
result.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.remove(); return false; };

/** Um aviso do servidor. true = o painel mudou de situação (a janela de Dungeons se atualiza). */
export function event(json) {
	const m = typeof json === 'string' ? JSON.parse(json) : json;
	if (m.k === 'luta') {
		const news = !last || last.st !== m.st;
		last = m; at = performance.now();
		if (!panel.__active) panel.append();
		if (news && m.st === 1 && m.arc) { const a = arcano(m.arc, m.d - 10); sayCard({ who: a.n, text: `${a.regra} ${a.dica}`, tone: '#c98af0' }, 8); }   // tema: dado (cor da fala)
		if (m.st < 3 && result.__active) result.remove();
		draw();
		follow();
		ring ||= setInterval(() => { if (last && last.st < 3 && performance.now() - at > 6000) off(); }, 1000);   // sem aviso há 6 s: não está mais lá
		return news;
	}
	if (m.k === 'area') DungeonAreas.show(m.l.map(([, kind, x, y, r, ms, left, r0, form = 0, ang = 0, w = 0, hide = 0, gid = 0]) => ({ kind, x, y, r, r0, ms, left, form, ang, w, hide, gid })));
	else if (m.k === 'fala') sayCard({ who: m.q, text: m.t, tone: '#c98af0' }, 5);   // tema: dado (cor da fala do chefe)
	else if (m.k === 'premio') { bau = m.p; if (result.__active && end?.id === m.id) drawBau(); return true; }
	else if (m.k === 'minuto') sayCard({ who: 'Borrowed Minute', text: `${m.q} devolveu um instante ao grupo: esta queda não gastou um reviver.`, tone: '#c98af0' }, 5);   // tema: dado (cor da fala)
	else if (m.k === 'fim') { end = m; bau = aberto = null; if (result.__active) result.remove(); result.append(); return true; }
	else if (m.k === 'saiu') { off(); return true; }
	return false;
}
export const setCall = fn => { call = fn; };
/** Roda depois de abrir um baú no resultado (a janela relê a loja e os limites). */
export const aoAbrir = fn => { avisar = fn; };
export const inside = () => (last ? last.id : 0);
export const dungeonLuta = UIManager.addComponent(panel);
export const dungeonFim = UIManager.addComponent(result);
