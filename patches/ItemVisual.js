/**
 * UI/Components/ItemVisual/ItemVisual.js — visual de um item vestido no personagem (#913).
 *
 * Abre o SpriteViewer (o mesmo do Bestiário e do Legado) com um personagem desenhado pelo próprio jogo (CharSprite) usando
 * só aquele item: chapéu, capa, arma ou escudo, costume ou não. Animado pelo ACT, com escolha de ação, direção, classe e
 * sexo. Armadura, calçado, acessório e shadow não aparecem no personagem: `has(id)` devolve false.
 *
 *   import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
 *   const win = new GUIComponent('MinhaJanela', css + ItemVisual.css);   // CSS do visualizador (shadow DOM)
 *   const visual = ItemVisual.attach(() => elementoQueRecebe);           // posição relativa/absoluta; cobre o elemento todo
 *   visual.open(itemId);           // abre (ou troca o item)
 *   visual.active / visual.close() // no Esc da janela: if (visual.active) { visual.close(); return false; }
 *   ItemVisual.has(id)             // o item tem lugar no personagem (chapéu, capa, arma, escudo)?
 *   ItemVisual.lookOf(id)          // { part, v, txt, view } ou null
 *   await ItemVisual.spriteIndex() // lista de sprites do servidor de arquivos (uma vez por sessão, ~0,6 s)
 *   ItemVisual.spriteState(id)     // 'yes' | 'fx' (só efeito) | 'no' (chapéu/capa sem desenho) | 'none' (sem lugar) | 'unknown'
 *   ItemVisual.setOwn('h' | 'r', view, on) // chapéu ou capa gravado depois que a lista foi lida (desenho próprio, #941): conta como 'yes'.
 *                                         // Desenho de chapéu também serve à Capa: fica preso à cabeça (RobeLayer.setHelm)
 *   await ItemVisual.searchFiles(regex)    // caminhos do servidor de arquivos (UTF-8, barra invertida)
 *   ItemVisual.tryItem(id) / untry() // veste no personagem do jogador, só no client: efeito de chapéu + visual na peça ('' ou erro)
 *   ItemVisual.tryOn(fx)           // só o efeito de chapéu
 *   ItemVisual.isOn(fx)            // esse efeito de chapéu está provado agora?
 *   await ItemVisual.thumb(id, canvas, { only, view, max }) // miniatura parada (de frente) do item vestido no canvas; true/false.
 *                                  // `focus`: chapéu recortado na cabeça e no item, maior (grade do Armário); capa continua de corpo inteiro.
 *                                  // `who`: outro personagem { job, sex, head, headpalette, bodypalette } no lugar do jogador
 *                                  // Em fila (16 carregando, o pedido mais novo primeiro; o desenho divide os quadros da tela); canvas fora da página é pulado; `max` = zoom máximo. Cartões do Conferir do editor (#939)
 *   const stop = ItemVisual.thumbPlay(canvas, { walk }) // anima a miniatura já desenhada (chapéu/capa animados); stop() volta a parada.
 *                                  // `walk`: item sem animação parado anda no lugar (Ferreiro, Tecelão)
 *   const stop = await ItemVisual.turn(canvas, id, { view, max, who, dir, onDir, play }) // `play` = anima sem o mouse em cima; preview que gira: corpo inteiro, arrastar (mouse ou dedo) ou os
 *                                  // botões [data-turn="-1|1"] ao lado do canvas; anima com o mouse em cima. dir 0 a 7, 0 = de frente
 *                                  // carta de efeito ou pegada (item sem desenho): a miniatura e o preview mostram o efeito no personagem, e com pegada ele anda (#1719).
 *                                  // `fx`: número de um efeito, no lugar do que o item desenha
 *   ItemVisual.playOnce(efId)      // toca um efeito de um instante (EF_*, o do specialeffect2) no personagem, só no client ('' ou erro)
 *   "Só o item" (switch no visualizador, localStorage ItemVisual.soItem): só o sprite do item, na prévia e na folha
 *   "Grade de pixels" (switch, localStorage ItemVisual.grade): ladrilhos de 1 pixel do sprite no fundo da prévia, com o zoom
 *   "Contorno do sprite" (switch, localStorage ItemVisual.contorno): borda no quadro do .spr do item, com "L × A px"
 *   Prévia: roda = zoom no cursor, arrastar (mouse, dedo) = mover, dois dedos = zoom, clique duplo = volta (SpriteViewer `pan`)
 *
 * Chapéu e capa usam o View do item_db (ItemMeta.view, o que o servidor manda; sem ele, o ClassNum do itemInfo); arma e escudo, o próprio id (o client acha o desenho pelo tipo, como
 * no jogo). Sem ClassNum, o chapéu não aparece e o visualizador avisa. Item que liga efeito de chapéu (aura, pé; tabela
 * `fx` do ItemMeta, do `hateffect` no script) conta como visual: o efeito não aparece no canvas, então o visualizador
 * oferece "Provar no personagem". Guia: UI-PADROES.md → "ItemVisual".
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import OwnGear from 'DB/Items/OwnGear.js';
import Session from 'Engine/SessionStorage.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { createViewer, pixelTools, viewerCss } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { charSource, makeChar, loadChar, drawChar, poseBox, turnBox } from 'UI/Components/LegadoWindow/CharSprite.js';
import EfeitoTela from './EfeitoTela.js';
import EffectManager from 'Renderer/EffectManager.js';
// Efeito de chapéu pelo motor do client oficial (merge do upstream de 2026-12): o mesmo caminho do pacote
// ZC_EQUIPMENT_EFFECT. SetStackedEffect empilha, então provar e tirar não apaga o efeito que o item vestido já liga.
import { equipmentEffect } from 'Renderer/Effects/RagEffect/StatusChange.js';
import { bindRagEffects } from 'Renderer/Effects/RagEffect/RagEffectEngine.js';
import { whenHatScriptLoaded, isHatEffect, callHatScript } from 'DB/Effects/HatEffectLoader.js';
import Renderer from 'Renderer/Renderer.js';
import JobConst from 'DB/Jobs/JobConst.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';

/** Classes da 4ª (as do simulador das Caixas) para trocar no visualizador. */
const CLASSES = [['Sky Emperor', 4302], ['Dragon Knight', 4252], ['Imperial Guard', 4258], ['Arch Mage', 4255], ['Elemental Master', 4261],
	['Meister', 4253], ['Biolo', 4259], ['Cardinal', 4256], ['Inquisitor', 4262], ['Windhawk', 4257], ['Troubadour', 4263], ['Trouvere', 4264],
	['Shadow Cross', 4254], ['Abyss Chaser', 4260], ['Soul Ascetic', 4303], ['Shinkiro', 4304], ['Shiranui', 4305], ['Night Watch', 4306],
	['Hyper Novice', 4307], ['Spirit Handler', 4308]];

