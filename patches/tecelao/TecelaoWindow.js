/**
 * Janela Tecelão (épico 91): faz os visuais que não se consegue, com tecidos de fios raros de monstros. Prévia aprovada: ro-source/docs/tecelao/preview.html.
 * Contas e pedidos: Tecelao.js. Peças de tela divididas com o Ferreiro: OficioTela.js. Servidor: tecelao.cpp (protocolo no .hpp). Instalado por scripts/mochila/tecelao.py.
 *
 * Nada muda de lugar: as quatro abas estão sempre montadas, cada painel tem altura fixa, e o que não vale fica desligado.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import { DUST, ZENY, animaNoHover, desenha, esc, fillSlots, fmt, fold, gira, horas, ing, linhaNivel, maisDoItem, palco, quanto, slot, tile, xpDe, zen } from 'UI/Components/CraftKit/OficioTela.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import T from './Tecelao.js';
import { tecnicas, topics } from './TecelaoGuia.js';
import html from './TecelaoWindow.html?raw';
import base from 'UI/Components/CraftKit/OficioTela.css?raw';
import css from './TecelaoWindow.css?raw';

const win = new GUIComponent('TecelaoWindow', OficioKit.CSS + base + css);
win.render = () => html.replace('<!--OFICIO-->', OficioKit.topo('Tecelão', false));

const icon = new GUIComponent('TecelaoIcon', ':host{--ui-mod:#b56a9c;right:3px;top:271px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Tecelão"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M5 4h9M5 20h9M6.5 4v16M12.5 4v16"/><path style="stroke:var(--ui-gold)" d="M6.5 8.5h6M6.5 12h6M6.5 15.5h6c5 0 2-8 7-9"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('TecelaoWindow', { x: 240, y: 80, w: 0, h: 0, max: false, hotkey: null, kafra: true, tab: 'vis', falta: true, group: 'raro', meta: [], veio: false }, 1.0);
const save = () => prefs.save?.();
prefs.group ??= 'raro';   // preferência salva antes de existir
T.prefs.kafra = prefs.kafra;
const S = { q: '', lug: '', tec: '', vis: 0, t: 0, n: 1, de: 0, para: 0, tn: 1, df: new Set(), pano: 0 };
let keepOpen = false, busy = false, failed = '', resizer = null, maxer = null, guide = null, keyControl = null, vlist = null;

const LUGAR = Armario.PLACES.map(p => p.name);
const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const say = (text, tone = 'ok') => UiTheme.winToast(win, text, tone);
const setHTML = (box, text) => { const top = box.scrollTop; box.innerHTML = text; fillSlots(box); box.scrollTop = top; };
const vazio = t => `<div class="ui-empty">${t}</div>`;
const linha = ([m, n]) => ing(m, n, { nome: T.nome(m), tem: T.have(m), onde: T.origem(m) });
const raro = id => T.visuais.get(id)?.raro || 0;   // 0 comum, 1 raro, 2 lendário
const RARO_CLS = ['visual', 'apelao', 'lendario'], corDe = id => [T.tecDe(id), 3, 4][raro(id)];
const etiqueta = id => `<span class="ui-tag fx ${RARO_CLS[raro(id)]}">${T.RARO[raro(id)]}</span>`;
const lugarDe = id => Armario.look(id)?.p ?? 0;
const MK = [['·', 'Falta tecido'], ['!', 'Dá para fazer'], ['✓', 'Já está no Armário']];

// ---------------------------------------------------------------- Visuais
function painel() {
	const box = $('.te-vrec'), id = S.vis;
	if (!T.visuais.has(id)) { box.innerHTML = `<div class="ui-panel fe-scroll">${vazio('Escolha um visual.')}</div>`; return; }
	const m = T.pede(id), ft = T.falta(m), ja = T.tem(id), goal = prefs.meta.includes(id), a = T.abates(id);
	const why = T.longe() ? 'Só dá para fazer perto do tecelão.' : ft.length ? `Falta: ${ft.map(([x]) => T.nome(x)).join(', ')}.` : '';
	setHTML(box, `<div class="fe-rh">${slot(id)}<span><b class="cut">${esc(T.nome(id))}</b><small class="cut">${LUGAR[lugarDe(id)]}${ja ? ' · já está no Armário' : ''}</small></span>${etiqueta(id)}</div>
		<div class="fe-look" style="height:200px">${palco(300, 190)}</div>
		<div class="fe-src"><span class="cut"><b>Do zero:</b> ${fmt(a)} mortes do monstro certo</span><span class="cut">${horas(a)} h de caça, ou ${horas(a / 3)} h com gum</span></div>
		<div class="ui-panel fe-scroll">${m.map(linha).join('')}</div>
		<div class="fe-why">${esc(why) || (ja ? 'Fazer de novo dá só o item.' : Armario.isFx(lugarDe(id)) ? 'Tudo pronto. Entra no Armário, e a carta fica com você.' : 'Tudo pronto. Nunca falha.')}</div>
		<div class="fe-acts"><button class="ui-btn pri" data-make="${id}" ${why || busy ? 'disabled' : ''}>Fazer</button><button class="ui-btn ${goal ? 'on' : ''}" data-goal="${id}">${goal ? 'Na meta ✓' : 'Pôr na meta'}</button></div>`);
	gira(box.querySelector('.fe-look'), id);
}
const FX_GRUPO = { [Armario.EFFECT]: 'efeito', [Armario.PRINT]: 'pegada' };
const CUSTO = ['Comuns: pedem um tecido só', 'Raros: pedem os três tecidos', 'Lendários: pedem o Eclipse Brocade, com fio da Dawn and Dusk'];
/** Título do grupo de efeitos ou de pegadas: diz o que pedem enquanto todos têm a mesma raridade (o administrador pode mudar cada um). */
function fxTitle(k, ids) {
	const name = k === 'efeito' ? 'Efeitos' : 'Pegadas', r = raro(ids[0]), par = [['comuns, pedem um tecido só', 'raros, pedem os três tecidos', 'lendários, pedem o Eclipse Brocade'], ['comuns, pedem um tecido só', 'raras, pedem os três tecidos', 'lendárias, pedem o Eclipse Brocade']];
	return ids.length && ids.every(id => raro(id) === r) ? `${name}: ${par[k === 'efeito' ? 0 : 1][r]}` : name;
}
/** Os grupos da lista: [{ key, title, items }], ou null = sem grupos. */
function grupos(list) {
	const de = (keys, of, title) => keys.map(k => ({ key: `${prefs.group}${k}`, title: title(k), items: list.filter(id => of(id) === k) }));
	// efeito e pegada (#1719) têm grupo próprio, qualquer que seja a raridade
	if (prefs.group === 'raro') return de(['efeito', 'pegada', 2, 1, 0], id => FX_GRUPO[lugarDe(id)] || raro(id), k => (typeof k === 'number' ? CUSTO[k] : fxTitle(k, list.filter(id => FX_GRUPO[lugarDe(id)] === k))));
	if (prefs.group === 'tec') return de([4, 3, 0, 1, 2], corDe, k => (k === 3 ? 'Os três tecidos' : esc(T.nome(T.tecidos[k === 4 ? 3 : k]))));
	return prefs.group === 'lug' ? de(LUGAR.map((_l, n) => n), lugarDe, k => LUGAR[k]) : null;
}
function drawVis(keep = false) {
	const q = fold(S.q.trim()), all = [...T.visuais.values()].filter(p => p.on).map(p => p.id), have = all.filter(T.tem).length;
	const list = all.filter(id => (!prefs.falta || !T.tem(id)) && (!q || fold(T.nome(id)).includes(q) || String(id) === q) && (S.lug === '' || lugarDe(id) === +S.lug) && (S.tec === '' || corDe(id) === +S.tec))
		.sort((a, b) => T.nome(a).localeCompare(T.nome(b), 'pt-BR'));
	if (!T.visuais.get(S.vis)?.on) S.vis = list[0] || 0;
	vlist.set(list, keep, grupos(list));
	$('.te-vn').textContent = `Mostrando ${fmt(list.length)}. O Tecelão faz ${fmt(all.length)}: você tem ${fmt(have)} e faltam ${fmt(all.length - have)}.${T.st.admin ? ' Clique direito: raridade, desativar e tirar da lista.' : ''}`;
	painel();
}

