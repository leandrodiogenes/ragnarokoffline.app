/**
 * UI/Components/CaixasWindow/CaixasWindow.js — Esc → "Caixas" (épico 50, #706). A loja de cash saiu daqui: administração
 * dentro da própria Cash Shop (CashShopWindow, #734).
 *
 * Chances e regras das caixas (Arsenal, Relicário, Costume, Shadow e Caixas ARPG T1-T6) e a lista de itens de cada uma
 * (sub-janela "Itens das caixas": peso, ativo, incluir, tirar, mover, restaurar). Só GM 99 muda; os outros veem.
 * Grupo "Fora das caixas" na mesma sub-janela (#913): costumes, equipamentos e shadows do item_db (ItemMeta.ids) que não
 * estão em nenhuma das 11 listas, com busca, filtro, ordem, páginas de 200 e "Adicionar" para a caixa de destino.
 * "Ocultar" esconde um item dessas listas e "Ocultos" devolve (localStorage `CaixasWindow.ocultos`).
 * Clique no ícone do item (Fora das caixas e listas das caixas) abre o item vestido num personagem (componente ItemVisual):
 * ação, direção, classe e sexo escolhidos ali. Filtro "Sprite" nas duas listas (ItemVisual.spriteState).
 * Filtro de nível (de/até) nas listas e ordenação pelo cabeçalho (th[data-sort] do kit) em todas as tabelas de itens (#919).
 * Caixas criadas no Editor de itens (#943): aba própria no grupo "Criadas por você" (chaves n<ID>_* da config) e a lista de itens como a
 * das outras. "Nova caixa…" abre o Editor de itens. Quantidade por item (só o que empilha); Adicionar itens é o ItemPicker, de qualquer tipo.
 * Caixas do jogo (#1163): "Administrar caixa do jogo…" traz a lista de uma para cá (grupo "Do jogo", mesmas peças das criadas), com as chances
 * do jogo; "Voltar ao original" devolve. Só as que dão um item por abertura.
 * A conversa com o servidor é a do CaixasApi, a mesma da aba Caixas do Editor de itens.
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
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemPicker from 'UI/Components/ItemEditor/ItemPicker.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import CaixasApi, { CMD } from './CaixasApi.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos

const SIZE = { w: 1400, h: 800 };
const STORE = 'CaixasWindow.size';
const MIN = { w: 1000, h: 520 };
// Tamanho guardado no localStorage (mesma chave e mesmo formato de antes: largura/altura da janela inteira).
// O WinResize grava w/h e chama save(); 0 = tamanho do CSS (1400×800). Clique duplo numa pega volta ao padrão.
const sizePrefs = (() => {
	let v = {};
	try { v = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { /* padrão */ }
	return {
		w: Number(v.w) || 0, h: Number(v.h) || 0,
		save() {
			try {
				if (this.w || this.h) localStorage.setItem(STORE, JSON.stringify({ w: this.w, h: this.h }));
				else localStorage.removeItem(STORE);
			} catch { /* cheio */ }
		},
	};
})();

const CSS = `
:host{--ui-mod:#c9a24a}
#CaixasWindow{display:flex;flex-direction:column;position:relative;width:1400px;height:800px;max-width:calc(100vw - 20px);max-height:calc(100vh - 40px);min-width:1000px;min-height:520px}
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
.c-tp{width:150px}.c-lv{width:60px}.c-w{width:210px}.c-ch{width:140px}.c-on{width:62px}.c-q{width:126px}.c-x{width:52px}.c-ck{width:30px}.c-avg{width:120px}
.il .ui-table td.c-x,.il .ui-table td.c-ck,.il .ui-table td.c-q{overflow:visible}
.tp{color:var(--ui-tx-2)}
tr.gone td{opacity:.45}
tr.gone .name{text-decoration:line-through}
.mk{flex:none;width:8px;height:8px;border-radius:50%}
.mk.mud{background:var(--ui-warn)}
.cx-msg{color:var(--ui-tx-3)}
.cx-msg.bad{color:var(--ui-bad)}
.cx-msg.ok{color:var(--ui-ok)}
.cx-msg.warn{color:var(--ui-warn)}
.cx-items{position:absolute;inset:40px 24px;z-index:105;box-shadow:var(--ui-shadow);display:flex;flex-direction:column}
.cx-items[hidden]{display:none}
.cx-items .ix-body{flex:1;min-height:0;display:grid;grid-template-columns:210px minmax(0,1fr);gap:var(--ui-gap);padding:var(--ui-pad)}
.cx-items .ix-main{display:flex;flex-direction:column;min-height:0;min-width:0;container-type:inline-size}
/* janela estreita: sem o tipo e com as outras colunas justas, para sobrar lugar para o nome */
@container (max-width: 900px){.ix-list .c-tp{display:none}.ix-list .c-lv{width:52px}.ix-list .c-w{width:190px}.ix-list .c-q{width:112px}.ix-list .c-ch{width:84px}.ix-list .c-on{width:54px}.ix-list .c-x{width:42px}}
.cx-items .il{flex:1}
.bulk{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-height:40px;padding:4px 12px;background:var(--ui-panel);border-top:1px solid var(--ui-line)}
.bulk.on{background:var(--ui-ac-soft)}
.bulk .bk-n{flex:none;min-width:170px;font-variant-numeric:tabular-nums;color:var(--ui-tx-3)}
.bulk.on .bk-n{color:var(--ui-tx);font-weight:600}
.fx-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:0 0 10px}
.fx-tools>.ui-search{flex:1;min-width:200px}
.fx-tools .lbl{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.fx-tools select[data-fpos]{width:230px}.fx-tools select[data-fspr]{width:240px}
.lvf{width:58px;text-align:center}
.tools .lbl{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.c-id{width:80px}.c-add{width:200px}
.tools select[data-bspr]{width:240px}
.ix-list .islot{cursor:pointer}
td.c-add{overflow:visible}
.fx-more{display:flex;justify-content:center;padding:10px}
.cx-items .ix-list tbody tr[data-id]{user-select:none}
.ui-dialog{z-index:120}
.ui-dialog[hidden]{display:none}
.ui-dialog>.box{width:min(460px,92%)}
.ui-dialog.pick>.box{width:min(1060px,96%);height:min(620px,92%);display:flex;flex-direction:column}
.pick>.box{gap:8px}
.pick>.box>.ip-flt,.pick>.box>.ip-list,.pick>.box>.ip-chips{margin:0 14px}
.pick .grow{flex:1}
.jg-row{cursor:default;height:42px}.jg-row .it{flex:1}.jg-row .r{width:96px}.jg-row .ui-btn{width:130px}
.jg-act{width:300px;flex:none;display:flex;justify-content:flex-end;padding-left:12px;box-sizing:border-box}
.jg-why{min-width:0;color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:calc(var(--ui-fs) - 1px)}
.jg-hint{padding:0 14px}
.qt{display:inline-flex;gap:4px;align-items:center;justify-content:flex-end}
.qt input{width:42px;text-align:center;padding:0 2px}
`;

const HTML = `<div id="CaixasWindow" class="ui-win">
<div class="cx-title ui-win-title"><span class="ui-title-text">Caixas</span><span class="ui-tag warn cx-gm" style="margin-left:8px">GM</span>
	<button class="ui-titlebtn ui-x cx-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body cx-body">
	<div class="cx-side"><div class="ui-tabs vert cx-tabs"></div>
		<div class="pad"><div class="ui-note">Tudo aqui vale <b>na hora</b>, sem reiniciar o servidor.</div></div></div>
	<div class="cx-main"></div>
</div>
<div class="ui-win-foot"><span class="cx-msg">&nbsp;</span><span class="grow"></span>
	<button class="ui-btn ghost cx-reset">Restaurar padrões desta aba</button>
	<button class="ui-btn ghost cx-undo">Desfazer</button><button class="ui-btn pri cx-save">Salvar</button></div>
<div class="cx-items ui-win" hidden>
	<div class="ui-win-title"><span class="ui-title-text">Itens das caixas</span><button class="ui-titlebtn ui-x ix-close" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body ix-body"><div class="ui-tabs vert ix-boxes"></div><div class="ix-main"></div></div>
</div>
<div class="ui-dialog pick" hidden></div>
<div class="ui-dialog cx-dlg" hidden><div class="box"><h3 class="dl-t"></h3><p class="dl-p"></p><div class="acts dl-a"></div></div></div>
</div>`;

// ------------------------------------------------------------------ dados fixos
// As fixas e as criadas no Editor de itens (#943): refeitas a cada leitura da config.
let BOXDEF = CaixasApi.boxes();
let BOX = {};
function setBoxes() { BOXDEF = CaixasApi.boxes(); BOX = Object.fromEntries(BOXDEF.map(b => [b.k, b])); }
setBoxes();
const GROUP = { ARPG: 'Caixas ARPG', Novas: 'Caixas novas', Criadas: 'Criadas por você', Jogo: 'Do jogo' };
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
];
// Padrão (d) e limites (lo/hi) de cada chave vêm do servidor no `cfg` (KEYS em caixas.cpp): uma tabela só.
let DEF = {}, LO = {}, HI = {};
const RATE = k => /_rate$|^t\d_[rs]$/.test(k);  // chaves de chance (0,001% no servidor, % na tela)

