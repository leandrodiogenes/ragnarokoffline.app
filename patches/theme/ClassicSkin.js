/**
 * UI/Components/UiTheme/ClassicSkin.js — pele do tema nas janelas clássicas do jogo (épico 38, #531).
 *
 * O GUIComponent chama UiTheme.classic(componente) depois de montar a janela. Aqui:
 * - decide se a janela é clássica (tem .titlebar e não é do kit, ou está em INCLUDE) e não tem tema próprio (EXCLUDE);
 * - põe o <style> da pele (ClassicSkin.css + o sob medida da janela), que só vale com o host marcado (data-classic);
 * - faz a passada: marca os elementos com cor fixa (fundo claro, texto preto, azul do script, borda cinza, sombra branca)
 *   para o CSS trocar pelo token, e os botões em bitmap com texto desenhado (data-cl = rótulo em português);
 * - registra qual arquivo cada imagem do jogo é (watchClient): o elemento ganha data-cs-bm="nome_do_bmp", e o CSS sabe
 *   o estado que o jogo só mostrava pelo bitmap (caixinha marcada, barra vermelha, aba ativa);
 * - observa a janela: o que o jogo acrescenta ou muda depois (lista, texto do NPC) passa pela mesma passada;
 * - DECOR: o pouco que o CSS não faz sozinho (nome do NPC no título, tecla de cada atalho, número com ponto).
 * A opção "Janelas clássicas: Originais do jogo" só tira o data-classic do host: as marcas ficam e não valem.
 *
 * Não importa janela nenhuma. Guia: UI-PADROES.md → "Janelas clássicas do jogo no tema".
 */
import BASE from './ClassicSkin.css?raw';
import BASIC from './classic/BasicInfo.css?raw';
import SHORTCUT from './classic/ShortCut.css?raw';
import NPC from './classic/Npc.css?raw';
import SKILL from './classic/SkillList.css?raw';
import PARTY from './classic/PartyFriends.css?raw';
import QUEST from './classic/Quest.css?raw';
import RODEX from './classic/Rodex.css?raw';
import MISC from './classic/Misc.css?raw';
import ACHIEVEMENT from './classic/Achievement.css?raw';

/**
 * Basic Information: o jogo escolhe a versão pela classe (4ª classe → V5, as outras → V4; BasicInfo.js, job). As duas têm
 * o mesmo HTML, salvo a barra de AP (só V5) e os botões do menu (<button> na V4, <div> na V5): a pele é a mesma (#741).
 */
const BASIC_V4 = BASIC.replaceAll('#BasicInfoV5', '#BasicInfoV4').replaceAll('.buttons > div[id]', '.buttons > button[id]')
	+ '\n$C #BasicInfoV4 .buttons > button[id] { appearance: none; padding: 0; font: inherit; width: 100% !important; justify-self: stretch; }\n'
	+ '$C #BasicInfoV4 .topbar { height: 0 !important; }\n';
// <button> no grid fica da largura do conteúdo, que aqui é zero: sem o 100% o botão vira um traço de 2 px.
// A .topbar da V4 tem 16px de altura no CSS do jogo (a da V5 não): sobrava uma faixa vazia acima do título.

/** CSS sob medida por janela (nome do componente). */
const EXTRA = {
	BasicInfoV5: BASIC, BasicInfoV4: BASIC_V4,
	ShortCut: SHORTCUT,
	NpcBox: NPC, NpcMenu: NPC, InputBox: NPC, WinPopup: NPC, WinPrompt: NPC, WinMSG: NPC, WinError: NPC, Error: NPC,
	SkillListV2: SKILL, SkillListHOM: SKILL, SkillListMER: SKILL,
	PartyFriendsV1: PARTY,
	Quest: QUEST, QuestHelper: QUEST,
	Rodex: RODEX, ReadRodex: RODEX, WriteRodex: RODEX,
	Guild: MISC, Bank: MISC, Reputation: MISC, Navigation: MISC, CheckAttendance: MISC,
	Achievement: ACHIEVEMENT, ShortCuts: MISC, ChatRoomCreate: MISC,
};