// ---------------------------------------------------------------- Tear
function drawTear() {
	const nomes = k => (k === 3 ? T.pedeTec(3).filter(([m]) => m !== DUST).map(([m]) => m) : T.fios.filter(f => f.tec === k).map(f => f.id)).map(m => esc(T.nome(m))).join(' + ');
	setHTML($('.te-tecs'), T.tecidos.map((t, k) => `<div class="tc c${k === 3 ? 4 : k} ${k === S.t ? 'on' : ''}" data-tec="${k}"><div class="te-h">${slot(t)}<span><b class="cut">${esc(T.nome(t))}</b><small class="cut">${nomes(k)}</small></span></div><div class="f"><small>dá para ${fmt(T.dapara(k))}</small><span class="num">você tem ${fmt(T.have(t))}</span></div></div>`).join(''));
	setHTML($('.te-fios'), `<div class="te-grid">${T.tecidos.map((_t, k) => `<div class="te-par">${T.fios.filter(f => f.tec === k).map(f => `<div class="fio c${k === 3 ? 4 : k}"><div class="te-h">${slot(f.id)}<span><b class="cut">${esc(T.nome(f.id))}</b><small class="cut">você tem ${fmt(T.have(f.id))}</small></span></div><div class="te-kv">${f.mobs.length ? `<span>Cai de</span><b class="cut" title="${esc(T.mobs(f))}">${esc(T.mobs(f))}</b><span>Onde</span><span class="cut" title="${esc(T.onde(f))}">${esc(T.onde(f))}</span><span>Chance</span><span>1 em ${fmt(T.chanceFio())}</span>` : '<span>Vem de</span><b>Dawn and Dusk</b><span>Onde</span><span>Baú da vitória</span><span>Quantos</span><span>1, 2 ou 4</span>'}</div>${f.mobs.length ? `<button class="ui-btn sm" data-map="${f.mobs[0][1]}">Ver no Atlas</button>` : '<button class="ui-btn sm" data-dungeon="90004">Ver a dungeon</button>'}</div>`).join('')}</div>`).join('')}</div>`);
	drawTroca();
	drawDesfia();
	drawTrec();
}
/** Troca de fios (técnica do 30): o quadro fica sempre no lugar, desligado até o nível dela. */
const comuns = () => T.fios.filter(f => f.tec !== 3);
function drawTroca() {
	const l = comuns(), cada = T.tec('troca') || T.v('troca'), sabe = !!T.tec('troca');
	if (!l.some(f => f.id === S.de)) S.de = l[0]?.id || 0;
	if (!l.some(f => f.id === S.para) || S.para === S.de) S.para = l.find(f => f.id !== S.de)?.id || 0;
	const max = cada ? Math.floor(T.have(S.de) / cada) : 0, n = S.tn = Math.max(1, Math.min(999, S.tn)), opt = (now, fora) => l.map(f => `<option value="${f.id}" ${f.id === now ? 'selected' : ''} ${f.id === fora ? 'disabled' : ''}>${esc(T.nome(f.id))} (${fmt(T.have(f.id))})</option>`).join('');
	const why = !sabe ? `Técnica do nível ${T.nvTec('troca')} de Tecelão.` : T.longe() ? 'Só dá para trocar perto do tecelão.' : max < n ? `Falta fio: gasta ${fmt(cada * n)}.` : `Gasta ${fmt(cada * n)} ${T.nome(S.de)}.`;
	setHTML($('.te-troca'), `<div class="te-oh"><b>Troca de fios</b><small>${fmt(cada)} iguais por 1 de outro</small></div>
		<div class="te-ol">${slot(S.de, 'sm')}<span class="ui-select"><select data-tr="de" ${sabe ? '' : 'disabled'}>${opt(S.de)}</select></span><span>→</span>${slot(S.para, 'sm')}<span class="ui-select"><select data-tr="para" ${sabe ? '' : 'disabled'}>${opt(S.para, S.de)}</select></span></div>
		<div class="te-ol"><span class="ui-num"><button data-tn="-1" ${sabe ? '' : 'disabled'}>−</button><input class="te-tn" inputmode="numeric" value="${n}" ${sabe ? '' : 'disabled'}><button data-tn="1" ${sabe ? '' : 'disabled'}>+</button></span><small class="cut grow" title="${esc(why)}">${esc(why)}</small><button class="ui-btn pri" data-trocar ${sabe && !T.longe() && max >= n && !busy ? '' : 'disabled'}>Trocar</button></div>`);
}
/** Desfiar (técnica do 80): cada cópia da mochila é um ícone para marcar. */
function drawDesfia() {
	const cada = T.tec('desfia') || T.v('desfia') || 2, sabe = !!T.tec('desfia'), copias = Object.entries(T.st.desfia || {}).flatMap(([id, n]) => Array.from({ length: n }, (_x, i) => `${id}:${i}`));
	S.df = new Set([...S.df].filter(k => copias.includes(k)));
	const n = S.df.size, da = Math.floor(n / cada), why = !sabe ? `Técnica do nível ${T.nvTec('desfia')} de Tecelão.` : T.longe() ? 'Só dá para desfiar perto do tecelão.' : !copias.length ? 'Nada na mochila que você tenha feito aqui.' : !n ? `Marque de ${cada} em ${cada}.` : n % cada ? `Marque mais ${cada - n % cada}.` : `Vira ${fmt(da)} ${T.nome(T.tecidos[S.pano])}.`;
	setHTML($('.te-desf'), `<div class="te-oh"><b>Desfiar visuais</b><small>${fmt(cada)} que já estão no Armário viram 1 tecido</small></div>
		<div class="te-ol te-copias">${copias.map(k => `<span class="ar ${S.df.has(k) ? 'on' : ''}" data-df="${k}">${slot(+k.split(':')[0], 'sm')}</span>`).join('')}</div>
		<div class="te-ol"><span class="ui-seg te-panos">${T.tecidos.slice(0, 3).map((t, k) => `<button data-pano="${k}" class="${k === S.pano ? 'on' : ''}" title="${esc(T.nome(t))}" ${sabe ? '' : 'disabled'}><i class="te-bola c${k}"></i></button>`).join('')}</span><small class="cut grow" title="${esc(why)}">${esc(why)}</small><button class="ui-btn pri" data-desfiar ${sabe && !T.longe() && n && n % cada === 0 && !busy ? '' : 'disabled'}>Desfiar</button></div>`);
}
function drawTrec() {
	const k = S.t, t = T.tecidos[k], max = T.dapara(k), n = S.n = Math.max(1, Math.min(999, S.n)), a = T.abatesTec() * (k === 3 ? 2 : 1), uso = [...T.visuais.values()].filter(x => x.on && !T.tem(x.id) && (k === 3 ? x.raro === 2 : x.raro === 1 || (!x.raro && T.tecDe(x.id) === k))).length;
	const why = T.longe() ? 'Só dá para tecer perto do tecelão.' : max < n ? 'Falta fio ou Dust para essa quantidade.' : '';
	setHTML($('.te-trec'), `<div class="fe-rh">${slot(t)}<span><b class="cut">${esc(T.nome(t))}</b><small class="cut">usado em ${fmt(uso)} visuais que você não tem</small></span></div>
		<div class="fe-src"><span class="cut"><b>Do zero:</b> ${fmt(a)} mortes do monstro certo</span><span class="cut">${horas(a)} h de caça, ou ${horas(a / 3)} h com gum</span></div>
		<div class="ui-panel fe-scroll">${T.pedeTec(k, n).map(linha).join('')}</div>
		<div class="ui-panel te-box"><div><span>Quantos</span><span class="ui-num"><button data-n="-1">−</button><input class="te-n" inputmode="numeric" value="${n}"><button data-n="1">+</button></span><button class="ui-btn sm" data-n="max" ${max ? '' : 'disabled'}>Máximo</button><span class="grow"></span><small class="num">dá para ${fmt(max)}</small></div><div><small class="cut">Sai na hora e nunca falha. ${(T.st.extra / 10).toLocaleString('pt-BR')}% de chance de sair um a mais.</small></div></div>
		<div class="fe-why">${esc(why)}</div>
		<div class="fe-acts"><button class="ui-btn pri" data-tecer ${why || busy ? 'disabled' : ''}>Tecer</button><button class="ui-btn" data-ver="${k}">Ver os visuais</button></div>`);
}

