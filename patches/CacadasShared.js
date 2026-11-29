/**
 * UI/Components/CacadasWindow/CacadasShared.js — o que a janela de Caçadas e o
 * Painel Admin usam em comum: o formato do registro de caçada (ler e escrever),
 * nomes de monstro/mapa, arte (minimapa, ícone, ilustração do item) e tabelas.
 *
 * Registro (espelho de npc/cacadas.txt), campos separados por "/":
 *   tipo/mapa/nvmin/nvmax/classes/flags/objetivos/recompensas
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import { itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';

export const fmt = n => Number(n || 0).toLocaleString('pt-BR');

export function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

export function mobName(id) { return MonsterNameTable[id] || `Monstro #${id}`; }

export function mapName(map) {
	const name = DB.getMapName(`${map}.rsw`, '');
	return name ? `${name} (${map})` : map;
}

/** Texto do servidor -> caçada. `rec@prog` traz o progresso (caçadas ativas). */
export function parseHunt(text) {
	if (!text || text === '-') return null;
	const [rec, prog = ''] = text.split('@');
	const f = rec.split('/');
	const type = Number(f[0]) || 1;
	const pg = prog ? prog.split(',').map(Number) : [];
	let objectives;
	if (type === 2) {
		objectives = [{ map: true, goal: Number(f[6]) || 0, done: pg[0] || 0 }];
	} else {
		objectives = (f[6] || '').split(',').filter(Boolean).map((token, i) => {
			const [id, goal, level] = token.split(':').map(Number);
			return { id, goal, level: level || 0, done: pg[i] || 0 };
		});
	}
	const rewards = { base: 0, job: 0, zeny: 0, items: [], buffs: [] };
	for (const token of (f[7] || '').split(',').filter(Boolean)) {
		const kind = token[0], value = token.slice(1);
		if (kind === 'b') rewards.base += Number(value) || 0;
		else if (kind === 'j') rewards.job += Number(value) || 0;
		else if (kind === 'z') rewards.zeny += Number(value) || 0;
		else if (kind === 'i') {
			const [id, qty] = value.split('x').map(Number);
			if (id > 0) rewards.items.push({ id, qty: qty || 1 });
		} else if (kind === 's') {
			const [sc, sec, val, ...label] = value.split(':');
			rewards.buffs.push({ sc: +sc, sec: +sec || 0, val: +val || 0, label: label.join(':') || `Efeito #${sc}` });
		}
	}
	const hunt = {
		type, map: f[1] || '', minLv: Number(f[2]) || 0, maxLv: Number(f[3]) || 0,
		classes: f[4] || '', flags: f[5] || '', objectives, rewards
	};
	hunt.complete = objectives.length > 0 && objectives.every(o => o.done >= o.goal);
	hunt.noDeath = hunt.flags.includes('d');
	hunt.autoReward = hunt.flags.includes('a');  // catálogo: recompensa pelas regras no sorteio
	hunt.autoCount = hunt.flags.includes('q');   // catálogo: quantidade de abates pelas regras
	hunt.fromCatalog = hunt.flags.includes('c'); // no quadro: veio do catálogo
	return hunt;
}