/**
 * Todas as classes jogáveis do client, agrupadas (#984): do JobConst, sem montarias, transformações, roupas de evento e as
 * variantes de costume. Nome como no jogo (MonsterTable, o mesmo da janela Personagens). Montada uma vez.
 */
const NOT_PLAYABLE = /RIDING|CHICKEN|^(FROG|PECO|PIG|OSTRICH|PORING|SHEEP|FOX|DOG|LION|HAETAE)_|^COSTUME_|_2ND$|^JOB_|^DO_CART|^TRIBE_|^(MARRIED|XMAS|SUMMER|SUMMER2|HANBOK|OKTOBERFEST|WEREWOLF|WERERAPTOR|GANGSI|DEATHKNIGHT|COLLECTOR)$|[A-Z]2(_[HB])?$/;
const GROUPS = ['4ª classes', '3ª classes', 'Transcendentais', '2ª classes', '1ª classes', 'Expandidas', 'Bebês'];
function groupOf(key, id) {
	if (/_B$/.test(key)) return 'Bebês';
	if ((id >= 4252 && id <= 4264) || (id >= 4302 && id <= 4308)) return '4ª classes';
	if (id >= 4054 && id <= 4079) return '3ª classes';
	if (id >= 4001 && id <= 4022) return 'Transcendentais';
	if (id >= 7 && id <= 21) return '2ª classes';
	if (id <= 6) return '1ª classes';
	return 'Expandidas';
}
let jobsCache = null;
/** [{ group, list: [[nome, id], ...] }] na ordem de GROUPS. */
export function jobGroups() {
	if (jobsCache) return jobsCache;
	const by = new Map(GROUPS.map(g => [g, []]));
	for (const [key, id] of Object.entries(JobConst)) {
		if (typeof id !== 'number' || NOT_PLAYABLE.test(key)) continue;
		const name = MonsterTable[id] ? String(MonsterTable[id]) : key.toLowerCase().replace(/(^|_)(\w)/g, (m, a, b) => (a ? ' ' : '') + b.toUpperCase());
		by.get(groupOf(key, id)).push([name, id]);
	}
	jobsCache = GROUPS.map(group => ({ group, list: by.get(group).sort((a, b) => a[1] - b[1]) })).filter(g => g.list.length);
	return jobsCache;
}
/** Classes de um sexo só (1 = masculino, 0 = feminino): Bard/Clown/Minstrel/Troubadour e Kagerou só masculinos; Dancer/Gypsy/
 *  Wanderer/Trouvere e Oboro só femininas; Shinkiro masculino e Shiranui feminina (com as versões bebê). */
export const SEX_LOCK = {
	19: 1, 4020: 1, 4042: 1, 4068: 1, 4075: 1, 4104: 1, 4263: 1, 4211: 1, 4223: 1, 4304: 1,
	20: 0, 4021: 0, 4043: 0, 4069: 0, 4076: 0, 4105: 0, 4264: 0, 4212: 0, 4224: 0, 4305: 0,
};
/** Lista simples [[nome, id]] de todas as classes (pacote .zip com "Todas as classes"). */
export const allJobs = () => jobGroups().flatMap(g => g.list);

export const css = viewerCss + `
.sv-extra .ui-select select{min-width:150px}
.sv-extra .iv-info{color:var(--ui-tx-3)}
.sv-extra .iv-try{min-width:170px;justify-content:center}
.sv-extra .iv-only{flex:none}
.sv .sv-stage{image-rendering:pixelated}`;

/** O número que veste a peça no personagem. Arma: o visual do item, como o mapa faz (o número do item mostraria sempre a do tipo, #1361).
 *  `ov` = View de fora (rascunho do editor): um desenho próprio de arma ou escudo ainda sem item (#1044). */