// ---------------------------------------------------------------- Meta
function drawMeta() {
	const meta = prefs.meta.filter(id => T.visuais.has(id)), total = new Map();
	for (const id of meta) for (const [m, n] of T.pede(id)) total.set(m, (total.get(m) || 0) + n);
	const broc = T.tecidos[3] ? Math.max(0, (total.get(T.tecidos[3]) || 0) - T.have(T.tecidos[3])) : 0;
	if (broc) for (const [m, n] of T.pedeTec(3, broc)) if (T.tecidos.includes(m)) total.set(m, (total.get(m) || 0) + n);   // o brocado também pede tecido
	const falta = T.tecidos.map(t => Math.max(0, (total.get(t) || 0) - T.have(t))), nt = falta.reduce((a, b) => a + b, 0);
	const fios = T.fios.map(f => ({ f, q: falta[f.tec] * T.v(f.tec === 3 ? 'bfio' : 'fio'), h: T.have(f.id) })).filter(x => x.q), a = fios.reduce((n, x) => n + (x.f.mobs.length ? Math.max(0, x.q - x.h) : 0), 0) * T.chanceFio();
	const st = (t, v) => `<div class="ui-stat"><span>${t}</span><b>${v}</b></div>`;
	$('.te-stats').innerHTML = st('Visuais na meta', fmt(meta.length)) + st('Tecidos que faltam', fmt(nt)) + st('Mortes do monstro certo', fmt(a)) + st('Horas (com gum)', `${horas(a)} (${horas(a / 3)})`) + st('Dust e zeny', `${fmt((total.get(DUST) || 0) + nt * T.v('tdust'))} e ${zen(total.get(ZENY) || 0)}`);
	setHTML($('.te-goal'), meta.map(id => `<div class="goal">${slot(id)}<span style="min-width:0"><span class="cut">${esc(T.nome(id))}</span><small class="cut">${esc(T.pedeTxt(id))}</small></span>${etiqueta(id)}<button class="ui-iconbtn" data-goal="${id}" title="Tirar da meta">×</button></div>`).join('') || vazio('Nada na meta. Marque os visuais que você quer.'));
	setHTML($('.te-need'), !meta.length ? vazio('Aqui aparece onde caçar, do que mais falta para o que menos falta.') : fios.sort((x, y) => (y.q - y.h) - (x.q - x.h)).map(({ f, q, h }) => `<div class="need">${slot(f.id, 'sm')}<b class="cut">${esc(T.nome(f.id))}</b><div class="ui-progress ${h >= q ? 'ok' : ''}" style="--v:${Math.min(100, h / q * 100)}%"><i></i></div><span class="q num">${fmt(h)} / ${fmt(q)}</span><span class="cut" title="${esc(T.mobs(f))}">${esc(T.mobs(f) || 'Dawn and Dusk')}</span><small class="cut" title="${esc(T.onde(f))}">${esc(T.onde(f) || 'baú da vitória')}</small><button class="ui-btn sm" ${f.mobs.length ? `data-map="${f.mobs[0][1]}">Ver no Atlas` : 'data-dungeon="90004">Ver a dungeon'}</button></div>`).join('') || vazio('Você já tem tecido para tudo o que está na meta.'));
}

