/**
 * UI/Components/HabilidadesWindow/HabilidadesWindow.js — janela de habilidades nova e builds (épico 43, ro-source/HABILIDADES-PROJECT.md).
 *
 * Abre no lugar da árvore nativa (Alt+S, botão da BasicInfo, botão de nível novo). A SkillListV2 continua viva e escondida: é
 * ela que recebe os pacotes de skill, serve a barra de atalhos, o Auto Caça e o SkillTooltip. Esta janela lê dela
 * (ownedSkills/skillPoints, ganchos em SkillListCommon pelo habilidades.py) e manda tudo ao servidor pelo @skillui
 * (skill_builds.hpp): builds da conta no banco e "Aplicar" com respec parcial grátis.
 *
 *  - Quadro em fluxo: coluna = profundidade do pré-requisito dentro da aba; linhas com "Nv. N"; arrastar o fundo move o quadro.
 *  - Plano com + e − (Shift = máximo/zerar, clique direito = zerar). Tirar pré-requisito pergunta o que cai junto.
 *  - Builds: criar, editar, renomear, clonar, excluir; "Carregar no quadro" põe metas nos cartões e o Caminho na aba.
 *  - Extras (#1355): última aba, com as skills que o personagem tem fora da árvore da classe (item, carta, missão, efeito, mod).
 *    Não entram no plano, nos pontos nem nas builds; ficam fora do S.byId, em S.extra.
 *  - Aplicar sozinho: ao subir de nível de classe, aplica o próximo passo da build carregada e avisa pela NotifyCenter.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import UIManager from 'UI/UIManager.js';
import Session from 'Engine/SessionStorage.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Preferences from 'Core/Preferences.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import SkillTreeView from 'DB/Skills/SkillTreeView.js';
import JobId from 'DB/Jobs/JobConst.js';
import SK from 'DB/Skills/SkillConst.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import { withoutHiddenSkills } from 'DB/Skills/SkillTreeMods.js';
import { resolveSkillRequirements } from 'UI/Components/SkillList/SkillRequirements.js';
import SkillList from 'UI/Components/SkillList/SkillList.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import PT from 'UI/Components/Tooltips/SkillDescPT.json';
import { phoneLayout } from 'Plugins/Ragnarok/LayoutProfile.mjs';
import html from './HabilidadesWindow.html?raw';
import css from './HabilidadesWindow.css?raw';

const win = new GUIComponent('HabilidadesWindow', css);
win.render = () => html;

const prefs = Preferences.get('HabilidadesWindow', { w: 0, h: 0, side: 'det', tab: '' }, 1.0);
const SIZE = { w: 1180, h: 700, minW: 760, minH: 460 };
const CW = 184, CH = 62, GAP = 58, RG = 12, PX = 14, PY = 38;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const TIER = ['', '1ª classe', '2ª classe', '3ª classe', '4ª classe'];   // índice = SkillTreeView.list (o Novice divide a aba 1 com a 1ª classe)

let ask = null, keepOpen = false;
const S = {
	job: 0, tabs: [], extra: { extra: true, name: 'Extras', ids: [] }, byId: new Map(), req: new Map(), deps: new Map(),
	plan: new Map(), builds: [], active: 0, loaded: null, sel: 0, tab: 0, q: '', filters: new Set(), side: prefs.side || 'det', otherOpen: false,
	msg: '', msgCls: '', lastJobLv: null, autoPending: false, busy: false, listed: false,
};

const root = () => win.getRoot?.();
const $ = s => root()?.querySelector(s);
const $$ = s => [...(root()?.querySelectorAll(s) || [])];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STRIP = /\^[0-9a-fA-F]{6}/g;

// ---------------------------------------------------------------- base64url (textos livres das builds)
const enc = s => { const t = String(s ?? '').trim(); if (!t) return '~'; let b = ''; for (const x of new TextEncoder().encode(t)) b += String.fromCharCode(x); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const dec = s => { if (!s || s === '~') return ''; try { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0))); } catch (_e) { return ''; } };

// ---------------------------------------------------------------- dados do personagem
const owned = () => SkillList.ownedSkills?.() || [];
const points = () => SkillList.skillPoints?.() || 0;
const cur = id => owned()[id]?.level || 0;
const avail = id => !!owned()[id];
/** Twilight Pharmacy I, II e III (#893): vêm de graça com os pré-requisitos, fora da conta de pontos, do plano e das builds. */
const GIFT = new Set([SK.AM_TWILIGHT1, SK.AM_TWILIGHT2, SK.AM_TWILIGHT3]);
const gift = id => GIFT.has(+id);
const eff = id => gift(id) && S.req.has(+id) ? +S.req.get(+id).every(([r, n]) => eff(r) >= n) : S.plan.has(id) ? S.plan.get(id) : cur(id);
const info = id => SkillInfo[id] || {};
const maxLv = id => Math.max(info(id).MaxLv || 1, cur(id));
const nameOf = id => info(id).SkillName || DB.getSkillName?.(id) || `#${id}`;
const reqOf = id => S.req.get(id) || [];
const depsOf = id => S.deps.get(id) || [];
/** Não perde pontos: Basic Skill e as de Novice (o servidor recusa também as de quest e as emprestadas). */
const fixed = id => /^NV_/.test(info(id).Name || '');
/** Skill que o personagem tem sem ser da árvore da classe (o servidor manda na mesma lista). */
const isExtra = id => !S.byId.has(+id) && cur(id) > 0;
/** Abas da classe e, sempre por último, a Extras (fica no lugar mesmo vazia). */
const allTabs = () => [...S.tabs, S.extra];
const reqMet = (id, lvOf = eff) => reqOf(id).every(([r, n]) => !SkillInfo[r] || lvOf(r) >= n);
const goals = () => S.builds.find(b => b.id === S.loaded) || null;
const goalOf = id => { const b = goals(); return b && b.target.has(id) ? b.target.get(id) : undefined; };

const descCache = new Map();
/** Texto pt-BR do SkillTooltip (SkillDescPT.json) → { form, desc, levels }. */
function descOf(id) {
	if (descCache.has(id)) return descCache.get(id);
	const raw = PT[id] || DB.getSkillDescription?.(id) || '';
	const out = { form: '', desc: '', levels: [], search: '' };
	let mode = 'head';
	for (const line of String(raw).replace(/\r/g, '').split('\n').slice(1)) {
		const l = line.replace(STRIP, '').trim();
		if (!l) continue;
		const lv = /^\[Lv\.?\s*(\d+)\]\s*:?\s*(.*)$/i.exec(l);
		if (lv) { mode = 'lv'; out.levels.push(lv[2]); continue; }
		if (mode === 'lv') { out.levels[out.levels.length - 1] += '\n' + l; continue; }
		const kv = /^([A-Za-z][A-Za-z .]{1,22}):\s*(.*)$/.exec(l);
		if (kv && /^description$/i.test(kv[1])) { mode = 'desc'; out.desc = kv[2]; continue; }
		if (kv && /^skill form$/i.test(kv[1])) { out.form = kv[2]; continue; }
		if (mode === 'desc') out.desc += '\n' + l;
	}
	out.search = norm(nameOf(id) + ' ' + out.desc);
	descCache.set(id, out);
	return out;
}
const passive = id => /passiv/i.test(descOf(id).form) || (avail(id) && !owned()[id]?.type);

// ---------------------------------------------------------------- ícones
const iconUrl = new Map();
let constNames = null;
/** Nomes de arquivo possíveis do ícone: o Name da skill e os outros nomes da mesma constante (como a SkillListCommon). */
function iconNames(id) {
	if (!constNames) { constNames = new Map(); for (const [k, v] of Object.entries(SK)) { if (!constNames.has(v)) constNames.set(v, []); constNames.get(v).push(k); } }
	const first = info(id).Name;
	return [first, ...(constNames.get(+id) || []).filter(n => n !== first)].filter(Boolean);
}
/**
 * Ícone da skill. O carregamento começa ANTES de montar o <img>: com o arquivo já no cache do jogo o Client.loadFile responde
 * na hora, e o endereço entra no próprio HTML (antes saía sem imagem, porque o cartão ainda não existia para receber o src).
 * Resposta que chega depois vai para os <img> que estiverem na tela (no próximo quadro, depois do innerHTML).
 */
