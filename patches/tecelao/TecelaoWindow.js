/**
 * Janela Tecelão (épico 91): faz os visuais que não se consegue, com tecidos de fios raros de monstros. Prévia aprovada: ro-source/docs/tecelao/preview.html.
 * Contas e pedidos: Tecelao.js. Peças de tela divididas com o Ferreiro: OficioTela.js. Servidor: tecelao.cpp (protocolo no .hpp). Instalado por scripts/mochila/tecelao.py.
 *
 * Nada muda de lugar: as cinco abas estão sempre montadas, cada painel tem altura fixa, e o que não vale fica desligado.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import { DUST, ZENY, animaNoHover, apaga, desenha, esc, fillSlots, fmt, fold, gira, horas, ing, linhaNivel, maisDoItem, palco, quanto, slot, tile, xpDe, zen } from 'UI/Components/CraftKit/OficioTela.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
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

const prefs = Preferences.get('TecelaoWindow', { x: 240, y: 80, w: 0, h: 0, max: false, hotkey: null, kafra: true, tab: 'vis', ver: 'falta', avisa: true, group: 'raro', meta: [], veio: false }, 1.0);
const save = () => prefs.save?.();
prefs.group ??= 'raro';   // preferências salvas antes de existirem
prefs.ver ??= prefs.falta === false ? 'todos' : 'falta';
prefs.avisa ??= true;
T.prefs.kafra = prefs.kafra;
const S = { q: '', lug: '', tec: '', vis: 0, t: 0, n: 1, de: 0, para: 0, tn: 1, df: new Set(), pano: 0, sel: new Set(), modo: false, ult: 0, ordem: [] };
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
const MK = [['·', 'Falta fio ou tecido'], ['!', 'Dá para fazer agora'], ['✓', 'Já está no Armário']];

// ---------------------------------------------------------------- Visuais
/** Preview grande: anima sozinho. A caixa pronta continua a mesma enquanto o visual é o mesmo, senão cada resposta do servidor recomeçaria a animação. */
let olhando = '';
const olhar = id => { const e = Session.Entity; return [id, Armario.look(id)?.v, e?.job, e?.sex, e?.head, e?.headpalette].join('|'); };
function solta() { const l = $('.te-vrec .fe-look'); if (l && olhando) apaga(l); olhando = ''; }
const panos = teceu => teceu.map((n, k) => n && `${fmt(n)} ${T.nome(T.tecidos[k])}`).filter(Boolean).join(' e ');
function painel() {
	const box = $('.te-vrec'), id = S.vis;
	if (!T.visuais.has(id)) { solta(); box.innerHTML = `<div class="ui-panel fe-scroll">${vazio('Escolha um visual.')}</div>`; return; }
	const m = T.pede(id), d = T.direto(id), ft = d.falta, tece = panos(d.teceu), velho = box.querySelector('.fe-look'), ja = T.tem(id), goal = prefs.meta.includes(id), a = T.abates(id);
	const why = T.longe() ? 'Só dá para fazer perto do tecelão.' : ft.length ? `Falta: ${ft.map(([x]) => T.nome(x)).join(', ')}.` : '';
	setHTML(box, `<div class="fe-rh">${slot(id)}<span><b class="cut">${esc(T.nome(id))}</b><small class="cut">${LUGAR[lugarDe(id)]}${ja ? ' · já está no Armário' : ''}</small></span>${etiqueta(id)}</div>
		<div class="fe-look" style="height:200px">${palco(300, 190)}</div>
		<div class="fe-src"><span class="cut"><b>Do zero:</b> ${fmt(a)} mortes do monstro certo</span><span class="cut">${horas(a)} h de caça, ou ${horas(a / 3)} h com gum</span></div>
		<div class="ui-panel fe-scroll">${tece ? `${m.filter(([x]) => T.tecidos.includes(x)).map(linha).join('')}<div class="te-dir">Falta tecido: o Fazer tece antes, e gasta ao todo</div>${d.gasta.map(linha).join('')}` : m.map(linha).join('')}</div>
		<div class="fe-why">${esc(why) || (tece ? `Tece ${esc(tece)} e já faz o visual.` : ja ? 'Fazer de novo dá só o item.' : Armario.isFx(lugarDe(id)) ? 'Tudo pronto. Entra no Armário, e a carta fica com você.' : 'Tudo pronto. Nunca falha.')}</div>
		<div class="fe-acts"><button class="ui-btn pri" data-make="${id}" ${why || busy ? 'disabled' : ''}>Fazer</button><button class="ui-btn ${goal ? 'on' : ''}" data-goal="${id}">${goal ? 'Na meta ✓' : 'Pôr na meta'}</button></div>`);
	const novo = box.querySelector('.fe-look'), k = olhar(id);
	if (velho && olhando === k) { novo.replaceWith(velho); return; }
	if (velho) apaga(velho);
	olhando = Armario.look(id) ? k : '';   // o Armário ainda não chegou: tenta de novo no próximo desenho
	gira(novo, id, { play: true });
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
	const list = all.filter(id => (prefs.ver === 'todos' || !T.tem(id)) && (prefs.ver !== 'agora' || T.marca(id) === 1) && (!q || fold(T.nome(id)).includes(q) || String(id) === q) && (S.lug === '' || lugarDe(id) === +S.lug) && (S.tec === '' || corDe(id) === +S.tec))
		.sort((a, b) => T.nome(a).localeCompare(T.nome(b), 'pt-BR'));
	if (!T.visuais.get(S.vis)?.on) S.vis = list[0] || 0;
	const gs = grupos(list), vale = new Set(list);
	S.ordem = gs ? gs.flatMap(g => g.items) : list;
	S.sel = new Set([...S.sel].filter(id => vale.has(id)));   // marcado que saiu da lista não recebe ação sem ser visto
	for (const b of $$('.te-ver button')) b.classList.toggle('on', b.dataset.mostra === prefs.ver);
	vlist.set(list, keep, gs);
	faixa();
	$('.te-vn').textContent = `Mostrando ${fmt(list.length)}. O Tecelão faz ${fmt(all.length)}: você tem ${fmt(have)} e faltam ${fmt(all.length - have)}.${T.st.admin ? ' Clique direito: raridade, desativar e tirar da lista.' : ''}`;
	painel();
}