function wearing(L, ov) {
	const gear = L.part === 'weapon' || L.part === 'shield', own = gear && ov ? OwnGear.get(ov) : null;
	if (!gear) return ov === undefined || ov === null ? L.v : Number(ov);
	if (own) { OwnGear.setBase(ov, L.part === 'shield' ? { alt: L.v } : { type: DB.getWeaponType(L.v, true) || Math.max(0, ItemMeta.RA_WEAPON.indexOf(ItemMeta.get(L.v)?.subtype || '')), alt: Number(DB.getItemInfo(L.v)?.ClassNum) || 0 }); return Number(ov); }
	return L.part === 'weapon' ? DB.getWeaponViewID(L.v) || L.v : L.v;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = id => itemName?.(id) || DB.getItemInfo(id)?.identifiedDisplayName || `#${id}`;

function partOf(m, id) {
	const loc = new Set(m.loc.map(n => n.replace(/^Costume_/, '')));
	// o View do item_db é o que o servidor manda no jogo; o ClassNum do itemInfo do client falta ou difere em parte dos costumes
	const view = Number(ItemMeta.view?.(id)) || Number(DB.getItemInfo(id)?.ClassNum) || 0;
	if (m.type === 'Weapon') return { part: 'weapon', v: id, txt: 'arma', view };
	if (loc.has('Left_Hand')) return { part: 'shield', v: id, txt: 'escudo', view };
	if (loc.has('Head_Top')) return { part: 'accessory2', v: view, txt: 'cabeça, topo', view };
	if (loc.has('Head_Mid')) return { part: 'accessory3', v: view, txt: 'cabeça, meio', view };
	if (loc.has('Head_Low')) return { part: 'accessory', v: view, txt: 'cabeça, baixo', view };
	if (loc.has('Garment')) return { part: 'robe', v: view, txt: 'capa', view };
	return null;
}
/** Onde o item aparece no personagem: { part, v, txt, view, fx } ou null (sem visual). `fx` = efeito de chapéu que ele
 *  liga (aura, efeito no pé...; ItemMeta.hatEffect). Item só com efeito (sem sprite próprio no lugar): part ''. */
export function lookOf(id) {
	const m = ItemMeta.get(id);
	const fx = ItemMeta.hatEffect?.(id) || 0;
	if (!m?.loc) return fx && m?.type === 'Card' ? { part: '', v: 0, txt: 'efeito', view: 0, fx } : null;   // carta de efeito ou pegada (#1719)
	const base = m.type === 'Shadowgear' ? null : partOf(m, id);
	if (!base) return fx ? { part: '', v: 0, txt: 'efeito', view: 0, fx } : null;
	return { ...base, fx };
}
export const has = id => !!lookOf(id);

// ---------------------------------------------------------------- provar o efeito no personagem (#913)
// O efeito de chapéu é desenhado pelo jogo no mapa (STR/EffectTable em WebGL), não no canvas do visualizador. "Provar"
// liga o efeito no SEU personagem, só neste client (como o pacote de hat effect faria; ao abrir um item com efeito ele
// já liga sozinho), até "Tirar" ou até o visualizador
// fechar por qualquer caminho (Fechar, Esc, janela fechada ou desmontada). Não muda nada no servidor nem no personagem.
// Se você já usa esse efeito de verdade, não mexe.
const trying = new Set();   // efeitos provados agora
const lookTry = new Map();  // peça -> { prev, v }: visual do item vestido no personagem só no client (#913)
export const isTrying = fx => trying.has(fx) || lookTry.size > 0;
/** Tira o que foi provado: o efeito `fx` (ou todos, sem `fx`) e, sem `fx`, também o visual vestido. */
export function untry(fx) {
	const e = Session.Entity;
	for (const f of fx ? [fx] : [...trying]) {
		if (!trying.delete(f)) continue;
		if (e) equipmentEffect(e, f, false);
	}
	if (fx) return;
	for (const [part, { prev, v }] of lookTry) {
		lookTry.delete(part);
		if (!e) continue;
		if (part === 'robe') delete e._robeLayer;
		// só volta se ninguém mudou a peça no meio (o servidor manda o visual novo quando o jogador troca de item)
		const now = Number(e[part]) || 0;
		if (now !== v && now !== prev) continue;
		e[part] = prev;   // 0 = sem peça: o desenho só mostra valor > 0
		// o sprite provado pode terminar de carregar depois e voltar por cima: confere de novo
		setTimeout(() => { if (!lookTry.has(part) && (Number(e[part]) || 0) === v) e[part] = prev; }, 1500);
	}
}
/** Veste o visual do item (chapéu, capa, arma, escudo) no personagem do jogador, só no client, até `untry()`. */
function tryLook(L, layer) {
	const e = Session.Entity;
	if (!e || !L?.part || !L.v) return;
	const cur = lookTry.get(L.part);
	lookTry.set(L.part, { prev: cur ? cur.prev : Number(e[L.part]) || 0, v: L.v });
	if (L.part === 'robe' && layer) e._robeLayer = layer;
	e[L.part] = L.v;
}
/** Prova o item no personagem (`layer`: função com a camada do rascunho, editor de itens): o efeito de chapéu e, se tiver desenho, o visual na peça dele. '' ou o motivo de não ligar o efeito. */
export function tryItem(id, layer = null) {
	const L = lookOf(id);
	if (!L) return 'Este item não aparece no personagem.';
	if (L.part && spriteState(id) !== 'no' && spriteState(id) !== 'fx') tryLook({ ...L, v: wearing(L, L.view || undefined) }, layer);
	return L.fx ? tryOn(L.fx) : '';
}
export const isOn = fx => trying.has(fx);
/** Toca uma vez um efeito EF_* no personagem do jogador, só neste client (o mesmo que o pacote do specialeffect2 faz). */
export function playOnce(efId) {
	const e = Session.Entity;
	if (!e) return 'Sem personagem no mapa.';
	if (!(Number(efId) >= 0)) return 'Efeito desconhecido.';
	bindRagEffects(EffectManager);
	EffectManager.spam({ effectId: Number(efId), ownerAID: e.GID });
	return '';
}
/** Pegada (tipo 3 = PNG, 4 = STR): mora na FootPrintEffectTable, que o isHatEffect não olha (#1685). */
const isFootprint = fx => [3, 4].includes(callHatScript('GetEffectType', 'd>d', [Number(fx)])?.[0]);
export function tryOn(fx) {
	const e = Session.Entity;
	if (!fx || !e) return 'Sem personagem no mapa.';
	if (trying.has(fx)) return '';
	if (!isHatEffect(fx) && !isFootprint(fx)) return 'O client não conhece este efeito (hateffectinfo).';
	trying.add(fx);
	bindRagEffects(EffectManager);
	// o mesmo que o pacote de efeito de equipamento faz: pegadas (tipo 3/4) aparecem ao andar
	whenHatScriptLoaded(() => {
		if (trying.has(fx) && Session.Entity === e) equipmentEffect(e, fx, true);
	});
	return '';
}

// ---------------------------------------------------------------- existe o desenho? (#913)
// Uma busca no servidor de arquivos (o POST `filter=` que o próprio FileManager.search usa) traz todos os .spr de chapéu
// (악세사리) e de capa (로브). Arma e escudo sempre têm desenho pelo tipo. A lista vem em UTF-8; os nomes das tabelas do
// client vêm em EUC-KR lido como latin1 e são convertidos antes de comparar.
let index = null, indexing = null;
const stateCache = new Map();
const euckr = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
function uni(text) {
	const s = String(text || '');
	if (!euckr || ![...s].some(c => c.charCodeAt(0) > 127) || [...s].some(c => c.charCodeAt(0) > 255)) return s;
	return euckr.decode(Uint8Array.from(s, c => c.charCodeAt(0)));
}
const BS = String.fromCharCode(92);   // barra invertida dos caminhos da lista do servidor
const norm = path => uni(path).replace(/\//g, BS).toLowerCase();
/** Desenhos próprios (#941) e prévias: gravados depois da lista de sprites, que é lida uma vez por sessão. */
const own = { h: new Set(), r: new Set() };
export function setOwn(kind, view, on) {
	if (on) own[kind].add(Number(view));
	else own[kind].delete(Number(view));
	if (kind === 'h') RobeLayer.setHelm(view, on);
	stateCache.clear();
}
const isOwn = L => own.h.has(Number(L.view)) || (L.part === 'robe' && own.r.has(Number(L.view)));
export { search as searchFiles };
async function search(filter) {
	const base = String(globalThis.ROConfig?.remoteClient || '/');
	const r = await fetch(base, { method: 'POST', headers: { 'Content-type': 'application/x-www-form-urlencoded' }, body: `filter=${encodeURIComponent(filter)}` });
	if (!r.ok) throw new Error(`HTTP ${r.status}`);
	return (await r.text()).split('\n');
}
/** Carrega (uma vez) a lista de sprites de chapéu e capa. Devolve true quando há lista; false se o servidor não respondeu. */
export function spriteIndex() {
	if (!indexing) indexing = (async () => {
		try {
			const [hats, robes] = await Promise.all([search(`악세사리.*${BS}.spr$`), search(`로브.*${BS}.spr$`)]);
			const hat = new Set(hats.map(l => l.trim().toLowerCase()).filter(Boolean));
			const robe = new Set();
			for (const l of robes) { const p = l.trim().toLowerCase().split(BS); if (p.length > 4) robe.add(p[3]); }
			index = { hat, robe };
			stateCache.clear();
			return true;
		} catch (e) {
			console.warn('[ItemVisual] lista de sprites indisponível', e);
			indexing = null;   // tenta de novo na próxima vez
			return false;
		}
	})();
	return indexing;
}
/** 'yes' | 'fx' (sem sprite, mas liga um efeito) | 'no' | 'none' | 'unknown'. Chapéu: o .spr de algum dos sexos; capa: a
 *  pasta em sprite/로브. */
export function spriteState(id) {
	const L = lookOf(id);
	if (!L) return 'none';
	if (!L.part) return 'fx';
	if (L.part === 'weapon' || L.part === 'shield' || isOwn(L)) return 'yes';
	if (!index) return 'unknown';
	let st = stateCache.get(id);
	if (st) return st;
	if (!L.view) st = 'no';
	else if (L.part === 'robe') {
		const path = DB.getRobePath(L.view, 0, 1) || DB.getRobePath(L.view, 0, 0);
		st = path && index.robe.has(norm(path).split(BS)[3]) ? 'yes' : 'no';
	} else {
		st = [1, 0].some(sex => { const path = DB.getHatPath(L.view, sex); return !!path && index.hat.has(`${norm(path)}.spr`); }) ? 'yes' : 'no';
	}
	if (st === 'no' && L.fx) st = 'fx';
	stateCache.set(id, st);
	return st;
}

// classe e sexo escolhidos valem para a próxima abertura (em qualquer janela)
const pick = { job: -1, sex: -1 };

// "Só o item" (#919): o personagem do visualizador desenha só o sprite do item (sem corpo, cabelo nem outras peças). A âncora da cabeça continua sendo
// calculada pelo corpo (o renderElement só pula o desenho das camadas), então chapéu e capa ficam no lugar. Vale para a
// prévia e para a folha de sprites. Fica gravado no localStorage (entra nas cópias do launcher).
const ONLY_KEY = 'ItemVisual.soItem';
let onlyItem = (() => { try { return localStorage.getItem(ONLY_KEY) === '1'; } catch { return false; } })();
function setOnlyItem(v) {
	onlyItem = !!v;
	try { if (onlyItem) localStorage.setItem(ONLY_KEY, '1'); else localStorage.removeItem(ONLY_KEY); } catch { /* cheio */ }
}
/** "Só o item": o personagem do visualizador desenha só as camadas do sprite da peça do item (`part`); corpo, cabelo,
 *  outros chapéus, arma/escudo padrão, sombra e o resto ficam de fora (só esta instância). A comparação é pelo sprite
 *  (files[part]), porque chapéus e cabelo chegam com o mesmo tipo 'head' no renderLayer. */
function hideBody(entity, part, only = () => onlyItem) {
	const draw = entity.renderLayer;
	entity.renderLayer = function (layer, spr, pal, size, pos, type, ...rest) {
		const f = part && this.files?.[part];
		const item = !!f?.spr && Client.loadFile(f.spr) === spr;
		if (only() && !item) return;
		// o contorno do sprite (CharSprite `bounds`) pega só as camadas do item, com o tamanho do quadro no .spr
		this._boundsLayer = item;
		try { return draw.call(this, layer, spr, pal, size, pos, type, ...rest); } finally { this._boundsLayer = false; }
	};
}
function onlySwitch(enabled, onChange) {
	const lab = document.createElement('label');
	lab.className = 'ui-switch iv-only';
	lab.title = enabled ? 'Mostra só o desenho do item, sem o personagem e sem nenhuma outra peça (vale também para a folha de sprites)'
		: 'Este item não tem desenho próprio (só efeito): não há o que mostrar sozinho';
	lab.innerHTML = `<input type="checkbox"${onlyItem && enabled ? ' checked' : ''}${enabled ? '' : ' disabled'}><i></i>Só o item`;
	lab.firstChild.addEventListener('change', e => onChange(e.target.checked));
	return lab;
}

function select(options, value, onChange) {
	const wrap = document.createElement('span');
	wrap.className = 'ui-select';
	const sel = document.createElement('select');
	// [[texto, valor]] ou [{ group, list }] (com optgroup)
	const opt = ([t, v]) => `<option value="${v}">${esc(t)}</option>`;
	sel.innerHTML = options.map(o => (Array.isArray(o) ? opt(o) : `<optgroup label="${esc(o.group)}">${o.list.map(opt).join('')}</optgroup>`)).join('');
	sel.value = String(value);
	sel.addEventListener('change', () => onChange(Number(sel.value)));
	sel.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });   // setas não andam com o personagem
	wrap.append(sel);
	return wrap;
}