function icon(id, cls = '') {
	if (!iconUrl.has(id)) {
		iconUrl.set(id, '');
		const names = iconNames(id);
		const done = url => {
			iconUrl.set(id, url);
			requestAnimationFrame(() => { for (const el of root()?.querySelectorAll(`img[data-ic="${id}"]`) || []) if (el.src !== url) el.src = url; });
		};
		const tryName = i => { if (i < names.length) Client.loadFile(`${DB.INTERFACE_PATH}item/${names[i]}.bmp`, done, () => tryName(i + 1)); };
		tryName(0);
	}
	return `<img data-ic="${id}" ${iconUrl.get(id) ? `src="${iconUrl.get(id)}"` : ''} alt="" class="${cls}">`;
}

// ---------------------------------------------------------------- árvore da classe
function refreshExtra() {
	const ids = [];
	owned().forEach((sk, id) => { if (sk && isExtra(id)) ids.push(id); });   // forEach: a lista tem buracos (índice = id da skill)
	S.extra.ids = ids.sort((a, b) => !!owned()[b].type - !!owned()[a].type || nameOf(a).localeCompare(nameOf(b)));
}
/** Abas da classe atual (o mesmo merge da janela nativa: cada aba recebe as skills da corrente de classes que mora nela). */
function buildTree() {
	const entity = Session.Entity;
	const job = entity ? entity._job || entity.job : 0;
	if (job === S.job && S.tabs.length) { refreshExtra(); return; }
	S.job = job;
	// O servidor herda a árvore de Acolyte para High Acolyte, mas o client não tem uma entrada própria.
	const treeJob = job === JobId.ACOLYTE_H ? JobId.ACOLYTE : job;
	const positions = [], names = {};
	const walk = j => {
		if (!(j in SkillTreeView)) return [];
		const out = [];
		out[SkillTreeView[j].list] = { ...SkillTreeView[j] };
		if (SkillTreeView[j].beforeJob !== null && SkillTreeView[j].beforeJob !== undefined)
			walk(SkillTreeView[j].beforeJob).forEach((items, l) => { out[l] = out[l] ? Object.assign(out[l], items) : items; });
		return out;
	};
	walk(treeJob).forEach((items, l) => { positions[l] = items; });
	withoutHiddenSkills(positions, job);
	for (let j = treeJob, n = 0; j !== null && j !== undefined && j in SkillTreeView && n < 16; j = SkillTreeView[j].beforeJob, n++) {
		const l = SkillTreeView[j].list;
		if (!(l in names) && MonsterTable[j]) names[l] = MonsterTable[j];
	}
	S.tabs = []; S.byId.clear(); S.req.clear(); S.deps.clear();
	positions.forEach((items, l) => {
		if (!items) return;
		const ids = Object.keys(items).filter(k => /^\d+$/.test(k) && SkillInfo[k]).map(Number);
		if (!ids.length) return;
		const tab = { list: l, name: names[l] || TIER[l] || `Aba ${l}`, ids, pos: Object.fromEntries(ids.map(id => [id, items[id]])) };
		S.tabs.push(tab);
	});
	S.tabs.sort((a, b) => a.list - b.list);
	S.tabs.forEach((t, i) => t.ids.forEach(id => S.byId.set(id, { tab: i, pos: t.pos[id] })));
	for (const id of S.byId.keys()) {
		const r = resolveSkillRequirements(SkillInfo[id], treeJob, SkillTreeView).filter(x => x && SkillInfo[x[0]]).map(([a, b]) => [+a, +b || 1]);
		S.req.set(id, r);
		for (const [a] of r) { if (!S.deps.has(a)) S.deps.set(a, []); S.deps.get(a).push(id); }
	}
	refreshExtra();
	S.tab = Math.max(0, S.tabs.length - 1);
	const want = allTabs().findIndex(t => t.name === prefs.tab);
	if (want >= 0) S.tab = want;
	const tab = allTabs()[S.tab];
	if (!S.byId.has(S.sel) && !isExtra(S.sel)) S.sel = tab.ids.find(id => cur(id) > 0) || tab.ids[0] || 0;
	S.plan.clear();
}

// ---------------------------------------------------------------- plano
function setPlan(id, lv) { if (gift(id)) return; if (lv === cur(id)) S.plan.delete(id); else S.plan.set(id, lv); }
/** Sobe id até lv no plano, puxando pré-requisitos. Devolve os pré-requisitos acrescentados. */
function planUp(id, lv, added = [], seen = new Set()) {
	if (seen.has(id)) return added;
	seen.add(id);
	for (const [r, n] of reqOf(id)) if (S.byId.has(r) && eff(r) < n) { planUp(r, n, added, seen); added.push([r, n]); }
	setPlan(id, Math.min(maxLv(id), Math.max(eff(id), lv)));
	return added;
}
/** O que cai junto se id for para lv (recursivo). */
function cascade(id, lv, out = new Map()) {
	for (const d of depsOf(id)) {
		if (gift(d) || eff(d) <= 0 || out.has(d)) continue;
		const need = reqOf(d).find(([r]) => r === id)?.[1] || 1;
		if (lv < need) { out.set(d, eff(d)); cascade(d, 0, out); }
	}
	return out;
}
function planDelta(plan = S.plan) { let up = 0, dn = 0; for (const [id, lv] of plan) { const d = lv - cur(id); if (d > 0) up += d; else dn -= d; } return { up, dn, net: up - dn }; }
const tabSpent = (t, f = cur) => t.ids.reduce((a, id) => a + (gift(id) ? 0 : f(id)), 0);

// ---------------------------------------------------------------- servidor
async function request(line, timeout = 15000) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('skillui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	const body = text.slice(cut + 1);
	try { return JSON.parse(body || '0'); } catch (_e) { return body; }
}
/** Texto grande vai em partes de 180 letras pelo chat (254 bytes; ASCII aqui); pela ponte por pacote (#776), numa parte só. */
async function sendBuffer(text) {
	await request('begin');
	const limit = globalThis.__ponte?.limit?.('skillui') ?? 0;
	const step = limit > 4000 ? limit - 16 : 180;
	for (let i = 0; i < text.length; i += step) await request(`part ${text.slice(i, i + step)}`);
}
const parsePairs = s => new Map((s && s !== '~' ? s.split(',') : []).map(p => p.split(':').map(Number)).filter(([a, b]) => a > 0 && b >= 0 && !gift(a)));
function parseSteps(s) {
	return (s && s !== '~' ? s.split(',') : []).map(x => {
		if (x.startsWith('r:')) return { respec: new Map(x.slice(2).split('/').map(p => p.split(':').map(Number)).filter(([a]) => !gift(a))) };
		const [a, b] = x.split(':').map(Number);
		return [a, b];
	}).filter(x => x.respec || (x[0] > 0 && x[1] > 0 && !gift(x[0])));
}
const pairsText = m => [...m].map(([a, b]) => `${a}:${b}`).join(',') || '~';
const stepsText = st => st.map(x => x.respec ? 'r:' + [...x.respec].map(([a, b]) => `${a}:${b}`).join('/') : `${x[0]}:${x[1]}`).join(',') || '~';

async function loadBuilds() {
	try {
		const r = await request('list');
		S.builds = (r.b || []).map(([id, job, author, auto, upd, name, tags, note, target, steps]) => ({
			id, job, author, auto: !!auto, upd, name: dec(name), tags: dec(tags).split(',').map(x => x.trim()).filter(Boolean), note: dec(note),
			target: parsePairs(target), steps: parseSteps(steps),
		}));
		S.active = r.active || 0;
		S.loaded = S.builds.some(b => b.id === S.active) ? S.active : null;
		S.listed = true;
	} catch (e) { say(`Builds: ${e.message}`, 'bad'); }
	if (win.__active) renderAll();
}
async function saveBuild(b, id) {
	const line = [S.job, b.auto ? 1 : 0, enc(b.name), enc(b.tags.join(', ')), enc(b.note), pairsText(b.target), stepsText(b.steps)].join('.');
	await sendBuffer(line);
	return +(await request(`save ${id || 0}`));
}