// ---------------------------------------------------------------- Nível (#1704)
/** EXP de cada feito, como no tecelao.cpp (EXP_TECIDO, EXP_BROCADO e EXP_VISUAL), antes do ajuste em %. */
const FEITOS = [['Tecido', 1500], ['Eclipse Brocade', 4000], ['Visual comum', 1000], ['Visual raro', 1800], ['Visual lendário', 6000]];
const pct = n => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
/** Chance de um tecido a mais num nível, em %: a conta do servidor. */
const chance = lv => Math.min(1000, T.v('extra') + T.v('extra_nv') * lv) / 10;
function drawNivel() {
	const s = T.st, tecs = tecnicas(T), marcos = [...new Set([1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, ...tecs.map(t => t[0])])].sort((a, b) => a - b), prox = marcos.find(n => n > s.lv), falta = n => Math.max(0, xpDe(n) - s.exp), alvo = prox || s.max, st = (t, v) => `<div class="ui-stat"><span>${t}</span><b class="num">${v}</b></div>`;
	$('.fe-nst').innerHTML = st('Próximo nível', s.lv < s.max ? `${fmt(s.next[1] - s.next[0])} de EXP` : 'nível máximo') + st('Tecido a mais', pct(s.extra / 10)) + st('No nível 100', pct(chance(100))) + st('Tecidos feitos', fmt(s.feitos[0])) + st('Visuais feitos', fmt(s.feitos[1]));
	setHTML($('.fe-linha'), linhaNivel(marcos.map(n => [n, `${tecs.filter(t => t[0] === n).map(t => `<span class="pill tq" title="${esc(t[2])}">${esc(t[1])}</span>`).join('')}<span class="pill te-ch">${pct(chance(n))} de um tecido a mais</span>${n === prox ? `<small class="num">· faltam ${fmt(falta(n))} de EXP</small>` : ''}`]), s.lv));
	setHTML($('.fe-tecs'), OficioKit.tecnicas(tecs, s.lv));
	$('.te-exp').innerHTML = `<div class="te-xl te-xh"><b>De onde vem a EXP</b><span>EXP</span><span>${s.lv < s.max ? `até o ${alvo}` : ''}</span></div>${FEITOS.map(([nome, xp]) => { const x = Math.floor(xp * T.v('exp') / 100); return `<div class="te-xl"><span>${nome}</span><span class="num">${fmt(x)}</span><span class="num">${s.lv < s.max && x ? fmt(Math.ceil(falta(alvo) / x)) : '–'}</span></div>`; }).join('')}`;
}

