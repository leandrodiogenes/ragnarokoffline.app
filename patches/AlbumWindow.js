/**
 * Álbum de Cartas (DEC-29): coleção de cartas da conta, substitui o mod item-collection-ui.
 * Protocolo (@albui, módulo 'album'; detalhe final no album.hpp). Bônus são pares [tipo, valor]; tipos em KINDS.
 *   cat                 -> ok|[[carta,tier 1 normal|2 chefe|3 MVP,onde vai 0..7,origem]]   origem: 1 mapa, 2 fora de mapa, 4 caixa, 8 barracas
 *   here                -> ok|{"map":"mapa atual","cards":[cartas derrubadas por monstros do mapa, inclusive MVPs das Caçadas]}
 *   cfg                 -> ok|{"need":[0,n,c,m],"fee":[depósito,saque],"extras":0|1,"max":9999,"combos":limite de ativos,"extra":[nível 2 %, nível 3 %, começo e fim do dia, fuso, Dust do MVP ×4],"per":[[bônus] por onde vai],"mult":[0,1,2,3],
 *                             "marks":[[cartas completas,[bônus]]],"mvp":[[MVPs completos,[bônus]]],"gm":0|1}
 *   list                -> ok|{"have":{carta:cópias},"bag":{carta:qtd},"zeny":z,"active":[combo],"now":[bônus]}
 *   get <carta>         -> ok|{"mobs":[[monstro,nível,MVP 0|1,chance em 0,01%,[["mapa",qtd,dá para teleportar]]]],"src":origem,"boxes":n,"shop":[menor,maior]}
 *   combos              -> ok|[[combo,"nome",[cartas],cópias por carta,[bônus],"script avançado"]]
 *   dep <carta> <n> / wd <carta> <n>   -> ok|{"have":n,"bag":n,"zeny":z,"text":"..."}
 *   depm <carta>:<n>,...               -> ok|{"zeny":z,"text":"..."}
 *   combo on|off <id>                  -> ok|{"active":[combo]}
 *   combo save <id|0> <cópias> <cartas> <pares|-> <nome> -> ok|{"id":n}   (só GM)
 *   combo script <id> <parte> <total> <hex|->            -> ok|...        (só GM; o script vai em hex, em partes: o comando tem 255 letras)
 *   combo del <id>                     -> ok|{"id":n}        (só GM)
 *   cfg base <n> <c> <m> <xn> <xc> <xm> <taxa dep> <taxa saque> <extras> <max> | cfg per <0..7> <pares|-> | cfg marks|mvp <texto|-> | cfg combos <limite> | cfg extra <9 números> | cfg reset
 *                                      -> ok|{cfg}           (só GM; pares "índice em KINDS:valor,...", marcos "n=pares;n=pares")
 * Ir é o teleporte da Forja (@forgeui go); Auto Caça, o pedido das Caçadas (@botui cacada), como no Arsenal.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';   // #1023: menu de contexto nas cartas
import DropChance from 'UI/Components/DropChance/DropChance.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { el, fmt, mapName, mobName, cardArt, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { createTip, section, footer } from 'UI/Components/Tooltips/HoverCard.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';   // #1023: "Onde dropa" abre o Atlas no monstro (actions.findMob)
import html from './AlbumWindow.html?raw';
import css from './AlbumWindow.css?raw';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // campo de busca único (#555)
import CardGrid from 'UI/Components/UiTheme/CardGrid.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
/** Nome de mapa e de monstro com o tooltip deles (#371, #375). */
const mapCell = map => { const s = el('span', 'tip-map', mapName(map)); s.dataset.map = map; return s; };
const mobCell = (id, text = mobName(id)) => { const s = el('span', 'tip-mob', text); s.dataset.mob = id; return s; };

const CMD = 'albui';
const TIERS = ['', 'Normal', 'Chefe', 'MVP'];
const CATS = ['Arma', 'Armadura', 'Escudo', 'Capa', 'Calçado', 'Cabeça', 'Acessório', 'Outra'];
/** Tipos de bônus, na mesma ordem do KINDS do album.cpp: o servidor grava o índice e traduz para o bonus do rAthena. */
export const KINDS = ['ATK', 'MATK', 'Max HP', 'Max SP', 'DEF', 'MDEF', 'FLEE', 'HIT', 'STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK', 'Todos os atributos',
	'Perfect Dodge', 'CRIT', 'Dano à distância %', 'ASPD %', 'Max HP %', 'Max SP %', 'Regeneração de HP %', 'Regeneração de SP %',
	'Dano contra Demônio %', 'Dano contra Morto-vivo %', 'Dano contra Dragão %', 'Dano contra chefes %', 'Chance de drop %', 'EXP %',
	// #1479, combos com carta de MVP (tipo novo entra sempre no fim)
	'Velocidade de movimento %', 'ATK %', 'MATK %', 'Dano crítico %', 'Dano corpo a corpo %', 'Ignora DEF %', 'Ignora MDEF %', 'Dano em todos os tamanhos %', 'Dano mágico %',
	'Redução de dano de chefes %', 'Poder de cura %', 'Custo de SP %', 'Pós-conjuração %', 'Conjuração variável %', 'HP por abate', 'SP por abate', 'Dano mágico contra Dragão %',
	// #1490, efeitos que não são atributo
	'Dust de MVP %', 'Caixas raras %', 'Drops de MVP %', 'Chance de carta %', 'Segunda chance (min)', 'HP e SP por abate (0,1%)', 'Área do ataque básico', 'Meteor Storm no ataque (0,1%)',
	'Dano em monstro com pouca vida %', 'Etel Dust por monstro (0,01%)', 'Material poupado %', 'Dust da Reciclagem %', 'ATK e MATK de dia %', 'Max HP à noite %', 'Redução de dano de chefes à noite %',
	'Peso por carta repetida', 'Peso extra'];
/** Bônus que crescem com o nível do combo: atributo e dano. Igual ao grows() do album.cpp (DEC-76). */
const CRESCE = new Set(KINDS.filter((_, i) => i <= 26 || (i >= 30 && i <= 37) || i === 45));
const pct1 = n => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
/** Texto dos efeitos em que "nome +valor" não diz o que acontece. */
const FRASE = {
	'Dust de MVP %': v => `${v}% de chance de o MVP dar Dust`,
	'Segunda chance (min)': v => `Golpe fatal deixa com 30% do HP, a cada ${v} min`,
	'HP e SP por abate (0,1%)': v => `Recupera ${pct1(v / 10)} do HP e do SP por abate`,
	'Área do ataque básico': v => `Ataque básico acerta ${v} ${v === 1 ? 'célula' : 'células'} em volta do alvo`,
	'Meteor Storm no ataque (0,1%)': v => `${pct1(v / 10)} de chance de Meteor Storm no ataque básico`,
	'Dano em monstro com pouca vida %': v => `Dano +${v}% em monstro com menos de 35% da vida`,
	'Etel Dust por monstro (0,01%)': v => `${pct1(v / 100)} de chance de Etel Dust por monstro`,
	'Peso por carta repetida': v => `Peso +${v} por carta repetida no álbum${data ? ` (agora +${fmt(v * repetidas())})` : ''}`,
	'Material poupado %': v => `${v}% de chance de não gastar material na Cozinha e na Alquimia`,
};
const DROPS = new Set(['Chance de drop %']);
const NATURAL = 1 | 2 | 4, SHOP = 8;   // origens: monstro de mapa, monstro fora de mapa, caixa; barracas não contam

const win = new GUIComponent('AlbumWindow', css);
win.render = () => html;
const icon = new GUIComponent('AlbumIcon', ':host{--ui-mod:#b99b5a;right:3px;top:275px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Álbum de Cartas"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="11" height="15" rx="1.5" style="stroke:var(--ui-tx-2)" transform="rotate(-8 8 12)"/><rect x="9" y="3" width="11" height="15" rx="1.5" style="stroke:var(--ui-gold);fill:var(--ui-bg)"/><path d="M12.500 8.500h4M12.500 11.500h4" style="stroke:var(--ui-gold)"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('AlbumWindow', { x: 160, y: 50, hotkey: null, tab: 'cards', show: 'going', sort: 'close', size: 's', comboShow: 'all', comboSort: 'close', comboView: 'grid', comboFavs: [], comboClosed: [], w: 0, h: 0, mh: 0, dw: 0, max: false }, 1.0);
// Até 2026-12-27 guardava a altura só do miolo (mh); o resto da janela tinha uns CHROME px.
const CHROME = 225;
if (prefs.mh) { prefs.h ||= prefs.mh + CHROME; prefs.mh = 0; }
let resizer = null, maxer = null;
let ask = null, keepOpen = false, keyControl = null, busy = false, epoch = 0;
let cat = null, combos = null, cfg = null, data = null, here = null, picked = 0, info = null, pickLater = 0, openMaps = new Set();

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const asCard = id => ({ ITID: id, IsIdentified: 1, type: 6 });
const chance = n => `${(n / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const zeny = n => `${fmt(n)} z`;
const have = id => data?.have[id] || 0;
const bag = id => data?.bag[id] || 0;
const need = id => cfg?.need[cat.get(id)?.tier] || 1;
const comboNeed = (k, id) => (cat.get(id)?.tier === 3 ? 1 : Math.min(need(id), k.need));
/** Limite de combos ativos (#1478). Pausado também ocupa a vaga; se o GM baixar o limite, os que passam dele não contam (o servidor corta na mesma ordem). */
const comboLimit = () => cfg?.combos || 4;
/** Cópias além da primeira, de todas as cartas do álbum: faz crescer o combo de peso. */
const repetidas = () => Object.entries(data?.have || {}).reduce((s, [id, n]) => s + (n > 1 && cat?.has(+id) ? n - 1 : 0), 0);
/** Nível do combo (#1490): 0 incompleto; 2 com toda carta comum e de chefe completa; 3 com o dobro. Só de MVP fica no 1. Mesma conta do combo_level do album.cpp. */
const comboCommons = k => k.cards.filter(id => cat.get(id)?.tier !== 3);
const comboLevel = (k, count = have) => {
	if (k.cards.some(id => count(id) < comboNeed(k, id))) return 0;
	const list = comboCommons(k), all = times => list.every(id => count(id) >= need(id) * times);
	return !list.length ? 1 : all(2) ? 3 : all(1) ? 2 : 1;
};
/** Cópias que a carta precisa para o combo chegar ao próximo nível (#1587); no 3, a meta dele. Carta de MVP não evolui: sempre 1. */
const comboTarget = (k, id, level = comboLevel(k)) => (!level || cat.get(id)?.tier === 3 ? comboNeed(k, id) : need(id) * (level > 1 ? 2 : 1));
/** O próximo nível (0 = já está no último) e as cartas que ainda faltam para ele. */
function comboNext(k) {
	const level = comboLevel(k), next = level < (comboCommons(k).length ? 3 : 1) ? level + 1 : 0;
	return { level, next, short: next ? k.cards.filter(id => have(id) < comboTarget(k, id, level)) : [] };
}
const EXTRA = [25, 50, 6, 18, -3, 5, 10, 20, 40];   // cfg.extra: % do nível 2 e do 3, começo e fim do dia, fuso, Dust do MVP por nível
const evoPct = level => (level > 1 ? (cfg?.extra || EXTRA)[level - 2] : 0);
const comboBonus = (k, level = comboLevel(k)) => k.bonus.map(([n, v]) => [n, CRESCE.has(n) ? Math.floor(v * (100 + evoPct(level)) / 100 + 0.5) : v]);
const comboSlot = k => { const i = data.active.indexOf(k.id); return i >= 0 && i < comboLimit(); };
const isDone = id => have(id) >= need(id);
const natural = c => (c.src & NATURAL) !== 0;
const looseText = c => (c.src & SHOP ? 'Só nas barracas' : 'Sem fonte');
const extra = id => Math.max(0, have(id) - need(id));
/** Quantas a mochila pode dar: só o que falta, ou tudo com "guardar extras". */
const useful = id => Math.max(0, cfg?.extras ? Math.min(bag(id), cfg.max - have(id)) : Math.min(bag(id), need(id) - have(id)));
const missingOnly = id => Math.max(0, Math.min(bag(id), need(id) - have(id)));
const bonusText = list => (list || []).map(([k, v]) => FRASE[k] ? FRASE[k](v) : `${k.replace(/ %$/, '')} ${v < 0 ? '-' : '+'}${fmt(Math.abs(v))}${/%$/.test(k) ? '%' : ''}`).join(', ');
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function setMessage(text, tone = '') { const box = $('.al-message'); box.textContent = text; box.className = `al-message ${tone}`; UiTheme.winResult(win, text, tone); }
function btn(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }

async function request(line, cmd = CMD) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask(cmd, line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
async function refresh(quiet = false) {
	const mine = ++epoch;
	if (!quiet) setMessage('Carregando…');
	try {
		const [, raw, local] = await Promise.all([loadBase(), request('list'), request('here')]);   // #1192: juntos
		if (mine !== epoch) return;
		const levels = data && new Map(combos.map(k => [k.id, comboLevel(k)]));
		data = raw;
		const up = levels ? combos.filter(k => data.active.includes(k.id) && levels.get(k.id) > 0 && comboLevel(k) > levels.get(k.id)) : [];
		here = { map: local.map, cards: new Set(local.cards) };
		tipAt = Date.now();
		bagDirty = false;
		colecaoMudou();
		// Abriu sem nada em andamento (álbum novo): mostra o que falta, sem gravar a escolha.
		if (freshOpen) {
			freshOpen = false;
			if (prefs.show === 'going' && ![...cat.values()].some(c => have(c.id) && !isDone(c.id))) prefs.show = 'missing';
		}
		if (!quiet) setMessage('');
		if (up.length) setMessage(`${up.map(k => `${k.name} subiu para o nível ${comboLevel(k)}`).join(', ')}.`, 'good');
	} catch (error) { if (mine === epoch && win.__active) setMessage(error.message, 'error'); return; }
	if (!win.__active) return;
	draw();
	if (pickLater) { prefs.tab = 'cards'; draw(); pick(pickLater); pickLater = 0; }
}
// ---------------------------------------------------------------- mochila mudou (cartas): relê, agrupado
// Mesmo jeito da Oficina de Cartas: embrulha addItem/removeItem/updateItem/setItems da Mochila.
let bagDirty = false, bagTimer = null, hookedUI = null, freshOpen = false;
function bagChanged(wait = 600) {
	bagDirty = true;
	tipAt = 0;  // o tooltip relê na próxima carta
	if (!win.__active || bagTimer) return;
	bagTimer = setTimeout(() => {
		bagTimer = null;
		if (win.__active && bagDirty && !busy && $('.al-over').hidden) refresh(true);
	}, wait);
}
function hookInventory() {
	const ui = Inventory.getUI?.();
	if (!ui || ui === hookedUI) return;
	for (const name of ['addItem', 'removeItem', 'updateItem', 'setItems']) {
		const original = ui[name];
		if (typeof original !== 'function') continue;
		ui[name] = function (...args) {
			let item = null;
			try { item = name === 'addItem' ? args[0] : name === 'setItems' ? null : Inventory.getItemByIndex(args[0]); } catch (_e) { item = null; }
			const result = original.apply(this, args);
			if (name === 'setItems' || Number(item?.type) === 6) bagChanged();
			return result;
		};
	}
	hookedUI = ui;
}

// Carta própria entrou ou saiu do Álbum (#1052, #1139): catálogo e "quem derruba" de novo.
let stale = false;
window.addEventListener('ro-itemedit', () => { stale = true; });   // Tipo da carta mudou no Editor de itens (#1699): relê na próxima vez
window.addEventListener('ro-mobcriado', () => { stale = true; mobsDe.clear(); if (win.__active) refresh(true); });
/** Catálogo, configuração e combos: lidos uma vez (o ↻ e o salvar da configuração limpam). */
async function loadBase() {
	// #1192: os três saem juntos; cada um só é pedido se ainda falta
	const [c, f, k] = await Promise.all([!cat || stale ? request('cat') : null, !cfg ? request('cfg') : null, !combos ? request('combos') : null]);
	if (c) cat = new Map(c.map(([id, tier, where, src = NATURAL]) => [id, { id, tier, where, src, name: String(itemName(asCard(id)) || `Carta #${id}`) }]));
	stale = false;
	if (f) cfg = f;
	if (k) combos = readCombos(k);
}