/** Liga o visualizador a um elemento da janela (`host`: o elemento ou uma função que o devolve; criado no 1º open). */
/**
 * Folha de sprites do item vestido, em PNG com fundo transparente, fora da tela (#980, "Baixar pacote"). `only`: só o item
 * (sem corpo nem cabelo). Classe de um sexo só usa o dela. null = o item não aparece no personagem ou a classe não carregou.
 */
export async function sheetPng(id, { job, sex = 0, only = false } = {}) {
	const L = lookOf(id);
	if (!L?.part) return null;
	if (job in SEX_LOCK) sex = SEX_LOCK[job];
	const e = Session.Entity;
	const look = { job, sex, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 };
	look[L.part] = wearing(L);
	const entity = makeChar(look, `pack_${id}_${job}_${sex}_${only ? 1 : 0}`);
	hideBody(entity, L.part, () => only);
	entity.measureTag = () => (only ? 'item' : '');
	const src = await charSource(entity);
	if (!src) return null;
	const canvas = document.createElement('canvas');
	src.sheet(canvas, { bg: null });
	const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
	return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}
/**
 * Miniatura parada do item vestido: personagem de frente, parado, com a classe e o sexo do jogador (#939, cartões do
 * Conferir do editor de itens). `only`: só o item. `view`: outro View para chapéu e capa (rascunho). Fila de 16 por vez (#1724:
 * quase todo o tempo é espera de arquivo, e com 3 a grade enchia de um em um); os pedidos da última rolagem passam na frente; canvas que saiu da página antes da vez é pulado. true = desenhou.
 */
