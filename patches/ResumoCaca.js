/**
 * Resumo da Caça (épico 2, #663/#664/#669): o widget do Auto Caça em 3 tamanhos (Compacta, Resumida, Completa), o painel de
 * opções e a janela dos relatórios completos de drops e consumo.
 *
 * Prévia aprovada: ro-source/docs/autocaca/resumo/preview.html. Projeto: ro-source/BOT-PROJECT.md ("Resumo da Caça").
 * Servidor: third-party/autocaca/.../resumo.cpp, pela ponte do @botui:
 *   res-sub 1|0 · res-get [0|1|2] · res-zerar · res-opt zerar 0|1 · on · off
 *   @@event botres {"on":1,"s":"atacando","m":"mapa","tg":mob,"fp":3,"fn":8,"fd":233,"fg":400,"fm":mob,
 *                   "t":seg,"x":exp,"j":jexp,"k":abates,"d":mortes,"z":zeny,"dv":drops no NPC,"rev":n,"zr":0|1}
 *
 * Regras (UI-PADROES.md): a atualização ao vivo só troca texto e atributos (morph), nunca volta a rolagem ao topo nem trava a
 * roda do mouse; âncora no canto superior direito (trocar de tamanho nunca move o widget); números com no máximo 3 dígitos.
 * Instalado por scripts/mochila/resumo_caca.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import BasicInfo from 'UI/Components/BasicInfo/BasicInfo.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mobName as tableName, nextLevelExp, screenToast } from 'UI/Components/CacadasWindow/CacadasShared.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import WindowPlace from 'UI/WindowPlace.js';
import css from './ResumoCaca.css?raw';

const SECS = ['ritmo', 'nivel', 'fila', 'grafico', 'monstros', 'drops', 'consumo', 'zeny', 'incidentes'];
const prefs = Preferences.get('ResumoCaca', {
	size: 'cmp', open: false, auto: true, always: false, right: 180, top: 240, w: 420, h: 560,
	order: SECS, prev: 'res', x: null, y: null, up: false, hidden: ['zeny'], items: [], dropMax: 6, dropSort: 'npc', dropCards: true, countDrops: true, badge: true,
	rw: 780, rh: 460,
}, 1.0);
const save = () => prefs.save();
if (prefs.wp3 !== true && WindowPlace?.state) {   // âncoras de versões anteriores (ponto solto; depois a janela inteira): agora é o canto
	delete WindowPlace.state.geral?.ResumoCaca;
	for (const t of Object.values(WindowPlace.state.telas || {})) delete t.janelas?.ResumoCaca;
	delete WindowPlace.state.legado?.ResumoCaca;
	prefs.wp3 = true; save(); WindowPlace.set?.({});
}
// seção nova numa versão futura entra no fim da ordem salva
prefs.order = [...new Set(prefs.order)].filter(id => SECS.includes(id));
for (const id of SECS) if (!prefs.order.includes(id)) prefs.order.push(id);

let ask = null;
let live = {}, liveAt = 0;           // último estado ao vivo e quando chegou
let det = null, detRev = -1, detBusy = false, detAt = 0;   // detalhe da sessão (res-get)
let tab = 0, hist = [null, null, null];                    // abas Atual / Última / Penúltima
let edit = false, readyAt = 0, subbed = false, errText = '', errUntil = 0;
const spark = [];                     // EXP/h ao longo da sessão: [t, x]

/** Nome do monstro: tabela do client; monstro novo (fora dela) vem do catálogo do Atlas, o mesmo dos tooltips de monstro. */
const srvNames = new Map();   // "mn" do res-get: nome que o servidor dá a cada monstro citado
const learnNames = d => { for (const [k, v] of Object.entries(d?.mn || {})) if (v) srvNames.set(+k, v); };
function mobName(id) {
	const n = tableName(id);
	if (!n.startsWith('Monstro #')) return n;
	return srvNames.get(+id) || WorldData.mobInfo?.(id)?.name || n;   // sem catálogo ainda: mobInfo pede, e o onChange redesenha
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Número curto com no máximo 3 dígitos: 12,3 k · 9,95 M · 108 M · 1,23 B. Largura previsível. */
function big(n) {
	n = Number(n) || 0;
	if (Math.abs(n) < 1e4) return Math.round(n).toLocaleString('pt-BR');
	const [d, u] = Math.abs(n) >= 1e12 ? [1e12, ' T'] : Math.abs(n) >= 1e9 ? [1e9, ' B'] : Math.abs(n) >= 1e6 ? [1e6, ' M'] : [1e3, ' k'];
	const v = n / d, f = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
	return (Math.trunc(v * 10 ** f) / 10 ** f).toFixed(f).replace('.', ',') + u;
}
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const pct = x => (Number(x) || 0).toFixed(1).replace('.', ',');
function fmtT(s) { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? `${h}:${String(m).padStart(2, '0')}` : m) + ':' + String(x).padStart(2, '0'); }
function dur(min) { if (!Number.isFinite(min) || min <= 0) return '—'; min = Math.round(min); return min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`; }

// ---------------------------------------------------------------- dados
const on = () => !!live.on;
/** Tempo da sessão: o do servidor + o que passou desde o último envio, só caçando. */
function secs(s) {
	if (tab !== 0) return (s || cur()).t || 0;
	const base = Number(live.t) || 0;
	return base + (on() && live.s !== 'morto' && liveAt ? Math.min(5, (Date.now() - liveAt) / 1000) : 0);
}
/** Sessão mostrada: Atual = ao vivo (números) + detalhe; Última/Penúltima = o que o servidor guardou. */
function cur() { return tab === 0 ? { ...(det || {}), ...pickLive() } : hist[tab] || {}; }
function pickLive() { const o = {}; for (const k of ['t', 'x', 'j', 'k', 'd']) if (live[k] != null) o[k] = live[k]; return o; }
const perH = (v, s) => { const t = secs(s); return t > 30 ? v / (t / 3600) : 0; };
function dropsValue(s = cur()) {
	if (tab === 0 && live.dv != null && !(det && detRev === live.rev)) return Number(live.dv) || 0;
	return (s.it || []).reduce((a, i) => a + Math.max(0, i[1] - i[2]) * i[5], 0);
}
function netZeny(s = cur()) {
	if (tab === 0 && live.z != null) return Number(live.z) || 0;
	return (s.zs || 0) + (s.zm || 0) + (s.zr || 0) - (s.zb || 0) - (s.zk || 0);
}
const zenyAll = (s = cur()) => netZeny(s) + (prefs.countDrops ? dropsValue(s) : 0);
const ocText = s => (s.oc ? `Overcharge +${s.oc}%${s.ocf === 'legado' ? ' (Legado)' : s.ocf === 'skill' ? ' (skill)' : ''}` : 'sem Overcharge');

const STATES = {
	desligado: ['off', 'DESLIGADO', 'Desligado'], 'suspenso-manual': ['warn', 'PAUSADO', 'Você assumiu o controle; o bot volta sozinho'],
	morto: ['bad', 'MORREU', 'O personagem caiu'], vendendo: ['info', 'LIGADO', 'Na cidade: vendendo'], 'guardando-itens': ['info', 'LIGADO', 'Guardando itens'],
	repondo: ['info', 'LIGADO', 'Repondo consumíveis'], preparando: ['info', 'LIGADO', 'Preparando (cidade)'], 'indo-cacada': ['info', 'LIGADO', 'Indo para a caçada'],
};
function stateOf() {
	if (!on()) return STATES.desligado;
	const s = STATES[live.s];
	if (s) return s;
	const tg = live.tg ? mobName(live.tg) : '';
	if (live.s === 'atacando' && tg) return ['ok', 'LIGADO', `Caçando ${tg}`];
	if (live.s === 'indo-ate-alvo' && tg) return ['ok', 'LIGADO', `Indo até ${tg}`];
	return ['ok', 'LIGADO', live.s ? String(live.s).replace(/-/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Caçando'];
}

async function req(line, timeout = 8000) {
	if (!ask) throw new Error('sem ponte');
	const text = String(await ask('botui', line, timeout)), cut = text.indexOf('|');
	const kind = cut < 0 ? text : text.slice(0, cut), body = cut < 0 ? '' : text.slice(cut + 1);
	if (kind !== 'ok') throw new Error(body || kind);
	return body ? JSON.parse(body) : null;
}
function fail(e) {
	errText = String(e?.message || e || 'Sem resposta do servidor.'); errUntil = Date.now() + 5000;
	if (prefs.size === 'cmp') screenToast({ title: 'Auto Caça', text: errText, cls: 'warn' });
	draw();
}

/** Detalhe da sessão (listas): só quando alguém mostra listas e a revisão mudou; no máximo a cada 3 s. */
async function fetchDetail(force = false) {
	if (detBusy || !ask || Date.now() < readyAt) return;
	if (!force && (detRev === live.rev || Date.now() - detAt < 3000)) return;
	detBusy = true;
	try {
		const d = await req('res-get 0');
		det = d; detRev = live.rev; detAt = Date.now(); learnNames(d);
		MarketPrices.want((d.it || []).map(i => i[0]));
		draw(); drawReport();
	} catch { /* sem resposta: tenta no próximo envio */ }
	detBusy = false;
}
async function fetchHist(h) {
	try { hist[h] = await req(`res-get ${h}`); learnNames(hist[h]); MarketPrices.want((hist[h].it || []).map(i => i[0])); } catch (e) { fail(e); }
	draw(); drawReport();
}
const wantLists = () => prefs.size === 'full' || report.__active;

// ---------------------------------------------------------------- widget
const widget = new GUIComponent('ResumoCaca', css);
widget.render = () => '<div id="ResumoCaca" class="cmp" hidden></div>';
widget.needFocus = false;
const wr = () => widget.getRoot();
const visible = () => prefs.open || prefs.always;

function header() {
	const [k, big1, what] = stateOf();
	const s = cur();
	const toggle = on() ? 'Desligar' : 'Ligar';
	const playBtn = on()
		? `<button class="act" data-a="toggle" title="Desligar o Auto Caça">■</button>`
		: `<button class="act go" data-a="toggle" title="Ligar o Auto Caça">▶</button>`;
	const cmpExtra = prefs.size === 'cmp'
		? `${playBtn}<button class="act" data-a="reset" title="Zerar: recomeça a contagem agora, sem parar o bot. A sessão atual vai para &quot;Última&quot;.">↺</button><button class="act" data-a="bot" title="Abrir o Auto Caça">⚙</button><span class="sp"></span>`
		: '';
	const fila = live.fn ? `<span class="q" title="Fila das Caçadas: caçada ${live.fp} de ${live.fn}">Fila ${live.fp}/${live.fn}</span>` : '';
	const t = prefs.size === 'cmp'
		? `<span class="tm" title="Tempo da sessão (só conta com o bot caçando)">${fmtT(secs())}</span>${on() || s.x ? `<span class="xp" title="EXP base por hora (média da sessão)">${big(perH(s.x || 0, s))}</span><span class="u">EXP/h</span>` : ''}${on() ? fila : ''}`
		: `<span>Auto Caça</span><span class="tm" title="Tempo da sessão (só conta com o bot caçando)">${fmtT(secs())}</span>`;
	return [k, `<div class="hd"><button class="st" data-a="toggle" title="${esc(`${big1} · clique para ${toggle.toLowerCase()} · ${what}`)}"><i>${on() ? (k === 'warn' ? '❚❚' : '●') : '■'}</i>${big1}</button><span class="t">${t}</span>${cmpExtra}
		${prefs.size === 'full' ? `<button class="ui-titlebtn ${edit ? 'on' : ''}" data-a="edit" title="Editar o painel: esconder, mostrar e arrastar seções; escolher os itens">✎</button>` : ''}
		<button class="ui-titlebtn" data-a="opt" title="Opções do widget">⋯</button>
		<span class="sz">${[['cmp', '▬', 'Compacta'], ['res', '▭', 'Resumida'], ['full', '▣', 'Completa']].map(([id, i, n]) => `<button class="${prefs.size === id ? 'on' : ''}" data-size="${id}" title="${n}">${i}</button>`).join('')}</span>
		<button class="ui-titlebtn ui-x" data-a="close" title="Fechar (volta quando o bot ligar de novo)">×</button></div>`];
}
function actions() {
	const [, , what] = stateOf();
	const p = on()
		? '<button class="ui-btn" data-a="toggle" title="O bot para onde está. A contagem continua guardada.">■ Desligar</button>'
		: `<button class="ui-btn ok" data-a="toggle" title="${live.zr ? 'Começa uma contagem nova (opção no ⋯).' : 'Continua a contagem desta sessão (opção no ⋯).'}">▶ Ligar</button>`;
	const err = Date.now() < errUntil;
	const map = live.m ? `<span class="mp dim3" data-map="${esc(live.m)}">· ${esc(live.m)}</span>` : '';
	return `<div class="acts">${p}<button class="ui-btn" data-a="reset" title="Recomeça agora, como se o bot tivesse acabado de ligar. Não para o bot. A sessão atual vai para &quot;Última&quot;.">↺ Zerar</button><button class="ui-btn" data-a="bot" title="Abrir a janela do Auto Caça">⚙ Auto Caça</button></div>
		<div class="what ${err ? 'err' : ''}" title="${esc(err ? errText : what)}"><b class="nm">${esc(err ? errText : what)}</b>${err ? '' : map}</div>`;
}
const nb = (v, k, c, t) => `<div class="num" title="${esc(t)}"><b class="${c}">${v}</b><span>${k}</span></div>`;
function levelRow(job, s) {
	const cur1 = Number(job ? BasicInfo.job_exp : BasicInfo.base_exp) || 0, next = nextLevelExp(0, job);
	const gain = Number(job ? s.j : s.x) || 0;
	if (!next) return '';
	const p = Math.min(100, cur1 / next * 100), g = Math.min(p, gain / next * 100);
	const rate = perH(gain, s) / 60, eta = tab === 0 && rate > 0 ? (next - cur1) / rate : NaN;
	const lv = job ? 'Classe' : `Nv ${Session.Entity?.clevel ?? ''}`;
	return `<div class="lv" title="${esc(`${job ? 'Nível de classe' : 'Nível base'}: ${pct(p)}% · a sessão ganhou ${fmt(gain)} de EXP (${pct(gain / next * 100)}% do nível)${tab === 0 ? ` · no ritmo atual sobe em ${dur(eta)}` : ''}`)}">
		<span>${lv}</span><div class="pb" style="--c:var(${job ? '--ui-sp' : '--ui-exp'})"><i class="a" style="width:${p}%"></i><i class="g" style="left:${Math.max(0, p - g)}%;width:${g}%"></i></div>
		<span class="dim">${pct(p)}%${tab === 0 ? ` · <b>${dur(eta)}</b>` : ''}</span></div>`;
}
function ritmo(s, four) {
	const zt = prefs.countDrops ? `Zeny líquido + drops na mochila pelo preço do NPC (${ocText(s)}). Itens protegidos não entram.` : 'Zeny líquido: vendas + zeny de monstro + recompensas − compras − custo de skills.';
	const out = [nb(big(perH(s.x || 0, s)), 'EXP/h', 'exp', 'EXP base por hora (média da sessão)'), nb(big(perH(s.j || 0, s)), 'Classe/h', 'job', 'EXP de classe por hora'),
		nb(big(perH(s.k || 0, s)), four ? 'Mon./h' : 'Monstros/h', 'bad', 'Abates por hora (o golpe do bot acertou)'), nb(big(perH(zenyAll(s), s)), 'Zeny/h', 'zen', zt)];
	if (!four) {
		const drops = (s.it || []).reduce((a, i) => a + i[1], 0);
		out.push(nb(det || tab ? big(perH(drops, s)) : '<span class="sk"></span>', 'Drops/h', '', 'Itens ganhos na caça por hora (drop, MVP, roubo, recompensa)'));
		out.push(nb(fmt(s.d || 0), 'mortes', s.d ? 'bad' : 'dim', 'Vezes que o personagem caiu com o bot ligado'));
	}
	return `<div class="nums ${four ? 'c4' : ''}">${out.join('')}</div>`;
}
function filaRows(s) {
	const f = s.fila || [];
	if (!f.length) return '<div class="small">Nenhuma caçada na fila.</div>';
	// #833: fila do grupo: o 6º campo é o dono da caçada; as caçadas do mesmo mapa formam uma parada (➤ = a parada de agora)
	return `<div class="fl">${f.map(r => { const [mob, map, done, goal, st, dono] = r; const cls = st === 1 ? 'now' : st === 2 ? 'done' : '';
		return `<div class="${cls}"><span>${st === 2 ? '✓' : st === 1 ? '➤' : '·'}</span><span class="cell"><span class="nm"${mob > 0 ? ` data-mob="${mob}"` : ''} title="${esc(mob ? mobName(mob) : 'Qualquer monstro do mapa')}">${dono ? `<b class="dono">${esc(dono)}</b> · ` : ''}${esc(mob ? mobName(mob) : 'Qualquer monstro')}</span><span class="dim3 mp" data-map="${esc(map)}">${esc(map)}</span></span><span>${fmt(done)}/${fmt(goal)}</span></div>`; }).join('')}</div>`;
}
function sparkSvg() {
	if (spark.length < 3) return '<div class="small">O gráfico aparece depois de alguns minutos de caça.</div>';
	const w = 300, h = 52, pts = spark.map(([t, x], i) => [t, i ? (x - spark[i - 1][1]) / Math.max(1, t - spark[i - 1][0]) * 3600 : 0]).slice(1);
	const mx = Math.max(1, ...pts.map(p => p[1])) * 1.15, t0 = pts[0][0], t1 = pts[pts.length - 1][0] || t0 + 1;
	const xy = pts.map(([t, v]) => [((t - t0) / Math.max(1, t1 - t0)) * w, h - v / mx * h]), l = xy.map(p => p.join(',')).join(' L');
	const avg = pts.reduce((a, p) => a + p[1], 0) / pts.length, ay = h - avg / mx * h;
	return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><title>EXP/h ao longo da sessão (tracejado: média)</title>
		<path d="M0,${h} L${l} L${w},${h}Z" fill="color-mix(in srgb,var(--ui-exp) 22%,transparent)"/><path d="M${l}" fill="none" stroke="var(--ui-exp)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
		<line x1="0" x2="${w}" y1="${ay}" y2="${ay}" stroke="var(--ui-tx-3)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/></svg>`;
}
const isCard = i => !!i[6];
const DSORT = { npc: ['Valor no NPC', i => Math.max(0, i[1] - i[2]) * i[5]], qtd: ['Quantidade', i => i[1]], mercado: ['Valor no Mercado', i => i[1] * (MarketPrices.price(i[0]) || 0)] };
function dropList(s) {
	const key = DSORT[prefs.dropSort]?.[1] || DSORT.npc[1], ord = [...(s.it || [])].sort((a, b) => key(b) - key(a));
	const cards = prefs.dropCards ? ord.filter(isCard) : [];
	const rest = ord.filter(i => !cards.includes(i));
	return { shown: [...cards, ...rest.slice(0, prefs.dropMax)], hidden: Math.max(0, rest.length - prefs.dropMax), ord };
}
const SEC = {
	ritmo: { n: 'Ritmo', body: s => ritmo(s, false) },
	nivel: { n: 'Nível', body: s => levelRow(false, s) + levelRow(true, s) },
	fila: { n: s => ((s.fila || []).some(r => r[5]) ? 'Fila do grupo' : 'Fila das Caçadas'),
		extra: s => (live.fn && tab === 0 ? (live.fgr ? `parada com ${live.fgr} caçada${live.fgr > 1 ? 's' : ''}` : `${live.fp} de ${live.fn}`) : ''), body: s => filaRows(s) },
	grafico: { n: 'EXP/h na sessão', body: () => (tab === 0 ? sparkSvg() : '<div class="small">Só na sessão atual.</div>') },
	monstros: { n: 'Monstros', extra: s => fmt(s.k || 0), body: s => {
		const list = [...(s.mobs || [])].sort((a, b) => b[1] - a[1]), top = list[0]?.[1] || 1, tot = Math.max(1, s.k || 0);
		return list.length ? `<div>${list.map(([id, k]) => `<div class="mrow" data-mob="${id}"><canvas width="48" height="48" data-art="${id}"></canvas><span class="nm">${esc(mobName(id))}</span><span>${fmt(k)}</span><span class="dim3" style="text-align:right">${Math.round(k / tot * 100)}%</span><span class="bar" style="width:${k / top * 100}%"></span></div>`).join('')}</div>`
			: '<div class="small">Nenhum abate ainda.</div>';
	} },
	drops: { n: 'Drops', extra: s => `${fmt((s.it || []).reduce((a, i) => a + i[1], 0))} · ${big(dropsValue(s))} z no NPC`, link: ['rep-drops', 'Relatório completo'], body: s => {
		const { shown, hidden } = dropList(s);
		const cfg = edit ? `<div class="dcfg"><label>Mostrar <span class="ui-select"><select data-o="dropMax">${[3, 6, 9, 12, 18].map(n => `<option ${prefs.dropMax === n ? 'selected' : ''}>${n}</option>`).join('')}</select></span> itens</label>
			<label>por <span class="ui-select"><select data-o="dropSort">${Object.entries(DSORT).map(([k, [n]]) => `<option value="${k}" ${prefs.dropSort === k ? 'selected' : ''}>${n}</option>`).join('')}</select></span></label>
			<label class="ui-check" title="Toda carta de monstro que cair aparece aqui, primeiro e fora do limite."><input type="checkbox" data-o="dropCards" ${prefs.dropCards ? 'checked' : ''}><i></i>Sempre mostrar cartas</label></div>` : '';
		if (!det && tab === 0) return cfg + '<div class="small">Carregando…</div>';
		return cfg + (shown.length ? `<div class="grid">${shown.map(i => `<span data-slot="${i[0]}" data-n="${i[1]}" class="islot${isCard(i) ? ' card' : ''}"></span>`).join('')}${hidden ? `<button class="more" data-a="rep-drops" title="Mais ${hidden} itens: abre o relatório completo">+${hidden}</button>` : ''}</div>`
			: '<div class="small">Nada caiu ainda.</div>');
	} },
	consumo: { n: 'Consumo', link: ['rep-cons', 'Relatório completo'], body: s => {
		const all = s.cs || [], pick = prefs.items.length ? all.filter(c => prefs.items.includes(c[0])) : [...all].sort((a, b) => b[1] - a[1]).slice(0, 4);
		const btn = edit ? '<button class="ui-btn sm" data-a="pick">Escolher itens…</button>' : '';
		if (!det && tab === 0) return btn + '<div class="small">Carregando…</div>';
		return btn + (pick.length ? pick.map(c => `<div class="crow"><span class="islot" data-slot="${c[0]}" data-n="0"></span><span class="nm" title="${esc(itemName(c[0]))}">${esc(itemName(c[0]))}</span><span class="dim">${fmt(c[1])} usados</span><span class="left ${c[2] < 20 ? 'bad' : ''}">${fmt(c[2])} restam</span></div>`).join('')
			: '<div class="small">Nada gasto ainda.</div>');
	} },
	zeny: { n: 'Zeny', extra: s => '+' + big(zenyAll(s)), body: s => `<div class="kv">
		<span class="dim">Vendas (Auto Sell e NPC)</span><span class="v zen">+${fmt(s.zs)}</span><span class="dim">Zeny de monstro</span><span class="v zen">+${fmt(s.zm)}</span>
		<span class="dim">Recompensas</span><span class="v zen">+${fmt(s.zr)}</span><span class="dim">Compras em NPC</span><span class="v bad">−${fmt(s.zb)}</span>
		<span class="dim">Custo de skills</span><span class="v bad">−${fmt(s.zk)}</span>
		<span class="dim" title="Drops ainda na mochila pelo preço do NPC (${esc(ocText(s))}).">Drops a vender (NPC)</span><span class="v zen" style="${prefs.countDrops ? '' : 'opacity:.5'}">+${fmt(dropsValue(s))}</span>
		<span class="dim"><b>Total</b></span><span class="v zen"><b>+${fmt(zenyAll(s))}</b></span></div>` },
	incidentes: { n: 'Incidentes', body: s => `<div class="kv"><span class="dim" title="Vezes que o personagem caiu com o bot ligado">Mortes</span><span class="v bad">${fmt(s.d)}</span><span class="dim" title="Vezes que o bot ficou preso e refez a rota">Travadas (refez a rota)</span><span class="v">${fmt(s.st)}</span></div>` },
};
function section(id, s) {
	const d = SEC[id], off = prefs.hidden.includes(id);
	if (!edit && off) return '';
	if (id === 'fila' && !edit && !(s.fila || []).length && !live.fn) return '';
	const extra = d.extra ? d.extra(s) : '';
	return `<div class="sec ${off ? 'off' : ''}" data-sec="${id}"><div class="k"><span class="grip" title="Arrastar para reordenar">⠿</span><span class="n">${typeof d.n === "function" ? d.n(s) : d.n}${extra ? ' · ' + extra : ''}</span>
		${d.link && !edit ? `<a data-a="${d.link[0]}">${d.link[1]}</a>` : ''}<button class="eye" data-eye="${id}" title="${off ? 'Mostrar esta seção' : 'Esconder esta seção'}">${off ? '◌' : '👁'}</button></div>${d.body(s)}</div>`;
}
function resumida(s) {
	const fila = live.fn ? `<div class="sec"><div class="k"><span class="n" title="${esc(live.fm ? mobName(live.fm) : '')}">${live.fgr ? `Fila do grupo · parada com ${live.fgr} caçada${live.fgr > 1 ? 's' : ''}` : `Fila ${live.fp}/${live.fn} · ${esc(live.fm ? mobName(live.fm) : 'caçada')}`}</span><span>${fmt(live.fd)}/${fmt(live.fg)}</span></div>
		<div class="pb" style="--c:var(--ui-ac)"><i class="g" style="width:${live.fg ? Math.min(100, live.fd / live.fg * 100) : 0}%"></i></div></div>` : '';
	return `<div class="body"><div class="sec"><div class="k"><span class="n">Ritmo</span></div>${ritmo(s, true)}</div>${section('nivel', s)}${fila}</div>
		<span class="rz" title="Redimensionar a largura (vale para as 3 visões)"></span>`;
}
function full(s) {
	return (edit ? '<div class="editbar"><span>Editando: arraste ⠿ para reordenar, 👁 esconde ou mostra.</span><button class="ui-btn sm pri" data-a="edit">Pronto</button></div>' : '')
		+ `<div class="tabsw"><div class="ui-seg">${['Atual', 'Última', 'Penúltima'].map((t, i) => `<button class="${tab === i ? 'on' : ''}" data-tab="${i}">${t}${i && hist[i]?.t ? ` · ${fmtT(hist[i].t).replace(/:\d\d$/, '')}` : ''}</button>`).join('')}</div></div>`
		+ `<div class="body ${edit ? 'edit' : ''}">${prefs.order.map(id => section(id, s)).join('')}</div><span class="rz" title="Redimensionar"></span>`;
}