/** Faixa dos marcados: sempre no lugar, desligada sem ninguém marcado. */
function faixa() {
	const n = S.sel.size, na = [...S.sel].filter(id => prefs.meta.includes(id)).length;
	$('.te-sn').textContent = n ? `${fmt(n)} ${n === 1 ? 'marcado' : 'marcados'}` : 'Nada marcado';
	for (const [k, ok] of [['meta', n > na], ['tira', na], ['limpa', n]]) $(`[data-lote="${k}"]`).disabled = !ok;
}
function marcar(id, trecho) {
	const a = S.ordem.indexOf(S.ult), b = S.ordem.indexOf(id);
	if (trecho && a >= 0 && b >= 0) for (const x of S.ordem.slice(Math.min(a, b), Math.max(a, b) + 1)) S.sel.add(x);
	else if (!S.sel.delete(id)) S.sel.add(id);
	S.ult = id;
	vlist.sync();
	faixa();
}
function lote(que, ids = [...S.sel]) {
	if (que !== 'limpa') {
		const muda = ids.filter(id => prefs.meta.includes(id) !== (que === 'meta'));
		prefs.meta = que === 'meta' ? [...prefs.meta, ...muda] : prefs.meta.filter(id => !muda.includes(id));
		save();
		say(que === 'meta' ? `${fmt(muda.length)} na meta.` : `${fmt(muda.length)} fora da meta.`);
	}
	S.sel.clear();
	vlist.sync();
	draw();
}