/** Clássicas sem .titlebar que também ganham a pele. */
const INCLUDE = new Set(['BasicInfoV5', 'BasicInfoV4', 'ShortCut', 'NpcBox', 'NpcMenu', 'InputBox', 'WinPopup', 'WinPrompt', 'WinMSG', 'WinError',
	'Error', 'Quest', 'QuestHelper', 'PartyFriendsV1', 'FPS']);

/** Têm tema próprio (família C, chat) ou são do app/fora do escopo. */
const EXCLUDE = new Set(['InventoryV3', 'EquipmentV4', 'StorageV3', 'Storage', 'ChatBox', 'ChatBoxSettings', 'Stylist',
	'CompanionPanel', 'CashShop', 'CharSelectV4', 'CharCreate', 'WinLogin', 'Intro', 'MiniMapV2', 'MobileUI', 'JoystickUI',
	'QuestWindow', 'Announce', 'MapName', 'EntitySignboard', 'EntityRoom', 'CardIllustration', 'Roulette', 'StatusIcons']);

/** Bitmap de botão com texto desenhado → [rótulo, principal]. Chave = nome do arquivo sem pasta e sem extensão. */
const LABELS = {
	btn_ok: ['OK', 1], btn_cancel: ['Cancelar'], btn_close: ['Fechar'], bt_close: ['Fechar'],
	btn_buy: ['Comprar', 1], btn_sell: ['Vender', 1],   // loja de NPC antiga (NpcStore: lojas de pontos)
	btn_next: ['Próximo', 1], btn_apply: ['Aplicar', 1], btn_reset: ['Desfazer'], btn_exchange: ['Trocar', 1], btn_view: ['Ver'],
	btn_make: ['Criar', 1], btn_make_out: ['Criar', 1], btn_del: ['Apagar'], btn_del_res: ['Apagar'], btn_cancel_res: ['Cancelar'],
	btn_search: ['Buscar'], btn_search_out: ['Buscar'], btn_edit: ['Editar'], btn_cancel_out: ['Cancelar'], btn_add_out: ['Adicionar'],
	btn_moveitem_out: ['Mover'], btn_receive_out: ['Receber', 1], btn_reply_out: ['Responder'], btn_write_out: ['Escrever', 1],
	btn_delete_out: ['Apagar'], btn_refresh_out: ['Atualizar'], btn_next_out: ['›'], btn_prev_out: ['‹'], btn_confirm_id_empty_out: ['Conferir'],
	send: ['Enviar', 1], remail: ['Responder'], return: ['Devolver'], btn_ok_dis: ['OK', 1], btn_exchange_dis: ['Trocar', 1],
	btn_yes: ['Sim', 1], btn_no: ['Não'],
	btn_normal: [''], // botão genérico do jogo com o texto por cima (data-text): fica o texto dele
	btn_disband: ['Dissolver'], btn_use: ['Usar', 1], bt_ok_normal: ['OK', 1], arrow_prev: ['‹'], arrow_next: ['›'], txtbox_btn_a: ['▾'],
	btn_share_normal: ['Compartilhar'], btn_find_normal: ['Ir até lá', 1],
};
const SYS = [['sys_close', 'close'], ['btn_titlebar_close', 'close'], ['btn_close_normal', 'close'], ['sys_mini', 'mini'], ['sys_base', 'base']];

const MARKS = ['data-cbg', 'data-ctx', 'data-ci', 'data-cbd', 'data-cts'];
const SKIP = new Set(['IMG', 'CANVAS', 'SVG', 'STYLE', 'SCRIPT', 'VIDEO', 'BR', 'svg', 'path']);

export function skinCss(extra = '') {
	return (BASE + '\n' + extra)
		.replaceAll('$S', ':host([data-classic][data-cs-sb])')
		.replaceAll('$D', ':host([data-classic="dark"])')
		.replaceAll('$L', ':host([data-classic="light"])')
		.replaceAll('$C', ':host([data-classic])');
}

/** A janela é clássica? (chamado depois de montar o HTML) */
export function eligible(name, container) {
	if (!container || EXCLUDE.has(name)) return false;
	if (container.querySelector('.ui-win, .ui-scope')) return false;
	return INCLUDE.has(name) || !!container.querySelector('.titlebar');
}