/** Atualiza só o que mudou (texto e atributos): recriar cortava a rolagem e o hover (#663). */
/** Elemento que não é do widget (a barra de rolagem do jogo põe um .ro-custom-scrollbar dentro de quem rola): fica de fora da
 * comparação. Comparado pela posição, ele virava a seção de nível e a barra o escondia a cada segundo (piscava). */
const foreign = n => n.nodeType === 1 && (n.classList.contains('ro-custom-scrollbar') || n.classList.contains('ts-layer')
	|| n.classList.contains('ts-bar') || n.hasAttribute('data-ro-foreign'));
/** Atributos que outros módulos põem nos nossos elementos e a atualização não pode apagar: a barra de rolagem do jogo marca quem
 * rola (`data-ro-scroll`, `style` com overflow/--ro-pr), e é por essa marca que o tema troca a barra do jogo pela dele. */
// data-done: o canvas do monstro já desenhado (paintArt compara com data-art; sem guardar, redesenhava todos a cada segundo, #710)
const keepAttr = name => name === 'style' || name === 'data-done' || name.startsWith('data-ro') || name.startsWith('data-scrollbar') || name.startsWith('data-ts');
function morph(a, b) {
	const ac = [...a.childNodes].filter(n => !foreign(n)), bc = [...b.childNodes];
	for (let i = 0; i < bc.length; i++) {
		const x = ac[i], y = bc[i];
		if (!x) { const bar = [...a.children].find(foreign); a.insertBefore(y.cloneNode(true), bar || null); continue; }
		if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { x.replaceWith(y.cloneNode(true)); continue; }
		if (x.nodeType === 3) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; continue; }
		if (x.nodeType !== 1 || x.classList.contains('lifted') || x.classList.contains('ph')) continue;
		if (x.dataset.slot) {   // ícone de item: o ItemSlot é dono do conteúdo; só muda se o item/quantidade mudou
			if (x.dataset.slot !== y.dataset.slot || x.dataset.n !== y.dataset.n) x.replaceWith(y.cloneNode(true));
			continue;
		}
		for (const at of [...x.attributes]) if (!y.hasAttribute(at.name) && !keepAttr(at.name)) x.removeAttribute(at.name);
		for (const at of y.attributes) if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value);
		if (x.tagName === 'CANVAS') continue;   // desenho do monstro já feito
		morph(x, y);
	}
	for (let i = ac.length - 1; i >= bc.length; i--) ac[i].remove();
}
const arts = new Map();
function paintArt(canvas) {
	const id = +canvas.dataset.art;
	if (canvas.dataset.done === String(id)) return;
	const a = arts.get(id);
	if (a) { drawMob(canvas, a.mob, { box: a.box, max: 2 }); canvas.dataset.done = String(id); return; }
	if (a === null) return;
	arts.set(id, null);
	loadMob(id).then(mob => { if (mob) { arts.set(id, { mob, box: bounds(mob, 0) }); draw(); } else arts.delete(id); }).catch(() => arts.delete(id));
}