const thumbQueue = [];
let thumbRunning = 0, thumbBatch = 0, batchOpen = false;
const THUMBS = 16, DRAW_MS = 10;
/** Desenhar custa CPU: até 10 ms por quadro da tela, para a rolagem não engasgar quando muitos arquivos chegam juntos. */
const drawQueue = [];
let drawing = false;
const nextFrame = fn => (document.hidden ? setTimeout(fn, 16) : requestAnimationFrame(fn));   // aba escondida não tem quadro
function runDraws() {
	const end = performance.now() + DRAW_MS;
	do drawQueue.shift()?.(); while (drawQueue.length && performance.now() < end);
	drawing = drawQueue.length > 0;
	if (drawing) nextFrame(runDraws);
}
const drawSoon = fn => new Promise((resolve, reject) => {
	drawQueue.push(() => { try { resolve(fn()); } catch (error) { reject(error); } });
	if (!drawing) { drawing = true; nextFrame(runDraws); }
});
const heads = new Map();   // classe, sexo e cabelo -> área da cabeça (a mesma em todo card)
const thumbOf = new WeakMap();   // canvas -> { entity, max, cena } da última miniatura (para animar no hover)
/** Efeito a mostrar: o pedido, ou o do item que não tem desenho. */
const efeitoDe = (L, fx) => fx || (L && !L.part ? L.fx : 0);
const cenaDe = n => (ItemMeta.isFootprint(n) ? { pe: n } : { fx: n });
/** Recorte do card de efeito: o personagem e o que sobe acima dele; na pegada, lugar para o rastro. */
const areaDe = n => (ItemMeta.isFootprint(n) ? { x1: -48, x2: 104, y1: -122, y2: 24 } : { x1: -74, x2: 74, y1: -Math.max(116, Math.min(260, EfeitoTela.altura(n))), y2: 30 });
const corpoDe = who => { const e = Session.Entity, job = Number(e?.job) || CLASSES[0][1]; return who ? { ...who } : { job, sex: job in SEX_LOCK ? SEX_LOCK[job] : Number(e?.sex) || 0, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 }; };
export function thumb(id, canvas, { only = false, view = 0, max = 0, focus = false, who = null, fx = 0 } = {}) {
	return new Promise(resolve => {
		thumbQueue.push(async () => {
			if (!canvas?.isConnected) return false;
			const L0 = lookOf(id), efeito = efeitoDe(L0, fx);
			if (efeito) {
				const entity = makeChar(corpoDe(who), `efeito_${efeito}`), [ok, corpo] = await Promise.all([EfeitoTela.pronto(efeito), loadChar(entity)]);
				if (!corpo) return false;
				return drawSoon(() => {
					if (!canvas.isConnected) return false;
					const t = { entity, max: max || 2, box: areaDe(efeito), cena: cenaDe(efeito), dir: ItemMeta.isFootprint(efeito) ? 1 : 0 };
					paintCena(canvas, t, EfeitoTela.PARADO(efeito));
					thumbOf.set(canvas, t);
					return ok;
				});
			}
			if (!L0?.part) return false;
			const L = { ...L0, v: wearing(L0, view || undefined) };
			const e = Session.Entity;
			const job = Number(e?.job) || CLASSES[0][1];
			const sex = job in SEX_LOCK ? SEX_LOCK[job] : Number(e?.sex) || 0;
			const look = who ? { ...who } : { job, sex, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 };
			look[L.part] = L.v;
			const entity = makeChar(look, `thumb_${id}_${L.v}_${only ? 1 : 0}`);
			let mode = '';   // medindo: só o item, ou só a cabeça
			hideBody(entity, L.part, () => only || mode === 'item');
			if (focus) hideBody(entity, 'head', () => mode === 'head');
			entity.measureTag = () => (only ? 'item' : '');
			if (!await loadChar(entity)) return false;
			return drawSoon(() => {
				if (!canvas.isConnected) return false;
				let box = null;
				if (focus && !only && L.part !== 'robe') {
					mode = 'item'; const a = poseBox(entity);
					const key = `${look.job}|${look.sex}|${look.head}`;
					mode = 'head'; const b = heads.get(key) || poseBox(entity);
					heads.set(key, b);
					mode = '';
					box = { x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2 + 6) };
				}
				const top = max || (only ? 3 : 2);
				// time 0: parado de frente (sem o quadro da cabeça virada que o relógio escolheria)
				drawChar(canvas, entity, { action: 0, direction: 0, play: false, time: 0, max: top, box });
				thumbOf.set(canvas, { entity, max: top, box });
				return true;
			});
		});
		if (!batchOpen) { batchOpen = true; thumbBatch++; queueMicrotask(() => { batchOpen = false; }); }   // um pedido de grade = um lote
		Object.assign(thumbQueue[thumbQueue.length - 1], { done: resolve, canvas, batch: thumbBatch });
		pumpThumbs();
	});
}
const paintCena = (canvas, t, time) => drawChar(canvas, t.entity, { direction: t.dir, play: false, time: 0, max: t.max, box: t.box, cena: { ...t.cena, t: time } });
/** Anima a miniatura desenhada por `thumb` (parado, de frente: só chapéus e capas animados se mexem). Devolve stop(). */
export function thumbPlay(canvas, { walk = false } = {}) {
	const t = thumbOf.get(canvas);
	if (!t) return () => {};
	let raf = 0;
	if (t.cena) {
		const fx = t.cena.fx || t.cena.pe, start = performance.now() - EfeitoTela.PARADO(fx);   // continua do quadro parado
		const run = now => { if (!canvas.isConnected) return; paintCena(canvas, t, now - start); raf = requestAnimationFrame(run); };
		raf = requestAnimationFrame(run);
		return () => { cancelAnimationFrame(raf); if (canvas.isConnected) paintCena(canvas, t, EfeitoTela.PARADO(fx)); };
	}
	const action = walk && !movesIdle(t.entity, 0) ? 1 : 0;
	const tick = () => {
		if (!canvas.isConnected) return;
		drawChar(canvas, t.entity, { action, direction: 0, play: true, max: t.max, box: t.box });
		raf = requestAnimationFrame(tick);
	};
	tick();
	return () => {
		cancelAnimationFrame(raf);
		if (canvas.isConnected) drawChar(canvas, t.entity, { action: 0, direction: 0, play: false, time: 0, max: t.max, box: t.box });
	};
}
/** A peça se mexe com o personagem parado? Compara o desenho em vários instantes: vale para todo tipo de sprite, sem adivinhar pelos quadros do .act. */
const idles = new WeakMap();   // personagem -> Map(direção -> bool)
const probe = document.createElement('canvas');
probe.width = probe.height = 120;
function movesIdle(entity, direction) {
	let known = idles.get(entity);
	if (!known) idles.set(entity, known = new Map());
	if (!known.has(direction)) {
		const ctx = probe.getContext('2d', { willReadFrequently: true }), box = turnBox(entity, [0]);
		const start = entity._spriteStart;   // parado, o quadro do chapéu sai do tempo desde a primeira vez que o personagem foi desenhado (CharSprite, paint)
		const shot = time => { entity._spriteStart = Date.now() - time; drawChar(probe, entity, { action: 0, direction, play: true, max: 2, box }); return new Uint32Array(ctx.getImageData(0, 0, 120, 120).data.buffer); };
		const first = shot(0);
		known.set(direction, [150, 300, 450, 700, 1000, 1500, 2100, 2800].some(time => shot(time).some((p, i) => p !== first[i])));
		entity._spriteStart = start;
	}
	return known.get(direction);
}
/** Ver o cabeçalho. O zoom é o mesmo em qualquer direção, parado ou andando. */
export async function turn(canvas, id, { view = 0, max = 2, who = null, dir = 0, onDir = () => {}, fx = 0, play = false } = {}) {
	const L0 = lookOf(id), efeito = efeitoDe(L0, fx);
	if (!L0?.part && !efeito) return () => {};
	if (efeito) await EfeitoTela.pronto(efeito);
	const L = { ...L0, v: efeito ? 0 : wearing(L0, view || undefined) }, e = Session.Entity, job = Number(e?.job) || CLASSES[0][1];
	const look = who ? { ...who } : { job, sex: job in SEX_LOCK ? SEX_LOCK[job] : Number(e?.sex) || 0, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 };
	if (!efeito) look[L.part] = L.v;
	const entity = makeChar(look, `turn_${id}_${L.v}_${efeito}`);
	if (!await loadChar(entity) || !canvas.isConnected) return () => {};
	const box = efeito ? { ...areaDe(efeito), x1: -100, x2: 100 } : turnBox(entity), stage = canvas.parentElement, start = performance.now(), sempre = !!efeito || play;   // efeito e pegada se mexem sem precisar do mouse
	let raf = 0, over = false, drag = null, dead = false;
	const draw = moving => (efeito ? drawChar(canvas, entity, { direction: dir, play: false, time: 0, max, box, cena: { ...cenaDe(efeito), t: performance.now() - start } }) : drawChar(canvas, entity, { action: moving && !movesIdle(entity, dir) ? 1 : 0, direction: dir, play: moving, ...(moving ? {} : { time: 0 }), max, box }));
	const tick = () => { raf = 0; if (dead || !canvas.isConnected) return; draw(sempre || over || !!drag); if (sempre || over || drag) raf = requestAnimationFrame(tick); };
	const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
	const face = d => { d = (d % 8 + 8) % 8; if (d === dir) return; dir = d; onDir(d); wake(); };
	const events = {
		pointerenter: () => { over = true; wake(); }, pointerleave: () => { over = false; },
		pointerdown: ev => { if (ev.target.closest('[data-turn]')) return; drag = { x: ev.clientX, d: dir }; try { stage.setPointerCapture(ev.pointerId); } catch { /* ponteiro já solto */ } wake(); },
		pointermove: ev => { if (drag) face(drag.d - Math.round((ev.clientX - drag.x) / 34)); },
		pointerup: () => { drag = null; }, pointercancel: () => { drag = null; over = false; },
		click: ev => { const b = ev.target.closest('[data-turn]'); if (b) face(dir + Number(b.dataset.turn)); },
	};
	for (const [name, fn] of Object.entries(events)) stage.addEventListener(name, fn);
	draw(false);
	if (sempre) wake();
	return () => { dead = true; cancelAnimationFrame(raf); for (const [name, fn] of Object.entries(events)) stage.removeEventListener(name, fn); };
}
function pumpThumbs() {
	while (thumbRunning < THUMBS && thumbQueue.length) {
		let at = 0;
		for (let i = 1; i < thumbQueue.length; i++) if (thumbQueue[i].batch > thumbQueue[at].batch) at = i;   // o lote mais novo é o que está na tela agora
		const [job] = thumbQueue.splice(at, 1);
		if (!job.canvas?.isConnected) { job.done(false); continue; }
		thumbRunning++;
		job().catch(() => false).then(ok => { thumbRunning--; job.done(!!ok); pumpThumbs(); });
	}
}

