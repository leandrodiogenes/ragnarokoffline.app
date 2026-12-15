/**
 * UI/Components/CaixasWindow/CaixasWindow.js — Esc → "Caixas e Loja" (épico 50, #706).
 *
 * Chances e regras das caixas (Arsenal, Relicário, Costume, Shadow e Caixas ARPG T1-T6) e a lista de itens de cada uma
 * (sub-janela "Itens das caixas": peso, ativo, incluir, tirar, mover, restaurar). Só GM 99 muda; os outros veem.
 * Tudo grava no banco do servidor e vale na hora (midgard_config módulo `caixas` e tabela `midgard_caixas_item`).
 * Prévia aprovada: ro-source/docs/caixas/preview.html.
 *
 * Servidor: módulo `caixas` do Midgard (caixas.hpp), ponte @caixasui:
 *   cfg | set <chave> <valor> ... | stats | sim <caixa> <job> <nível> | pool <caixa> <página>
 *   w <caixa> <peso> <ids> | on <caixa> <0|1> <ids> | add <caixa> <ids> | del <caixa> <ids> | move <caixa> <destino> <ids> | reset <caixa>
 * Chances em 0,001% (100 = 0,1%). Listas de ids com no máximo 20 por pedido (o comando vai pelo chat: 254 bytes).
 *
 * Desempenho (DESEMPENHO.md): as linhas de item são montadas uma vez por caixa e guardadas por id; filtro e busca só
 * escondem/mostram; a busca espera 150 ms; linhas com content-visibility. Nome, ícone e tipo vêm do client (ItemSlot,
 * ItemMeta), o servidor manda só id, peso e ativo.
 * Instalado por scripts/mochila/caixas.py. Doc: ro-source/CAIXAS-PROJECT.md.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';

const CMD = 'caixasui';
const SIZE = { w: 1400, h: 800 };
const STORE = 'CaixasWindow.size';

const CSS = `
:host{--ui-mod:#c9a24a}
#CaixasWindow{display:flex;flex-direction:column;position:relative;min-width:1000px;min-height:520px}
.cx-title{touch-action:none}
.cx-body{flex:1;min-height:0;display:grid;grid-template-columns:200px minmax(0,1fr);gap:var(--ui-gap);padding:var(--ui-pad)}
.cx-side{display:flex;flex-direction:column;gap:8px;min-height:0}
.ui-tabs.vert>button{display:flex;gap:6px;width:100%}
.ui-tabs.vert>button .n{margin-left:auto;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.ui-tabs.vert>button .dot{margin-left:auto;width:7px;height:7px;border-radius:50%;background:var(--ui-warn);flex:none}
.cx-side .sep{margin:6px 0 0 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em}
.cx-side .pad{margin-top:auto}
.cx-main{min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:10px;padding-right:4px}
.cx-main>*{flex:none}
.cx-cols{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:10px;align-items:start}
.stack{display:flex;flex-direction:column;gap:10px;min-width:0}
.ui-row .ctl{display:flex;gap:6px;align-items:center;flex:none}
.ui-row.wrap{flex-wrap:wrap;row-gap:6px}
.ui-row.wrap .lab{flex-basis:100%}
.ui-row.wrap .ctl{flex:1;justify-content:flex-end}
.ui-row.chg .lab>b::after{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--ui-warn);margin-left:6px;vertical-align:middle}
.ui-num input{width:62px}
.ui-num.lv input{width:42px}
.ui-num.z input{width:96px}
.lvin{width:52px;text-align:center}
.dash{color:var(--ui-tx-3)}
.odds{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap}
.odds b{color:var(--ui-tx-2);font-weight:600}
.tier td{vertical-align:middle;height:44px}
.tier .tn{font-weight:600;white-space:nowrap}
.tier td.c{text-align:center}
.tier tr.off td:not(:first-child){opacity:.45}
.w{display:flex;gap:6px;align-items:center;flex-wrap:nowrap}
.ui-card>.ui-note{margin:0 12px 12px}
.ui-note{display:block}
.tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 12px 10px}
.tools>.ui-search{flex:1;min-width:180px}
.sumbar{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;padding:8px 12px;border-top:1px solid var(--ui-line);color:var(--ui-tx-2)}
.sumbar .grow{flex:1}
.il{overflow-y:auto;border-top:1px solid var(--ui-line)}
.il .ui-table{table-layout:fixed}
.il .ui-table td{height:40px;padding-top:2px;padding-bottom:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.il tbody tr{content-visibility:auto;contain-intrinsic-size:auto 41px}
.il td.nm{width:auto}
.it{display:flex;align-items:center;gap:8px;min-width:0}
.it .islot{flex:none}
.it .name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.c-tp{width:150px}.c-lv{width:60px}.c-w{width:210px}.c-ch{width:140px}.c-on{width:62px}.c-x{width:52px}.c-ck{width:30px}.c-avg{width:120px}
td.c-x,td.c-ck{overflow:visible}
.tp{color:var(--ui-tx-2)}
tr.gone td{opacity:.45}
tr.gone .name{text-decoration:line-through}
.mk{flex:none;width:8px;height:8px;border-radius:50%}
.mk.mud{background:var(--ui-warn)}
.cx-msg{color:var(--ui-tx-3)}
.cx-msg.bad{color:var(--ui-bad)}
.cx-msg.ok{color:var(--ui-ok)}
.rz{position:absolute;z-index:5;touch-action:none}
.rz.e{top:30px;right:-3px;bottom:8px;width:7px;cursor:ew-resize}
.rz.s{left:8px;right:8px;bottom:-3px;height:7px;cursor:ns-resize}
.rz.se{right:-3px;bottom:-3px;width:14px;height:14px;cursor:nwse-resize}
.cx-items{position:absolute;inset:40px 50px;z-index:105;box-shadow:var(--ui-shadow);display:flex;flex-direction:column}
.cx-items[hidden]{display:none}
.cx-items .ix-body{flex:1;min-height:0;display:grid;grid-template-columns:210px minmax(0,1fr);gap:var(--ui-gap);padding:var(--ui-pad)}
.cx-items .ix-main{display:flex;flex-direction:column;min-height:0;min-width:0}
.cx-items .il{flex:1}
.bulk{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 12px;background:var(--ui-ac-soft);border-top:1px solid var(--ui-line)}
.bulk[hidden]{display:none}
.ui-dialog{z-index:120}
.ui-dialog[hidden]{display:none}
.ui-dialog>.box{width:min(460px,92%)}
.ui-dialog.pick>.box{width:min(760px,94%);height:min(560px,90%);display:flex;flex-direction:column}
.pick .il{flex:1;overflow-x:hidden;margin:0 14px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md)}
.pick .tools{padding:8px 14px 10px}
.pick .tools>.ui-search{flex-basis:100%}
`;

const HTML = `<div id="CaixasWindow" class="ui-win">
<div class="cx-title ui-win-title"><span class="ui-title-text">Caixas e Loja</span><span class="ui-tag warn cx-gm" style="margin-left:8px">GM</span>
	<button class="ui-titlebtn ui-x cx-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body cx-body">
	<div class="cx-side"><div class="ui-tabs vert cx-tabs"></div>
		<div class="pad"><div class="ui-note">Tudo aqui vale <b>na hora</b>, sem reiniciar o servidor.</div></div></div>
	<div class="cx-main"></div>
</div>
<div class="ui-win-foot"><span class="cx-msg">&nbsp;</span><span class="grow"></span>
	<button class="ui-btn ghost cx-reset">Restaurar padrões desta aba</button>
	<button class="ui-btn ghost cx-undo">Desfazer</button><button class="ui-btn pri cx-save">Salvar</button></div>
<div class="rz e" data-rz="e"></div><div class="rz s" data-rz="s"></div><div class="rz se" data-rz="se" title="Arraste para redimensionar · clique duplo volta ao tamanho padrão"></div>
<div class="cx-items ui-win" hidden>
	<div class="ui-win-title"><span class="ui-title-text">Itens das caixas</span><button class="ui-titlebtn ui-x ix-close" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body ix-body"><div class="ui-tabs vert ix-boxes"></div><div class="ix-main"></div></div>
</div>
<div class="ui-dialog pick" hidden><div class="box"><h3 class="pk-t">Adicionar item</h3>
	<div class="tools"><input data-ui-search class="ui-input pk-q" placeholder="Nome ou ID do item"></div>
	<div class="il pk-list"></div>
	<div class="acts"><span class="ui-muted pk-n" style="margin-right:auto"></span><button class="ui-btn pri pk-close">Pronto</button></div></div></div>
<div class="ui-dialog cx-dlg" hidden><div class="box"><h3 class="dl-t"></h3><p class="dl-p"></p><div class="acts dl-a"></div></div></div>
</div>`;

// ------------------------------------------------------------------ dados fixos
const BOXDEF = [
	...[1, 2, 3, 4, 5, 6].map(t => ({ k: `t${t}`, t: `Caixa ARPG T${t}`, g: 'ARPG' })),
	{ k: 'arsenal', t: 'Arsenal', g: 'Novas', rule: 'ars' },
	{ k: 'relicario', t: 'Relicário', g: 'Novas', rule: 'rel' },
	{ k: 'cos_comum', t: 'Costume · comum', g: 'Novas' },
	{ k: 'cos_raro', t: 'Costume · raro', g: 'Novas' },
	{ k: 'shadow', t: 'Caixa de Shadow', g: 'Novas' },
];
const BOX = Object.fromEntries(BOXDEF.map(b => [b.k, b]));
const CLASSES = [['Sky Emperor', 4302], ['Dragon Knight', 4252], ['Imperial Guard', 4258], ['Arch Mage', 4255], ['Elemental Master', 4261],
	['Meister', 4253], ['Biolo', 4259], ['Cardinal', 4256], ['Inquisitor', 4262], ['Windhawk', 4257], ['Troubadour', 4263], ['Trouvere', 4264],
	['Shadow Cross', 4254], ['Abyss Chaser', 4260], ['Soul Ascetic', 4303], ['Shinkiro', 4304], ['Shiranui', 4305], ['Night Watch', 4306],
	['Hyper Novice', 4307], ['Spirit Handler', 4308]];
const TABS = [
	{ id: 'geral', t: 'Visão geral' },
	{ sep: 'Caixas' },
	{ id: 'arpg', t: 'Caixas ARPG (T1-T6)', keys: k => k === 'arpg' || /^t\d_/.test(k) || ['semcos', 'semshadow', 'cosafixo'].includes(k) },
	{ id: 'arsenal', t: 'Arsenal', box: 'arsenal', keys: k => k.startsWith('ars_') },
	{ id: 'relicario', t: 'Relicário', box: 'relicario', keys: k => k.startsWith('rel_') },
	{ id: 'costume', t: 'Caixa de Costume', box: 'cos_comum', keys: k => k.startsWith('cos_') },
	{ id: 'shadow', t: 'Caixa de Shadow', box: 'shadow', keys: k => k.startsWith('sha_') },
	{ sep: 'Loja' },
	{ id: 'loja', t: 'Loja de cash', keys: k => k.startsWith('loja_') || k.startsWith('gacha_') },
];
// Padrão (d) e limites (lo/hi) de cada chave vêm do servidor no `cfg` (KEYS em caixas.cpp): uma tabela só.
let DEF = {}, LO = {}, HI = {};
const RATE = k => /_rate$|^t\d_[rs]$/.test(k);  // chaves de chance (0,001% no servidor, % na tela)

// ------------------------------------------------------------------ estado
const win = new GUIComponent('CaixasWindow', CSS);
win.render = () => HTML;
win.needFocus = true;

let ask = null;
let gm = false;
let saved = {};   // config gravada (valores do servidor)
let cur = {};     // config na tela
let stats = {};   // {caixa: [itens, ativos]}
let tab = 'geral';
const pools = new Map();   // caixa -> [[id, peso, ativo], ...]
const SIM = { arsenal: { cls: 0, lv: 0, q: '' }, relicario: { cls: 0, lv: 0, q: '' } };
let simRows = [];
let busy = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (n, d = 0) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
const pct = n => n >= 1 ? fmt(n, 2) + '%' : n >= 0.01 ? fmt(n, 3) + '%' : fmt(n, 4) + '%';
const umEm = p => p > 0 ? '1 a cada ' + fmt(Math.round(100 / p)) : 'nunca';
const coll = new Intl.Collator('pt-BR');
const name = id => itemName?.(id) || DB.getItemInfo(id)?.identifiedDisplayName || `#${id}`;
const tipo = id => ItemMeta.typeText(id) || '';
const lvl = id => ItemMeta.requiredBase(id) || 0;

function msg(text, kind = '') {
	const el = $('.cx-msg');
	if (!el) return;
	el.textContent = text || ' ';
	el.className = `cx-msg ${kind}`;
}

async function call(line, timeout = 8000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = await ask(CMD, line, timeout);
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar), body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body ? JSON.parse(body) : {};
}

// valor da tela: chance em %, resto como está
const shown = k => RATE(k) ? cur[k] / 1000 : cur[k];
const changed = k => cur[k] !== saved[k];
const tabKeys = t => Object.keys(cur).filter(t.keys || (() => false));
const tabChanged = t => tabKeys(t).some(changed);

// ------------------------------------------------------------------ controles
const num = (k, { suf = '', step = 1, cls = '' } = {}) =>
	`<span class="ui-num ${cls}" data-k="${k}" data-step="${step}"><button data-d="-1"${gm ? '' : ' disabled'}>−</button><input value="${fmt(shown(k), 3)}"${gm ? '' : ' disabled'}>${suf ? `<span class="suf">${suf}</span>` : ''}<button data-d="1"${gm ? '' : ' disabled'}>+</button></span>`;
const sw = k => `<label class="ui-switch"><input type="checkbox" data-k="${k}" ${cur[k] ? 'checked' : ''}${gm ? '' : ' disabled'}><i></i></label>`;
const row = (keys, title, help, ctl, cls = '') => `<div class="ui-row ${cls} ${[].concat(keys).some(changed) ? 'chg' : ''}"><div class="lab"><b>${title}</b>${help ? `<small>${help}</small>` : ''}</div><div class="ctl">${ctl}</div></div>`;
const padTxt = k => k in DEF ? `padrão ${fmt(RATE(k) ? DEF[k] / 1000 : DEF[k], 3)}${RATE(k) ? '%' : ''}` : '';
const gerir = (k, n) => `<button class="ui-btn sm" data-open-box="${k}">Itens da caixa${n != null ? ` (${n})` : ''}</button>`;
const search = (attr, ph, val = '') => `<input data-ui-search class="ui-input" ${attr} value="${esc(val)}" placeholder="${ph}">`;
const nOn = k => stats[k]?.[1] ?? '…';

// ------------------------------------------------------------------ abas
function tabs() {
	$('.cx-tabs').innerHTML = TABS.map(x => x.sep ? `<div class="sep">${x.sep}</div>` :
		`<button class="${x.id === tab ? 'on' : ''}" data-tab="${x.id}">${x.t}${x.keys && tabChanged(x) ? '<i class="dot" title="Mudado, falta salvar"></i>'
			: x.box ? `<span class="n">${x.box === 'cos_comum' ? (stats.cos_comum?.[1] ?? 0) + (stats.cos_raro?.[1] ?? 0) : nOn(x.box)}</span>` : ''}</button>`).join('');
	const n = TABS.filter(x => x.keys && tabChanged(x)).length;
	const save = $('.cx-save'), undo = $('.cx-undo');
	save.disabled = !gm || busy || !n;
	undo.disabled = busy || !n;
	$('.cx-reset').style.visibility = !gm || !TABS.find(x => x.id === tab)?.keys ? 'hidden' : '';
	$('.cx-gm').hidden = !gm;
}

function geral() {
	const linhas = [1, 2, 3, 4, 5, 6].map(t => [`Caixa ARPG T${t}`, cur[`t${t}_on`] && cur.arpg, cur[`t${t}_r`], `monstro nv. ${cur[`t${t}_a`]}-${cur[`t${t}_b`]}`, 'arpg'])
		.concat([1, 2, 3, 4, 5].map(t => [`Caixa ARPG T${t} (2ª faixa)`, cur[`t${t}_on`] && cur.arpg, cur[`t${t}_s`], `monstro nv. ${cur[`t${t}_c`]}-${cur[`t${t}_d`]}`, 'arpg']))
		.concat([['Arsenal', cur.ars_on, cur.ars_rate, `monstro nv. ${cur.ars_mob}+`, 'arsenal'], ['Relicário', cur.rel_on, cur.rel_rate, `monstro nv. ${cur.rel_mob}+`, 'relicario'],
			['Caixa de Costume', cur.cos_on, cur.cos_rate, `monstro nv. ${cur.cos_mob}+`, 'costume'], ['Caixa de Shadow', cur.sha_on, cur.sha_rate, `monstro nv. ${cur.sha_mob}+`, 'shadow']]);
	return `<div class="ui-card"><div class="ui-sec">Chance por abate de todas as caixas<span class="grow"></span><span class="n">clique numa linha para editar</span></div>
	<table class="ui-table"><thead><tr><th>Caixa</th><th>Quem dropa</th><th class="r">Chance</th><th class="r">Em média</th></tr></thead><tbody>
	${linhas.map(l => `<tr data-go="${l[4]}" style="cursor:pointer"><td><b>${l[0]}</b></td><td>${l[3]}</td><td class="r">${l[1] ? pct(l[2] / 1000) : '—'}</td>
		<td class="r odds">${l[1] ? umEm(l[2] / 1000) + ' abates' : `<span class="ui-tag">${l[4] === 'arpg' && !cur.arpg ? 'pelo mod' : 'desligada'}</span>`}</td></tr>`).join('')}
	</tbody></table></div>
	<div class="ui-note">As taxas de drop do servidor <b>não</b> multiplicam estas chances: cada caixa é sorteada à parte no abate.</div>`;
}

function arpg() {
	const lv = k => `<input class="ui-input lvin" data-k="${k}" value="${cur[k]}"${gm ? '' : ' disabled'}>`;
	const ch = k => `<span class="w" title="${padTxt(k)}">${num(k, { suf: '%', step: 100 })}<span class="odds" style="min-width:78px">${umEm(cur[k] / 1000)}</span></span>`;
	return `${cur.arpg ? '' : `<div class="ui-note warn">As Caixas ARPG ainda caem pelo mod (a versão nativa vem na fase 3 do épico 50). Os números e as listas daqui valem quando ela for ligada.</div>`}
	<div class="ui-card"><div class="ui-sec">Chance por tier<span class="grow"></span><span class="n">passe o mouse na chance para ver o padrão</span></div>
	<table class="ui-table tier"><thead><tr><th>Tier</th><th class="c">Ligada</th><th>Faixa principal</th><th>Chance</th><th>Faixa secundária</th><th>Chance</th><th class="r">Itens</th></tr></thead><tbody>
	${[1, 2, 3, 4, 5, 6].map(t => `<tr class="${cur[`t${t}_on`] ? '' : 'off'}"><td class="tn">T${t}</td><td class="c">${sw(`t${t}_on`)}</td>
		<td><span class="w">${lv(`t${t}_a`)}<span class="dash">a</span>${lv(`t${t}_b`)}</span></td><td>${ch(`t${t}_r`)}</td>
		<td>${t < 6 ? `<span class="w">${lv(`t${t}_c`)}<span class="dash">a</span>${lv(`t${t}_d`)}</span>` : '<span class="ui-dim">—</span>'}</td>
		<td>${t < 6 ? ch(`t${t}_s`) : '<span class="ui-dim">—</span>'}</td><td class="r">${gerir(`t${t}`, nOn(`t${t}`))}</td></tr>`).join('')}
	</tbody></table></div>
	<div class="ui-card"><div class="ui-sec">Conteúdo</div>
	${row('semcos', 'Tirar os costumes sem bônus', 'Os costumes da lista "Costume · comum" não saem das Caixas ARPG (vão para a Caixa de Costume).', sw('semcos'))}
	${row('cosafixo', 'Afixos em costume', cur.cosafixo ? 'Costume sai com afixos.' : 'Costume sai <b>sem afixos</b>, de qualquer caixa.', sw('cosafixo'))}
	${row('semshadow', 'Tirar as shadows', 'As shadows não saem das Caixas ARPG (vão para a Caixa de Shadow).', sw('semshadow'))}
	${row('arpg', 'Caixas ARPG nativas', cur.arpg ? 'As Caixas ARPG caem por aqui.' : 'Desligado: ainda caem pelo mod. Ligue só depois de desligar o mod (fase 3).', sw('arpg'))}</div>`;
}

function caixaEq(box) {
	const p = BOX[box].rule, s = SIM[box], nomeCx = BOX[box].t;
	return `<div class="cx-cols"><div class="stack">
	<div class="ui-card"><div class="ui-sec">Drop</div>
	${row(`${p}_on`, `${nomeCx} ligado`, box === 'arsenal' ? 'Sai só arma que a classe de quem abre usa.' : 'Sai só o que a classe de quem abre equipa.', sw(`${p}_on`))}
	${row(`${p}_rate`, 'Chance por abate', `${umEm(cur[`${p}_rate`] / 1000)} abates · ${padTxt(`${p}_rate`)}`, num(`${p}_rate`, { suf: '%', step: 10 }))}
	${row(`${p}_mob`, 'Nível mínimo do monstro', 'Monstros abaixo disso não dropam.', num(`${p}_mob`))}</div>
	<div class="ui-card"><div class="ui-sec">Sorteio</div>
	${row(`${p}_abaixo`, 'Níveis abaixo do personagem', `Só itens de nível base − ${cur[`${p}_abaixo`]} até o nível base.`, num(`${p}_abaixo`))}
	${row(`${p}_w0`, 'Peso: item comum', `nível do item abaixo de ${cur[`${p}_l1`]}`, num(`${p}_w0`, { step: 50 }))}
	${row([`${p}_l1`, `${p}_w1`], 'Peso: item alto', `a partir do nível ${num(`${p}_l1`, { cls: 'lv' })}`, num(`${p}_w1`, { step: 50 }))}
	${row([`${p}_l2`, `${p}_w2`], 'Peso: item topo', `a partir do nível ${num(`${p}_l2`, { cls: 'lv' })}`, num(`${p}_w2`, { step: 50 }))}
	${row(`${p}_afixo`, 'Afixos como a T6', 'Mesmo sorteio da Caixa ARPG T6 (redução de nível, indestrutível).', sw(`${p}_afixo`))}
	<div class="ui-row"><div class="lab"><b>Itens e peso de cada um</b><small>O peso acima é a regra; em "Itens da caixa" um item pode ter peso próprio, ser desativado, incluído ou tirado.</small></div><div class="ctl">${gerir(box, nOn(box))}</div></div></div>
	</div>
	<div class="ui-card"><div class="ui-sec">Simular quem abre<span class="grow"></span><span class="n">pelo servidor, com o sorteio de verdade</span></div>
	<div class="tools">
		<span class="ui-select"><select class="sim-cls" data-box="${box}">${CLASSES.map((x, i) => `<option value="${i}" ${i === s.cls ? 'selected' : ''}>${x[0]}</option>`).join('')}</select></span>
		<label class="ui-range">Nível <input type="range" min="1" max="275" value="${s.lv}" class="sim-lv" data-box="${box}"><output>${s.lv}</output></label>
		${search(`data-simq="${box}"`, 'Buscar nome ou ID', s.q)}
	</div>
	<div class="il sim-list" style="max-height:470px"></div>
	<div class="sumbar sim-sum"></div></div></div>`;
}

function costume() {
	return `<div class="cx-cols"><div class="stack">
	<div class="ui-card"><div class="ui-sec">Drop</div>
	${row('cos_on', 'Caixa de Costume ligada', 'Só visual: nenhum destes dá atributo.', sw('cos_on'))}
	${row('cos_rate', 'Chance por abate', `${umEm(cur.cos_rate / 1000)} abates · ${padTxt('cos_rate')}`, num('cos_rate', { suf: '%', step: 10 }))}
	${row('cos_mob', 'Nível mínimo do monstro', '', num('cos_mob'))}</div>
	<div class="ui-card"><div class="ui-sec">Sorteio</div>
	${row('cos_raro', 'Chance de sair do grupo raro', `Comum ${fmt(100 - cur.cos_raro)}% · raro ${fmt(cur.cos_raro)}%`, num('cos_raro', { suf: '%' }))}
	${row('cos_modo', 'Formato', cur.cos_modo ? 'Duas caixas: Costume (só comum) e Costume Rara, que cai com a chance da comum × % do raro.' : 'Uma caixa só: o sorteio escolhe o grupo.',
		`<div class="ui-seg">${[[0, 'Uma caixa'], [1, 'Duas caixas']].map(([v, t]) => `<button class="${cur.cos_modo === v ? 'on' : ''}" data-set="cos_modo" data-v="${v}"${gm ? '' : ' disabled'}>${t}</button>`).join('')}</div>`)}
	</div></div>
	<div class="stack">
	<div class="ui-card"><div class="ui-sec">Comum · ${nOn('cos_comum')}<span class="grow"></span>${gerir('cos_comum')}</div><div class="il cos-list" data-box="cos_comum" style="max-height:260px"></div></div>
	<div class="ui-card"><div class="ui-sec">Raro · ${nOn('cos_raro')}<span class="grow"></span>${gerir('cos_raro')}</div><div class="il cos-list" data-box="cos_raro" style="max-height:260px"></div></div>
	</div></div>`;
}

function shadow() {
	return `<div class="cx-cols"><div class="stack">
	<div class="ui-card"><div class="ui-sec">Drop</div>
	${row('sha_on', 'Caixa de Shadow ligada', 'Equipamento shadow, separado das caixas de equipamento.', sw('sha_on'))}
	${row('sha_afixo', 'Afixos em shadow', cur.sha_afixo ? 'Shadow sai com afixos (os da T6; das Caixas ARPG, os do tier).' : 'Shadow sai <b>sem afixos</b>, de qualquer caixa.', sw('sha_afixo'))}
	${row('sha_rate', 'Chance por abate', `${umEm(cur.sha_rate / 1000)} abates · ${padTxt('sha_rate')}`, num('sha_rate', { suf: '%', step: 10 }))}
	${row('sha_mob', 'Nível mínimo do monstro', '', num('sha_mob'))}
	<div class="ui-row"><div class="lab"><b>Itens e peso de cada um</b><small>Shadows das Caixas ARPG, da loja de cash e as sem origem.</small></div><div class="ctl">${gerir('shadow', nOn('shadow'))}</div></div></div>
	</div>
	<div class="ui-card"><div class="ui-sec">Itens ativos · ${nOn('shadow')}</div><div class="il cos-list" data-box="shadow" style="max-height:560px"></div></div></div>`;
}

// ------------------------------------------------------------------ Loja de cash (fase 4)
const ABAS = ['New', 'Hot (Popular)', 'Limited', 'Rental', 'Permanent', 'Scrolls', 'Consumables', 'Other'];
const MOT = ['', 'vai para caixa nova', 'já vem no ARPG', 'pacote com equipamento'];
const shop = new Map();   // aba -> [[id, preço, estado, motivo, incluído, à venda], ...]
let sstats = [], aba = 1, filtro = 'todos', lq = '', shopSeq = 0;
const shopRows = new Map();   // `${aba}:${id}` -> <tr> (montada uma vez; textos trocados)

function loja() {
	const tot = sstats.reduce((t, x) => t + x[0], 0), on = sstats.reduce((t, x) => t + x[1], 0);
	return `<div class="ui-card"><div class="ui-sec">Itens da loja<span class="grow"></span><span class="n">${fmt(tot)} itens · ${fmt(tot - on)} fora · ${fmt(on)} à venda</span></div>
	${row('loja_tirar', 'Tirar da loja o que vem nas caixas', 'Equipamento, costumes, shadows e os pacotes com equipamento/costume (inclusive o que já vem no ARPG). Um item por vez: "Manter" ou "Tirar". Grava ao Salvar.', sw('loja_tirar'))}
	<div class="tools" style="padding-top:10px"><div class="ui-seg">${ABAS.map((t, i) => `<button class="${i === aba ? 'on' : ''}" data-aba="${i}">${t} <span class="ui-dim">${sstats[i] ? sstats[i][1] + '/' + sstats[i][0] : ''}</span></button>`).join('')}</div></div>
	<div class="tools">
		<div class="ui-seg">${[['todos', 'Todos'], ['ficam', 'À venda'], ['saem', 'Fora'], ['mao', 'Mudados à mão']].map(([k, t]) => `<button class="${filtro === k ? 'on' : ''}" data-filtro="${k}">${t}</button>`).join('')}</div>
		${search('data-lq', 'Buscar nesta aba', lq)}
		<button class="ui-btn sm" data-add-shop${gm ? '' : ' disabled'}>+ Adicionar item à aba</button>
		<button class="ui-btn sm ghost" data-shop-reset${gm ? '' : ' disabled'}>Restaurar esta aba</button>
	</div>
	<div class="il shop-list" style="max-height:380px"></div>
	<div class="sumbar shop-sum"></div></div>
	<div class="cx-cols" style="grid-template-columns:repeat(3,minmax(0,1fr))">
	<div class="ui-card"><div class="ui-sec">Pontos de cash</div>
	${row(['loja_ini_on', 'loja_ini'], 'Pontos iniciais da conta', 'Uma vez por conta.', sw('loja_ini_on') + num('loja_ini', { step: 50, cls: 'sm' }))}
	${row(['loja_tempo_on', 'loja_tempo_min', 'loja_tempo_pts'], 'Por tempo jogado', `${cur.loja_tempo_pts} pontos a cada ${num('loja_tempo_min', { cls: 'lv' })} min`, sw('loja_tempo_on') + num('loja_tempo_pts', { cls: 'sm' }))}
	${row(['loja_abate_on', 'loja_abate_n', 'loja_abate_pts'], 'Por abates', `${cur.loja_abate_pts} pontos a cada ${num('loja_abate_n', { step: 10, cls: 'lv' })} abates`, sw('loja_abate_on') + num('loja_abate_pts', { cls: 'sm' }))}
	${row('loja_teto', 'Teto por dia', cur.loja_teto ? `no máximo ${fmt(cur.loja_teto)} pontos por dia` : '0 = sem teto', num('loja_teto', { step: 50, cls: 'sm' }))}
	${row('loja_aviso', 'Avisar quando ganhar pontos', 'Mensagem no chat.', sw('loja_aviso'))}</div>
	<div class="ui-card"><div class="ui-sec">Vendedor de pontos (Prontera)</div>
	${[1, 2, 3].map(i => row([`loja_p${i}`, `loja_z${i}`], `Pacote ${i}`, cur[`loja_p${i}`] ? `${fmt(Math.round(cur[`loja_z${i}`] / cur[`loja_p${i}`]))} zeny por ponto` : 'desligado (0 pontos)', num(`loja_p${i}`, { suf: 'pts', step: 5, cls: 'sm' }) + num(`loja_z${i}`, { suf: 'z', step: 10000, cls: 'z' }), 'wrap')).join('')}</div>
	<div class="ui-card"><div class="ui-sec">Gacha</div>
	${row('gacha_zeny', 'Custo em zeny', '', num('gacha_zeny', { suf: 'z', step: 10000, cls: 'z' }))}
	${row('gacha_pts', 'Custo em pontos', '', num('gacha_pts', { suf: 'pts', cls: 'sm' }))}
	${row('gacha_cupom', 'Custo em cupons Kachua', '', num('gacha_cupom', { cls: 'sm' }))}
	<div class="ui-note warn">A Gacha sorteia o que está à venda agora (barato sai mais): o que sai da loja sai dela também.</div></div>
	</div>
	<div class="ui-note">A loja de quem está online é atualizada na próxima vez que o client pedir a lista; se continuar antiga, relogue.</div>`;
}

async function loadShop(t, force = false) {
	if (!force && shop.has(t)) return shop.get(t);
	let rows = [], page = 0, pages = 1;
	while (page < pages) {
		const r = await call(`shop ${t} ${page}`, 15000);
		rows = rows.concat(r.it);
		pages = r.pages;
		page++;
	}
	shop.set(t, rows);
	return rows;
}

/** Lista da aba: tabela montada uma vez por aba (linhas guardadas por item, células na própria linha); busca e filtro só
 *  escondem/mostram, e a rolagem fica (DESEMPENHO.md, UI-PADROES "Conteúdo que chega depois"). */