// ---------------------------------------------------------------- tooltip de carta em qualquer janela (#162)
// O ItemTooltip pergunta por id; a primeira carta carrega tudo e redesenha. Com a janela fechada, relê a cada minuto.
let tipAt = 0, tipLoading = null;
function tipLoad() {
	if (tipLoading || !ask) return;
	tipLoading = (async () => { await loadBase(); data = await request('list'); tipAt = Date.now(); colecaoMudou(); })()
		.then(() => ItemTooltip.redraw()).catch(() => {}).finally(() => { tipLoading = null; });
}
function tipData(id) {
	if (!cat || !cfg || !combos || !data) { tipLoad(); return null; }
	if (!win.__active && Date.now() - tipAt > 60000) tipLoad();
	const c = cat.get(Number(id));
	if (!c) return null;
	const wanting = combos.filter(k => k.cards.includes(c.id)).map(k => `${k.name}${have(c.id) >= comboNeed(k, c.id) ? ' ✓' : data.active.includes(k.id) ? ' (pausado)' : ''}`);
	// #373: cada combo com o bônus e as cartas dele (o tooltip desenha as miniaturas com "1/3", como a aba Combos)
	const comboList = combos.filter(k => k.cards.includes(c.id)).map(k => ({
		name: k.name, state: comboMissing(k) ? (data.active.includes(k.id) ? 'paused' : '') : comboSlot(k) ? 'on' : 'ready',
		bonus: bonusText(comboBonus(k)) || (k.script ? 'Script próprio' : ''),
		cards: k.cards.map(id => { const n = comboNeed(k, id); return { id, name: cat.get(id)?.name || '', have: Math.min(have(id), n), need: n }; }),
	}));
	return {
		have: have(c.id), need: need(c.id), extra: extra(c.id), tier: c.tier, done: isDone(c.id), bonus: perText(c), comboList, art: cardArt,
		combos: wanting.join(', '), natural: natural(c), source: c.src & SHOP ? 'Sem fonte natural: só aparece nas barracas' : 'Sem fonte natural neste servidor',
	};
}
ItemTooltip.setAlbum?.(tipData);

// ---------------------------------------------------------------- o que falta, para outras janelas (#1369, filtro do Mercado)
//   await AlbumWindow.colecao.carrega()  -> true se há dados (relê se têm mais de 1 min ou se a mochila mudou)
//   AlbumWindow.colecao.falta(id, fora)  -> null se a carta não é do Álbum; senão { have, bag, need, falta, combos: [{ name, falta, cartas }] }
//        `fora` = cópias que o jogador tem em outro lugar (ex.: Armazém do Mercado). `falta` já desconta Álbum, mochila e `fora`;
//        `combos` só traz os que ainda pedem esta carta; `cartas` = quantas cartas diferentes faltam para o combo (com esta).
//   AlbumWindow.colecao.onChange(fn)     -> avisa quando as cópias, os combos ou a configuração mudam de verdade
const colecaoFns = new Set();
let colecaoSig = '', combosIdx = null, combosDeCarta = new Map();
function colecaoMudou() {
	if (!data || !cfg || !combos) return;
	const sig = JSON.stringify([data.have, data.bag, cfg.need, combos.map(k => [k.id, k.need, k.cards])]);
	if (sig === colecaoSig) return;
	colecaoSig = sig;
	for (const fn of colecaoFns) { try { fn(); } catch (error) { console.error('[Album] colecao', error); } }
}
function combosCom(id) {
	if (combosIdx !== combos) {
		combosIdx = combos;
		combosDeCarta = new Map();
		for (const k of combos) for (const c of k.cards) { if (!combosDeCarta.has(c)) combosDeCarta.set(c, []); combosDeCarta.get(c).push(k); }
	}
	return combosDeCarta.get(id) || [];
}
win.colecao = {
	async carrega() {
		hookInventory();
		if (!cat || !cfg || !combos || !data || (!win.__active && Date.now() - tipAt > 60000)) { tipLoad(); await tipLoading; }
		return !!(cat && cfg && combos && data);
	},
	falta(id, fora = 0) {
		if (!cat?.has(id) || !cfg || !combos || !data) return null;
		const tenho = have(id) + bag(id) + fora;
		return {
			have: have(id), bag: bag(id), need: need(id), falta: Math.max(0, need(id) - tenho),
			combos: combosCom(id).filter(k => tenho < comboNeed(k, id))
				.map(k => ({ name: k.name, falta: comboNeed(k, id) - tenho, cartas: k.cards.filter(c => have(c) < comboNeed(k, c)).length })),
		};
	},
	onChange(fn) { colecaoFns.add(fn); return () => colecaoFns.delete(fn); },
};

const readCombos = list => list.map(([id, name, cards, need, bonus, script = '']) => ({ id, name, cards, need, bonus, script }));
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (error) { setMessage(error.message, 'error'); }
	busy = false;
	colecaoMudou();
}
const travel = (map, targets = null) => act(async () => {
	if (targets) {
		const r = String(await ask('botui', `cacada 1 ${map} -1 ${targets.slice(0, 25).join(',')}`, 6000));
		if (!r.startsWith('ok')) throw Error(`Auto Caça: ${r.split('|')[1] || 'pedido recusado'}`);
	}
	await request(`go ${map}`, 'forgeui');
	setMessage(`Boa caçada em ${mapName(map)}!`, 'good');
});

// ---------------------------------------------------------------- arte
// A grade tem centenas de cartas: a arte só carrega quando o cartão aparece.
const artObserver = new IntersectionObserver(entries => {
	for (const e of entries) if (e.isIntersecting) { artObserver.unobserve(e.target); e.target.__load?.(); }
}, { rootMargin: '300px' });
function art(id, cls = 'al-art', lazy = false) {
	const box = el('div', cls), img = el('img');
	img.alt = ''; img.draggable = false;
	box.append(img);
	box.__load = () => cardArt(id).then(url => {
		if (url) img.src = url;
		else { box.classList.add('icon'); ItemSlot.iconUrl(asCard(id)).then(u => { if (u) img.src = u; }); }
	});
	if (lazy) artObserver.observe(box); else box.__load();
	return box;
}
// ---------------------------------------------------------------- #1023: do menu da carta para o monstro dela
// O monstro vem do `get <carta>` (o mesmo do detalhe), guardado por carta; o detalhe aberto já tem a resposta.
const mobsDe = new Map();
window.addEventListener('ro-drops', () => mobsDe.clear());   // drops editados no jogo (#942)
function monstrosDa(id) {
	if (picked === id && info?.mobs) return Promise.resolve(info.mobs);
	if (!mobsDe.has(id)) mobsDe.set(id, request(`get ${id}`).then(r => r?.mobs || []).catch(error => { mobsDe.delete(id); throw error; }));
	return mobsDe.get(id);
}
/** Um monstro: vai direto. Vários: um menu no mesmo lugar para escolher (maior chance primeiro). */
async function peloMonstro(id, x, y, titulo, comMapa, fazer) {
	let mobs;
	try { mobs = await monstrosDa(id); } catch (error) { setMessage(error.message, 'error'); return; }
	if (comMapa) mobs = mobs.filter(m => m[4].length);
	if (!mobs.length) { setMessage(comMapa ? 'Nenhum monstro de mapa derruba esta carta.' : 'Nenhum monstro derruba esta carta.', 'warn'); return; }
	if (mobs.length === 1) { fazer(mobs[0][0]); return; }
	PopupMenu.open(x, y, [{ title: titulo }, ...[...mobs].sort((a, b) => b[3] - a[3]).map(m => ({
		label: mobName(m[0]), icon: m[2] ? '★' : '', note: `${(m[3] / 100).toLocaleString('pt-BR')}%`, hint: `Nível ${m[1]}`, action: () => fazer(m[0]),
	}))]);
}
/** "Ver no Bestiário" e "Onde dropa": esmaecidas, com o motivo, quando nenhum monstro derruba a carta (caixa, missão, barraca). */
function porMonstro(id, x, y) {
	const src = cat?.get(id)?.src ?? NATURAL;
	const monstro = !!(src & 1 || src & 2), mapa = !!(src & 1);
	const best = UIManager.getComponent('BestiarioWindow'), atlas = WorldData.actions;
	return [
		{
			label: 'Ver no Bestiário', icon: '📖', disabled: !monstro || !best?.showMob,
			hint: !monstro ? 'Nenhum monstro derruba esta carta' : 'Abre o monstro que derruba esta carta',
			action: () => peloMonstro(id, x, y, 'Ver no Bestiário', false, mob => best.showMob(mob)),
		},
		{
			label: 'Onde dropa', icon: '🗺', disabled: !mapa || !atlas?.findMob,
			hint: !mapa ? 'Nenhum monstro de mapa derruba esta carta' : 'Abre o Atlas nos mapas do monstro que derruba esta carta',
			action: () => peloMonstro(id, x, y, 'Onde dropa', true, mob => atlas.findMob(mob)),
		},
	];
}