export function attach(host, { fail = () => {}, view = null, layer = null, scope = fn => fn() } = {}) {
	// `scope(fn)`: roda `fn` com o rascunho do item valendo (tipo, posição e View ainda não salvos, editor de itens #1071)
	// `layer()`: camada do desenho na Capa ainda não salva ('a' | 'f' | 't', editor de itens #941)
	// `view(id)`: View de fora (rascunho do editor de itens, #984) para chapéu e capa; trocar classe ou sexo mantém ele
	let viewer = null, raf = 0, current = 0, parent = null;
	const stop = () => cancelAnimationFrame(raf);
	const api = {
		get active() { return !!viewer?.active; },
		/** `keep`: mesma peça com outra classe/sexo; mantém o estado do visualizador (ação, direção, pausa, zoom, posição). */
		open(id, keep = false) { return scope(() => api.show(id, keep)); },
		show(id, keep) {   // só pelo open: o `scope` precisa valer aqui dentro
			const L0 = lookOf(id);
			const ov = view && L0?.part ? view(id) : undefined;
			const L = !L0?.part ? L0 : { ...L0, v: wearing(L0, ov), view: ov === undefined || ov === null ? L0.view : Number(ov) };
			if (!L) return false;
			const el = typeof host === 'function' ? host() : host;
			if (!el) return false;
			if (!viewer || parent !== el) {
				parent = el;
				viewer = createViewer(el, fail, { pan: true });   // zoom no cursor e arrastar para mover (#919)
				el.lastElementChild?.classList.add('ui-scope');   // botões sem classe do visualizador no tema
			}
			const fresh = id !== current;
			if (fresh) untry();   // outro item: o efeito provado do anterior sai
			current = id;
			// item com aura: já veste no personagem ao abrir, efeito e visual juntos (o canvas não desenha efeito); trocar
			// classe/sexo não religa o que o jogador tirou. Falha (pegadas, já usando de verdade, sem mapa) fica quieta.
			if (fresh && L.fx) tryItem(id, layer);
			const e = Session.Entity;
			if (pick.job < 0) pick.job = Number(e?.job) || CLASSES[0][1];
			if (pick.sex < 0) pick.sex = Number(e?.sex) || 0;
			if (pick.job in SEX_LOCK) pick.sex = SEX_LOCK[pick.job];   // classe de um sexo só: vai direto para ele
			const look = { job: pick.job, sex: pick.sex, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 };
			if (L.part) look[L.part] = L.v;
			const entity = makeChar(look, `visual_${id}_${pick.job}_${pick.sex}`);
			if (layer) entity._robeLayer = layer;
			hideBody(entity, L.part);
			entity.measureTag = () => (onlyItem ? 'item' : '');   // o contorno mede o que está desenhado agora   // "Só o item" (o personagem novo mede a área de novo: o zoom se ajusta ao item)
			const jobs = jobGroups().slice();
			if (!allJobs().some(j => j[1] === pick.job)) jobs.unshift({ group: 'Sua classe', list: [[Number(e?.job) === pick.job ? 'Sua classe atual' : `Classe ${pick.job}`, pick.job]] });
			const info = document.createElement('span');
			info.className = 'iv-info';
			const noView = (L.part === 'robe' || L.part.startsWith('accessory')) && !L.view;
			const st = L.part && isOwn(L) ? 'yes' : spriteState(id);
			info.innerHTML = `#${id} · ${esc(ItemMeta.typeText(id) || '')} · ${L.part ? `vestido em: ${esc(L.txt)}` : 'só efeito'}${L.view > 65000 ? ' · desenho novo, ainda não salvo' : L.view ? ` · View ${L.view}` : ''}`
				+ (L.fx ? ` <span class="ui-tag info">efeito no personagem (nº ${L.fx}): o jogo desenha no mapa, não aqui</span>`
					: noView ? ' <span class="ui-tag warn">sem View/ClassNum: o item não aparece</span>'
					: st === 'no' ? ' <span class="ui-tag warn">sem sprite no client: o item não aparece</span>'
					: L.part === 'weapon' ? ' · se a arma não aparecer, escolha uma classe que a use' : '');
			const pixels = pixelTools();   // grade de pixels e contorno (#919)
			const extra = [
				select(jobs, pick.job, v => { pick.job = v; api.open(current, true); }),
				// classe de um sexo só mostra só ele (Trouvere, Oboro...)
				select(pick.job in SEX_LOCK ? [[SEX_LOCK[pick.job] ? 'Masculino (só)' : 'Feminino (só)', SEX_LOCK[pick.job]]] : [['Masculino', 1], ['Feminino', 0]],
					pick.sex, v => { pick.sex = v; api.open(current, true); }),
				// "Só o item" vale no próximo quadro (o desenho lê a opção): sem reabrir, sem reenquadrar; só a folha é refeita
				onlySwitch(!!L.part, v => { setOnlyItem(v); viewer.refresh(); }),
				...pixels.switches,
			];
			if (L.fx) {
				// um botão só, de largura fixa: Provar ⇄ Tirar (o texto muda, o lugar não)
				const b = document.createElement('button');
				const paint = () => {
					const on = isTrying(L.fx);
					b.className = `ui-btn sm iv-try ${on ? 'danger' : 'pri'}`;
					b.textContent = on ? 'Tirar do personagem' : 'Provar no personagem';
					b.title = on ? 'Tira o efeito (e o visual provado) do seu personagem'
						: 'Veste o item no seu personagem (efeito e visual), só neste client, até Tirar ou fechar o visualizador (afaste a janela para ver)';
				};
				b.addEventListener('click', () => {
					if (isTrying(L.fx)) untry();
					else { const err = scope(() => tryItem(id, layer)); if (err) fail(err); }
					paint();
				});
				paint();
				extra.push(b);
			}
			extra.push(info);
			viewer.open(nameOf(id), charSource(entity, pixels), { extra, keep: keep && !fresh, missing: 'Não encontrei a imagem do personagem desta classe.' });
			stop();
			const tick = () => {
				// fechou (Fechar, Esc, janela fechada ou desmontada no teleporte): o efeito provado sai junto
				if (!viewer?.active || !parent?.isConnected) { untry(); current = 0; return; }
				viewer.render();
				raf = requestAnimationFrame(tick);
			};
			raf = requestAnimationFrame(tick);
			return true;
		},
		close() { if (viewer?.active) viewer.close(); stop(); untry(); current = 0; },
	};
	return api;
}

/** O View ou o recurso do item mudou (editor de itens, #929): esquece o "tem sprite?" guardado. Sem id, esquece todos. */
export function forget(id) {
	if (id === undefined) stateCache.clear();
	else stateCache.delete(Number(id));
}

const ItemVisual = { css, lookOf, has, attach, sheetPng, thumb, thumbPlay, turn, jobGroups, allJobs, SEX_LOCK, spriteIndex, spriteState, setOwn, searchFiles: search, tryOn, tryItem, untry, isTrying, isOn, playOnce, forget };
export default ItemVisual;