// ---------------------------------------------------------------- desenho geral
const DRAW = { vis: () => drawVis(true), tear: drawTear, nivel: drawNivel, meta: drawMeta };
function drawTop() {
	const s = T.st, near = $('.te-near'), n = OficioKit.npc(s.npc, { quem: 'tecelão', fazer: 'tecer e fazer visuais', admin: s.admin }), l = s.npc.l?.[0];
	const px = tecnicas(T).find(t => t[0] > s.lv);
	OficioKit.nivel(root(), { ...s, titulo: px ? `Nível ${px[0]}: ${px[1]}` : 'Tecelão' });
	root().querySelector('.ck-name').title = px ? `No nível ${px[0]} você aprende ${px[1]}. ${px[2]}` : '';
	near.disabled = !n || !l;
	near.textContent = !n ? 'Perto do tecelão' : l ? 'Ver onde está o tecelão' : 'Nenhum tecelão no mundo';
	near.title = n ? n.texto.replace(/<[^>]+>/g, '') : s.npc.on ? 'Dá para tecer e fazer visuais' : 'O servidor não pede um tecelão por perto';
	near.dataset.map = l && n ? l[1] : '';
	$('.te-goadm').disabled = !s.admin;
	$('.te-mc').textContent = prefs.meta.length;
}
function draw() {
	if (!win.__active) return;
	for (const b of $$('.te-tabs button')) b.classList.toggle('on', b.dataset.t === prefs.tab);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== prefs.tab;
	if (!T.st || !T.cat) {
		const box = $(`.fe-pane[data-p="${prefs.tab}"] .fe-rec`) || $('.te-goal');
		box.innerHTML = `<div class="ui-panel fe-scroll">${failed ? `<div class="ui-empty"><button class="ui-btn te-retry">${esc(/ligue|desligad/i.test(failed) ? failed : RETRY_TEXT)}</button></div>` : vazio('Lendo do servidor…')}</div>`;
		return;
	}
	drawTop();
	const sel = $('[data-f="tec"]');
	if (sel.dataset.v !== String(T.cat.v)) { sel.dataset.v = T.cat.v; sel.innerHTML = '<option value="">Todo tecido</option>' + T.tecidos.map((t, k) => `<option value="${k === 3 ? 4 : k}">${esc(T.nome(t))}</option>`).join('') + '<option value="3">Raros (os três)</option>'; sel.value = S.tec; }
	DRAW[prefs.tab]();
}
async function refresh() {
	failed = '';
	await loadRetry(() => T.load(), { alive: () => win.__active, onFail: e => { failed = e.message; draw(); } });
	if (!T.cat || prefs.veio) return;
	prefs.veio = true;   // uma vez: os visuais que estavam na meta do Ferreiro
	const old = Preferences.get('FerreiroWindow', { meta: [] }, 1.0).meta || [];
	prefs.meta = [...new Set([...prefs.meta, ...old.filter(id => T.visuais.has(id))])];
	save();
	draw();
}