const shopTables = new Map();   // aba -> <table>
async function drawShop(keep = []) {
	const list = $('.shop-list');
	if (!list) return;
	const seq = ++shopSeq, t = aba;
	if (!shop.has(t)) list.innerHTML = '<div class="ui-empty" style="padding:16px;text-align:center"><span class="ui-spinner"></span></div>';
	let rows;
	try { rows = await loadShop(t); } catch (e) { if (seq === shopSeq) list.innerHTML = `<div class="ui-empty">${esc(e.message)}</div>`; return; }
	if (seq !== shopSeq || t !== aba || !$('.shop-list')) return;
	const box = $('.shop-list'), y = keep.find(k => k[0] === 'shop')?.[2] ?? box.scrollTop;
	let table = shopTables.get(t);
	if (!table) {
		table = document.createElement('table');
		table.className = 'ui-table';
		table.innerHTML = '<thead><tr><th>Item</th><th class="c-tp">Tipo</th><th class="r c-w">Preço</th><th class="c-w">Situação</th><th class="r c-avg"></th></tr></thead><tbody></tbody>';
		shopTables.set(t, table);
	}
	const tb = table.tBodies[0], want = [];
	for (const r of rows) {
		const [id, price, state, why, added, sold] = r;
		const key = `${t}:${id}`;
		let tr = shopRows.get(key);
		if (!tr) {
			tr = document.createElement('tr');
			tr.dataset.id = id;
			tr.innerHTML = `<td class="nm"></td><td class="c-tp tp"></td><td class="r c-w"><span class="w" style="justify-content:flex-end"><input class="ui-input" data-price style="width:80px;text-align:right"${gm ? '' : ' disabled'}><span class="ui-muted">pts</span></span></td><td class="c-w"></td><td class="r c-avg"></td>`;
			tr.children[0].append(itemCell(id));
			tr.children[1].textContent = tipo(id);
			tr._c = { price: tr.querySelector('[data-price]'), sit: tr.children[3], act: tr.children[4], find: `${id} ${name(id).toLowerCase()}` };
			shopRows.set(key, tr);
		}
		tr._r = r;
		const c = tr._c;
		tr.classList.toggle('gone', !sold);
		if (document.activeElement !== c.price && c.price.value !== String(price)) c.price.value = price;
		const sit = added ? 'inc' : !sold ? `fora${state}${why}` : state === 1 && why ? 'mant' : 'ok';
		if (c.sitKey !== sit) {
			c.sitKey = sit;
			c.sit.innerHTML = added ? '<span class="ui-tag ok">incluído</span>' : !sold ? `<span class="ui-tag warn">fora · ${state === 2 ? 'tirado à mão' : MOT[why] || 'sem item ou preço'}</span>` : state === 1 && why ? '<span class="ui-tag info">mantido à mão</span>' : '<span class="ui-muted">à venda</span>';
			c.act.innerHTML = !gm ? '' : added ? '<button class="ui-btn sm ghost" data-sdel>Tirar</button>' : sold ? '<button class="ui-btn sm ghost" data-sout>Tirar</button>' : '<button class="ui-btn sm ghost" data-skeep>Manter</button>';
		}
		want.push(tr);
	}
	// só mexe na ordem se a lista mudou (itens incluídos ou tirados)
	if (tb.children.length !== want.length || want.some((tr, i) => tb.children[i] !== tr)) tb.replaceChildren(...want);
	filterShop();
	if (box.firstElementChild !== table) box.replaceChildren(table);
	box.scrollTop = y;
}

