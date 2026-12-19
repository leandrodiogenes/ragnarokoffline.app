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
 *   ItemVisual.tryItem(id) / untry() // veste no personagem do jogador, só no client: efeito de chapéu + visual na peça ('' ou erro)
 *   ItemVisual.tryOn(fx)           // só o efeito de chapéu
 *
 * Chapéu e capa usam o View do item_db (ItemMeta.view, o que o servidor manda; sem ele, o ClassNum do itemInfo); arma e escudo, o próprio id (o client acha o desenho pelo tipo, como
 * no jogo). Sem ClassNum, o chapéu não aparece e o visualizador avisa. Item que liga efeito de chapéu (aura, pé; tabela
 * `fx` do ItemMeta, do `hateffect` no script) conta como visual: o efeito não aparece no canvas, então o visualizador
 * oferece "Provar no personagem". Guia: UI-PADROES.md → "ItemVisual".
 */
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { createViewer, viewerCss } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { charSource, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';
import EffectManager from 'Renderer/EffectManager.js';
import Renderer from 'Renderer/Renderer.js';

/** Classes da 4ª (as do simulador das Caixas) para trocar no visualizador. */
const CLASSES = [['Sky Emperor', 4302], ['Dragon Knight', 4252], ['Imperial Guard', 4258], ['Arch Mage', 4255], ['Elemental Master', 4261],
	['Meister', 4253], ['Biolo', 4259], ['Cardinal', 4256], ['Inquisitor', 4262], ['Windhawk', 4257], ['Troubadour', 4263], ['Trouvere', 4264],
	['Shadow Cross', 4254], ['Abyss Chaser', 4260], ['Soul Ascetic', 4303], ['Shinkiro', 4304], ['Shiranui', 4305], ['Night Watch', 4306],
	['Hyper Novice', 4307], ['Spirit Handler', 4308]];

export const css = viewerCss + `
.sv-extra .ui-select select{min-width:150px}
.sv-extra .iv-info{color:var(--ui-tx-3)}
.sv-extra .iv-try{min-width:170px;justify-content:center}`;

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
	if (!m?.loc) return null;
	const fx = ItemMeta.hatEffect?.(id) || 0;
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
		if (e) EffectManager.removeHatEffect(e.GID, f);
	}
	if (fx) return;
	for (const [part, { prev, v }] of lookTry) {
		lookTry.delete(part);
		if (!e) continue;
		// só volta se ninguém mudou a peça no meio (o servidor manda o visual novo quando o jogador troca de item)
		const now = Number(e[part]) || 0;
		if (now !== v && now !== prev) continue;
		e[part] = prev;   // 0 = sem peça: o desenho só mostra valor > 0
		// o sprite provado pode terminar de carregar depois e voltar por cima: confere de novo
		setTimeout(() => { if (!lookTry.has(part) && (Number(e[part]) || 0) === v) e[part] = prev; }, 1500);
	}
}
/** Veste o visual do item (chapéu, capa, arma, escudo) no personagem do jogador, só no client, até `untry()`. */
function tryLook(L) {
	const e = Session.Entity;
	if (!e || !L?.part || !L.v) return;
	const cur = lookTry.get(L.part);
	lookTry.set(L.part, { prev: cur ? cur.prev : Number(e[L.part]) || 0, v: L.v });
	e[L.part] = L.v;
}
/** Prova o item no personagem: o efeito de chapéu e, se tiver desenho, o visual na peça dele. '' ou o motivo de não ligar o efeito. */
export function tryItem(id) {
	const L = lookOf(id);
	if (!L) return 'Este item não aparece no personagem.';
	if (L.part && spriteState(id) !== 'no' && spriteState(id) !== 'fx') tryLook(L);
	return L.fx ? tryOn(L.fx) : '';
}
export function tryOn(fx) {
	const e = Session.Entity;
	if (!fx || !e) return 'Sem personagem no mapa.';
	if (e._hatEffects?.[fx] && !trying.has(fx)) return 'Seu personagem já está com este efeito.';
	const info = DB.getHatResource?.(fx);
	if (!info) return 'Este efeito é de pegadas (aparece ao andar) e não dá para provar aqui.';
	if (!trying.has(fx)) {
		EffectManager.spamHatEffect({
			Init: { ownerAID: e.GID, ownerEntity: e, startTick: Renderer.tick },
			effect: {
				effectID: fx, hatEffectID: info.hatEffectID, file: info.resourceFileName, xOffset: info.hatEffectPosX, yOffset: info.hatEffectPos,
				isAttachedHead: info.isAttachedHead, isRenderBeforeCharacter: info.isRenderBeforeCharacter, head: info.isAttachedHead,
				isAdjustPositionWhenShrinkState: info.isAdjustPositionWhenShrinkState, isAdjustSizeWhenShrinkState: info.isAdjustSizeWhenShrinkState,
			},
		});
	}
	trying.add(fx);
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
	if (L.part === 'weapon' || L.part === 'shield') return 'yes';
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

function select(options, value, onChange) {
	const wrap = document.createElement('span');
	wrap.className = 'ui-select';
	const sel = document.createElement('select');
	sel.innerHTML = options.map(([t, v]) => `<option value="${v}">${esc(t)}</option>`).join('');
	sel.value = String(value);
	sel.addEventListener('change', () => onChange(Number(sel.value)));
	sel.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });   // setas não andam com o personagem
	wrap.append(sel);
	return wrap;
}