// ------------------------------------------------------------------ estado
const win = new GUIComponent('CaixasWindow', CSS + ItemPicker.CSS + CaixasApi.ORIGIN_CSS + ItemVisual.css);
win.render = () => HTML;
win.needFocus = true;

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
	UiTheme.winResult(win, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}

const { call } = CaixasApi;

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
/** As fixas e, no fim (o que está em cima não muda de lugar), uma por caixa criada e o "Nova caixa…". */
function allTabs() {
	const own = list => list.map(b => ({ id: `n${b.k}`, t: esc(b.t), own: b.k, box: b.k, keys: k => k.startsWith(`n${b.k}_`) }));
	return [...TABS, { sep: 'Criadas por você' }, ...own(BOXDEF.filter(b => b.own && !b.game)), ...(gm ? [{ id: 'nova', t: '＋ Nova caixa…', add: true }] : []),
		{ sep: 'Do jogo' }, ...own(BOXDEF.filter(b => b.game)), ...(gm ? [{ id: 'jogo', t: '＋ Administrar caixa do jogo…', add: true }] : [])];
}
const tabOf = id => allTabs().find(x => x.id === id);
/** Nova caixa: é um item criado, então nasce no Editor de itens. */
const newBox = () => globalThis.__itemEditor?.newBox?.();
function tabs() {
	const TABS = allTabs();
	$('.cx-tabs').innerHTML = TABS.map(x => x.sep ? `<div class="sep">${x.sep}</div>` :
		`<button class="${x.id === tab ? 'on' : ''}" data-tab="${x.id}">${x.t}${x.keys && tabChanged(x) ? '<i class="dot" title="Mudado, falta salvar"></i>'
			: x.add ? '' : x.box ? `<span class="n">${x.box === 'cos_comum' ? (stats.cos_comum?.[1] ?? 0) + (stats.cos_raro?.[1] ?? 0) : nOn(x.box)}</span>` : ''}</button>`).join('');
	const n = TABS.filter(x => x.keys && tabChanged(x)).length;
	const save = $('.cx-save'), undo = $('.cx-undo');
	save.disabled = !gm || busy || !n;
	undo.disabled = busy || !n;
	$('.cx-reset').style.visibility = !gm || !tabOf(tab)?.keys ? 'hidden' : '';
	$('.cx-gm').hidden = !gm;
}