/** Busca e filtro: só esconde/mostra (sem recriar linhas). */
function filterShop() {
	const table = shopTables.get(aba), sum = $('.shop-sum');
	if (!table || !sum) return;
	const q = lq.trim().toLowerCase();
	let shown = 0, sold = 0, n = 0;
	for (const tr of table.tBodies[0].children) {
		const [, , state, , added, isSold] = tr._r;
		n++;
		if (isSold) sold++;
		const vis = (!q || tr._c.find.includes(q)) && (filtro === 'todos' || (filtro === 'ficam' && isSold) || (filtro === 'saem' && !isSold) || (filtro === 'mao' && (state || added)));
		const d = vis ? '' : 'none';
		if (tr.style.display !== d) tr.style.display = d;
		if (vis) shown++;
	}
	sum.innerHTML = `<span><b>${sold}</b> à venda de ${n}${shown !== n ? ` · mostrando ${shown}` : ''}</span><span class="grow"></span><span class="ui-muted">Mudanças de item gravam na hora.</span>`;
}

async function shopEdit(verb, ids, ...args) {
	if (!gm) return;
	try {
		let n = 0;
		if (verb === 'sreset') n = (await call(`sreset ${aba}`)).n;
		else for (let i = 0; i < ids.length; i += 20) n += (await call(`${verb} ${aba} ${args.length ? args.join(' ') + ' ' : ''}${ids.slice(i, i + 20).join(',')}`)).n;
		if (verb === 'sreset') { for (const key of [...shopRows.keys()]) if (key.startsWith(`${aba}:`)) shopRows.delete(key); shopTables.delete(aba); }
		await loadShop(aba, true);
		sstats = await call('sstats');
		msg(`Gravado (${n} ${n === 1 ? 'item' : 'itens'}).`, 'ok');
	} catch (e) { msg(e.message || String(e), 'bad'); }
	if (tab === 'loja') draw();
}