/**
 * Passar o mouse: o tooltip de item da carta. Clique direito (#1023): menu com Ver detalhe (o detalhe nativo, com o botão View)
 * e as entradas do registro único do ItemMenu (Mercado ▸; Editor de itens para o GM), Ver no Bestiário e Onde dropa (Atlas).
 * Shift+botão direito: o detalhe direto.
 */
function hover(node, id) {
	ItemTooltip.attach(node, asCard(id), { note: () => (bag(id) ? `Na mochila: ${fmt(bag(id))}` : '') });
	node.addEventListener('contextmenu', event => {
		event.preventDefault();
		const card = asCard(id);
		if (event.shiftKey) { ItemSlot.showInfo(card); return; }
		const reg = globalThis.__itemMenu?.extras;
		const entries = [
			{ title: cat?.get(id)?.name || `Carta #${id}` },
			{ label: 'Ver detalhe', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => ItemSlot.showInfo(card) },
			...(reg ? reg(card, 'album', 'meio') : []),
			'-',
			...porMonstro(id, event.clientX, event.clientY),
			...(reg ? reg(card, 'album', 'fim') : []),
		];
		ItemTooltip.hide();
		if (!PopupMenu.open(event.clientX, event.clientY, entries)) ItemSlot.showInfo(card);
	});
	return node;
}
const state = id => (isDone(id) ? 'full' : have(id) ? 'part' : 'none');
const badge = tier => el('span', `al-tier t${tier}`, TIERS[tier]);
function pips(id) {
	const box = el('div', 'al-pips'), n = need(id), h = Math.min(have(id), n);
	for (let i = 0; i < n; i++) box.append(el('i', i < h ? 'y' : ''));
	if (extra(id)) box.append(el('i', 'x'));
	return box;
}
const countText = id => (isDone(id) ? `✓ ${have(id)}${extra(id) ? ` (+${extra(id)} extras)` : ''}` : `${have(id)} de ${need(id)}`);
function tile(c) {
	const node = el('div', `al-card ${state(c.id)}${c.id === picked ? ' on' : ''}${natural(c) ? '' : ' loose'}`);
	node.dataset.id = c.id;
	node.append(badge(c.tier), hover(art(c.id, 'al-art', true), c.id), el('div', 'al-name', c.name.replace(/ Card$/, '')), pips(c.id), el('div', 'al-count', countText(c.id)));
	const n = missingOnly(c.id) || useful(c.id);
	if (n) node.append(el('span', 'al-inbag', `+${n}`));
	if (!natural(c)) node.append(el('span', 'al-loose', looseText(c)));
	node.addEventListener('click', () => pick(c.id));
	return node;
}