// ---------- qual arquivo é cada imagem (data-cs-bm) ----------
const BM = new Map(); // url (data:/blob:) → nome do arquivo sem pasta e extensão
let watched = false;
/** Embrulha o Client.loadFile uma vez: toda imagem que o jogo carrega fica com o nome do arquivo anotado. */
export function watchClient(Client) {
	if (watched || !Client?.loadFile) return;
	watched = true;
	const orig = Client.loadFile;
	Client.loadFile = function (filename, onload, ...rest) {
		if (typeof onload !== 'function' || typeof filename !== 'string' || !/\.(bmp|tga|png|jpg)$/i.test(filename)) {
			return orig.call(this, filename, onload, ...rest);
		}
		const name = filename.split(/[\\/]/).pop().replace(/\.\w+$/, '').toLowerCase();
		return orig.call(this, filename, function (data, ...a) {
			if (typeof data === 'string' && data.length > 5) BM.set(data, name);
			return onload.call(this, data, ...a);
		}, ...rest);
	};
}
function inlineBitmap(el) {
	const bg = el.style?.backgroundImage;
	if (!bg || bg === 'none') return '';
	const m = /url\(["']?(.*?)["']?\)/.exec(bg);
	return (m && BM.get(m[1])) || '';
}

// ---------- cores ----------
function rgba(s) {
	const m = /rgba?\(([^)]+)\)/.exec(s || '');
	if (!m) return null;
	const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
	return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
}
const lum = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
const chroma = ([r, g, b]) => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

function toHsl([r, g, b]) {
	r /= 255; g /= 255; b /= 255;
	const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [h / 6, s, l];
}
function hex([h, s, l]) {
	const f = n => {
		const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
		const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(v * 255).toString(16).padStart(2, '0');
	};
	return '#' + f(0) + f(8) + f(4);
}
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
/** Cor de texto pensada para o branco do jogo: no escuro clareia até ler bem, no claro escurece (mesmo matiz). */
function inkPair(c) {
	const [h, s, l] = toHsl(c);
	let ld = Math.max(l, 0.68), d = hex([h, Math.min(s, 0.8), ld]);
	while (lum(rgbOf(d)) < 0.7 && ld < 0.92) { ld += 0.02; d = hex([h, Math.min(s, 0.8), ld]); }
	return [d, hex([h, s, Math.min(l, 0.4)])];
}

// ---------- passada ----------
function bitmapOf(el) {
	const v = el.tagName === 'UI-BUTTON' ? el.getAttribute('bg') : el.getAttribute('data-background');
	if (!v) return '';
	return v.split('/').pop().replace(/\.(bmp|tga|png)$/i, '').toLowerCase();
}
function setAttr(el, k, v) { if (el.getAttribute(k) !== v) el.setAttribute(k, v); }
function hasOwnText(el) {
	for (const n of el.childNodes) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
	return false;
}

function makeState(shadow) {
	const st = document.createElement('style');
	st.setAttribute('data-classic-ink', '');
	shadow.appendChild(st);
	return { shadow, st, inks: new Map() };
}
function inkId(state, c) {
	const key = c.slice(0, 3).join(',');
	let id = state.inks.get(key);
	if (!id) {
		id = 'c' + state.inks.size;
		state.inks.set(key, id);
		const [d, l] = inkPair(c);
		state.st.textContent += `:host([data-classic="dark"]) [data-ci="${id}"]{color:${d}!important}` +
			`:host([data-classic="light"]) [data-ci="${id}"]{color:${l}!important}\n`;
	}
	if (!state.st.isConnected) state.shadow.appendChild(state.st);
	return id;
}

// #675: cooldown da barra de atalhos e barras de HP/SP/EXP mudam o style a cada quadro só em tamanho/posição. Isso não muda
// fundo, cor nem borda (o que o classify lê): a mudança é ignorada em vez de reclassificar e redecorar a janela por quadro.
const GEOMETRY = /(?:^|;)\s*(?:width|height|min-width|min-height|max-width|max-height|top|left|right|bottom|transform|clip-path|clip|opacity|background-position|background-size|margin[a-z-]*|padding[a-z-]*)\s*:[^;]*/gi;
// #716: a sombra do recarga da barra de atalhos é um conic-gradient trocado a cada quadro (3.539 vezes em 10 s caçando).
// O classify só marca fundo sem imagem (backgroundImage 'none'): degradê trocado por outro degradê não muda nada.
const GRADIENT = /(background(?:-image)?\s*:)[^;]*gradient\([^;]*/gi;
const look = v => String(v || '').replace(GEOMETRY, '').replace(GRADIENT, '$1gradient').replace(/[;\s]+/g, '');
const sameLook = (a, b) => look(a) === look(b);

function classify(el, state, rootWin) {
	if (SKIP.has(el.tagName) || el.closest?.('.ro-custom-scrollbar')) return;
	const ib = inlineBitmap(el);
	if (ib) setAttr(el, 'data-cs-bm', ib); else if (el.hasAttribute('data-cs-bm')) el.removeAttribute('data-cs-bm');
	const bm = bitmapOf(el);
	if (bm) {
		const sys = SYS.find(([p]) => bm.startsWith(p));
		if (sys) { setAttr(el, 'data-cs-sys', sys[1]); for (const k of ['data-cl', 'data-cl-pri', 'data-cl-txt']) el.removeAttribute(k); return; }
		const lab = LABELS[bm];
		if (lab) {
			setAttr(el, 'data-cl', lab[0]);
			// botão que já traz texto do jogo (data-text, "Validate"): fica o texto dele, sem o nosso rótulo por cima
			const own = [...el.childNodes].some(n => (n.nodeType === 3 && n.nodeValue.trim()) || (n.nodeType === 1 && n.tagName !== 'SPAN' && n.textContent.trim()));
			if (!lab[0] || own) setAttr(el, 'data-cl-txt', ''); else el.removeAttribute('data-cl-txt');
			if (lab[1]) setAttr(el, 'data-cl-pri', ''); else el.removeAttribute('data-cl-pri');
			return;
		}
	}
	// #716: calcula as marcas e só aplica a diferença. Antes tirava todas e punha de novo: cada mudança de SP virava
	// duas trocas de atributo por número (data-ctx), mesmo sem a cor mudar.
	const want = {};
	const cs = getComputedStyle(el);
	// fundo claro (a janela em si o CSS já pinta)
	if (el !== rootWin && !/^(INPUT|TEXTAREA|SELECT|UI-BUTTON)$/.test(el.tagName) && cs.backgroundImage === 'none') {
		const c = rgba(cs.backgroundColor);
		if (c && c[3] > 0.3) {
			const L = lum(c), C = chroma(c);
			if (L > 0.72) want['data-cbg'] = C > 0.1 ? 's' : L > 0.95 ? '0' : 't';
		}
	}
	// texto
	el._csTxt = hasOwnText(el) || el.tagName === 'UI-TEXT';
	if (el._csTxt) {
		const c = rgba(cs.color);
		if (c) {
			const L = lum(c), C = chroma(c);
			if (C < 0.12) {
				if (L < 0.4) want['data-ctx'] = '1';
				else if (L < 0.62) want['data-ctx'] = '2';
				else if (L < 0.8) want['data-ctx'] = '3';
			} else want['data-ci'] = inkId(state, c);
		}
		if (/rgb\(255, 255, 255\)|white/.test(cs.textShadow)) want['data-cts'] = '';
	}
	// borda cinza clara
	if (parseFloat(cs.borderTopWidth) || parseFloat(cs.borderLeftWidth) || parseFloat(cs.borderBottomWidth)) {
		const c = rgba(cs.borderTopColor) || rgba(cs.borderBottomColor);
		if (c && c[3] > 0 && lum(c) > 0.55 && chroma(c) < 0.15) want['data-cbd'] = '';
	}
	for (const k of MARKS) {
		if (k in want) setAttr(el, k, want[k]);
		else if (el.hasAttribute(k)) el.removeAttribute(k);
	}
}

// ---------- DECOR: o que o CSS não sabe ler ----------
/** Título alto do kit só onde o layout deixa: a barra é fina (barra de verdade) e nada depois dela é absoluto. */
function tallTitle(c) {
	const tb = c.querySelector('.titlebar');
	if (!tb || tb.hasAttribute('data-cs-tall') || tb.hasAttribute('data-cs-short')) return;
	const h = tb.getBoundingClientRect().height;
	if (!h) return; // janela escondida: decide quando abrir
	let ok = h <= 26;
	for (let s = tb.nextElementSibling; ok && s; s = s.nextElementSibling) {
		if (getComputedStyle(s).position === 'absolute' && s.getBoundingClientRect().height) ok = false;
	}
	if (!ok) { tb.setAttribute('data-cs-short', ''); return; }
	// janela de altura fixa (do CSS do jogo): o título mais alto empurraria o fim para fora. Ela cresce o mesmo tanto.
	// Altura que o próprio jogo controla (style inline: janela redimensionável) fica com ele.
	const win = c.firstElementChild;
	let fixed = false, h0 = 0;
	if (win && !win.style.height) {
		h0 = win.offsetHeight;
		win.style.height = 'auto';
		fixed = Math.abs(win.offsetHeight - h0) > 1;
		win.style.height = '';
	}
	tb.setAttribute('data-cs-tall', '');
	const grow = Math.round(tb.getBoundingClientRect().height - h);
	if (fixed && grow > 0) {
		win.style.setProperty('--cs-h0', h0 + 'px');
		win.style.setProperty('--cs-grow', grow + 'px');
		win.setAttribute('data-cs-grow', '');
	}
}

/** Número cru do jogo (184457 ou 145,507,331) → 184.457 (pt-BR). Só reescreve se ainda estiver cru. */
const NUM_FMT = new Intl.NumberFormat('pt-BR');
function formatNumbers(c, sel) {
	c.querySelectorAll(sel).forEach(el => {
		const t = el.textContent.trim();
		if (!/^\d[\d,]*$/.test(t) || (t.length < 4 && !t.includes(','))) return;
		const s = NUM_FMT.format(Number(t.replace(/,/g, '')));
		if (s !== t) { el._csFmt = s; el.textContent = s; }
	});
}
function basicDecor(c) {
	formatNumbers(c, '.hp_value, .hp_max_value, .sp_value, .sp_max_value, .ap_value, .ap_max_value, .weight_value, .weight_total, .zeny_value');
	const host = c.getRootNode()?.host;
	for (const [lvSel, barSel] of [['.large .blvl', '.large .bexp'], ['.large .jlvl', '.large .jexp']]) {
		const lv = c.querySelector(lvSel), bar = c.querySelector(barSel);
		if (!lv || !bar) continue;
		// percentual ao lado do nível (os números vêm do jogo instalado: data-cur/data-max)
		let pct = lv.querySelector('.cs-pct');
		if (!pct) { pct = document.createElement('span'); pct.className = 'cs-pct'; lv.appendChild(pct); }
		const cur = Number(bar.dataset.cur), max = Number(bar.dataset.max);
		const txt = max > 0 ? PCT_FMT.format(Math.min(1, cur / max)) : '';
		if (pct.textContent !== txt) pct.textContent = txt;
		// o title do jogo demora a aparecer: com a pele, a dica é a nossa
		if (host?.hasAttribute('data-classic') && bar.hasAttribute('title')) bar.removeAttribute('title');
		for (const el of [lv, bar]) {
			if (el._csTip) continue;
			el._csTip = true;
			el.addEventListener('mouseenter', () => expTip(c, bar, el, true));
			el.addEventListener('mouseleave', () => expTip(c, bar, el, false));
		}
	}
}
const PCT_FMT = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Dica simples e imediata da EXP: "atual / total — falta N para o próximo nível". */
function expTip(c, bar, anchor, show) {
	const win = c.querySelector('#BasicInfoV5, #BasicInfoV4');
	let tip = win?.querySelector('.cs-tip');
	if (!show || !win || !win.getRootNode().host?.hasAttribute('data-classic')) { if (tip) tip.hidden = true; return; }
	const cur = Number(bar.dataset.cur), max = Number(bar.dataset.max);
	if (!(max > 0)) return;
	if (!tip) { tip = document.createElement('div'); tip.className = 'cs-tip'; win.appendChild(tip); }
	tip.textContent = `${NUM_FMT.format(cur)} / ${NUM_FMT.format(max)} — faltam ${NUM_FMT.format(Math.max(0, max - cur))} para o próximo nível`;
	const wr = win.getBoundingClientRect(), ar = anchor.getBoundingClientRect(), scale = wr.width / win.offsetWidth || 1;
	tip.style.top = `${(ar.bottom - wr.top) / scale + 4}px`;
	tip.hidden = false;
}

/** Diálogo de NPC: a 1ª linha "[Nome]" vira o título da janela (e some do texto). */
function npcDecor(c) {
	const root = c.querySelector('#NpcBox');
	const content = root?.querySelector('.content');
	if (!content) return;
	const first = content.firstElementChild;
	const m = first && /^\s*\[([^\]]{1,60})\]\s*$/.exec(first.textContent || '');
	if (m) { setAttr(root, 'data-cs-title', m[1]); setAttr(first, 'data-cs-hide', ''); }
	else if (!first) root.removeAttribute('data-cs-title');
}

/** Tecla de cada atalho (preferência do próprio jogo) no canto do slot. */
let keysCache = { raw: null, map: null };
const KEYNAME = code => (code >= 112 && code <= 123) ? 'F' + (code - 111) : (code >= 48 && code <= 57) || (code >= 65 && code <= 90)
	? String.fromCharCode(code) : ({ 32: 'Esp', 192: '\'', 189: '-', 187: '=', 186: 'Ç', 188: ',', 190: '.', 191: ';' }[code] || '');
function shortcutKeys() {
	let raw = null;
	try { raw = localStorage.getItem('ShortCutControls'); } catch { /* sem localStorage */ }
	if (raw === keysCache.raw) return keysCache.map;
	const map = {};
	try {
		for (const v of Object.values(JSON.parse(raw || '{}').ShortCuts || {})) {
			const m = /^EXECUTE(\d+)$/.exec(v?.cmd || '');
			const k = v && (v.cust || v.init);
			if (!m || v.component !== 'ShortCut' || !k || !k.key) continue;
			const name = KEYNAME(k.key);
			if (name) map[m[1]] = (k.ctrl ? 'C+' : '') + (k.alt ? 'A+' : '') + (k.shift ? 'S+' : '') + name;
		}
	} catch { /* preferência estranha: sem teclas */ }
	keysCache = { raw, map };
	return map;
}
function shortcutDecor(c) {
	const map = shortcutKeys();
	c.querySelectorAll('.container[data-index]').forEach(el => {
		const k = map[el.dataset.index] || '';
		if (k) setAttr(el, 'data-cs-key', k); else el.removeAttribute('data-cs-key');
	});
}

/** Quests: a aba ligada é a da lista que está à mostra (o jogo só trocava o bitmap da coluna). */
function questDecor(c) {
	c.querySelectorAll('.quest-menu-item[id]').forEach(li => {
		const list = c.querySelector(`#${li.id}-quest-list`);
		const on = !!list && list.style.display === 'block';
		if (on) setAttr(li, 'data-cs-on', ''); else li.removeAttribute('data-cs-on');
	});
}

/** Habilidades: abas em fila, cada uma logo depois da anterior (largura real, o nome da classe varia). */
function skillTabs(c) {
	for (const [sel, x0] of [['.tabs > .tab > .tab-label', 12], ['.tabs-mini > .tab-mini > .tab-label-mini', 4]]) {
		let x = x0;
		c.querySelectorAll(sel).forEach(lab => {
			if (getComputedStyle(lab).display === 'none' || !lab.offsetWidth) return;
			const v = x + 'px';
			if (lab.style.getPropertyValue('--cs-left') !== v) lab.style.setProperty('--cs-left', v);
			x += lab.offsetWidth + 2;
		});
	}
}

/** Correio: o campo de busca do jogo não dizia o que faz (procura pelo assunto e/ou remetente marcados ao lado). */
function rodexDecor(c) {
	const q = c.querySelector('.searchbar input.search');
	if (q && !q.placeholder) q.placeholder = 'Buscar cartas…';
	if (q && !q.title) q.title = 'Procura nas cartas pelo assunto (Title) e/ou remetente (Sender) marcados';
	const b = c.querySelector('.searchbar .search-btn');
	if (b && !b.title) b.title = 'Buscar';
	for (const [sel, t] of [['.footer .previous-page', 'Página anterior'], ['.footer .next-page', 'Próxima página']]) {
		const e = c.querySelector(sel);
		if (e && !e.title) e.title = t;
	}
}

const DECOR = {
	SkillListV2: skillTabs,
	Rodex: rodexDecor,
	BasicInfoV5: basicDecor,
	BasicInfoV4: basicDecor,
	NpcBox: npcDecor,
	ShortCut: shortcutDecor,
	Quest: questDecor,
};

/**
 * Liga a pele numa janela. paint(host) põe/tira data-classic conforme a opção (o UiTheme cuida, também ao mudar).
 * Devolve true se a janela é clássica.
 */
export function attach({ name, host, shadow, container }, paint) {
	if (!host || !shadow || !eligible(name, container)) return false;
	const st = document.createElement('style');
	st.setAttribute('data-classic-skin', '');
	st.textContent = skinCss(EXTRA[name] || '');
	shadow.appendChild(st);
	paint(host);
	const state = makeState(shadow);
	const rootWin = () => container.firstElementChild;
	const decor = c => { tallTitle(c); (DECOR[name] || (() => {}))(c); };
	const run = root => {
		const win = rootWin();
		if (root.nodeType !== 1) return;
		classify(root, state, win);
		root.querySelectorAll('*').forEach(el => classify(el, state, win));
	};
	// O GUIComponent chama antes de pôr a janela na página: fora dela o navegador não dá as cores (getComputedStyle vazio)
	// e nada seria marcado. A 1ª passada espera o host entrar no documento.
	const first = () => {
		if (!host.isConnected) { requestAnimationFrame(first); return; }
		run(container);
		decor(container);
	};
	first();
	const pending = new Set();
	let raf = 0, redecor = false;
	// #716: mudança só de texto (SP, HP, peso, zeny) não muda cor, fundo nem borda. Elemento já classificado com texto não
	// é reclassificado; só o decor roda (formata o número). A reescrita do próprio formatNumbers (12139 -> 12.139) é
	// ignorada: antes cada ponto de SP passava duas vezes pelo flush inteiro.
	const textOnly = el => {
		if (!el) return;
		if (el._csFmt !== undefined && el.textContent === el._csFmt) return;
		if (el._csTxt && hasOwnText(el)) { redecor = true; return; }
		pending.add(el);
	};
	const flush = () => {
		raf = 0;
		redecor = false;
		const win = rootWin();
		for (const el of pending) {
			if (!el.isConnected) continue;
			if (el._csDeep) { el._csDeep = false; run(el); } else classify(el, state, win);
		}
		pending.clear();
		decor(container);
	};
	new MutationObserver(list => {
		for (const m of list) {
			if (m.type === 'childList') m.addedNodes.forEach(n => { if (n.nodeType === 1) { n._csDeep = true; pending.add(n); } else textOnly(n.parentElement); });
			else if (m.type === 'characterData') textOnly(m.target.parentElement);
			else if (m.attributeName === 'style' && sameLook(m.oldValue, m.target.getAttribute('style'))) continue;   // #675
			else pending.add(m.target);
		}
		if ((pending.size || redecor) && !raf) raf = requestAnimationFrame(flush);
	}).observe(container, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['style', 'class', 'bg', 'data-background'] });
	// janela que abre depois (display:none no começo): decide o título alto quando aparecer
	new ResizeObserver(() => decor(container)).observe(host);
	// Tecla de atalho mudou (tela Atalhos, épico 40): a letra no canto dos slots da barra se redesenha na hora.
	// Antes só mudava no próximo hover (a dica mexia no DOM e o observer acima rodava o decor).
	if (DECOR[name]) window.addEventListener('ro-hotkey-changed', () => requestAnimationFrame(() => decor(container)));
	return true;
}