const VIEWS = { geral, arpg, arsenal: () => caixaEq('arsenal'), relicario: () => caixaEq('relicario'), costume, shadow, loja };

function draw() {
	const m = $('.cx-main');
	if (!m) return;
	const y = m.scrollTop;
	// listas montadas uma vez (DESEMPENHO.md): saem antes do innerHTML e voltam para o mesmo lugar, com a rolagem
	const keep = [...m.querySelectorAll('.cos-list, .sim-list, .shop-list')].map(el => [el.classList.contains('shop-list') ? 'shop' : el.dataset.box || 'sim', el.firstElementChild, el.scrollTop]);
	m.innerHTML = VIEWS[tab]();
	globalThis.__uiTheme?.searchAll?.(m);
	tabs();
	for (const el of m.querySelectorAll('.cos-list')) fillReadList(el, el.dataset.box, keep);
	if (tab === 'arsenal' || tab === 'relicario') simulate(tab, keep);
	if (tab === 'loja') drawShop(keep);
	m.scrollTop = y;
}

// ------------------------------------------------------------------ listas de item (linhas guardadas por id)
function itemCell(id) {
	const wrap = document.createElement('span');
	wrap.className = 'it';
	// Tooltip do jogo no ícone e no nome (a célula inteira); o ItemSlot só desenha e abre o detalhe no clique direito.
	wrap.append(ItemSlot.create(id, { count: 0, tooltip: false }));
	ItemTooltip.attach(wrap, id);
	const n = document.createElement('span');
	n.className = 'name';
	n.textContent = name(id);
	wrap.append(n);
	return wrap;
}