function draw() {
	if (!widget.__active || lift) return;   // arrastando uma seção: nada redesenha a lista por baixo
	const box = wr().querySelector('#ResumoCaca'), wasHidden = box.hidden;
	box.hidden = !visible();
	if (box.hidden) return;
	const s = cur(), [k, hd] = header();
	const right0 = wasHidden ? NaN : widget._host.getBoundingClientRect().right;   // canto direito antes de redesenhar
	const bar0 = wasHidden ? NaN : box.querySelector('.hd')?.getBoundingClientRect().top;   // e a barra
	const html = hd + (prefs.size === 'cmp' ? '' : actions()) + (prefs.size === 'res' ? resumida(s) : prefs.size === 'full' ? full(s) : '');
	box.className = prefs.size + (growsUp() ? ' up' : '');
	box.dataset.k = k;
	box.style.width = `${prefs.w}px`;   // as 3 visões com a largura da Completa (também depois de redimensionar)
	box.style.height = prefs.size === 'full' ? `${prefs.h}px` : '';
	const tpl = document.createElement('template');
	tpl.innerHTML = html;
	morph(box, tpl.content);
	box.querySelectorAll('[data-slot]').forEach(el => {
		if (el.firstChild) return;
		const id = +el.dataset.slot, n = +el.dataset.n || 0;
		ItemSlot.fill(el, { ITID: id, IsIdentified: 1, count: n }, { count: n, note: () => slotNote(id) });
	});
	box.querySelectorAll('canvas[data-art]').forEach(paintArt);
	if (wasHidden) queueMicrotask(() => widget._fixPositionOverflow?.());   // apareceu: o WindowPlace põe pela âncora
	else if (!widget._cancelDrag && !rz) { keepCorner(right0); keepBar(bar0); }   // tamanho/texto mudou: canto direito e barra não andam
}
function slotNote(id) {
	const s = cur(), i = (s.it || []).find(x => x[0] === id);
	if (i) return `Na sessão: ${fmt(i[1])}${i[2] ? ` · já saíram ${fmt(i[2])}` : ''} · NPC ${fmt(i[5])} z (${ocText(s)})${i[3] ? ` · de ${mobName(i[3])}` : ''}`;
	const c = (s.cs || []).find(x => x[0] === id);
	return c ? `Usados na sessão: ${fmt(c[1])} · na mochila: ${fmt(c[2])}` : '';
}