// ---------------------------------------------------------------- caminho
function stepsOf(b) {
	return (b?.steps || []).map(st => {
		if (st.respec) {
			const done = [...st.respec].every(([id, lv]) => cur(id) === lv);
			return { respec: st.respec, done, cost: [...st.respec].reduce((a, [id, lv]) => a + lv - cur(id), 0) };
		}
		const [id, lv] = st;
		return { id, lv, done: cur(id) >= lv, cost: Math.max(0, lv - cur(id)) };
	});
}
const nextStep = () => stepsOf(goals()).find(s => !s.done) || null;
function buildInfo(b) {
	let need = 0, back = 0, done = 0, total = 0;
	const top = S.tabs.length - 1;
	for (const [id, lv] of b.target) {
		const c = cur(id);
		if (lv > c) need += lv - c; else back += c - lv;
		if (S.byId.get(id)?.tab === top) { total += lv; done += Math.min(c, lv); }
	}
	const free = points(), net = need - back;
	return { need, back, net, done, total, free, job: (Session.Entity?.joblevel || 0) + Math.max(0, net - free) };
}
/** Põe no plano `plan` os próximos passos da build até acabar o orçamento. Devolve quantos níveis. */
function fillPlan(b, budget, plan = S.plan) {
	const lvOf = id => plan.has(id) ? plan.get(id) : cur(id);
	const put = (id, lv) => { if (lv === cur(id)) plan.delete(id); else plan.set(id, lv); };
	let n = 0;
	for (const st of b.steps) {
		if (st.respec) {
			const ks = [...st.respec];
			if (ks.every(([id, lv]) => lvOf(id) === lv)) continue;
			const cost = ks.reduce((a, [id, lv]) => a + lv - lvOf(id), 0);
			if (cost > budget) break;
			ks.forEach(([id, lv]) => put(id, lv)); budget -= cost; n += ks.length;
			continue;
		}
		const [id, lv] = st;
		let guard = 0;
		while (lvOf(id) < lv && budget > 0 && guard++ < 200) {
			const miss = reqOf(id).find(([r, q]) => S.byId.has(r) && lvOf(r) < q);
			if (miss) { put(miss[0], lvOf(miss[0]) + 1); budget--; n++; continue; }
			put(id, lvOf(id) + 1); budget--; n++;
		}
		if (lvOf(id) < lv) break;
	}
	return n;
}
/** Caminho automático (build feita na janela): troca de pontos primeiro, depois cada skill com os pré-requisitos antes, na ordem da árvore. */
function autoSteps(target) {
	const out = [], have = new Map();
	const lvOf = id => have.has(id) ? have.get(id) : cur(id);
	const downs = new Map([...target].filter(([id, lv]) => lv < cur(id)));
	if (downs.size) { const r = new Map(downs); for (const [id, lv] of target) if (lv > cur(id)) r.set(id, lv); out.push({ respec: r }); for (const [id, lv] of r) have.set(id, lv); }
	const add = (id, lv, seen = new Set()) => {
		if (seen.has(id)) return; seen.add(id);
		for (const [r, n] of reqOf(id)) if (S.byId.has(r) && lvOf(r) < n) add(r, n, seen);
		if (lvOf(id) < lv) { out.push([id, lv]); have.set(id, lv); }
	};
	const order = id => { const p = S.byId.get(id); return p ? p.tab * 1000 + p.pos : 99999; };
	[...target].filter(([id, lv]) => lv > lvOf(id)).sort((a, b) => order(a[0]) - order(b[0])).forEach(([id, lv]) => add(id, lv));
	return out;
}

// ---------------------------------------------------------------- aplicar
async function applyPlan(plan, { quiet = false } = {}) {
	const d = planDelta(plan);
	if (!d.up && !d.dn) return false;
	if (d.net > points()) { say(`Faltam ${d.net - points()} pontos.`, 'bad'); return false; }
	const changes = [...plan].map(([id, lv]) => [id, cur(id), lv]);
	S.busy = true; renderFoot();
	try {
		await sendBuffer([...plan].map(([id, lv]) => `${id}:${lv}`).join(','));
		await request('apply', 20000);
		if (plan === S.plan) S.plan.clear();
		const ups = changes.filter(([, a, b]) => b > a), dns = changes.filter(([, a, b]) => b < a);
		const text = [...ups.map(([id, , b]) => `${nameOf(id)} Nv. ${b}`), ...dns.map(([id, a, b]) => `${nameOf(id)} ${a}→${b}`)].join(', ');
		const ic = document.createElement('img');
		const first = (ups[0] || dns[0])[0];
		ic.src = iconUrl.get(first) || ''; ic.style.cssText = 'width:24px;height:24px';
		NotifyCenter.aviso({ icon: ic, title: quiet ? `Aplicar sozinho: ${goals()?.name || 'build'}` : 'Habilidades aplicadas', text, cls: 'rank' });
		say(quiet ? '' : `Aplicado: +${d.up}${d.dn ? ` · −${d.dn} (sem resetar o resto)` : ''}.`, 'ok');
		return true;
	} catch (e) {
		say(e.message, 'bad');
		if (quiet) NotifyCenter.aviso({ icon: '!', title: 'Aplicar sozinho falhou', text: e.message });
		return false;
	} finally { S.busy = false; if (win.__active) renderAll(); }
}
/** Ao subir de nível de classe: aplica o próximo passo da build carregada (Aplicar sozinho). */
async function autoApply() {
	S.autoPending = false;
	const b = goals();
	if (!b?.auto || S.busy || points() <= 0) return;
	const plan = new Map();
	if (!fillPlan(b, points(), plan) || !plan.size) return;
	await applyPlan(plan, { quiet: true });
}

// ---------------------------------------------------------------- desenho
function layout(tab) {
	const inTab = new Set(tab.ids), depth = {}, row = {};
	const dep = (id, guard = 0) => depth[id] ??= guard > 30 ? 0 : reqOf(id).filter(([r]) => inTab.has(r) && r !== id).reduce((m, [r]) => Math.max(m, dep(r, guard + 1) + 1), 0);
	tab.ids.forEach(id => dep(id));
	const cols = Math.max(0, ...Object.values(depth)) + 1;
	for (let c = 0; c < cols; c++) {
		const items = tab.ids.filter(id => depth[id] === c).map(id => {
			const ps = reqOf(id).filter(([r]) => inTab.has(r) && row[r] !== undefined).map(([r]) => row[r]);
			return { id, want: ps.length ? Math.min(...ps) : -1 };
		});
		const hasKids = id => depsOf(id).some(d => inTab.has(d));
		if (c === 0) items.sort((a, b) => (hasKids(b.id) - hasKids(a.id)) || tab.pos[a.id] - tab.pos[b.id]);
		else items.sort((a, b) => a.want - b.want || tab.pos[a.id] - tab.pos[b.id]);
		let last = -1;
		for (const it of items) { row[it.id] = Math.max(it.want, last + 1); last = row[it.id]; }
	}
	return { depth, row, cols };
}

/** Aba Extras: grade simples, sem pré-requisitos nem + e −. Os comandos do mod de companheiros são dezenas: grupo próprio,
 *  no fim, achado pelo nome exibido ("CPO: Heal Me"); o Name deles é o do ícone que emprestam (AL_HEAL). */