// ---------------------------------------------------------------- ações
async function act(run) {
	if (busy) return;
	busy = true;
	draw();
	try { await run(); } catch (e) { say(e.message, 'bad'); }
	busy = false;
	await T.load().catch(() => {});
	draw();
}
const subiu = ([a, b]) => (b > a ? ` Tecelão no nível ${b}!` : '');
const origem = () => (prefs.kafra ? 1 : 0);
async function fazer(id) {
	const gasto = T.pede(id).map(([m, n]) => `${quanto(m, n)} ${m === DUST ? 'Dust' : m === ZENY ? 'zeny' : T.nome(m)}`).join(', ');
	if (!await UiTheme.winConfirm(win, { title: `Fazer ${T.nome(id)}?`, text: `Gasta ${gasto}. Não tem volta.${T.tem(id) ? ' Este visual já está no seu Armário.' : ''}`, ok: 'Fazer' })) return;
	await act(async () => {
		const r = await T.gastar(`fazer ${id} ${origem()}`);
		if (prefs.meta.includes(id)) { prefs.meta = prefs.meta.filter(x => x !== id); save(); }
		if (r.reg) await Armario.load().catch(() => {});
		say(`${T.nome(id)} feito.${r.reg ? ' Já está no Armário, e o item, na mochila.' : ' O item está na mochila.'}${r.volta ? ` Sobrou 1 ${T.nome(r.volta)}.` : ''}${subiu(r.lv)}`);
	});
}
const tecer = () => act(async () => {
	const r = await T.gastar(`tecer ${S.t} ${S.n} ${origem()}`);
	S.n = 1;
	say(`${fmt(r.n)} ${T.nome(r.item)} na mochila${r.extra ? `, ${fmt(r.extra)} a mais` : ''}, +${fmt(r.xp)} EXP.${subiu(r.lv)}`);
});
const trocar = () => act(async () => { const r = await T.gastar(`trocar ${S.de} ${S.para} ${S.tn} ${origem()}`); S.tn = 1; say(`${fmt(r.gastou)} ${T.nome(S.de)} viraram ${fmt(r.n)} ${T.nome(r.item)}.`); });
async function desfiar() {
	const ids = [...S.df].map(k => +k.split(':')[0]), da = ids.length / (T.tec('desfia') || 2), pano = T.nome(T.tecidos[S.pano]);
	if (!await UiTheme.winConfirm(win, { title: `Desfiar ${fmt(ids.length)} visuais?`, text: `${ids.map(T.nome).join(', ')} saem da mochila e viram ${fmt(da)} ${pano}. O desenho continua no Armário. Não tem volta.`, ok: 'Desfiar' })) return;
	await act(async () => { const r = await T.gastar(`desfiar ${S.pano} ${ids.join(',')}`); S.df.clear(); say(`${fmt(r.n)} ${T.nome(r.item)} na mochila.`); });
}
/** Clique direito num visual: o que dá para fazer com ele e, só para o administrador, a raridade e a lista (#1725). */
function menuVisual(event, id) {
	event.preventDefault();
	if (busy || !T.visuais.has(id)) return;
	S.vis = id;
	vlist.sync();
	painel();
	const ft = T.falta(T.pede(id)), por = T.longe() ? 'Só dá para fazer perto do tecelão' : ft.length ? `Falta: ${ft.map(([m]) => T.nome(m)).join(', ')}` : '';
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: T.nome(id) },
		{ label: 'Fazer…', icon: '🧵', disabled: !!por, hint: por, action: () => fazer(id) },
		{ label: prefs.meta.includes(id) ? 'Tirar da meta' : 'Pôr na meta', icon: '🎯', action: () => goal(id) },
		...(T.st.admin ? ['-',
			{ label: 'Raridade', icon: '★', note: T.RARO[raro(id)], submenu: T.menuRaro(id, raro(id), r => { const antes = raro(id); lista(`muda raro ${r} ${id}`, `${T.nome(id)} agora é ${T.RARO[r].toLowerCase()}.`, `muda raro ${antes} ${id}`); }) },
			{ label: 'Desativar', icon: '⏸', hint: 'Some da janela de todos e continua em Administrar → Na lista', action: () => lista(`muda on 0 ${id}`, `${T.nome(id)} desativado. Fica em Administrar → Na lista.`, `muda on 1 ${id}`) },
			{ label: 'Tirar da lista', icon: '×', danger: true, hint: 'O Tecelão deixa de fazer; volta para as Sugestões', action: () => lista(`tira ${id}`, `${T.nome(id)} saiu da lista do Tecelão.`, `incluir ${raro(id)} ${id}`) }] : []),
		...maisDoItem(id),
	], { wide: true });
}
/** Mudança na lista do Tecelão pelo clique direito: vale na hora para todos, e o aviso desfaz. */
const lista = (linha, feito, volta) => act(async () => {
	await T.ask(linha);
	UiTheme.winToast(win, feito, 'ok', 0, { label: 'Desfazer', run: () => act(async () => { await T.ask(volta); say('Desfeito.'); }) });
});
function goal(id) {
	const on = !prefs.meta.includes(id);
	prefs.meta = on ? [...prefs.meta, id] : prefs.meta.filter(x => x !== id);
	save();
	say(on ? `${T.nome(id)} entrou na meta.` : 'Saiu da meta.');
	draw();
}
T.onChange(() => draw());
Armario.onChange(() => { if (win.__active && T.st && !busy) draw(); });
Banco.onChange(() => { if (win.__active && T.st && !busy) draw(); });