// ---------------------------------------------------------------- posição: arrastar, redimensionar, canto parado
// Arraste padrão do jogo (GUIComponent.draggable): o WindowPlace prende à borda/centro mais perto, lembra por tela e mostra a guia
// (épico 41). Trocar de tamanho é ação sua: a borda direita fica onde estava (o canto superior direito não anda) e a posição nova
// é gravada; redimensionar a Completa pela pega do canto inferior esquerdo também mantém a borda direita.
/** Tamanho em que o widget é desenhado (#1753): divide o que vai para dentro dele. O left/top do host é em pixels da tela, não se divide. */
const uiScale = () => { const h = widget._host; return h.offsetWidth ? h.getBoundingClientRect().width / h.offsetWidth : 1; };
/** Cresce para cima (a barra vira rodapé): decidido ao sair da Compacta, pela metade da tela em que a barra está. */
const growsUp = () => prefs.size !== 'cmp' && !!prefs.up;
const barOf = () => wr().querySelector('#ResumoCaca .hd');
/** Distância (px de tela) do topo da janela até a barra: a referência do WindowPlace fica no canto direito da barra. */
function barOffset() {
	const bar = barOf();
	return bar ? bar.getBoundingClientRect().top - widget._host.getBoundingClientRect().top : 0;
}
/** A barra fica no mesmo lugar da tela quando a janela muda de altura (cresce para longe dela). */
function keepBar(bar0) {
	const bar = barOf();
	if (!bar || !Number.isFinite(bar0)) return;
	const d = bar.getBoundingClientRect().top - bar0;
	if (Math.abs(d) >= 1) widget._host.style.top = `${widget._host.offsetTop - d}px`;
}
/**
 * Arrastando na Resumida/Completa: passou da metade da tela, o conteúdo vira para o outro lado da barra na hora. O arraste do jogo
 * põe a janela pelo ponto onde você clicou a cada quadro, então a virada é compensada com um translate no conteúdo (a barra
 * continua sob o mouse) e vira posição de verdade ao soltar (antes de o WindowPlace gravar). 24 px de folga na metade: não pisca.
 */
