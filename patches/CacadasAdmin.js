/**
 * UI/Components/CacadasWindow/CacadasAdmin.js — Painel Admin das Caçadas.
 *
 * Catálogo de caçadas do servidor (variáveis globais $cc_cat$/$cc_catw no NPC
 * `cacadas_ctrl`), editado ao vivo: o que se salva aqui entra no próximo
 * sorteio de quadro, sem reiniciar nada.
 *
 * Quatro colunas:
 *   1. Busca: Monstros (tabela do client), Itens (tabela do client), Mapas
 *      (os mapas de caça do servidor, com faixa de nível);
 *   2. Catálogo: caçadas salvas + rascunhos do "Gerar em lote";
 *   3. Formulário: objetivos, requisitos, desafio, peso e recompensas, com a
 *      ajuda de balanceamento de EXP (sugestão + simulador);
 *   4. Visualização: sprite animado do monstro, ilustração do item, minimapa.
 *
 * Pedidos: `@cacadasui <id> adm_<op> ...` (o servidor confere se é admin em
 * TODOS). Sem alert/confirm nativo: confirmação de exclusão é no botão.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Entity from 'Renderer/Entity/Entity.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Camera from 'Renderer/Camera.js';
import MobLive from 'UI/Components/MobEditor/MobLive.js';   // onde um MVP criado conta (#1139)
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import DB from 'DB/DBManager.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { searchItems as searchItemsBase, item as clientItem } from 'Plugins/Ragnarok/PluginWindows.mjs';

/** Busca de itens: nome/ID, ou vários IDs separados por vírgula ("501, 502,503"). */
function searchItems(text, limit = 50) {
	const q = String(text || '').trim();
	if (/^\d+(\s*[,;]\s*\d*)+$/.test(q)) {
		const ids = [...new Set(q.split(/[,;]/).map(x => x.trim()).filter(Boolean).map(Number))];
		// item fora da tabela do cliente ainda aparece (o servidor valida ao salvar)
		return ids.slice(0, 200).map(id => clientItem(id) || { id, name: `Item #${id}` });
	}
	return searchItemsBase(q, limit);
}
import { nextLevelExp,
	fmt, el, mobName, mapName, parseHunt, serializeHunt, huntTitle, minimap, itemIconImg,
	itemArt, itemDescription, showItemInfo, FAMILIES, RACES, ELEMENTS, SIZES,
	CLASSES, CLASS_KEY, classListName
} from './CacadasShared.js';
import { AB, abData, loadAbates, abConfig, abQuest } from './CacadasAbates.js';
import html from './CacadasAdmin.html?raw';
import css from './CacadasAdmin.css?raw';

import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
const CMD = 'cacadasui';
const MAX_RECORD = 200;   // o registro vai num comando de chat (limite ~255 com o resto)
const CacadasAdmin = new GUIComponent('CacadasAdmin', css);
CacadasAdmin.render = () => html;
const position = Preferences.get('CacadasAdmin', { x: 120, y: 60 }, 1.0);

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let meta = { qrate: 100, expBonus: 75, zenyMul: 6, lv: 1, nextBase: 0, nextJob: 0, catPct: 70, buffs: [] };
let catalog = [];          // [{ key, idx, weight, hunt }]
let drafts = [];           // [{ key, idx: -1, weight, hunt }]
let autos = [];            // caçadas GERADAS do seu personagem hoje: [{ key, where, hunt }]
let mode = 'catalog';      // 'catalog' | 'rules' | 'mvp'
let rules = null;          // regras efetivas das automáticas (ver adm_rules)
let bands = [];            // tabela de itens: [{ lv, items: [{ id, qty, w }] }]
let bandSel = -1;
let rulesDirty = false;
let bandDirty = false;
let sim = null;            // última simulação
let simLevel = 0;
let resetArm = null;
let catalogSearchTab = 'mob';
const wiOpen = new Set();  // famílias com a lista de classes aberta
let wiSel = null;     // família selecionada na lista de itens da semanal (-1 = todas)
let wiDirty = false;
const KV_KEYS = ['lvup', 'wk_n', 'wk_cnt', 'wk_mult', 'wk_itn', 'wk_hp', 'wk_cat', 'frag_need'];
const KV_MVP = ['wk_mvp_n', 'wk_mvp_pct', 'd_mvp_n', 'd_mvp_pct'];  // adm_rules 40..43
let onlyMvp = false;     // busca de monstros: só MVPs
let mvpIds = null;       // Map: id do MVP -> nasce em algum mapa? (adm_mvps)
let onlyMvpMap = false;  // com "Só MVPs": só os que nascem em mapa
let keepOpen = false;    // o jogador deixou o painel aberto (sobrevive ao teleporte)
let genInit = false;     // faixa do "Gerar em lote" já sugerida
let mapSort = 'name';    // busca de mapas: name | lvup | lvdown  // aba de busca do Catálogo (as Regras só buscam itens)
let bandDelArm = null;
let pool = null;           // [{ map, min, max, tot }] (carregado sob demanda)
let editing = null;        // { key, idx, weight, hunt }
let searchTab = 'mob';
let preview = null;        // { kind: 'mob'|'item'|'map', id }
let sprite = new Entity();
let spriteMob = 0;
let keySeq = 1;
let deleteArm = null;
const mobInfo = new Map(); // id -> { lv, hp, bexp, jexp, race, ele, size }
const mapMobs = new Map(); // map -> [{ id, qty, lv }]
const mobMaps = new Map(); // id -> [{ map, qty }]

const blankHunt = () => ({
	type: 1, map: '', minLv: 0, maxLv: 0, classes: '', flags: '', noDeath: false,
	objectives: [], rewards: { base: 0, job: 0, zeny: 0, items: [], buffs: [] }
});
const clone = h => JSON.parse(JSON.stringify(h));

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------
// Pedidos só de leitura: se a resposta não chegar a tempo (página ocupada, pedido
// perdido), tenta mais uma vez antes de mostrar erro.
const READ_OPS = new Set(['adm_meta', 'adm_list', 'adm_mobs', 'adm_pool', 'adm_map', 'adm_mobmaps',
	'adm_mvps', 'adm_rules', 'adm_sim', 'status', 'wstatus']);
async function request(op, text = '', timeout = 8000) {
	if (!ask) throw Error('Servidor indisponível.');
	const line = text ? `${op} ${text}` : op;
	let reply;
	try { reply = String(await ask(CMD, line, timeout)); }
	catch (error) {
		if (!READ_OPS.has(op) || !/no answer/.test(error.message)) throw error;
		reply = String(await ask(CMD, line, timeout));
	}
	const p = reply.split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	return p.slice(1);
}

async function loadMeta() {
	const p = await request('adm_meta');
	meta = {
		qrate: +p[0] || 100, expBonus: +p[1] || 0, zenyMul: +p[2] || 0, lv: +p[3] || 1,
		nextBase: nextLevelExp(+p[4]), nextJob: nextLevelExp(+p[5], true), catPct: +p[6] || 0,
		buffs: (p[7] || '').split('~').filter(Boolean).map(t => {
			const [sc, sec, val, ...label] = t.split(':');
			return { sc: +sc, sec: +sec || 1800, val: +val || 0, label: label.join(':') };
		})
	};
}

async function loadList() {
	const p = await request('adm_list', '', 15000);
	catalog = (p[0] || '').split('~').filter(Boolean).map(t => {
		const [idx, weight, ...rest] = t.split('#');
		return { key: `c${idx}`, idx: +idx, weight: +weight || 0, hunt: parseHunt(rest.join('#')) };
	}).filter(e => e.hunt);
}

/** O quadro e as ativas do personagem (geradas na hora pelo servidor; não ficam no catálogo). */
async function loadAutos() {
	const p = await request('status');
	// status: dia|rate|maxAtivas|segundos|concluídas|quadro|ativas|...
	const board = (p[5] || '').split('~').map(parseHunt);
	const active = (p[6] || '').split('~').map(parseHunt);
	autos = [
		...active.map((hunt, i) => hunt && { key: `a${i}`, where: 'ativa', hunt }),
		...board.map((hunt, i) => hunt && { key: `b${i}`, where: 'quadro', hunt })
	].filter(Boolean);
}

let poolLoading = null;  // o pedido em andamento (digitar na busca não pede de novo)
async function loadPool() {
	if (pool) return pool;
	if (!poolLoading) poolLoading = request('adm_pool', '', 20000).then(p => {
		pool = (p[0] || '').split('~').filter(Boolean).map(t => {
			const [map, min, max, tot] = t.split(':');
			return { map, min: +min, max: +max, tot: +tot };
		});
		return pool;
	}).finally(() => { poolLoading = null; });
	return poolLoading;
}

/** Garante as infos (nível, EXP...) dos monstros pedidos no cache. */
async function fetchMobs(ids) {
	const missing = [...new Set(ids.filter(id => id > 0 && !mobInfo.has(id)))];
	for (let i = 0; i < missing.length; i += 30) {
		const p = await request('adm_mobs', missing.slice(i, i + 30).join(','));
		for (const t of (p[0] || '').split('~').filter(Boolean)) {
			const [id, lv, hp, bexp, jexp, race, ele, size] = t.split(':').map(Number);
			mobInfo.set(id, { lv, hp, bexp, jexp, race, ele, size });
		}
	}
}

async function fetchMapMobs(map) {
	if (mapMobs.has(map)) return mapMobs.get(map);
	const p = await request('adm_map', map);
	const list = (p[1] || '').split(',').filter(Boolean).map(t => {
		const [id, qty, lv] = t.split(':').map(Number);
		return { id, qty, lv };
	});
	mapMobs.set(map, list);
	return list;
}

async function fetchMobMaps(id) {
	if (mobMaps.has(id)) return mobMaps.get(id);
	const p = await request('adm_mobmaps', String(id));
	const list = (p[1] || '').split('~').filter(Boolean).map(t => {
		const [map, qty] = t.split(':');
		return { map, qty: +qty };
	}).sort((a, b) => b.qty - a.qty);
	mobMaps.set(id, list);
	return list;
}