/** Liga o visualizador a um elemento da janela (`host`: o elemento ou uma função que o devolve; criado no 1º open). */
export function attach(host, { fail = () => {} } = {}) {
	let viewer = null, raf = 0, current = 0, parent = null;
	const stop = () => cancelAnimationFrame(raf);
	const api = {
		get active() { return !!viewer?.active; },
		open(id) {
			const L = lookOf(id);
			if (!L) return false;
			const el = typeof host === 'function' ? host() : host;
			if (!el) return false;
			if (!viewer || parent !== el) {
				parent = el;
				viewer = createViewer(el, fail);
				el.lastElementChild?.classList.add('ui-scope');   // botões sem classe do visualizador no tema
			}
			const fresh = id !== current;
			if (fresh) untry();   // outro item: o efeito provado do anterior sai
			current = id;
			// item com aura: já veste no personagem ao abrir, efeito e visual juntos (o canvas não desenha efeito); trocar
			// classe/sexo não religa o que o jogador tirou. Falha (pegadas, já usando de verdade, sem mapa) fica quieta.
			if (fresh && L.fx) tryItem(id);
			const e = Session.Entity;
			if (pick.job < 0) pick.job = Number(e?.job) || CLASSES[0][1];
			if (pick.sex < 0) pick.sex = Number(e?.sex) || 0;
			const look = { job: pick.job, sex: pick.sex, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0 };
			if (L.part) look[L.part] = L.v;
			const entity = makeChar(look, `visual_${id}_${pick.job}_${pick.sex}`);
			const jobs = CLASSES.slice();
			if (!jobs.some(j => j[1] === pick.job)) jobs.unshift([Number(e?.job) === pick.job ? 'Sua classe atual' : `Classe ${pick.job}`, pick.job]);
			const info = document.createElement('span');
			info.className = 'iv-info';
			const noView = (L.part === 'robe' || L.part.startsWith('accessory')) && !L.view;
			const st = spriteState(id);
			info.innerHTML = `#${id} · ${esc(ItemMeta.typeText(id) || '')} · ${L.part ? `vestido em: ${esc(L.txt)}` : 'só efeito'}${L.view ? ` · View ${L.view}` : ''}`
				+ (L.fx ? ` <span class="ui-tag info">efeito no personagem (nº ${L.fx}): o jogo desenha no mapa, não aqui</span>`
					: noView ? ' <span class="ui-tag warn">sem View/ClassNum: o item não aparece</span>'
					: st === 'no' ? ' <span class="ui-tag warn">sem sprite no client: o item não aparece</span>'
					: L.part === 'weapon' ? ' · se a arma não aparecer, escolha uma classe que a use' : '');
			const extra = [
				select(jobs, pick.job, v => { pick.job = v; api.open(current); }),
				select([['Masculino', 1], ['Feminino', 0]], pick.sex, v => { pick.sex = v; api.open(current); }),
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
					else { const err = tryItem(id); if (err) fail(err); }
					paint();
				});
				paint();
				extra.push(b);
			}
			extra.push(info);
			viewer.open(nameOf(id), charSource(entity), { extra, missing: 'Não encontrei a imagem do personagem desta classe.' });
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

const ItemVisual = { css, lookOf, has, attach, spriteIndex, spriteState, tryOn, tryItem, untry, isTrying };
export default ItemVisual;