let dragFlip = null;
function startDragWatch() {
	if (prefs.size === 'cmp' || dragFlip || !barOf()) return;
	dragFlip = { off0: barOf().offsetTop, shift: 0, seen: false };
	requestAnimationFrame(dragWatch);
}
function dragWatch() {
	if (!dragFlip) return;
	if (!widget._cancelDrag) { if (dragFlip.seen) { endDragWatch(); return; } requestAnimationFrame(dragWatch); return; }
	dragFlip.seen = true;
	const box = wr().querySelector('#ResumoCaca'), hd = barOf();
	if (box && hd && prefs.size !== 'cmp') {
		const r = hd.getBoundingClientRect(), mid = r.top + r.height / 2, H = innerHeight;
		const want = prefs.up ? mid >= H / 2 - 24 : mid > H / 2 + 24;
		if (want !== !!prefs.up) {
			prefs.up = want;
			box.classList.toggle('up', want);
			dragFlip.shift = dragFlip.off0 - hd.offsetTop;
			box.style.transform = dragFlip.shift ? `translateY(${dragFlip.shift}px)` : '';
		}
	}
	requestAnimationFrame(dragWatch);
}
function endDragWatch() {
	if (!dragFlip) return;
	const box = wr().querySelector('#ResumoCaca'), shift = dragFlip.shift;
	dragFlip = null;
	if (box) box.style.transform = '';
	if (shift) widget._host.style.top = `${widget._host.offsetTop + shift * uiScale()}px`;   // o translate é na medida do widget
	save();
}
/** Largura mudou: devolve o canto direito para onde estava (a âncora do canto não muda, então nada é gravado no WindowPlace). */
function keepCorner(right0) {
	const host = widget._host, d = host.getBoundingClientRect().right - right0;
	if (!Number.isFinite(right0) || Math.abs(d) < 1) return;
	host.style.left = `${host.offsetLeft - d}px`;
	prefs.x = host.offsetLeft; save();   // vale com "Posição fixa"
}
let rz = null, lift = null;
function onDown(e) {
	if (e.button !== 0) return;
	const t = e.target;
	if (t.closest('.rz')) {
		rz = { x: e.clientX, y: e.clientY, w: prefs.w, h: prefs.h, left: widget._host.offsetLeft, top: widget._host.offsetTop, up: growsUp() };
		e.preventDefault(); e.stopPropagation();
		return;
	}
	if (edit && t.closest('.sec') && !t.closest('.eye,button,a,select,input,label,.dcfg,[data-slot]')) liftStart(e, t.closest('.sec'));
}
function onMove(e) {
	if (lift) { lift.cy = e.clientY; liftPlace(); return; }
	if (!rz) return;
	const k = uiScale();
	prefs.w = Math.max(340, Math.min((innerWidth - 20) / k, rz.w - (e.clientX - rz.x) / k));
	const box = wr().querySelector('#ResumoCaca');
	box.style.width = `${prefs.w}px`;
	widget._host.style.left = `${rz.left - (prefs.w - rz.w) * k}px`;   // a borda direita fica parada
	if (prefs.size !== 'full') return;   // Resumida: só a largura (a altura segue o conteúdo)
	prefs.h = Math.max(300, Math.min((innerHeight - 20) / k, rz.h + (rz.up ? -1 : 1) * (e.clientY - rz.y) / k));
	box.style.height = `${prefs.h}px`;
	if (rz.up) widget._host.style.top = `${rz.top - (prefs.h - rz.h) * k}px`;   // virado para cima: a barra (embaixo) fica parada
}
function onUp() {
	if (lift) liftEnd();
	if (rz) { rz = null; prefs.x = widget._host.offsetLeft; save(); WindowPlace.sizeChanged(widget); }   // o canto não andou: só o tamanho
}
// arrastar seção: ela levanta e segue o mouse; perto da borda a lista rola (por tempo, não por quadro: 150 a 750 px/s)
const EDGE = 48, SPEED_MIN = 150, SPEED_MAX = 750;
function liftStart(e, sec) {
	const body = sec.parentElement, r = sec.getBoundingClientRect(), br = body.getBoundingClientRect(), k = uiScale(), top = (r.top - br.top) / k + body.scrollTop;
	const ph = document.createElement('div'); ph.className = 'ph'; ph.style.height = `${r.height / k}px`;
	sec.after(ph);
	Object.assign(sec.style, { position: 'absolute', left: `${(r.left - br.left) / k}px`, top: `${top}px`, width: `${r.width / k}px`, zIndex: 5 });
	sec.classList.add('lifted');
	lift = { sec, ph, body, y: e.clientY, cy: e.clientY, k, top, scroll0: body.scrollTop, t: 0, acc: 0 };
	lift.raf = requestAnimationFrame(liftLoop);
	e.preventDefault();
}
function liftPlace() {
	const { sec, ph, body } = lift;
	sec.style.top = `${lift.top + (lift.cy - lift.y) / lift.k + body.scrollTop - lift.scroll0}px`;
	const mid = sec.getBoundingClientRect().top + sec.offsetHeight * lift.k / 2;
	const others = [...body.querySelectorAll('.sec')].filter(x => x !== sec);
	const next = others.find(x => { const q = x.getBoundingClientRect(); return mid < q.top + q.height / 2; });
	const first = new Map(others.map(x => [x, x.getBoundingClientRect().top]));
	if (next) { if (ph.nextElementSibling !== next) next.before(ph); } else if (body.lastElementChild !== ph) body.append(ph);
	for (const x of others) {
		const dy = (first.get(x) - x.getBoundingClientRect().top) / lift.k;
		if (dy) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' });
	}
}
function liftLoop(now) {
	if (!lift) return;
	const dt = Math.min(0.05, lift.t ? (now - lift.t) / 1000 : 0); lift.t = now;
	const br = lift.body.getBoundingClientRect(), y = lift.cy;
	const k = y < br.top + EDGE ? -(br.top + EDGE - y) / EDGE : y > br.bottom - EDGE ? (y - br.bottom + EDGE) / EDGE : 0;
	if (k) {
		lift.acc += Math.sign(k) * (SPEED_MIN + (SPEED_MAX - SPEED_MIN) * Math.min(1, Math.abs(k)) ** 1.5) * dt;
		const step = Math.trunc(lift.acc);
		if (step) {
			lift.acc -= step;
			const before = lift.body.scrollTop;
			lift.body.scrollTop = Math.max(0, Math.min(lift.body.scrollHeight - lift.body.clientHeight, before + step));
			if (lift.body.scrollTop !== before) liftPlace();
		}
	} else lift.acc = 0;
	lift.raf = requestAnimationFrame(liftLoop);
}
function liftEnd() {
	const { sec, ph, body, raf } = lift; lift = null; cancelAnimationFrame(raf);
	ph.replaceWith(sec); sec.removeAttribute('style'); sec.classList.remove('lifted');
	const now = [...new Set([...body.querySelectorAll('.sec')].map(x => x.dataset.sec))];
	prefs.order = now.concat(prefs.order.filter(id => !now.includes(id)));
	save(); draw();
}

// ---------------------------------------------------------------- ações
async function toggleBot() {
	try { await req(on() ? 'off' : 'on'); } catch (e) { fail(e); }
}
async function zerar() {
	try {
		det = await req('res-zerar'); learnNames(det);
		live = { ...live, t: 0, x: 0, j: 0, k: 0, d: 0, z: 0, dv: 0 }; liveAt = Date.now();
		hist = [null, null, null]; spark.length = 0; draw(); drawReport();
	} catch (e) { fail(e); }
}
function setSize(size) {
	if (size !== 'cmp' && prefs.size === 'cmp' && widget.__active) {   // saindo da Compacta: cresce para onde há tela
		const r = barOf()?.getBoundingClientRect();
		if (r) prefs.up = r.top + r.height / 2 > innerHeight / 2;
	}
	prefs.size = size; edit = false; save(); draw();   // o draw mantém o canto direito e a barra
	WindowPlace.sizeChanged(widget);
	if (size !== 'cmp') fetchDetail(true);
}
function onClick(e) {
	const b = e.target.closest('[data-a],[data-size],[data-eye],[data-tab]');
	if (!b) return;
	if (b.dataset.size) { setSize(b.dataset.size); return; }
	if (b.dataset.eye) { const id = b.dataset.eye; prefs.hidden = prefs.hidden.includes(id) ? prefs.hidden.filter(x => x !== id) : [...prefs.hidden, id]; save(); draw(); return; }
	if (b.dataset.tab) { tab = +b.dataset.tab; if (tab && !hist[tab]) fetchHist(tab); draw(); return; }
	const a = b.dataset.a;
	if (a === 'toggle') toggleBot();
	else if (a === 'reset') zerar();
	else if (a === 'bot') UIManager.getComponent('BotWindow')?.open?.();
	else if (a === 'close') { prefs.open = false; prefs.always = false; save(); unsub(); draw(); options.close(); }
	else if (a === 'edit') { edit = !edit; draw(); }
	else if (a === 'opt') options.toggle('opt');
	else if (a === 'pick') options.toggle('pick');
	else if (a === 'rep-drops' || a === 'rep-cons') report.show(a);
}
function onChange(e) {
	const o = e.target.dataset.o;
	if (o === 'dropMax') prefs.dropMax = +e.target.value;
	else if (o === 'dropSort') prefs.dropSort = e.target.value;
	else if (o === 'dropCards') prefs.dropCards = e.target.checked;
	else return;
	save(); draw();
}
function sub() { if (subbed || !ask || Date.now() < readyAt) return; subbed = true; req('res-sub 1').catch(() => { subbed = false; }); }
function unsub() { if (!subbed) return; subbed = false; req('res-sub 0').catch(() => {}); }