function geral() {
	const linhas = [1, 2, 3, 4, 5, 6].map(t => [`Caixa ARPG T${t}`, cur[`t${t}_on`] && cur.arpg, cur[`t${t}_r`], `monstro nv. ${cur[`t${t}_a`]}-${cur[`t${t}_b`]}`, 'arpg'])
		.concat([1, 2, 3, 4, 5].map(t => [`Caixa ARPG T${t} (2ª faixa)`, cur[`t${t}_on`] && cur.arpg, cur[`t${t}_s`], `monstro nv. ${cur[`t${t}_c`]}-${cur[`t${t}_d`]}`, 'arpg']))
		.concat([['Arsenal', cur.ars_on, cur.ars_rate, `monstro nv. ${cur.ars_mob}+`, 'arsenal'], ['Relicário', cur.rel_on, cur.rel_rate, `monstro nv. ${cur.rel_mob}+`, 'relicario'],
			['Caixa de Costume', cur.cos_on, cur.cos_rate, `monstro nv. ${cur.cos_mob}+`, 'costume'], ['Caixa de Shadow', cur.sha_on, cur.sha_rate, `monstro nv. ${cur.sha_mob}+`, 'shadow']])
		.concat(BOXDEF.filter(b => b.own).map(b => [esc(b.t), cur[`n${b.k}_on`] && ItemEditLive.stateOf(Number(b.k)) !== 2, cur[`n${b.k}_rate`], `monstro nv. ${cur[`n${b.k}_mob`]}+`, `n${b.k}`]));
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

/** Caixa criada no Editor de itens (#943): as mesmas peças das outras, com as chaves n<ID>_*. */
function ownBox(k) {
	const p = `n${k}`, id = Number(k), off = ItemEditLive.stateOf(id) === 2, tier = cur[`${p}_afixo`];
	const game = BOX[k].game;
	return `<div class="cx-cols"><div class="stack">
	<div class="ui-card"><div class="ui-sec">Como cai</div>
	${row(`${p}_on`, 'Cair de qualquer monstro', off ? 'Caixa desativada no Editor de itens: não cai até você reativar.' : cur[`${p}_on`] ? 'Cai a partir do nível abaixo, além dos monstros escolhidos.' : 'Desligado: só dos monstros escolhidos.', sw(`${p}_on`))}
	${row(`${p}_rate`, 'Chance por abate', `${umEm(cur[`${p}_rate`] / 1000)} abates · ${padTxt(`${p}_rate`)}`, num(`${p}_rate`, { suf: '%', step: 10 }))}
	${row(`${p}_mob`, 'Nível mínimo do monstro', 'Monstros abaixo disso não dropam.', num(`${p}_mob`))}
	<div class="ui-row"><div class="lab"><b>Monstros escolhidos</b><small>Cada um com a própria chance, na aba Onde cai.</small></div><div class="ctl"><button class="ui-btn sm" data-edit-item="drops">Onde cai…</button></div></div></div>
	<div class="ui-card"><div class="ui-sec">O que sai</div>
	${row(`${p}_afixo`, 'Afixos em armas e armaduras', tier ? `Como na Caixa ARPG T${tier}.` : 'Saem sem afixos.',
		`<span class="ui-select"><select data-sk="${p}_afixo"${gm ? '' : ' disabled'}>${['Sem afixos', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6'].map((t, i) => `<option value="${i}"${i === tier ? ' selected' : ''}>${t}</option>`).join('')}</select></span>`)}
	${row(`${p}_classe`, 'Só o que quem abre pode usar', 'Equipamento de outra classe ou acima do nível não sai. Os outros itens saem sempre.', sw(`${p}_classe`))}
	<div class="ui-row"><div class="lab"><b>Itens, peso e quantidade</b><small>Cada abertura sorteia um item da lista pelo peso.</small></div><div class="ctl">${gerir(k, nOn(k))}</div></div></div>
	<div class="ui-card"><div class="ui-sec">A caixa</div>
	<div class="ui-row"><div class="lab"><b>Nome, ícone e descrição</b><small>#${k} · no Editor de itens</small></div><div class="ctl"><button class="ui-btn sm" data-edit-item="texto">Editar…</button></div></div>
	${game ? `<div class="ui-row"><div class="lab"><b>Caixa do jogo</b><small>Ela abre pela lista daqui. Voltar ao original apaga esta lista e devolve o sorteio do jogo.</small></div><div class="ctl"><button class="ui-btn sm danger" data-soltar${gm ? '' : ' disabled'}>Voltar ao original…</button></div></div>` : ''}</div>
	</div>
	<div class="ui-card"><div class="ui-sec">Itens ativos · ${nOn(k)}</div><div class="il cos-list" data-box="${k}" style="max-height:560px"></div></div></div>`;
}

const VIEWS = { geral, arpg, arsenal: () => caixaEq('arsenal'), relicario: () => caixaEq('relicario'), costume, shadow };

function draw() {
	const m = $('.cx-main');
	if (!m) return;
	const y = m.scrollTop;
	// listas montadas uma vez (DESEMPENHO.md): saem antes do innerHTML e voltam para o mesmo lugar, com a rolagem
	const keep = [...m.querySelectorAll('.cos-list, .sim-list')].map(el => [el.dataset.box || 'sim', el.firstElementChild, el.scrollTop]);
	if (!VIEWS[tab] && !BOX[tab.slice(1)]?.own) tab = 'geral';   // a caixa aberta foi excluída
	m.innerHTML = VIEWS[tab] ? VIEWS[tab]() : ownBox(tab.slice(1));
	globalThis.__uiTheme?.searchAll?.(m);
	tabs();
	for (const el of m.querySelectorAll('.cos-list')) fillReadList(el, el.dataset.box, keep);
	if (tab === 'arsenal' || tab === 'relicario') simulate(tab, keep);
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

// ------------------------------------------------------------------ ordenar pelo cabeçalho (#919)
// Cada tabela tem um estado { k: coluna, d: 1 crescente | -1 decrescente }. Clique no th[data-sort] alterna a direção
// (texto começa crescente, número começa decrescente). A seta é do kit (UiKit.css: th[data-sort] + aria-sort), com lugar
// reservado. Reordenar só acontece no clique ou ao redesenhar: editar um peso não faz a linha pular de lugar.
const SORT = { read: { k: 'nome', d: 1 }, sim: { k: 'nivel', d: -1 }, box: { k: 'nivel', d: -1 }, fora: { k: 'nome', d: 1 } };
const TEXT_KEYS = new Set(['nome', 'tipo']);
/** <th> ordenável: `st` = tabela (chave de SORT), `k` = coluna. */
const sth = (st, k, label, cls = '') => {
	const o = SORT[st], on = o.k === k;
	return `<th class="${cls}" data-st="${st}" data-sort="${k}"${on ? ` aria-sort="${o.d > 0 ? 'ascending' : 'descending'}"` : ''} title="Ordenar">${label}</th>`;
};
/** Comparador de ids pela coluna `k` (`val(id, k)` dá os valores que não são do item: peso, chance, ativo). */
function cmpBy(st, val = () => 0) {
	const { k, d } = SORT[st];
	const base = (a, b) => coll.compare(name(a), name(b)) || a - b;
	if (!k) return null;
	if (k === 'nome') return (a, b) => d * base(a, b);
	if (k === 'tipo') return (a, b) => d * coll.compare(tipo(a), tipo(b)) || base(a, b);
	if (k === 'id') return (a, b) => d * (a - b);
	if (k === 'nivel') return (a, b) => d * (lvl(a) - lvl(b)) || base(a, b);
	return (a, b) => d * (val(a, k) - val(b, k)) || base(a, b);
}
/** Clique num cabeçalho: muda o estado e marca as setas da tabela. Devolve a tabela (st) ou ''. */
function clickSort(th) {
	const st = th.dataset.st, k = th.dataset.sort, o = SORT[st];
	if (!o) return '';
	if (o.k === k) o.d = -o.d; else { o.k = k; o.d = TEXT_KEYS.has(k) ? 1 : -1; }
	for (const h of th.closest('tr').querySelectorAll('th[data-sort]'))
		if (h.dataset.sort === o.k) h.setAttribute('aria-sort', o.d > 0 ? 'ascending' : 'descending'); else h.removeAttribute('aria-sort');
	return st;
}
/** Reordena as linhas de um tbody (cada <tr> com o id em `idOf(tr)`) sem refazê-las. */
function sortBody(tb, cmp, idOf = tr => Number(tr.dataset.id)) {
	if (!tb || !cmp) return;
	const rows = [...tb.rows].sort((x, y) => cmp(idOf(x), idOf(y)));
	rows.forEach((tr, i) => { if (tb.rows[i] !== tr) tb.insertBefore(tr, tb.rows[i] || null); });
}
/** Filtro de nível (de/até, nível base do item): item sem nível só passa sem filtro. */
const lvlOk = (id, lo, hi) => { if (!lo && !hi) return true; const l = lvl(id); return !!l && (!lo || l >= lo) && (!hi || l <= hi); };
const lvlInputs = (attr, lo, hi) => `<span class="lbl">Nível</span><input class="ui-input lvf" ${attr}="lo" inputmode="numeric" placeholder="de" value="${lo || ''}" title="Nível mínimo do item (nível base)"><span class="lbl">a</span><input class="ui-input lvf" ${attr}="hi" inputmode="numeric" placeholder="até" value="${hi || ''}" title="Nível máximo do item (nível base)">`;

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
		table.innerHTML = `<thead><tr>${sth('read', 'nome', 'Item')}${sth('read', 'chance', 'Chance na caixa', 'c-ch r')}</tr></thead>`;
		const tb = document.createElement('tbody'), cells = [];
		rows.sort((a, b) => coll.compare(name(a[0]), name(b[0])));
		for (const r of rows) {
			const tr = document.createElement('tr');
			tr.dataset.id = r[0];
			tr._w = Math.max(0, r[1]);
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
		sortBody(tb, cmpBy('read', id => tb.querySelector(`tr[data-id="${id}"]`)?._w || 0));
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
		simTable.innerHTML = `<thead><tr>${sth('sim', 'nome', 'Item')}${sth('sim', 'tipo', 'Tipo', 'c-tp')}${sth('sim', 'nivel', 'Nível', 'r c-lv')}${sth('sim', 'peso', 'Peso', 'r c-lv')}${sth('sim', 'chance', 'Chance na caixa', 'r c-ch')}<th class="r c-avg">Em média</th></tr></thead>`;
		const tb = document.createElement('tbody');
		const simW = new Map(simRows.map(r => [r[0], r[1]]));
		const sorted = simRows.slice().sort((a, b) => cmpBy('sim', id => simW.get(id) || 0)(a[0], b[0]));
		for (const [id, w] of sorted) {
			let tr = simCache.get(id);
			if (!tr) {
				tr = document.createElement('tr');
				tr.dataset.id = id;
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
let bx = 't6', bq = '', bspr = '', blo = 0, bhi = 0, bsel = new Set();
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
		const head = b.g !== g ? `<div class="sep" style="margin:6px 0 0 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em">${GROUP[g = b.g]}</div>` : '';
		const st = stats[b.k] || [0, 0];
		return `${head}<button class="${b.k === bx ? 'on' : ''}" data-bx="${b.k}">${esc(b.t)}<span class="n" title="ativos / na lista">${st[1]}${st[1] !== st[0] ? '/' + st[0] : ''}</span></button>`;
	}).join('') + `<div class="sep" style="margin:6px 0 0 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em">Fora das caixas</div>`
		+ FORA.map(f => `<button class="${f.k === bx ? 'on' : ''}" data-bx="${f.k}" title="${f.tip}">${f.t}<span class="n">${f.cat === 'hidden' ? fmt(hidden().size) : foraIds ? fmt(foraCount(f.cat)) : '…'}</span></button>`).join('');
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
	ItemVisual.spriteIndex().then(ok => { if (ok && !isFora(bx) && $('[data-bspr]')) refreshBox(); });
	const main = $('.ix-main');
	const def = BOX[bx];
	main.innerHTML = `<div class="tools" style="padding:0 0 10px">${search('data-bq', 'Buscar nome ou ID', bq)}
		${sprSelect('data-bspr', bspr)}
		${lvlInputs('data-blv', blo, bhi)}
		<button class="ui-btn sm" data-add-box${gm ? '' : ' disabled'}>+ Adicionar itens…</button>
		<button class="ui-btn sm ghost" data-box-reset${gm && (!def.own || def.game) ? '' : ' disabled'}${def.game ? ' title="Volta à lista e às chances do jogo"' : def.own ? ' title="Caixa criada não tem lista padrão"' : ''}>Restaurar padrão desta caixa</button></div>
	<div class="ui-note" style="margin-bottom:8px">${def.rule ? 'Peso pela regra de nível (aba ' + def.t + ') ou próprio do item. A chance real depende da classe e do nível de quem abre: veja o simulador.'
		: /^t\d$/.test(bx) ? 'Hoje todo item tem peso 1.000 (mesma chance). Peso maior = sai mais.' : 'Peso dentro do grupo. Peso maior = sai mais.'}
		Mudanças aqui gravam na hora.</div>
	<div class="bulk">${boxBulkHtml(def)}</div>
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
	table.innerHTML = `<thead><tr><th class="c-ck"><label class="ui-check"><input type="checkbox" class="ix-all"${gm ? '' : ' disabled'}><i></i></label></th>${sth('box', 'nome', 'Item')}${sth('box', 'tipo', 'Tipo', 'c-tp')}${sth('box', 'nivel', 'Nível', 'r c-lv')}${sth('box', 'peso', 'Peso', 'r c-w')}<th class="r c-q" title="Quantos saem de uma vez, do mínimo ao máximo. Só item que empilha.">Quantidade</th>${sth('box', 'chance', 'Chance na caixa', 'r c-ch')}${sth('box', 'ativo', 'Ativo', 'r c-on')}<th class="r c-x"></th></tr></thead>`;
	const tb = document.createElement('tbody');
	for (const r of rows) tb.append(boxRow(bx, r));
	table.append(tb);
	sortBox(tb, cosSet);
	$('.ix-list').replaceChildren(table);
	refreshBox(cosSet);
}

/** Ordena a lista da caixa aberta pelo cabeçalho (peso efetivo, chance = peso entre os que saem, ativo). */
function sortBox(tb, cosSet) {
	const rows = new Map((pools.get(bx) || []).map(r => [r[0], r]));
	cosSet = cosSet || new Set((pools.get('cos_comum') || []).map(r => r[0]));
	const val = (id, k) => {
		const r = rows.get(id);
		if (!r) return 0;
		const w = r[1] === -1 && BOX[bx].rule ? ruleWeight(bx, id) : Math.max(0, r[1]);
		if (k === 'peso') return w;
		if (k === 'ativo') return r[2] ? 1 : 0;
		return r[2] && !saiARPG(bx, id, cosSet) ? w : -1;   // chance: quem não sai fica no fim
	};
	sortBody(tb, cmpBy('box', val));
}

/** Linha da sub-janela, guardada por caixa e id (montada uma vez; refreshBox só troca textos). */
function boxRow(box, r) {
	const key = `${box}:${r[0]}`;
	let tr = rowCache.get(key);
	if (!tr) {
		tr = document.createElement('tr');
		tr.dataset.id = r[0];
		tr.innerHTML = `<td class="c-ck"><label class="ui-check"><input type="checkbox" data-sel${gm ? '' : ' disabled'}><i></i></label></td><td class="nm"></td><td class="c-tp tp"></td><td class="r c-lv"></td>
			<td class="r c-w"><span class="w" style="justify-content:flex-end"></span></td><td class="r c-q"></td><td class="r c-ch"></td>
			<td class="r c-on"><label class="ui-switch"><input type="checkbox" data-act${gm ? '' : ' disabled'}><i></i></label></td>
			<td class="r c-x"><button class="ui-iconbtn" data-rm title="Tirar da caixa (some da lista)"${gm ? '' : ' disabled'}>×</button></td>`;
		tr.children[1].append(itemCell(r[0]));
		tr.children[2].textContent = tipo(r[0]);
		tr.children[3].textContent = lvl(r[0]) || '—';
		tr._c = { sel: tr.querySelector('[data-sel]'), act: tr.querySelector('[data-act]'), w: tr.querySelector('.c-w .w'), ch: tr.querySelector('.c-ch'), q: null,
			find: `${r[0]} ${name(r[0]).toLowerCase()}` };
		if (CaixasApi.stacks(r[0])) {
			tr.querySelector('.c-q').innerHTML = `<span class="qt"><input class="ui-input" data-q="3" inputmode="numeric" title="Mínimo"${gm ? '' : ' disabled'}>a<input class="ui-input" data-q="4" inputmode="numeric" title="Máximo"${gm ? '' : ' disabled'}></span>`;
			tr._c.q = tr.querySelectorAll('[data-q]');
		} else tr.querySelector('.c-q').innerHTML = '<span class="ui-dim" title="Este item não empilha: sai um por caixa">1</span>';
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
		const c = tr._c, vis = (!q || c.find.includes(q)) && sprMatch(r[0], bspr) && lvlOk(r[0], blo, bhi);
		const disp = vis ? '' : 'none';
		if (tr.style.display !== disp) tr.style.display = disp;
		if (vis) shown++;
		const out = saiARPG(bx, r[0], cosSet);
		tr.classList.toggle('gone', !!out || !r[2]);
		c.sel.checked = bsel.has(r[0]);
		c.act.checked = !!r[2];
		if (c.q) for (const i of c.q) if (i !== win.getRoot().activeElement) i.value = r[i.dataset.q] ?? 1;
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
	sprCounts($('[data-bspr]'), rows.map(r => r[0]));
	const on = rows.filter(r => r[2]).length;
	$('.ix-sum').innerHTML = `<span><b>${on}</b> ativos de ${rows.length}${shown !== rows.length ? ` · mostrando ${shown}` : ''}</span><span>peso total ${fmt(total)}</span><span class="grow"></span><span class="ui-muted">Itens já obtidos não mudam. Vale para as próximas caixas abertas.</span>`;
	bulkState($('.bulk'), bsel.size);
}

/** Quantidade digitada: o outro lado acompanha (mínimo nunca passa do máximo). */
function setQty(input) {
	const id = Number(input.closest('tr').dataset.id), r = (pools.get(bx) || []).find(x => x[0] === id), v = Math.min(1000, parseInt(input.value, 10) || 0);
	if (!r || v < 1) return refreshBox();
	const lo = input.dataset.q === '3' ? v : Math.min(r[3] ?? 1, v), hi = input.dataset.q === '4' ? v : Math.max(r[4] ?? 1, v);
	return edit('q', [id], lo, hi);
}

/** Faixa de ações da seleção: SEMPRE no lugar (CLAUDE.md, "Nada que aparece empurra a tela"). Sem seleção, os controles
 *  ficam desligados e a faixa neutra; só a contagem, a cor e o "desligado" mudam, nunca o tamanho. */
function boxBulkHtml(def) {
	return `<span class="bk-n">Nenhum selecionado</span><span>Peso</span><input class="ui-input bk-w" style="width:80px" placeholder="${def.rule ? 'regra' : '1000'}">
		<button class="ui-btn sm" data-bulk="w">Aplicar peso</button>${def.rule ? '<button class="ui-btn sm ghost" data-bulk="rule">Voltar à regra</button>' : ''}
		<button class="ui-btn sm" data-bulk="off">Desativar</button><button class="ui-btn sm" data-bulk="on">Ativar</button>
		<span class="ui-select"><select class="bk-mv"><option value="">Mover para…</option>${BOXDEF.filter(b => b.k !== def.k).map(b => `<option value="${b.k}">${esc(b.t)}</option>`).join('')}</select></span>
		<button class="ui-btn sm danger" data-bulk="del">Tirar da caixa</button><span style="flex:1"></span><button class="ui-btn sm ghost" data-bulk="none">Limpar seleção</button>`;
}
function bulkState(bar, n, keepOn = []) {
	if (!bar) return;
	bar.classList.toggle('on', n > 0);
	const t = n ? `${fmt(n)} selecionado(s)` : 'Nenhum selecionado';
	setText(bar.querySelector('.bk-n'), t);
	for (const el of bar.querySelectorAll('button, input, select')) {
		const off = !n || (!gm && !keepOn.some(sel => el.matches(sel)));
		if (el.disabled !== off) el.disabled = off;
	}
}

/** Tamanho do lote: pela ponte por pacote (#776) cabe muito mais num pedido; pelo chat (254 bytes), o de sempre. */
const lote = (chat, ponte) => ((globalThis.__ponte?.limit?.(CMD) ?? 0) > 8000 ? ponte : chat);

/** Manda uma mudança de itens em lotes (20 ids pelo chat, 1.000 pela ponte) e recarrega a caixa (e as estatísticas). */
async function edit(verb, ids, ...args) {
	if (!gm) return;
	const touched = new Set([bx]);
	if (verb === 'move') touched.add(args[0]);
	try {
		let n = 0;
		const step = lote(20, 1000);
		if (verb === 'reset') n = (await call(`reset ${bx}`)).n;
		else for (let i = 0; i < ids.length; i += step) n += (await call(`${verb} ${bx} ${args.length ? args.join(' ') + ' ' : ''}${ids.slice(i, i + step).join(',')}`)).n;
		if (verb === 'q') {
			const set = new Set(ids);
			for (const r of pools.get(bx) || []) if (set.has(r[0])) { r[3] = args[0]; r[4] = args[1]; }
		} else if (verb === 'w' || verb === 'on') {  // peso e ativo: atualiza a cópia local, sem reler a caixa (#DESEMPENHO: @@reply em pedaços)
			const set = new Set(ids), col = verb === 'w' ? 1 : 2, v = Number(args[0]);
			for (const r of pools.get(bx) || []) if (set.has(r[0])) r[col] = v;
		} else for (const k of touched) {
			for (const key of [...rowCache.keys()]) if (key.startsWith(`${k}:`)) rowCache.delete(key);
			await pool(k, true);
		}
		if (verb !== 'w' && verb !== 'on' && verb !== 'q') foraIds = null;   // tirar/mover/incluir muda o "Fora das caixas": recalcula ao abrir
		stats = await call('stats');
		CaixasApi.changed('janela');
		msg(`Gravado (${n} ${n === 1 ? 'item' : 'itens'}).`, 'ok');
	} catch (e) {
		msg(e.message || String(e), 'bad');
	}
	if (verb === 'reset' || verb === 'move' || verb === 'del' || verb === 'add') { bsel.clear(); await drawBox(); }
	else refreshBox();
	drawBoxSide();
	tabs();
}

// ------------------------------------------------------------------ fora das caixas (#913)
const FORA = [
	{ k: 'f_cos', cat: 'costume', t: 'Costumes', dest: 'cos_raro', tip: 'Visuais (costume) do jogo que não estão em nenhuma caixa' },
	{ k: 'f_eq', cat: 'equip', t: 'Equipamentos', dest: 'auto', tip: 'Armas e armaduras (sem costume e sem shadow) que não estão em nenhuma caixa' },
	{ k: 'f_sha', cat: 'shadow', t: 'Shadow gear', dest: 'shadow', tip: 'Shadow gear que não está em nenhuma caixa' },
	{ k: 'f_oc', cat: 'hidden', t: 'Ocultos', tip: 'Itens que você escondeu das listas "Fora das caixas"' },
];
const CAT_T = { costume: 'Costumes', equip: 'Equipamentos', shadow: 'Shadow gear' };
const FPAGE = 200;
const isFora = k => k.startsWith('f_');
let foraIds = null;   // { costume: [ids], equip: [...], shadow: [...] } — o que não está em nenhuma caixa (com os ocultos)
let foraOut = new Set();   // os mesmos ids, para saber se um oculto já entrou numa caixa
let foraCat = null;   // id -> categoria (montado uma vez do ItemMeta)
const F = { cat: 'costume', q: '', pos: '', spr: '', lo: 0, hi: 0, show: FPAGE, sel: new Set(), list: [], dest: Object.fromEntries(FORA.filter(f => f.dest).map(f => [f.cat, f.dest])), seq: 0 };
const fRows = new Map();   // `${f|h}:${id}` -> <tr> (montada uma vez; ícone e tooltip são o caro)
const fFind = new Map();   // id -> "id nome" em minúsculas
const fType = new Map();   // id -> tipo legível

// Ocultos (#913): escolha de quem cuida das caixas, no localStorage (entra nas cópias do launcher; cada client tem o seu).
const HKEY = 'CaixasWindow.ocultos';
let HID = null;
function hidden() {
	if (!HID) { try { HID = new Set((JSON.parse(localStorage.getItem(HKEY) || '[]') || []).map(Number).filter(n => n > 0)); } catch { HID = new Set(); } }
	return HID;
}
function saveHidden() {
	try { if (HID.size) localStorage.setItem(HKEY, JSON.stringify([...HID])); else localStorage.removeItem(HKEY); } catch { /* cheio */ }
}
const isHid = () => F.cat === 'hidden';
const foraCount = cat => { const h = hidden(); return foraIds[cat].reduce((n, id) => n + !h.has(id), 0); };

/** Categoria de um item do item_db para o "Fora das caixas": costume, equip, shadow ou ''. */
function catOf(id) {
	const m = ItemMeta.get(id);
	if (!m?.equip) return '';
	const loc = m.loc || [];
	if (m.type === 'Shadowgear' || loc.some(n => n.startsWith('Shadow'))) return 'shadow';
	if (m.type !== 'Armor' && m.type !== 'Weapon') return '';   // munição e acessório de mascote ficam de fora
	return loc.some(n => n.startsWith('Costume')) ? 'costume' : 'equip';
}
const typeOf = id => {
	let t = fType.get(id);
	if (t === undefined) { t = tipo(id).replace(/^(Armadura|Arma|Equipamento sombrio) · /, '') || '—'; fType.set(id, t); }
	return t;
};

/** Lê as 11 caixas (cache do pool) e monta o que ficou de fora. */
async function loadFora() {
	if (!foraCat) {
		foraCat = new Map();
		for (const id of ItemMeta.ids()) { const c = catOf(id); if (c) foraCat.set(id, c); }
	}
	const inBox = new Set();
	for (const b of BOXDEF) for (const r of await pool(b.k)) inBox.add(r[0]);
	const out = { costume: [], equip: [], shadow: [] };
	for (const [id, c] of foraCat) if (!inBox.has(id)) out[c].push(id);
	foraIds = out;
	foraOut = new Set([...out.costume, ...out.equip, ...out.shadow]);
	drawBoxSide();
}

/** Ids da lista aberta, antes de busca e filtro. */
const srcIds = () => isHid() ? [...hidden()] : foraIds[F.cat].filter(id => !hidden().has(id));

function foraRow(id) {
	const h = isHid(), key = `${h ? 'h' : 'f'}:${id}`;
	let tr = fRows.get(key);
	if (!tr) {
		tr = document.createElement('tr');
		tr.dataset.id = id;
		const act = h
			? `<button class="ui-btn sm" data-funhide="${id}" title="Volta para a lista ${esc(CAT_T[foraCat.get(id)] || '')}">Mostrar de novo</button>`
			: `<button class="ui-btn sm" data-fadd="${id}"${gm ? '' : ' disabled'}>Adicionar</button><button class="ui-btn sm ghost" data-fhide="${id}" title="Esconder desta lista (fica em Ocultos)">Ocultar</button>`;
		tr.innerHTML = `<td class="c-ck"><label class="ui-check"><input type="checkbox" data-fsel><i></i></label></td><td class="nm"></td>
			<td class="c-id tp">${id}</td><td class="c-tp tp"></td><td class="r c-lv">${lvl(id) || '—'}</td>
			<td class="r c-add"><span class="w" style="justify-content:flex-end">${h ? '<span class="ui-tag fx-in" hidden>já numa caixa</span>' : ''}${act}</span></td>`;
		tr.children[1].append(itemCell(id));
		const t = h ? `${CAT_T[foraCat.get(id)] || 'Outro'} · ${typeOf(id)}` : typeOf(id);
		tr.children[3].textContent = t;
		tr.children[3].title = t;
		tr._ck = tr.querySelector('[data-fsel]');
		tr._in = tr.querySelector('.fx-in');
		fRows.set(key, tr);
	}
	tr._ck.checked = F.sel.has(id);
	if (tr._in) tr._in.hidden = foraOut.has(id);
	return tr;
}

/** Filtro de sprite: '' todos, 'yes' com sprite, 'no' chapéu/capa sem desenho, 'none' sem lugar no personagem. */
// 'aura' cruza com os outros: todo item que liga efeito de chapéu, com ou sem sprite (os demais são estados exclusivos)
const SPR_T = { '': 'Sprite: todos', yes: 'Com sprite', aura: 'Com aura/efeito (todos)', fx: 'Só efeito (sem sprite)', no: 'Sem sprite', none: 'Sem visual (armadura, calçado...)' };
const hasAura = id => !!ItemVisual.lookOf(id)?.fx;
/** O item passa no filtro de sprite `want` ('' = todos)? Enquanto a lista do servidor não chega, passa. */
const sprMatch = (id, want) => { if (!want) return true; if (want === 'aura') return hasAura(id); const st = ItemVisual.spriteState(id); return st === 'unknown' || st === want; };
const sprOk = id => sprMatch(id, F.spr);
/** Texto das opções do filtro de sprite com a contagem de `ids` (só o texto muda; o select tem largura fixa). */
function sprCounts(sel, ids) {
	if (!sel) return;
	const c = { yes: 0, aura: 0, fx: 0, no: 0, none: 0, unknown: 0 };
	for (const id of ids) { c[ItemVisual.spriteState(id)]++; if (hasAura(id)) c.aura++; }
	for (const o of sel.options) {
		const t = `${SPR_T[o.value]}${c.unknown && (o.value === 'yes' || o.value === 'no' || o.value === 'fx') ? ' (…)' : ` (${fmt(o.value ? c[o.value] : ids.length)})`}`;
		if (o.textContent !== t) o.textContent = t;
	}
}
const sprSelect = (attr, val) => `<span class="ui-select"><select ${attr} title="Filtrar por desenho no client (lista do servidor de arquivos)">${Object.entries(SPR_T).map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select></span>`;

/** Clique no ícone do item: abre o visual vestido (ItemVisual). Sem lugar no personagem, só avisa. */
function slotVisual(id) {
	if (!id) return;
	if (ItemVisual.spriteState(id) === 'none') return msg('Este item não aparece no personagem (armadura, calçado, acessório ou shadow).', 'warn');
	viewSprite(id);
}

/** Caixa de destino de um item (o "Automático" manda arma para o Arsenal e o resto para o Relicário). */
const destOf = id => F.dest[F.cat] !== 'auto' ? F.dest[F.cat] : ItemMeta.get(id)?.type === 'Weapon' ? 'arsenal' : 'relicario';
const destName = () => F.dest[F.cat] === 'auto' ? 'Arsenal (armas) / Relicário (o resto)' : BOX[F.dest[F.cat]]?.t || '';

async function drawFora() {
	const f = FORA.find(x => x.k === bx);
	F.cat = f.cat; F.q = ''; F.pos = ''; F.show = FPAGE; F.sel.clear();
	const h = isHid();
	const main = $('.ix-main');
	main.innerHTML = `<div class="fx-tools">${search('data-fq', 'Buscar nome ou ID', '')}
		<span class="ui-select"><select data-fpos title="${h ? 'Filtrar pelo grupo' : 'Filtrar pelo tipo'}"></select></span>
		${sprSelect('data-fspr', F.spr)}
		${lvlInputs('data-flv', F.lo, F.hi)}
		${h ? '' : `<span class="lbl">Destino</span><span class="ui-select"><select data-fdest${gm ? '' : ' disabled'}>${f.cat === 'equip' ? '<option value="auto">Automático: armas no Arsenal, o resto no Relicário</option>' : ''}${BOXDEF.map(b => `<option value="${b.k}">${esc(b.t)}</option>`).join('')}</select></span>`}</div>
	<div class="ui-note" style="margin-bottom:8px">${h
		? 'Itens escondidos das listas "Fora das caixas". <b>Mostrar de novo</b> devolve o item à lista dele. A escolha fica neste client (cópias do launcher incluídas).'
		: `${esc(f.tip)} (nenhuma das ${BOXDEF.length} listas, contando o que você mudou aqui). Só itens do item_db do servidor.
		${gm ? '“Adicionar” põe o item na caixa de <b>Destino</b> e grava na hora; ' : 'Só GM adiciona itens às caixas; '}“Ocultar” esconde o item desta lista (recupere em <b>Ocultos</b>).`}</div>
	<div class="bulk fx-bulk"><span class="bk-n">Nenhum selecionado</span>${h
		? '<button class="ui-btn sm pri" data-fbulk="unhide">Mostrar de novo</button>'
		: '<button class="ui-btn sm pri" data-fbulk="add" title="Põe os marcados na caixa escolhida em Destino">Adicionar no destino</button><button class="ui-btn sm" data-fbulk="hide">Ocultar</button>'}
		<button class="ui-btn sm ghost" data-fbulk="all">Marcar todos do filtro</button><span style="flex:1"></span><button class="ui-btn sm ghost" data-fbulk="none">Limpar seleção</button></div>
	<div class="il ix-list"><div class="ui-empty" style="padding:30px;text-align:center"><span class="ui-spinner"></span></div></div>
	<div class="sumbar ix-sum"></div>`;
	globalThis.__uiTheme?.searchAll?.(main);
	main.querySelector('[data-fspr]').value = F.spr;
	if (!h) main.querySelector('[data-fdest]').value = F.dest[F.cat];
	const seq = ++F.seq, key = bx;
	try { if (!foraIds) await loadFora(); } catch (e) { if (seq === F.seq) $('.ix-list').innerHTML = `<div class="ui-empty">${esc(e.message)}</div>`; return; }
	if (seq !== F.seq || key !== bx) return;
	drawForaPos();
	drawForaList();
	// lista de sprites do servidor de arquivos (uma vez): chegou, atualiza contagens, botões e filtro mantendo a rolagem
	ItemVisual.spriteIndex().then(ok => {
		const s = $('[data-fspr]');
		if (s && !ok) { s.disabled = true; s.title = 'O servidor de arquivos não respondeu à busca de sprites'; }
		if (ok && isFora(bx) && seq === F.seq) { drawForaPos(); drawForaList(true); }
	});
}

/** Opções do filtro (tipo; nos Ocultos, o grupo), com a contagem de cada um. */
function drawForaPos() {
	const sel = $('[data-fpos]');
	if (!sel) return;
	const ids = srcIds(), n = new Map();
	for (const id of ids) {
		const t = isHid() ? foraCat.get(id) || '' : typeOf(id);
		n.set(t, (n.get(t) || 0) + 1);
	}
	if (F.pos && !n.has(F.pos)) F.pos = '';
	const label = t => isHid() ? CAT_T[t] || 'Outros' : t;
	sel.innerHTML = `<option value="">${isHid() ? 'Todos os grupos' : 'Todos os tipos'} (${fmt(ids.length)})</option>`
		+ [...n].sort((a, b) => b[1] - a[1] || coll.compare(a[0], b[0])).map(([t, c]) => `<option value="${esc(t)}">${esc(label(t))} (${fmt(c)})</option>`).join('');
	sel.value = F.pos;
	sprCounts($('[data-fspr]'), ids);
}

/** Redesenha a lista. `keep` = mesma lista com algo a mais ou a menos (Adicionar, Ocultar, Mostrar mais, seleção): mantém a
 *  rolagem; busca, filtro e ordem voltam ao topo. */
function drawForaList(keep = false) {
	if (!foraIds || !isFora(bx) || !$('.fx-tools')) return;
	const q = F.q.trim().toLowerCase(), pos = F.pos, h = isHid();
	const ids = srcIds();
	let list = [];
	for (const id of ids) {
		if (pos && (h ? foraCat.get(id) || '' : typeOf(id)) !== pos) continue;
		if (F.spr && !sprOk(id)) continue;
		if (!lvlOk(id, F.lo, F.hi)) continue;
		if (q) {
			let s = fFind.get(id);
			if (s === undefined) { s = `${id} ${name(id).toLowerCase()}`; fFind.set(id, s); }
			if (!s.includes(q)) continue;
		}
		list.push(id);
	}
	list.sort(cmpBy('fora') || ((a, b) => coll.compare(name(a), name(b)) || a - b));
	F.list = list;
	if (F.sel.size) { const all = new Set(ids); for (const id of [...F.sel]) if (!all.has(id)) F.sel.delete(id); }
	const table = document.createElement('table');
	table.className = 'ui-table';
	const page = list.slice(0, F.show);
	table.innerHTML = `<thead><tr><th class="c-ck"><label class="ui-check"><input type="checkbox" class="fx-all" title="Marcar os mostrados"${page.length && page.every(id => F.sel.has(id)) ? ' checked' : ''}><i></i></label></th>${sth('fora', 'nome', 'Item')}${sth('fora', 'id', 'ID', 'c-id')}${sth('fora', 'tipo', h ? 'Grupo · tipo' : 'Tipo', 'c-tp')}${sth('fora', 'nivel', 'Nível', 'r c-lv')}<th class="r c-add"></th></tr></thead>`;
	const tb = document.createElement('tbody');
	for (const id of page) tb.append(foraRow(id));
	table.append(tb);
	const box = $('.ix-list');
	const y = keep ? box.scrollTop : 0;   // replaceChildren esvazia a lista e a rolagem vai a zero
	const empty = ids.length ? 'Nada encontrado com esse filtro.' : h ? 'Nenhum item oculto. Use “Ocultar” nas listas Fora das caixas.' : 'Nenhum item fora das caixas.';
	const parts = [list.length ? table : Object.assign(document.createElement('div'), { className: 'ui-empty', style: 'padding:30px;text-align:center', textContent: empty })];
	if (list.length > F.show) {
		const more = document.createElement('div');
		more.className = 'fx-more';
		more.innerHTML = `<button class="ui-btn sm" data-fmore>Mostrar mais ${fmt(Math.min(FPAGE, list.length - F.show))} (faltam ${fmt(list.length - F.show)})</button>`;
		parts.push(more);
	}
	box.replaceChildren(...parts);
	box.scrollTop = y;
	const nh = h ? 0 : foraIds[F.cat].length - ids.length;
	$('.ix-sum').innerHTML = `<span><b>${fmt(ids.length)}</b> ${h ? 'ocultos' : 'fora das caixas'}${list.length !== ids.length ? ` · ${fmt(list.length)} com o filtro` : ''} · mostrando ${fmt(page.length)}${nh ? ` · ${fmt(nh)} ocultos` : ''}</span><span class="grow"></span>${h ? '' : `<span class="ui-muted fx-dest">Destino: ${esc(destName())}</span>`}`;
	foraBulk();
}

function foraBulk() {
	const bar = $('.fx-bulk');
	if (!bar) return;
	// ocultar, mostrar de novo e marcar não precisam de GM; só "Adicionar no destino" grava nas caixas
	bulkState(bar, F.sel.size, ['[data-fbulk="hide"]', '[data-fbulk="unhide"]', '[data-fbulk="all"]', '[data-fbulk="none"]']);
	const all = bar.querySelector('[data-fbulk="all"]');
	all.title = `Marca os ${fmt(F.list.length)} itens da lista com a busca e o filtro de agora`;
	if (F.sel.size && F.list.length <= F.sel.size) all.disabled = true;
	const s = $('.fx-dest');
	if (s) s.textContent = `Destino: ${destName()}`;
}

/** Clique em qualquer parte da linha (menos botões, campos e chaves) marca/desmarca a seleção dela; o 'change' da caixa faz o resto. */
function rowToggle(t) {
	const tr = t.closest('.ix-list tbody tr[data-id]');
	if (!tr || t.closest('button, input, select, label, a, .ui-num, .ui-switch, .islot')) return false;
	const ck = tr.querySelector('[data-fsel], [data-sel]');
	if (!ck || ck.disabled) return false;
	ck.checked = !ck.checked;
	ck.dispatchEvent(new Event('change', { bubbles: true }));
	return true;
}

/** Esconde (ou devolve) itens das listas Fora das caixas; a lista aberta fica onde estava. */
function foraHide(ids, on) {
	if (!ids.length) return;
	const h = hidden();
	for (const id of ids) { if (on) h.add(id); else h.delete(id); F.sel.delete(id); }
	saveHidden();
	const n = ids.length;
	msg(on ? `${n === 1 ? '1 item oculto' : `${fmt(n)} itens ocultos`}. Recupere em Fora das caixas → Ocultos.`
		: `${n === 1 ? '1 item voltou' : `${fmt(n)} itens voltaram`} para a lista.`, 'ok');
	drawBoxSide();
	drawForaPos();
	drawForaList(true);
}

/** Põe os itens na caixa de destino (pedido `add` em lotes) e tira da lista de fora. */
async function foraAdd(ids) {
	if (!gm || !ids.length || busy || isHid()) return;
	const by = new Map();
	for (const id of ids) { const d = destOf(id); if (!by.has(d)) by.set(d, []); by.get(d).push(id); }
	busy = true;
	msg('Gravando…');
	let n = 0;
	const added = new Set();
	try {
		const step = lote(20, 1000);
		for (const [box, list] of by) {
			for (let i = 0; i < list.length; i += step) n += (await call(`add ${box} ${list.slice(i, i + step).join(',')}`)).n;
			for (const key of [...rowCache.keys()]) if (key.startsWith(`${box}:`)) rowCache.delete(key);
			const has = new Set((await pool(box, true)).map(r => r[0]));
			for (const id of list) if (has.has(id)) added.add(id);
		}
		stats = await call('stats');
		const where = [...by.keys()].map(k => BOX[k].t).join(' e ');
		msg(n ? `${n === 1 ? '1 item adicionado' : `${fmt(n)} itens adicionados`} em ${where}.` : 'Nada adicionado: o servidor não aceitou esses itens.', n ? 'ok' : 'warn');
	} catch (e) {
		msg(e.message || String(e), 'bad');
	}
	busy = false;
	if (added.size) {
		for (const c of Object.keys(foraIds)) foraIds[c] = foraIds[c].filter(id => !added.has(id));
		for (const id of added) foraOut.delete(id);
	}
	for (const id of added) F.sel.delete(id);
	drawBoxSide();
	tabs();
	if (isFora(bx)) { drawForaPos(); drawForaList(true); }
}

// ------------------------------------------------------------------ visual do item (ItemVisual, cobre a sub-janela)
const visual = ItemVisual.attach(() => $('.cx-items'), { fail: text => msg(text, 'bad') });
const viewSprite = id => visual.open(id);
const closeViewer = () => visual.close();

// ------------------------------------------------------------------ Adicionar item (ItemPicker: vários de uma vez, de qualquer tipo)
let picker = null, pickFilter = '';   // o filtro de caixas fica para a próxima vez
function openPick() {
	const box = $('.pick'), def = BOX[bx], has = new Set((pools.get(bx) || []).map(r => r[0]));
	box.innerHTML = `<div class="box"><h3>Adicionar itens: ${esc(def.t)}</h3>${ItemPicker.HTML}
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost pk-close">Cancelar</button><button class="ui-btn pri pk-go" disabled>Adicionar</button></div></div>`;
	box.hidden = false;
	UiTheme.searchAll?.(box);
	const go = box.querySelector('.pk-go');
	let from = null;   // em que caixas cada item já vem (#1162): chega depois, com o lugar já reservado
	picker = ItemPicker.attach(box.firstElementChild, { taken: id => (has.has(id) ? 'já está' : CaixasApi.refuses(def, id)), changed: chosen => { go.disabled = !chosen.size; },
		side: id => from?.icons(id), filters: CaixasApi.ORIGIN_FILTERS(() => from), filter: pickFilter, filtered: v => { pickFilter = v; } });
	const mine = picker;
	CaixasApi.origins().then(o => { if (picker === mine) { from = o; mine.ready(); } }, e => { if (picker === mine) msg(`Não consegui ler em que caixas os itens já vêm: ${e.message}`, 'warn'); });
	picker.focus();
}
// ------------------------------------------------------------------ administrar caixa do jogo (#1163)
const J = { all: [], why: [], q: '', cash: true, can: true };
async function openJogo() {
	const box = $('.pick');
	box.innerHTML = `<div class="box"><h3>Administrar caixa do jogo</h3>
		<div class="ip-flt"><input class="jg-q" data-ui-search placeholder="Nome ou ID da caixa" value="${esc(J.q)}"><button class="ui-chip${J.cash ? ' on' : ''}" data-jf="cash">Só da loja de cash</button><button class="ui-chip${J.can ? ' on' : ''}" data-jf="can">Só as que dá para trazer</button><span class="hint jg-n">&nbsp;</span></div>
		<div class="hint jg-hint">A lista dela vem para cá com as mesmas chances do jogo, e você muda o que quiser. Dá para voltar ao original quando quiser.</div>
		<div class="ip-list jg-list"><div class="ui-empty" style="padding:30px"><span class="ui-spinner"></span></div></div>
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost pk-close">Fechar</button></div></div>`;
	box.hidden = false;
	UiTheme.searchAll?.(box);
	const list = box.querySelector('.jg-list');
	box.querySelector('.jg-q').focus({ preventScroll: true });
	try {
		const got = await call('jogo', 20000);
		J.why = got.w;
		J.all = got.b.map(([id, why, n, cash]) => ({ id, why, n, cash, find: `${id} ${name(id).toLowerCase()}`, row: null })).sort((a, b) => coll.compare(name(a.id), name(b.id)) || a.id - b.id);
	} catch (e) { if (list.isConnected) list.innerHTML = `<div class="ui-empty" style="padding:30px">${esc(e.message)}</div>`; return; }
	if (list.isConnected) drawJogo();
}
function drawJogo() {
	const list = $('.jg-list');
	if (!list) return;
	const q = J.q.trim().toLowerCase(), hits = J.all.filter(x => (!J.cash || x.cash) && (!J.can || x.why < 0) && (!q || x.find.includes(q)));
	for (const x of hits) {
		if (x.row) continue;
		const r = x.row = document.createElement('div'), why = J.why[x.why] || '';
		r.className = 'ip-row jg-row';
		r.append(itemCell(x.id));
		r.insertAdjacentHTML('beforeend', `<span class="r">${fmt(x.n)} ${x.n === 1 ? 'item' : 'itens'}</span><span class="r">${x.cash ? 'loja de cash' : ''}</span><span class="jg-act">${x.why < 0
			? `<button class="ui-btn sm" data-assumir="${x.id}">Trazer para cá</button>` : `<span class="jg-why" title="${esc(why)}">${esc(why[0]?.toUpperCase() + why.slice(1))}</span>`}</span>`);
	}
	list.replaceChildren(...hits.map(x => x.row));
	if (!hits.length) list.innerHTML = '<div class="ui-empty" style="padding:30px">Nenhuma caixa com esse filtro.</div>';
	$('.jg-n').textContent = `${fmt(hits.length)} de ${fmt(J.all.length)}`;
}
/** Traz a caixa do jogo para cá (`on`) ou a devolve ao jogo. As mudanças de regra ainda não salvas não se perdem: pede para salvar antes. */
async function assume(id, on) {
	if (!gm || busy) return;
	if (Object.keys(cur).some(changed)) { msg('Salve ou desfaça as mudanças antes.', 'warn'); return; }
	busy = true;
	msg('Gravando…');
	let done = false;
	try { await call(`${on ? 'assumir' : 'soltar'} ${id}`, 15000); done = true; } catch (e) { msg(e.message || String(e), 'bad'); }
	busy = false;
	if (!done) return;
	pools.delete(String(id)); readLists.delete(String(id)); foraIds = null;
	for (const key of [...rowCache.keys()]) if (key.startsWith(`${id}:`)) rowCache.delete(key);
	closePick();
	tab = on ? `n${id}` : 'geral';
	await load();
	CaixasApi.changed('janela');
	msg(on ? `${name(id)}: a lista veio para cá, com as chances do jogo.` : `${name(id)} voltou ao original do jogo.`, 'ok');
}

function closePick() { picker?.close(); picker = null; const box = $('.pick'); box.hidden = true; box.replaceChildren(); }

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
		CaixasApi.learn(r);
		setBoxes();
		saved = r.c;
		DEF = r.d || {}; LO = r.lo || {}; HI = r.hi || {};
		cur = { ...saved };
		stats = await call('stats');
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
		// Pelo chat (254 bytes) no máximo 8 chaves por pedido; pela ponte por pacote (#776), todas de uma vez.
		const step = lote(8, 200);
		for (let i = 0; i < keys.length; i += step) saved = (await call(`set ${keys.slice(i, i + step).map(k => `${k} ${cur[k]}`).join(' ')}`)).c;
		cur = { ...saved, ...Object.fromEntries(Object.keys(cur).filter(k => !(k in saved)).map(k => [k, cur[k]])) };
		busy = false;
		simKey = '';  // o simulador usa os valores salvos: pergunta de novo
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
win.setTransport = fn => { CaixasApi.setTransport(fn); };
win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
	load();
};
/** Abre direto numa caixa criada (aba dela) e, com `list`, na lista de itens de qualquer caixa (Editor de itens, #943). */
win.openBox = async function (k, list = true) {
	if (!this.__active) this.append();
	else this.focus?.();
	await load();
	if (!BOX[k]) return;
	if (BOX[k].own) { tab = `n${k}`; draw(); }
	if (list) openBox(k);
};
win.close = function () {
	const done = () => { closeViewer(); closePick(); $('.cx-items').hidden = true; this.remove(); };
	if (Object.keys(cur).some(changed)) dlg('Sair sem salvar?', 'Há mudanças que não foram salvas.', [['Voltar', 'ghost'], ['Descartar', 'danger', () => { cur = { ...saved }; done(); }]]);
	else done();
};
win.toggle = function () { if (this.__active) this.close(); else this.open(); };

let resizer = null;

win.init = function () {
	// redimensionar pelas 4 bordas e 4 cantos (WinResize, #1016)
	resizer = WinResize.attach(this, { box: () => $('#CaixasWindow'), prefs: sizePrefs, min: MIN });
	resizer.apply();
	const w0 = sizePrefs.w || SIZE.w;
	this._host.style.left = `${Math.max(0, (window.innerWidth - Math.min(w0, window.innerWidth - 20)) / 2)}px`;
	this._host.style.top = '40px';
	this.draggable('.cx-title');
	const root = this.getRoot();
	$('.cx-close').addEventListener('click', () => this.close());
	$('.cx-save').addEventListener('click', save);
	$('.cx-undo').addEventListener('click', () => { cur = { ...saved }; draw(); msg(''); });
	$('.cx-reset').addEventListener('click', () => {
		const t = tabOf(tab);
		if (!t?.keys) return;
		dlg('Restaurar padrões', `Voltar <b>${t.t}</b> aos valores padrão? Só muda na tela; vale depois de Salvar.`,
			[['Cancelar', 'ghost'], ['Restaurar', 'pri', () => { for (const k of tabKeys(t)) if (k in DEF) cur[k] = DEF[k]; draw(); }]]);
	});
	$('.cx-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b?.dataset.tab === 'nova') newBox(); else if (b?.dataset.tab === 'jogo') openJogo(); else if (b) { tab = b.dataset.tab; $('.cx-main').scrollTop = 0; draw(); } });
	$('.ix-close').addEventListener('click', () => { closeViewer(); $('.cx-items').hidden = true; draw(); });

	root.addEventListener('click', e => {
		const t = e.target;
		const sh = t.closest('th[data-sort]');
		if (sh) {
			const st = clickSort(sh);
			if (st === 'fora') { F.show = FPAGE; return drawForaList(); }
			if (st === 'box') return sortBox($('.ix-list tbody'));
			if (st === 'sim') { const w = new Map(simRows.map(r => [r[0], r[1]])); return sortBody(simTable?.tBodies[0], cmpBy('sim', id => w.get(id) || 0)); }
			if (st === 'read') { const tb = sh.closest('table').tBodies[0]; return sortBody(tb, cmpBy('read', id => tb.querySelector(`tr[data-id="${id}"]`)?._w || 0)); }
			return;
		}
		const ei = t.closest('[data-edit-item]'); if (ei) return globalThis.__itemEditor?.open(Number(tab.slice(1)), ei.dataset.editItem);
		const ob = t.closest('[data-open-box]'); if (ob) return openBox(ob.dataset.openBox);
		const go = t.closest('[data-go]'); if (go) { tab = go.dataset.go; draw(); return; }
		const st = t.closest('[data-set]'); if (st) return setKey(st.dataset.set, Number(st.dataset.v));
		const nb = t.closest('.cx-main .ui-num button'); if (nb) {
			const box = nb.parentElement, k = box.dataset.k, step = Number(box.dataset.step);
			return setKey(k, Math.max(0, cur[k] + Number(nb.dataset.d) * step));
		}
		if (t.closest('.cx-items')) {
			const b = t.closest('[data-bx]'); if (b) { bx = b.dataset.bx; bq = ''; bsel.clear(); drawBoxSide(); if (isFora(bx)) drawFora(); else drawBox(); return; }
			const sl = t.closest('.ix-list .islot'); if (sl) return slotVisual(Number(sl.closest('tr[data-id]')?.dataset.id));
			if (isFora(bx)) {
				const fa = t.closest('[data-fadd]'); if (fa) return foraAdd([Number(fa.dataset.fadd)]);
				const fh = t.closest('[data-fhide]'); if (fh) return foraHide([Number(fh.dataset.fhide)], true);
				const fu = t.closest('[data-funhide]'); if (fu) return foraHide([Number(fu.dataset.funhide)], false);
				if (t.closest('[data-fmore]')) { F.show += FPAGE; return drawForaList(true); }
				const fb = t.closest('[data-fbulk]'); if (fb) {
					if (fb.dataset.fbulk === 'add') return foraAdd([...F.sel]);
					if (fb.dataset.fbulk === 'hide' || fb.dataset.fbulk === 'unhide') return foraHide([...F.sel], fb.dataset.fbulk === 'hide');
					if (fb.dataset.fbulk === 'all') { for (const id of F.list) F.sel.add(id); return drawForaList(true); }
					F.sel.clear(); return drawForaList(true);
				}
				rowToggle(t);
				return;
			}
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
			if (rowToggle(t)) return;
		}
		if (t.closest('.pk-close')) return closePick();
		const as = t.closest('[data-assumir]'); if (as) return assume(Number(as.dataset.assumir), true);
		const jf = t.closest('[data-jf]'); if (jf) { J[jf.dataset.jf] = !J[jf.dataset.jf]; jf.classList.toggle('on', J[jf.dataset.jf]); return drawJogo(); }
		if (t.closest('[data-soltar]')) { const id = Number(tab.slice(1)); return dlg('Voltar ao original', `Devolver <b>${esc(name(id))}</b> ao jogo? A lista daqui é apagada, e a caixa volta a sortear como antes.`, [['Cancelar', 'ghost'], ['Voltar ao original', 'danger', () => assume(id, false)]]); }
		if (t.closest('.pk-go') && picker) { const ids = [...picker.chosen]; closePick(); edit('add', ids); }
	});
	root.addEventListener('change', e => {
		const t = e.target;
		if (t.matches('.cx-main input[type=checkbox][data-k]')) return setKey(t.dataset.k, t.checked ? 1 : 0);
		if (t.matches('.cx-main .lvin')) { const v = parseInt(t.value, 10); if (Number.isFinite(v)) setKey(t.dataset.k, Math.max(0, v)); else draw(); return; }
		const nb = t.closest('.cx-main .ui-num'); if (nb) { const v = numValue(nb, t.value); if (v !== null) setKey(nb.dataset.k, v); else draw(); return; }
		if (t.matches('[data-sk]')) return setKey(t.dataset.sk, Number(t.value));
		if (t.matches('[data-q]')) return setQty(t);
		if (t.matches('.sim-cls')) { SIM[t.dataset.box].cls = Number(t.value); SIM[t.dataset.box].touched = true; return simulate(t.dataset.box); }
		if (t.matches('[data-fsel]')) { const id = Number(t.closest('tr').dataset.id); if (t.checked) F.sel.add(id); else F.sel.delete(id); return foraBulk(); }
		if (t.matches('.fx-all')) { for (const id of F.list.slice(0, F.show)) { if (t.checked) F.sel.add(id); else F.sel.delete(id); } return drawForaList(true); }
		if (t.matches('[data-fpos]')) { F.pos = t.value; F.show = FPAGE; return drawForaList(); }
		if (t.matches('[data-fspr]')) { F.spr = t.value; F.show = FPAGE; return drawForaList(); }
		if (t.matches('[data-bspr]')) { bspr = t.value; return refreshBox(); }
		if (t.matches('[data-fdest]')) { F.dest[F.cat] = t.value; return foraBulk(); }
		if (t.matches('[data-sel]')) { const id = Number(t.closest('tr').dataset.id); if (t.checked) bsel.add(id); else bsel.delete(id); return refreshBox(); }
		if (t.matches('.ix-all')) { for (const tr of $('.ix-list').querySelectorAll('tr[data-id]')) if (tr.style.display !== 'none') { const id = Number(tr.dataset.id); if (t.checked) bsel.add(id); else bsel.delete(id); } return refreshBox(); }
		if (t.matches('[data-act]')) return edit('on', [Number(t.closest('tr').dataset.id)], t.checked ? 1 : 0);
		if (t.closest('[data-bw]')) { const v = parseInt(t.value, 10); if (Number.isFinite(v) && v >= 0) return edit('w', [Number(t.closest('tr').dataset.id)], v); return refreshBox(); }
		if (t.matches('.bk-mv') && t.value) return edit('move', [...bsel], t.value);
	});
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches('.sim-lv')) { const box = t.dataset.box; SIM[box].lv = Number(t.value); t.nextElementSibling.textContent = t.value; return simulate(box); }
		if (t.matches('[data-simq]')) { const box = t.dataset.simq; SIM[box].q = t.value; clearTimeout(t._r); t._r = setTimeout(() => drawSim(box), 150); return; }
		if (t.matches('[data-flv]')) { F[t.dataset.flv] = Math.max(0, parseInt(t.value, 10) || 0); F.show = FPAGE; clearTimeout(ixTimer); ixTimer = setTimeout(drawForaList, 150); return; }
		if (t.matches('[data-blv]')) { if (t.dataset.blv === 'lo') blo = Math.max(0, parseInt(t.value, 10) || 0); else bhi = Math.max(0, parseInt(t.value, 10) || 0); clearTimeout(ixTimer); ixTimer = setTimeout(() => refreshBox(), 150); return; }
		if (t.matches('.jg-q')) { J.q = t.value; clearTimeout(ixTimer); ixTimer = setTimeout(drawJogo, 150); return; }
		if (t.matches('[data-fq]')) { F.q = t.value; F.show = FPAGE; clearTimeout(ixTimer); ixTimer = setTimeout(drawForaList, 150); return; }
		if (t.matches('[data-bq]')) { bq = t.value; clearTimeout(ixTimer); ixTimer = setTimeout(() => refreshBox(), 150); return; }
	});
};
// Lista mudada pela aba Caixas do Editor de itens: o que está guardado aqui não vale mais.
CaixasApi.onChange(who => {
	if (who === 'janela') return;
	pools.clear(); readLists.clear(); rowCache.clear(); foraIds = null;
	if (!win.__active || busy) return;
	const list = !$('.cx-items').hidden;
	if (!Object.keys(cur).some(changed)) load().then(() => { if (list) { drawBoxSide(); if (isFora(bx) || !BOX[bx]) return; drawBox(); } });
});
// Item mudado no Editor de itens: nome, tipo e, se é caixa, a própria caixa.
ItemEditLive.onChange(ids => {
	foraCat = null; foraIds = null;
	const set = new Set(ids.map(String));
	for (const key of [...rowCache.keys()]) if (set.has(key.split(':')[1])) rowCache.delete(key);
	for (const key of [...fRows.keys()]) if (set.has(key.split(':')[1])) fRows.delete(key);
	for (const id of ids) { fFind.delete(id); fType.delete(id); }
	readLists.clear();
	if (ids.some(id => (id >= 2900000 && id <= 2999999) || BOX[id]) && win.__active && !Object.keys(cur).some(changed) && !busy) load();
});
win.onAppend = function () { resizer?.apply(); };  // tamanho guardado, sem passar da tela
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (visual.active) closeViewer();
	else if (!$('.cx-dlg').hidden) $('.cx-dlg').hidden = true;
	else if (!$('.pick').hidden) closePick();
	else if (!$('.cx-items').hidden) { $('.cx-items').hidden = true; draw(); }
	else this.close();
	return false;
};

export default UIManager.addComponent(win);