function renderExtra(box) {
	const cpo = id => /^CPO:/.test(nameOf(id));
	const card = id => `<div class="card learned${S.sel === id ? ' sel' : ''}" data-k="${id}">
		<span class="ic" data-tip-skill="${id}" ${owned()[id]?.type ? 'draggable="true"' : ''}>${icon(id)}</span><span class="nm">${esc(nameOf(id))}</span>
		<span class="lv"><span class="v">Nv. <b>${cur(id)}</b></span></span></div>`;
	const group = (title, ids) => ids.length ? `<h3 class="ui-sec">${title} <span class="grow"></span><span class="n">${ids.length}</span></h3><div class="hb-xgrid">${ids.map(card).join('')}</div>` : '';
	const { ids } = S.extra;
	box.style.cssText = '';
	box.innerHTML = ids.length
		? group('De itens, cartas, missões e efeitos', ids.filter(id => !cpo(id))) + group('Comandos dos companheiros', ids.filter(cpo))
		: '<div class="ui-empty">Nenhuma habilidade de fora da classe agora.<br>As que vêm de equipamento, carta, missão ou efeito aparecem aqui.</div>';
	applyMarks();
	fitNames(box);
}
function renderFlow() {
	const box = $('.hb-flow-in'); if (!box) return;
	const tab = allTabs()[S.tab] || S.extra;
	box.classList.toggle('extra', !!tab.extra);
	if (tab.extra) { renderExtra(box); return; }
	const L = layout(tab);
	const pos = id => ({ x: PX + L.depth[id] * (CW + GAP), y: PY + L.row[id] * (CH + RG) });
	const rows = Math.max(0, ...Object.values(L.row)) + 1;
	const W = PX * 2 + L.cols * CW + (L.cols - 1) * GAP, H = PY + rows * (CH + RG) + 24;
	const next = nextStep()?.id;
	let svg = '', lbls = '', cards = '', heads = '';
	for (let c = 0; c < L.cols; c++) heads += `<span style="left:${PX + c * (CW + GAP)}px">${ROMAN[c] || c + 1}</span>`;
	for (const id of tab.ids) {
		const p = pos(id), inReq = reqOf(id).filter(([r]) => L.depth[r] !== undefined);
		inReq.forEach(([r, n], i) => {
			const a = pos(r), x1 = a.x + CW, y1 = a.y + CH / 2, x2 = p.x, y2 = p.y + CH / 2 + (inReq.length > 1 ? (i - (inReq.length - 1) / 2) * 14 : 0);
			const mx = x1 + 10 + (L.row[r] % 2) * 12, rr = Math.min(7, Math.abs(y2 - y1) / 2), sg = Math.sign(y2 - y1);
			const d = y1 === y2 ? `M${x1},${y1}H${x2}` : `M${x1},${y1}H${mx - rr}Q${mx},${y1} ${mx},${y1 + sg * rr}V${y2 - sg * rr}Q${mx},${y2} ${mx + rr},${y2}H${x2}`;
			const st = cur(r) >= n ? 'met' : eff(r) >= n ? 'plan' : '';
			svg += `<path class="${st}" data-a="${r}" data-b="${id}" d="${d}"/>`;
			lbls += `<span class="hb-lbl ${st}" data-a="${r}" data-b="${id}" style="left:${x2 - 22}px;top:${y2}px">Nv. ${n}</span>`;
		});
		const e = eff(id), c0 = cur(id), gl = goalOf(id), mx = maxLv(id);
		const ext = reqOf(id).filter(([r]) => L.depth[r] === undefined);
		const extOk = ext.every(([r, n]) => eff(r) >= n);
		const locked = e === 0 && !(avail(id) || reqMet(id));
		const cls = ['card', c0 > 0 && 'learned', e === mx && e > 0 && 'max', locked && 'locked', e > c0 && 'up', e < c0 && 'down', S.sel === id && 'sel'].filter(Boolean).join(' ');
		const delta = e !== c0 ? ` <span class="d ${e > c0 ? 'ui-up' : 'ui-down'}">${e > c0 ? '+' : '−'}${Math.abs(e - c0)}</span>` : '';
		const tags = [];
		if (next === id) tags.push('<span class="ui-tag ac">Próximo</span>');
		if (gl !== undefined && gl !== e) tags.push(`<span class="ui-tag ${gl < e ? 'bad' : 'info'}">meta ${gl}</span>`);
		const goalBar = gl ? `<span class="goal ${e >= gl ? 'done' : ''}"><i style="--v:${Math.min(100, e / gl * 100)}%"></i></span>` : '';
		const drag = c0 > 0 && owned()[id]?.type ? 'draggable="true"' : '';
		const extTitle = ext.map(([r, n]) => `${nameOf(r)} Nv. ${n}`).join(', ');
		cards += `<div class="${cls}" data-k="${id}" style="left:${p.x}px;top:${p.y}px">
			<span class="ic" data-tip-skill="${id}" ${drag}>${icon(id)}</span><span class="nm">${esc(nameOf(id))}</span>
			${ext.length ? `<span class="ex ${extOk ? '' : 'bad'}" title="Pede (outra aba): ${esc(extTitle)}">↖ ${esc(nameOf(ext[0][0]))}${ext.length > 1 ? ` +${ext.length - 1}` : ''}</span>` : ''}
			<span class="lv">
				<button class="pm" data-m="-" ${e <= 0 || gift(id) || fixed(id) && e <= c0 ? 'disabled' : ''} title="Tirar 1 nível (Shift: zerar)">−</button>
				<span class="v"><b>${e}</b>/${mx}${delta}</span>
				<button class="pm" data-m="+" ${e >= mx ? 'disabled' : ''} title="Subir 1 nível (Shift: máximo). Puxa os pré-requisitos.">+</button></span>
			${tags.length ? `<span class="tg">${tags.join('')}</span>` : ''}${goalBar}</div>`;
	}
	box.style.cssText = `width:${W}px;height:${H}px`;
	box.innerHTML = `<div class="hb-cols">${heads}</div><svg class="hb-edges" width="${W}" height="${H}">${svg}</svg>${lbls}${cards}`;
	applyMarks();
	fitNames(box);
}
/** Nome que não cabe em 2 linhas: letra menor, depois menor ainda (nunca corta). */
function fitNames(box) {
	for (const nm of box.querySelectorAll('.card .nm')) {
		nm.classList.remove('sm', 'xs');
		if (nm.scrollHeight > nm.clientHeight + 1) nm.classList.add('sm');
		if (nm.scrollHeight > nm.clientHeight + 1) { nm.classList.remove('sm'); nm.classList.add('xs'); }
	}
}
const hitOf = id => !S.q || descOf(id).search.includes(norm(S.q));
function passOf(id) {
	if (!S.filters.size) return true;
	const e = eff(id), gl = goalOf(id);
	return [...S.filters].some(f => f === 'learned' ? cur(id) > 0 : f === 'avail' ? (!isExtra(id) && e < maxLv(id) && (avail(id) || reqMet(id))) : f === 'plan' ? S.plan.has(id)
		: f === 'build' ? (gl !== undefined && gl !== e) : f === 'passive' ? passive(id) : false);
}
function applyMarks() {
	const fl = $('.hb-flow'); if (!fl) return;
	fl.classList.toggle('searching', !!S.q); fl.classList.toggle('filtering', S.filters.size > 0);
	$$('.card').forEach(c => { const id = +c.dataset.k; c.classList.toggle('hit', hitOf(id)); c.classList.toggle('pass', passOf(id)); });
}
function renderTabs() {
	const t = $('.hb-tabs'); if (!t) return;
	let total = 0;
	t.innerHTML = allTabs().map((tab, i) => {
		const sp = tab.extra ? 0 : tabSpent(tab), pl = tab.extra ? 0 : tabSpent(tab, eff), hits = S.q ? tab.ids.filter(hitOf).length : 0;
		total += hits;
		return `<button class="${i === S.tab ? 'on' : ''}" data-t="${i}"><span class="tier">${tab.extra ? 'Fora da classe' : TIER[tab.list] || ''}</span>${esc(tab.name)}
			<span class="pts">${tab.extra ? `<b>${tab.ids.length}</b> habilidade${tab.ids.length === 1 ? '' : 's'}` : `<b>${pl}</b> pontos`}${pl !== sp ? ` <span class="${pl > sp ? 'ui-up' : 'ui-down'}">(${pl > sp ? '+' : '−'}${Math.abs(pl - sp)})</span>` : ''}</span>
			${hits ? `<span class="ui-badge">${hits}</span>` : ''}</button>`;
	}).join('');
	$('.hb-hits').textContent = S.q ? (total ? `${total} encontrada${total > 1 ? 's' : ''}` : 'nada encontrado') : '';
	const en = Session.Entity;
	$('.hb-who').textContent = en ? `${MonsterTable[S.job] || ''} · Base ${en.clevel ?? ''} · Classe ${en.joblevel ?? ''}` : '';
}
function renderDetail() {
	const p = $('[data-pane="det"]'); if (!p) return;
	const id = S.sel;
	if (!SkillInfo[id] && !isExtra(id)) { p.innerHTML = '<div class="ui-empty">Clique numa habilidade.</div>'; return; }
	const e = eff(id), c0 = cur(id), gl = goalOf(id), mx = maxLv(id), d = descOf(id), tab = S.tabs[S.byId.get(id)?.tab];
	const dots = Array.from({ length: mx }, (_, i) => {
		const n = i + 1, cl = n <= Math.min(e, c0) ? 'on' : n <= e ? 'up' : n <= c0 ? 'dn' : '';
		return `<i class="${cl} ${gl !== undefined && n <= gl && n > e ? 'goal' : ''}"></i>`;
	}).join('');
	const reqs = reqOf(id).map(([r, n]) => {
		const ok = cur(r) >= n, pl = !ok && eff(r) >= n, rt = S.tabs[S.byId.get(r)?.tab];
		return `<div class="ui-li" data-go="${r}"><span class="mk ${ok ? 'ok' : pl ? 'plan' : 'bad'}">${ok ? '✓' : pl ? '+' : '×'}</span>${icon(r)}<span>${esc(nameOf(r))} Nv. ${n}</span>
			<span class="st ui-muted">${rt && rt !== tab ? esc(rt.name) + ' · ' : ''}você: ${eff(r)}</span></div>`;
	}).join('') || '<div class="ui-li ui-muted">Nenhum: dá para aprender direto.</div>';
	const libs = depsOf(id).filter(x => S.byId.has(x)).map(x => `<div class="ui-li" data-go="${x}">${icon(x)}<span>${esc(nameOf(x))}</span><span class="st ui-muted">pede Nv. ${reqOf(x).find(([r]) => r === id)?.[1] || 1}</span></div>`).join('');
	const sp = info(id).SpAmount || [], out = !S.byId.has(id);   // out = fora da árvore da classe (aba Extras)
	const lvs = d.levels.map((t, i) => `<tr class="${i + 1 === e ? 'cur' : i + 1 === e + 1 && !out ? 'nx' : ''}"><td>Nv. ${i + 1}</td><td>${esc(t)}${sp[i] ? ` <span class="ui-muted">· ${sp[i]} SP</span>` : ''}</td></tr>`).join('');
	p.innerHTML = `
		<div class="det-h"><span class="ic" data-tip-skill="${id}">${icon(id)}</span><div><h3>${esc(nameOf(id))}</h3>
			<div class="tags"><span class="ui-tag ${passive(id) ? '' : 'ac'}">${passive(id) ? 'Passiva' : 'Ativa'}</span>${tab ? `<span class="ui-tag">${esc(tab.name)}</span>` : out ? '<span class="ui-tag">Fora da classe</span>' : ''}
			${gl !== undefined ? `<span class="ui-tag info">Build: meta ${gl}</span>` : ''}</div></div></div>
		<div class="ui-card lvrow"><span class="ui-muted">Nível</span><span class="dots">${dots}</span>
			<button class="ui-iconbtn" data-dm="-" ${out || e <= 0 || gift(id) || fixed(id) && e <= c0 ? 'disabled' : ''} title="Tirar 1 nível">−</button>
			<b style="min-width:40px;text-align:center">${e}/${mx}</b>
			<button class="ui-iconbtn" data-dm="+" ${out || e >= mx ? 'disabled' : ''} title="Subir 1 nível">+</button></div>
		${out ? `<div class="ui-note ${e ? 'ok' : 'warn'}">${e ? 'Não gasta ponto: vem de fora da classe (equipamento, carta, missão, efeito ou mod). A de equipamento sai quando você tira a peça.' : 'Você não tem mais esta habilidade (o equipamento ou o efeito que dava saiu).'}</div>`
		: gift(id) ? '<div class="ui-note ok">Não gasta ponto: vem junto quando os pré-requisitos estão prontos, sem Soul Link.</div>' : e !== c0 ? `<div class="ui-note ${e > c0 ? 'ok' : 'warn'}">No plano: ${c0} → ${e} (${e > c0 ? 'usa' : 'devolve'} ${Math.abs(e - c0)} ponto${Math.abs(e - c0) > 1 ? 's' : ''}).${e < c0 ? ' Sai sem resetar o resto, de graça.' : ''}</div>` : ''}
		${d.desc ? `<p class="desc">${esc(d.desc)}</p>` : ''}
		${out ? '' : `<div class="ui-card"><h3 class="ui-sec">Pré-requisitos <span class="grow"></span><span class="n">${reqOf(id).length}</span></h3><div class="req ui-list">${reqs}</div></div>`}
		${libs ? `<div class="ui-card"><h3 class="ui-sec">Libera</h3><div class="req ui-list">${libs}</div></div>` : ''}
		${lvs ? `<div class="ui-card"><h3 class="ui-sec">Nível por nível</h3><table class="lvtab">${lvs}</table></div>` : ''}`;
}
function renderBuilds() {
	const p = $('[data-pane="builds"]'); if (!p) return;
	const mine = S.builds.filter(b => b.job === S.job), other = S.builds.filter(b => b.job !== S.job);
	const card = b => {
		const I = buildInfo(b), on = S.loaded === b.id, isOther = b.job !== S.job, top = S.tabs.length - 1;
		const icons = [...b.target].filter(([id, lv]) => lv > 0 && S.byId.get(id)?.tab === top).slice(0, 24).map(([id, lv]) => `<span title="${esc(nameOf(id))} Nv. ${lv}">${icon(id)}<em>${lv}</em></span>`).join('');
		return `<div class="build ${on ? 'on' : ''} ${isOther ? 'other' : ''} ${b.isNew ? 'new' : ''}" data-b="${b.id}">
			<div class="t"><b>${esc(b.name)}</b>${b.isNew ? '<span class="ui-badge">nova</span>' : ''}<span class="ui-tag ${b.author === 'claude' ? 'tag-claude' : 'ac'}">${b.author === 'claude' ? '✦ Claude' : 'Você'}</span></div>
			<div class="meta"><span>${esc(MonsterTable[b.job] || `Classe ${b.job}`)}</span>${b.tags.map(t => `<span class="ui-tag">${esc(t)}</span>`).join('')}<span>editada ${esc(b.upd?.slice(0, 16) || '')}</span></div>
			${isOther ? '' : `<div class="meta"><span>${esc(S.tabs[top]?.name || '')} ${I.done}/${I.total}</span><span class="ui-up">+${I.need}</span>${I.back ? `<span class="ui-down">−${I.back} (troca)</span>` : ''}
				<span>${I.net <= I.free ? 'cabe nos pontos livres' : `faltam ${I.net - I.free} pontos · ≈ Classe ${I.job}`}</span></div>
				<div class="ui-progress ${I.done >= I.total ? 'ok' : ''}"><i style="--v:${I.total ? I.done / I.total * 100 : 0}%"></i></div>`}
			${icons ? `<div class="icons">${icons}</div>` : ''}
			${b.note ? `<p class="note">${esc(b.note)}</p>` : ''}
			<div class="acts">${isOther ? '<span class="ui-muted">Carrega no personagem dessa classe</span>'
				: on ? '<button class="ui-btn sm on" data-a="unload">Carregada ✓</button><button class="ui-btn sm" data-a="path">Caminho</button>'
					: '<button class="ui-btn sm pri" data-a="load">Carregar no quadro</button>'}
				<span class="grow"></span>
				<button class="ui-iconbtn" data-a="rename" title="Renomear">✎</button>
				<button class="ui-iconbtn" data-a="edit" title="Editar nota, etiquetas e metas">⚙</button>
				<button class="ui-iconbtn" data-a="clone" title="Clonar">⧉</button>
				<button class="ui-iconbtn" data-a="del" title="Excluir (clique 2 vezes)">🗑</button></div></div>`;
	};
	p.innerHTML = `<div class="bhead"><button class="ui-btn sm pri" data-a="new">+ Nova build</button><span class="grow"></span>
			<button class="ui-iconbtn" data-a="reload" title="Ler de novo">⟳</button></div>
		${S.listed ? '' : '<div class="ui-empty"><span class="ui-spinner"></span></div>'}
		<div class="grp">${esc(MonsterTable[S.job] || 'Esta classe')} · ${mine.length}</div>${mine.map(card).join('') || '<div class="ui-empty">Nenhuma build desta classe ainda. Monte o plano e clique em "Salvar como build", ou peça ao Claude.</div>'}
		${other.length ? `<div class="grp" data-a="other">${S.otherOpen ? '▾' : '▸'} Outras classes · ${other.length}</div>${S.otherOpen ? other.map(card).join('') : ''}` : ''}`;
	$('.hb-nb').textContent = mine.length || '';
}
function renderPath() {
	const p = $('[data-pane="path"]'); if (!p) return;
	const b = goals();
	$('.hb-np').textContent = b ? stepsOf(b).filter(s => !s.done).length || '' : '';
	if (!b) { p.innerHTML = '<div class="ui-empty">Carregue uma build (aba Builds) para ver o caminho:<br>a ordem dos pontos, o próximo passo e quando cada um entra.</div>'; return; }
	const st = stepsOf(b), I = buildInfo(b), free = points(), jl = Session.Entity?.joblevel || 0;
	let acc = 0;
	const firstOpen = st.findIndex(x => !x.done);
	const rows = st.map((s, i) => {
		const nx = i === firstOpen;
		if (!s.done) acc += Math.max(0, s.cost);
		if (s.respec) {
			const parts = [...s.respec].map(([id, lv]) => `${nameOf(id)} ${cur(id)}→${lv}`).join(', ');
			return `<div class="step respec ${s.done ? 'done' : ''} ${nx ? 'next' : ''}"><span class="num">${s.done ? '✓' : i + 1}</span>${icon([...s.respec][0][0])}
				<div><div class="n">Trocar pontos</div><div class="s">${esc(parts)} · sem resetar a build</div></div><span class="when">${s.done ? 'feito' : 'agora'}</span></div>`;
		}
		const when = s.done ? 'feito' : acc <= free ? 'agora' : `Classe ${jl + acc - free}`;
		return `<div class="step ${s.done ? 'done' : ''} ${nx ? 'next' : ''}" data-go="${s.id}"><span class="num">${s.done ? '✓' : i + 1}</span>${icon(s.id)}
			<div><div class="n">${esc(nameOf(s.id))} Nv. ${s.lv}</div><div class="s">${s.done ? '' : `${s.cost} ponto${s.cost !== 1 ? 's' : ''}`}</div></div><span class="when">${when}</span></div>`;
	}).join('');
	p.innerHTML = `
		<div class="bhead"><b>${esc(b.name)}</b><span class="ui-tag ${b.author === 'claude' ? 'tag-claude' : 'ac'}">${b.author === 'claude' ? '✦ Claude' : 'Você'}</span></div>
		<div class="path-sum">
			<div class="ui-stat"><span>Passos</span><b>${st.filter(s => s.done).length}/${st.length}</b></div>
			<div class="ui-stat"><span>Pontos livres</span><b>${free}</b></div>
			<div class="ui-stat"><span>${I.net > free ? 'Completa em' : 'Falta'}</span><b>${I.net > free ? 'Classe ' + I.job : Math.max(0, I.net) + ' pts'}</b></div></div>
		<div class="ui-card"><div class="ui-row" style="border-top:0"><div class="lab">Aplicar sozinho<small>Ao subir de nível de classe, aprende o próximo passo e avisa no topo.</small></div>
			<label class="ui-switch"><input type="checkbox" class="hb-auto" ${b.auto ? 'checked' : ''}><i></i></label></div></div>
		<div class="bhead"><button class="ui-btn pri" data-a="fill" ${firstOpen >= 0 && free > 0 ? '' : 'disabled'}>Pôr no plano o que der</button>
			<button class="ui-btn ghost" data-a="all" title="Planeja a build inteira (pode passar dos pontos: serve para ver o resultado)">Simular build inteira</button></div>
		<div class="ui-panel steps">${rows || '<div class="ui-empty">Build sem caminho.</div>'}</div>`;
}
function renderFoot() {
	if (!root()) return;
	const d = planDelta(), free = points(), over = d.net > free;
	$('.hb-free b').textContent = free;
	$('.hb-plan').innerHTML = (d.up || d.dn) ? `Plano <span class="ui-up">+${d.up}</span>${d.dn ? ` <span class="ui-down">−${d.dn}</span>` : ''} · sobra <b>${free - d.net}</b>` : '<span class="ui-muted">Sem mudanças no plano</span>';
	const [m, c] = over ? [`O plano passa ${d.net - free} ponto${d.net - free > 1 ? 's' : ''} do que você tem: dá para salvar como build, não para aplicar.`, 'bad']
		: d.dn && !S.msg ? ['Tirar pontos é grátis e não reseta o resto da build.', 'warn'] : [S.msg, S.msgCls];
	const msg = $('.hb-msg'); msg.textContent = m || ''; msg.className = `hb-msg ${c || ''}`; msg.title = m || '';
	$('.hb-apply').disabled = S.busy || !(d.up || d.dn) || over;
	$('.hb-apply').textContent = S.busy ? 'Aplicando…' : 'Aplicar';
	$('.hb-undo').disabled = !(d.up || d.dn);
	const b = goals();
	$('.hb-loaded').hidden = !b;
	if (b) $('.hb-loaded-name').textContent = b.name;
}
function renderAll() { if (!root()) return; buildTree(); renderTabs(); renderFlow(); renderDetail(); renderBuilds(); renderPath(); renderFoot(); showSide(S.side); }
function showSide(p) {
	S.side = p; prefs.side = p; prefs.save();
	$$('.hb-sidetabs button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
	$$('.hb-pane').forEach(x => { x.hidden = x.dataset.pane !== p; });
}
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function say(t, c = '') { S.msg = t; S.msgCls = c; renderFoot(); UiTheme.winResult(win, t, c); }
function goTo(id) {
	if (!S.byId.has(id) && !isExtra(id)) return;
	S.sel = id; S.tab = S.byId.has(id) ? S.byId.get(id).tab : S.tabs.length;
	renderTabs(); renderFlow(); renderDetail(); showSide('det');
	const c = root()?.querySelector(`.card[data-k="${id}"]`);
	if (c) {
		// Rola só o quadro (nunca scrollIntoView: rola a página do jogo junto, UI-PADROES "Proibido").
		const fl = $('.hb-flow'), b = fl.getBoundingClientRect(), k = c.getBoundingClientRect();
		fl.scrollBy({ left: k.left + k.width / 2 - b.left - b.width / 2, top: k.top + k.height / 2 - b.top - b.height / 2, behavior: 'smooth' });
		c.classList.add('flash'); setTimeout(() => c.classList.remove('flash'), 1600);
	}
}

// ---------------------------------------------------------------- + / −
function plus(id, toMax) {
	if (!S.byId.has(id)) return;   // Extras não têm ponto para pôr nem tirar
	const added = planUp(id, toMax ? maxLv(id) : eff(id) + 1);
	S.sel = id;
	say(added.length ? `Pré-requisitos no plano: ${added.map(([r, n]) => `${nameOf(r)} ${n}`).join(', ')}.` : '');
	renderAll();
}
function minus(id, toZero) {
	const lv = toZero ? 0 : eff(id) - 1;
	if (!S.byId.has(id) || lv < 0 || gift(id) || (fixed(id) && lv < cur(id))) return;
	const fall = cascade(id, lv);
	if (!fall.size) { setPlan(id, lv); S.sel = id; say(''); renderAll(); return; }
	const back = eff(id) - lv + [...fall.values()].reduce((a, b) => a + b, 0);
	dialog(`<h3>Tirar ${esc(nameOf(id))} para ${lv}?</h3>
		<div class="dlg-body"><span>Estas habilidades pedem ${esc(nameOf(id))} e caem junto:</span>
			<ul>${[...fall].map(([d, was]) => `<li>${esc(nameOf(d))} (${was} → 0)</li>`).join('')}</ul>
			<span class="ui-muted">Devolve ${back} pontos. Nada muda até você clicar em Aplicar.</span></div>
		<div class="acts"><button class="ui-btn ghost" data-x="no">Cancelar</button><button class="ui-btn danger" data-x="yes">Tirar tudo</button></div>`,
	ok => { if (!ok) return; setPlan(id, lv); for (const d of fall.keys()) setPlan(d, 0); S.sel = id; say(''); renderAll(); });
}

// ---------------------------------------------------------------- diálogos (dentro da janela, z-index 110)
let dlgDone = null;
function dialog(htmlText, cb, wide = false, before = null) {
	const box = $('.hb-dlg');
	box.innerHTML = `<div class="ui-dialog"><div class="box ${wide ? 'wide' : ''}">${htmlText}</div></div>`;
	dlgDone = v => { if (v && before && before() === false) return; box.innerHTML = ''; dlgDone = null; cb?.(v); };
	box.querySelector('input, textarea, .ui-btn.pri, .ui-btn.danger')?.focus();
}
const dlgOpen = () => !!$('.hb-dlg')?.firstChild;
function editBuild(b, mode) {
	const isNew = mode === 'new';
	dialog(`<h3>${isNew ? 'Nova build' : mode === 'rename' ? 'Renomear build' : 'Editar build'}</h3>
		<div class="dlg-body">
			<label>Nome<input class="ui-input bn" maxlength="60" value="${esc(b.name)}"></label>
			${mode === 'rename' ? '' : `
			${isNew ? `<label>O que a build guarda<span class="ui-seg bsrc"><button class="${S.plan.size ? 'on' : ''}" data-s="plan">Com o que marquei (+ e −)</button><button class="${S.plan.size ? '' : 'on'}" data-s="cur">Só o que já aprendi</button></span>
				<span class="hint">"Com o que marquei" salva as habilidades como vão ficar depois do plano (os verdes e vermelhos do quadro, ${planDelta().up + planDelta().dn} níveis mudados agora).
				"Só o que já aprendi" salva o personagem como está hoje, sem o plano.</span></label>` : ''}
			<label>Etiquetas (separe por vírgula)<input class="ui-input bt" maxlength="80" value="${esc(b.tags.join(', '))}"></label>
			<label>Nota (por que assim)<textarea class="ui-textarea bo" maxlength="900">${esc(b.note)}</textarea></label>
			${isNew ? '' : '<label class="ui-check"><input type="checkbox" class="bp"><i></i>Trocar as metas pelo plano atual</label>'}`}
		</div>
		<div class="acts"><button class="ui-btn ghost" data-x="no">Cancelar</button><button class="ui-btn pri" data-x="yes">Salvar</button></div>`, async ok => {
		if (!ok) return;
		try {
			if (mode === 'rename') { await request(`rename ${b.id} ${enc(b.name)}`); }
			else {
				const id = await saveBuild(b, isNew ? 0 : b.id);
				if (isNew) say(`Build "${b.name}" salva no servidor.`, 'ok'); else say('Build atualizada.', 'ok');
				void id;
			}
		} catch (e) { say(e.message, 'bad'); }
		await loadBuilds();
		showSide('builds');
	}, true, () => {
		const name = $('.bn').value.trim();
		if (!name) { $('.bn').focus(); return false; }
		b.name = name;
		if (mode === 'rename') return true;
		b.tags = $('.bt').value.split(',').map(s => s.trim()).filter(Boolean);
		b.note = $('.bo').value.trim();
		const fromPlan = isNew ? ($('.bsrc .on')?.dataset.s || 'plan') : ($('.bp')?.checked ? 'plan' : '');
		if (fromPlan) {
			const lvOf = fromPlan === 'cur' ? cur : eff;
			b.target = new Map();
			for (const id of S.byId.keys()) { if (gift(id)) continue; const lv = lvOf(id); if (lv > 0 || cur(id) > 0) b.target.set(id, lv); }
			b.steps = autoSteps(b.target);
		}
		return true;
	});
}

// ---------------------------------------------------------------- redimensionar (WinResize do kit, #1016) e arrastar o quadro
// prefs.w / prefs.h = largura e altura da janela inteira (0 = padrão do CSS, 1180 x 700), o mesmo significado de antes.
let resizer = null;
function initResize() {
	resizer = WinResize.attach(win, { box: () => $('#HabilidadesWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH } });
}
/** Segurar e arrastar o fundo do quadro move a rolagem (mouse, dedo ou caneta). */
function initPan() {
	const fl = $('.hb-flow');
	fl.addEventListener('pointerdown', e => {
		if ((e.button !== 0 && e.button !== 1) || e.target.closest('.card, button, input')) return;
		e.preventDefault();
		const sx = e.clientX, sy = e.clientY, sl = fl.scrollLeft, st = fl.scrollTop;
		try { fl.setPointerCapture(e.pointerId); } catch (_e) { /* sintético */ }
		fl.classList.add('panning');
		const move = ev => { fl.scrollLeft = sl - (ev.clientX - sx); fl.scrollTop = st - (ev.clientY - sy); };
		const up = () => { fl.classList.remove('panning'); fl.removeEventListener('pointermove', move); fl.removeEventListener('pointerup', up); fl.removeEventListener('pointercancel', up); };
		fl.addEventListener('pointermove', move); fl.addEventListener('pointerup', up); fl.addEventListener('pointercancel', up);
	});
}

// ---------------------------------------------------------------- eventos
function hoverChain(card) {
	const fl = $('.hb-flow');
	if (!card || isExtra(card.dataset.k)) { fl.classList.remove('hovering'); return; }
	const id = +card.dataset.k, chain = new Set([id]);
	const up = x => reqOf(x).forEach(([r]) => { if (!chain.has(r)) { chain.add(r); up(r); } });
	const down = x => depsOf(x).forEach(d => { if (!chain.has(d)) { chain.add(d); down(d); } });
	up(id); down(id);
	fl.classList.add('hovering');
	$$('.card').forEach(x => x.classList.toggle('chain', chain.has(+x.dataset.k)));
	$$('svg.hb-edges path, .hb-lbl').forEach(x => x.classList.toggle('chain', chain.has(+x.dataset.a) && chain.has(+x.dataset.b)));
}
win.init = function () {
	const r = this.getRoot();
	this.draggable('.hb-title');
	SkillTooltip.delegate(r, '[data-tip-skill]', n => +n.dataset.tipSkill);
	initResize();
	initPan();
	r.querySelector('.hb-close').addEventListener('click', () => this.close());
	r.querySelector('.hb-help').addEventListener('click', () => dialog(`<h3>Como funciona</h3><div class="dlg-body">
		<div class="legend">
			<span class="sw"></span><span>Aprendida ou disponível</span>
			<span class="sw lk"></span><span>Falta pré-requisito (o + puxa os pré-requisitos sozinho)</span>
			<span class="sw up"></span><span>No plano: vai subir</span>
			<span class="sw dn"></span><span>No plano: vai sair (grátis, sem resetar o resto)</span>
			<span class="sw ln"></span><span>Pré-requisito cumprido</span>
			<span class="sw ld"></span><span>Pré-requisito que falta</span></div>
		<ul><li><b>Shift + clique</b> no + / −: máximo / zerar. <b>Clique direito</b> no cartão: zerar.</li>
			<li><b>Mouse em cima</b> do cartão: acende a corrente de pré-requisitos e o que ela libera.</li>
			<li><b>Arraste o fundo</b> do quadro para mover; a borda e o canto redimensionam a janela.</li>
			<li><b>Arraste o ícone</b> para a barra de atalhos; clique duplo usa a habilidade.</li>
			<li>↖ no cartão: pede habilidade de outra aba.</li>
			<li><b>Extras</b>: habilidades de fora da classe (equipamento, carta, missão, efeito). Não gastam ponto nem entram nas builds.</li>
			<li>Builds ficam no servidor, por conta: valem em qualquer PC. O Claude também cria builds (✦).</li></ul></div>
		<div class="acts"><button class="ui-btn pri" data-x="yes">Entendi</button></div>`, null, true));
	r.querySelector('.hb-dlg').addEventListener('click', e => {
		const x = e.target.closest('[data-x]');
		if (x) { dlgDone?.(x.dataset.x === 'yes'); return; }
		const seg = e.target.closest('.ui-seg button');
		if (seg) seg.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === seg));
		if (e.target.classList.contains('ui-dialog')) dlgDone?.(false);
	});
	const fl = r.querySelector('.hb-flow');
	fl.addEventListener('click', e => {
		const c = e.target.closest('.card'); if (!c) return;
		const id = +c.dataset.k, m = e.target.closest('.pm')?.dataset.m;
		if (m === '+') return plus(id, e.shiftKey);
		if (m === '-') return minus(id, e.shiftKey);
		S.sel = id; renderFlow(); renderDetail(); showSide('det');
	});
	fl.addEventListener('dblclick', e => { const ic = e.target.closest('.ic'); if (ic && cur(+ic.dataset.tipSkill) > 0) SkillList.useSkillID?.(+ic.dataset.tipSkill); });
	fl.addEventListener('contextmenu', e => { const c = e.target.closest('.card'); if (!c) return; e.preventDefault(); minus(+c.dataset.k, true); });
	fl.addEventListener('mouseover', e => { const c = e.target.closest('.card'); if (c && !fl.classList.contains('panning')) hoverChain(c); });
	fl.addEventListener('mouseout', e => { if (!e.relatedTarget?.closest?.('.card')) hoverChain(null); });
	fl.addEventListener('dragstart', e => {
		const ic = e.target.closest('.ic'); if (!ic) return;
		const skill = SkillList.getSkillById?.(+ic.dataset.tipSkill);
		if (!skill?.level || !skill.type) { e.preventDefault(); return; }
		const img = ic.querySelector('img');
		if (img) e.dataTransfer.setDragImage(img, 12, 12);
		e.dataTransfer.setData('Text', JSON.stringify((window._OBJ_DRAG_ = { type: 'skill', from: 'SkillList', data: skill })));
	});
	fl.addEventListener('dragend', () => { delete window._OBJ_DRAG_; });

	r.querySelector('.hb-tabs').addEventListener('click', e => {
		const b = e.target.closest('button[data-t]'); if (!b) return;
		S.tab = +b.dataset.t; prefs.tab = allTabs()[S.tab]?.name || ''; prefs.save();
		renderTabs(); renderFlow(); fl.scrollTo(0, 0);
	});
	r.querySelector('.hb-sidetabs').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) showSide(b.dataset.p); });
	r.querySelector('[data-pane="det"]').addEventListener('click', e => {
		const g = e.target.closest('[data-go]'); if (g) return goTo(+g.dataset.go);
		const m = e.target.closest('[data-dm]')?.dataset.dm;
		if (m === '+') plus(S.sel, e.shiftKey); else if (m === '-') minus(S.sel, e.shiftKey);
	});
	r.querySelector('[data-pane="path"]').addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, b = goals();
		if (!a) { const g = e.target.closest('[data-go]'); if (g) goTo(+g.dataset.go); return; }
		if (!b) return;
		if (a === 'fill') { const n = fillPlan(b, points() - planDelta().net); say(`${n} nível${n !== 1 ? 'is' : ''} da build no plano. Confira e clique em Aplicar.`, 'ok'); renderAll(); }
		if (a === 'all') {
			for (const st of b.steps) { if (st.respec) for (const [id, lv] of st.respec) setPlan(id, lv); else planUp(st[0], st[1]); }
			say('Build inteira no plano (simulação).', 'ok'); renderAll();
		}
	});
	r.querySelector('[data-pane="path"]').addEventListener('change', async e => {
		if (!e.target.matches('.hb-auto')) return;
		const b = goals(); if (!b) return;
		b.auto = e.target.checked;
		try { await request(`auto ${b.id} ${b.auto ? 1 : 0}`); say(b.auto ? 'Aplicar sozinho ligado.' : 'Aplicar sozinho desligado.', 'ok'); } catch (err) { say(err.message, 'bad'); }
	});
	r.querySelector('[data-pane="builds"]').addEventListener('click', async e => {
		const btn = e.target.closest('[data-a]'), a = btn?.dataset.a; if (!a) return;
		const el = e.target.closest('.build'), b = el && S.builds.find(x => x.id === +el.dataset.b);
		if (a === 'other') { S.otherOpen = !S.otherOpen; renderBuilds(); return; }
		if (a === 'reload') { await loadBuilds(); return; }
		if (a === 'new') { editBuild({ id: 0, name: '', tags: [], note: '', auto: false, target: new Map(), steps: [] }, 'new'); return; }
		if (!b) return;
		try {
			if (a === 'load' || a === 'unload') {
				const on = a === 'load';
				await request(`active ${on ? b.id : 0}`);
				S.loaded = on ? b.id : null; S.active = S.loaded || 0; b.isNew = false;
				if (on) S.tab = S.tabs.length - 1;
				renderAll(); showSide(on ? 'path' : 'builds');
			} else if (a === 'path') showSide('path');
			else if (a === 'rename') editBuild(b, 'rename');
			else if (a === 'edit') editBuild(b, 'edit');
			else if (a === 'clone') {
				await request(`clone ${b.id} ${enc((b.name + ' (cópia)').slice(0, 60))}`);
				say(`"${b.name}" clonada.`, 'ok'); await loadBuilds();
			} else if (a === 'del') {
				if (!btn.classList.contains('armed')) {
					btn.classList.add('ui-btn', 'armed'); btn.textContent = 'Excluir?';
					setTimeout(() => { if (btn.isConnected) { btn.classList.remove('ui-btn', 'armed'); btn.textContent = '🗑'; } }, 2500);
					return;
				}
				await request(`del ${b.id}`);
				if (S.loaded === b.id) { S.loaded = null; await request('active 0').catch(() => {}); }
				say(`"${b.name}" excluída.`, 'ok'); await loadBuilds();
			}
		} catch (err) { say(err.message, 'bad'); }
	});
	r.querySelector('.hb-unload').addEventListener('click', async () => { S.loaded = null; S.active = 0; renderAll(); await request('active 0').catch(() => {}); });

	const q = r.querySelector('.hb-q');
	q.addEventListener('input', () => {
		S.q = q.value.trim();
		if (S.q && !allTabs()[S.tab]?.ids.some(hitOf)) { const t = allTabs().findIndex(x => x.ids.some(hitOf)); if (t >= 0) { S.tab = t; renderFlow(); } }
		renderTabs(); applyMarks();
	});
	q.addEventListener('keydown', e => {
		if (e.key !== 'Enter' || !S.q) return;
		const all = allTabs().flatMap(t => t.ids).filter(hitOf); if (!all.length) return;
		goTo(all[(all.indexOf(S.sel) + 1) % all.length]); setTimeout(() => q.focus(), 0);
	});
	r.querySelectorAll('.ui-chip[data-f]').forEach(c => c.addEventListener('click', () => {
		const f = c.dataset.f; if (S.filters.has(f)) S.filters.delete(f); else S.filters.add(f);
		c.classList.toggle('on', S.filters.has(f)); applyMarks();
	}));
	r.querySelector('.hb-undo').addEventListener('click', () => { S.plan.clear(); say('Plano desfeito.', 'ok'); renderAll(); });
	r.querySelector('.hb-saveas').addEventListener('click', () => editBuild({ id: 0, name: '', tags: [], note: '', auto: false, target: new Map(), steps: [] }, 'new'));
	r.querySelector('.hb-apply').addEventListener('click', () => {
		const d = planDelta();
		if (!d.dn) { applyPlan(S.plan); return; }
		const outs = [...S.plan].filter(([id, v]) => v < cur(id)), ins = [...S.plan].filter(([id, v]) => v > cur(id));
		dialog(`<h3>Aplicar com troca de pontos?</h3><div class="dlg-body"><span>Sai:</span><ul>${outs.map(([id, v]) => `<li>${esc(nameOf(id))} ${cur(id)} → ${v}</li>`).join('')}</ul>
			<span>Entra:</span><ul>${ins.map(([id, v]) => `<li>${esc(nameOf(id))} ${cur(id)} → ${v}</li>`).join('') || '<li class="ui-muted">nada (os pontos ficam livres)</li>'}</ul>
			<span class="ui-muted">Grátis. O resto da build fica como está.</span></div>
			<div class="acts"><button class="ui-btn ghost" data-x="no">Cancelar</button><button class="ui-btn pri" data-x="yes">Aplicar</button></div>`, ok => { if (ok) applyPlan(S.plan); }, true);
	});
	r.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); q.focus(); q.select(); } });
};