// ---------------------------------------------------------------- Tear
function drawTear() {
	const nomes = k => (k === 3 ? T.pedeTec(3).filter(([m]) => m !== DUST).map(([m]) => m) : T.fios.filter(f => f.tec === k).map(f => f.id)).map(m => esc(T.nome(m))).join(' + ');
	setHTML($('.te-tecs'), T.tecidos.map((t, k) => `<div class="tc c${k === 3 ? 4 : k} ${k === S.t ? 'on' : ''}" data-tec="${k}"><div class="te-h">${slot(t)}<span><b class="cut">${esc(T.nome(t))}</b><small class="cut">${nomes(k)}</small></span></div><div class="f"><small>dá para ${fmt(T.dapara(k))}</small><span class="num">você tem ${fmt(T.have(t))}</span></div></div>`).join(''));
	setHTML($('.te-fios'), `<div class="te-grid">${T.tecidos.map((_t, k) => `<div class="te-par">${T.fios.filter(f => f.tec === k).map(f => `<div class="fio c${k === 3 ? 4 : k}"><div class="te-h">${slot(f.id)}<span><b class="cut">${esc(T.nome(f.id))}</b><small class="cut">você tem ${fmt(T.have(f.id))}</small></span></div><div class="te-kv">${f.mobs.length ? `<span>Cai de</span><b class="cut" title="${esc(T.mobs(f))}">${esc(T.mobs(f))}</b><span>Onde</span><span class="cut" title="${esc(T.onde(f))}">${esc(T.onde(f))}</span><span>Chance</span><span>1 em ${fmt(T.chanceFio())}</span>` : '<span>Vem de</span><b>Dawn and Dusk</b><span>Onde</span><span>Baú da vitória</span><span>Quantos</span><span>1, 2 ou 4</span>'}</div>${f.mobs.length ? `<button class="ui-btn sm" data-caca="${f.id}">Caçar ▾</button>` : '<button class="ui-btn sm" data-dungeon="90004">Ver a dungeon</button>'}</div>`).join('')}</div>`).join('')}</div>`);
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
		<div class="te-ol"><span class="ui-seg te-panos">${T.tecidos.slice(0, 3).map((t, k) => `<button data-pano="${k}" class="${k === S.pano ? 'on' : ''}" title="Vira ${esc(T.nome(t))}" ${sabe ? '' : 'disabled'}>${slot(t, 'sm')}</button>`).join('')}</span><small class="cut grow" title="${esc(why)}">${esc(why)}</small><button class="ui-btn pri" data-desfiar ${sabe && !T.longe() && n && n % cada === 0 && !busy ? '' : 'disabled'}>Desfiar</button></div>`);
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
	const meta = naMeta(), { total, nt, fios } = T.contaMeta(meta), a = fios.reduce((n, x) => n + (x.f.mobs.length ? Math.max(0, x.q - x.h) : 0), 0) * T.chanceFio();
	const st = (t, v) => `<div class="ui-stat"><span>${t}</span><b>${v}</b></div>`;
	$('.te-stats').innerHTML = st('Visuais na meta', fmt(meta.length)) + st('Tecidos que faltam', fmt(nt)) + st('Mortes do monstro certo', fmt(a)) + st('Horas (com gum)', `${horas(a)} (${horas(a / 3)})`) + st('Dust e zeny', `${fmt((total.get(DUST) || 0) + nt * T.v('tdust'))} e ${zen(total.get(ZENY) || 0)}`);
	setHTML($('.te-goal'), meta.map(id => `<div class="goal">${slot(id)}<span style="min-width:0"><span class="cut">${esc(T.nome(id))}</span><small class="cut">${esc(T.pedeTxt(id))}</small></span>${etiqueta(id)}<button class="ui-iconbtn" data-goal="${id}" title="Tirar da meta">×</button></div>`).join('') || vazio('Nada na meta. Marque os visuais que você quer.'));
	setHTML($('.te-need'), !meta.length ? vazio('Aqui aparece onde caçar, do que mais falta para o que menos falta.') : fios.sort((x, y) => (y.q - y.h) - (x.q - x.h)).map(({ f, q, h }) => `<div class="need">${slot(f.id, 'sm')}<b class="cut">${esc(T.nome(f.id))}</b><div class="ui-progress ${h >= q ? 'ok' : ''}" style="--v:${Math.min(100, h / q * 100)}%"><i></i></div><span class="q num">${fmt(h)} / ${fmt(q)}</span><span class="cut" title="${esc(T.mobs(f))}">${esc(T.mobs(f) || 'Dawn and Dusk')}</span><small class="cut" title="${esc(T.onde(f))}">${esc(T.onde(f) || 'baú da vitória')}</small><button class="ui-btn sm" ${f.mobs.length ? `data-caca="${f.id}">Caçar ▾` : 'data-dungeon="90004">Ver a dungeon'}</button></div>`).join('') || vazio('Você já tem tecido para tudo o que está na meta.'));
}

// ---------------------------------------------------------------- Caçar este fio (#1780)
const naMeta = () => prefs.meta.filter(id => T.visuais.has(id));
/** Quantos deste fio faltam para a meta; sem meta, o bastante para um tecido. */
const faltaFio = id => { const x = T.contaMeta(naMeta()).fios.find(y => y.f.id === id); return x && x.q > x.h ? x.q - x.h : T.v('fio'); };
function cacar(event, id) {
	const f = T.fios.find(x => x.id === id), n = faltaFio(id), mapas = new Map(), r = event.target.closest('button').getBoundingClientRect(), g = UIManager.getComponent('GrupoWidget')?.estado?.();
	for (const [m, onde] of f.mobs) mapas.set(onde, [...(mapas.get(onde) || []), m]);
	const semGrupo = !g || ((g.g?.length || 0) < 2 && !g.mr?.length);
	PopupMenu.open(r.left, r.bottom + 4, [
		{ title: `Caçar ${T.nome(id)}` },
		...[...mapas].flatMap(([onde, mobs], i) => { const quem = mobs.map(T.mob).join(' e '), lugar = T.mapa(onde); return [i && '-',
			{ label: `Eu caço em ${lugar}`, icon: '🏹', note: quem, hint: 'Teleporta para lá e liga o seu Auto Caça só nesses monstros', action: async () => { try { say(await WorldData.actions.hunt(onde, mobs)); } catch (e) { say(e.message, 'bad'); } } },
			{ label: `Mandar o grupo para ${lugar}…`, icon: '⚔', note: `até ${fmt(n)}`, disabled: semGrupo, hint: semGrupo ? 'Adicione personagens ao Grupo ou ao lounge para mandar alguém' : `Abre a missão já pronta: só ${quem}, e para ao juntar ${fmt(n)}. Falta escolher quem vai`, action: () => UIManager.getComponent('GrupoWindow')?.mandarCacar?.({ mapa: onde, mobs, item: { id, n } }) },
			{ label: 'Ver no Atlas', icon: '🗺', action: () => WorldData.actions?.open?.(onde) }]; }).filter(Boolean),
	], { wide: true });
}

// ---------------------------------------------------------------- aviso de fio da meta (#1781)
/** "fio <item> <n> <1 = você, 0 = alguém do grupo> <nome>". Vale com a janela fechada. */
async function caiu(text) {
	const [, item, num, eu, nome] = text.match(/^fio (\d+) (\d+) ([01]) (.*)$/) || [], id = +item, n = +num;
	if (!id || !prefs.avisa || !prefs.meta.length) return;
	await T.load().catch(() => {});
	const x = T.st && T.contaMeta(naMeta()).fios.find(y => y.f.id === id), meu = eu === '1';
	if (!T.st) return;
	const tag = i => { const el = document.createElement('span'); el.style.cssText = 'display:inline-block;width:28px;height:28px'; ItemSlot.fill(el, { ITID: i, IsIdentified: 1 }, { count: 0 }); return el; };
	if (x && (meu ? x.h - n : x.h) < x.q) NotifyCenter.aviso({ icon: tag(id), title: `${T.nome(id)}${n > 1 ? ` ×${fmt(n)}` : ''}`, text: meu ? `Meta do Tecelão: ${fmt(x.h)} de ${fmt(x.q)}.` : `Está com ${nome}. Ponha na Kafra para tecer.`, cls: 'rank', click: () => { win.open(); prefs.tab = 'meta'; draw(); } });
	// já dá para fazer, e só com este fio passou a dar
	const pronto = meu && naMeta().find(v => { const d = T.direto(v), q = d.gasta.find(([m]) => m === id)?.[1] || 0; return q && !d.falta.length && T.have(id) - n < q; });
	if (pronto) NotifyCenter.aviso({ icon: tag(pronto), title: `Já dá para fazer: ${T.nome(pronto)}`, text: 'Os fios bastam. Clique para abrir o Tecelão.', cls: 'fav', click: () => win.openAt(pronto) });
}

// ---------------------------------------------------------------- Coleções (#1782)
const premio = c => [T.v('coltec') && `${fmt(T.v('coltec'))} de cada tecido`, c.lend && T.v('colbroc') && `${fmt(T.v('colbroc'))} ${T.nome(T.tecidos[3])}`, T.v('coldust') && `${fmt(T.v('coldust'))} Dust`].filter(Boolean).join(', ') || 'nenhum agora';
function drawCol() {
	const l = T.colecoes();
	setHTML($('.te-cols'), !T.cat.c ? vazio('As coleções chegam quando o servidor reiniciar.') : l.map(c => { const n = c.tem.length, todos = n === c.ids.length, falta = c.ids.filter(id => !c.tem.includes(id) && !prefs.meta.includes(id));
		return `<div class="ui-card te-col"><div class="te-oh"><b class="cut">${esc(c.nome)}</b><small class="num">${n} de ${c.ids.length}</small></div><div class="ui-progress ${todos ? 'ok' : ''}" style="--v:${n / c.ids.length * 100}%"><i></i></div>
			<div class="te-cis">${c.ids.map(id => { const t = c.tem.includes(id); return `<span class="te-ci ${t ? '' : 'no'}" data-see="${id}">${slot(id)}${t ? '<span class="mk m2">✓</span>' : ''}</span>`; }).join('')}</div>
			<small class="cut">Prêmio: ${esc(premio(c))}</small>
			<div class="fe-acts"><button class="ui-btn" data-cmeta="${c.n}" ${falta.length ? '' : 'disabled'}>${todos ? 'Completa' : falta.length ? 'Pôr o que falta na meta' : 'Na meta ✓'}</button><button class="ui-btn pri" data-receber="${c.n}" ${todos && !c.recebeu && !busy ? '' : 'disabled'}>${c.recebeu ? 'Recebido ✓' : 'Receber'}</button></div></div>`; }).join('') || vazio('Nenhuma coleção agora.'));
}
const receber = n => act(async () => { const c = T.colecoes().find(x => x.n === n), r = await T.gastar(`receber ${n}`), l = Object.entries(r.mats).map(([m, q]) => `${fmt(q)} ${T.nome(+m)}`); if (r.dust) l.push(`${fmt(r.dust)} Dust`); say(`${c.nome}: ${l.join(', ') || 'coleção completa'}.`); });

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
const DRAW = { vis: () => drawVis(true), tear: drawTear, nivel: drawNivel, col: drawCol, meta: drawMeta };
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
	$('.te-cc').textContent = T.colecoes().filter(c => !c.recebeu && c.tem.length === c.ids.length).length;
}
function draw() {
	if (!win.__active) return;
	for (const b of $$('.te-tabs button')) b.classList.toggle('on', b.dataset.t === prefs.tab);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== prefs.tab;
	if (prefs.tab !== 'vis') solta();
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
	const d = T.direto(id), tece = panos(d.teceu), gasto = d.gasta.map(([m, n]) => `${quanto(m, n)} ${m === DUST ? 'Dust' : m === ZENY ? 'zeny' : T.nome(m)}`).join(', ');
	if (!await UiTheme.winConfirm(win, { title: `Fazer ${T.nome(id)}?`, text: `${tece ? `Tece antes ${tece}. ` : ''}Gasta ${gasto}. Não tem volta.${T.tem(id) ? ' Este visual já está no seu Armário.' : ''}`, ok: 'Fazer' })) return;
	await act(async () => {
		const r = await T.gastar(`${tece ? 'direto' : 'fazer'} ${id} ${origem()}`);
		if (prefs.meta.includes(id)) { prefs.meta = prefs.meta.filter(x => x !== id); save(); }
		if (r.reg) await Armario.load().catch(() => {});
		say(`${T.nome(id)} feito.${r.reg ? ' Já está no Armário, e o item, na mochila.' : ' O item está na mochila.'}${r.volta ? ` Sobrou 1 ${T.nome(r.volta)}.` : ''}${Object.entries(r.extra || {}).map(([m, n]) => ` Saiu ${fmt(n)} ${T.nome(+m)} a mais.`).join('')}${subiu(r.lv)}`);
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
	if (S.sel.has(id) && S.sel.size > 1) return menuLote(event);
	S.vis = id;
	vlist.sync();
	painel();
	const ft = T.direto(id).falta, por = T.longe() ? 'Só dá para fazer perto do tecelão' : ft.length ? `Falta: ${ft.map(([m]) => T.nome(m)).join(', ')}` : '';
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
/** Clique direito num dos marcados: vale para todos eles. */
function menuLote(event) {
	const l = [...S.sel], n = `${fmt(l.length)} visuais`, porRaro = fn => [0, 1, 2].map(r => [r, l.filter(id => raro(id) === r)]).filter(([, x]) => x.length).map(([r, x]) => fn(r, x.join(','))), ids = l.join(',');
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: `${fmt(l.length)} marcados` },
		{ label: 'Pôr na meta', icon: '🎯', disabled: l.every(id => prefs.meta.includes(id)), action: () => lote('meta', l) },
		{ label: 'Tirar da meta', icon: '×', disabled: !l.some(id => prefs.meta.includes(id)), action: () => lote('tira', l) },
		{ label: 'Desmarcar', icon: '☐', action: () => lote('limpa') },
		...(T.st.admin ? ['-',
			{ label: 'Raridade', icon: '★', submenu: T.RARO.map((t, r) => ({ label: t, action: () => lista(`muda raro ${r} ${ids}`, `${n}: agora ${t.toLowerCase()}.`, porRaro((a, x) => `muda raro ${a} ${x}`)) })) },
			{ label: 'Desativar', icon: '⏸', hint: 'Somem da janela de todos e continuam em Administrar → Na lista', action: () => lista(`muda on 0 ${ids}`, `${n} desativados. Ficam em Administrar → Na lista.`, `muda on 1 ${ids}`) },
			{ label: 'Tirar da lista', icon: '×', danger: true, hint: 'O Tecelão deixa de fazer; voltam para as Sugestões', action: () => lista(`tira ${ids}`, `${n} saíram da lista do Tecelão.`, porRaro((r, x) => `incluir ${r} ${x}`)) }] : []),
	], { wide: true });
}
/** Mudança na lista do Tecelão pelo clique direito: vale na hora para todos, e o aviso desfaz. */
const lista = (linha, feito, volta) => act(async () => {
	await T.ask(linha);
	UiTheme.winToast(win, feito, 'ok', 0, { label: 'Desfazer', run: () => act(async () => { for (const x of [volta].flat()) await T.ask(x); say('Desfeito.'); }) });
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
/** "@@event tecelao catalogo" (o admin mudou a lista), "npc 0|1" (chegou perto ou se afastou) e "fio ..." (alguém pegou um fio). */
win.serverEvent = function (text) {
	if (/^catalogo/.test(text)) T.catalogChanged();
	else if (/^fio /.test(text)) caiu(text);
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
	else if ((x = t('[data-mostra]'))) { prefs.ver = x.dataset.mostra; save(); drawVis(); }
	else if ((x = t('[data-lote]'))) lote(x.dataset.lote);
	else if ((x = t('[data-caca]'))) cacar(event, +x.dataset.caca);
	else if ((x = t('[data-receber]'))) receber(+x.dataset.receber);
	else if ((x = t('[data-cmeta]'))) { const c = T.colecoes().find(y => y.n === +x.dataset.cmeta); lote('meta', c.ids.filter(id => !c.tem.includes(id))); }
	else if ((x = t('[data-see]'))) win.openAt(+x.dataset.see);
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
	else if ((x = t('.te-vlist [data-id]')) && (S.modo || event.ctrlKey || event.metaKey || event.shiftKey)) marcar(+x.dataset.id, event.shiftKey);
	else if ((x = t('.te-vlist [data-id]'))) { S.vis = +x.dataset.id; vlist.sync(); painel(); }
}
function onChange(event) {
	const n = event.target, f = n.dataset.f;
	if (n.classList.contains('te-kafra')) { prefs.kafra = T.prefs.kafra = n.checked; save(); T.load().catch(e => say(e.message, 'bad')); }
	else if (n.classList.contains('te-modo')) S.modo = n.checked;
	else if (n.classList.contains('te-avisa')) { prefs.avisa = n.checked; save(); }
	else if (n.classList.contains('te-n')) { S.n = Number(n.value.replace(/\D/g, '')) || 1; drawTrec(); }
	else if (!T.st) return;
	else if (n.classList.contains('te-tn')) { S.tn = Number(n.value.replace(/\D/g, '')) || 1; drawTroca(); }
	else if (n.dataset.tr) { S[n.dataset.tr] = +n.value; drawTroca(); }
	else if (f === 'lug' || f === 'tec') { S[f] = n.value; drawVis(); }
	else if (f === 'group') { prefs.group = n.value; save(); drawVis(); }
}
win.init = function () {
	const r = this.getRoot(), f = k => r.querySelector(`[data-f="${k}"]`);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.te-title');
	r.querySelector('.te-kafra').checked = prefs.kafra;
	f('lug').innerHTML = '<option value="">Todo lugar</option>' + LUGAR.map((l, n) => `<option value="${n}">${l}</option>`).join('');
	r.querySelector('.te-avisa').checked = prefs.avisa;
	f('group').value = prefs.group;
	vlist = VirtualList.attach(r.querySelector('.te-vlist'), { h: 118, w: 98, folga: 6, firme: true, settle: desenha, sync: (el, id) => { el.classList.toggle('on', id === S.vis); el.classList.toggle('sel', S.sel.has(id)); },
		empty: () => (prefs.ver === 'agora' ? 'Nenhum visual dá para fazer agora com esses filtros. A Meta diz onde caçar.' : prefs.ver === 'falta' ? 'Nenhum visual falta com esses filtros.' : 'Nenhum visual com esses filtros. O administrador pode incluir mais.'),
		make: id => { const m = T.marca(id); return tile(id, `<span class="mk m${m}" title="${MK[m][1]}">${MK[m][0]}</span><span class="ck">✓</span>`); } });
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
win.onAppend = function () { olhando = ''; resizer?.apply(); maxer?.apply(); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	solta();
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