async function pool(box, force = false) {
	if (!force && pools.has(box)) return pools.get(box);
	let rows = [], page = 0, pages = 1;
	while (page < pages) {
		const r = await call(`pool ${box} ${page}`, 15000);
		rows = rows.concat(r.it);
		pages = r.pages;
		page++;
	}
	pools.set(box, rows);
	readLists.delete(box);
	return rows;
}

function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

/** Lista só de leitura (Costume, Shadow): itens ativos com a chance de cada um. A tabela é montada uma vez por lista
 *  (refeita só quando a lista da caixa muda) e a chance é só texto trocado. */
const readLists = new Map();   // caixa -> { table, cells: [[linha, td da chance]] }
async function fillReadList(el, box, keep = []) {
	let cached = readLists.get(box);
	if (!cached) {
		el.innerHTML = '<div class="ui-empty" style="padding:16px;text-align:center"><span class="ui-spinner"></span></div>';
		let rows;
		try { rows = (await pool(box)).filter(r => r[2]); } catch (e) { el.innerHTML = `<div class="ui-empty">${esc(e.message)}</div>`; return; }
		const table = document.createElement('table');
		table.className = 'ui-table';
		table.innerHTML = '<thead><tr><th>Item</th><th class="c-ch r">Chance na caixa</th></tr></thead>';
		const tb = document.createElement('tbody'), cells = [];
		rows.sort((a, b) => coll.compare(name(a[0]), name(b[0])));
		for (const r of rows) {
			const tr = document.createElement('tr');
			const a = document.createElement('td');
			a.className = 'nm';
			a.append(itemCell(r[0]));
			const c = document.createElement('td');
			c.className = 'r c-ch';
			tr.append(a, c);
			tb.append(tr);
			cells.push([r, c]);
		}
		table.append(tb);
		cached = { table, cells };
		readLists.set(box, cached);
	}
	const rows = cached.cells.map(x => x[0]);
	const total = rows.reduce((t, r) => t + Math.max(0, r[1]), 0);
	const share = box === 'cos_comum' ? (cur.cos_modo ? 1 : (100 - cur.cos_raro) / 100) : box === 'cos_raro' ? (cur.cos_modo ? 1 : cur.cos_raro / 100) : 1;
	for (const [r, c] of cached.cells) setText(c, total ? pct(r[1] / total * 100 * share) : '—');
	if (el.firstElementChild !== cached.table) el.replaceChildren(cached.table);
	const old = keep.find(k => k[0] === box);
	if (old) el.scrollTop = old[2];
}

// Simulador: pergunta ao servidor só quando classe ou nível mudam (ou depois de Salvar); a resposta velha é ignorada.
let simTimer = 0, simSeq = 0, simKey = '';
const simCache = new Map();   // id -> <tr> (montada uma vez; a busca só esconde/mostra)
function simulate(box, keep = [], force = false) {
	const s = SIM[box], key = `${box}:${s.cls}:${s.lv}`;
	if (!force && key === simKey) { drawSim(box, keep); return; }
	clearTimeout(simTimer);
	simTimer = setTimeout(async () => {
		const seq = ++simSeq, list = $('.sim-list');
		if (!list) return;
		list.innerHTML = '<div class="ui-empty" style="padding:16px;text-align:center"><span class="ui-spinner"></span></div>';
		let r;
		try { r = await call(`sim ${box} ${CLASSES[s.cls][1]} ${s.lv}`); } catch (e) { if (seq === simSeq) list.innerHTML = `<div class="ui-empty">${esc(e.message)}</div>`; return; }
		if (seq !== simSeq || tab !== box) return;
		simRows = r.it;
		simKey = key;
		simTable = null;
		drawSim(box);
	}, 150);
}

let simTable = null;
function drawSim(box, keep = []) {
	const list = $('.sim-list'), sum = $('.sim-sum');
	if (!list) return;
	const s = SIM[box], q = s.q.trim().toLowerCase();
	if (!simRows.length) {
		list.innerHTML = `<div class="ui-empty" style="padding:30px;text-align:center">Nenhum item para ${CLASSES[s.cls][0]} no nível ${s.lv} (com os valores salvos).<br><span class="ui-muted">A caixa abriria e voltaria para a mochila.</span></div>`;
		sum.textContent = '';
		return;
	}
	const total = simRows.reduce((t, r) => t + r[1], 0);
	if (!simTable) {
		simTable = document.createElement('table');
		simTable.className = 'ui-table';
		simTable.innerHTML = '<thead><tr><th>Item</th><th class="c-tp">Tipo</th><th class="r c-lv">Nível</th><th class="r c-lv">Peso</th><th class="r c-ch">Chance na caixa</th><th class="r c-avg">Em média</th></tr></thead>';
		const tb = document.createElement('tbody');
		const sorted = simRows.slice().sort((a, b) => lvl(b[0]) - lvl(a[0]) || coll.compare(name(a[0]), name(b[0])));
		for (const [id, w] of sorted) {
			let tr = simCache.get(id);
			if (!tr) {
				tr = document.createElement('tr');
				tr.innerHTML = '<td class="nm"></td><td class="c-tp tp"></td><td class="r c-lv"></td><td class="r c-lv"></td><td class="r c-ch"></td><td class="r c-avg odds"></td>';
				tr.children[0].append(itemCell(id));
				tr.children[1].textContent = tipo(id);
				tr.children[2].textContent = lvl(id);
				tr._find = `${id} ${name(id).toLowerCase()}`;
				simCache.set(id, tr);
			}
			const ch = w / total * 100;
			setText(tr.children[3], fmt(w));
			setText(tr.children[4], pct(ch));
			setText(tr.children[5], `1 em ${fmt(Math.round(100 / ch))} caixas`);
			tb.append(tr);
		}
		simTable.append(tb);
	}
	let shown = 0;
	for (const tr of simTable.tBodies[0].rows) {
		const vis = !q || tr._find.includes(q);
		const want = vis ? '' : 'none';
		if (tr.style.display !== want) tr.style.display = want;
		if (vis) shown++;
	}
	if (list.firstElementChild !== simTable) list.replaceChildren(simTable);
	const old = keep.find(k => k[0] === 'sim');
	if (old) list.scrollTop = old[2];
	const top = Math.min(...simRows.map(r => r[1])) / total;
	const rate = cur[`${BOX[box].rule}_rate`] / 1000;
	sum.innerHTML = `<span><b>${simRows.length}</b> itens possíveis${shown !== simRows.length ? ` · mostrando ${shown}` : ''} · com os valores salvos</span><span class="grow"></span>
		<span class="odds">Cada item mais raro: <b>${pct(top * 100)}</b> por caixa · com ${pct(rate)} por abate: <b>${umEm(rate * top)}</b> abates</span>`;
}