widget.init = function () {
	const root = wr();
	MobTooltip.delegate(root, '[data-mob]', n => +n.dataset.mob || null);   // 0 = "qualquer monstro": sem tooltip
	MapTooltip.delegate(root, '[data-map]', n => n.dataset.map || null);
	root.addEventListener('pointerdown', onDown);
	root.addEventListener('click', onClick);
	root.addEventListener('change', onChange);
	// duplo clique no cabeçalho: vai para a Compacta; de novo, volta para o tamanho de antes
	root.addEventListener('dblclick', e => {
		if (!e.target.closest('.hd') || e.target.closest('button')) return;
		if (prefs.size !== 'cmp') { prefs.prev = prefs.size; setSize('cmp'); } else setSize(prefs.prev || 'res');
	});
	addEventListener('pointermove', onMove);
	addEventListener('pointerup', onUp);
	WorldData.onChange?.(() => { draw(); drawReport(); });   // chegou o catálogo do Atlas: nomes de monstros novos
	// arraste padrão pelo cabeçalho (guia e lembrança por tela do WindowPlace); botões, edição e pegas não arrastam
	this.draggable('#ResumoCaca');
	this.placeCorner = 'tr';   // WindowPlace: âncora no canto direito da barra; crescer nunca move a barra
	this.placeCornerY = barOffset;
	this.placeSize = {   // #1362: visão, largura, altura e lado para onde cresce, de cada tela
		get: () => ({ size: prefs.size, w: Math.round(prefs.w), h: Math.round(prefs.h), up: !!prefs.up }),
		set: s => {
			prefs.size = ['cmp', 'res', 'full'].includes(s.size) ? s.size : prefs.size;
			prefs.w = Math.max(340, Number(s.w) || prefs.w); prefs.h = Math.max(300, Number(s.h) || prefs.h);
			prefs.up = !!s.up; edit = false;
			save(); draw();
			if (prefs.size !== 'cmp' && visible()) fetchDetail(true);
		},
	};
	// Ao montar / trocar de tela: põe pela âncora do canto, sem puxar a janela inteira para dentro (ela pode passar da borda de
	// baixo ou da esquerda, como você deixou); só o cabeçalho fica sempre ao alcance.
	this._fixPositionOverflow = function () {
		if (!this._host || !this._isDraggable) return;
		const W = innerWidth, H = innerHeight, host = this._host, S = WindowPlace.state;
		const known = S?.geral?.ResumoCaca || Object.values(S?.telas || {}).some(t => t.janelas?.ResumoCaca);
		if (!known && prefs.x == null) {   // 1ª vez: canto direito a `prefs.right` da borda, com a largura real
			const w0 = host.getBoundingClientRect().width;
			if (w0) host.style.left = `${Math.max(0, W - prefs.right - w0)}px`;
		}
		WindowPlace.place(this, W, H);
		// só a barra fica sempre ao alcance (o resto pode passar da borda, como você deixou)
		const r = host.getBoundingClientRect(), off = barOffset();
		let left = host.offsetLeft, top = host.offsetTop;
		if (r.right > W) left -= r.right - W;
		if (r.right < 80) left += 80 - r.right;
		const barTop = r.top + off, fix = Math.max(0, Math.min(H - 30, barTop)) - barTop;
		top += fix;
		host.style.left = `${left}px`; host.style.top = `${top}px`;
	};
	// O GUIComponent chama de novo a cada quadro do arraste com o evento do clique, que já terminou (composedPath vazio):
	// nesse caso só confere se nada mais pegou o mouse. No clique, só o cabeçalho (fora dos botões) arrasta.
	this.canStartDrag = ev => {
		if (lift || rz) return false;
		const el = ev.composedPath?.()[0];
		if (!el) return true;
		const ok = !!el.closest?.('.hd') && !el.closest('button');
		if (ok) startDragWatch();   // pode virar o conteúdo durante o arraste
		return ok;
	};
};
let timer = null;
widget.onAppend = function () {
	this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	// posição salva (vale com "Posição fixa"; com âncora, o WindowPlace põe por cima). 1ª vez: perto do canto superior direito.
	this._host.style.left = `${prefs.x ?? Math.max(0, innerWidth - prefs.right - 320)}px`;
	this._host.style.top = `${prefs.y ?? prefs.top}px`;
	readyAt = 0;                     // #1191: sem espera; a ponte segura o pedido feito no meio da troca de mapa
	subbed = false;
	clearInterval(timer);
	timer = setInterval(() => {
		if (visible()) { sub(); if (wantLists()) fetchDetail(); }
		draw();
	}, 1000);
	draw();
	if (report.keepOpen && !report.__active) report.append();
};
widget.onRemove = () => { clearInterval(timer); lift = null; rz = null; endDragWatch(); };
/** Troca de personagem do grupo (#801): a sessão de caça é do personagem; limpa e assina a do novo na hora. */
widget.onTrocaPersonagem = function () {
	live = {}; liveAt = 0; det = null; detRev = -1; detAt = 0; hist = [null, null, null]; spark.length = 0;
	errText = ''; errUntil = 0; readyAt = 0; subbed = false;
	avisaEstado();
	setTimeout(() => autoCaca.pergunta(), 1500);
	draw(); drawReport();
	if (visible()) { sub(); if (wantLists()) fetchDetail(true); }
};
widget.onDragStop = function () { endDragWatch(); prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save(); };

/** `@@event botres {...}`: estado ao vivo (em partes, junta ao último). Ligou: o widget aparece sozinho. */
widget.serverEvent = function (text) {
	let data;
	try { data = JSON.parse(text); } catch { return; }
	const wasOn = !!live.on;
	live = { ...live, ...data };
	liveAt = Date.now();
	avisaEstado();
	if (live.x != null && live.t != null && (!spark.length || live.t - spark[spark.length - 1][0] >= 60)) spark.push([+live.t, +live.x]);
	if (live.t != null && spark.length && live.t < spark[spark.length - 1][0]) spark.length = 0;   // zerou
	if ('on' in data && !wasOn && data.on && prefs.auto && !prefs.open) { prefs.open = true; save(); }
	if (visible() && wantLists() && live.rev !== detRev) fetchDetail();
	draw();
};
widget.setTransport = fn => { ask = fn; };
widget.toggleOpen = () => { prefs.open = !visible(); if (!prefs.open) prefs.always = false; save(); if (!prefs.open) { unsub(); options.close(); } draw(); };

// ---------------------------------------------------------------- opções (painel ao lado do widget, fora dele)
const options = new GUIComponent('ResumoCacaOpcoes', css + `
:host{width:340px}
.pan .in{padding:10px 12px 12px;max-height:440px;overflow:auto;display:flex;flex-direction:column;gap:8px}
.pan .ui-seg{align-self:flex-start}`);
options.render = () => '<div class="ui-win pan"><div class="ui-win-title"><span class="ui-title-text"></span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div><div class="in"></div></div>';
options.needFocus = false;
options.placement = false;
options.mode = 'opt';
options.toggle = function (mode) {
	if (this.__active && this.mode === mode) { this.close(); return; }
	this.mode = mode;
	if (!this.__active) this.append();
	this.draw();
};
options.close = function () { if (this.__active) this.remove(); };
options.draw = function () {
	if (!this.__active) return;
	const r = this.getRoot();
	r.querySelector('.ui-title-text').textContent = this.mode === 'pick' ? 'Itens de consumo no widget' : 'Opções do Resumo da Caça';
	const s = cur();
	r.querySelector('.in').innerHTML = this.mode === 'pick'
		? `${(s.cs || []).length ? (s.cs || []).map(c => `<label class="ui-check"><input type="checkbox" data-pick="${c[0]}" ${prefs.items.includes(c[0]) ? 'checked' : ''}><i></i>${esc(itemName(c[0]))} <span class="small">${fmt(c[1])} usados</span></label>`).join('') : '<div class="small">Nada gasto nesta sessão ainda.</div>'}
			<div class="small">Sem nenhum marcado, o widget mostra os 4 mais gastos. O relatório completo mostra todos.</div>`
		: `<div>Ao ligar o bot de novo</div><span class="ui-seg"><button class="${live.zr ? '' : 'on'}" data-zr="0">Continuar a contagem</button><button class="${live.zr ? 'on' : ''}" data-zr="1">Zerar</button></span>
			<div class="small">Trocar de caçada na fila, ir à cidade, morrer e caçar MVP nunca zeram. O ↺ Zerar recomeça a qualquer hora sem parar o bot.</div>
			<label class="ui-switch"><input type="checkbox" data-p="countDrops" ${prefs.countDrops ? 'checked' : ''}><i></i>Zeny conta os drops da mochila pelo preço do NPC (com Overcharge)</label>
			<label class="ui-switch"><input type="checkbox" data-p="auto" ${prefs.auto ? 'checked' : ''}><i></i>Abrir sozinho quando o bot ligar</label>
			<label class="ui-switch"><input type="checkbox" data-p="always" ${prefs.always ? 'checked' : ''}><i></i>Sempre visível (mostra o estado mesmo com o bot desligado)</label>
			<label class="ui-switch"><input type="checkbox" data-p="badge" ${prefs.badge ? 'checked' : ''}><i></i>Estado do bot embaixo da barra do personagem</label>
			<div class="small">Posição: arraste pelo cabeçalho. Fica presa ao canto superior direito.</div>`;
	const w = widget._host.getBoundingClientRect(), me = this._host;
	const left = w.left - 340 - 8 >= 6 ? w.left - 340 - 8 : Math.min(innerWidth - 346, w.right + 8);
	me.style.left = `${left}px`; me.style.top = `${Math.max(0, w.top)}px`;
};
options.init = function () {
	const r = this.getRoot();
	r.addEventListener('click', e => {
		if (e.target.closest('[data-a="x"]')) { this.close(); return; }
		const z = e.target.closest('[data-zr]');
		if (z) { const v = +z.dataset.zr; req(`res-opt zerar ${v}`).then(() => { live.zr = v; this.draw(); draw(); }).catch(fail); }
	});
	r.addEventListener('change', e => {
		const p = e.target.dataset.p, id = +e.target.dataset.pick;
		if (p) prefs[p] = e.target.checked;
		if (id) prefs.items = e.target.checked ? [...prefs.items, id] : prefs.items.filter(x => x !== id);
		save(); draw();
	});
};
options.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };

// ---------------------------------------------------------------- relatórios (drops e consumo)
const report = new GUIComponent('ResumoCacaRelatorio', css + `
.rep.ui-win{position:relative;display:flex;flex-direction:column;min-width:420px;min-height:220px}
.rep .in{flex:1;min-height:0;padding:10px 12px 12px;overflow:auto;overflow-anchor:none;display:flex;flex-direction:column;gap:8px}
.rep-foot{position:relative;min-height:30px;padding-right:22px}
.rep-foot .tot-txt{font-size:calc(var(--ui-fs) - 1px);color:var(--ui-tx-2)}
.rep-foot .tot-txt b{color:var(--ui-zeny)}
.rep .rz{left:auto;right:2px;bottom:2px;cursor:nwse-resize;background:linear-gradient(135deg,transparent 50%,var(--ui-line-2) 50%,var(--ui-line-2) 60%,transparent 60%,transparent 70%,var(--ui-line-2) 70%,var(--ui-line-2) 80%,transparent 80%)}
.rep .ui-table{table-layout:fixed;width:100%}
.rep .ui-table th,.rep .ui-table td{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rep .ui-table td.ic{padding:2px 4px}
.rep tr.grp td{padding-top:8px;font-size:calc(var(--ui-fs) - 2px);font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--ui-sec-tx);border-bottom:1px solid var(--ui-line-2)}
.rep tr.cardrow td{background:color-mix(in srgb,var(--ui-gold) 12%,transparent)}
.rep tr.cardrow td:first-child{box-shadow:inset 3px 0 0 var(--ui-gold)}
.rep tr.tot td{border-top:2px solid var(--ui-line-2);padding-top:6px}
.rep .ui-tag{font-size:calc(var(--ui-fs) - 3px)}`);
report.render = () => '<div class="ui-win rep"><div class="ui-win-title"><span class="ui-title-text"></span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div><div class="in"></div><div class="ui-win-foot rep-foot"><span class="tot-txt"></span><span class="grow"></span><span class="rz" title="Redimensionar"></span></div></div>';
report.mode = 'rep-drops';
report.keepOpen = false;
report.show = function (mode) {
	this.mode = mode; this.keepOpen = true;
	if (!this.__active) this.append(); else this.focus?.();
	drawReport();
	fetchDetail(true);
};
report.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
const ORIGEM = { 1: ['Drop', ''], 2: ['MVP', 'warn'], 4: ['Roubo', ''], 8: ['Recompensa', 'info'] };
function origem(src) { for (const b of [2, 4, 8, 1]) if (src & b) return ORIGEM[b]; return ORIGEM[1]; }
function drawReport() {
	if (!report.__active) return;
	const r = report.getRoot(), s = cur(), drops = report.mode === 'rep-drops';
	r.querySelector('.ui-title-text').textContent = `${drops ? 'Drops' : 'Consumo'} da sessão · ${fmtT(secs(s))}${tab ? (tab === 1 ? ' (Última)' : ' (Penúltima)') : ''}`;
	const win = r.querySelector('.rep');
	win.style.width = `${prefs.rw}px`; win.style.height = `${prefs.rh}px`;
	let html;
	if (!det && tab === 0) html = '<div class="ui-empty">Carregando…</div>';
	else if (drops) {
		const { ord } = dropList(s), cards = ord.filter(isCard), rest = ord.filter(i => !isCard(i));
		const row = i => { const pend = Math.max(0, i[1] - i[2]), [o, oc] = origem(i[4]), mp = MarketPrices.price(i[0]);
			return `<tr class="${isCard(i) ? 'cardrow' : ''}"><td class="ic"><span class="islot" data-slot="${i[0]}" data-n="0"></span></td><td title="${esc(itemName(i[0]))}">${esc(itemName(i[0]))}${i[2] ? ' <span class="ui-tag ok" title="Já saíram da mochila (vendidos ou usados)">−' + fmt(i[2]) + '</span>' : ''}</td>
				<td class="r">${fmt(i[1])}</td><td class="r">${big(perH(i[1], s))}</td><td class="dim" title="${esc(i[3] ? mobName(i[3]) : '')}"><span${i[3] > 0 ? ` data-mob="${i[3]}"` : ''}>${esc(i[3] ? mobName(i[3]) : '—')}</span></td>
				<td><span class="ui-tag ${oc}">${o}</span></td><td class="r">${i[5] ? fmt(i[5]) : '—'}</td><td class="r ${pend && i[5] ? 'ui-zeny' : 'dim3'}">${pend && i[5] ? fmt(pend * i[5]) : '—'}</td><td class="r dim">${mp == null ? '…' : mp ? fmt(mp) : '—'}</td></tr>`; };
		html = `<table class="ui-table"><colgroup><col style="width:40px"><col style="width:36%"><col style="width:50px"><col style="width:66px"><col style="width:20%"><col style="width:96px"><col style="width:72px"><col style="width:84px"><col style="width:86px"></colgroup>
			<thead><tr><th></th><th>Item</th><th class="r">Qtd</th><th class="r">Por hora</th><th>De</th><th title="Só conta o que foi ganho na caça: drop, MVP, roubo e recompensa">Origem</th><th class="r" title="Venda ao NPC por unidade, com ${esc(ocText(s))}">NPC un.</th><th class="r" title="O que ainda está com você × preço do NPC">A vender</th><th class="r">Mercado un.</th></tr></thead><tbody>
			${cards.length ? `<tr class="grp"><td></td><td colspan="8">🃏 Cartas · ${cards.length}</td></tr>${cards.map(row).join('')}` : ''}
			<tr class="grp"><td></td><td colspan="8">Outros itens · ${rest.length}</td></tr>${rest.map(row).join('') || '<tr><td></td><td colspan="8" class="dim3">Nada ainda.</td></tr>'}
			<tr class="tot"><td></td><td colspan="6"><b>Total a vender no NPC</b> <span class="small">${esc(ocText(s))}</span></td><td class="r ui-zeny"><b>${fmt(dropsValue(s))}</b></td><td></td></tr></tbody></table>
			<div class="small">Só entra o que foi ganho na caça (drop, MVP, roubo, recompensa). O que sai de caixa ou álbum aberto, tirado da Kafra, comprado, trocado ou recebido pelo correio não conta. O Mercado é só referência.</div>`;
	} else {
		const list = [...(s.cs || [])].sort((a, b) => b[1] - a[1]);
		html = `<table class="ui-table"><colgroup><col style="width:40px"><col><col style="width:66px"><col style="width:66px"><col style="width:66px"><col style="width:90px"><col style="width:80px"></colgroup>
			<thead><tr><th></th><th>Item</th><th class="r">Usados</th><th class="r">Por hora</th><th class="r">Restam</th><th class="r" title="Pelo preço de compra no NPC">Custo (z)</th><th>No widget</th></tr></thead><tbody>
			${list.map(c => `<tr><td class="ic"><span class="islot" data-slot="${c[0]}" data-n="0"></span></td><td title="${esc(itemName(c[0]))}">${esc(itemName(c[0]))}</td><td class="r">${fmt(c[1])}</td><td class="r">${big(perH(c[1], s))}</td>
				<td class="r ${c[2] < 20 ? 'ui-down' : ''}">${fmt(c[2])}</td><td class="r">${fmt(c[1] * c[3])}</td><td><label class="ui-check"><input type="checkbox" data-pick="${c[0]}" ${prefs.items.includes(c[0]) ? 'checked' : ''}><i></i></label></td></tr>`).join('') || '<tr><td></td><td colspan="6" class="dim3">Nada gasto ainda.</td></tr>'}
			</tbody></table><div class="small">Tudo o que o bot gastou na sessão (poções, asas, flechas, gemas, itens de skill), inclusive o que não aparece no widget.</div>`;
	}
	// rodapé: o total (a barra de rolagem termina antes dele e não cobre a pega de redimensionar)
	const totTxt = !det && tab === 0 ? '' : drops
		? `Total a vender no NPC: <b>${fmt(dropsValue(s))}</b> z · ${esc(ocText(s))}`
		: `Gasto na sessão: <b>${fmt((s.cs || []).reduce((a, c) => a + c[1] * c[3], 0))}</b> z (preço de compra no NPC)`;
	r.querySelector('.tot-txt').innerHTML = totTxt;
	const inn = r.querySelector('.in'), top = inn.scrollTop;
	const tpl = document.createElement('template'); tpl.innerHTML = html;
	morph(inn, tpl.content);
	inn.scrollTop = top;
	inn.querySelectorAll('[data-slot]').forEach(el => { if (!el.firstChild) { const id = +el.dataset.slot; ItemSlot.fill(el, { ITID: id, IsIdentified: 1 }, { count: 0, note: () => slotNote(id) }); } });
}
report.init = function () {
	const r = this.getRoot();
	MobTooltip.delegate(r, '[data-mob]', n => +n.dataset.mob || null);
	// 1ª vez: no meio da tela; depois o WindowPlace lembra onde você deixou
	this._host.style.left = `${Math.max(0, Math.round((innerWidth - prefs.rw) / 2))}px`;
	this._host.style.top = '80px';
	this.draggable('.ui-win-title');
	let rz = null;
	r.addEventListener('click', e => { if (e.target.closest('[data-a="x"]')) this.close(); });
	r.addEventListener('change', e => { const id = +e.target.dataset.pick; if (id) { prefs.items = e.target.checked ? [...prefs.items, id] : prefs.items.filter(x => x !== id); save(); draw(); } });
	r.addEventListener('pointerdown', e => { if (e.button === 0 && e.target.closest('.rz')) { rz = { x: e.clientX, y: e.clientY, w: prefs.rw, h: prefs.rh }; e.preventDefault(); e.stopPropagation(); } });
	addEventListener('pointermove', e => {
		if (!rz) return;
		prefs.rw = Math.max(420, Math.min(innerWidth - 20, rz.w + e.clientX - rz.x));
		prefs.rh = Math.max(220, Math.min(innerHeight - 20, rz.h + e.clientY - rz.y));
		const win = r.querySelector('.rep'); win.style.width = `${prefs.rw}px`; win.style.height = `${prefs.rh}px`;
	});
	addEventListener('pointerup', () => { if (rz) { rz = null; save(); } });
	MarketPrices.onChange(() => { if (this.__active) drawReport(); });
};
report.onAppend = drawReport;
report.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };

// ---------------------------------------------------------------- indicador embaixo da barra do personagem (#672)
// À direita da barra. O EntityLife (barra de HP/SP que segue o personagem) chama __lifeBadge a cada quadro em que desenha e quando some (gancho do
// resumo_caca.py). Só o SEU personagem. Estado vem do "cs" do servidor: 0 desligado, 1 ligado, 2 pausado (você no controle), 3 caído.
const BADGE = { 0: ['off', '■', 'OFF'], 1: ['on', '●', 'AUTO'], 2: ['pause', '❚❚', 'PAUSA'], 3: ['dead', '✚', 'AUTO'] };
const BADGE_CSS = `
.rc-life-badge{position:absolute;z-index:2;pointer-events:none;overflow:hidden;
  display:inline-flex;align-items:center;gap:3px;padding:0 5px;border-radius:min(3px, var(--ui-r-max, 99px));white-space:nowrap;
  font:700 calc(var(--ui-fs) - 4px)/12px var(--ui-font);letter-spacing:.5px;color:var(--ui-on-mod);background:var(--ui-ok);
  box-shadow:0 0 0 1px color-mix(in srgb,var(--ui-bg) 70%,transparent)}
.rc-life-badge i{font-style:normal;font-size:calc(var(--ui-fs) - 6px)}
.rc-life-badge[data-k="on"]{animation:rc-badge-glow 1.6s ease-in-out infinite}
.rc-life-badge[data-k="on"] i{animation:rc-badge-dot 1.6s ease-in-out infinite}
.rc-life-badge[data-k="on"]::after{content:"";position:absolute;top:0;bottom:0;width:40%;left:-40%;
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--ui-bg) 0%,var(--ui-on-ac) 45%),transparent);
  opacity:.55;animation:rc-badge-sweep 2.2s linear infinite}
.rc-life-badge[data-k="pause"]{background:var(--ui-warn)}
.rc-life-badge[data-k="dead"]{background:var(--ui-bad)}
.rc-life-badge[data-k="off"]{background:var(--ui-bg);color:var(--ui-tx-3)}
@keyframes rc-badge-glow{50%{box-shadow:0 0 0 1px color-mix(in srgb,var(--ui-bg) 70%,transparent),0 0 6px var(--ui-ok)}}
@keyframes rc-badge-dot{50%{opacity:.3;transform:scale(.7)}}
@keyframes rc-badge-sweep{to{left:120%}}`;
let badgeEl = null, badgeKey = '';
function badgeState() {
	if (!live.on) return 0;
	if (live.cs != null) return +live.cs;
	return live.s === 'morto' ? 3 : live.s === 'suspenso-manual' ? 2 : 1;
}
/**
 * O Auto Caça do seu personagem, para quem mostra o estado fora daqui (o losango da barra de atalhos, #1760).
 * `estado()`: 0 desligado, 1 ligado, 2 pausado (você no controle), 3 caído. `onMuda(fn)` avisa a cada mudança; `alterna()` liga ou desliga, e a falha
 * aparece na tela; `pergunta()` busca o estado de quem acabou de entrar.
 */
const ouvintes = new Set();
let ultimoEstado = -1;
function avisaEstado() {
	const e = badgeState();
	if (e === ultimoEstado) return;
	ultimoEstado = e;
	for (const fn of ouvintes) fn(e);
}
export const autoCaca = {
	estado: badgeState,
	onMuda(fn) { ouvintes.add(fn); },
	async alterna() {
		try { await req(on() ? 'off' : 'on'); } catch (e) { screenToast({ title: 'Auto Caça', text: String(e?.message || 'Sem resposta do servidor.'), cls: 'warn' }); }
	},
	/** O servidor avisa cada mudança, mas não o estado de quando você entrou: pergunta uma vez por personagem. */
	async pergunta() {
		if (live.on !== undefined || !ask) return;
		try {
			const st = (await req('get'))?.st;
			if (st && live.on === undefined) { live = { ...live, on: st.on, s: st.s }; avisaEstado(); draw(); }
		} catch { /* sem resposta: o próximo mapa tenta de novo */ }
	},
};
globalThis.__lifeBadge = (life, canvas, show) => {
	if (!life || life.entity !== Session.Entity) return;
	if (!show || !prefs.badge || !canvas?.parentNode) { if (badgeEl) badgeEl.style.display = 'none'; return; }
	if (!badgeEl) {
		if (!document.getElementById('rc-life-badge-css')) {
			const st = document.createElement('style'); st.id = 'rc-life-badge-css'; st.textContent = BADGE_CSS; document.head.append(st);
		}
		badgeEl = document.createElement('div');
		badgeEl.className = 'rc-life-badge';
	}
	if (badgeEl.parentNode !== canvas.parentNode) canvas.parentNode.append(badgeEl);
	const [k, ico, txt] = BADGE[badgeState()] || BADGE[0];
	if (badgeKey !== k) { badgeKey = k; badgeEl.dataset.k = k; badgeEl.innerHTML = `<i>${ico}</i>${txt}`; }
	// à direita da barra, no meio da altura dela (embaixo fica o nome e o clã, que aparecem com o mouse em cima)
	// a barra anda por `transform` (desde a atualização do roBrowser; antes era por top e left): o selo usa o mesmo, com a distância dela no top e no left
	const t = `${(parseFloat(canvas.style.top) || 0) + Math.round((canvas.height - 12) / 2)}px`, l = `${(parseFloat(canvas.style.left) || 0) + canvas.width + 4}px`, m = canvas.style.transform;
	if (badgeEl.style.transform !== m) badgeEl.style.transform = m;
	if (badgeEl.style.top !== t) badgeEl.style.top = t;
	if (badgeEl.style.left !== l) badgeEl.style.left = l;
	if (badgeEl.style.display) badgeEl.style.display = '';
};

Hotkeys.register({ id: 'resumo.toggle', label: 'Mostrar ou esconder o Resumo da Caça', module: 'Resumo da Caça', group: 'caca', run: () => widget.toggleOpen() });
Hotkeys.register({ id: 'resumo.size', label: 'Resumo da Caça: trocar de tamanho', module: 'Resumo da Caça', group: 'caca',
	when: () => visible(), run: () => setSize(prefs.size === 'cmp' ? 'res' : prefs.size === 'res' ? 'full' : 'cmp') });

export const resumoOpcoes = UIManager.addComponent(options);
export const resumoRelatorio = UIManager.addComponent(report);
export default UIManager.addComponent(widget);