// ---------------------------------------------------------------- aba Cartas
function filtered() {
	const text = $('.al-search').value.trim().toLowerCase(), tier = $('.al-ftier').value, where = $('.al-cat').value, show = prefs.show;
	const match = c => !text || c.name.toLowerCase().includes(text) || String(c.id) === text;
	const list = [...cat.values()].filter(c => match(c) && (show === 'here' ? here?.cards.has(c.id) : text || show === 'all'
		|| (show === 'have' ? have(c.id) > 0 : show === 'loose' ? !natural(c) : show === 'done' ? isDone(c.id) : show === 'extra' ? extra(c.id) > 0 : show === 'bag' ? bag(c.id) > 0 : show === 'missing' ? !isDone(c.id) : have(c.id) > 0 && !isDone(c.id)))
		&& (tier === '' || c.tier === +tier) && (where === '' || c.where === +where));
	const close = c => (isDone(c.id) ? -1 : have(c.id) / need(c.id) + missingOnly(c.id) / need(c.id) / 2);
	if (prefs.sort === 'close') list.sort((a, b) => close(b) - close(a) || a.name.localeCompare(b.name));
	else if (prefs.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
	else list.sort((a, b) => a.id - b.id);
	return list;
}
/** Sem páginas: a lista inteira, com a arte carregando conforme rola. */
function drawCards() {
	const list = filtered(), grid = $('.al-grid');
	grid.className = `al-grid ${prefs.size}`;
	const empty = { have: 'Nenhuma carta guardada no álbum ainda.', loose: 'Todas as cartas com esses filtros têm fonte natural.', done: 'Nenhuma carta completa com esses filtros.', extra: 'Nenhuma carta com cópias além da meta.', bag: 'Nenhuma carta na mochila.', going: 'Nenhuma carta em andamento. Escolha "Faltando" para ver as que ainda não tem.', here: 'Nenhum monstro deste mapa derruba cartas com esses filtros.' }[prefs.show] || 'Nenhuma carta com esses filtros.';
	// As sem fonte natural vão por último, depois de um separador.
	const main = list.filter(natural), loose = list.filter(c => !natural(c)), shop = loose.filter(c => c.src & SHOP).length;
	const sep = el('div', 'al-sep');
	sep.append(el('b', '', `Sem fonte natural neste servidor · ${fmt(loose.length)} cartas`), el('small', '', `Nenhum monstro nem caixa dá estas cartas${shop ? `; ${fmt(shop)} aparecem só nas barracas da população` : ''}. Contam para o álbum normalmente.`));
	grid.replaceChildren(...(list.length ? [...main.map(tile), ...(loose.length ? [sep] : []), ...loose.map(tile)] : [el('div', 'al-empty', empty)]));
	$('.al-foot').textContent = `${fmt(list.length)} cartas${prefs.show === 'here' && here ? ` · ${mapName(here.map)}` : ''}`;
	root().querySelectorAll('.al-sizes button').forEach(b => b.classList.toggle('on', b.dataset.size === prefs.size));
}
/** #1193: a ficha não veio. No lugar do "Lendo…", um texto que deixa pedir de novo. */
let infoErr = false;
function retryNote(cls) {
	const n = el('div', cls, 'Sem resposta do servidor. Clique aqui para tentar de novo ↻');
	n.style.cursor = 'pointer';
	n.addEventListener('click', () => pick(picked));
	return n;
}
async function pick(id) {
	picked = id; info = null; infoErr = false; openMaps = new Set();
	root().querySelectorAll('.al-card').forEach(c => c.classList.toggle('on', +c.dataset.id === id));
	drawDetail();
	$('.al-detail').scrollTop = 0;
	try { const raw = await request(`get ${id}`); if (picked !== id) return; info = raw; drawDetail(); } catch (error) { if (picked === id) { infoErr = true; drawDetail(); } setMessage(error.message, 'error'); }
}
const perText = c => bonusText((cfg.per[c.where] || []).map(([k, v]) => [k, v * cfg.mult[c.tier]]));
function qtyBox(max, start = max) {
	const box = el('span', 'al-qty'), input = el('input');
	input.type = 'number'; input.min = 1; input.max = max; input.value = Math.max(1, Math.min(max, start));
	const clamp = d => { input.value = Math.max(1, Math.min(max, (+input.value || 1) + d)); box.onchange?.(); };
	input.addEventListener('input', () => box.onchange?.());
	box.append(btn('−', () => clamp(-1)), input, btn('+', () => clamp(1)));
	box.value = () => Math.max(1, Math.min(max, +input.value || 1));
	return box;
}
function description(id) {
	const box = el('div', 'al-desc'), inf = DB.getItemInfo(id);
	let text = inf?.identifiedDescriptionName || '';
	if (Array.isArray(text)) text = text.join('\n');
	try { box.innerHTML = DB.formatMsgToHtml(DB.formatDescriptionTags ? DB.formatDescriptionTags(text) : text); } catch (_e) { box.textContent = text.replace(/\^[0-9a-fA-F]{6}/g, ''); }
	// As cores do cliente são para fundo claro: escurecidas viram ilegíveis aqui.
	for (const node of box.querySelectorAll('[style*="color"], font[color]')) {
		const c = node.style.color || node.getAttribute('color'), m = c && (c.match(/\d+/g) || []).map(Number);
		const rgb = m?.length >= 3 ? m : /^#?[0-9a-f]{6}$/i.test(c || '') ? [0, 2, 4].map(i => parseInt(c.replace('#', '').slice(i, i + 2), 16)) : null;
		if (!rgb) continue;
		const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
		// ^000000 no RO quer dizer "volta à cor normal": aqui herda a cor do texto, não vira cinza.
		if (light < 40) node.style.removeProperty('color');
		else if (light < 140) node.style.color = `rgb(${rgb.map(v => Math.round(v + (255 - v) * 0.55)).join(',')})`;
		node.removeAttribute('color');
	}
	return text ? box : el('div', 'al-dim', 'Sem descrição no cliente.');
}
function zoom(id) {
	const box = $('.al-box'), big = art(id, 'al-art');
	box.className = 'al-box al-zoom';
	const img = big.querySelector('img');
	img.style.cssText = ''; big.className = '';
	box.replaceChildren(img, el('b', '', cat.get(id).name));
	box.onclick = closeDialog;
	$('.al-over').hidden = false;
}
function drawDetail() {
	const c = cat.get(picked), box = $('.al-detail');
	if (!c) { box.replaceChildren(el('div', 'al-empty', 'Escolha uma carta para ver o progresso, quem derruba e onde.')); return; }
	const head = el('div', 'al-head'), text = el('div');
	const where = el('p', '', `${CATS[c.where]} · ao completar: `);
	where.append(el('b', 'al-good', perText(c) || 'sem bônus'));
	text.append(el('h3', '', c.name), badge(c.tier), where);
	const progress = el('div', 'al-progress'), bar = el('div', 'al-bar'), fill = el('i');
	fill.style.width = `${Math.min(100, have(c.id) / need(c.id) * 100)}%`;
	bar.append(fill);
	progress.append(bar, el('small', isDone(c.id) ? 'al-good' : 'al-dim', `${isDone(c.id) ? `✓ Completa · ${fmt(have(c.id))} cópias${extra(c.id) ? ` (${fmt(extra(c.id))} além da meta)` : ''}` : `${fmt(have(c.id))} de ${fmt(need(c.id))} cópias`} · na mochila: ${fmt(bag(c.id))}`));
	text.append(progress);
	const pic = hover(art(c.id), c.id);
	pic.title = 'Ver a carta grande';
	pic.addEventListener('click', () => zoom(c.id));
	head.append(pic, text);
	const actions = el('div', 'al-actions'), canDep = useful(c.id);
	if (canDep) {
		const q = qtyBox(canDep, missingOnly(c.id) || canDep), label = btn('', () => deposit(c.id, q.value()), 'al-primary');
		q.onchange = () => { const n = q.value(), over = Math.max(0, have(c.id) + n - need(c.id)); label.textContent = `Depositar ${n} (${zeny(n * cfg.fee[0])})${over && cfg.extras ? ` · ${over} extra${over > 1 ? 's' : ''}` : ''}`; };
		q.onchange();
		actions.append(q, label);
	} else actions.append(el('span', 'al-dim', isDone(c.id) && !cfg.extras ? 'Completa: não precisa de mais cópias.' : 'Nenhuma cópia na mochila.'));
	if (have(c.id)) actions.append(btn('Sacar…', () => withdrawAsk(c.id)));
	const out = [head, actions, description(c.id)];
	const used = combos.filter(k => k.cards.includes(c.id));
	if (used.length) {
		out.push(el('h4', '', 'Combos com esta carta'));
		const chips = el('div', 'al-chips');
		for (const k of used) chips.append(btn(`${k.name}${data.active.includes(k.id) ? ' ✓' : ''}`, () => { prefs.tab = 'combos'; draw(); }, 'al-chip'));
		out.push(chips);
	}
	out.push(el('h4', '', 'Como conseguir'), howTo(c), el('h4', '', 'Quem derruba'), dropTable());
	const top = box.scrollTop;
	box.replaceChildren(...out);
	box.scrollTop = top;
}
/** Origens da carta neste servidor; sem fonte natural, um aviso à parte. */
function howTo(c) {
	const box = el('div', 'al-chips'), src = info?.src ?? c.src;
	if (src & 1) box.append(el('span', 'al-chip', 'Monstro em mapa'));
	if (src & 2) box.append(el('span', 'al-chip', 'Monstro de instância ou evento'));
	if (src & 4) box.append(el('span', 'al-chip', `Caixas${info?.boxes ? ` (${info.boxes})` : ''}`));
	if (src & SHOP) box.append(el('span', 'al-chip', `Barracas${info?.shop?.[0] ? `: ${zeny(info.shop[0])}${info.shop[1] > info.shop[0] ? ` a ${zeny(info.shop[1])}` : ''}` : ''}`));
	if (natural(c)) return box;
	const warn = el('div', 'al-warn');
	warn.append(el('b', '', 'Sem fonte natural neste servidor'), el('span', '', src & SHOP ? 'Nenhum monstro nem caixa dá esta carta: só aparece à venda nas barracas da população, quando aparece.' : 'Nenhum monstro, caixa ou barraca dá esta carta. Ela ainda conta para completar o álbum.'));
	if (box.children.length) warn.append(box);
	return warn;
}
/** Uma linha por monstro: chance, o mapa com mais deles e os botões. Os outros mapas abrem embaixo. */
function dropTable() {
	if (!info) return infoErr ? retryNote('al-empty') : el('div', 'al-empty', 'Lendo quem derruba…');
	if (!info.mobs.length) return el('div', 'al-empty', 'Nenhum monstro derruba esta carta. Ela vem de caixas, missões ou do Mercado.');
	const t = el('table', 'al-drops'), head = el('tr');
	head.append(el('th', '', 'Monstro'), el('th', '', 'Chance'), el('th', '', 'Onde'), el('th', '', ''));
	t.append(head);
	const actions = (map, mob, warp) => { const td = el('td'); if (warp) td.append(btn('Ir', () => travel(map)), btn('Caçar', () => travel(map, [mob]), 'al-primary')); else td.append(el('span', 'al-dim', 'sem teleporte')); return td; };
	const mapped = info.mobs.filter(m => m[4].length), loose = info.mobs.filter(m => !m[4].length);
	for (const [mob, level, mvp, rate, where, mine = rate] of mapped) {
		const tr = el('tr'), who = el('td', 'al-mob'), place = el('td', 'al-where'), [map, qty, warp] = where[0];
		who.dataset.mob = mob;
		who.append(el('b', mvp ? 'al-mvp' : '', `${mobName(mob)}${mvp ? ' · MVP' : ''}`), el('small', '', `nível ${level}`));
		place.append(mapCell(map), el('small', '', ` · ${fmt(qty)}×`));
		const key = `${mob}`;
		if (where.length > 1) place.append(btn(openMaps.has(key) ? 'menos' : `+${where.length - 1}`, () => { openMaps.has(key) ? openMaps.delete(key) : openMaps.add(key); drawDetail(); }, 'al-more'));
		const rateCell = el('td', 'al-rate');
		rateCell.append(DropChance.node(rate, mine, 'c'));
		tr.append(who, rateCell, place, actions(map, mob, warp));
		t.append(tr);
		if (openMaps.has(key)) for (const [m2, q2, w2] of where.slice(1)) {
			const sub = el('tr', 'al-sub'), p2 = el('td', 'al-where');
			p2.append(mapCell(m2), el('small', '', ` · ${fmt(q2)}×`));
			sub.append(el('td'), el('td'), p2, actions(m2, mob, w2));
			t.append(sub);
		}
	}
	if (loose.length) {
		const tr = el('tr', 'al-nomap'), td = el('td');
		td.colSpan = 4;
		td.textContent = `Também derrubam, fora de mapa (instância ou evento): ${loose.map(([mob, , mvp, rate, , mine = rate]) => `${mobName(mob)}${mvp ? ' (MVP)' : ''} ${DropChance.text(rate, mine, 'c')}`).join(', ')}`;
		tr.append(td); t.append(tr);
	}
	return t;
}

// ---------------------------------------------------------------- operações
function apply(id, r) { data.have[id] = r.have; data.bag[id] = r.bag; data.zeny = r.zeny; }
const deposit = (id, n) => act(async () => {
	const was = isDone(id), r = await request(`dep ${id} ${n}`);
	apply(id, r);
	setMessage(r.text, 'good');
	if (!was && isDone(id)) screenToast({ icon: ItemSlot.img(asCard(id)), cls: 'fav', title: `Álbum: ${cat.get(id).name} completa!`, text: perText(cat.get(id)) });
	busy = false; await refresh(true);
});
function dialog(title, body, buttons, wide = false) {
	const box = $('.al-box'), row = el('div', 'al-buttons');
	box.className = `al-box${wide ? ' wide' : ''}`; box.onclick = null;
	row.append(...buttons, btn(buttons.length ? 'Cancelar' : 'Fechar', closeDialog));
	box.replaceChildren(el('h3', '', title), ...body, row);
	$('.al-over').hidden = false;
}
function closeDialog() { $('.al-over').hidden = true; ItemTooltip.hide(); if (bagDirty) bagChanged(200); }
function withdrawAsk(id) {
	const c = cat.get(id), q = qtyBox(have(id), extra(id) || 1), warn = el('p', 'al-mvp');
	q.onchange = () => {
		const left = have(id) - q.value(), lose = [];
		if (isDone(id) && left < need(id)) lose.push(`o bônus da carta (${perText(c)})`);
		for (const k of combos) if (data.active.includes(k.id) && k.cards.includes(id) && left < comboNeed(k, id)) lose.push(`o combo ${k.name}`);
			else if (data.active.includes(k.id) && k.cards.includes(id) && comboLevel(k, x => (x === id ? left : have(x))) < comboLevel(k)) lose.push(`o nível ${comboLevel(k)} do combo ${k.name}`);
		warn.textContent = lose.length ? `Você perde ${lose.join(' e ')} até depositar de novo.` : '';
	};
	q.onchange();
	dialog(`Sacar ${c.name}`, [el('p', '', `A carta vai para a mochila de quem está jogando. Custa ${zeny(cfg.fee[1])} por cópia.${extra(id) ? ` Você tem ${extra(id)} além da meta: sacar essas não tira o bônus da carta.` : ''}`), q, warn],
		[btn('Sacar', () => { const n = q.value(); closeDialog(); act(async () => { const r = await request(`wd ${id} ${n}`); apply(id, r); setMessage(r.text, 'good'); busy = false; await refresh(true); }); }, 'al-primary')]);
}
/**
 * Manda o lote em partes: cada comando vai pelo chat e tem no máximo 255 letras (cerca de 20 cartas por parte).
 * Cada parte é tudo ou nada no servidor; se uma falhar, para e diz o que já entrou.
 */
async function depositMany(sel) {
	const parts = [];
	let line = '';
	for (const p of sel) {
		const pair = `${p.c.id}:${p.n}`;
		if (line && `depm ${line},${pair}`.length > 240) { parts.push(line); line = ''; }
		line = line ? `${line},${pair}` : pair;
	}
	if (line) parts.push(line);
	let cards = 0, copies = 0;
	try {
		for (let i = 0; i < parts.length; i++) {
			if (parts.length > 1) setMessage(`Depositando parte ${i + 1} de ${parts.length}…`);
			await request(`depm ${parts[i]}`);
			for (const pair of parts[i].split(',')) { cards++; copies += +pair.split(':')[1]; }
		}
		setMessage(`Depositou ${fmt(copies)} cópias de ${fmt(cards)} cartas.`, 'good');
	} catch (error) {
		setMessage(`${cards ? `Depositou ${fmt(copies)} cópias de ${fmt(cards)} cartas e parou: ` : ''}${error.message}`, 'error');
	}
	busy = false;
	await refresh(true);
}
/** Depositar várias da mochila, com a taxa total. `only` limita a um combo. */
function bagAsk(only = null) {
	const list = el('div', 'al-list'), total = el('p'), extrasBox = el('label'), extrasCheck = el('input');
	extrasCheck.type = 'checkbox';
	extrasCheck.checked = true;  // pedido do usuário: extras entram por padrão (só aparece com extras liberados)
	extrasBox.append(extrasCheck, 'Incluir cópias além da meta (extras)');
	extrasBox.hidden = !cfg.extras || !!only;
	let rows = [];
	const build = () => {
		rows = [...cat.values()].filter(c => (!only || only.cards.includes(c.id)) && bag(c.id))
			.map(c => ({ c, n: only ? comboGive(only, c.id) : extrasCheck.checked ? useful(c.id) : missingOnly(c.id) })).filter(r => r.n > 0);
		list.replaceChildren(...rows.map(r => {
			const label = el('label'), box = el('input');
			box.type = 'checkbox'; box.checked = true; box.addEventListener('change', sum); r.box = box;
			const tag = !only && have(r.c.id) + r.n > need(r.c.id) ? el('small', 'al-dim', ` (${Math.max(0, have(r.c.id) + r.n - need(r.c.id))} extra)`) : '';
			label.append(box, hover(ItemSlot.img(asCard(r.c.id)), r.c.id), el('span', 'al-lname', r.c.name), badge(r.c.tier), el('b', '', `+${r.n}`), tag);
			return label;
		}));
		if (!rows.length) list.append(el('div', 'al-empty', only ? 'A mochila não tem cartas que faltam neste combo.' : 'A mochila não tem cartas que o álbum precisa.'));
		sum();
	};
	const sum = () => { const sel = rows.filter(r => r.box.checked), n = sel.reduce((s, r) => s + r.n, 0); total.textContent = `${fmt(n)} cópias de ${fmt(sel.length)} cartas · taxa ${zeny(n * cfg.fee[0])} · você tem ${zeny(data.zeny)}`; return sel; };
	extrasCheck.addEventListener('change', build);
	build();
	const next = only && comboNext(only);
	dialog(only ? `Depositar para ${only.name}${next.level && next.next ? `: nível ${next.next}` : ''}` : 'Depositar da mochila', [el('p', '', 'Por padrão entram só as cópias que faltam. Desmarque as que quiser guardar.'), extrasBox, list, total],
		[btn('Depositar', () => { const sel = sum(); closeDialog(); if (sel.length) act(() => depositMany(sel)); }, 'al-primary')]);
}

// ---------------------------------------------------------------- aba Combos
const comboMissing = k => k.cards.reduce((s, id) => s + Math.max(0, comboNeed(k, id) - have(id)), 0);
/** Cartas (distintas) do combo que ainda não têm as cópias pedidas. */
const comboShort = k => k.cards.filter(id => have(id) < comboNeed(k, id)).length;
/** Fração das cópias pedidas que já estão no álbum (0 a 1). */
const comboProgress = k => {
	let got = 0, need = 0;
	for (const id of k.cards) { const n = comboNeed(k, id); need += n; got += Math.min(have(id), n); }
	return need ? got / need : 0;
};
/** Quantas a mochila pode dar para o próximo passo do combo: completar ou, já completo, subir de nível (#1587). */
const comboGive = (k, id, level = comboLevel(k)) => Math.max(0, Math.min(useful(id), comboTarget(k, id, level) - have(id)));
const comboCanDeposit = k => { const level = comboLevel(k); return k.cards.some(id => bag(id) && comboGive(k, id, level) > 0); };
// filtros da aba (#372): o número de cada um segue a busca
const COMBO_FILTERS = [
	['all', 'Todos', () => true],
	['done', 'Completos', k => !comboMissing(k)],
	['ready', 'Prontos para ativar', k => !comboMissing(k) && !data.active.includes(k.id)],
	['one', 'Falta 1 carta', k => comboShort(k) === 1],
	['bag', 'Na mochila', comboCanDeposit],
	['partial', 'Já comecei', k => comboMissing(k) > 0 && k.cards.some(id => have(id))],
	['none', 'Sem nenhuma', k => !k.cards.some(id => have(id))],
	['active', 'Ativos', k => data.active.includes(k.id)],
];
const COMBO_SORTS = [['close', 'Mais perto de completar'], ['name', 'Nome'], ['size', 'Menos cartas'], ['level', 'Maior nível']];
const COMBO_VIEWS = [['grid', 'Alinhados', 'Combo de 9 cartas ou mais ocupa duas colunas'], ['cols', 'Encaixados', 'Todos os cards com a mesma largura']];
/** Assunto do bônus (#1496): o filtro e a cor da etiqueta. Todo tipo do KINDS está em um só; o test-album-combos.mjs confere. */
const COMBO_TIPOS = [
	['fis', 'Ataque físico', '--ui-bad', ['ATK', 'HIT', 'STR', 'CRIT', 'ASPD %', 'ATK %', 'Dano crítico %', 'Dano corpo a corpo %', 'Ignora DEF %', 'Dano em todos os tamanhos %', 'Área do ataque básico', 'Dano em monstro com pouca vida %', 'ATK e MATK de dia %']],
	['dist', 'À distância', '--ui-warn', ['Dano à distância %', 'DEX']],
	['mag', 'Mágico', '--ui-info', ['MATK', 'INT', 'MATK %', 'Ignora MDEF %', 'Dano mágico %', 'Conjuração variável %', 'Pós-conjuração %', 'Meteor Storm no ataque (0,1%)']],
	['alvo', 'Contra tipos', '--ui-trait', ['Dano contra Demônio %', 'Dano contra Morto-vivo %', 'Dano contra Dragão %', 'Dano contra chefes %', 'Dano mágico contra Dragão %']],
	['def', 'Defesa e vida', '--ui-ok', ['Max HP', 'DEF', 'MDEF', 'FLEE', 'VIT', 'Perfect Dodge', 'Max HP %', 'Regeneração de HP %', 'Redução de dano de chefes %', 'Segunda chance (min)', 'Max HP à noite %', 'Redução de dano de chefes à noite %']],
	['sup', 'SP, cura e movimento', '--ui-ac', ['Max SP', 'AGI', 'Max SP %', 'Regeneração de SP %', 'Velocidade de movimento %', 'Poder de cura %', 'Custo de SP %', 'HP por abate', 'SP por abate', 'HP e SP por abate (0,1%)']],
	['caca', 'Caça e ganhos', '--ui-spark', ['Chance de drop %', 'EXP %', 'Dust de MVP %', 'Caixas raras %', 'Drops de MVP %', 'Chance de carta %', 'Etel Dust por monstro (0,01%)', 'Material poupado %', 'Dust da Reciclagem %', 'Peso por carta repetida', 'Peso extra']],
	['todos', 'Todos os atributos', '--ui-tx-3', ['Todos os atributos', 'LUK']],
];
const TIPO_DE = new Map(COMBO_TIPOS.flatMap(t => t[3].map(n => [n, t])));
const comboTipos = k => new Set(k.bonus.map(([n]) => TIPO_DE.get(n)?.[0]));
/** Combo de 9 cartas ou mais ocupa duas colunas: assim nenhum passa de duas fileiras e a grade fica alinhada. */
const comboWide = k => k.cards.length > 8;
/** Seções da aba (#1509): o que está ligado, os favoritos, o que já dá para ligar e o que ainda pede carta. Cada combo está em uma só. */
const COMBO_SECTIONS = [
	['on', 'Ativos', k => data.active.includes(k.id)],
	['fav', 'Favoritos', k => isFav(k)],
	['ready', 'Prontos para ativar', k => !comboMissing(k)],
	['miss', 'Faltam cartas', () => true],
];
const comboSection = k => COMBO_SECTIONS.find(([, , fn]) => fn(k))[0];
const isFav = k => prefs.comboFavs.includes(k.id);
function toggleFav(k) {
	prefs.comboFavs = isFav(k) ? prefs.comboFavs.filter(id => id !== k.id) : [...prefs.comboFavs, k.id];
	prefs.save?.();
	updateCombos();
}
function favButton(k) {
	const on = isFav(k), b = btn(on ? '★' : '☆', () => toggleFav(k), `al-fav${on ? ' on' : ''}`);
	b.title = on ? 'Tirar dos favoritos' : 'Favoritar: aparece antes dos outros';
	b.setAttribute('aria-pressed', on);
	return b;
}
let comboFav = false;   // só favoritos
let comboQ = '', comboTipo = '', comboTroca = 0, comboUm = 0, comboLista = [];
const comboNodes = new Map();   // id -> { sig, node }: o card só é refeito quando algo dele muda
const comboText = k => `${k.name} ${k.cards.map(id => cat.get(id)?.name || '').join(' ')} ${bonusText(k.bonus)} ${k.bonus.map(([n]) => n).join(' ')}`.toLowerCase();
const comboOf = id => combos.find(k => k.id === id);

/** Etiqueta de estado: [texto, classe]. */
function comboState(k) {
	const missing = comboMissing(k), on = data.active.includes(k.id);
	return on && !comboSlot(k) ? ['Acima do limite', ''] : on ? (missing ? ['Pausado', 'off'] : ['Ativo', 'on']) : missing ? [`Faltam ${missing}`, ''] : ['Pronto', 'ok'];
}
function comboBonusTags(k) {
	const box = el('div', 'al-kbonus');
	for (const pair of comboBonus(k)) {
		const tag = el('span', FRASE[pair[0]] ? 'fx' : '', bonusText([pair]));
		tag.style.setProperty('--c', `var(${TIPO_DE.get(pair[0])?.[2] || '--ui-line'})`);
		box.append(tag);
	}
	if (k.script || !k.bonus.length) box.append(el('span', '', k.script ? 'Script próprio' : 'Sem bônus'));
	return box;
}
/** Nível, barra e o que falta para o próximo. A explicação inteira é o tooltip da linha (comboTip). */
function comboProgressLine(k) {
	const { level, next, short } = comboNext(k), evolui = comboCommons(k).length > 0, row = el('div', 'al-kline'), fill = el('i');
	const prog = el('div', `ui-progress${next ? '' : ' ok'}`), goal = k.cards.reduce((s, id) => s + comboTarget(k, id, level), 0);
	const got = k.cards.reduce((s, id) => s + Math.min(have(id), comboTarget(k, id, level)), 0), pct = evoPct(level);
	fill.style.setProperty('--v', `${Math.floor(got / (goal || 1) * 100)}%`);
	prog.append(fill);
	row.dataset.tipCombo = k.id;
	row.append(el('small', `al-lvl l${Math.max(1, level)}`, evolui ? `Nível ${level} de 3${pct ? ` (+${pct}%)` : ''}` : 'Só MVP'), prog,
		el('small', 'al-dim', !level || !evolui ? `${k.cards.length - comboShort(k)} de ${k.cards.length} cartas` : next ? `${short.length > 1 ? `faltam ${short.length} cartas` : 'falta 1 carta'} para o nível ${next}` : 'nível máximo'));
	return row;
}
const comboTip = createTip('combo', { selector: '[data-tip-combo]', idOf: n => +n.dataset.tipCombo, follow: true });
const TIP_ROWS = 8;
const tipRow = (name, value, mid = '', cls = '') => {
	const row = el('div', 'row');
	row.append(el('span', `t${cls && ` ${cls}`}`, name));
	if (mid) row.append(el('span', 'm', mid));
	row.append(el('span', `r${cls && ` ${cls}`}`, value));
	return row;
};
comboTip.addSection({ id: 'head', order: 0, label: 'Nome e nível', render(id) {
	const k = comboOf(id);
	if (!k) return null;
	const { level, next } = comboNext(k), h = el('div', 'h'), n = el('div', 'n'), pct = evoPct(level);
	n.append(el('b', '', k.name), el('div', 'l1', !comboCommons(k).length ? 'Só cartas de MVP: não sobe de nível' : `Nível ${level} de 3${pct ? ` · bônus +${pct}%` : ''}${level && !next ? ' · máximo' : ''}`));
	h.append(n);
	return h;
} });
comboTip.addSection({ id: 'short', order: 10, label: 'O que falta', render(id, ctx) {
	const k = comboOf(id), { level, next, short } = k ? comboNext(k) : {};
	if (!next) return null;
	const s = section(level ? `Falta para o nível ${next}` : 'Falta para completar', `${short.length} ${short.length > 1 ? 'cartas' : 'carta'}`), list = ctx.full ? short : short.slice(0, TIP_ROWS);
	for (const c of list) s.append(tipRow(cat.get(c)?.name.replace(/ Card$/, '') || `#${c}`, `${have(c)}/${comboTarget(k, c, level)}`, bag(c) ? `na mochila: ${fmt(bag(c))}` : ''));
	if (short.length > list.length) s.append(el('div', 'more', `e mais ${short.length - list.length}`));
	if (next === 3 && !cfg.extras) s.append(el('div', 'note', 'O álbum está configurado para não guardar cópias além da meta: por enquanto não dá para chegar ao nível 3.'));
	return s;
} });
comboTip.addSection({ id: 'bonus', order: 20, label: 'Bônus', render(id) {
	const k = comboOf(id), { level, next } = k ? comboNext(k) : {}, grow = k?.bonus.filter(([n]) => CRESCE.has(n)) || [];
	if (!k || !comboCommons(k).length) return null;
	const s = section('Bônus', level && next ? `nível ${level} → ${next}` : ''), now = comboBonus(k, level), then = comboBonus(k, next || level);
	k.bonus.forEach(([n], i) => {
		if (!CRESCE.has(n)) return;
		const text = v => `${v < 0 ? '-' : '+'}${fmt(Math.abs(v))}${/%$/.test(n) ? '%' : ''}`;
		s.append(tipRow(n.replace(/ %$/, ''), level && next ? `${text(now[i][1])} → ${text(then[i][1])}` : text(then[i][1])));
	});
	if (grow.length < k.bonus.length || k.script) s.append(el('div', 'more', grow.length ? 'Os outros efeitos ficam iguais em todo nível.' : 'O efeito deste combo é igual em todo nível.'));
	return s;
} });
comboTip.addSection({ id: 'levels', order: 30, label: 'Cópias de cada nível', render(id) {
	const k = comboOf(id), commons = k ? comboCommons(k) : [];
	if (!commons.length) return null;
	const s = section('Cópias de cada carta'), level = comboLevel(k), tiers = [[1, 'comum'], [2, 'chefe']].map(([t, name]) => [commons.find(c => cat.get(c)?.tier === t), name]).filter(([c]) => c);
	for (const lv of [1, 2, 3]) s.append(tipRow(`${level >= lv ? '✓ ' : ''}Nível ${lv}${evoPct(lv) ? ` (+${evoPct(lv)}%)` : ''}`, tiers.map(([c, name]) => [name, lv === 1 ? comboNeed(k, c) : need(c) * (lv - 1)]).map(([name, n], _i, all) => (all.length > 1 ? `${name} ${n}` : `${n} de cada`)).join(', '), '', level >= lv ? 'ok' : ''));
	if (commons.length < k.cards.length) s.append(el('div', 'more', 'Da carta de MVP basta 1 em todos os níveis.'));
	return s;
} });
comboTip.addSection({ id: 'foot', order: 99, label: 'Atalhos', render(id, ctx) {
	const k = comboOf(id);
	return k && !ctx.pinned && comboNext(k).short.length > TIP_ROWS ? footer('combo') : null;
} });
function comboMini(k, id, big = false) {
	const level = comboLevel(k), n = comboNeed(k, id), goal = comboTarget(k, id, level), mini = el('div', `al-mini ${have(id) >= n ? 'full' : have(id) ? 'part' : 'none'}${cat.get(id)?.tier === 3 ? ' mvp' : ''}`);
	mini.append(hover(art(id, 'al-art', true), id));
	if (big) mini.append(el('b', '', cat.get(id)?.name.replace(/ Card$/, '') || `#${id}`));
	mini.append(el('div', have(id) >= goal ? 'al-good' : level ? 'al-next' : '', `${Math.min(have(id), goal)}/${goal}`));   // vai até a meta do próximo nível (#1587)
	mini.addEventListener('click', () => { comboClose(false); prefs.tab = 'cards'; draw(); pick(id); });
	return mini;
}
/** Botões do combo. O lugar do "Depositar" é o mesmo do texto das cópias: nada anda quando a mochila muda. */
function comboActions(k) {
	const row = el('div', 'al-kacts'), on = data.active.includes(k.id), waiting = comboTroca === k.id, level = comboLevel(k), list = comboCommons(k);
	const goals = level && list.length ? [...new Set(list.map(id => comboTarget(k, id, level)))].sort((a, b) => b - a) : [k.need];
	const left = comboCanDeposit(k) ? Object.assign(btn('Depositar', () => bagAsk(k)), { title: level ? 'Depositar as cartas da mochila que faltam para o próximo nível' : 'Depositar as cartas da mochila que faltam neste combo' }) : el('small', 'al-dim', `${goals.join(' ou ')} ${goals[0] > 1 ? 'cópias' : 'cópia'} de cada`);
	row.append(left, el('p'));
	if (cfg.gm) row.append(btn('Editar', () => comboEditor(k)));
	const locked = !on && comboMissing(k) > 0;   // cinza, e não a cor do tema apagada: de longe tem de dar para ver o que dá para ligar
	row.append(Object.assign(btn(on ? 'Desativar' : waiting ? 'Cancelar' : 'Ativar', () => toggleCombo(k, !on), on || waiting || locked ? 'main' : 'main al-primary'), { disabled: locked }));
	return row;
}
function comboCard(k) {
	const [state, tone] = comboState(k);
	const level = comboLevel(k), sig = JSON.stringify([k.name, k.need, k.cards.map(id => { const n = comboTarget(k, id, level); return [Math.min(have(id), n), n]; }), bonusText(comboBonus(k, level)), level, state, comboCanDeposit(k), comboTroca === k.id, isFav(k), cfg.gm, cfg.extra]);
	const old = comboNodes.get(k.id);
	if (old?.sig === sig) return old.node;
	const node = el('div', `al-kcard ${tone === 'on' ? 'active' : comboMissing(k) ? 'miss' : 'done'}${comboWide(k) ? ' wide' : ''}`), head = el('div', 'al-khead'), name = el('b', '', k.name), row = el('div', 'al-row');
	name.title = `${k.name}: ver grande, um a um`;
	name.addEventListener('click', () => comboOpen(k));
	head.append(favButton(k), name, el('span', `al-kstate ${tone}`, state));
	row.append(...k.cards.map(id => comboMini(k, id)));
	node.append(head, comboBonusTags(k), comboProgressLine(k), row, comboActions(k));
	comboNodes.set(k.id, { sig, node });
	return node;
}

function drawCombos() {
	if (!COMBO_FILTERS.some(([v]) => v === prefs.comboShow)) prefs.comboShow = 'all';
	if (!COMBO_SORTS.some(([v]) => v === prefs.comboSort)) prefs.comboSort = 'close';
	if (!COMBO_VIEWS.some(([v]) => v === prefs.comboView)) prefs.comboView = 'grid';
	if (!$('.al-kscroll')) buildCombos();
	updateCombos();
}
/** Monta a aba uma vez só; daí em diante o updateCombos troca o que mudou. Rolagem, busca e foco continuam onde estavam. */
function buildCombos() {
	const slots = el('div', 'al-slots'), bar = el('div', 'al-toolbar al-ctool'), chips = el('div', 'al-cchips'), scroll = el('div', 'al-kscroll'), one = el('div', 'al-um'), search = el('input');
	const select = (cls, title, list, value, set) => {
		const s = el('select', cls);
		s.title = title;
		for (const [v, t] of list) { const o = el('option', '', t); o.value = v; s.append(o); }
		s.value = value;
		s.addEventListener('change', () => { set(s.value); prefs.save?.(); updateCombos(true); });
		return s;
	};
	search.type = 'search'; search.placeholder = 'Buscar combo, carta ou bônus'; search.value = comboQ;
	search.addEventListener('input', () => { comboQ = search.value; updateCombos(true); });
	const views = el('span', 'ui-seg al-kviews');
	for (const [v, t, tip] of COMBO_VIEWS) {
		const b = btn(t, () => { prefs.comboView = v; prefs.save?.(); updateCombos(); });
		b.dataset.view = v; b.title = tip;
		views.append(b);
	}
	bar.append(UiTheme.search(search), select('al-kshow', 'Mostrar', COMBO_FILTERS, prefs.comboShow, v => { prefs.comboShow = v; }), select('al-ksort', 'Ordem', COMBO_SORTS, prefs.comboSort, v => { prefs.comboSort = v; }), views);
	if (cfg.gm) bar.append(Object.assign(btn('+ Novo', () => comboEditor(), 'al-primary'), { title: 'Criar um combo' }));
	const fav = btn('', () => { comboFav = !comboFav; updateCombos(true); }, 'ui-chip al-favchip');
	fav.title = 'Mostrar só os favoritos';
	fav.append(el('span', '', '★ Favoritos'), el('em'));
	chips.append(fav);
	for (const [v, t] of [['', 'Todos'], ...COMBO_TIPOS]) {
		const b = btn('', () => { comboTipo = v; updateCombos(true); }, 'ui-chip');
		b.dataset.tipo = v;
		b.append(el('span', '', t), el('em'));
		chips.append(b);
	}
	for (const [id, title] of COMBO_SECTIONS) {
		const section = el('section', `al-sec ${id}`), h = el('h4');
		h.title = 'Recolher ou abrir';
		h.append(el('i'), el('span', '', title), el('em'));
		h.addEventListener('click', () => { prefs.comboClosed = prefs.comboClosed.includes(id) ? prefs.comboClosed.filter(x => x !== id) : [...prefs.comboClosed, id]; prefs.save?.(); updateCombos(); });
		section.append(h, el('div', 'al-kcards'));
		scroll.append(section);
	}
	scroll.append(el('div', 'al-empty'));
	comboNodes.clear();
	$('.al-wide').replaceChildren(slots, bar, chips, scroll, one);
}
/** O primeiro card à vista que vai continuar na mesma seção: a lista se ajusta por ele, e o que se está olhando não anda. */
function comboAnchor() {
	const scroll = $('.al-kscroll'), top = scroll.getBoundingClientRect().top;
	if (!scroll.scrollTop) return null;
	for (const k of comboLista) {
		const node = comboNodes.get(k.id)?.node, box = node?.isConnected && node.getBoundingClientRect();
		if (box && box.bottom > top + 40 && node.closest('.al-sec').classList.contains(comboSection(k))) return { id: k.id, y: box.top };
	}
	return null;
}
/** `top`: a lista mudou por escolha do jogador (busca, filtro, ordem), então começa do alto. */
function updateCombos(top = false) {
	const q = comboQ.trim().toLowerCase(), wide = $('.al-wide'), scroll = wide.querySelector('.al-kscroll'), anchor = top ? null : comboAnchor();
	const base = combos.filter(k => (!q || comboText(k).includes(q)) && (!comboFav || isFav(k)));
	const show = wide.querySelector('.al-kshow');
	COMBO_FILTERS.forEach(([, t, fn], i) => { show.options[i].textContent = `${t} (${fmt(base.filter(fn).length)})`; });
	const found = base.filter(COMBO_FILTERS.find(([v]) => v === prefs.comboShow)[2]);
	for (const b of wide.querySelectorAll('.al-cchips [data-tipo]')) {
		b.classList.toggle('on', b.dataset.tipo === comboTipo);
		b.querySelector('em').textContent = fmt(b.dataset.tipo ? found.filter(k => comboTipos(k).has(b.dataset.tipo)).length : found.length);
	}
	const favs = wide.querySelector('.al-favchip');
	favs.classList.toggle('on', comboFav);
	favs.querySelector('em').textContent = fmt(combos.filter(isFav).length);
	for (const b of wide.querySelectorAll('.al-kviews button')) b.classList.toggle('on', b.dataset.view === prefs.comboView);
	const name = (a, b) => a.name.localeCompare(b.name), close = (a, b) => comboProgress(b) - comboProgress(a) || comboMissing(a) - comboMissing(b) || name(a, b);
	const sorted = found.filter(k => !comboTipo || comboTipos(k).has(comboTipo))
		.sort({ name, size: (a, b) => a.cards.length - b.cards.length || name(a, b), level: (a, b) => comboLevel(b) - comboLevel(a) || close(a, b) }[prefs.comboSort] || close);
	comboLista = [];
	for (const [id] of COMBO_SECTIONS) {
		const list = sorted.filter(k => comboSection(k) === id), section = wide.querySelector(`.al-sec.${id}`);
		section.hidden = !list.length;
		section.classList.toggle('closed', prefs.comboClosed.includes(id));
		section.querySelector('em').textContent = id === 'on' ? `${data.active.length} de ${comboLimit()}` : fmt(list.length);
		CardGrid.show(section.querySelector('.al-kcards'), list.map(comboCard), { wide: prefs.comboView === 'grid' && id !== 'on' });   // ativos sempre com a mesma largura: cabem numa linha só
		comboLista.push(...list);
	}
	wide.querySelector('.al-empty').textContent = comboLista.length ? '' : comboFav && !prefs.comboFavs.length ? 'Nenhum favorito ainda: clique na estrela de um combo.' : q ? 'Nenhum combo com essa busca neste filtro.' : 'Nenhum combo com esse filtro.';
	if (top) scroll.scrollTop = 0;
	else if (anchor) scroll.scrollTop += comboNodes.get(anchor.id).node.getBoundingClientRect().top - anchor.y;
	drawSlots();
	comboTip.redraw();
	if (comboUm) { const k = comboOf(comboUm); if (k) drawOne(k); else comboClose(); }
}
/** Vagas dos combos ativos: sempre todas no lugar, cheias ou não. */
function drawSlots() {
	const box = $('.al-slots'), active = data.active.map(comboOf).filter(Boolean), total = Math.max(comboLimit(), active.length);
	if (comboTroca && (!comboFull() || !comboOf(comboTroca))) comboTroca = 0;
	box.classList.toggle('troca', !!comboTroca);
	box.style.setProperty('--n', Math.min(total, 6));
	box.replaceChildren(...Array.from({ length: total }, (_, i) => {
		const k = active[i], slot = el('div', `al-slot${k ? '' : ' free'}`), name = el('span', '', k ? k.name : 'Vaga livre');
		slot.append(name);
		if (!k) return slot;
		const paused = comboMissing(k) > 0, over = !comboSlot(k);
		if (paused || over) slot.classList.add('off');
		name.title = `${k.name}${paused ? ' (pausado: falta carta)' : over ? ' (acima do limite, não conta)' : ''}: ${bonusText(comboBonus(k)) || 'script próprio'}`;
		name.addEventListener('click', () => comboFind(k));
		slot.append(btn(comboTroca ? 'Trocar' : 'Tirar', () => (comboTroca ? swapCombo(k, comboOf(comboTroca)) : toggleCombo(k, false))));
		return slot;
	}));
}
/** Leva a lista até o card (tirando os filtros, se ele estiver escondido) e o destaca por um instante. */
function comboFind(k) {
	if (!comboLista.includes(k)) {
		comboQ = ''; comboTipo = ''; comboFav = false; prefs.comboShow = 'all';
		const input = $('.al-ctool input');
		input.value = ''; $('.al-kshow').value = 'all';
		updateCombos();
	}
	const node = comboNodes.get(k.id)?.node, scroll = $('.al-kscroll'), shut = comboSection(k);
	if (prefs.comboClosed.includes(shut)) { prefs.comboClosed = prefs.comboClosed.filter(x => x !== shut); prefs.save?.(); updateCombos(); }
	if (!node?.isConnected) return;
	scroll.scrollTop += node.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 10;
	node.classList.add('found');
	setTimeout(() => node.classList.remove('found'), 1500);
}
// ---- um a um: o combo grande no lugar da lista, com ← e →
function comboOpen(k) { comboUm = k.id; ItemTooltip.hide(); $('.al-wide').classList.add('um'); drawOne(k); $('.al-um-body').scrollTop = 0; }
function comboClose(find = true) {
	if (!comboUm) return;
	const k = comboOf(comboUm);
	comboUm = 0;
	ItemTooltip.hide();
	$('.al-wide').classList.remove('um');
	$('.al-um')?.replaceChildren();
	if (find && k) comboFind(k);
}
function comboStep(step) {
	const i = comboLista.findIndex(k => k.id === comboUm), k = comboLista[(i + step + comboLista.length) % comboLista.length];
	if (k) comboOpen(k);
}
function drawOne(k) {
	const [state, tone] = comboState(k), head = el('div', 'al-um-head'), body = el('div', 'al-um-body'), row = el('div', 'al-row'), i = comboLista.indexOf(k), top = $('.al-um-body')?.scrollTop || 0;
	head.append(Object.assign(btn('←', () => comboStep(-1)), { title: 'Anterior (seta para a esquerda)' }), el('span', 'n', i < 0 ? '' : `${i + 1} de ${comboLista.length}`), Object.assign(btn('→', () => comboStep(1)), { title: 'Próximo (seta para a direita)' }),
		favButton(k), el('b', '', k.name), el('span', `al-kstate ${tone}`, state), Object.assign(btn('Voltar', () => comboClose()), { title: 'Voltar aos cards (Esc)' }));
	row.append(...k.cards.map(id => comboMini(k, id, true)));
	body.append(comboBonusTags(k), comboProgressLine(k), comboActions(k), row);
	$('.al-um').replaceChildren(head, body);
	body.scrollTop = top;
}
const comboFull = () => data.active.length >= comboLimit();
/** Com as vagas cheias, "Ativar" pede para escolher nas vagas quem sai; clicar de novo desiste. */
function toggleCombo(k, on) {
	if (on && comboFull()) {
		comboTroca = comboTroca === k.id ? 0 : k.id;
		updateCombos();
		if (comboTroca) { if (comboUm) comboClose(); setMessage(`${comboLimit() > 1 ? `As ${comboLimit()} vagas estão cheias` : 'A vaga está cheia'}. Escolha em cima quem sai para ${k.name} entrar.`, 'warn'); }
		return;
	}
	act(async () => { data.active = (await request(`combo ${on ? 'on' : 'off'} ${k.id}`)).active; setMessage(on ? `${k.name} ativado.` : `${k.name} desativado.`, 'good'); busy = false; await refresh(true); });
}
/** Tira um e põe o outro. Se o segundo pedido falhar, o que saiu volta. */
function swapCombo(out, into) {
	act(async () => {
		comboTroca = 0;
		data.active = (await request(`combo off ${out.id}`)).active;
		try { data.active = (await request(`combo on ${into.id}`)).active; } catch (error) {
			try { data.active = (await request(`combo on ${out.id}`)).active; } catch (_e) { /* o erro que importa é o primeiro */ }
			updateCombos();
			throw error;
		}
		setMessage(`${into.name} entrou no lugar de ${out.name}.`, 'good'); busy = false; await refresh(true);
	});
}
/** Linhas [tipo, valor] editáveis. Devolve o contêiner; `.read()` lê os pares. */
function bonusRows(list) {
	const box = el('div', 'al-rows');
	const add = ([kind, value] = [KINDS[0], 1]) => {
		const row = el('div', 'al-brow'), sel = el('select'), val = el('input');
		for (const k of KINDS) { const o = el('option', '', k); o.value = k; sel.append(o); }
		sel.value = kind; val.type = 'number'; val.value = value;
		row.append(sel, val, btn('✕', () => row.remove(), 'al-danger'));
		box.insertBefore(row, plus);
	};
	const plus = btn('+ bônus', () => add());
	box.append(plus);
	for (const b of list || []) add(b);
	box.read = () => [...box.querySelectorAll('.al-brow')].map(r => [r.querySelector('select').value, +r.querySelector('input').value || 0]).filter(([, v]) => v);
	return box;
}
function comboEditor(k = null) {
	const name = el('input'), copies = el('input'), search = el('input'), sugg = el('div', 'al-sugg'), pickedBox = el('div', 'al-picked'), script = el('textarea');
	const cards = [...(k?.cards || [])];
	name.value = k?.name || ''; copies.type = 'number'; copies.min = 1; copies.max = 10; copies.value = k?.need || 3;
	search.placeholder = 'Buscar carta para adicionar'; sugg.hidden = true; script.value = k?.script || '';
	script.placeholder = 'Opcional. Script de bônus como no item_db, ex.: bonus2 bAddRace,RC_Fish,5;';
	const drawPicked = () => pickedBox.replaceChildren(...cards.map(id => { const m = el('div', 'al-mini'), x = el('span', '', '✕'); x.addEventListener('click', () => { cards.splice(cards.indexOf(id), 1); drawPicked(); }); m.append(hover(art(id), id), el('div', '', cat.get(id)?.name.replace(/ Card$/, '') || id), x); return m; }), ...(cards.length ? [] : [el('span', 'al-dim', 'Nenhuma carta ainda.')]));
	search.addEventListener('input', () => {
		const t = search.value.trim().toLowerCase();
		const found = t.length < 2 ? [] : [...cat.values()].filter(c => !cards.includes(c.id) && (c.name.toLowerCase().includes(t) || String(c.id) === t)).slice(0, 10);
		sugg.replaceChildren(...found.map(c => { const d = el('div'); d.append(ItemSlot.img(asCard(c.id)), el('span', '', c.name), badge(c.tier)); d.addEventListener('mousedown', e => { e.preventDefault(); if (cards.length < 15) cards.push(c.id); search.value = ''; sugg.hidden = true; drawPicked(); }); return d; }));
		sugg.hidden = !found.length;
	});
	search.addEventListener('blur', () => { sugg.hidden = true; });
	drawPicked();
	const picker = el('div', 'al-picker'); picker.append(UiTheme.search(search), sugg);
	const form = el('div', 'al-form'), rows = bonusRows(k?.bonus);
	form.append(el('label', '', 'Nome'), name, el('label', '', 'Cópias de cada carta'), copies, el('label', '', 'Cartas (até 15)'), picker);
	const extraForm = el('div', 'al-form');
	extraForm.append(el('label', '', 'Bônus'), rows, el('label', '', 'Script avançado'), script);
	const buttons = [];
	if (k) buttons.push(btn('Excluir combo', () => act(async () => { await request(`combo del ${k.id}`); combos = readCombos(await request('combos')); closeDialog(); setMessage(`${k.name} excluído.`, 'good'); busy = false; await refresh(true); }), 'al-danger al-left-btn'));
	buttons.push(btn('Salvar', () => {
		const body = { id: k?.id || 0, name: name.value.trim().replace(/\s+/g, ' ').slice(0, 60), need: Math.max(1, Math.min(10, +copies.value || 3)), cards, bonus: rows.read(), script: script.value.trim() };
		if (!body.name) { setMessage('Dê um nome ao combo.', 'error'); return; }
		if (body.cards.length < 2) { setMessage('Um combo precisa de pelo menos 2 cartas.', 'error'); return; }
		if (new TextEncoder().encode(body.script).length > 440) { setMessage('O script passa de 440 letras.', 'error'); return; }
		act(async () => {
			const pairs = body.bonus.map(([kind, v]) => `${KINDS.indexOf(kind)}:${v}`).join(',') || '-';
			const saved = await request(`combo save ${body.id} ${body.need} ${body.cards.join(',')} ${pairs} ${body.name}`);
			if (body.script !== (k?.script || '')) {
				// O script vai em hex, em partes de até 200 letras: o comando passa pelo chat.
				const hex = [...new TextEncoder().encode(body.script)].map(b => b.toString(16).padStart(2, '0')).join('');
				const parts = hex.match(/.{1,200}/g) || ['-'];
				for (let n = 0; n < parts.length; n++) await request(`combo script ${saved.id} ${n} ${parts.length} ${parts[n]}`);
			}
			combos = readCombos(await request('combos'));
			closeDialog(); setMessage(`${body.name} salvo.`, 'good'); busy = false; await refresh(true);
		});
	}, 'al-primary'));
	dialog(k ? `Editar ${k.name}` : 'Novo combo', [form, pickedBox, extraForm, el('p', 'al-dim', 'Carta de MVP conta sempre com 1 cópia. Os bônus somam no personagem enquanto o combo estiver ativo e completo.')], buttons, true);
}

// ---------------------------------------------------------------- aba Bônus
function grid(head, rows, cls = '') {
	const t = el('table', cls), tr = el('tr');
	tr.append(...head.map(h => el('th', '', h)));
	t.append(tr, ...rows.map(cells => { const r = el('tr'); r.append(...cells.map(c => { const td = el('td'); td.append(...[].concat(c)); return td; })); return r; }));
	return t;
}
const doneCount = () => [...cat.values()].filter(c => isDone(c.id)).length;
const mvpCount = () => [...cat.values()].filter(c => c.tier === 3 && isDone(c.id)).length;
function markRows(marks, count, total, unit) {
	return marks.map(([n, list]) => [`${fmt(n)} ${unit} (${Math.round(n / total * 100)}%)`, bonusText(list), el('span', count >= n ? 'al-good' : 'al-dim', count >= n ? 'ativo' : `faltam ${fmt(n - count)}`)]);
}
function drawBonus() {
	const all = [...cat.values()], done = doneCount(), mvps = all.filter(c => c.tier === 3), mvpDone = mvpCount();
	const byCat = CATS.map((name, i) => { const list = all.filter(c => c.where === i); return { name, i, list, done: list.filter(c => isDone(c.id)).length }; }).filter(r => r.list.length);
	const chips = el('div', 'al-chips');
	chips.append(...(data.now.length ? data.now.map(([k, v]) => el('span', `al-chip${DROPS.has(k) ? ' drop' : ''}`, bonusText([[k, v]]))) : [el('span', 'al-dim', 'Nenhum ainda: complete uma carta.')]));
	const bar = el('div', 'al-toolbar');
	bar.append(el('h4', '', 'Seus bônus agora'), el('p'));
	if (cfg.gm) bar.append(btn('Configurar bônus', bonusEditor, 'al-primary'));
	$('.al-wide').replaceChildren(bar, chips,
		el('h4', '', 'Marcos do álbum'), grid(['Cartas completas', 'Bônus', ''], markRows(cfg.marks, done, all.length, 'cartas')),
		el('h4', '', `Coleção de MVPs · ${fmt(mvpDone)} de ${fmt(mvps.length)} cartas de MVP completas`), grid(['MVPs completos', 'Bônus', ''], markRows(cfg.mvp, mvpDone, mvps.length, 'MVPs')),
		el('p', 'al-dim', 'O bônus de drop multiplica a chance: com +10%, um item de 1% passa a 1,1%. Soma com o drop do Arsenal, de equipamentos e de cartas.'),
		el('h4', '', 'Cada carta completa'), grid(['Onde vai', 'Completas', `Bônus de cada (Chefe ×${cfg.mult[2]}, MVP ×${cfg.mult[3]})`], byCat.map(r => [r.name, `${fmt(r.done)} de ${fmt(r.list.length)}`, bonusText(cfg.per[r.i])])),
		el('p', 'al-dim', 'Vale para todos os personagens da conta, enquanto as cartas estiverem no álbum.'));
}
/** Configuração dos bônus (GM): marcos, coleção de MVPs, bônus por carta, multiplicadores, cópias, taxas e extras. */
function bonusEditor() {
	const total = cat.size, mvpTotal = [...cat.values()].filter(c => c.tier === 3).length;
	const num = (v, min = 0) => { const i = el('input'); i.type = 'number'; i.min = min; i.value = v; return i; };
	const markTable = (marks, unit, max) => {
		const t = el('table'), head = el('tr'), rows = [];
		head.append(el('th', '', unit), el('th', '', 'Bônus'), el('th', '', ''));
		t.append(head);
		const add = ([n, list] = [0, []]) => { const tr = el('tr'), count = num(n, 1), b = bonusRows(list), td1 = el('td'); td1.append(count, el('small', 'al-dim', ` de ${fmt(max)}`)); const td2 = el('td'); td2.append(b); const td3 = el('td'); const r = { count, b }; td3.append(btn('✕', () => { tr.remove(); rows.splice(rows.indexOf(r), 1); }, 'al-danger')); tr.append(td1, td2, td3); t.insertBefore(tr, plusRow); rows.push(r); };
		const plusRow = el('tr'), plusTd = el('td'); plusTd.colSpan = 3; plusTd.append(btn('+ marco', () => add())); plusRow.append(plusTd); t.append(plusRow);
		marks.forEach(add);
		t.read = () => rows.map(r => [+r.count.value || 0, r.b.read()]).filter(([n]) => n > 0).sort((a, b) => a[0] - b[0]);
		return t;
	};
	const marks = markTable(cfg.marks, 'Cartas completas', total), mvp = markTable(cfg.mvp, 'MVPs completos', mvpTotal);
	const per = CATS.map((name, i) => ({ name, rows: bonusRows(cfg.per[i]) }));
	const perTable = el('table');
	perTable.append(...per.map(p => { const tr = el('tr'), a = el('td', '', p.name), b = el('td'); b.append(p.rows); tr.append(a, b); return tr; }));
	const needs = [1, 2, 3].map(t => num(cfg.need[t], 1)), mults = [1, 2, 3].map(t => num(cfg.mult[t], 0)), fees = cfg.fee.map(v => num(v)), extrasCheck = el('input'), maxCopies = num(cfg.max, 1), comboMax = num(comboLimit(), 1), extra = (cfg.extra || EXTRA).map((v, i) => num(v, i === 4 ? -12 : 0));
	comboMax.max = 100;
	extrasCheck.type = 'checkbox'; extrasCheck.checked = !!cfg.extras;
	const extrasLabel = el('label'); extrasLabel.append(extrasCheck, 'Deixar guardar cópias além da meta');
	const basics = el('div', 'al-form');
	basics.append(el('label', '', 'Cópias para completar'), row3(needs), el('label', '', 'Multiplicador por tipo'), row3(mults), el('label', '', 'Taxa depósito / saque'), row3(fees, ['Depósito', 'Saque']), el('label', '', 'Extras'), extrasLabel, el('label', '', 'Máximo por carta'), maxCopies, el('label', '', 'Combos ativos ao mesmo tempo'), comboMax,
		el('label', '', 'Bônus % do combo evoluído'), row3(extra.slice(0, 2), ['Nível 2', 'Nível 3']), el('label', '', 'Dia (combos de dia e de noite)'), row3(extra.slice(2, 5), ['Começa às', 'Acaba às', 'Fuso']),
		el('label', '', 'Dust do MVP pelo nível'), row3(extra.slice(5), ['Até 99', '100-149', '150-199', '200+']));
	const box = el('div', 'al-cfg');
	box.append(el('h4', '', 'Geral'), basics, el('h4', '', 'Marcos do álbum'), marks, el('h4', '', 'Coleção de MVPs (bom lugar para o bônus de drop)'), mvp, el('h4', '', 'Bônus de cada carta completa, por onde ela vai'), perTable);
	dialog('Configurar bônus do álbum', [el('p', 'al-dim', 'Vale na hora para todas as contas e fica no histórico de configuração (@midgard). O bônus de cada carta é multiplicado pelo tipo dela.'), box], [
		btn('Restaurar padrão', () => act(async () => { cfg = await request('cfg reset'); closeDialog(); setMessage('Bônus padrão restaurados.', 'good'); busy = false; await refresh(true); }), 'al-left-btn'),
		btn('Salvar', () => {
			const code = list => list.map(([k, v]) => `${KINDS.indexOf(k)}:${v}`).join(',');
			const marksCode = list => list.map(([n, b]) => `${n}=${code(b)}`).join(';') || '-';
			const lines = [`base ${needs.map(i => Math.max(1, +i.value || 1)).join(' ')} ${mults.map(i => Math.max(0, +i.value || 0)).join(' ')} ${fees.map(i => Math.max(0, +i.value || 0)).join(' ')} ${extrasCheck.checked ? 1 : 0} ${Math.max(1, +maxCopies.value || 1)}`,
				...per.map((p, w) => `per ${w} ${code(p.rows.read()) || '-'}`), `marks ${marksCode(marks.read())}`, `mvp ${marksCode(mvp.read())}`, `combos ${Math.max(1, Math.min(100, Math.trunc(+comboMax.value) || 1))}`, `extra ${extra.map(i => Math.trunc(+i.value) || 0).join(' ')}`];
			// O comando vai pelo chat: no máximo 255 letras cada.
			if (lines.some(l => l.length > 240)) { setMessage('Marcos demais numa lista: divida os bônus em menos marcos.', 'error'); return; }
			act(async () => { for (const line of lines) cfg = await request(`cfg ${line}`); closeDialog(); setMessage('Configuração salva.', 'good'); busy = false; await refresh(true); });
		}, 'al-primary')], true);
}
function row3(inputs, labels = TIERS.slice(1)) { const d = el('div', 'al-brow'); inputs.forEach((i, n) => d.append(el('small', 'al-dim', labels[n]), i)); return d; }

// ---------------------------------------------------------------- moldura
function draw() {
	if (!win.__active) return;
	const tab = prefs.tab;
	root().querySelectorAll('.al-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
	$('.al-left').hidden = $('.al-detail').hidden = tab !== 'cards';
	$('.al-wide').hidden = tab === 'cards';
	$('.al-wide').classList.toggle('combos', tab === 'combos');
	if (tab !== 'combos') { comboTroca = 0; comboClose(false); }
	$('.al-split').hidden = tab !== 'cards';
	$('.al-filters').style.display = tab === 'cards' ? '' : 'none';   // só a aba Cartas tem filtros: nas outras a barra some sem deixar espaço
	$('.al-show').value = prefs.show; $('.al-sort').value = prefs.sort;
	if (!data) return;
	const all = [...cat.values()], done = doneCount(), going = all.filter(c => have(c.id) && !isDone(c.id)).length, mvps = all.filter(c => c.tier === 3).length;
	const next = cfg.marks.find(([n]) => done < n), last = cfg.marks[cfg.marks.length - 1]?.[0] || all.length;
	$('.al-done').textContent = `${fmt(done)} de ${fmt(all.length)}`;
	$('.al-going').textContent = fmt(going);
	$('.al-mvps').textContent = `${fmt(mvpCount())} de ${fmt(mvps)}`;
	$('.al-nonat').textContent = fmt(all.filter(c => !natural(c)).length);
	$('.al-mark i').style.width = `${Math.min(100, done / last * 100)}%`;
	$('.al-mark .al-bar').querySelectorAll('u').forEach(u => u.remove());
	for (const [n] of cfg.marks) { const u = el('u'); u.style.left = `${n / last * 100}%`; $('.al-mark .al-bar').append(u); }
	$('.al-mark small').textContent = next ? `Próximo marco: ${bonusText(next[1])} com ${fmt(next[0])} cartas completas, faltam ${fmt(next[0] - done)}` : 'Todos os marcos alcançados';
	const inBag = all.reduce((s, c) => s + (missingOnly(c.id) ? 1 : 0), 0);
	$('.al-bag-n').textContent = inBag ? String(inBag) : '';
	$('.al-bag').disabled = !all.some(c => useful(c.id));
	$('.al-zeny').replaceChildren('Zeny: ', el('b', '', zeny(data.zeny)), ` · depositar ${zeny(cfg.fee[0])}, sacar ${zeny(cfg.fee[1])} por cópia${cfg.extras ? ' · extras liberados' : ''}`);
	if (tab === 'cards') { drawCards(); drawDetail(); } else if (tab === 'combos') drawCombos(); else drawBonus();
}
// ---------------------------------------------------------------- tamanhos (#168)
// Alça no canto: largura da janela e altura da área principal. Divisória: largura do detalhe.
// Ao mudar a janela, só a lista de cartas acompanha (o detalhe tem largura própria). Tudo fica salvo.
const clamp = (min, v, max) => Math.max(min, Math.min(v, Math.max(min, max)));
/** Largura do detalhe da aba Cartas: a guardada, sem deixar a lista com menos de ~1 coluna grande. */
function fitDetail() {
	const width = $('#AlbumWindow').offsetWidth;
	if (width) $('.al-detail').style.width = `${clamp(320, prefs.dw || 480, Math.max(320, width - 420))}px`;
}
/** Divisória entre a lista e o detalhe. O tamanho da janela é do WinResize e do WinMax. */
function splitter() {
	const handle = $('.al-split');
	handle.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault(); event.stopPropagation();
		handle.setPointerCapture(event.pointerId);
		const x = event.clientX, from = $('.al-detail').offsetWidth;
		const move = e => { prefs.dw = clamp(320, from - (e.clientX - x), $('#AlbumWindow').offsetWidth - 420); fitDetail(); };
		const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); prefs.save?.(); };
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
	});
}