// ------------------------------------------------------------------ sub-janela: itens das caixas
let bx = 't6', bq = '', bsel = new Set();
const rowCache = new Map();   // `${caixa}:${id}` -> <tr>
let ixTimer = 0, boxSeq = 0;

function openBox(k) {
	bx = k; bq = ''; bsel.clear();
	$('.cx-items').hidden = false;
	drawBoxSide();
	drawBox();
}

function drawBoxSide() {
	let g = '';
	$('.ix-boxes').innerHTML = BOXDEF.map(b => {
		const head = b.g !== g ? `<div class="sep" style="margin:6px 0 0 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em">${(g = b.g) === 'ARPG' ? 'Caixas ARPG' : 'Caixas novas'}</div>` : '';
		const st = stats[b.k] || [0, 0];
		return `${head}<button class="${b.k === bx ? 'on' : ''}" data-bx="${b.k}">${b.t}<span class="n" title="ativos / na lista">${st[1]}${st[1] !== st[0] ? '/' + st[0] : ''}</span></button>`;
	}).join('');
}

function ruleWeight(box, id) {
	const p = BOX[box].rule, l = lvl(id);
	return l >= cur[`${p}_l2`] ? cur[`${p}_w2`] : l >= cur[`${p}_l1`] ? cur[`${p}_w1`] : cur[`${p}_w0`];
}

/** Sai do ARPG por regra (costume sem bônus / shadow): '' ou o motivo. */
function saiARPG(box, id, cosSet) {
	if (!/^t\d$/.test(box)) return '';
	if (cur.semcos && cosSet.has(id)) return 'vai para Costume';
	if (cur.semshadow && ItemMeta.get(id)?.type === 'Shadowgear') return 'vai para Shadow';
	return '';
}

async function drawBox() {
	const main = $('.ix-main');
	const def = BOX[bx];
	main.innerHTML = `<div class="tools" style="padding:0 0 10px">${search('data-bq', 'Buscar nome ou ID', bq)}
		<button class="ui-btn sm" data-add-box${gm ? '' : ' disabled'}>+ Adicionar item</button>
		<button class="ui-btn sm ghost" data-box-reset${gm ? '' : ' disabled'}>Restaurar padrão desta caixa</button></div>
	<div class="ui-note" style="margin-bottom:8px">${def.rule ? 'Peso pela regra de nível (aba ' + def.t + ') ou próprio do item. A chance real depende da classe e do nível de quem abre: veja o simulador.'
		: /^t\d$/.test(bx) ? 'Hoje todo item tem peso 1.000 (mesma chance). Peso maior = sai mais.' : 'Peso dentro do grupo. Peso maior = sai mais.'}
		Mudanças aqui gravam na hora.</div>
	<div class="bulk" hidden></div>
	<div class="il ix-list"><div class="ui-empty" style="padding:30px;text-align:center"><span class="ui-spinner"></span></div></div>
	<div class="sumbar ix-sum"></div>`;
	globalThis.__uiTheme?.searchAll?.(main);
	const seq = ++boxSeq, box = bx;
	let rows, cosSet = new Set();
	try {
		rows = await pool(box);
		if (/^t\d$/.test(box)) cosSet = new Set((await pool('cos_comum')).map(r => r[0]));
	} catch (e) { if (seq === boxSeq) $('.ix-list').innerHTML = `<div class="ui-empty">${esc(e.message)}</div>`; return; }
	if (seq !== boxSeq || box !== bx) return;  // trocou de caixa durante a carga: a outra chamada desenha
	const table = document.createElement('table');
	table.className = 'ui-table';
	table.innerHTML = `<thead><tr><th class="c-ck"><label class="ui-check"><input type="checkbox" class="ix-all"${gm ? '' : ' disabled'}><i></i></label></th><th>Item</th><th class="c-tp">Tipo</th><th class="r c-lv">Nível</th><th class="r c-w">Peso</th><th class="r c-ch">Chance na caixa</th><th class="r c-on">Ativo</th><th class="r c-x"></th></tr></thead>`;
	const tb = document.createElement('tbody');
	rows = rows.slice().sort((a, b) => lvl(b[0]) - lvl(a[0]) || coll.compare(name(a[0]), name(b[0])));
	for (const r of rows) tb.append(boxRow(bx, r));
	table.append(tb);
	$('.ix-list').replaceChildren(table);
	refreshBox(cosSet);
}

/** Linha da sub-janela, guardada por caixa e id (montada uma vez; refreshBox só troca textos). */
function boxRow(box, r) {
	const key = `${box}:${r[0]}`;
	let tr = rowCache.get(key);
	if (!tr) {
		tr = document.createElement('tr');
		tr.dataset.id = r[0];
		tr.innerHTML = `<td class="c-ck"><label class="ui-check"><input type="checkbox" data-sel${gm ? '' : ' disabled'}><i></i></label></td><td class="nm"></td><td class="c-tp tp"></td><td class="r c-lv"></td>
			<td class="r c-w"><span class="w" style="justify-content:flex-end"></span></td><td class="r c-ch"></td>
			<td class="r c-on"><label class="ui-switch"><input type="checkbox" data-act${gm ? '' : ' disabled'}><i></i></label></td>
			<td class="r c-x"><button class="ui-iconbtn" data-rm title="Tirar da caixa (some da lista)"${gm ? '' : ' disabled'}>×</button></td>`;
		tr.children[1].append(itemCell(r[0]));
		tr.children[2].textContent = tipo(r[0]);
		tr.children[3].textContent = lvl(r[0]) || '—';
		tr._c = { sel: tr.querySelector('[data-sel]'), act: tr.querySelector('[data-act]'), w: tr.querySelector('.c-w .w'), ch: tr.children[5],
			find: `${r[0]} ${name(r[0]).toLowerCase()}` };
		rowCache.set(key, tr);
	}
	return tr;
}

function refreshBox(cosSet) {
	const rows = pools.get(bx) || [], rule = !!BOX[bx].rule, q = bq.trim().toLowerCase();
	cosSet = cosSet || new Set((pools.get('cos_comum') || []).map(r => r[0]));
	const w = r => r[1] === -1 ? ruleWeight(bx, r[0]) : r[1];
	const total = rows.filter(r => r[2] && !saiARPG(bx, r[0], cosSet)).reduce((t, r) => t + w(r), 0);
	let shown = 0;
	for (const r of rows) {
		const tr = rowCache.get(`${bx}:${r[0]}`);
		if (!tr) continue;
		const c = tr._c, vis = !q || c.find.includes(q);
		const disp = vis ? '' : 'none';
		if (tr.style.display !== disp) tr.style.display = disp;
		if (vis) shown++;
		const out = saiARPG(bx, r[0], cosSet);
		tr.classList.toggle('gone', !!out || !r[2]);
		c.sel.checked = bsel.has(r[0]);
		c.act.checked = !!r[2];
		const wcell = c.w;
		const want = rule && r[1] === -1 ? `rule:${ruleWeight(bx, r[0])}` : `w:${r[1]}`;
		if (wcell.dataset.v !== want) {
			wcell.dataset.v = want;
			wcell.innerHTML = rule && r[1] === -1
				? `<span class="ui-muted" title="Pela regra de nível">${fmt(ruleWeight(bx, r[0]))} regra</span><button class="ui-btn sm ghost" data-own${gm ? '' : ' disabled'}>Peso próprio</button>`
				: `<span class="ui-num sm" data-bw><button data-d="-1"${gm ? '' : ' disabled'}>−</button><input value="${r[1]}"${gm ? '' : ' disabled'}><button data-d="1"${gm ? '' : ' disabled'}>+</button></span>${rule ? `<button class="ui-iconbtn" data-rule title="Voltar à regra"${gm ? '' : ' disabled'}>↺</button>` : ''}`;
		}
		setText(c.ch, out ? out : !r[2] ? '—' : total ? pct(w(r) / total * 100) + (rule ? ' entre todos' : '') : '—');
	}
	const on = rows.filter(r => r[2]).length;
	$('.ix-sum').innerHTML = `<span><b>${on}</b> ativos de ${rows.length}${shown !== rows.length ? ` · mostrando ${shown}` : ''}</span><span>peso total ${fmt(total)}</span><span class="grow"></span><span class="ui-muted">Itens já obtidos não mudam. Vale para as próximas caixas abertas.</span>`;
	const bulk = $('.bulk');
	bulk.hidden = !bsel.size;
	if (bsel.size) bulk.innerHTML = `<b>${bsel.size} selecionado(s)</b><span>Peso</span><input class="ui-input bk-w" style="width:80px" placeholder="${rule ? 'regra' : '1000'}">
		<button class="ui-btn sm" data-bulk="w">Aplicar peso</button>${rule ? '<button class="ui-btn sm ghost" data-bulk="rule">Voltar à regra</button>' : ''}
		<button class="ui-btn sm" data-bulk="off">Desativar</button><button class="ui-btn sm" data-bulk="on">Ativar</button>
		<span class="ui-select"><select class="bk-mv"><option value="">Mover para…</option>${BOXDEF.filter(b => b.k !== bx).map(b => `<option value="${b.k}">${b.t}</option>`).join('')}</select></span>
		<button class="ui-btn sm danger" data-bulk="del">Tirar da caixa</button><span style="flex:1"></span><button class="ui-btn sm ghost" data-bulk="none">Limpar seleção</button>`;
}