// ---------------------------------------------------------------- ciclo de vida e ganchos da árvore nativa
win.setTransport = fn => { ask = fn; };
win.serverEvent = function (text) {
	if (String(text || '').trim() === 'changed') {
		const before = new Set(S.builds.map(b => b.id));
		loadBuilds().then(() => {
			const fresh = S.builds.filter(b => !before.has(b.id));
			fresh.forEach(b => { b.isNew = true; });
			if (fresh.length) NotifyCenter.aviso({ icon: '✦', title: 'Build nova do Claude', text: fresh.map(b => b.name).join(', ') });
			if (win.__active) renderBuilds();
		});
	}
};
win.open = function () { keepOpen = true; if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { keepOpen = false; S.plan.clear(); this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.onAppend = function () {
	resizer?.apply();
	S.job = -1; S.tabs = [];
	renderAll();
	loadBuilds();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (dlgOpen()) dlgDone?.(false);
	else this.close();
	return false;
};

let changeTimer = 0;
/** A árvore nativa mudou (pacote de skill, pontos, classe): redesenha e confere o Aplicar sozinho. */
function changed() {
	clearTimeout(changeTimer);
	changeTimer = setTimeout(() => {
		buildTree();
		const jl = Session.Entity?.joblevel;
		if (S.lastJobLv !== null && jl > S.lastJobLv) S.autoPending = true;
		if (jl) S.lastJobLv = jl;
		if (S.autoPending && points() > 0) {
			if (!S.listed) loadBuilds().then(autoApply); else autoApply();
		}
		if (win.__active && !S.busy) renderAll();
	}, 120);
}
globalThis.__habilidades = {
	handles: () => !phoneLayout,
	toggle: () => win.toggle(),
	open: () => win.open(),
	/** Abre a janela na habilidade: aba da classe dela, cartão marcado e centralizado (guia de classe, épico 46). */
	show(id) {
		win.open();
		const go = (tries = 20) => { if (S.byId.has(+id) || isExtra(id)) goTo(+id); else if (tries) setTimeout(() => go(tries - 1), 100); };
		setTimeout(go, 0);
	},
	changed,
};
// Build carregada e "Aplicar sozinho" valem com a janela fechada: a lista é lida no primeiro mapa.
// #1191: pede na hora (antes esperava 4 s); se não vier, tenta mais uma vez em 4 s.
win.prepareBuilds = () => { if (!S.listed) setTimeout(async () => { await loadBuilds(); if (!S.listed) setTimeout(loadBuilds, 4000); }, 0); };
win.keepOpen = () => keepOpen;

export default UIManager.addComponent(win);