function help() {
	dialog('Como funciona', [
		el('p', '', `Deposite cartas para completá-las: carta normal precisa de ${cfg?.need[1] ?? 10} cópias, de chefe ${cfg?.need[2] ?? 3} e de MVP ${cfg?.need[3] ?? 1}. Completa, ela dá um bônus pequeno e permanente para todos os personagens da conta.`),
		el('p', '', 'Os marcos do álbum e a coleção de MVPs somam bônus maiores, inclusive chance de drop. Os combos usam as cartas já guardadas, sem gastar nada; dá para ter ' + comboLimit() + ' ativos ao mesmo tempo. Se uma carta sair do álbum, o combo pausa, segura a vaga e volta quando você depositar de novo.'),
		el('p', '', 'Na aba Combos, clique no nome de um combo para ver grande e passe para o próximo com ← e →. Com as vagas cheias, Ativar deixa você escolher em cima quem sai. A estrela favorita um combo: ele aparece antes dos outros.'),
		el('p', '', `Combo evolui: com todas as cartas comuns e de chefe dele completas, o bônus de atributo e de dano sobe ${evoPct(2)}%; com o dobro das cópias, ${evoPct(3)}%. Carta de MVP não conta para o nível.`),
		el('p', '', 'Passe o mouse numa carta para ver o efeito dela; clique direito abre o detalhe do jogo; clique na arte do detalhe para ver a carta grande. Cartas com o selo verde estão na sua mochila.'),
		el('p', '', 'Sacar devolve a carta para a mochila; se ela deixar de estar completa, o bônus sai até você depositar de novo. Cópias além da meta saem sem tirar bônus.')], []);
}