// ---------------------------------------------------------------- janela
win.setTransport = T.setTransport;
/** "@@event tecelao catalogo" (o admin mudou a lista) e "npc 0|1" (chegou perto ou se afastou). */
win.serverEvent = function (text) {
	if (/^catalogo/.test(text)) T.catalogChanged();
	else if (/^npc/.test(text) && win.__active) T.load().catch(() => {});
};
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); Banco.load().catch(() => {}); if (!Armario.data) Armario.load().catch(() => {}); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Abre direto num visual. */
win.openAt = function (id) { this.open(); prefs.tab = 'vis'; S.vis = Number(id); draw(); };
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('.te-close')) win.close();
	else if (t('.te-help')) guide.open();
	else if (t('.te-retry')) { failed = ''; draw(); refresh(); }
	else if (t('button:disabled')) return;
	else if ((x = t('[data-t]'))) { prefs.tab = x.dataset.t; save(); draw(); }
	else if (!T.st) return;
	else if (t('.te-goadm')) globalThis.__tecelaoAdmin?.open();
	else if ((x = t('[data-make]'))) fazer(+x.dataset.make);
	else if ((x = t('[data-goal]'))) goal(+x.dataset.goal);
	else if (t('[data-tecer]')) tecer();
	else if (t('[data-trocar]')) trocar();
	else if (t('[data-desfiar]')) desfiar();
	else if ((x = t('[data-tn]'))) { S.tn += +x.dataset.tn; drawTroca(); }
	else if ((x = t('[data-df]'))) { const k = x.dataset.df; if (S.df.has(k)) S.df.delete(k); else S.df.add(k); drawDesfia(); }
	else if ((x = t('[data-pano]'))) { S.pano = +x.dataset.pano; drawDesfia(); }
	else if ((x = t('[data-ver]'))) { S.tec = x.dataset.ver === '3' ? '4' : x.dataset.ver; $('[data-f="tec"]').value = S.tec; prefs.tab = 'vis'; save(); draw(); }
	else if ((x = t('[data-n]'))) { S.n = x.dataset.n === 'max' ? T.dapara(S.t) : S.n + +x.dataset.n; drawTrec(); }
	else if ((x = t('[data-map]'))) { if (x.dataset.map) WorldData.actions?.open?.(x.dataset.map); }
	else if ((x = t('[data-dungeon]'))) globalThis.__dungeons?.open(+x.dataset.dungeon);
	else if ((x = t('[data-where]')) && !t('.islot')) { const id = +x.dataset.where, k = T.tecidos.indexOf(id), f = T.fios.find(y => y.id === id); if (k >= 0) { S.t = k; prefs.tab = 'tear'; draw(); } else if (f) WorldData.actions?.open?.(f.mobs[0][1]); else Banco.open(id); }
	else if ((x = t('[data-tec]')) && !t('.islot')) { S.t = +x.dataset.tec; S.n = 1; drawTear(); }
	else if ((x = t('.te-vlist [data-id]'))) { S.vis = +x.dataset.id; vlist.sync(); painel(); }
}
function onChange(event) {
	const n = event.target, f = n.dataset.f;
	if (n.classList.contains('te-kafra')) { prefs.kafra = T.prefs.kafra = n.checked; save(); T.load().catch(e => say(e.message, 'bad')); }
	else if (n.classList.contains('te-n')) { S.n = Number(n.value.replace(/\D/g, '')) || 1; drawTrec(); }
	else if (!T.st) return;
	else if (n.classList.contains('te-tn')) { S.tn = Number(n.value.replace(/\D/g, '')) || 1; drawTroca(); }
	else if (n.dataset.tr) { S[n.dataset.tr] = +n.value; drawTroca(); }
	else if (f === 'lug' || f === 'tec') { S[f] = n.value; drawVis(); }
	else if (f === 'group') { prefs.group = n.value; save(); drawVis(); }
	else if (f === 'falta') { prefs.falta = n.checked; save(); drawVis(); }
}
win.init = function () {
	const r = this.getRoot(), f = k => r.querySelector(`[data-f="${k}"]`);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.te-title');
	r.querySelector('.te-kafra').checked = prefs.kafra;
	f('lug').innerHTML = '<option value="">Todo lugar</option>' + LUGAR.map((l, n) => `<option value="${n}">${l}</option>`).join('');
	f('falta').checked = prefs.falta;
	f('group').value = prefs.group;
	vlist = VirtualList.attach(r.querySelector('.te-vlist'), { h: 118, w: 98, folga: 6, firme: true, settle: desenha, sync: (el, id) => el.classList.toggle('on', id === S.vis),
		empty: () => (prefs.falta ? 'Nenhum visual falta com esses filtros.' : 'Nenhum visual com esses filtros. O administrador pode incluir mais.'),
		make: id => { const m = T.marca(id); return tile(id, `<span class="mk m${m}" title="${MK[m][1]}">${MK[m][0]}</span>`); } });
	animaNoHover(r.querySelector('.te-vlist'));
	guide = WinGuide.attach(win, { title: 'Como funciona o Tecelão', topics: () => topics(T), paint: fillSlots, go: where => { if (where.startsWith('map:')) WorldData.actions?.open?.(where.slice(4)); else { prefs.tab = where; draw(); } } });
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.querySelector('.te-vlist').addEventListener('contextmenu', event => { const x = event.target.closest('[data-id]'); if (x && T.st) menuVisual(event, +x.dataset.id); });
	let typing = 0;
	r.addEventListener('input', event => { if (event.target.dataset.f !== 'q') return; S.q = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active && T.st) drawVis(); }, 150); });
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	const box = () => r.querySelector('#TecelaoWindow');
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1180, h: 740 }, onResize: () => vlist.paint() });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply(), onChange: () => vlist.paint() });
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.te-key'), clear: r.querySelector('.te-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	guide?.close();
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};
/** Troca de personagem do grupo: a mochila é de outro; nível, Kafra e Armário são da conta. */
win.onTrocaPersonagem = function () { T.forget(); S.df.clear(); if (this.__active) { draw(); refresh(); } };

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); refresh(); } };
globalThis.__tecelaoWindow = win;
export const tecelaoIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'tecelao.open', label: 'Abrir o Tecelão', module: 'Tecelão', group: 'midgard', icon: tecelaoIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
