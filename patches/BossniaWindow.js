/**
 * Bossnia nativa (#253): rodadas individuais de MVPs. Servidor: @bossui (midgard/bossnia.cpp), que valida tudo.
 *   state | start <modo> <escolha> | enter | leave | cfg <chave> <valor> | cfg mob|special <id> <0|1> | cfg note <id> <hex UTF-8|-> | cfg tune <id> <vida em milhões> <0|1>
 * O visual segue o esqueleto das outras janelas do Midgard (Arsenal, Bestiário, Álbum).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import BestiarioWindow from 'UI/Components/BestiarioWindow/BestiarioWindow.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { RACES, el, fmt, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import html from './BossniaWindow.html?raw';
import css from './BossniaWindow.css?raw';

const MODES = [
	{ key: 'free', name: 'Caça livre', text: 'MVPs sorteados entre todos os disponíveis.' },
	{ key: 'target', name: 'Alvo escolhido', text: 'Você escolhe o MVP que quer enfrentar.' },
	{ key: 'theme', name: 'Rodada temática', text: 'MVPs sorteados de uma raça só.' },
	{ key: 'challenge', name: 'Desafio', text: 'MVPs sorteados com mais HP.' },
];
const COLUMNS = [['daily_', 'Entradas por conta/dia'], ['mobs_', 'MVPs'], ['cost_', 'Preço (z)'], ['minutes_', 'Duração (min)']];

const win = new GUIComponent('BossniaWindow', css);
win.render = () => html;
const icon = new GUIComponent('BossniaIcon', ':host{--ui-mod:#c9746a;right:3px;top:330px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Bossnia"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path style="stroke:var(--ui-gold)" d="M5 8L4 2l4 3 4-3 4 3 4-3-1 6z"/><path d="M5 11h14v4l-2 2v4H7v-4l-2-2z"/><path d="M9 14h.01M15 14h.01M10 21v-2M14 21v-2"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('BossniaWindow', { x: 200, y: 70, hotkey: null, mode: 0 }, 1.1);
let ask = null, keepOpen = false, keyControl = null, busy = false, ticker = null, anim = null;
let data = null, readAt = 0, tab = 'play', mode = prefs.mode || 0, target = 0, race = -1;
/** Aba da lista: normal, special (só no Alvo escolhido) ou fav. */
let kind = 'normal';
/** MVPs favoritos (#315-#317): têm a aba Favoritos, em todos os modos. */
const favs = new Set(Array.isArray(prefs.fav) ? prefs.fav.map(Number) : []);

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const setting = key => data?.settings.find(s => s[0] === key)?.[2] ?? 0;
const ofMode = (prefix, m = mode) => setting(prefix + MODES[m].key);
const toMob = ([id, name, mobRace, seen, card, missing, note, life, strip, baseLife, immune]) => ({ id, name, race: mobRace, card, missing, note, life, strip, baseLife, immune, seen: seen === data.today && !setting('repeat_mvp') });
const mobs = () => data.pool.map(toMob);
/** Só saem no Alvo escolhido; cada um tem um aviso. */
const specials = () => (data.specials || []).map(toMob);
const targetMob = () => (kind === 'special' ? specials() : mobs()).find(m => m.id === target) || [...mobs(), ...specials()].find(m => m.id === target);
const free = () => mobs().filter(m => !m.seen);
const lifeText = n => n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} bi` : n >= 1 ? `${fmt(n)} mi` : 'menos de 1 mi';
/** "Vida 15 bi · Imune a magia", como está na Bossnia agora. */
function traits(m) {
	const kinds = m.strip || !m.immune ? [] : ['corpo a corpo', 'distância', 'magia', 'outros'].filter((_, i) => m.immune & 1 << i);
	return [`Vida ${lifeText(m.life || m.baseLife)}`, kinds.length === 4 ? 'Imune a tudo' : kinds.length && `Imune a ${kinds.join(', ')}`].filter(Boolean).join(' · ');
}
const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Acha pelo nome do servidor, pelo nome do jogo ou pelo ID; todas as palavras, em qualquer ordem. */
function found(m, q) {
	const text = `${fold(m.name)} ${fold(mobName(m.id))} ${m.id}`;
	return q.split(/\s+/).every(word => text.includes(word));
}
/** MVPs que a rodada vai ter: com menos disponíveis que o configurado, vêm os que houver. */
const size = () => Math.min(ofMode('mobs_'), mode === 1 ? free().filter(m => m.id !== target).length + 1 : mode === 2 ? free().filter(m => m.race === race).length : free().length);
const left = () => data ? Math.max(0, data.end - data.now - Math.floor((Date.now() - readAt) / 1000)) : 0;
const active = () => !!data && data.end > data.now && data.mobs.length > 0;
const cleared = () => data.mobs.every(m => m[1]);
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.bn-message'); if (!box) return; box.textContent = text; box.className = `bn-message ${tone}`; UiTheme.winResult(win, text, tone); }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }

// ---------------------------------------------------------------- servidor
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('bossui', line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
function take(next) { if (next && typeof next === 'object') { data = next; readAt = Date.now(); } }
async function refresh(quiet = false) {
	if (!quiet) setMessage('Carregando…');
	try { take(await request('state')); } catch (error) { if (win.__active && !quiet) setMessage(error.message, 'error'); return; }
	if (!win.__active) return;
	if (!quiet) setMessage('');
	draw();
}
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (error) { if (win.__active) setMessage(error.message, 'error'); }
	busy = false;
}
/** Vai para a arena. A janela fecha: quem entra quer lutar. */
async function enter() { setMessage('Entrando na arena…'); await request('enter'); win.close(); }
const leave = () => act(async () => { setMessage('Saindo da arena…'); await request('leave'); });
const start = () => act(async () => {
	$('.bn-confirm').hidden = true;
	setMessage('Criando a arena…');
	take(await request(`start ${mode} ${choice()}`));
	tab = 'run';
	draw();
	await enter();
});

// ---------------------------------------------------------------- sprites
let sprites = [];   // [{ canvas, mob, box, live }]
const lazy = new WeakMap();
const seenBy = new IntersectionObserver(list => {
	for (const e of list) if (e.isIntersecting) { seenBy.unobserve(e.target); lazy.get(e.target)?.(); }
});
/** Sprite do MVP; só carrega quando aparece. `live` = sempre animado; senão, só com o mouse em cima. */
function sprite(id, w, h, live) {
	const canvas = el('canvas');
	canvas.width = w * 2; canvas.height = h * 2;
	lazy.set(canvas, () => loadMob(id).then(mob => {
		if (!mob) { canvas.title = 'Sem imagem'; return; }
		const s = { canvas, mob, box: bounds(mob, 0), live };
		drawMob(canvas, mob, { box: s.box, time: 0 });
		sprites.push(s);
	}));
	seenBy.observe(canvas);
	return canvas;
}
function animate() {
	sprites = sprites.filter(s => s.canvas.isConnected);
	const now = Date.now();
	for (const s of sprites) if (s.live || s.canvas.parentElement.matches(':hover')) drawMob(s.canvas, s.mob, { box: s.box, time: now });
}
function cardSlot(id) {
	const box = el('span', 'bn-slot');
	box.append(ItemSlot.create({ ITID: id, IsIdentified: 1 }));   // escuro, como nas Caçadas (fundo translúcido no CSS)
	return box;
}

// ---------------------------------------------------------------- nova rodada
const choice = () => mode === 1 ? target : mode === 2 ? race : 0;
const usedUp = m => data.used[m] >= ofMode('daily_', m);
function drawModes() {
	$('.bn-modes').replaceChildren(...MODES.map((m, i) => {
		const b = btn('', () => { if (mode === 2 && i !== 2) race = -1; mode = prefs.mode = i; prefs.save?.(); draw(); }, `bn-mode${mode === i ? ' on' : ''}`);
		b.append(el('b', '', m.name), el('small', '', m.text), el('span', usedUp(i) ? 'out' : '', usedUp(i) ? 'Sem entradas hoje' : `${fmt(ofMode('daily_', i) - data.used[i])} de ${plural(ofMode('daily_', i), 'entrada', 'entradas')} hoje`));
		return b;
	}));
}
function drawInfo() {
	const item = (label, value) => { const d = el('div'); d.append(el('small', '', label), el('b', '', value)); return d; };
	$('.bn-info').replaceChildren(item('MVPs na rodada', fmt(size())), item('Duração', `${fmt(ofMode('minutes_'))} min`), item('Preço', `${fmt(ofMode('cost_'))} z`),
		mode === 3 ? item('HP dos MVPs', `${fmt(setting('challenge_hp'))}%`) : item('Entradas usadas', `${fmt(data.used[mode])} de ${fmt(ofMode('daily_'))}`));
}
function drawRaces() {
	const select = $('.bn-race'), list = free();
	const options = RACES.map((name, id) => ({ id, name, count: list.filter(m => m.race === id).length }));
	if (mode === 2 && !options.some(o => o.id === race && o.count)) race = options.find(o => o.count)?.id ?? -1;
	select.replaceChildren(...[mode !== 2 && { id: -1, name: 'Todas as raças' }, ...options].filter(Boolean).map(o => {
		const node = el('option', '', mode === 2 ? `${o.name} (${o.count})` : o.name);
		node.value = o.id; node.disabled = mode === 2 && !o.count;
		return node;
	}));
	select.value = String(race);
}
/** Por que não dá para começar agora; '' = dá. */
function blocked() {
	if (!setting('enabled')) return 'A Bossnia está desligada.';
	if (active() && !cleared()) return 'Você já tem uma rodada em andamento.';
	if (usedUp(mode)) return 'As entradas deste modo acabaram hoje.';
	if (mode === 1 && !target) return 'Clique no MVP que você quer enfrentar.';
	if (size() < 1) return 'Todos os MVPs desta escolha já saíram hoje.';
	return '';
}
let pickKey = '';
function drawPick() {
	const chosen = mode === 1, q = fold($('.bn-search').value.trim()), onlyCard = $('.bn-card input').checked;
	if (!chosen && kind === 'special') kind = 'normal';
	// Especiais só existem no Alvo escolhido. Com busca, o Alvo escolhido procura nas duas partes (fora dos Favoritos).
	const every = chosen ? [...mobs(), ...specials()] : mobs(), faved = every.filter(m => favs.has(m.id)), both = chosen && !!q && kind !== 'fav';
	const all = kind === 'fav' ? faved : both ? every : kind === 'special' ? specials() : mobs();
	if (all.find(m => m.id === target)?.seen !== false) target = 0;
	$('.bn-kind [data-kind=special]').hidden = !chosen;
	// A contagem fica no título: a linha de filtros não tem espaço para crescer.
	$('.bn-kind [data-kind=fav]').title = `Os MVPs que você marcou com a estrela: ${plural(faved.length, 'favorito', 'favoritos')}${chosen ? '' : ' neste modo'}`;
	root().querySelectorAll('.bn-kind button').forEach(b => b.classList.toggle('on', !both && b.dataset.kind === kind));
	const cells = $('.bn-pick .bn-cells');
	cells.classList.toggle('special', chosen && (kind === 'special' || both || (kind === 'fav' && all.some(m => m.baseLife !== undefined))));
	// Mudou o filtro: volta ao topo. A barra de rolagem do client mora dentro da lista e segura a posição antiga,
	// então uma lista mais curta ficaria fora da vista.
	const key = [mode, kind, q, race, onlyCard].join('|');
	if (key !== pickKey) { pickKey = key; $('.bn-pick').scrollTop = 0; }
	const list = all.filter(m => (race < 0 || m.race === race) && (!onlyCard || m.missing) && (!q || found(m, q)));
	cells.replaceChildren(...(list.length ? list.map(pickCell) : [el('div', 'bn-empty', kind === 'fav' && !all.length
		? 'Nenhum favorito ainda. Clique na estrela de um MVP, ou com o botão direito nele, para favoritar.' : 'Nenhum MVP com esses filtros.')]));
}
function pickCell(m) {
	const cell = el('div', 'bn-cell');
	const lock = mode !== 1 || m.seen, b = btn('', () => {
		if (lock) return;
		target = m.id;
		root().querySelectorAll('.bn-pick .bn-mob').forEach(n => n.classList.toggle('on', Number(n.dataset.id) === m.id));
		drawInfo(); drawGo();
	}, `bn-mob${mode === 1 && m.id === target ? ' on' : ''}${m.seen ? ' off' : ''}${lock ? ' lock' : ''}`);
	b.dataset.id = m.id;
	// Sem `disabled`: botão desativado não recebe o clique direito do menu.
	b.setAttribute('aria-disabled', String(lock));
	b.append(sprite(m.id, 92, 80, false), el('b', '', m.name), m.seen ? el('small', 'seen', 'Já saiu hoje') : m.missing ? el('small', 'good', 'Carta faltando') : el('small', '', RACES[m.race] || ''));
	if (m.baseLife !== undefined) b.append(el('small', '', traits(m)), el('em', 'bn-warn', m.note ? `⚠ ${m.note}` : ''));
	if (m.card) b.append(cardSlot(m.card));
	const on = favs.has(m.id), star = btn(on ? '★' : '☆', () => toggleFav(m.id), `bn-fav${on ? ' on' : ''}`);
	star.title = on ? 'Tirar dos favoritos' : 'Favoritar: aparece também no topo da lista';
	cell.append(b, star);
	cell.addEventListener('contextmenu', event => mobMenu(event, m));
	return cell;
}
function toggleFav(id) {
	if (!favs.delete(id)) favs.add(id);
	prefs.fav = [...favs]; prefs.save?.();
	if (tab === 'play') drawPick();
}
/** Clique direito num MVP, em qualquer modo e na Minha rodada (#316). */
function mobMenu(event, m) {
	event.preventDefault(); event.stopPropagation();
	const on = favs.has(m.id);
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: m.name },
		{ label: on ? 'Desfavoritar' : 'Favoritar', icon: on ? '☆' : '★', action: () => toggleFav(m.id) },
		{ label: 'Ver no Bestiário', icon: '📖', action: () => BestiarioWindow.showMob(m.id) },
	]);
}
function drawGo() {
	const why = blocked(), n = size(), drawn = plural(n, 'MVP sorteado', 'MVPs sorteados');
	$('.bn-go span').textContent = why || (mode === 1 ? `Alvo: ${targetMob()?.name}${n > 1 ? ` e mais ${n - 1} no sorteio` : ''}` : mode === 2 ? `${drawn} da raça ${RACES[race]}` : `${drawn} entre os disponíveis`);
	$('.bn-start').disabled = !!why;
	$('.bn-start').textContent = `Começar por ${fmt(ofMode('cost_'))} z`;
}
function confirm() {
	if (blocked()) return;
	$('.bn-confirm p').textContent = `${MODES[mode].name}: ${plural(size(), 'MVP', 'MVPs')} em ${fmt(ofMode('minutes_'))} minutos, por ${fmt(ofMode('cost_'))} z. O tempo começa a contar assim que você entrar.`;
	const m = mode === 1 ? targetMob() : null;
	$('.bn-confirm .bn-warn').textContent = m?.baseLife !== undefined ? `⚠ ${m.name}: ${traits(m)}${m.note ? `. ${m.note}` : ''}` : '';
	$('.bn-confirm').hidden = false;
}

// ---------------------------------------------------------------- minha rodada
function drawRun() {
	const on = active(), head = $('.bn-runhead'), cells = $('.bn-run .bn-cells'), foot = $('.bn-runfoot');
	head.replaceChildren(); foot.replaceChildren();
	if (!data.mobs.length) { cells.replaceChildren(el('div', 'bn-empty', 'Você ainda não começou nenhuma rodada.')); return; }
	const names = new Map([...specials(), ...mobs()].map(m => [m.id, m])), dead = data.mobs.filter(m => m[1]).length;
	head.append(el('h3', '', `${on ? '' : 'Última rodada: '}${MODES[data.mode]?.name || 'Bossnia'}`), el('span', '', `${dead} de ${data.mobs.length} derrotados, ${plural(data.falls, 'morte', 'mortes')}`), el('b', 'bn-clock', on ? clock(left()) : ''));
	cells.replaceChildren(...data.mobs.map(([id, down]) => {
		const m = names.get(id), box = el('div', `bn-mob${down ? ' dead' : ''}`);
		box.dataset.id = id;
		box.append(sprite(id, 150, 130, !down), el('b', '', m?.name || `MVP ${id}`), el('small', down ? 'good' : '', down ? 'Derrotado' : on ? 'Vivo' : 'Escapou'));
		if (m?.card) box.append(cardSlot(m.card));
		box.addEventListener('contextmenu', event => mobMenu(event, m || { id, name: `MVP ${id}` }));
		return box;
	}));
	if (!on) return;
	foot.append(el('span', '', cleared() ? 'Todos derrotados. Pegue os drops antes de sair; você já pode começar outra rodada.' : 'Sair não para o tempo. Você pode voltar enquanto ele durar.'), btn('Sair da arena', leave));
}

// ---------------------------------------------------------------- configurar (GM 99)
function drawConfig() {
	const box = $('.bn-config'), inputs = [], by = new Map(data.settings.map(s => [s[0], s]));
	const save = btn('Salvar alterações', () => act(async () => {
		const bad = inputs.find(i => i.value === '' || !i.validity.valid);
		if (bad) { bad.focus(); throw Error(`Use um valor de ${fmt(bad.min)} a ${fmt(bad.max)}.`); }
		setMessage('Salvando…');
		for (const i of inputs) if (i.classList.contains('changed')) take(await request(`cfg ${i.dataset.key} ${Number(i.value)}`));
		draw();
		setMessage('Salvo. Vale para as próximas rodadas.', 'good');
	}), 'bn-save');
	save.disabled = true;
	const field = key => {
		const [, , value, min, max] = by.get(key), toggle = min === 0 && max === 1, input = el(toggle ? 'select' : 'input');
		by.delete(key);
		if (toggle) input.append(...[[1, 'Sim'], [0, 'Não']].map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
		else { input.type = 'number'; input.min = min; input.max = max; input.title = `De ${fmt(min)} a ${fmt(max)}`; }
		input.dataset.key = key; input.value = value;
		input.addEventListener('input', () => { input.classList.toggle('changed', String(value) !== input.value); save.disabled = !inputs.some(i => i.classList.contains('changed')); });
		inputs.push(input);
		return input;
	};
	const table = el('table'), head = el('tr');
	head.append(el('th', '', 'Modo'), ...COLUMNS.map(([, label]) => el('th', '', label)));
	table.append(head, ...MODES.map(m => { const tr = el('tr'); tr.append(el('td', '', m.name), ...COLUMNS.map(([prefix]) => { const td = el('td'); td.append(field(prefix + m.key)); return td; })); return tr; }));
	const general = el('div', 'bn-general');
	for (const [key, label] of [...by.values()]) { const row = el('div'); row.append(el('span', '', label.replace(/ \(0\/1\)$/, '')), field(key)); general.append(row); }
	const bar = el('div', 'bn-savebar'); bar.append(save);
	const add = el('div', 'bn-add'), id = el('input');
	id.type = 'number'; id.min = 1; id.placeholder = 'ID do MVP';
	const change = (line, text) => act(async () => { take(await request(line)); draw(); setMessage(text, 'good'); });
	add.append(id, btn('Adicionar', () => { if (Number(id.value) > 0) change(`cfg mob ${Number(id.value)} 1`, 'MVP adicionado ao sorteio.'); }));
	const chips = el('div', 'bn-chips');
	chips.append(...mobs().map(m => { const c = el('div', 'bn-chip'), x = btn('×', () => change(`cfg mob ${m.id} 0`, `${m.name} saiu do sorteio.`)); x.title = 'Tirar do sorteio'; c.append(el('span', '', `${m.name} (${m.id})`), x); return c; }));
	const addSpecial = el('div', 'bn-add'), idSpecial = el('input');
	idSpecial.type = 'number'; idSpecial.min = 1; idSpecial.placeholder = 'ID do MVP';
	addSpecial.append(idSpecial, btn('Adicionar', () => { if (Number(idSpecial.value) > 0) change(`cfg special ${Number(idSpecial.value)} 1`, 'MVP adicionado aos Especiais.'); }));
	const rows = el('div', 'bn-rows');
	rows.append(...specials().map(m => {
		const row = el('div'), note = el('input'), life = el('input'), strip = el('select');
		const ok = btn('Salvar', () => act(async () => {
			const bytes = new TextEncoder().encode(note.value.trim());
			if (bytes.length > 90) throw Error('Aviso longo demais: use até uns 85 caracteres.');
			if (!life.validity.valid) throw Error(`Use uma vida de 0 a ${fmt(life.max)} milhões (0 = original).`);
			if (changed(life) || changed(strip)) take(await request(`cfg tune ${m.id} ${Number(life.value)} ${strip.value}`));
			if (changed(note)) take(await request(`cfg note ${m.id} ${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('') || '-'}`));
			draw();
			setMessage(`${m.name} salvo. Vale para a próxima rodada.`, 'good');
		})), x = btn('×', () => change(`cfg special ${m.id} 0`, `${m.name} saiu dos Especiais.`));
		const changed = input => input.value.trim() !== input.dataset.was;
		life.type = 'number'; life.min = 0; life.max = 200000; life.title = `Vida em milhões, já com a redução de dano. 0 = original (${lifeText(m.baseLife)})`;
		strip.append(...[[0, 'Imunidade original'], [1, 'Sem imunidade']].map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
		strip.style.visibility = m.immune ? '' : 'hidden';
		note.placeholder = 'Sem aviso'; note.maxLength = 90; x.title = 'Tirar dos Especiais'; ok.disabled = true;
		for (const [input, value] of [[note, m.note || ''], [life, m.life], [strip, m.strip]]) {
			input.value = input.dataset.was = String(value);
			input.addEventListener('input', () => { input.classList.toggle('changed', changed(input)); ok.disabled = ![note, life, strip].some(changed); });
		}
		row.append(el('span', '', `${m.name} (${m.id})`), note, life, strip, ok, x);
		return row;
	}));
	box.replaceChildren(el('h4', '', 'Modos'), table, el('h4', '', 'Geral'), general, bar, el('h4', '', `MVPs no sorteio (${fmt(data.pool.length)})`), add, chips, el('h4', '', `Especiais: só no Alvo escolhido (${fmt(data.specials?.length || 0)})`), addSpecial, el('p', '', 'Vida em milhões, já contando a redução de dano: 15000 = 15 bilhões; 0 = a original. Só muda o MVP dentro da Bossnia.'), rows);
}

// ---------------------------------------------------------------- janela
function drawTop() {
	const on = active(), s = left();
	// Sem teto geral (#320): o topo soma as cotas dos modos, que valem para a conta toda.
	$('.bn-used').textContent = `${fmt(MODES.reduce((n, m, i) => n + (data.used[i] || 0), 0))} de ${fmt(MODES.reduce((n, m, i) => n + ofMode('daily_', i), 0))}`;
	$('.bn-total').textContent = fmt(data.pool.length);
	$('.bn-mark i').style.width = on ? `${Math.min(100, s / (setting(`minutes_${MODES[data.mode]?.key}`) * 60 || 1) * 100)}%` : '0';
	$('.bn-mark small').textContent = on ? `${MODES[data.mode]?.name}: ${clock(s)} restantes` : 'Nenhuma rodada em andamento';
	$('.bn-enter').disabled = !on;
	const big = $('.bn-clock'); if (big && on) big.textContent = clock(s);
}
function draw() {
	if (!win.__active) return;
	if (tab === 'config' && data && !data.gm) tab = 'play';
	root().querySelectorAll('.bn-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	root().querySelectorAll('[data-for]').forEach(n => { n.hidden = n.dataset.for !== tab; });
	if (!data) return;
	$('.bn-tabs [data-tab=config]').hidden = !data.gm;
	drawTop();
	if (tab === 'run') drawRun();
	else if (tab === 'config') drawConfig();
	else { drawModes(); drawInfo(); drawRaces(); drawPick(); drawGo(); }
}
function tick() {
	if (!win.__active || !data) return;
	if (data.end && !left()) { refresh(true); return; }
	drawTop();
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) { tab = active() ? 'run' : 'play'; this.append(); } refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** "@@event bossnia abrir": o NPC de Prontera. */
win.serverEvent = function (text) { if (text.trim() === 'abrir') this.open(); };
win.init = function () {
	// tooltip de monstro (#371) nos chefes da lista e da rodada
	MobTooltip.delegate(this.getRoot(), '.bn-mob[data-id]', n => +n.dataset.id, { foot: ['Clique direito: Bestiário'] });
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.bn-title');
	root().querySelectorAll('.bn-tabs button').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; draw(); }));
	$('.bn-close').addEventListener('click', () => this.close());
	$('.bn-refresh').addEventListener('click', () => refresh());
	$('.bn-enter').addEventListener('click', () => act(enter));
	$('.bn-search').addEventListener('input', () => { if (data) drawPick(); });
	$('.bn-card input').addEventListener('change', () => { if (data) drawPick(); });
	$('.bn-race').addEventListener('change', event => { race = Number(event.target.value); drawPick(); drawGo(); });
	root().querySelectorAll('.bn-kind button').forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind; drawPick(); drawInfo(); drawGo(); }));
	$('.bn-start').addEventListener('click', confirm);
	$('.bn-cancel').addEventListener('click', () => { $('.bn-confirm').hidden = true; });
	$('.bn-confirm .bn-yes').addEventListener('click', start);
	$('.bn-help').addEventListener('click', () => { $('.bn-helpbox').hidden = false; });
	$('.bn-help-done').addEventListener('click', () => { $('.bn-helpbox').hidden = true; });
	keyControl = mountHotkeyControl({
		root: root(), record: $('.bn-key'), clear: $('.bn-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = function () { clearInterval(ticker); clearInterval(anim); ticker = setInterval(tick, 1000); anim = setInterval(animate, 100); draw(); };
win.onRemove = function () {
	clearInterval(ticker); clearInterval(anim);
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const over = [...root().querySelectorAll('.bn-over')].find(n => !n.hidden);
	if (over) over.hidden = true; else this.close();
	return false;
};
// Só vale dentro do mapa: o ícone está montado.
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Ao voltar de uma troca de mapa ou de personagem, espera ele entrar.
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };
export const bossniaIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'bossnia.open', label: 'Abrir a Bossnia', module: 'Bossnia', group: 'caca', icon: bossniaIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