win.setTransport = fn => { ask = fn; };
win.open = function () { keepOpen = true; if (!this.__active) { freshOpen = true; this.append(); } refresh(); };
/** Abre numa carta. Usado pela Oficina de Cartas e pela Reciclagem. */
win.openCard = function (id) { pickLater = id; this.open(); };
/** Celebração de combo completo (#629, CartaCelebra): abrir na aba Combos, ativar pelo aviso e o texto dos bônus. */
win.openCombos = function () { prefs.tab = 'combos'; prefs.save?.(); this.open(); };
win.activateCombo = async function (id) {
	const r = await request(`combo on ${id}`);
	if (data) data.active = r.active;
	if (this.__active) refresh(true);
	return r;
};
win.comboBonusText = text => bonusText(String(text || '').split(',').map(p => p.split(':')).filter(([k, v]) => KINDS[+k] && +v).map(([k, v]) => [KINDS[+k], +v]));
win.close = function () { keepOpen = false; ItemTooltip.hide(); this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	// tooltips de monstro e de mapa (#371, #375)
	MobTooltip.delegate(this.getRoot(), '[data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(this.getRoot(), '[data-map]', n => n.dataset.map);
	comboTip.delegate(this.getRoot(), '[data-tip-combo]', n => +n.dataset.tipCombo);   // nível do combo (#1587)
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.al-title');
	splitter();
	const box = () => $('#AlbumWindow');
	resizer = WinResize.attach(this, { box, prefs, min: { w: 900, h: 560 }, onResize: fitDetail });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply(), onChange: fitDetail });
	const options = (sel, label, list, from = 0) => $(sel).append(...[['', label], ...list.map((text, i) => [i + from, text]).filter(([, t]) => t)].map(([value, text]) => { const o = el('option', '', text); o.value = value; return o; }));
	options('.al-ftier', 'Todos os tipos', TIERS.slice(1), 1);
	options('.al-cat', 'Qualquer lugar', CATS);
	const again = () => { if (data) drawCards(); };
	for (const s of ['.al-ftier', '.al-cat']) $(s).addEventListener('change', again);
	$('.al-search').addEventListener('input', again);
	$('.al-show').addEventListener('change', event => { prefs.show = event.target.value; prefs.save?.(); again(); });
	$('.al-sort').addEventListener('change', event => { prefs.sort = event.target.value; prefs.save?.(); again(); });
	root().querySelectorAll('.al-sizes button').forEach(b => b.addEventListener('click', () => { prefs.size = b.dataset.size; prefs.save?.(); again(); }));
	$('.al-bag').addEventListener('click', () => bagAsk());
	$('.al-refresh').addEventListener('click', () => { cfg = combos = null; refresh(); });
	$('.al-close').addEventListener('click', () => this.close());
	$('.al-help').addEventListener('click', help);
	$('.al-over').addEventListener('mousedown', event => { if (event.target === $('.al-over')) closeDialog(); });
	root().querySelectorAll('.al-tabs button').forEach(b => b.addEventListener('click', () => { prefs.tab = b.dataset.tab; prefs.save?.(); draw(); }));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.al-key'), clear: $('.al-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = function () { resizer.apply(); maxer.apply(); hookInventory(); draw(); };
win.onKeyDown = function (event) {
	const one = comboUm && $('.al-over').hidden && prefs.tab === 'combos';
	if (one && (event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.composedPath?.()[0]?.tagName || '')) {
		comboStep(event.key === 'ArrowLeft' ? -1 : 1);
		event.preventDefault();
		return false;
	}
	if (event.key !== 'Escape') return true;
	if (!$('.al-over').hidden) closeDialog();
	else if (one) comboClose();
	else if (comboTroca) { comboTroca = 0; updateCombos(); }
	else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	ItemTooltip.hide();
	if (!maxer.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	prefs.save?.();
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };
export const albumIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'album.open', label: 'Abrir o Álbum', module: 'Álbum', group: 'midgard', icon: albumIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