// Caracteres que o registro usa como separador (e o chat/protocolo também).
const UNSAFE = /[\/,:~|@#\s]+/g;
const cleanLabel = text => String(text || '').replace(/[\/,~|@#]/g, ' ').replace(/\s+/g, ' ').trim();

/** Caçada -> texto do registro (o inverso de parseHunt, sem progresso). */
export function serializeHunt(h) {
	const map = String(h.map || '').replace(UNSAFE, '');
	const objs = h.type === 2
		? String(Math.max(1, h.objectives[0]?.goal | 0))
		: h.objectives.map(o => `${o.id | 0}:${Math.max(1, o.goal | 0)}:${o.level | 0}`).join(',');
	const r = h.rewards, rw = [];
	if (r.base > 0) rw.push(`b${r.base | 0}`);
	if (r.job > 0) rw.push(`j${r.job | 0}`);
	if (r.zeny > 0) rw.push(`z${r.zeny | 0}`);
	for (const it of r.items) rw.push(`i${it.id | 0}x${Math.max(1, it.qty | 0)}`);
	for (const b of r.buffs) rw.push(`s${b.sc | 0}:${Math.max(1, b.sec | 0)}:${b.val | 0}:${cleanLabel(b.label)}`);
	const classes = String(h.classes || '').replace(/[^f0-9,]/g, '');
	const flags = (h.noDeath ? 'd' : '') + (h.autoReward ? 'a' : '') + (h.autoCount ? 'q' : '');
	return [h.type === 2 ? 2 : 1, map, h.minLv | 0, h.maxLv | 0, classes, flags, objs, rw.join(',')].join('/');
}

export function huntTitle(h) {
	if (h.type === 2) return `Abater ${h.objectives[0].goal} monstros em ${mapName(h.map)}`;
	if (h.objectives.length === 1) return `Caçar ${h.objectives[0].goal}× ${mobName(h.objectives[0].id)}`;
	if (!h.objectives.length) return 'Caçada sem objetivos';
	return `Caçada mista: ${h.objectives.map(o => mobName(o.id)).join(', ')}`;
}

// ---------------------------------------------------------------------------
// Arte. O Client.loadFile responde NA HORA quando o arquivo está em cache —
// antes de o elemento entrar na tela —, então nada pode depender de
// `isConnected` no callback: tudo passa por Promise (sempre assíncrona).
// Falha pode ser passageira (mapa carregando): não guarda o "sem imagem".
// ---------------------------------------------------------------------------
function cachedLoad(cache, key, path) {
	if (!cache.has(key)) {
		const load = new Promise(resolve => {
			try { Client.loadFile(path, url => resolve(url || null), () => resolve(null)); }
			catch (e) { resolve(null); }
		});
		cache.set(key, load);
		load.then(url => { if (!url) cache.delete(key); });
	}
	return cache.get(key);
}
const mapArt = new Map();
const itemArtCache = new Map();

export function mapImage(map) { return cachedLoad(mapArt, map, `${DB.INTERFACE_PATH}map/${map}.bmp`); }

/** A ilustração grande do item (a do Cash Shop), ou null. */
export function itemArt(id) {
	const info = DB.getItemInfo(id);
	if (!info?.identifiedResourceName) return Promise.resolve(null);
	return cachedLoad(itemArtCache, id, `${DB.INTERFACE_PATH}collection/${info.identifiedResourceName}.bmp`);
}

export function minimap(map, className) {
	const box = el('div', className);
	const img = el('img');
	img.alt = '';
	box.append(img);
	mapImage(map).then(url => { if (url) img.src = url; else box.classList.add('none'); });
	return box;
}

export function itemIconImg(id, className = 'cw-item-icon') {
	const img = el('img', className);
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; });
	return img;
}

/** Janela de descrição do próprio jogo (o clique direito do inventário). */
export function showItemInfo(id, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	const info = DB.getItemInfo(id);
	if (!info) return;
	if (ItemInfo.uid === id && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = id;
	ItemInfo.setItem({ ITID: id, IsIdentified: 1, count: 1, type: info.type ?? 3 });
}

/** Descrição do item sem os códigos de cor (^RRGGBB). */
export function itemDescription(id) {
	const lines = DB.getItemInfo(id)?.identifiedDescriptionName;
	const text = Array.isArray(lines) ? lines.join('\n') : String(lines || '');
	return text.replace(/\^[0-9a-fA-F]{6}/g, '').trim();
}

// ---------------------------------------------------------------------------
// Tabelas
// ---------------------------------------------------------------------------
/** Famílias de classe para o requisito "f<id>" (a família inteira da classe base). */
export const FAMILIES = [
	{ id: 0, name: 'Aprendiz' }, { id: 1, name: 'Espadachim' }, { id: 2, name: 'Mago' },
	{ id: 3, name: 'Arqueiro' }, { id: 4, name: 'Noviço' }, { id: 5, name: 'Mercador' },
	{ id: 6, name: 'Gatuno' }, { id: 4046, name: 'Taekwon' }, { id: 24, name: 'Justiceiro' },
	{ id: 25, name: 'Ninja' }, { id: 4218, name: 'Doram' }
];
export const RACES = ['Amorfo', 'Morto-vivo', 'Bruto', 'Planta', 'Inseto', 'Peixe', 'Demônio', 'Humanoide', 'Anjo', 'Dragão'];
export const ELEMENTS = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombrio', 'Fantasma', 'Maldito'];
export const SIZES = ['Pequeno', 'Médio', 'Grande'];