// ---------------------------------------------------------------------------
// Helpers de DOM
// ---------------------------------------------------------------------------
function root() { return CacadasAdmin.getRoot(); }
function $(sel) { return root().querySelector(sel); }
function message(text, kind = '') {
	const m = $('.ca-message');
	if (!m) return;
	m.textContent = text || '';
	m.dataset.kind = kind;
	UiTheme.winResult(CacadasAdmin, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}
function button(text, className, onClick, title) {
	const b = el('button', className, text);
	if (title) b.title = title;
	if (onClick) b.addEventListener('click', onClick);
	return b;
}
function numberInput(value, onInput, { min = 0, max = 999999999, width = 80, step = 1 } = {}) {
	const i = el('input', 'ca-num');
	i.type = 'number';
	i.min = String(min);
	i.max = String(max);
	i.step = String(step);
	i.value = String(value ?? 0);
	i.style.width = `${width}px`;
	i.addEventListener('input', () => {
		const n = Math.floor(Number(i.value));
		onInput(Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0);
	});
	return i;
}
function field(label, ...children) {
	const f = el('div', 'ca-field');  // div, não label: label clicaria o 1º botão de dentro
	f.append(el('span', 'ca-label', label), ...children);
	return f;
}
// EXP GRAVADA na caçada -> EXP que o jogador recebe (o getexp aplica o quest rate).
const finalExp = raw => Math.floor(raw * meta.qrate / 100);
// EXP que se quer dar -> valor a gravar (o inverso).
const storedExp = wanted => Math.round(wanted * 100 / meta.qrate);

// ---------------------------------------------------------------------------
// Coluna 1: busca
// ---------------------------------------------------------------------------
function drawSearchOptions() {
	const box = $('.ca-sopts');
	if (!box) return;
	box.replaceChildren();
	if (searchTab === 'mob') {
		const lb = el('label', 'ca-check');
		const cb = el('input');
		cb.type = 'checkbox';
		cb.checked = onlyMvp;
		cb.addEventListener('change', () => { onlyMvp = cb.checked; drawSearch(); });
		lb.append(cb, document.createTextNode(' Só MVPs'));
		box.append(lb);
		if (onlyMvp) {
			const lb2 = el('label', 'ca-check');
			const cb2 = el('input');
			cb2.type = 'checkbox';
			cb2.checked = onlyMvpMap;
			cb2.addEventListener('change', () => { onlyMvpMap = cb2.checked; drawSearch(); });
			lb2.append(cb2, document.createTextNode(' Só os que nascem em mapa'));
			box.append(lb2);
		}
	} else if (searchTab === 'map') {
		const sel = el('select', 'ca-select');
		for (const [v, t] of [['name', 'Ordenar: nome'], ['lvup', 'Nível: menor → maior'], ['lvdown', 'Nível: maior → menor']]) {
			const o = el('option', '', t);
			o.value = v;
			if (v === mapSort) o.selected = true;
			sel.append(o);
		}
		sel.addEventListener('change', () => { mapSort = sel.value; drawSearch(); });
		box.append(sel);
	}
}

async function drawSearch() {
	drawSearchOptions();
	root().querySelectorAll('.ca-stab').forEach(t => t.classList.toggle('selected', t.dataset.tab === searchTab));
	const q = $('.ca-search').value.trim();
	const qlow = q.toLowerCase();
	const list = $('.ca-results');
	list.replaceChildren();
	$('.ca-search').placeholder = searchTab === 'mob' ? 'Nome ou ID do monstro'
		: searchTab === 'item' ? 'Nome, ID ou IDs separados por vírgula' : 'Nome do mapa, ID ou um nível (ex.: 55)';

	if (searchTab === 'mob') {
		if (onlyMvp) {
			if (!mvpIds) {
				list.append(el('div', 'ca-hint', 'Carregando a lista de MVPs...'));
				try {
					mvpIds = new Map(((await request('adm_mvps'))[0] || '').split(',').filter(Boolean)
						.map(t => { const [id, m] = t.split(':').map(Number); return [id, m === 1]; }));
				}
				catch (error) { list.replaceChildren(el('div', 'ca-hint', error.message)); return; }
				if (searchTab !== 'mob' || !onlyMvp) return;
				list.replaceChildren();
			}
			const ids = [...mvpIds.keys()].filter(id => (!onlyMvpMap || mvpIds.get(id)) && (!q || String(id) === q || mobName(id).toLowerCase().includes(qlow)))
				.sort((a, b) => mobName(a).localeCompare(mobName(b)));
			if (!ids.length) list.append(el('div', 'ca-hint', 'Nenhum MVP encontrado.'));
			for (const id of ids) {
				const row = button('', 'ca-result mvp' + (preview?.kind === 'mob' && preview.id === id ? ' selected' : ''), () => showPreview('mob', id));
				row.append(el('span', 'ca-r-name', mobName(id)), el('small', '', mvpIds.get(id) ? `MVP #${id}` : `MVP #${id} · sem mapa`));
				list.append(row);
			}
			return;
		}
		if (!q) { list.append(el('div', 'ca-hint', 'Digite o nome ou o ID de um monstro (ou marque "Só MVPs").')); return; }
		const out = [];
		if (/^\d+$/.test(q) && MonsterNameTable[+q]) out.push(+q);
		for (const [key, name] of Object.entries(MonsterNameTable)) {
			if (out.length >= 100) break;
			const id = +key;
			if (id < 1001 || id === +q) continue;
			if (String(name).toLowerCase().includes(qlow)) out.push(id);
		}
		if (!out.length) list.append(el('div', 'ca-hint', 'Nenhum monstro encontrado.'));
		for (const id of out) {
			const row = button('', 'ca-result' + (preview?.kind === 'mob' && preview.id === id ? ' selected' : ''), () => showPreview('mob', id));
			row.append(el('span', 'ca-r-name', mobName(id)), el('small', '', `#${id}`));
			list.append(row);
		}
		return;
	}

	if (searchTab === 'item') {
		if (!q) { list.append(el('div', 'ca-hint', 'Digite o nome ou o ID de um item.')); return; }
		const out = searchItems(q, 100);
		if (!out.length) list.append(el('div', 'ca-hint', 'Nenhum item encontrado.'));
		for (const it of out) {
			const row = button('', 'ca-result' + (preview?.kind === 'item' && preview.id === it.id ? ' selected' : ''), () => showPreview('item', it.id));
			row.append(itemIconImg(it.id, 'ca-icon'), el('span', 'ca-r-name', it.name || `Item #${it.id}`), el('small', '', `#${it.id}`));
			ItemTooltip.attach(row, it.id);
			list.append(row);
		}
		return;
	}

	// mapas
	list.append(el('div', 'ca-hint', 'Carregando mapas de caça...'));
	let maps;
	try { maps = await loadPool(); }
	catch (error) { list.replaceChildren(el('div', 'ca-hint', error.message)); return; }
	if (searchTab !== 'map') return;
	list.replaceChildren();
	const lvl = /^\d+$/.test(q) ? +q : 0;
	const out = maps.filter(m => !q
		|| (lvl ? (m.min <= lvl && m.max >= lvl) : (m.map.toLowerCase().includes(qlow) || mapName(m.map).toLowerCase().includes(qlow))))
		.slice()
		.sort((a, b) => mapSort === 'lvup' ? (a.min - b.min || a.max - b.max)
			: mapSort === 'lvdown' ? (b.max - a.max || b.min - a.min)
			: mapName(a.map).localeCompare(mapName(b.map)))
		.slice(0, 200);
	if (!out.length) list.append(el('div', 'ca-hint', 'Nenhum mapa encontrado.'));
	for (const m of out) {
		const row = button('', 'ca-result map' + (preview?.kind === 'map' && preview.id === m.map ? ' selected' : ''), () => showPreview('map', m.map));
		row.append(minimap(m.map, 'ca-mini'));
		const txt = el('span', 'ca-r-name');
		txt.append(el('b', '', mapName(m.map)), el('small', '', `Nv ${m.min}–${m.max} · ${m.tot} monstros`));
		row.append(txt);
		list.append(row);
	}
}

// ---------------------------------------------------------------------------
// Coluna 4: visualização
// ---------------------------------------------------------------------------
function setSprite(id) {
	spriteMob = id || 0;
	const canvas = $('.ca-sprite');
	canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
	if (!spriteMob) return;
	sprite = new Entity();
	sprite.set({ GID: `cacadas_adm_${spriteMob}`, objecttype: Entity.TYPE_MOB, job: spriteMob, action: 0, direction: 0, hideShadow: true });
}
function renderSprite() {
	if (!spriteMob || !CacadasAdmin.__active) return;
	const canvas = $('.ca-sprite');
	if (!canvas) return;
	const ctx = canvas.getContext('2d');
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	const cameraDirection = Camera.direction;
	Camera.direction = 0;
	try {
		SpriteRenderer.bind2DContext(ctx, canvas.width / 2, canvas.height - 12);
		sprite.renderEntity(ctx);
	} finally { Camera.direction = cameraDirection; }
}

async function showPreview(kind, id) {
	preview = { kind, id };
	drawSearchSelection();
	const stage = $('.ca-stage');
	const body = $('.ca-pv-body');
	const art = $('.ca-art');
	stage.dataset.kind = kind;
	art.replaceChildren();
	body.replaceChildren();
	setSprite(kind === 'mob' ? id : 0);

	if (kind === 'mob') {
		$('.ca-pv-title').textContent = `${mobName(id)} · #${id}`;
		body.append(el('div', 'ca-hint', 'Lendo o monstro no servidor...'));
		try {
			await fetchMobs([id]);
			const maps = await fetchMobMaps(id);
			if (preview?.id !== id) return;
			const m = mobInfo.get(id);
			body.replaceChildren();
			if (m) {
				const stats = el('div', 'ca-stats');
				const stat = (k, v) => stats.append(el('span', 'k', k), el('span', 'v', v));
				stat('Nível', String(m.lv));
				stat('HP', fmt(m.hp));
				stat('EXP base', fmt(m.bexp));
				stat('EXP classe', fmt(m.jexp));
				stat('Raça', RACES[m.race] || String(m.race));
				stat('Elemento', ELEMENTS[m.ele % 20] || String(m.ele));
				stat('Tamanho', SIZES[m.size] || String(m.size));
				body.append(stats);
				body.append(el('div', 'ca-note', 'EXP por abate, já com o rate do servidor (o mesmo que cai na barra).'));
			}
			const add = el('div', 'ca-pv-actions');
			let qty = 20;
			add.append(numberInput(qty, v => { qty = v; }, { min: 1, max: 9999, width: 70 }),
				button('+ Objetivo', 'ca-btn primary', () => addObjective(id, qty), 'Adiciona este monstro como objetivo da caçada em edição'),
				button('Definir como MVP final', 'ca-btn', () => {
					ensureEditing();
					const hh = editing.hunt;
					hh.boss = { kind: 'm', mob: id, frags: hh.boss?.frags || 1 };
					drawForm();
					message(`${mobName(id)} será o chefe final. Escolha em "Quadro" se é diária (seção MVP do quadro) ou semanal.`, 'ok');
				}, 'Este monstro vira o chefe final da caçada em edição (dá fragmentos dele)'));
			body.append(add);
			body.append(el('div', 'ca-sub', maps.length ? 'Onde nasce' : 'Não nasce em nenhum mapa de caça (só invocado/evento).'));
			for (const mp of maps.slice(0, 30)) {
				const row = el('div', 'ca-spawn');
				row.append(minimap(mp.map, 'ca-mini sm'), el('span', 'ca-r-name', `${mapName(mp.map)} · ${mp.qty}`));
				row.append(button('Usar mapa', 'ca-btn tiny', () => setMap(mp.map)));
				row.addEventListener('dblclick', () => showPreview('map', mp.map));
				body.append(row);
			}
		} catch (error) { body.replaceChildren(el('div', 'ca-hint', error.message)); }
		return;
	}

	if (kind === 'item') {
		const info = clientItem(id);
		$('.ca-pv-title').textContent = `${info?.name || `Item #${id}`} · #${id}`;
		const img = el('img', 'ca-item-art');
		img.alt = '';
		art.append(img);
		itemArt(id).then(url => {
			if (url) { img.src = url; return; }
			art.replaceChildren(itemIconImg(id, 'ca-item-icon-big'));
		});
		const desc = el('div', 'ca-desc', itemDescription(id) || 'Sem descrição.');
		body.append(desc);
		const add = el('div', 'ca-pv-actions');
		let qty = 1;
		add.append(numberInput(qty, v => { qty = v; }, { min: 1, max: 30000, width: 70 }));
		if (mode === 'rules') {
			add.append(button('+ Itens da faixa', 'ca-btn primary', () => addItem(id, qty), 'Adiciona à faixa de nível selecionada na coluna ao lado'),
				button('+ Extra do desafio', 'ca-btn', () => addChallengeItem(id, qty), 'Adiciona aos itens extras das caçadas desafio'),
				button('+ Caixa de MVP', 'ca-btn', () => addMvpBox(id, qty), 'Adiciona à lista de caixas das caçadas de MVP'));
		} else {
			add.append(button('+ Recompensa', 'ca-btn primary', () => addItem(id, qty), 'Adiciona este item às recompensas da caçada em edição'));
		}
		add.append(
			button('Detalhes', 'ca-btn', event => showItemInfo(id, event), 'Abre a descrição do próprio jogo'));
		body.append(add);
		return;
	}

	// mapa
	$('.ca-pv-title').textContent = mapName(id);
	art.append(minimap(id, 'ca-map-art'));
	const actions = el('div', 'ca-pv-actions');
	actions.append(button('Usar este mapa', 'ca-btn primary', () => setMap(id)),
		button('Caçada de mapa', 'ca-btn', () => { ensureEditing(); editing.hunt.type = 2; setMap(id); },
			'Transforma a caçada em edição em "qualquer monstro deste mapa"'));
	body.append(actions);
	body.append(el('div', 'ca-hint', 'Lendo os monstros do mapa...'));
	try {
		const list = await fetchMapMobs(id);
		if (preview?.id !== id) return;
		body.lastChild.remove();
		body.append(el('div', 'ca-sub', list.length ? 'Monstros do mapa' : 'Este mapa não tem monstros de caça.'));
		for (const m of list) {
			const row = el('div', 'ca-spawn');
			const name = el('span', 'ca-r-name', `${mobName(m.id)} · Nv ${m.lv} · ${m.qty}`);
			name.addEventListener('click', () => showPreview('mob', m.id));
			row.append(name, button('+ Objetivo', 'ca-btn tiny', () => { setMap(id, true); addObjective(m.id, 20); }));
			body.append(row);
		}
	} catch (error) { body.lastChild.textContent = error.message; }
}

function drawSearchSelection() {
	root().querySelectorAll('.ca-result').forEach(r => r.classList.remove('selected'));
}

// ---------------------------------------------------------------------------
// Coluna 2: catálogo
// ---------------------------------------------------------------------------
function drawCatalog() {
	const list = $('.ca-cat-list');
	list.replaceChildren();
	const q = $('.ca-cat-filter').value.trim().toLowerCase();
	const match = e => !q || huntTitle(e.hunt).toLowerCase().includes(q) || e.hunt.map.toLowerCase().includes(q);
	const card = (e) => {
		const c = button('', 'ca-cat' + (editing?.key === e.key ? ' selected' : '') + (e.idx < 0 ? ' draft' : '') + (e.weight <= 0 ? ' off' : ''),
			() => edit(e));
		c.append(minimap(e.hunt.map, 'ca-mini'));
		const t = el('div', 'ca-cat-body');
		const title = el('div', 'ca-cat-title');
		if (e.hunt.noDeath) title.append(el('span', 'ca-chal', '☠ '));
		title.append(document.createTextNode(huntTitle(e.hunt)));
		const req = [];
		if (e.hunt.minLv || e.hunt.maxLv) req.push(`Nv ${e.hunt.minLv || 1}–${e.hunt.maxLv || '∞'}`);
		if (e.hunt.classes) req.push('classes');
		t.append(title, el('div', 'ca-cat-sub', [e.hunt.map, ...(e.hunt.weekly ? [e.hunt.boss?.kind === 'm' ? `semanal · MVP ${mobName(e.hunt.boss.mob)}` : 'semanal'] : []), ...req, (e.hunt.autoReward && e.hunt.autoCount) ? 'segue as regras' : e.hunt.autoReward ? 'recompensa auto' : e.hunt.autoCount ? 'qtd auto' : 'fixa', e.idx < 0 ? 'rascunho' : (e.weight > 0 ? `peso ${e.weight}` : 'desativada')].join(' · ')));
		c.append(t);
		return c;
	};
	if (drafts.length) {
		const head = el('div', 'ca-cat-head');
		head.append(el('span', '', `Rascunhos (${drafts.length})`),
			button('Salvar todos', 'ca-btn tiny primary', saveAllDrafts),
			button('Descartar', 'ca-btn tiny', () => { drafts = []; if (editing?.idx < 0) editing = null; drawAll(); }));
		list.append(head);
		drafts.filter(match).forEach(e => list.append(card(e)));
	}
	const head = el('div', 'ca-cat-head');
	head.append(el('span', '', `Catálogo (${catalog.length})`));
	if (catalog.length) {
		const fixed = catalog.filter(e => !(e.hunt.autoReward && e.hunt.autoCount)).length;
		const bulk = button(fixed ? `Seguir as Regras em todas (${fixed})` : 'Todas seguem as Regras', 'ca-btn tiny', async () => {
			if (!fixed) return;
			try {
				const p = await request('adm_cat_auto', '1');
				await reloadList();
				message(`${p[0]} caçada(s) do catálogo agora seguem as Regras (quantidade de abates e recompensa). Use "Novo quadro" para ver.`, 'ok');
				CacadasAdmin.onCatalogChange?.();
			} catch (error) { message(error.message, 'error'); }
		}, 'Liga quantidade e recompensa automáticas em todo o catálogo: passam a sair das Regras atuais a cada sorteio');
		bulk.disabled = !fixed;
		head.append(bulk);
	}
	list.append(head);
	const shown = catalog.filter(match);
	if (!shown.length) list.append(el('div', 'ca-hint', catalog.length ? 'Nada com esse filtro.' : 'Catálogo vazio: o quadro usa só a geração automática. Crie uma caçada ou gere em lote.'));
	shown.forEach(e => list.append(card(e)));

	// Caçadas automáticas: o servidor gera na hora (por personagem e dia) e
	// elas não ficam guardadas. Aqui só para ver e, se quiser, copiar.
	const autoShown = autos.filter(match);
	const ahead = el('div', 'ca-cat-head auto');
	ahead.append(el('span', '', `Automáticas do seu personagem hoje (${autos.length})`));
	list.append(ahead);
	list.append(el('div', 'ca-hint small', 'Geradas na hora pelo servidor (não ficam salvas). Clique para abrir uma cópia e salvar no catálogo.'));
	for (const a of autoShown) {
		const c = button('', 'ca-cat auto' + (editing?.key === a.key ? ' selected' : ''), () => copyAuto(a));
		c.append(minimap(a.hunt.map, 'ca-mini'));
		const t = el('div', 'ca-cat-body');
		const title = el('div', 'ca-cat-title');
		if (a.hunt.noDeath) title.append(el('span', 'ca-chal', '☠ '));
		title.append(document.createTextNode(huntTitle(a.hunt)));
		t.append(title, el('div', 'ca-cat-sub', `${a.hunt.map} · ${a.where === 'ativa' ? 'ativa agora' : 'no quadro'}`));
		c.append(t);
		list.append(c);
	}
	$('.ca-cat-info').textContent = `${meta.catPct}% das vagas do quadro vêm do catálogo (opção catalog_share do mod).`;
}

async function generateBatch() {
	const lo = +$('.ca-gen-lo').value || 1, hi = +$('.ca-gen-hi').value || lo;
	const qty = +$('.ca-gen-q').value || 5, dpct = +$('.ca-gen-d').value || 0;
	const wkg = $('.ca-gen-w')?.checked ? 1 : 0;
	message('Gerando...');
	try {
		const p = await request('adm_gen', `${lo} ${Math.max(lo, hi)} ${qty} ${dpct} ${wkg}`, 15000);
		const recs = (p[0] || '').split('~').filter(Boolean).map(parseHunt).filter(Boolean);
		recs.forEach(h => { h.autoReward = true; h.autoCount = true; if (wkg) h.weekly = true; });  // seguem as regras (não congelam)
		drafts.push(...recs.map(hunt => ({ key: `d${keySeq++}`, idx: -1, weight: 100, hunt })));
		message(`${recs.length} rascunho(s) gerado(s). Revise e salve.`, 'ok');
		if (recs.length && (!editing || editing.idx >= 0)) edit(drafts[drafts.length - recs.length]);
		else drawCatalog();
	} catch (error) { message(error.message, 'error'); }
}

async function saveAllDrafts() {
	let ok = 0;
	for (const d of [...drafts]) {
		try {
			await request('adm_save', `-1 ${d.weight} ${serializeHunt(d.hunt)}`);
			drafts = drafts.filter(x => x !== d);
			ok++;
		} catch (error) { message(`Rascunho "${huntTitle(d.hunt)}": ${error.message}`, 'error'); break; }
	}
	if (editing?.idx < 0 && !drafts.some(d => d.key === editing.key)) editing = null;
	await reloadList();
	if (ok) message(`${ok} caçada(s) salva(s) no catálogo.`, 'ok');
	CacadasAdmin.onCatalogChange?.();
}

async function reloadList() {
	try { await loadList(); await loadAutos(); } catch (error) { message(error.message, 'error'); }
	drawAll();
}

// ---------------------------------------------------------------------------
// Coluna 3: formulário
// ---------------------------------------------------------------------------
function edit(entry) {
	editing = { key: entry.key, idx: entry.idx, weight: entry.weight, hunt: clone(entry.hunt) };
	drawAll();
	fetchMobs(editing.hunt.objectives.map(o => o.id)).then(drawBalance).catch(() => {});
	if (editing.hunt.map) showPreview('map', editing.hunt.map);
}
function copyAuto(a) {
	const hunt = clone(a.hunt);
	hunt.objectives.forEach(o => { o.done = 0; });
	// A automática não tem requisito (já nasce na faixa do personagem); no
	// catálogo ela valeria para qualquer nível. Sugere uma faixa pelos monstros.
	const lvls = hunt.objectives.map(o => o.level).filter(l => l > 0);
	if (!hunt.minLv && !hunt.maxLv && lvls.length) {
		hunt.minLv = Math.max(1, Math.min(...lvls) - 10);
		hunt.maxLv = Math.max(...lvls) + 5;
	}
	hunt.autoReward = true;
	hunt.autoCount = true;
	editing = { key: a.key, idx: -1, weight: 100, hunt, fresh: true, auto: true };
	drawAll();
	fetchMobs(hunt.objectives.map(o => o.id)).then(drawBalance).catch(() => {});
	if (hunt.map) showPreview('map', hunt.map);
	message('Cópia de uma caçada automática. Ajuste o que quiser e clique em Salvar para ela entrar no catálogo.', 'ok');
}

function newHunt() {
	editing = { key: `n${keySeq++}`, idx: -1, weight: 100, hunt: blankHunt(), fresh: true };
	drawAll();
}
function ensureEditing() { if (!editing) newHunt(); }

function setMap(map, keepType) {
	ensureEditing();
	editing.hunt.map = map;
	if (!keepType && editing.hunt.type !== 2 && !editing.hunt.objectives.length) editing.hunt.type = 1;
	drawForm();
	message(`Mapa: ${mapName(map)}.`, 'ok');
}
function addObjective(id, qty) {
	ensureEditing();
	const h = editing.hunt;
	if (h.type === 2) h.type = 1;
	const existing = h.objectives.find(o => o.id === id);
	if (existing) existing.goal = qty;
	else h.objectives.push({ id, goal: qty, level: mobInfo.get(id)?.lv || 0, done: 0 });
	fetchMobs([id]).then(() => {
		const o = h.objectives.find(x => x.id === id);
		if (o && !o.level) o.level = mobInfo.get(id)?.lv || 0;
		drawBalance();
	}).catch(() => {});
	if (!h.map) fetchMobMaps(id).then(maps => { if (!h.map && maps[0]) { h.map = maps[0].map; drawForm(); } }).catch(() => {});
	drawForm();
	message(`${mobName(id)} adicionado aos objetivos.`, 'ok');
}
function addItem(id, qty) {
	if (mode === 'rules') { addBandItem(id, qty); return; }
	ensureEditing();
	const items = editing.hunt.rewards.items;
	const existing = items.find(i => i.id === id);
	if (existing) existing.qty = qty; else items.push({ id, qty });
	drawForm();
	message(`${clientItem(id)?.name || `Item #${id}`} nas recompensas.`, 'ok');
}

function drawForm() {
	const box = $('.ca-form');
	box.replaceChildren();
	$('.ca-form-actions').replaceChildren();
	if (!editing) {
		box.append(el('div', 'ca-empty', 'Escolha uma caçada no catálogo ou clique em "Nova caçada".\nUse a busca à esquerda para adicionar monstros, itens e mapas.'));
		drawBalance();
		return;
	}
	const h = editing.hunt;
	box.append(el('div', 'ca-form-title', editing.idx >= 0 ? `Editando #${editing.idx}: ${huntTitle(h)}` : (editing.auto ? `Cópia de automática: ${huntTitle(h)}` : editing.fresh ? 'Nova caçada' : `Rascunho: ${huntTitle(h)}`)));

	// Tipo
	const types = el('div', 'ca-seg');
	for (const [t, label] of [[1, 'Monstros específicos'], [2, 'Qualquer monstro do mapa']]) {
		const b = button(label, 'ca-seg-btn' + (h.type === t ? ' on' : ''), () => {
			h.type = t;
			if (t === 2) h.objectives = [{ map: true, goal: h.objectives.reduce((s, o) => s + (o.goal || 0), 0) || 60, done: 0 }];
			else h.objectives = h.objectives.filter(o => !o.map);
			drawForm();
		});
		types.append(b);
	}
	box.append(field('Tipo', types));

	// Diária x semanal; semanal pode ter chefe final (campeão ou MVP com fragmentos)
	const kinds = el('div', 'ca-seg');
	for (const [wk, label] of [[false, 'Diária (quadro)'], [true, 'Semanal']]) {
		kinds.append(button(label, 'ca-seg-btn' + (!!h.weekly === wk ? ' on' : ''), () => {
			h.weekly = wk;
			if (wk && !h.boss) h.boss = { kind: 'c' };
			drawForm();
		}));
	}
	box.append(field('Quadro', kinds));
	{
		const bossSeg = el('div', 'ca-seg');
		for (const [k, label] of [['', 'Sem chefe'], ['c', 'Campeão'], ['m', 'MVP']]) {
			const on = (h.boss?.kind || '') === k;
			bossSeg.append(button(label, 'ca-seg-btn' + (on ? ' on' : ''), () => {
				h.boss = !k ? null : k === 'c' ? { kind: 'c' } : { kind: 'm', mob: h.boss?.mob || 0, frags: h.boss?.frags || 1 };
				drawForm();
			}));
		}
		box.append(field('Chefe final', bossSeg));
		if (h.boss?.kind === 'm') {
			const mvp = el('div', 'ca-inline');
			mvp.append(field('MVP (ID)', numberInput(h.boss.mob, v => { h.boss.mob = v; drawForm(); }, { min: 0, max: 99999, width: 80 }),
				el('span', 'ca-map-label', h.boss.mob ? mobName(h.boss.mob) : 'busque um monstro e use "Definir como MVP final"')),
				field('Fragmentos', numberInput(h.boss.frags, v => { h.boss.frags = Math.max(1, v); (h.boss.mobs || []).forEach(b => { b.frags = h.boss.frags; }); }, { min: 1, max: 99, width: 56 })));
			box.append(mvp);
			// MVPs extras invocados junto (até 4; cada um dá os mesmos fragmentos do principal)
			const extras = (h.boss.mobs || []).slice(1).map(b => b.mob).filter(Boolean);
			const ex = el('input', 'ca-num');
			ex.type = 'text';
			ex.style.width = '160px';
			ex.placeholder = 'ex.: 1039,1871';
			ex.value = extras.join(',');
			ex.addEventListener('change', () => {
				const ids = [...new Set(ex.value.split(/[^0-9]+/).map(Number).filter(n => n > 0 && n !== h.boss.mob))].slice(0, 4);
				h.boss.mobs = [{ mob: h.boss.mob, frags: h.boss.frags }, ...ids.map(mob => ({ mob, frags: h.boss.frags }))];
				drawForm();
			});
			box.append(field('MVPs extras (IDs)', ex, el('span', 'ca-map-label', extras.length ? extras.map(mobName).join(', ') : 'opcional: invocados junto com o principal')));
		} else if (h.boss?.kind === 'c') {
			box.append(el('div', 'ca-note', 'O campeão é uma versão bem mais forte (HP × "HP do campeão" nas Regras → Semanal) do monstro de nível mais alto da caçada, com nome "Campeão ...".'));
		}
	}

	// Mapa
	const mapIn = el('input', 'ca-text');
	mapIn.value = h.map;
	mapIn.placeholder = 'ex.: prt_fild08';
	mapIn.addEventListener('input', () => { h.map = mapIn.value.trim(); mapLabel.textContent = h.map ? mapName(h.map) : ''; });
	const mapLabel = el('span', 'ca-map-label', h.map ? mapName(h.map) : '');
	box.append(field('Mapa', mapIn, mapLabel, button('Ver', 'ca-btn tiny', () => h.map && showPreview('map', h.map))));

	// Objetivos
	box.append(el('div', 'ca-sub', h.type === 2 ? 'Quantos monstros (qualquer um do mapa)' : 'Objetivos (sem ordem: contam em paralelo)'));
	const qBox = el('label', 'ca-check auto');
	const qb = el('input');
	qb.type = 'checkbox';
	qb.checked = !!h.autoCount;
	qb.addEventListener('change', () => { h.autoCount = qb.checked; drawForm(); });
	qBox.append(qb, document.createTextNode(' Quantidade automática (sorteada pelas faixas de abates das Regras)'));
	box.append(qBox);
	if (h.autoCount) box.append(el('div', 'ca-note', 'Os números abaixo são só referência para o balanceamento: no quadro a quantidade é sorteada a cada vez.'));
	if (h.type === 2) {
		const o = h.objectives[0] || (h.objectives[0] = { map: true, goal: 60, done: 0 });
		box.append(field('Abates', numberInput(o.goal, v => { o.goal = v; drawBalance(); }, { min: 1, max: 99999 })));
	} else {
		const objs = el('div', 'ca-rows');
		if (!h.objectives.length) objs.append(el('div', 'ca-hint', 'Busque um monstro e use "+ Objetivo".'));
		for (const o of h.objectives) {
			const row = el('div', 'ca-row');
			const name = el('span', 'ca-r-name link', `${mobName(o.id)}${o.level ? ` (Nv ${o.level})` : ''}`);
			name.addEventListener('click', () => showPreview('mob', o.id));
			row.append(name, numberInput(o.goal, v => { o.goal = v; drawBalance(); }, { min: 1, max: 9999, width: 70 }),
				button('×', 'ca-x', () => { h.objectives = h.objectives.filter(x => x !== o); drawForm(); }, 'Remover'));
			objs.append(row);
		}
		box.append(objs);
	}

	// Requisitos
	box.append(el('div', 'ca-sub', 'Requisitos (vazio = qualquer um)'));
	const lv = el('div', 'ca-inline');
	lv.append(field('Nv mínimo', numberInput(h.minLv, v => { h.minLv = v; }, { max: 999, width: 70 })),
		field('Nv máximo', numberInput(h.maxLv, v => { h.maxLv = v; }, { max: 999, width: 70 })));
	box.append(lv);
	const chosen = new Set(String(h.classes || '').split(',').filter(Boolean));
	const chips = el('div', 'ca-chips');
	for (const fam of FAMILIES) {
		const token = `f${fam.id}`;
		chips.append(button(fam.name, 'ca-chip' + (chosen.has(token) ? ' on' : ''), () => {
			if (chosen.has(token)) chosen.delete(token); else chosen.add(token);
			h.classes = [...chosen].join(',');
			drawForm();
		}, `${fam.name} e todas as evoluções`));
	}
	for (const token of chosen) {
		if (token.startsWith('f')) continue;
		chips.append(button(`Classe #${token} ×`, 'ca-chip on', () => { chosen.delete(token); h.classes = [...chosen].join(','); drawForm(); }));
	}
	box.append(field('Classes', chips));

	// Desafio + peso
	const opts = el('div', 'ca-inline');
	const chal = el('label', 'ca-check');
	const cb = el('input');
	cb.type = 'checkbox';
	cb.checked = !!h.noDeath;
	cb.addEventListener('change', () => { h.noDeath = cb.checked; h.flags = cb.checked ? 'd' : ''; });
	chal.append(cb, document.createTextNode(' ☠ Desafio sem morrer'));
	opts.append(chal, field('Peso no sorteio', numberInput(editing.weight, v => { editing.weight = v; }, { max: 1000, width: 70 }),
		el('span', 'ca-note', '0 = desativada')));
	box.append(opts);

	// Recompensas
	box.append(el('div', 'ca-sub', 'Recompensas'));
	const r = h.rewards;
	const autoBox = el('label', 'ca-check auto');
	const ab = el('input');
	ab.type = 'checkbox';
	ab.checked = !!h.autoReward;
	ab.addEventListener('change', () => { h.autoReward = ab.checked; drawForm(); });
	autoBox.append(ab, document.createTextNode(' Recompensa automática (calculada pelas Regras na hora do sorteio)'));
	box.append(autoBox);
	if (h.autoReward) {
		box.append(el('div', 'ca-auto-note',
			'EXP, zeny, itens e buffs saem das Regras das automáticas (% de EXP, zeny por abate, itens da faixa do nível do jogador, buffs e desafio) toda vez que esta caçada entra no quadro. Mudou as regras, ela acompanha. Desmarque para fixar valores próprios.'));
	}
	if (!h.autoReward) {
	const money = el('div', 'ca-inline');
	money.append(field('EXP base', numberInput(r.base, v => { r.base = v; drawBalance(); }, { width: 110 })),
		field('EXP classe', numberInput(r.job, v => { r.job = v; drawBalance(); }, { width: 110 })),
		field('Zeny', numberInput(r.zeny, v => { r.zeny = v; }, { width: 100 })),
		button('Sugerir', 'ca-btn', suggestRewards, 'Preenche EXP e zeny pela fórmula do servidor (EXP dos abates × % do mod)'));
	box.append(money);
	box.append(el('div', 'ca-note', `Valores gravados: na entrega o servidor multiplica pelo rate de quest (${meta.qrate / 100}x). O balanceamento abaixo mostra o que o jogador recebe.`));
	const items = el('div', 'ca-rows');
	for (const it of r.items) {
		const row = el('div', 'ca-row');
		const name = el('span', 'ca-r-name link', clientItem(it.id)?.name || `Item #${it.id}`);
		name.addEventListener('click', () => showPreview('item', it.id));
		row.append(itemIconImg(it.id, 'ca-icon'), name, numberInput(it.qty, v => { it.qty = v; }, { min: 1, max: 30000, width: 70 }),
			button('×', 'ca-x', () => { r.items = r.items.filter(x => x !== it); drawForm(); }, 'Remover'));
		ItemTooltip.attach(row.firstChild, it.id);
		items.append(row);
	}
	if (!r.items.length) items.append(el('div', 'ca-hint', 'Itens: busque na aba Itens e use "+ Recompensa".'));
	box.append(items);
	const buffs = el('div', 'ca-rows');
	for (const b of r.buffs) {
		const row = el('div', 'ca-row');
		const sel = el('select', 'ca-select');
		for (const preset of meta.buffs) {
			const opt = el('option', '', preset.label.replace('{v}', 'X'));
			opt.value = String(preset.sc);
			if (preset.sc === b.sc) opt.selected = true;
			sel.append(opt);
		}
		if (!meta.buffs.some(p => p.sc === b.sc)) {
			const opt = el('option', '', b.label || `SC ${b.sc}`);
			opt.value = String(b.sc);
			opt.selected = true;
			sel.append(opt);
		}
		const relabel = () => {
			const preset = meta.buffs.find(p => p.sc === b.sc);
			const base = preset ? preset.label.replace('{v}', String(b.val)) : (b.label || `SC ${b.sc}`);
			b.label = `${base.replace(/ por \d+ min$/, '')} por ${Math.max(1, Math.round(b.sec / 60))} min`;
		};
		sel.addEventListener('change', () => { b.sc = +sel.value; relabel(); });
		row.append(el('span', 'ca-buff-icon', '✦'), sel,
			field('valor', numberInput(b.val, v => { b.val = v; relabel(); }, { max: 1000, width: 60 })),
			field('min', numberInput(Math.round(b.sec / 60), v => { b.sec = Math.max(1, v) * 60; relabel(); }, { min: 1, max: 1440, width: 60 })),
			button('×', 'ca-x', () => { r.buffs = r.buffs.filter(x => x !== b); drawForm(); }, 'Remover'));
		buffs.append(row);
	}
	buffs.append(button('+ Buff', 'ca-btn tiny', () => {
		const p = meta.buffs[0] || { sc: 0, sec: 1800, val: 50, label: 'Efeito' };
		const b = { sc: p.sc, sec: p.sec, val: p.val, label: '' };
		const base = p.label.replace('{v}', String(p.val));
		b.label = `${base} por ${Math.round(p.sec / 60)} min`;
		r.buffs.push(b);
		drawForm();
	}, 'Adiciona um efeito temporário à recompensa'));
	box.append(buffs);
	}  // fim dos campos manuais

	// Ações
	const actions = $('.ca-form-actions');
	if (editing.idx >= 0) {
		const del = button('Excluir', 'ca-btn danger', () => {
			if (deleteArm) { clearTimeout(deleteArm); deleteArm = null; deleteEntry(); return; }
			del.textContent = 'Clique de novo para excluir';
			del.classList.add('armed');
			deleteArm = setTimeout(() => { deleteArm = null; del.textContent = 'Excluir'; del.classList.remove('armed'); }, 4000);
		});
		actions.append(del);
	} else if (!editing.fresh) {
		actions.append(button('Descartar rascunho', 'ca-btn danger', () => {
			drafts = drafts.filter(d => d.key !== editing.key);
			editing = null;
			drawAll();
		}));
	}
	actions.append(button('Duplicar', 'ca-btn', () => {
		editing = { key: `n${keySeq++}`, idx: -1, weight: editing.weight, hunt: clone(editing.hunt), fresh: true };
		drawAll();
		message('Cópia criada (ainda não salva).', 'ok');
	}), button('Salvar', 'ca-btn primary', saveEditing));
	drawBalance();
}

// ---------------------------------------------------------------------------
// Balanceamento
// ---------------------------------------------------------------------------
/** EXP que os abates da caçada DÃO (já com rate) e zeny pela fórmula. null se faltam dados. */
async function killValue(h) {
	if (h.type === 2) {
		if (!h.map) return null;
		const list = await fetchMapMobs(h.map);
		await fetchMobs(list.map(m => m.id));
		let w = 0, b = 0, j = 0, l = 0;
		for (const m of list) {
			const info = mobInfo.get(m.id);
			if (!info) continue;
			w += m.qty; b += info.bexp * m.qty; j += info.jexp * m.qty; l += info.lv * m.qty;
		}
		if (!w) return null;
		const n = h.objectives[0]?.goal || 0;
		return { base: b / w * n, job: j / w * n, zeny: l / w * n * meta.zenyMul };
	}
	await fetchMobs(h.objectives.map(o => o.id));
	let base = 0, job = 0, zeny = 0;
	for (const o of h.objectives) {
		const info = mobInfo.get(o.id);
		if (!info) return null;
		base += info.bexp * o.goal; job += info.jexp * o.goal; zeny += info.lv * o.goal * meta.zenyMul;
	}
	return { base, job, zeny };
}

async function suggestRewards() {
	if (!editing) return;
	const h = editing.hunt;
	try {
		const v = await killValue(h);
		if (!v) { message('Adicione objetivos (ou o mapa, na caçada de mapa) para sugerir.', 'error'); return; }
		const mult = (h.noDeath ? 1.5 : 1) * meta.expBonus / 100;
		h.rewards.base = storedExp(v.base * mult);
		h.rewards.job = storedExp(v.job * mult);
		h.rewards.zeny = Math.round(v.zeny * (h.noDeath ? 1.5 : 1));
		drawForm();
		message(`Sugerido: ${meta.expBonus}% da EXP dos abates${h.noDeath ? ' (+50% pelo desafio)' : ''}.`, 'ok');
	} catch (error) { message(error.message, 'error'); }
}

let balanceSeq = 0;
async function drawBalance() {
	const box = $('.ca-balance');
	if (!box) return;
	const token = ++balanceSeq;
	if (!editing) { box.replaceChildren(); return; }
	const h = editing.hunt;
	let v = null;
	try { v = await killValue(h); } catch (e) { v = null; }
	if (token !== balanceSeq) return;
	box.replaceChildren(el('div', 'ca-sub', 'Balanceamento'));
	const line = (k, val, cls = '') => { const r = el('div', 'ca-bal ' + cls); r.append(el('span', '', k), el('b', '', val)); box.append(r); };
	if (!v) { box.append(el('div', 'ca-hint', 'Sem dados ainda: adicione objetivos.')); return; }
	const killsFinal = Math.round(v.base);          // já com rate
	// automática: estimativa pelas regras (% de EXP e, no desafio, o bônus)
	const chBonus = rules?.chbonus ?? 50;
	const rewardFinal = h.autoReward
		? Math.round(killsFinal * meta.expBonus / 100 * (h.noDeath ? (100 + chBonus) / 100 : 1))
		: finalExp(h.rewards.base);   // gravado × quest rate
	line('Abates dão (EXP base)', fmt(killsFinal));
	line('Recompensa (EXP base)', fmt(rewardFinal));
	if (killsFinal > 0) line('Recompensa ÷ abates', `${Math.round(rewardFinal * 100 / killsFinal)}%`, rewardFinal > killsFinal * 2 ? 'warn' : '');
	if (meta.nextBase > 0) {
		line(`Caçada inteira no seu Nv ${meta.lv}`, `${((killsFinal + rewardFinal) * 100 / meta.nextBase).toFixed(1)}% do nível`);
	}
	box.append(el('div', 'ca-note', `Padrão do mod: ${meta.expBonus}% dos abates. O % do nível usa o seu personagem atual como referência.`));
}

// ---------------------------------------------------------------------------
// Salvar / excluir
// ---------------------------------------------------------------------------
function validate(h) {
	if (!h.map) return 'Escolha o mapa da caçada.';
	if (h.type === 1 && !h.objectives.length) return 'Adicione pelo menos um monstro.';
	if (h.objectives.some(o => !(o.goal > 0))) return 'Toda quantidade precisa ser maior que zero.';
	if (h.maxLv && h.minLv > h.maxLv) return 'O nível mínimo está acima do máximo.';
	return '';
}

async function saveEditing() {
	if (!editing) return;
	const h = editing.hunt;
	const why = validate(h);
	if (why) { message(why, 'error'); return; }
	const rec = serializeHunt(h);
	if (rec.length > MAX_RECORD) {
		message(`Caçada grande demais para o servidor (${rec.length}/${MAX_RECORD} caracteres). Tire um objetivo, item ou buff.`, 'error');
		return;
	}
	message('Salvando...');
	try {
		const p = await request('adm_save', `${editing.idx} ${editing.weight} ${rec}`);
		const wasDraft = editing.idx < 0 && !editing.fresh;
		if (wasDraft) drafts = drafts.filter(d => d.key !== editing.key);
		const idx = +p[0];
		await loadList();
		const saved = catalog.find(e => e.idx === idx);
		if (saved) editing = { key: saved.key, idx: saved.idx, weight: saved.weight, hunt: clone(saved.hunt) };
		drawAll();
		message('Caçada salva no catálogo. Ela entra nos próximos sorteios de quadro.', 'ok');
		CacadasAdmin.onCatalogChange?.();
	} catch (error) { message(error.message, 'error'); }
}

async function deleteEntry() {
	if (!editing || editing.idx < 0) return;
	try {
		await request('adm_del', String(editing.idx));
		editing = null;
		await reloadList();
		message('Caçada excluída do catálogo.', 'ok');
		CacadasAdmin.onCatalogChange?.();
	} catch (error) { message(error.message, 'error'); }
}


// ---------------------------------------------------------------------------
// Aba "Regras das automáticas": dificuldade, recompensas e itens por faixa.
// Tudo grava em globais do NPC e vale ao vivo (próximos quadros sorteados).
// ---------------------------------------------------------------------------
const RULE_KEYS = ['below', 'above', 'exp', 'zeny', 'c1a', 'c1b', 'c2a', 'c2b', 'c3a', 'c3b', 'psingle', 'pmap', 'ch', 'itn',
	'board', 'maxact', 'rr', 'cat', 'period'];
const PERIODS = [1, 2, 3, 4, 6, 8, 12, 24];

async function loadRules() {
	const p = await request('adm_rules');
	rules = {};
	RULE_KEYS.slice(0, 14).forEach((k, i) => { rules[k] = +p[i] || 0; });
	// depois da tabela de itens (campo 16): quadro|ativas|trocas|%catálogo|período|rodada própria
	['board', 'maxact', 'rr', 'cat', 'period'].forEach((k, i) => { rules[k] = +p[17 + i] || 0; });
	if (!PERIODS.includes(rules.period)) rules.period = 24;
	rules.custom = p[14] === '1';
	rules.customItems = p[15] === '1';
	// desafio e buffs aleatórios (campos 23..28)
	rules.chbonus = +p[23] || 0;
	rules.chsc = +p[24] || 0;
	rules.chsec = +p[25] || 1800;
	rules.chval = +p[26] || 0;
	rules.bfpct = +p[27] || 0;
	rules.bflist = (p[28] || '').split(',').filter(Boolean).map(t => {
		const [sc, sec, val, w] = t.split(':').map(Number);
		return { sc, sec: sec || 1800, val: val || 0, w: Number.isFinite(w) ? w : 1 };
	}).filter(b => b.sc > 0);
	// itens extras do desafio (campos 29..30)
	rules.chitn = +p[29] || 0;
	// semanal, fragmentos e atualização por nível (31..38) + itens da semanal (39)
	KV_KEYS.forEach((k, i) => { rules[k] = +p[31 + i] || 0; });
	KV_MVP.forEach((k, i) => { rules[k] = +p[40 + i] || 0; });
	rules.reset_hour = +p[44] || 0;  // hora da virada (relógio do servidor)
	rules.srvTime = p[45] || '';     // hora atual do servidor
	rules.itn_min = +p[46] || 0;     // itens por caçada: mínimo
	rules.party_kills = p[47] === undefined ? 1 : +p[47];  // abates do grupo contam
	rules.wk_rr = p[48] === undefined ? 2 : +p[48];  // trocas das semanais por semana
	rules.mvp_hp = +p[49] || 100;  // HP do MVP invocado pela caçada, %
	// caixa extra das caçadas com chefe MVP: item (0 = sem) e faixa diária/semanal
	rules.mvpbox = (p[50] && p[50] !== '-' ? p[50] : '').split(',').filter(Boolean).map(t => {
		const [id, qty, w] = t.split(':').map(Number);
		return { id, qty: qty || 1, w: w === undefined ? 1 : w };
	});
	rules.d_box_min = p[51] === undefined ? 1 : +p[51] || 0;
	rules.d_box_max = p[52] === undefined ? 3 : +p[52] || 0;
	rules.wk_box_min = p[53] === undefined ? 1 : +p[53] || 0;
	rules.wk_box_max = p[54] === undefined ? 3 : +p[54] || 0;
	// variedade do sorteio (#193/#194) e semanal com vários MVPs (#195)
	const kv = (i, d) => (p[i] === undefined || p[i] === '' ? d : +p[i] || 0);
	rules.min_maps = kv(55, 0);
	rules.hist_maps = kv(56, 30);
	rules.hist_mvps = kv(57, 20);
	rules.hist_w = kv(58, 15);
	[60, 30, 10, 0, 0].forEach((d, k) => { rules[`wk_mvpx${k + 1}`] = kv(59 + k, d); });
	rules.wk_mvpx_hp = kv(64, 70);
	rules.wk_mvpx_box = kv(65, 100);
	// listas de itens da semanal: "índice#alvos=itens~..." (alvos: -1 todas, família, 100000+classe)
	rules.wi = (p[39] || '').split('~').filter(Boolean).map(t => {
		const [head, items = '', cnt = ''] = t.split('=');
		const [idx, tg = ''] = head.split('#');
		// sorteio próprio da lista ("min-max"); null = entra no sorteio geral
		const [c1, c2] = cnt.split('-').map(Number);
		return {
			idx: +idx,
			own: cnt ? { min: c1 || 0, max: Number.isFinite(c2) ? c2 : (c1 || 0) } : null,
			targets: tg.split(',').filter(x => x !== '').map(Number),
			items: items.split(',').filter(Boolean).map(x => {
				const [id, qty, w] = x.split(':').map(Number);
				return { id, qty: qty || 1, w: Number.isFinite(w) ? w : 1 };
			}).filter(it => it.id > 0)
		};
	});
	if (wiSel !== null && !rules.wi[wiSel]) wiSel = null;
	wiDirty = false;
	rules.chitems = (p[30] || '').split(',').filter(Boolean).map(t => {
		const [id, qty, w] = t.split(':').map(Number);
		return { id, qty: qty || 1, w: Number.isFinite(w) ? w : 1 };
	}).filter(it => it.id > 0);
	bands = (p[16] || '').split('~').filter(Boolean).map(t => {
		const [lv, items = ''] = t.split('=');
		return {
			lv: +lv || 9999,
			items: items.split(',').filter(Boolean).map(x => {
				const [id, qty, w] = x.split(':').map(Number);
				return { id, qty: qty || 1, w: Number.isFinite(w) ? w : 1 };
			}).filter(it => it.id > 0)
		};
	});
	if (bandSel >= bands.length) bandSel = bands.length - 1;
	if (bandSel < 0 && bands.length) bandSel = 0;
	rulesDirty = false;
	bandDirty = false;
}

function bandLabel(i) {
	const lo = i > 0 ? bands[i - 1].lv + 1 : 1;
	const hi = bands[i].lv;
	return hi >= 999 ? `Nv ${lo}+` : `Nv ${lo}–${hi}`;
}

function drawBands() {
	const list = $('.ca-bands');
	list.replaceChildren();
	if (!rules) { list.append(el('div', 'ca-hint', 'Carregando...')); return; }
	bands.forEach((b, i) => {
		const c = button('', 'ca-band' + (i === bandSel ? ' selected' : ''), () => {
			if (bandDirty && i !== bandSel) { message('Salve (ou descarte) a faixa atual antes de trocar.', 'error'); return; }
			bandSel = i;
			drawAll();
		});
		c.append(el('div', 'ca-band-title', `${bandLabel(i)} · ${b.items.length} item(ns)`));
		const icons = el('div', 'ca-band-icons');
		b.items.slice(0, 14).forEach(it => icons.append(itemIconImg(it.id, 'ca-icon')));
		c.append(icons);
		list.append(c);
	});
	if (!bands.length) list.append(el('div', 'ca-hint', 'Sem faixas: as caçadas não dão item.'));

}

function ruleInput(key, opts) {
	return numberInput(rules[key], v => { rules[key] = v; rulesDirty = true; drawDirty(); }, opts);
}
/** Uma regra: nome (e dica) à esquerda, controle(s) à direita. */
function ruleRow(label, hint, ...controls) {
	const r = el('div', 'ca-rrow');
	const left = el('div', 'ca-rlabel');
	left.append(el('span', '', label));
	if (hint) left.append(el('small', '', hint));
	const right = el('div', 'ca-rctl');
	controls.forEach(x => right.append(typeof x === 'string' ? el('span', 'ca-runit', x) : x));
	r.append(left, right);
	return r;
}
/** Regra com muitos controles: eles descem para a linha de baixo do rótulo. */
function wideRow(r) { r.classList.add('wide'); return r; }
/** Um cartão de seção. */
function section(icon, title, desc) {
	const sec = el('div', 'ca-sec');
	const head = el('div', 'ca-sec-head');
	head.append(el('span', 'ca-sec-icon', icon), el('span', 'ca-sec-title', title));
	sec.append(head);
	if (desc) sec.append(el('div', 'ca-sec-desc', desc));
	return sec;
}
/** Seletor de buff (presets do servidor); 0 = nenhum se allowNone. */
function buffSelect(current, onChange, allowNone) {
	const sel = el('select', 'ca-select');
	if (allowNone) { const o = el('option', '', 'Nenhum'); o.value = '0'; sel.append(o); }
	for (const p of meta.buffs) {
		const o = el('option', '', p.label.replace('{v}', 'X'));
		o.value = String(p.sc);
		if (p.sc === current) o.selected = true;
		sel.append(o);
	}
	if (current && !meta.buffs.some(p => p.sc === current)) {
		const o = el('option', '', `SC ${current}`); o.value = String(current); o.selected = true; sel.append(o);
	}
	if (!current && allowNone) sel.value = '0';
	sel.addEventListener('change', () => onChange(+sel.value));
	return sel;
}
/** Editor dos itens da faixa selecionada (coluna das faixas). */
function drawBandEditor() {
	const box = $('.ca-band-edit');
	if (!box) return;
	box.replaceChildren();
	if (!rules) return;
	// Itens da faixa selecionada
	if (bandSel >= 0 && bands[bandSel]) {
		const bd = bands[bandSel];
		const s6 = section('▣', `Itens da faixa ${bandLabel(bandSel)}`, 'Busque itens na coluna da esquerda e use "+ Recompensa". Peso = chance relativa.');
		s6.append(ruleRow('Faixa vai até o nível', '9999 = sem limite', numberInput(bd.lv, v => { bd.lv = v; bandDirty = true; }, { min: 1, max: 9999, width: 72 })));
		const total = bd.items.reduce((t, it) => t + Math.max(0, it.w), 0);
		const rows = el('div', 'ca-rows');
		for (const it of bd.items) {
			const r = el('div', 'ca-row');
			const name = el('span', 'ca-r-name link', clientItem(it.id)?.name || `Item #${it.id}`);
			name.addEventListener('click', () => showPreview('item', it.id));
			r.append(itemIconImg(it.id, 'ca-icon'), name,
				field('qtd', numberInput(it.qty, v => { it.qty = v; bandDirty = true; }, { min: 1, max: 30000, width: 60 })),
				field('peso', numberInput(it.w, v => { it.w = v; bandDirty = true; drawBandEditor(); }, { max: 1000, width: 52 })),
				el('span', 'ca-pct', total ? `${Math.round(Math.max(0, it.w) * 100 / total)}%` : '—'),
				button('×', 'ca-x', () => { bd.items = bd.items.filter(x => x !== it); bandDirty = true; drawAll(); }, 'Remover'));
			ItemTooltip.attach(r.firstChild, it.id);
			rows.append(r);
		}
		if (!bd.items.length) rows.append(el('div', 'ca-hint', 'Sem itens nesta faixa.'));
		s6.append(rows);
		const ba = el('div', 'ca-pv-actions');
		if (bandDirty) ba.append(el('span', 'ca-dirty', 'Faixa alterada, não salva.'));
		const del = button('Excluir faixa', 'ca-btn danger', () => {
			if (bandDelArm) { clearTimeout(bandDelArm); bandDelArm = null; deleteBand(); return; }
			del.textContent = 'Clique de novo para excluir';
			del.classList.add('armed');
			bandDelArm = setTimeout(() => { bandDelArm = null; del.textContent = 'Excluir faixa'; del.classList.remove('armed'); }, 4000);
		});
		ba.append(del, button('Salvar faixa', 'ca-btn primary', saveBand));
		s6.append(ba);
		box.append(s6);
	}

}

function drawDirty() {
	const d = $('.ca-rules-dirty');
	if (d) d.textContent = rulesDirty ? 'Regras alteradas, não salvas.' : (rules?.custom ? 'Usando as regras do painel.' : 'Usando os padrões das Settings do mod.');
}

function drawRules() {
	const box = $('.ca-rules');
	const keepScroll = box.scrollTop;
	box.replaceChildren();
	const actions = $('.ca-rules-actions');
	actions.replaceChildren();
	if (!rules) { box.append(el('div', 'ca-hint', 'Carregando as regras...')); return; }
	const num = (key, max, min = 0) => ruleInput(key, { min, max, width: 72 });
	const dirty = () => { rulesDirty = true; drawDirty(); };

	// Rodada
	const s0 = section('⟳', 'Rodada do quadro', 'Quantas caçadas aparecem e de quanto em quanto tempo o quadro renova.');
	const per = el('select', 'ca-select');
	for (const h of PERIODS) {
		const o = el('option', '', h === 24 ? '24 h (meia-noite)' : `${h} h`);
		o.value = String(h);
		if (h === rules.period) o.selected = true;
		per.append(o);
	}
	per.addEventListener('change', () => { rules.period = +per.value; dirty(); });
	s0.append(
		ruleRow('Caçadas no quadro', 'por rodada', num('board', 10, 1)),
		ruleRow('Renovar a cada', 'de quanto em quanto tempo, a partir da hora da virada', per),
		ruleRow('Hora da virada', `relógio do SERVIDOR${rules.srvTime ? ` (agora lá são ${rules.srvTime})` : ''} · vale também para a semanal (segunda)`, (() => {
			const hs = el('select', 'ca-select hour');
			for (let h = 0; h < 24; h++) {
				const o = el('option', '', `${String(h).padStart(2, '0')}:00`);
				o.value = String(h);
				if (h === rules.reset_hour) o.selected = true;
				hs.append(o);
			}
			hs.addEventListener('change', () => { rules.reset_hour = +hs.value; dirty(); });
			return hs;
		})()),
		ruleRow('Trocas', 'por rodada', num('rr', 50)),
		ruleRow('Ativas ao mesmo tempo', 'baixar não tira as em andamento', num('maxact', 50, 1)),
		ruleRow('Vagas do catálogo', 'o resto é gerado automaticamente', num('cat', 100), '%'),
		ruleRow('Abates do grupo contam', 'abates de quem está no seu grupo e no mesmo mapa (inclui companheiros) contam para você', (() => {
			const sel = el('select', 'ca-select hour');
			for (const [v, t] of [[1, 'Sim'], [0, 'Não']]) { const o = el('option', '', t); o.value = String(v); if (v === (rules.party_kills ? 1 : 0)) o.selected = true; sel.append(o); }
			sel.addEventListener('change', () => { rules.party_kills = +sel.value; dirty(); });
			return sel;
		})()),
		ruleRow('Atualizar ao subir de nível', 'troca as que sobram no quadro após subir N níveis (0 = não)', num('lvup', 100), 'níveis'));
	box.append(s0);

	// Dificuldade
	const s1 = section('⚔', 'Dificuldade', 'Quais monstros entram e quantos abates cada tipo de caçada pede.');
	s1.append(
		ruleRow('Monstros abaixo do seu nível', 'até N níveis', num('below', 100)),
		ruleRow('Monstros acima do seu nível', 'até N níveis', num('above', 100)),
		ruleRow('Um monstro', 'abates', num('c1a', 9999, 1), '–', num('c1b', 9999, 1)),
		ruleRow('Mista', 'abates de cada monstro', num('c2a', 9999, 1), '–', num('c2b', 9999, 1)),
		ruleRow('Qualquer do mapa', 'abates', num('c3a', 99999, 1), '–', num('c3b', 99999, 1)),
		ruleRow('Caçadas de um monstro', 'do total sorteado', num('psingle', 100), '%'),
		ruleRow('Caçadas de mapa', `mista = o resto (${Math.max(0, 100 - rules.psingle - rules.pmap)}%)`, num('pmap', 100), '%'));
	box.append(s1);

	// Recompensas
	const s2 = section('✦', 'Recompensas', 'EXP 50 = a entrega dá metade da EXP que os abates da caçada já deram.');
	s2.append(
		ruleRow('EXP', '% da EXP que os abates dão', num('exp', 1000), '%'),
		ruleRow('Zeny por abate', '× nível do monstro', num('zeny', 100000)),
		ruleRow('Itens por caçada', 'mínimo – máximo, sorteado em cada caçada (da faixa de nível)', num('itn_min', 5), '–', num('itn', 5)));
	box.append(s2);

	// Desafio
	const s3 = section('☠', 'Desafio sem morrer', 'Se o jogador morrer no mapa da caçada, ela falha (as semanais não falham). Em troca, recompensa maior e um buff.');
	s3.append(
		ruleRow('Chance de vir desafio', 'em cada caçada sorteada', num('ch', 100), '%'),
		ruleRow('Recompensa a mais', 'EXP e zeny', num('chbonus', 1000), '%'),
		ruleRow('Buff do desafio', '', buffSelect(rules.chsc, v => { rules.chsc = v; dirty(); drawRules(); }, true)));
	if (rules.chsc) {
		s3.append(ruleRow('Valor e duração', '',
			numberInput(rules.chval, v => { rules.chval = v; dirty(); }, { max: 1000, width: 64 }),
			numberInput(Math.round(rules.chsec / 60), v => { rules.chsec = Math.max(1, v) * 60; dirty(); }, { min: 1, max: 1440, width: 64 }), 'min'));
	}
	s3.append(ruleRow('Itens extras sorteados', 'da lista abaixo, sem repetir', num('chitn', 5)));
	const chTotal = rules.chitems.reduce((t, it) => t + Math.max(0, it.w), 0);
	const chRows = el('div', 'ca-rows');
	for (const it of rules.chitems) {
		const r = el('div', 'ca-row');
		const name = el('span', 'ca-r-name link', clientItem(it.id)?.name || `Item #${it.id}`);
		name.addEventListener('click', () => showPreview('item', it.id));
		r.append(itemIconImg(it.id, 'ca-icon'), name,
			field('qtd', numberInput(it.qty, v => { it.qty = v; dirty(); }, { min: 1, max: 30000, width: 60 })),
			field('peso', numberInput(it.w, v => { it.w = v; dirty(); drawRules(); }, { max: 1000, width: 52 })),
			el('span', 'ca-pct', chTotal ? `${Math.round(Math.max(0, it.w) * 100 / chTotal)}%` : '—'),
			button('×', 'ca-x', () => { rules.chitems = rules.chitems.filter(x => x !== it); dirty(); drawRules(); }, 'Remover'));
		ItemTooltip.attach(r.firstChild, it.id);
		chRows.append(r);
	}
	if (!rules.chitems.length) chRows.append(el('div', 'ca-hint', 'Sem itens extras. Busque um item à esquerda e use "+ Extra do desafio".'));
	else if (!rules.chitn) chRows.append(el('div', 'ca-hint', 'Coloque "Itens extras sorteados" em 1 ou mais para valer.'));
	s3.append(chRows);
	box.append(s3);

	// Buffs aleatórios
	const s4 = section('✧', 'Buffs aleatórios', 'Chance de uma caçada sorteada vir com um buff extra da lista (sorteado pelo peso).');
	s4.append(ruleRow('Chance de vir com buff', 'em cada caçada sorteada', num('bfpct', 100), '%'));
	const totalW = rules.bflist.reduce((t, b) => t + Math.max(0, b.w), 0);
	const list = el('div', 'ca-rows');
	for (const b of rules.bflist) {
		const r = el('div', 'ca-row ca-buffrow');
		r.append(buffSelect(b.sc, v => { b.sc = v; dirty(); }, false),
			field('valor', numberInput(b.val, v => { b.val = v; dirty(); }, { max: 1000, width: 56 })),
			field('min', numberInput(Math.round(b.sec / 60), v => { b.sec = Math.max(1, v) * 60; dirty(); }, { min: 1, max: 1440, width: 56 })),
			field('peso', numberInput(b.w, v => { b.w = v; dirty(); drawRules(); }, { max: 1000, width: 52 })),
			el('span', 'ca-pct', totalW ? `${Math.round(Math.max(0, b.w) * 100 / totalW)}%` : '—'),
			button('×', 'ca-x', () => { rules.bflist = rules.bflist.filter(x => x !== b); dirty(); drawRules(); }, 'Remover'));
		list.append(r);
	}
	if (!rules.bflist.length) list.append(el('div', 'ca-hint', 'Lista vazia: nenhuma caçada vem com buff extra.'));
	list.append(button('+ Buff na lista', 'ca-btn tiny', () => {
		const p = meta.buffs[0];
		if (!p) { message('O servidor não mandou a lista de buffs.', 'error'); return; }
		rules.bflist.push({ sc: p.sc, sec: p.sec, val: p.val, w: 1 });
		dirty();
		drawRules();
	}));
	s4.append(list);
	box.append(s4);

	// Variedade do sorteio
	const sv = section('↻', 'Variedade do sorteio', 'Evita que o quadro mostre sempre os mesmos mapas e MVPs. Cada personagem guarda os últimos mapas e MVPs que apareceram para ele (diárias e semanais).');
	sv.append(
		ruleRow('Mapas mínimos no sorteio', 'se a faixa de nível tiver menos, ela alarga (10 níveis para baixo, 5 para cima, até 4 vezes). 0 = 2× o tamanho do quadro', num('min_maps', 200)),
		ruleRow('Histórico de mapas', 'quantos mapas recentes o personagem lembra (0 = desliga)', num('hist_maps', 60)),
		ruleRow('Peso de mapa repetido', 'chance de um mapa do histórico em relação a um novo (0 = só se não houver outro)', num('hist_w', 100), '%'),
		ruleRow('Histórico de MVPs', 'MVPs recentes ficam fora do sorteio enquanto houver outro (0 = desliga)', num('hist_mvps', 60)));
	box.append(sv);

	// Semanal
	const sw = section('★', 'Semanal', 'Caçadas maiores, 1 vez por semana por personagem (vira segunda 0h), com chefe final. Não ocupam as vagas das diárias.');
	sw.append(
		ruleRow('Caçadas por semana', '', num('wk_n', 5, 1)),
		ruleRow('Trocas das semanais', 'por semana, separadas das trocas do quadro do dia (vale para as de MVP)', num('wk_rr', 50)),
		ruleRow('Abates', 'em relação às diárias', num('wk_cnt', 5000, 10), '%'),
		ruleRow('Recompensa (EXP e zeny)', 'em relação às diárias', num('wk_mult', 10000), '%'),
		ruleRow('Itens por semanal', 'sorteados das listas da semanal', num('wk_itn', 5)),
		ruleRow('Listas de itens da semanal', `${rules.wi.length} lista(s) · por classe`, button('Configurar…', 'ca-btn tiny primary', openWiDialog, 'Abre o editor das listas de itens da semanal')),
		ruleRow('HP do campeão', 'em relação ao monstro normal', num('wk_hp', 100000, 100), '%'),
		ruleRow('HP do MVP', 'do MVP que a caçada invoca, em relação ao normal (100 = o do jogo)', num('mvp_hp', 100000, 100), '%'),
		ruleRow('Vagas do catálogo semanal', 'o resto é gerado', num('wk_cat', 100), '%'),
		ruleRow('Fragmentos por card', 'troca na aba Fragmentos da janela', num('frag_need', 100, 1)),
		ruleRow('Semanais de MVP', 'vagas na seção de MVP (catálogo semanal com chefe MVP)', num('wk_mvp_n', 5)),
		ruleRow('Chance de cada semanal de MVP', 'por vaga, a cada semana', num('wk_mvp_pct', 100), '%'),
		ruleRow('Caixas por semanal de MVP', 'mínimo – máximo, sorteadas em cada semanal de MVP (a lista fica em "MVP no quadro do dia")', num('wk_box_min', 100), '–', num('wk_box_max', 100)),
		wideRow(ruleRow('Vários MVPs juntos', 'peso de cada semanal de MVP gerada vir com 1, 2, 3, 4 ou 5 MVPs (0 = nunca)',
			...[1, 2, 3, 4, 5].flatMap(q => [`${q} MVP${q > 1 ? 's' : ''}:`, num(`wk_mvpx${q}`, 1000)]))),
		ruleRow('HP de cada MVP no grupo', 'com 2 ou mais MVPs, sobre o "HP do MVP"', num('wk_mvpx_hp', 100, 10), '%'),
		ruleRow('Caixas por MVP a mais', 'cada MVP extra rende este % das caixas sorteadas', num('wk_mvpx_box', 1000), '%'));
	box.append(sw);

	// MVP no quadro do dia
	const sm = section('♛', 'MVP no quadro do dia', 'Seção separada no Quadro do dia, com caçadas do catálogo DIÁRIO que têm um MVP como chefe final (dão fragmentos dele).');
	sm.append(
		ruleRow('Caçadas de MVP', 'vagas na seção, por rodada', num('d_mvp_n', 5)),
		ruleRow('Chance de cada uma', 'por vaga, a cada rodada', num('d_mvp_pct', 100), '%'),
		ruleRow('Caixas por caçada de MVP', 'mínimo – máximo, sorteadas da lista abaixo em cada caçada de MVP do dia', num('d_box_min', 100), '–', num('d_box_max', 100)));
	// Lista das caixas (vale para as diárias e as semanais com chefe MVP)
	sm.append(el('div', 'ca-note', 'Caixas das caçadas de MVP (diárias e semanais): cada caixa sorteada sai desta lista pelo peso, podendo repetir.'));
	const bxTotal = rules.mvpbox.reduce((t, it) => t + Math.max(0, it.w), 0);
	const bxRows = el('div', 'ca-rows');
	for (const it of rules.mvpbox) {
		const r = el('div', 'ca-row');
		const name = el('span', 'ca-r-name link', clientItem(it.id)?.name || `Item #${it.id}`);
		name.addEventListener('click', () => showPreview('item', it.id));
		r.append(itemIconImg(it.id, 'ca-icon'), name,
			field('qtd', numberInput(it.qty, v => { it.qty = v; dirty(); }, { min: 1, max: 30000, width: 60 })),
			field('peso', numberInput(it.w, v => { it.w = v; dirty(); drawRules(); }, { max: 1000, width: 52 })),
			el('span', 'ca-pct', bxTotal ? `${Math.round(Math.max(0, it.w) * 100 / bxTotal)}%` : '—'),
			button('×', 'ca-x', () => { rules.mvpbox = rules.mvpbox.filter(x => x !== it); dirty(); drawRules(); }, 'Remover'));
		ItemTooltip.attach(r.firstChild, it.id);
		bxRows.append(r);
	}
	if (!rules.mvpbox.length) bxRows.append(el('div', 'ca-hint', 'Sem caixas: as caçadas de MVP não dão caixa. Busque um item à esquerda e use "+ Caixa de MVP".'));
	sm.append(bxRows);
	box.append(sm);

	// Prévia
	const s5 = section('◎', 'Prévia', 'Sorteia 20 caçadas com as regras SALVAS e mostra as médias.');
	const row = el('div', 'ca-sim-row');
	if (!simLevel) simLevel = meta.lv;
	row.append(el('span', '', 'Nível'), numberInput(simLevel, v => { simLevel = v; }, { min: 1, max: 999, width: 64 }),
		button('Simular', 'ca-btn tiny', runSim));
	s5.append(row);
	if (sim) {
		const line = (k, v) => { const r = el('div', 'ca-bal'); r.append(el('span', '', k), el('b', '', v)); s5.append(r); };
		if (!sim.n) s5.append(el('div', 'ca-hint', 'Nenhuma caçada possível nesse nível.'));
		else {
			line('Abates por caçada', fmt(sim.kills));
			let expText = fmt(sim.base);
			if (sim.level === meta.lv && meta.nextBase > 0) expText += ` (${(sim.base * 100 / meta.nextBase).toFixed(1)}% do seu nível)`;
			line('EXP base recebida (média)', expText);
			line('EXP base (menor – maior)', `${fmt(sim.mn)} – ${fmt(sim.mx)}`);
			line('EXP de classe (média)', fmt(sim.job));
			line('Zeny (média)', `${fmt(sim.zeny)}z`);
		}
		s5.append(el('div', 'ca-note', sim.level === meta.lv ? 'O % usa o seu personagem atual e não conta a EXP dos próprios abates.' : 'O % do nível só aparece no nível do seu personagem atual.'));
	}
	box.append(s5);

	const reset = button('Restaurar padrão', 'ca-btn danger', () => {
		if (resetArm) { clearTimeout(resetArm); resetArm = null; resetRules(); return; }
		reset.textContent = 'Clique de novo para restaurar';
		reset.classList.add('armed');
		resetArm = setTimeout(() => { resetArm = null; reset.textContent = 'Restaurar padrão'; reset.classList.remove('armed'); }, 4000);
	}, 'Volta às Settings do mod, à tabela de itens padrão e sem buffs extras');
	actions.append(el('span', 'ca-dirty ca-rules-dirty'), reset, button('Salvar regras', 'ca-btn primary', saveRules));
	drawDirty();
	box.scrollTop = keepScroll;
}

async function saveRules() {
	if (rules.c1a > rules.c1b || rules.c2a > rules.c2b || rules.c3a > rules.c3b) { message('Em cada quantidade, o mínimo precisa ser ≤ o máximo.', 'error'); return; }
	if (rules.itn_min > rules.itn) { message('Itens por caçada: o mínimo precisa ser ≤ o máximo.', 'error'); return; }
	if (rules.d_box_min > rules.d_box_max || rules.wk_box_min > rules.wk_box_max) { message('Caixas de MVP: o mínimo precisa ser ≤ o máximo.', 'error'); return; }
	if (rules.psingle + rules.pmap > 100) { message('% de um monstro + % de mapa não pode passar de 100.', 'error'); return; }
	try {
		await request('adm_rules_set', RULE_KEYS.map(k => rules[k] | 0).join(' '));
		const list = rules.bflist.filter(b => b.sc > 0 && b.w > 0)
			.map(b => `${b.sc | 0}:${Math.max(1, b.sec | 0)}:${b.val | 0}:${b.w | 0}`).join(',');
		if (list.length > 180) { message('Lista de buffs grande demais. Tire alguns.', 'error'); return; }
		const chit = rules.chitems.map(it => `${it.id | 0}:${Math.max(1, it.qty | 0)}:${Math.max(0, it.w | 0)}`).join(',');
		if (chit.length > 150) { message('Itens extras do desafio demais. Tire alguns.', 'error'); return; }
		const mbx = rules.mvpbox.map(it => `${it.id | 0}:${Math.max(1, it.qty | 0)}:${Math.max(0, it.w | 0)}`).join(',');
		if (mbx.length > 180) { message('Caixas de MVP demais. Tire algumas.', 'error'); return; }
		await request('adm_buffs_set', `${rules.chbonus | 0} ${rules.chsc | 0} ${Math.max(1, rules.chsec | 0)} ${rules.chval | 0} ${rules.bfpct | 0} ${list || '-'} ${rules.chitn | 0} ${chit || '-'}`);
		for (const k of [...KV_KEYS, ...KV_MVP, 'reset_hour', 'itn_min', 'party_kills', 'wk_rr', 'mvp_hp', 'd_box_min', 'd_box_max', 'wk_box_min', 'wk_box_max',
			'min_maps', 'hist_maps', 'hist_mvps', 'hist_w', 'wk_mvpx1', 'wk_mvpx2', 'wk_mvpx3', 'wk_mvpx4', 'wk_mvpx5', 'wk_mvpx_hp', 'wk_mvpx_box']) await request('adm_kv_set', `${k} ${rules[k] | 0}`);
		await request('adm_mvpbox_set', mbx || '-');
		await loadRules();
		sim = null;
		drawAll();
		message('Regras salvas. Valem para os próximos quadros sorteados (use @cacadasreset para ver agora).', 'ok');
	} catch (error) { message(error.message, 'error'); }
}

async function resetRules() {
	try {
		await request('adm_rules_reset');
		await loadRules();
		sim = null;
		drawAll();
		message('Regras e tabela de itens voltaram ao padrão das Settings do mod.', 'ok');
	} catch (error) { message(error.message, 'error'); }
}

async function saveBand() {
	const b = bands[bandSel];
	if (!b) return;
	const items = b.items.map(it => `${it.id | 0}:${Math.max(1, it.qty | 0)}:${Math.max(0, it.w | 0)}`).join(',');
	if (items.length > 180) { message(`Itens demais nesta faixa (${items.length}/180 caracteres). Tire alguns ou divida a faixa.`, 'error'); return; }
	try {
		await request('adm_band_set', `${bandSel} ${b.lv | 0} ${items || '-'}`);
		const lv = b.lv;
		await loadRules();
		bandSel = Math.max(0, bands.findIndex(x => x.lv === lv));
		drawAll();
		message('Faixa salva.', 'ok');
	} catch (error) { message(error.message, 'error'); }
}

async function deleteBand() {
	if (bandSel < 0 || !bands[bandSel]) return;
	if (bands[bandSel].fresh) {  // faixa nova que ainda não foi salva: só existe aqui
		bands.splice(bandSel, 1);
		bandSel = Math.min(bandSel, bands.length - 1);
		bandDirty = false;
		drawAll();
		return;
	}
	try {
		await request('adm_band_del', String(bandSel));
		await loadRules();
		bandSel = Math.min(bandSel, bands.length - 1);
		drawAll();
		message('Faixa excluída.', 'ok');
	} catch (error) { message(error.message, 'error'); }
}

function newBand() {
	if (bandDirty) { message('Salve (ou descarte) a faixa atual antes de criar outra.', 'error'); return; }
	const last = bands[bands.length - 1];
	const lv = last ? (last.lv >= 9999 ? 9999 : last.lv + 30) : 9999;
	bands.push({ lv, items: [], fresh: true });
	bandSel = bands.length - 1;
	bandDirty = true;
	drawAll();
	message('Faixa nova: ajuste o nível, adicione itens pela busca e clique em Salvar faixa.', 'ok');
}

function addChallengeItem(id, qty) {
	if (!rules) return;
	const existing = rules.chitems.find(i => i.id === id);
	if (existing) existing.qty = qty; else rules.chitems.push({ id, qty, w: 1 });
	if (!rules.chitn) rules.chitn = 1;
	rulesDirty = true;
	drawRules();
	message(`${clientItem(id)?.name || `Item #${id}`} nos extras do desafio (clique em Salvar regras).`, 'ok');
}

function addMvpBox(id, qty) {
	if (!rules) return;
	const existing = rules.mvpbox.find(i => i.id === id);
	if (existing) existing.qty = qty; else rules.mvpbox.push({ id, qty, w: 1 });
	rulesDirty = true;
	drawRules();
	message(`${clientItem(id)?.name || `Item #${id}`} nas caixas de MVP (clique em Salvar regras).`, 'ok');
}

/** "Arqueiro, Caçador, Mago +2" */
function targetsLabel(targets) {
	if (!targets.length) return 'Sem alvo (escolha para quem)';
	if (targets.includes(-1)) return 'Todas as classes';
	const names = targets.map(classListName);
	return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : names.join(', ');
}

function drawWiEditor(box) {
	box.replaceChildren();
	const w = rules.wi[wiSel];
	if (!w) { box.append(el('div', 'ca-empty', 'Escolha uma lista à esquerda ou crie uma com "+ Lista".')); return; }
	const sec = section('★', 'Itens da semanal', 'A lista vale para TODOS os alvos marcados. Família = a classe base e todas as evoluções; classe exata = só aquela (na 3ª, a vinda de transclasse conta igual). O personagem junta todas as listas que valem para ele.');

	// Para quem (seleção múltipla)
	const tg = new Set(w.targets);
	const toggle = key => {
		if (tg.has(key)) tg.delete(key); else tg.add(key);
		if (key === -1 && tg.has(-1)) { tg.clear(); tg.add(-1); }  // "todas" exclui o resto
		else tg.delete(-1);
		w.targets = [...tg];
		wiDirty = true;
		drawWiDialog();
	};
	sec.append(el('div', 'ca-sub', 'Para quem'));
	const picker = el('div', 'ca-picker');
	picker.append(button('Todas as classes', 'ca-chip all' + (tg.has(-1) ? ' on' : ''), () => toggle(-1)));
	for (const fam of FAMILIES) {
		const classes = CLASSES[fam.id] || [];
		const anyCls = classes.some(([id]) => tg.has(CLASS_KEY + id));
		const open = wiOpen.has(fam.id) || anyCls;
		const fr = el('div', 'ca-pick-fam');
		const tog = button(open ? '▾' : '▸', 'ca-famtog', () => { if (wiOpen.has(fam.id)) wiOpen.delete(fam.id); else wiOpen.add(fam.id); drawWiDialog(); },
			`Classes exatas de ${fam.name}`);
		if (!classes.length) tog.style.visibility = 'hidden';
		fr.append(tog, button(`${fam.name} (família)`, 'ca-chip' + (tg.has(fam.id) ? ' on' : ''), () => toggle(fam.id),
			`${fam.name} e todas as evoluções`));
		picker.append(fr);
		if (open) {
			const cl = el('div', 'ca-pick-cls');
			for (const [id, name] of classes) cl.append(button(name, 'ca-chip cls' + (tg.has(CLASS_KEY + id) ? ' on' : ''), () => toggle(CLASS_KEY + id)));
			picker.append(cl);
		}
	}
	sec.append(picker);

	// Itens
	sec.append(el('div', 'ca-sub', 'Itens'));
	const total = w.items.reduce((t, it) => t + Math.max(0, it.w), 0);
	const rows = el('div', 'ca-rows');
	for (const it of w.items) {
		const r = el('div', 'ca-row');
		const nm = el('span', 'ca-r-name link', clientItem(it.id)?.name || `Item #${it.id}`);
		nm.addEventListener('click', () => showPreview('item', it.id));
		r.append(itemIconImg(it.id, 'ca-icon'), nm,
			field('qtd', numberInput(it.qty, v => { it.qty = v; wiDirty = true; }, { min: 1, max: 30000, width: 60 })),
			field('peso', numberInput(it.w, v => { it.w = v; wiDirty = true; drawWiDialog(); }, { max: 1000, width: 52 })),
			el('span', 'ca-pct', total ? `${Math.round(Math.max(0, it.w) * 100 / total)}%` : '—'),
			button('×', 'ca-x', () => { w.items = w.items.filter(x => x !== it); wiDirty = true; drawWiDialog(); }, 'Remover'));
		ItemTooltip.attach(r.firstChild, it.id);
		rows.append(r);
	}
	if (!w.items.length) rows.append(el('div', 'ca-hint', 'Lista vazia. Busque um item à direita e clique para adicionar.'));
	sec.append(rows);

	// Sorteio: junto com as outras listas ou só desta lista (de X a Y itens)
	sec.append(el('div', 'ca-sub', 'Sorteio'));
	const sr = el('div', 'ca-row ca-wi-draw');
	const own = el('input');
	own.type = 'checkbox';
	own.checked = !!w.own;
	own.addEventListener('change', () => {
		w.own = own.checked ? { min: 1, max: 1 } : null;
		wiDirty = true;
		drawWiDialog();
	});
	const lab = el('label', 'ca-check');
	lab.append(own, el('span', '', 'Sortear só desta lista'));
	sr.append(lab);
	if (w.own) {
		sr.append(field('de', numberInput(w.own.min, v => { w.own.min = v; if (w.own.max < v) w.own.max = v; wiDirty = true; drawWiDialog(); }, { max: 10, width: 52 })),
			field('a', numberInput(w.own.max, v => { w.own.max = Math.max(v, w.own.min); wiDirty = true; drawWiDialog(); }, { max: 10, width: 52 })),
			el('span', 'ca-hint', w.own.min === w.own.max ? `sempre ${w.own.min} item(ns) desta lista` : `de ${w.own.min} a ${w.own.max} itens desta lista`));
	} else {
		sr.append(el('span', 'ca-hint', `entra no sorteio geral ("Itens por semanal" = ${rules.wk_itn})`));
	}
	sec.append(sr);

	const ba = el('div', 'ca-pv-actions');
	if (wiDirty) ba.append(el('span', 'ca-dirty', 'Lista alterada, não salva.'));
	const del = button(w.idx < 0 ? 'Descartar' : 'Excluir lista', 'ca-btn danger', async () => {
		if (w.idx < 0) { rules.wi.splice(wiSel, 1); wiSel = null; wiDirty = false; drawWiDialog(); return; }
		if (!del.classList.contains('armed')) {
			del.textContent = 'Clique de novo para excluir';
			del.classList.add('armed');
			setTimeout(() => { if (del.isConnected) { del.textContent = 'Excluir lista'; del.classList.remove('armed'); } }, 4000);
			return;
		}
		try {
			await request('adm_wi_del', String(w.idx));
			wiSel = null;
			await loadRules();
			drawWiDialog();
			message('Lista excluída.', 'ok');
		} catch (error) { message(error.message, 'error'); }
	});
	ba.append(del, button('Salvar lista', 'ca-btn primary', async () => {
		if (!w.targets.length) { message('Marque para quem a lista vale.', 'error'); return; }
		const txt = w.items.map(it => `${it.id | 0}:${Math.max(1, it.qty | 0)}:${Math.max(0, it.w | 0)}`).join(',');
		const tgt = w.targets.join(',');
		if (txt.length + tgt.length > 190) { message(`Lista grande demais (${txt.length + tgt.length}/190 caracteres). Divida em duas listas.`, 'error'); return; }
		try {
			const draw = w.own ? `${Math.max(0, w.own.min | 0)}-${Math.max(w.own.min | 0, w.own.max | 0)}` : '-';
			const p = await request('adm_wi_set', `${w.idx} ${tgt} ${txt || '-'} ${draw}`);
			const idx = +p[0];
			await loadRules();
			wiSel = rules.wi.findIndex(x => x.idx === idx);
			if (wiSel < 0) wiSel = null;
			drawWiDialog();
			drawAll();
			message('Lista da semanal salva.', 'ok');
		} catch (error) { message(error.message, 'error'); }
	}));
	sec.append(ba);
	box.append(sec);
}


// ---------------------------------------------------------------------------
// Diálogo "Itens da semanal": listas (esquerda), editor da lista (meio) e busca
// de itens (direita). Fica dentro do painel; fecha no × ou no Esc.
// ---------------------------------------------------------------------------
let wiQuery = '';
function openWiDialog() {
	if (!rules) return;
	let back = $('.ca-dlg-back');
	if (!back) {
		back = el('div', 'ca-dlg-back');
		const dlg = el('div', 'ca-dlg');
		const headDiv = el('div', 'ca-dlg-head');
		headDiv.append(el('span', 'ca-dlg-title', 'Itens da semanal por classe'),
			el('span', 'ca-dlg-sub', 'A semanal sorteia "Itens por semanal" juntando as listas que valem para o personagem; uma lista com sorteio próprio dá de X a Y itens só dela.'),
			button('×', 'ca-dlg-close', closeWiDialog, 'Fechar (Esc)'));
		const body = el('div', 'ca-dlg-body');
		const left = el('div', 'ca-dlg-col lists');
		const mid = el('div', 'ca-dlg-col edit');
		const right = el('div', 'ca-dlg-col search');
		right.append(el('div', 'ca-col-head', 'Buscar itens'));
		const q = el('input', 'ca-text ca-dlg-q');
		q.placeholder = 'Nome, ID ou IDs separados por vírgula';
		q.maxLength = 600;
		let timer = null;
		q.addEventListener('input', () => { wiQuery = q.value.trim(); clearTimeout(timer); timer = setTimeout(drawWiResults, 150); });
		right.append(UiTheme.search(q), el('div', 'ca-dlg-results'));
		body.append(left, mid, right);
		dlg.append(headDiv, body);
		back.append(dlg);
		back.addEventListener('mousedown', event => { if (event.target === back) closeWiDialog(); });
		$('#CacadasAdmin').append(back);
	}
	back.style.display = '';
	if (wiSel === null && rules.wi.length) wiSel = 0;
	drawWiDialog();
	drawWiResults();
}
function closeWiDialog() {
	if (wiDirty) {
		const b = $('.ca-dlg-close');
		if (b && !b.classList.contains('armed')) {
			b.classList.add('armed');
			b.title = 'Clique de novo para fechar sem salvar';
			message('Lista alterada e não salva. Clique no × de novo para fechar sem salvar.', 'error');
			setTimeout(() => { b.classList.remove('armed'); b.title = 'Fechar (Esc)'; }, 4000);
			return;
		}
		// descarta: volta ao que está no servidor
		wiDirty = false;
		loadRules().then(() => drawAll()).catch(() => {});
	}
	const back = $('.ca-dlg-back');
	if (back) back.style.display = 'none';
	message('');
	drawAll();
}
function wiDialogOpen() { const b = $('.ca-dlg-back'); return !!b && b.style.display !== 'none'; }

function drawWiDialog() {
	if (!wiDialogOpen()) return;
	// listas
	const left = $('.ca-dlg-col.lists');
	left.replaceChildren();
	const head = el('div', 'ca-col-head');
	head.append(el('span', '', `Listas (${rules.wi.length})`),
		button('+ Lista', 'ca-btn tiny primary', () => {
			if (wiDirty) { message('Salve (ou descarte) a lista atual antes de criar outra.', 'error'); return; }
			rules.wi.push({ idx: -1, targets: [], items: [], fresh: true });
			wiSel = rules.wi.length - 1;
			wiDirty = true;
			drawWiDialog();
		}, 'Nova lista: escolha para quem ela vale e adicione itens'));
	left.append(head);
	if (!rules.wi.length) left.append(el('div', 'ca-hint', 'Nenhuma lista. Sem listas, as semanais não dão item.'));
	rules.wi.forEach((w, i) => {
		const c = button('', 'ca-band wi' + (wiSel === i ? ' selected' : '') + (w.idx < 0 ? ' draft' : ''), () => {
			if (wiDirty && wiSel !== i) { message('Salve (ou descarte) a lista atual antes de trocar.', 'error'); return; }
			wiSel = i;
			drawWiDialog();
		});
		c.append(el('div', 'ca-band-title', targetsLabel(w.targets)), el('div', 'ca-cat-sub', `${w.items.length} item(ns)${w.own ? ` · sorteia ${w.own.min === w.own.max ? w.own.min : `${w.own.min}–${w.own.max}`}` : ''}${w.idx < 0 ? ' · não salva' : ''}`));
		if (w.items.length) {
			const icons = el('div', 'ca-band-icons');
			w.items.slice(0, 12).forEach(it => icons.append(itemIconImg(it.id, 'ca-icon')));
			c.append(icons);
		}
		left.append(c);
	});
	// editor
	drawWiEditor($('.ca-dlg-col.edit'));
}

function drawWiResults() {
	const box = $('.ca-dlg-results');
	if (!box) return;
	box.replaceChildren();
	if (!wiQuery) { box.append(el('div', 'ca-hint', 'Digite para buscar. Clique num item para pôr na lista aberta.')); return; }
	const out = searchItems(wiQuery, 80);
	if (!out.length) { box.append(el('div', 'ca-hint', 'Nenhum item encontrado.')); return; }
	for (const it of out) {
		const row = button('', 'ca-result', () => {
			const w = rules.wi[wiSel];
			if (!w) { message('Escolha ou crie uma lista primeiro.', 'error'); return; }
			const ex = w.items.find(x => x.id === it.id);
			if (ex) ex.qty += 1; else w.items.push({ id: it.id, qty: 1, w: 1 });
			wiDirty = true;
			drawWiDialog();
			message(`${it.name} na lista (clique em Salvar lista).`, 'ok');
		});
		row.append(itemIconImg(it.id, 'ca-icon'), el('span', 'ca-r-name', it.name || `Item #${it.id}`), el('small', '', `#${it.id}`));
		ItemTooltip.attach(row, it.id);
		row.addEventListener('contextmenu', event => showItemInfo(it.id, event));
		box.append(row);
	}
}

function addBandItem(id, qty) {
	if (bandSel < 0 || !bands[bandSel]) { message('Escolha (ou crie) uma faixa de nível primeiro.', 'error'); return; }
	const b = bands[bandSel];
	const existing = b.items.find(i => i.id === id);
	if (existing) existing.qty = qty; else b.items.push({ id, qty, w: 1 });
	bandDirty = true;
	drawAll();
	message(`${clientItem(id)?.name || `Item #${id}`} na faixa ${bandLabel(bandSel)} (não esqueça de salvar).`, 'ok');
}

async function runSim() {
	if (rulesDirty) { message('Salve as regras antes de simular (a simulação usa as regras salvas).', 'error'); return; }
	message('Simulando...');
	try {
		const p = await request('adm_sim', String(simLevel || meta.lv), 20000);
		sim = { level: simLevel || meta.lv, n: +p[0], kills: +p[1], base: +p[2], job: +p[3], zeny: +p[4], mn: +p[5], mx: +p[6] };
		drawRules();
		message('');
	} catch (error) { message(error.message, 'error'); }
}


// ---------------------------------------------------------------------------
// Comandos rápidos (no SEU personagem): novo quadro, trocas, teste de entrega.
// ---------------------------------------------------------------------------
const CMDS = [
	{ id: 'reset', label: 'Novo quadro', title: 'Sorteia um quadro novo agora (como @cacadasreset)' },
	{ id: 'resetd', label: 'Novo quadro ☠', title: 'Quadro novo com todas as caçadas como desafio sem morrer (como @cacadasreset desafio)' },
	{ id: 'week', label: 'Nova semana', title: 'Sorteia as semanais de novo agora (no seu personagem)' },
	{ id: 'rerolls', label: 'Zerar trocas', title: 'Devolve as trocas desta rodada' },
	{ id: 'complete', label: 'Completar ativas', title: 'TESTE: completa o progresso das caçadas ativas para testar a entrega' },
	{ id: 'clearact', label: 'Limpar ativas', title: 'Remove todas as caçadas ativas (sem recompensa)', danger: true }
];
let cmdArm = null;
function drawCommands() {
	const bar = $('.ca-cmds');
	if (!bar) return;
	bar.replaceChildren();
	for (const c of CMDS) {
		const b = button(c.label, 'ca-btn tiny' + (c.danger ? ' danger' : ''), async () => {
			if (c.danger) {
				if (cmdArm?.id !== c.id) {
					clearTimeout(cmdArm?.timer);
					b.textContent = 'Clique de novo';
					b.classList.add('armed');
					cmdArm = { id: c.id, timer: setTimeout(() => { cmdArm = null; drawCommands(); }, 4000) };
					return;
				}
				clearTimeout(cmdArm.timer);
				cmdArm = null;
			}
			try {
				const p = await request('adm_cmd', c.id);
				message(p[0] || 'Feito.', 'ok');
				await loadAutos();
				drawAll();
				CacadasAdmin.onCatalogChange?.();
			} catch (error) { message(error.message, 'error'); }
			drawCommands();
		}, c.title);
		bar.append(b);
	}
}

function clearPreview() {
	preview = null;
	setSprite(0);
	const stage = $('.ca-stage');
	if (stage) stage.dataset.kind = '';
	$('.ca-art')?.replaceChildren();
	$('.ca-pv-body')?.replaceChildren();
	const t = $('.ca-pv-title');
	if (t) t.textContent = mode === 'rules' ? 'Selecione um item na busca.' : 'Selecione um monstro, item ou mapa na busca.';
}

async function setMode(m) {
	if (m === mode) return;
	if (m === 'rules') catalogSearchTab = searchTab;
	mode = m;
	searchTab = m === 'rules' ? 'item' : catalogSearchTab;
	$('.ca-search').value = '';
	$('.ca-col-search .ca-col-head').textContent = m === 'rules' ? 'Buscar itens' : 'Busca';
	clearPreview();
	drawSearch();
	$('#CacadasAdmin').dataset.mode = m;
	root().querySelectorAll('.ca-mode').forEach(b => b.classList.toggle('selected', b.dataset.mode === m));
	$('.ca-mode-hint').textContent = m === 'rules'
		? 'Como o servidor sorteia as caçadas automáticas do quadro: dificuldade, EXP, zeny e itens.'
		: m === 'mvp' ? 'Respawn dos MVPs com relógio persistente: reiniciar o servidor não mata nem ressuscita ninguém.'
		: 'Caçadas feitas à mão: entram no quadro junto com as automáticas.';
	if (m === 'mvp') { drawAll(); await loadMr(); }
	if (m === 'rules' && !rules) {
		drawAll();
		try { await loadRules(); } catch (error) { message(error.message, 'error'); }
	}
	drawAll();
}

// ---------------------------------------------------------------------------
// Respawn de MVPs (npc/cacadas_mvp.txt): relógio persistente por spawn
// ---------------------------------------------------------------------------
let mr = null;          // { offset, mul, off, ann, boot, rows: [...] }
let mrFilter = '';
let mrState = 'all';    // all | alive | dead | off
let mrClock = null;
let mrArm = null;       // confirmação no próprio botão
async function loadMr() {
	try {
		const p = await request('adm_mr', '', 12000);
		// p = [agora, linhas, mul, relógio desligado, anunciar, boot]
		const rows = (p[1] || '').split('~').filter(Boolean).map(t => {
			const f = t.split(':');
			return {
				i: +f[0], mob: +f[1], map: f[2], st: +f[3], next: +f[4], death: +f[5], kills: +f[6], killer: f[7] || '', born: +f[8],
				x: +f[9], y: +f[10], xs: +f[11], ys: +f[12], d1: +f[13], d2: +f[14], own: +f[15],
				made: f[16] ? { on: f[16].split('.')[0].replace('-', ''), card: +f[16].split('.')[1] || 0 } : null   // MVP criado no Editor de monstros (#1139)
			};
		});
		mr = { offset: (+p[0] || 0) - Date.now() / 1000, mul: +p[2] || 0, off: p[3] === '1', ann: p[4] === '1', boot: +p[5] || 0, rows };
	} catch (error) { message(error.message, 'error'); }
	if (mode === 'mvp') drawMr();
}
const mrNow = () => Date.now() / 1000 + (mr?.offset || 0);
function mrDur(sec) {
	sec = Math.max(0, Math.round(sec));
	if (sec < 60) return `${sec}s`;
	const m = Math.floor(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
	if (d) return `${d}d ${h % 24}h`;
	if (h) return `${h}h${String(m % 60).padStart(2, '0')}`;
	return `${m}min`;
}
function mrStateText(r) {
	const now = mrNow();
	if (r.st === 1) return { cls: 'alive', text: 'Vivo', sub: r.born ? `há ${mrDur(now - r.born)}` : '' };
	if (r.st === 2) return { cls: 'off', text: 'Desligado', sub: '' };
	if (r.st === 3) return { cls: 'off', text: 'Sem mapa', sub: 'mapa não existe' };
	if (r.st === 4) return { cls: 'off', text: 'Fora', sub: 'outro do grupo está vivo' };
	if (r.st === 5) return { cls: 'off', text: 'Por abates', sub: `${fmt(r.next)} abates` };
	const left = r.next - now;
	return left <= 15 ? { cls: 'soon', text: 'Nascendo', sub: 'próximo ciclo (15s)' } : { cls: 'dead', text: 'Morto', sub: `nasce em ${mrDur(left)}` };
}
async function mrDo(op, args, okText) {
	try {
		const p = await request(op, args, 10000);
		if (p[0] === 'warp') { message(`Indo para ${p[1]}...`, 'ok'); return; }
		message(okText || 'Feito.', 'ok');
	} catch (error) { message(error.message, 'error'); }
	await loadMr();
}
/** Onde um MVP criado conta: a mesma chave da aba Onde nasce do Editor de monstros. */
const MR_COUNT = [['c', 'Caçadas', 'Pode ser sorteado nas caçadas de MVP e dá Pedra da Alma para a Arena.'], ['a', 'Álbum', 'A carta própria dele entra no Álbum de Cartas.'], ['o', 'Bossnia', 'Entra no sorteio da Bossnia.']];
async function mrCount(r, k, on) {
	mrCount.busy = true;   // o aviso do servidor chega antes da resposta: relê uma vez só
	try {
		await MobLive.request(`conta ${r.mob} ${k} ${on ? 1 : 0}`);
		message(`${mobName(r.mob)}: ${MR_COUNT.find(c => c[0] === k)[1]} ${on ? 'ligado' : 'desligado'}.`, 'ok');
	} catch (error) { message(error.message, 'error'); } finally { mrCount.busy = false; }
	await loadMr();
}
function mrArmed(id, b, label, run) {
	if (mrArm?.id !== id) {
		clearTimeout(mrArm?.timer);
		mrArm = { id, timer: setTimeout(() => { mrArm = null; b.textContent = label; b.classList.remove('armed'); }, 4000) };
		b.textContent = 'Clique de novo';
		b.classList.add('armed');
		return;
	}
	clearTimeout(mrArm.timer);
	mrArm = null;
	run();
}
window.addEventListener('ro-mobcriado', () => { if (CacadasAdmin.__active && mode === 'mvp' && !mrCount.busy) loadMr(); });
function mrTick() {
	if (!CacadasAdmin.__active || mode !== 'mvp' || !mr) return;
	for (const cell of root().querySelectorAll('.ca-mr-state')) {
		const r = mr.rows[+cell.dataset.i];
		if (!r) continue;
		const t = mrStateText(r);
		cell.querySelector('.ca-mr-sub').textContent = t.sub;
	}
	// alguém deve ter nascido: relê (o servidor confere a cada 15 s)
	if (mr.rows.some(r => r.st === 0 && r.next - mrNow() < -20) && !mrTick.busy) {
		mrTick.busy = true;
		loadMr().finally(() => { mrTick.busy = false; });
	}
}
/** MVPs por abates (#1590): meta e espera de cada mapa. Vale na hora; diminuir a meta pode completar uma contagem em andamento. */
function drawAbates() {
	const wrap = el('div', 'ca-ab');
	wrap.append(el('b', 'ca-ab-t', 'MVPs por abates'), el('span', 'ca-hint small', 'Meta: quantos abates chamam o chefe (nos mapas com "de cada", por tipo; no Biolabs, por tipo e por rodada). Espera: minutos depois que ele morre. Vale na hora.'));
	const quest = el('input'), lq = el('label', 'ca-mr-check');
	quest.type = 'checkbox';
	quest.checked = abData.quest;
	quest.disabled = !abData.at;
	quest.addEventListener('change', async () => {
		try { await abQuest(quest.checked); message(quest.checked ? 'O bot e o Ir caçar voltam a exigir a quest de cada mapa.' : 'Para entrar basta o nível do mapa.', 'ok'); }
		catch (error) { quest.checked = abData.quest; message(error.message, 'error'); }
	});
	lq.title = 'Vale para o bot e para o Ir caçar. Desligado: basta o nível mínimo do mapa. A entrada a pé, pelo NPC, sempre pede a quest.';
	lq.append(quest, el('span', '', 'Exigir a quest para entrar'));
	const grid = el('div', 'ca-ab-grid');
	wrap.append(lq, grid);
	if (!abData.at) { grid.append(el('span', 'ca-hint', abData.erro || 'Lendo as contagens...')); loadAbates().then(() => { if (abData.at && CacadasAdmin.__active && mode === 'mvp') drawMr(); }); return wrap; }
	for (const map of Object.keys(AB)) {
		const d = abData.maps.get(map);
		if (!d) continue;
		let meta = d.meta, espera = d.em;
		const nome = el('span', 'ca-ab-n', mapName(map));
		nome.title = `${AB[map].mobs.map(mobName).join(', ')}\nAgora: ${fmt(d.f)} de ${fmt(d.n)}`;
		const grava = async (m, e, texto) => {
			try { await abConfig(map, m, e); message(`${map}: ${texto}`, 'ok'); drawMr(); } catch (error) { message(error.message, 'error'); }
		};
		const volta = button('Padrão', 'ca-btn tiny', () => grava(-1, -1, 'meta e espera de volta ao padrão.'), `Volta para ${fmt(d.pm)} e ${d.pe} min`);
		volta.disabled = d.meta === d.pm && d.em === d.pe;
		grid.append(nome, numberInput(meta, v => { meta = v; }, { min: 1, max: 100000, width: 72 }), el('span', 'ca-hint', d.c ? 'de cada' : 'no total'),
			numberInput(espera, v => { espera = v; }, { min: 0, max: 100000, width: 62 }), el('span', 'ca-hint', 'min de espera'),
			button('ok', 'ca-btn tiny primary', () => grava(meta, espera, 'meta e espera salvas.')), volta);
	}
	return wrap;
}
function drawMr() {
	const box = $('.ca-mr');
	if (!box) return;
	box.replaceChildren();
	if (!mrClock) mrClock = setInterval(mrTick, 1000);
	if (!mr) { box.append(el('div', 'ca-hint', 'Lendo os MVPs...')); return; }

	// Configuração
	const cfg = el('div', 'ca-mr-cfg');
	let mul = mr.mul;
	const mulIn = numberInput(mul, v => { mul = v; }, { min: 0, max: 1000, width: 70 });
	const off = el('input'); off.type = 'checkbox'; off.checked = mr.off;
	const ann = el('input'); ann.type = 'checkbox'; ann.checked = mr.ann;
	const lbl = (input, text, title) => { const l = el('label', 'ca-mr-check'); l.title = title; l.append(input, el('span', '', text)); return l; };
	cfg.append(
		field('Tempo de respawn (%)', mulIn),
		lbl(off, 'Relógio corre com o servidor desligado', 'Ligado: como um servidor de verdade, o tempo passa mesmo com o app fechado. Desligado: o respawn pausa enquanto o servidor está desligado.'),
		lbl(ann, 'Anunciar quando um MVP nascer', 'Mensagem global no jogo quando o mod spawna um MVP.'),
		button('Salvar', 'ca-btn tiny primary', () => mrDo('adm_mr_cfg', `${mul} ${off.checked ? 1 : 0} ${ann.checked ? 1 : 0}`, 'Configuração salva.')));
	const alive = mr.rows.filter(r => r.st === 1).length, dead = mr.rows.filter(r => r.st === 0).length, offN = mr.rows.length - alive - dead;
	const sum = el('div', 'ca-mr-sum');
	sum.append(el('b', 'alive', `${alive} vivos`), el('b', 'dead', `${dead} mortos`), el('b', 'off', `${offN} desligados`),
		el('span', '', mr.boot ? `servidor ligado há ${mrDur(mrNow() - mr.boot)}` : ''));
	const spawnAll = button('Nascer todos os mortos agora', 'ca-btn tiny', () => mrDo('adm_mr_all', 'spawn', 'Todos os mortos nasceram.'));
	const stats = button('Zerar estatísticas', 'ca-btn tiny danger', () => mrArmed('stats', stats, 'Zerar estatísticas', () => mrDo('adm_mr_all', 'stats', 'Estatísticas zeradas.')),
		'Apaga última morte, matador e abates de todos (o relógio continua).');
	sum.append(spawnAll, stats, button('⟳', 'ca-btn tiny', () => loadMr(), 'Recarregar'));
	cfg.append(sum);
	box.append(cfg);

	box.append(drawAbates());

	// Filtro
	const bar = el('div', 'ca-mr-bar');
	const q = el('input', 'ca-text');
	q.placeholder = 'Filtrar por MVP ou mapa';
	q.value = mrFilter;
	const sel = el('select', 'ca-select');
	for (const [v, t] of [['all', 'Todos'], ['alive', 'Vivos'], ['dead', 'Mortos'], ['off', 'Desligados'], ['made', 'Criados por mim']]) {
		const o = el('option', '', t); o.value = v; if (v === mrState) o.selected = true; sel.append(o);
	}
	bar.append(UiTheme.search(q), sel, el('span', 'ca-hint small', 'Remover = tira do mapa SEM loot e sem contar abate. "Nasce em" vale para MVP morto (0 = agora). Tempo próprio em minutos (0 = o do servidor; nos MVPs criados por você, o do Editor de monstros).'));
	box.append(bar);

	// Tabela
	const table = el('div', 'ca-mr-table');
	const head = el('div', 'ca-mr-row head');
	for (const t of ['MVP', 'Mapa', 'Estado', 'Tempo do servidor', 'Tempo próprio', 'Última morte', 'Abates', 'Ações', 'Conta em (só os seus)']) head.append(el('span', '', t));
	table.append(head);
	const rowsBox = el('div', 'ca-mr-rows');
	const now = mrNow();
	for (const r of mr.rows) {
		const row = el('div', 'ca-mr-row');
		row._r = r;
		const t = mrStateText(r);
		const name = el('span', 'ca-mr-name');
		name.append(el('b', '', mobName(r.mob)), el('small', '', `#${r.mob}`));
		const map = el('span', 'ca-mr-map', mapName(r.map));
		map.title = r.x ? `${r.map} ${r.x},${r.y}${r.xs || r.ys ? ` ±${r.xs},${r.ys}` : ''}` : `${r.map} (posição aleatória)`;
		const st = el('span', 'ca-mr-state');
		st.dataset.i = String(r.i);
		st.append(el('i', 'ca-mr-badge ' + t.cls, t.text), el('small', 'ca-mr-sub', t.sub));
		const base = el('span', 'ca-mr-base', `${mrDur(r.d1)}${r.d2 ? ` + até ${mrDur(r.d2)}` : ''}`);
		let own = r.own;
		const ownIn = numberInput(own, v => { own = v; }, { min: 0, max: 100000, width: 62 });
		const ownBox = el('span', 'ca-mr-own');
		ownBox.append(ownIn, button('ok', 'ca-btn tiny', () => mrDo('adm_mr_delay', `${r.i} ${own}`, own ? `Tempo próprio: ${own} min (vale a partir da próxima morte).` : 'Voltou ao tempo do servidor.')));
		const last = el('span', 'ca-mr-last', r.death ? `há ${mrDur(now - r.death)}${r.killer ? ` · ${r.killer}` : ''}` : '—');
		const count = el('span', 'ca-mr-count');
		if (r.made) for (const [k, text, title] of MR_COUNT) {
			const on = r.made.on.includes(k), noCard = k === 'c' && !r.made.card;
			const b = button(text, `ca-btn tiny${on ? ' primary' : ''}`, () => mrCount(r, k, !on), noCard ? 'Ele não derruba nenhuma carta: as caçadas não sorteiam MVP sem carta. Ponha uma na aba Drops do Editor de monstros.' : `${title} ${on ? 'Clique para desligar.' : 'Clique para ligar.'}`);
			b.disabled = noCard && !on;
			count.append(b);
		}
		const acts = el('span', 'ca-mr-acts');
		if (r.st === 1) {
			const rm = button('Remover', 'ca-btn tiny danger', () => mrArmed(`rm${r.i}`, rm, 'Remover', () => mrDo('adm_mr_remove', `${r.i} 1`, 'Removido sem loot; o respawn começou a contar.')),
				'Tira do mapa sem loot e sem abate, e começa a contar o respawn.');
			acts.append(rm);
		} else if (r.st === 0) {
			acts.append(button('Nascer', 'ca-btn tiny primary', () => mrDo('adm_mr_spawn', String(r.i), `${mobName(r.mob)} nasceu em ${r.map}.`)));
			let mins = 0;
			const nIn = numberInput(0, v => { mins = v; }, { min: 0, max: 100000, width: 52 });
			nIn.title = 'Minutos até nascer';
			acts.append(nIn, button('Nasce em', 'ca-btn tiny', () => mrDo('adm_mr_next', `${r.i} ${mins}`, mins ? `Nasce em ${mins} min.` : 'Nasce no próximo ciclo.')));
		}
		if (r.st !== 3) acts.append(button(r.st === 2 ? 'Ligar' : 'Desligar', 'ca-btn tiny', () => mrDo('adm_mr_toggle', String(r.i), r.st === 2 ? 'Spawn ligado.' : 'Spawn desligado (o MVP vivo foi removido sem loot).'),
			r.st === 2 ? 'Volta a spawnar normalmente.' : 'Não spawna mais (remove o vivo sem loot).'));
		if (r.st !== 3) acts.append(button('Ir', 'ca-btn tiny', () => mrDo('adm_mr_go', String(r.i)), `Teleporta você para ${r.map}`));
		row.append(name, map, st, base, ownBox, last, el('span', 'ca-mr-kills', fmt(r.kills)), acts, count);
		rowsBox.append(row);
	}
	table.append(rowsBox);
	box.append(table);
	const filter = () => {
		const f = mrFilter.trim().toLowerCase();
		for (const row of rowsBox.children) {
			const r = row._r;
			const okText = !f || mobName(r.mob).toLowerCase().includes(f) || r.map.toLowerCase().includes(f) || mapName(r.map).toLowerCase().includes(f) || String(r.mob) === f;
			const okState = mrState === 'all' || (mrState === 'alive' ? r.st === 1 : mrState === 'dead' ? r.st === 0 : mrState === 'made' ? !!r.made : r.st >= 2);
			row.style.display = okText && okState ? '' : 'none';
		}
	};
	q.addEventListener('input', () => { mrFilter = q.value; filter(); });
	sel.addEventListener('change', () => { mrState = sel.value; filter(); });
	filter();
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
function drawAll() {
	if (!CacadasAdmin.__active) return;
	if (mode === 'mvp') { drawMr(); return; }
	if (mode === 'rules') { drawBands(); drawBandEditor(); drawRules(); return; }
	drawCatalog();
	drawForm();
}

CacadasAdmin.setTransport = fn => { ask = fn; };
CacadasAdmin.onCatalogChange = null;

CacadasAdmin.open = async function () {
	keepOpen = true;
	if (!this.__active) this.append();
	message('Carregando o catálogo...');
	try {
		await loadMeta();
		if (!genInit) {  // sugere a faixa do lote pelo nível do personagem (só na 1ª vez)
			$('.ca-gen-lo').value = String(Math.max(1, meta.lv - 5));
			$('.ca-gen-hi').value = String(meta.lv + 10);
			genInit = true;
		}
		await loadList();
		await loadAutos();
		if (mode === 'rules') await loadRules();
		if (mode === 'mvp') await loadMr();
		message('');
	} catch (error) { message(error.message, 'error'); }
	drawAll();
	drawSearch();
};
CacadasAdmin.close = function () { keepOpen = false; this.remove(); };
/**
 * Teleporte (Fly Wing, warp) desmonta todas as janelas. O ícone das Caçadas é
 * remontado a cada mapa pronto e chama isto: se o jogador deixou o painel
 * aberto, ele volta com tudo como estava (dados ficam na memória do módulo).
 * Não pede nada ao servidor aqui: no carregamento do mapa a resposta se perderia.
 */
CacadasAdmin.restore = function () {
	if (!keepOpen || this.__active) return;
	this.append();
	drawAll();
	drawSearch();
};

CacadasAdmin.init = function () {
	this._host.style.left = `${position.x}px`;
	this._host.style.top = `${position.y}px`;
	this.draggable('.ca-titlebar');
	const r = root();
	// Digitar no painel não pode andar com o personagem nem disparar atalhos.
	const panel = r.querySelector('#CacadasAdmin');
	for (const type of ['keydown', 'keyup', 'keypress']) {
		panel.addEventListener(type, event => {
			if (event.key === 'Escape' && type === 'keydown') return;  // ESC fecha (onKeyDown)
			if (event.target.matches?.('input, select, textarea')) event.stopPropagation();
		});
	}
	$('.ca-close').addEventListener('click', () => this.close());
	r.querySelectorAll('.ca-stab').forEach(t => t.addEventListener('click', () => { searchTab = t.dataset.tab; $('.ca-search').value = ''; drawSearch(); }));
	let timer = null;
	$('.ca-search').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(drawSearch, 150); });
	$('.ca-cat-filter').addEventListener('input', drawCatalog);
	$('.ca-new').addEventListener('click', newHunt);
	$('.ca-reload').addEventListener('click', () => { pool = null; rules = null; sim = null; mapMobs.clear(); mobMaps.clear(); mobInfo.clear(); this.open(); });
	$('.ca-gen-go').addEventListener('click', generateBatch);
	r.querySelectorAll('.ca-mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
	$('.ca-band-new').addEventListener('click', newBand);
	drawCommands();
	$('.ca-gen-lo').value = '1';
	$('.ca-gen-hi').value = '10';
};

CacadasAdmin.onAppend = function () {
	// Renderer.stop() limpa os callbacks no teleporte: registra de novo.
	Renderer.render(renderSprite);
};

CacadasAdmin.onKeyDown = function (event) {
	if (event.key === 'Escape' && wiDialogOpen()) { closeWiDialog(); return false; }
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};

CacadasAdmin.onRemove = function () {
	clearInterval(mrClock);
	mrClock = null;
	Renderer.stop(renderSprite);
	ItemTooltip.hide();
	position.x = this._host.offsetLeft;
	position.y = this._host.offsetTop;
	position.save?.();
};

export default UIManager.addComponent(CacadasAdmin);