/** Manda uma mudança de itens em lotes de 20 ids e recarrega a caixa (e as estatísticas). */
async function edit(verb, ids, ...args) {
	if (!gm) return;
	const touched = new Set([bx]);
	if (verb === 'move') touched.add(args[0]);
	try {
		let n = 0;
		if (verb === 'reset') n = (await call(`reset ${bx}`)).n;
		else for (let i = 0; i < ids.length; i += 20) n += (await call(`${verb} ${bx} ${args.length ? args.join(' ') + ' ' : ''}${ids.slice(i, i + 20).join(',')}`)).n;
		if (verb === 'w' || verb === 'on') {  // peso e ativo: atualiza a cópia local, sem reler a caixa (#DESEMPENHO: @@reply em pedaços)
			const set = new Set(ids), col = verb === 'w' ? 1 : 2, v = Number(args[0]);
			for (const r of pools.get(bx) || []) if (set.has(r[0])) r[col] = v;
		} else for (const k of touched) {
			for (const key of [...rowCache.keys()]) if (key.startsWith(`${k}:`)) rowCache.delete(key);
			await pool(k, true);
		}
		stats = await call('stats');
		msg(`Gravado (${n} ${n === 1 ? 'item' : 'itens'}).`, 'ok');
	} catch (e) {
		msg(e.message || String(e), 'bad');
	}
	if (verb === 'reset' || verb === 'move' || verb === 'del' || verb === 'add') { bsel.clear(); await drawBox(); }
	else refreshBox();
	drawBoxSide();
	tabs();
}

// ------------------------------------------------------------------ Adicionar item
let pickTimer = 0, pickShop = false;
function openPick(forShop = false) {
	pickShop = forShop;
	$('.pick').hidden = false;
	$('.pk-t').textContent = forShop ? `Adicionar item à loja: aba ${ABAS[aba]}` : `Adicionar item: ${BOX[bx].t}`;
	const q = $('.pk-q');
	q.value = '';
	$('.pk-list').innerHTML = '';
	$('.pk-n').textContent = 'Digite ao menos 2 letras ou um ID';
	q.focus();
}
function drawPick() {
	const q = $('.pk-q').value.trim();
	const list = $('.pk-list');
	if (q.length < 2 && !/^\d+$/.test(q)) { list.innerHTML = ''; $('.pk-n').textContent = 'Digite ao menos 2 letras ou um ID'; return; }
	const has = new Set(((pickShop ? shop.get(aba) : pools.get(bx)) || []).map(r => r[0]));
	const res = searchItems(q, 100).filter(x => pickShop || ItemMeta.isEquip(x.id));
	$('.pk-n').textContent = `${res.length >= 100 ? '100+' : res.length} encontrado(s)${pickShop ? ' · entra por 100 pontos, mude o preço na lista' : ' (só equipamento)'}`;
	const table = document.createElement('table');
	table.className = 'ui-table';
	table.innerHTML = '<thead><tr><th>Item</th><th class="c-lv">ID</th><th class="c-tp">Tipo</th><th class="r c-lv">Nível</th><th class="r c-avg"></th></tr></thead>';
	const tb = document.createElement('tbody');
	for (const x of res) {
		const tr = document.createElement('tr');
		tr.innerHTML = `<td class="nm"></td><td class="c-lv tp">${x.id}</td><td class="c-tp tp">${esc(tipo(x.id))}</td><td class="r c-lv">${lvl(x.id) || '—'}</td>
			<td class="r c-avg">${has.has(x.id) ? '<span class="ui-tag">já está</span>' : `<button class="ui-btn sm" data-pickadd="${x.id}">Adicionar</button>`}</td>`;
		tr.children[0].append(itemCell(x.id));
		tb.append(tr);
	}
	table.append(tb);
	list.replaceChildren(table);
}

// ------------------------------------------------------------------ diálogo
function dlg(title, text, acts) {
	$('.dl-t').textContent = title;
	$('.dl-p').innerHTML = text;
	const a = $('.dl-a');
	a.innerHTML = '';
	for (const [txt, cls, fn] of acts) {
		const b = document.createElement('button');
		b.className = `ui-btn ${cls}`;
		b.textContent = txt;
		b.onclick = () => { $('.cx-dlg').hidden = true; fn?.(); };
		a.append(b);
	}
	$('.cx-dlg').hidden = false;
}

// ------------------------------------------------------------------ carregar / salvar
async function load() {
	msg('Carregando…');
	try {
		const r = await call('cfg');
		gm = !!r.gm;
		saved = r.c;
		DEF = r.d || {}; LO = r.lo || {}; HI = r.hi || {};
		cur = { ...saved };
		stats = await call('stats');
		sstats = await call('sstats');
		const e = Session.Entity;
		for (const s of Object.values(SIM)) {
			if (!s.lv) s.lv = Math.min(275, e?.clevel || 250);
			const job = e?._job ?? e?.job;
			const i = CLASSES.findIndex(c => c[1] === job);
			if (i >= 0 && !s.touched) s.cls = i;
		}
		draw();
		msg(gm ? '' : 'Só GM muda estes números. Você vê os valores atuais.');
	} catch (e) {
		msg(e.message || String(e), 'bad');
		if ($('.cx-tabs')) tabs();  // sem dados: Salvar e Desfazer ficam desligados
	}
}

async function save() {
	const keys = Object.keys(cur).filter(changed);
	if (!keys.length || !gm || busy) return;
	busy = true;
	tabs();
	msg('Gravando…');
	try {
		// O comando vai pelo chat (254 bytes): no máximo 8 chaves por pedido.
		for (let i = 0; i < keys.length; i += 8) saved = (await call(`set ${keys.slice(i, i + 8).map(k => `${k} ${cur[k]}`).join(' ')}`)).c;
		cur = { ...saved, ...Object.fromEntries(Object.keys(cur).filter(k => !(k in saved)).map(k => [k, cur[k]])) };
		busy = false;
		simKey = '';  // o simulador usa os valores salvos: pergunta de novo
		if (keys.some(k => k === 'loja_tirar')) { shop.clear(); sstats = await call('sstats'); }  // à venda / fora mudou
		draw();
		msg(`Gravado (${keys.length} ${keys.length === 1 ? 'valor' : 'valores'}). Já vale para os próximos abates.`, 'ok');
	} catch (e) {
		busy = false;
		tabs();
		msg(e.message || String(e), 'bad');
	}
}

/** Muda um valor na tela, travado nos limites do servidor (os mesmos do `set`). */
function setKey(k, v) {
	if (!gm || !(k in cur)) return;
	const lo = LO[k] ?? 0, hi = HI[k] ?? Number.MAX_SAFE_INTEGER;
	if (v < lo || v > hi) msg(`Fora do limite: de ${fmt(RATE(k) ? lo / 1000 : lo, 3)} a ${fmt(RATE(k) ? hi / 1000 : hi, 3)}${RATE(k) ? '%' : ''}.`, 'bad');
	cur[k] = Math.min(hi, Math.max(lo, v));
	draw();
}

/** Número digitado: "1.000" e "1.000,5" (milhar com ponto) ou "0.5"/"0,5" (decimal). Chance em % vira 0,001%. */
function numValue(box, raw) {
	const k = box.dataset.k;
	let t = String(raw).trim();
	t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
	const v = Number(t);
	if (!Number.isFinite(v)) return null;
	return RATE(k) ? Math.round(v * 1000) : Math.round(v);
}

// ------------------------------------------------------------------ janela
win.setTransport = fn => { ask = fn; };
win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
	load();
};
win.close = function () {
	const done = () => { $('.cx-items').hidden = true; this.remove(); };
	if (Object.keys(cur).some(changed)) dlg('Sair sem salvar?', 'Há mudanças que não foram salvas.', [['Voltar', 'ghost'], ['Descartar', 'danger', () => { cur = { ...saved }; done(); }]]);
	else done();
};
win.toggle = function () { if (this.__active) this.close(); else this.open(); };

function applySize(w, h) {
	const el = $('#CaixasWindow');
	el.style.width = `${Math.min(w, window.innerWidth - 20)}px`;
	el.style.height = `${Math.min(h, window.innerHeight - 40)}px`;
}

win.init = function () {
	let size = SIZE;
	try { size = { ...SIZE, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { /* padrão */ }
	applySize(size.w, size.h);
	this._host.style.left = `${Math.max(0, (window.innerWidth - Math.min(size.w, window.innerWidth - 20)) / 2)}px`;
	this._host.style.top = '40px';
	this.draggable('.cx-title');
	const root = this.getRoot();
	$('.cx-close').addEventListener('click', () => this.close());
	$('.cx-save').addEventListener('click', save);
	$('.cx-undo').addEventListener('click', () => { cur = { ...saved }; draw(); msg(''); });
	$('.cx-reset').addEventListener('click', () => {
		const t = TABS.find(x => x.id === tab);
		if (!t?.keys) return;
		dlg('Restaurar padrões', `Voltar <b>${t.t}</b> aos valores padrão? Só muda na tela; vale depois de Salvar.`,
			[['Cancelar', 'ghost'], ['Restaurar', 'pri', () => { for (const k of tabKeys(t)) if (k in DEF) cur[k] = DEF[k]; draw(); }]]);
	});
	$('.cx-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; $('.cx-main').scrollTop = 0; draw(); } });
	$('.ix-close').addEventListener('click', () => { $('.cx-items').hidden = true; draw(); });
	$('.pk-close').addEventListener('click', () => { $('.pick').hidden = true; });

	root.addEventListener('click', e => {
		const t = e.target;
		const ob = t.closest('[data-open-box]'); if (ob) return openBox(ob.dataset.openBox);
		const go = t.closest('[data-go]'); if (go) { tab = go.dataset.go; draw(); return; }
		const st = t.closest('[data-set]'); if (st) return setKey(st.dataset.set, Number(st.dataset.v));
		const nb = t.closest('.cx-main .ui-num button'); if (nb) {
			const box = nb.parentElement, k = box.dataset.k, step = Number(box.dataset.step);
			return setKey(k, Math.max(0, cur[k] + Number(nb.dataset.d) * step));
		}
		if (t.closest('.cx-items')) {
			const b = t.closest('[data-bx]'); if (b) { bx = b.dataset.bx; bq = ''; bsel.clear(); drawBoxSide(); drawBox(); return; }
			const tr = t.closest('tr[data-id]'), id = tr ? Number(tr.dataset.id) : 0;
			const r = id ? (pools.get(bx) || []).find(x => x[0] === id) : null;
			const bw = t.closest('[data-bw] button'); if (bw && r) return edit('w', [id], Math.max(0, r[1] + Number(bw.dataset.d) * 100));
			if (t.closest('[data-own]') && r) return edit('w', [id], ruleWeight(bx, id));
			if (t.closest('[data-rule]') && r) return edit('w', [id], -1);
			if (t.closest('[data-rm]') && r) return edit('del', [id]);
			if (t.closest('[data-add-box]')) return openPick();
			if (t.closest('[data-box-reset]')) return dlg('Restaurar padrão', `Voltar <b>${BOX[bx].t}</b> à lista e aos pesos padrão? Grava na hora.`, [['Cancelar', 'ghost'], ['Restaurar', 'pri', () => edit('reset', [])]]);
			const bk = t.closest('[data-bulk]'); if (bk) {
				const ids = [...bsel], op = bk.dataset.bulk;
				if (op === 'none') { bsel.clear(); return refreshBox(); }
				if (op === 'del') return edit('del', ids);
				if (op === 'off' || op === 'on') return edit('on', ids, op === 'on' ? 1 : 0);
				if (op === 'rule') return edit('w', ids, -1);
				if (op === 'w') { const v = parseInt($('.bk-w').value, 10); if (Number.isFinite(v) && v >= 0) return edit('w', ids, v); }
			}
		}
		const pa = t.closest('[data-pickadd]'); if (pa) { const id = Number(pa.dataset.pickadd); (pickShop ? shopEdit('sadd', [id], 100) : edit('add', [id])).then(() => { if (!$('.pick').hidden) drawPick(); }); return; }
		// loja
		const ab = t.closest('[data-aba]'); if (ab) { aba = Number(ab.dataset.aba); draw(); return; }
		const fb = t.closest('[data-filtro]'); if (fb) { filtro = fb.dataset.filtro; draw(); return; }
		if (t.closest('[data-add-shop]')) return openPick(true);
		if (t.closest('[data-shop-reset]')) return dlg('Restaurar esta aba', `Voltar a aba <b>${ABAS[aba]}</b> ao catálogo padrão (preços, manter/tirar; os itens incluídos saem)? Grava na hora.`, [['Cancelar', 'ghost'], ['Restaurar', 'pri', () => shopEdit('sreset', [])]]);
		const str = t.closest('.shop-list tr[data-id]');
		if (str) {
			const id = Number(str.dataset.id);
			if (t.closest('[data-sdel]')) return shopEdit('sdel', [id]);
			if (t.closest('[data-sout]')) return shopEdit('ss', [id], 2);
			if (t.closest('[data-skeep]')) return shopEdit('ss', [id], 1);
		}
	});
	root.addEventListener('change', e => {
		const t = e.target;
		if (t.matches('.cx-main input[type=checkbox][data-k]')) return setKey(t.dataset.k, t.checked ? 1 : 0);
		if (t.matches('.cx-main .lvin')) { const v = parseInt(t.value, 10); if (Number.isFinite(v)) setKey(t.dataset.k, Math.max(0, v)); else draw(); return; }
		const nb = t.closest('.cx-main .ui-num'); if (nb) { const v = numValue(nb, t.value); if (v !== null) setKey(nb.dataset.k, v); else draw(); return; }
		if (t.matches('.sim-cls')) { SIM[t.dataset.box].cls = Number(t.value); SIM[t.dataset.box].touched = true; return simulate(t.dataset.box); }
		if (t.matches('[data-sel]')) { const id = Number(t.closest('tr').dataset.id); if (t.checked) bsel.add(id); else bsel.delete(id); return refreshBox(); }
		if (t.matches('.ix-all')) { for (const tr of $('.ix-list').querySelectorAll('tr[data-id]')) if (tr.style.display !== 'none') { const id = Number(tr.dataset.id); if (t.checked) bsel.add(id); else bsel.delete(id); } return refreshBox(); }
		if (t.matches('[data-act]')) return edit('on', [Number(t.closest('tr').dataset.id)], t.checked ? 1 : 0);
		if (t.closest('[data-bw]')) { const v = parseInt(t.value, 10); if (Number.isFinite(v) && v >= 0) return edit('w', [Number(t.closest('tr').dataset.id)], v); return refreshBox(); }
		if (t.matches('.bk-mv') && t.value) return edit('move', [...bsel], t.value);
		if (t.matches('[data-price]')) { const v = parseInt(String(t.value).replace(/\./g, ''), 10); const id = Number(t.closest('tr').dataset.id); if (Number.isFinite(v) && v >= 1) return shopEdit('sp', [id], v); return draw(); }
	});
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches('.sim-lv')) { const box = t.dataset.box; SIM[box].lv = Number(t.value); t.nextElementSibling.textContent = t.value; return simulate(box); }
		if (t.matches('[data-simq]')) { const box = t.dataset.simq; SIM[box].q = t.value; clearTimeout(t._r); t._r = setTimeout(() => drawSim(box), 150); return; }
		if (t.matches('[data-lq]')) { lq = t.value; clearTimeout(t._r); t._r = setTimeout(filterShop, 150); return; }
		if (t.matches('[data-bq]')) { bq = t.value; clearTimeout(ixTimer); ixTimer = setTimeout(() => refreshBox(), 150); return; }
		if (t.matches('.pk-q')) { clearTimeout(pickTimer); pickTimer = setTimeout(drawPick, 150); }
	});
	// redimensionar pelas bordas (clique duplo volta ao padrão)
	root.addEventListener('pointerdown', e => {
		const rz = e.target.closest?.('.rz');
		if (!rz) return;
		const el = $('#CaixasWindow'), r0 = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
		e.preventDefault();
		rz.setPointerCapture?.(e.pointerId);  // toque e caneta: o arraste não escapa (UI-PADROES, "Toque")
		const mv = ev => {
			if (rz.dataset.rz !== 's') el.style.width = `${Math.max(1000, r0.width + ev.clientX - x0)}px`;
			if (rz.dataset.rz !== 'e') el.style.height = `${Math.max(520, r0.height + ev.clientY - y0)}px`;
		};
		const up = () => {
			removeEventListener('pointermove', mv);
			removeEventListener('pointerup', up);
			const b = el.getBoundingClientRect();
			localStorage.setItem(STORE, JSON.stringify({ w: Math.round(b.width), h: Math.round(b.height) }));
		};
		addEventListener('pointermove', mv);
		addEventListener('pointerup', up);
	});
	root.addEventListener('dblclick', e => { if (e.target.closest?.('.rz')) { localStorage.removeItem(STORE); applySize(SIZE.w, SIZE.h); } });
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.cx-dlg').hidden) $('.cx-dlg').hidden = true;
	else if (!$('.pick').hidden) $('.pick').hidden = true;
	else if (!$('.cx-items').hidden) { $('.cx-items').hidden = true; draw(); }
	else this.close();
	return false;
};

export default UIManager.addComponent(win);
