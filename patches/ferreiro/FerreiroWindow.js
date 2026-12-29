/**
 * Janela Ferreiro (épico 88, #1449): faz sets e peças que já existem no jogo e não se consegue. Prévia aprovada: ro-source/docs/ferreiro/preview.html.
 * Contas e pedidos: Ferreiro.js. Servidor: ferreiro.cpp (protocolo no .hpp). Instalado por scripts/mochila/ferreiro.py.
 *
 * - Nada muda de lugar: as quatro abas estão sempre montadas e cada painel tem altura fixa; o que não vale fica desligado.
 * - A fornalha anda com o relógio do servidor, também com o jogo fechado. Quando uma termina, o ícone avisa pelo NotifyCenter, com a janela aberta ou não.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import F, { APELAO, CLASSES, DUST, FAIXA, FORTE, JOBS, LUGAR, MEDIO, PROVA, RELIQUIA, ZENY } from './Ferreiro.js';
import { MEDIDO } from './FerreiroDados.js';
import { achou, apaga as semVisual, descricao, esc, fillSlots, fmt, fold, gira, horas, ing, lugar, lugarIgual, marca, optLugar, quanto, slot, tag } from './FerreiroTela.js';
import { topics } from './FerreiroGuia.js';
import html from './FerreiroWindow.html?raw';
import base from 'UI/Components/CraftKit/OficioTela.css?raw';
import css from './FerreiroWindow.css?raw';

const win = new GUIComponent('FerreiroWindow', OficioKit.CSS + base + css);
win.render = () => html.replace('<!--OFICIO-->', OficioKit.topo('Ferreiro', false));

const icon = new GUIComponent('FerreiroIcon', ':host{--ui-mod:#b86a4c;right:51px;top:171px;width:48px;height:48px}button{position:relative;width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}i{position:absolute;right:3px;top:3px;width:9px;height:9px;border-radius:50%;background:var(--ui-ok);opacity:0;pointer-events:none}i.on{opacity:1}');
icon.render = () => '<button class="ui-hudbtn" title="Ferreiro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9h12c0 3 2 4 6 4-1 3-4 4-7 4v3H7v-3c-2 0-3-2-3-4z"/><path style="stroke:var(--ui-gold)" d="M9 5h7M13 3v4"/></svg><i></i></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('FerreiroWindow', { x: 220, y: 70, w: 0, h: 0, max: false, hotkey: null, kafra: true, tab: 'sets', cls: -2, meta: [], avisa: true }, 1.0);
const save = () => prefs.save?.();
F.prefs.kafra = prefs.kafra;
if (prefs.tab === 'vis') prefs.tab = 'sets';   // a aba foi para o Tecelão
/** Filtros e escolhas desta sessão. sel = peça à mostra por aba. */
const S = { set: '', va: {}, sel: { sets: 0, pecas: 0 }, sfx: '', q: '', lug: '', fx: '', cls: false, ling: 0, n: 1, forno: 1 };
let keepOpen = false, busy = false, failed = '', resizer = null, maxer = null, guide = null, keyControl = null, plist = null, tick = 0;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const say = (text, tone = 'ok', acao = null) => UiTheme.winToast(win, text, tone, 0, acao);
const classe = () => (prefs.cls === -2 ? F.minhaClasse() : prefs.cls);
const setHTML = (box, text) => { const top = box.scrollTop; box.innerHTML = text; fillSlots(box); box.scrollTop = top; };
const vazio = t => `<div class="ui-empty">${t}</div>`;

// ---------------------------------------------------------------- painel da receita
function recusa(id) {
	const p = F.pecas.get(id), s = F.st;
	if (!p) return F.info(id).arma ? 'Esta arma vem do Arsenal, que dá arma da classe de quem abre.' : 'O Ferreiro não faz esta peça.';
	if (!p.on) return 'Desligada pelo administrador.';
	if (s.lv < F.nivelDe(p.f)) return `Pede nível ${F.nivelDe(p.f)} de Ferreiro. O seu é ${s.lv}.`;
	const ft = F.falta(F.receita(id));
	if (ft.some(([m]) => F.semItem(m))) return 'Ainda não dá: pede material das dungeons, que chega com os prêmios delas.';
	if (ft.length) return `Falta: ${ft.slice(0, 3).map(([m]) => F.nome(m)).join(', ')}${ft.length > 3 ? ` e mais ${ft.length - 3}` : ''}.`;
	return s.npc.on && !s.npc.ok ? 'Só dá para fazer perto do ferreiro.' : '';
}
function painel(onde) {
	const box = $(`[data-rec="${onde}"]`), id = S.sel[onde], p = F.pecas.get(id);
	if (!id) { box.innerHTML = `<div class="ui-panel fe-scroll">${vazio('Escolha uma peça.')}</div>`; return; }
	const why = recusa(id), m = p ? F.receita(id) : [], goal = prefs.meta.includes(id);
	const canUse = CLASSES.filter((_c, c) => F.cabe(id, c)), quem = canUse.length === CLASSES.length ? 'todas as classes' : canUse.join(', ') || 'outra classe';
	setHTML(box, `<div class="fe-rh">${slot(id)}<span><b class="cut">${esc(F.nome(id))}</b><small class="cut" title="${esc(quem)}">${lugar(id)} · nível ${F.info(id).nv || 1} · ${esc(quem)}</small></span>${p ? tag(p.f) : ''}</div>
		<div class="fe-src"><span class="cut" title="${esc(F.origem(id))}"><b>De onde vem:</b> ${esc(F.origem(id))}</span><span class="cut"><b>Você:</b> ${F.tem(id) ? `tem ${fmt(F.tem(id))}` : 'não tem'}</span></div><div class="ui-panel fe-lines">${descricao(id)}</div>
		<div class="ui-panel fe-scroll">${m.map(([x, n]) => ing(x, n)).join('') || vazio('Sem receita.')}</div>
		<div class="fe-why" title="${esc(why)}">${esc(why) || 'Tudo pronto. A peça nunca falha.'}</div>
		<div class="fe-acts"><button class="ui-btn pri" data-make="${id}" ${why || busy ? 'disabled' : ''}>Fazer</button><button class="ui-btn ${goal ? 'on' : ''}" data-goal="${id}" ${p?.on ? '' : 'disabled'}>${goal ? 'Na meta ✓' : 'Pôr na meta'}</button></div>`);
}

// ---------------------------------------------------------------- Sets
const setsNow = () => F.sets.filter(s => s.on && (S.sfx === '' || s.f === +S.sfx));
const versaoDe = s => s.vars[S.va[s.id]] || F.versao(s, classe());
function drawSets() {
	const list = setsNow(), c = classe();
	if (!list.some(s => s.id === S.set)) S.set = (list.find(s => F.serve(s, c)) || list[0])?.id || '';
	setHTML($('.fe-sets'), list.map(s => {
		const v = versaoDe(s), h = v.ids.filter(F.tem).length, ok = F.serve(s, c);
		return `<div class="sr ${s.id === S.set ? 'on' : ''} ${ok ? '' : 'outra'}" data-set="${s.id}"><b class="cut">${esc(s.nome)}</b>${tag(s.f)}<small><span>nível ${s.nv}</span><span class="num">${ok ? `${h} de ${v.ids.length} peças` : 'outra classe'}</span></small><div class="ui-progress ok" style="--v:${h / v.ids.length * 100}%"><i></i></div></div>`;
	}).join('') || vazio('Nenhum set nesta faixa.'));
	const s = F.sets.find(x => x.id === S.set);
	$('.fe-var').disabled = !s;
	if (!s) { for (const x of ['.fe-sname', '.fe-stag', '.fe-stext', '.fe-left', '.fe-right', '.fe-bon', '.fe-sum']) $(x).innerHTML = ''; S.sel.sets = 0; painel('sets'); return; }
	const v = versaoDe(s), at = k => v.ids.find(id => F.info(id).lugar === k), acc = v.ids.filter(id => F.info(id).lugar >= 8);
	if (!v.ids.includes(S.sel.sets)) S.sel.sets = v.ids.find(id => !F.tem(id) && F.pecas.has(id)) || v.ids[0];
	$('.fe-sname').textContent = s.nome;
	$('.fe-stag').innerHTML = tag(s.f);
	$('.fe-var').innerHTML = s.vars.map((x, n) => `<option value="${n}" ${x === v ? 'selected' : ''}>${esc(x.rotulo)}</option>`).join('');
	const md = MEDIDO[s.id], dano = md && Object.keys(md).filter(k => +k >= 0 && +k === c).map(k => `${md.conta ? 'Pela conta' : 'Medido'}: ${String(md[k]).replace('.', ',')} vezes o dano de antes.`)[0];
	$('.fe-stext').innerHTML = `${esc(s.texto)} ${dano ? `<b>${dano}</b>` : ''}`;
	const cel = id => `<div class="pc ${id === S.sel.sets ? 'on' : ''}" data-pc="${id}">${slot(id)}<span style="min-width:0"><span class="cut">${esc(F.nome(id))}</span><small class="cut">${lugar(id)}</small></span>${marca(id)}</div>`;
	const off = k => `<div class="pc off"><span class="islot"></span><span style="min-width:0"><span class="cut">Livre</span><small class="cut">${LUGAR[k]}</small></span><span></span></div>`;
	setHTML($('.fe-left'), [0, 1, 2, 3, 6].map(k => (at(k) ? cel(at(k)) : off(k))).join(''));
	setHTML($('.fe-right'), [4, 5, 7].map(k => (at(k) ? cel(at(k)) : off(k))).join('') + [0, 1].map(n => (acc[n] ? cel(acc[n]) : off(8 + n))).join(''));
	setHTML($('.fe-bon'), F.bonus(v.ids).map(([ids, l]) => { const full = ids.every(F.tem); return `<div class="g ${full ? 'full' : ''}"><span class="is">${ids.map(k => slot(k, `sm ${F.tem(k) ? 'has' : ''}`)).join('')}</span><span>${l.map(esc).join(' · ')}</span></div>`; }).join('') || vazio('Sem bônus de conjunto: a força está nas peças.'));
	const fz = v.ids.filter(id => !F.tem(id) && F.pecas.get(id)?.on), a = F.abates(F.soma(fz.map(id => F.receita(id))));
	$('.fe-sum').innerHTML = `<div class="ui-stat"><span>Falta fazer</span><b>${fz.length} de ${v.ids.length}</b></div><div class="ui-stat"><span>Abates</span><b>${fmt(a)}</b></div><div class="ui-stat"><span>Horas (com gum)</span><b>${horas(a)} (${horas(a / 3)})</b></div><button class="ui-btn pri" data-goalset title="Põe na meta todas as peças que faltam deste set" ${fz.some(id => !prefs.meta.includes(id)) ? '' : 'disabled'}>Tudo na meta</button>`;
	drawLook(v.ids);
	painel('sets');
}
/** O personagem com as peças do set que aparecem. */
let lookNow = '';
function drawLook(ids) {
	const parts = {}, first = ids.find(id => F.info(id).vis);
	for (const id of ids) { const l = Armario.look(id); if (l) parts[Armario.PLACES[l.p].part] = l.v; }
	const e = Session.Entity, c = classe(), job = c >= 0 ? JOBS[c] : Number(e?.job) || 0, key = `${job}.${JSON.stringify(parts)}`, caixa = $('.fe-look');
	$('.fe-look small').textContent = first ? 'como fica' : 'sem visual';
	if (key === lookNow) return;
	lookNow = key;
	if (first) gira(caixa, first, { who: { job, sex: Number(e?.sex) || 0, head: Number(e?.head) || 1, headpalette: Number(e?.headpalette) || 0, bodypalette: 0, ...parts } });
	else semVisual(caixa);
}

// ---------------------------------------------------------------- Peças
const pick = (el, id, onde) => el.classList.toggle('on', id === S.sel[onde]);
function drawPecas(keep = false) {
	const c = classe(), q = fold(S.q.trim()), f = id => { const [a, b] = F.forca(id); return Math.max(a, b); };
	const list = [...F.pecas.values()].filter(p => p.on && p.f >= MEDIO && p.f <= APELAO && (S.fx === '' || p.f === +S.fx) && achou(p.id, q) && lugarIgual(p.id, S.lug) && (!S.cls || F.cabe(p.id, c))).map(p => p.id).sort((a, b) => f(b) - f(a) || a - b);
	if (!S.sel.pecas) S.sel.pecas = list[0] || 0;
	plist.set(list, keep);
	$('.fe-pn').textContent = `${fmt(list.length)} peças, da mais forte para a mais fraca (força estimada, não é dano medido).`;
	painel('pecas');
}

// ---------------------------------------------------------------- Fornalha
const TIPO = ['Comuns: um minério e loot da Kafra', 'Finos: pedem um comum e 1 Forge Flux', 'Raros: pedem um fino e 2 Forge Flux'], TIPO1 = ['comum', 'fino', 'raro'];
const dapara = l => Math.min(...l.mats.map(([m, n]) => Math.floor(F.have(m) / n)));
const longe = () => F.st.npc.on && !F.st.npc.ok;
function drawFornos() {
	if (!F.st) return;
	const on = new Map(F.fornos().map(f => [f.k, f])), lv = F.st.lv, abre = k => (k <= F.st.fornos ? 0 : [30, 60][k - F.st.fornos - 1 + (F.st.fornos > F.cat.cfg.fornos[0] ? 1 : 0)] || 0);
	const make = k => {
		const f = on.get(k), nv = abre(k);
		if (k > F.st.fornos) return `<div class="fo shut"><div class="h"><span class="islot"></span><span><b class="cut">Fornalha ${k}</b><small class="cut">${nv > lv ? `abre no nível ${nv}` : 'fechada'}</small></span></div></div>`;
		if (!f) return `<div class="fo ${k === S.forno ? 'on' : ''}" data-forno="${k}"><div class="h"><span class="islot"></span><span><b class="cut">Fornalha ${k}</b><small class="cut">livre</small></span></div><div class="ui-progress" style="--v:0%"><i></i></div><small class="cut">Escolha o lingote e acenda</small></div>`;
		const done = f.restam === 0, v = f.cada > 0 ? (done ? 100 : (1 - f.proximo / f.cada) * 100) : 100;
		return `<div class="fo ${k === S.forno ? 'on' : ''} ${f.prontos ? 'ready' : ''}" data-forno="${k}"><div class="h">${slot(f.item)}<span><b class="cut">${esc(F.nome(f.item))}</b><small class="cut num">${fmt(f.prontos)} pronto${f.prontos === 1 ? '' : 's'}, falta${f.restam === 1 ? '' : 'm'} ${fmt(f.restam)}</small></span></div><div class="ui-progress ${done ? 'ok' : 'exp'}" style="--v:${v}%"><i></i></div><small class="cut num">${done ? 'Terminou' : `Tudo pronto em ${F.relogio(f.fim)}`}</small>
			<div class="bt"><button class="ui-btn sm ${f.prontos ? 'pri' : ''}" data-coleta="${k}" ${f.prontos && !longe() && !busy ? '' : 'disabled'}>Coletar</button><button class="ui-btn sm" data-apaga="${k}" title="Devolve o material do que ainda não ficou pronto" ${!f.prontos && f.restam && !longe() && !busy ? '' : 'disabled'}>Apagar</button></div></div>`;
	};
	const box = $('.fe-fornos'), now = [1, 2, 3, 4, 5].map(make);
	now.forEach((text, i) => { if (box.children[i]?.__text === text) return; const t = document.createElement('div'); t.innerHTML = text; const el = t.firstElementChild; el.__text = text; box.children[i] ? box.children[i].replaceWith(el) : box.append(el); fillSlots(el); });
}
function drawLing() {
	const list = [...F.lingotes.values()];
	if (!F.lingotes.has(S.ling)) S.ling = list[0]?.id || 0;
	drawFornos();
	setHTML($('.fe-lings'), `<div class="fe-lg">${TIPO.map((h, t) => `<h3>${h}, ${F.relogio(F.st.tempo[t])} cada</h3>${list.filter(l => l.tipo === t).map(l => `<div class="lc ${l.id === S.ling ? 'on' : ''}" data-ling="${l.id}"><div class="h">${slot(l.id)}<span><b class="cut">${esc(F.nome(l.id))}</b><small class="cut">${esc(F.onde(l.mats[0][0])[0])}</small></span></div><div class="f"><small>dá para ${fmt(dapara(l))}</small><span class="num">você tem ${fmt(F.have(l.id))}</span></div></div>`).join('')}`).join('')}</div>`);
	drawLrec();
}
function drawLrec() {
	const l = F.lingotes.get(S.ling), box = $('.fe-lrec');
	if (!l) { box.innerHTML = ''; return; }
	const f = F.fornos().find(x => x.k === S.forno), vaga = f ? F.st.fila - f.restam : F.st.fila, max = Math.max(0, Math.min(dapara(l), vaga)), n = S.n = Math.max(1, Math.min(S.n, F.st.fila)), min = l.mats[0][0], maps = F.mapasDe(min);
	const why = S.forno > F.st.fornos ? 'Escolha uma fornalha aberta.' : longe() ? 'Só dá para acender perto do ferreiro.' : f && f.item !== l.id ? `A fornalha ${S.forno} está com ${F.nome(f.item)}. Escolha outra.` : f && !f.restam ? 'Colete o que está pronto antes de pôr mais.' : n > vaga ? `Cabem até ${F.st.fila} lingotes por fornalha.` : n > dapara(l) ? 'Falta material para essa quantidade.' : '';
	setHTML(box, `<div class="fe-rh">${slot(l.id)}<span><b class="cut">${esc(F.nome(l.id))}</b><small class="cut">Lingote ${TIPO1[l.tipo]} · ${F.relogio(F.st.tempo[l.tipo])} cada, também com o jogo fechado</small></span></div>
		<div class="fe-src"><span class="cut"><b>${esc(F.nome(min))}:</b> ${esc(F.onde(min)[0])}</span><span class="cut"><b>Do zero:</b> ${fmt(l.abates)} abates, ${horas(l.abates)} h, ou ${horas(l.abates / 3)} h com gum</span></div>
		<div class="ui-panel fe-scroll">${l.mats.map(([m, q]) => ing(m, q * n)).join('')}</div>
		<div class="ui-panel fe-box"><div><span>Fornalha</span><span class="ui-seg">${[1, 2, 3, 4, 5].map(k => `<button data-forno="${k}" class="${k === S.forno ? 'on' : ''}" ${k > F.st.fornos ? 'disabled' : ''}>${k}</button>`).join('')}</span></div>
			<div><span>Quantos</span><span class="ui-num"><button data-n="-1">−</button><input class="fe-n" inputmode="numeric" value="${n}"><button data-n="1">+</button></span><button class="ui-btn sm" data-n="max" ${max ? '' : 'disabled'}>Máximo</button><span class="grow"></span><small class="num">${F.relogio(n * F.st.tempo[l.tipo])}</small></div>
			<div><small>Nunca falha. ${(F.st.extra / 10).toLocaleString('pt-BR')}% de chance de sair um a mais, e cresce com o nível.</small></div></div>
		<div class="fe-why">${esc(why)}</div>
		<div class="fe-acts"><button class="ui-btn pri" data-acende ${why || busy ? 'disabled' : ''}>Acender</button><button class="ui-btn" data-map="${maps[0] || ''}" ${maps.length ? '' : 'disabled'}>Ver no Atlas</button></div>`);
}

// ---------------------------------------------------------------- Meta
function drawMeta() {
	const meta = prefs.meta.filter(id => F.pecas.has(id)), total = F.soma(meta.map(id => F.receita(id))), f = m => Math.max(0, (total.find(x => x[0] === m)?.[1] || 0) - F.have(m));
	const a = total.reduce((n, [m, q]) => n + (F.lingotes.get(m)?.abates || 0) * Math.max(0, q - F.have(m)), 0), dung = f(F.cat.dung), pes = f(F.cat.pes);
	const st = (t, v) => `<div class="ui-stat"><span>${t}</span><b>${v}</b></div>`;
	$('.fe-stats').innerHTML = st('Itens na meta', fmt(meta.length)) + st('Abates', fmt(a)) + st('Horas (com gum)', `${horas(a)} (${horas(a / 3)})`) + st('Titan Cores', fmt(f(59860))) + st('Materiais de dungeon', fmt(dung)) + st('Raros do Pesadelo', fmt(pes));
	setHTML($('.fe-goal'), meta.map(id => `<div class="goal">${slot(id)}<span style="min-width:0"><span class="cut">${esc(F.nome(id))}</span><small class="cut">${lugar(id)}</small></span>${tag(F.pecas.get(id).f)}<button class="ui-iconbtn" data-goal="${id}" title="Tirar da meta">×</button></div>`).join('') || vazio('Nada na meta. Marque um set ou uma peça.'));
	const parte = ([m, q]) => F.have(m) / q;
	setHTML($('.fe-need'), total.sort((x, y) => parte(x) - parte(y)).map(([m, q]) => { const h = F.have(m), go = typeof m === 'number'; return `<div class="need" ${go ? `data-where="${m}"` : ''}>${slot(m, 'sm')}<span class="cut">${esc(F.nome(m))}</span><div class="ui-progress ${h >= q ? 'ok' : ''}" style="--v:${Math.min(100, h / q * 100)}%"><i></i></div><span class="q num">${quanto(m, h)} / ${quanto(m, q)}</span><small class="cut" title="${esc(F.onde(m)[0])}">${esc(F.onde(m)[0])}</small></div>`; }).join('') || vazio('A soma do que falta aparece aqui.'));
}

// ---------------------------------------------------------------- desenho geral
const DRAW = { sets: drawSets, pecas: () => drawPecas(true), ling: drawLing, meta: drawMeta };
function drawTop() {
	const s = F.st, adm = $('.fe-goadm'), near = $('.fe-near');
	OficioKit.nivel(root(), { ...s, titulo: s.lv < F.nivelDe(FORTE) ? `Forte abre no ${F.nivelDe(FORTE)}` : s.lv < F.nivelDe(APELAO) ? `Apelão abre no ${F.nivelDe(APELAO)}` : 'Todas as faixas abertas' });
	const n = OficioKit.npc(s.npc, { quem: 'ferreiro', fazer: 'usar a fornalha e fazer peças', admin: s.admin }), l = s.npc.l?.[0];
	near.disabled = !n || !l;
	near.textContent = !n ? 'Perto do ferreiro' : l ? 'Ver onde está o ferreiro' : 'Nenhum ferreiro no mundo';
	near.title = n ? n.texto.replace(/<[^>]+>/g, '') : s.npc.on ? 'Dá para usar a fornalha e fazer peças' : 'O servidor não pede um ferreiro por perto';
	near.dataset.map = l && n ? l[1] : '';
	adm.disabled = !s.admin;
	$('.fe-mc').textContent = prefs.meta.length;
}
function draw() {
	if (!win.__active) return;
	for (const b of $$('.fe-tabs button')) b.classList.toggle('on', b.dataset.t === prefs.tab);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== prefs.tab;
	if (!F.st || !F.cat) {
		const box = $(`.fe-pane[data-p="${prefs.tab}"] .fe-rec`) || $('.fe-goal');
		box.innerHTML = `<div class="ui-panel fe-scroll">${failed ? `<div class="ui-empty"><button class="ui-btn fe-retry">${esc(/ligue|desligad/i.test(failed) ? failed : RETRY_TEXT)}</button></div>` : vazio('Lendo do servidor…')}</div>`;
		return;
	}
	drawTop();
	DRAW[prefs.tab]();
}
async function refresh() {
	failed = '';
	await loadRetry(() => F.load(), { alive: () => win.__active, onFail: e => { failed = e.message; draw(); } });
}

// ---------------------------------------------------------------- ações
async function act(run) {
	if (busy) return;
	busy = true;
	draw();
	try { await run(); } catch (e) { say(e.message, 'bad'); }
	busy = false;
	await F.load().catch(() => {});
	draw();
}
const subiu = ([a, b]) => (b > a ? ` Ferreiro no nível ${b}!` : '');
async function fazer(id) {
	const m = F.receita(id);
	const lista = m.filter(([x]) => x !== DUST && x !== ZENY).map(([x, n]) => `${fmt(n)} ${F.nome(x)}`).join(', '), pago = m.filter(([x]) => x === DUST || x === ZENY).map(([x, n]) => `${quanto(x, n)} ${x === DUST ? 'Dust' : 'zeny'}`).join(' e ');
	const already = F.marca(id) === 2 ? ' Você já tem esta.' : '';
	if (!await UiTheme.winConfirm(win, { title: `Fazer ${F.nome(id)}?`, text: `Gasta ${lista}${pago ? `, ${pago}` : ''}. Não tem volta.${already}`, ok: 'Fazer' })) return;
	await act(async () => {
		const r = await F.gastar(`fazer ${id} ${prefs.kafra ? 1 : 0}`);
		if (prefs.meta.includes(id)) { prefs.meta = prefs.meta.filter(x => x !== id); save(); }
		say(`${F.nome(id)} feita. Está na mochila, sem afixo.${subiu(r.lv)}`);
	});
}
const coleta = k => act(async () => {
	const r = await F.gastar(`coleta ${k}`), n = Object.values(r.made).reduce((a, b) => a + b, 0);
	say(`${fmt(n)} lingote${n === 1 ? '' : 's'} na mochila${r.extra ? `, ${r.extra} a mais` : ''}, +${fmt(r.xp)} EXP.${subiu(r.lv)}${r.stop ? ' A mochila encheu.' : ''}`, r.stop ? 'warn' : 'ok');
});
const acende = () => act(async () => { await F.gastar(`acende ${S.forno} ${S.ling} ${S.n} ${prefs.kafra ? 1 : 0}`); say(`Fornalha ${S.forno} acesa. Eu aviso quando terminar.`); });
async function apaga(k) {
	if (!await UiTheme.winConfirm(win, { title: `Apagar a fornalha ${k}?`, text: 'O material do que ainda não ficou pronto volta para a mochila. O tempo que já passou se perde.', ok: 'Apagar' })) return;
	await act(async () => { await F.gastar(`apaga ${k}`); say('Fornalha apagada. O material voltou para a mochila.'); });
}
function goal(ids) {
	const add = ids.filter(id => !prefs.meta.includes(id));
	prefs.meta = add.length ? [...prefs.meta, ...add] : prefs.meta.filter(id => !ids.includes(id));
	save();
	say(add.length ? add.length > 1 ? `${add.length} peças entraram na meta.` : `${F.nome(add[0])} entrou na meta.` : 'Saiu da meta.');
	draw();
}

// ---------------------------------------------------------------- aviso da fornalha
/** Relógio próprio: vale com a janela fechada e em qualquer mapa. */
let clock = 0, warned = new Set();
function watch() {
	clearTimeout(clock);
	const list = F.st ? F.fornos() : [], done = list.filter(f => !f.restam && f.prontos), next = Math.min(...list.filter(f => f.restam).map(f => f.fim));
	icon.getRoot?.()?.querySelector('i')?.classList.toggle('on', done.length > 0);
	const fresh = done.filter(f => !warned.has(f.k));
	warned = new Set(done.map(f => f.k));
	if (fresh.length && prefs.avisa) NotifyCenter.aviso({ icon: '⚒', cls: 'rank', title: fresh.length > 1 ? `${fresh.length} fornalhas prontas` : 'Fornalha pronta', text: `${fresh.map(f => `${fmt(f.prontos)} ${F.nome(f.item)}`).join(', ')}. Colete no ferreiro.`, click: () => { prefs.tab = 'ling'; win.open(); } });
	if (Number.isFinite(next)) clock = setTimeout(watch, Math.min(2e9, next * 1000 + 800));
}
F.onChange(what => { if (what === 'estado') watch(); draw(); });
Armario.onChange(() => { if (win.__active && F.st && !busy && prefs.tab === 'sets') draw(); });
Banco.onChange(() => { if (win.__active && F.st && !busy) draw(); });

// ---------------------------------------------------------------- janela
win.setTransport = F.setTransport;
/** "@@event ferreiro catalogo" (o admin mudou a lista) e "npc 0|1" (chegou perto ou se afastou). */
win.serverEvent = function (text) {
	if (/^catalogo/.test(text)) { F.catalogChanged(); return; }
	if (/^npc/.test(text) && win.__active) F.load(false).catch(() => {});
};
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); Banco.load().catch(() => {}); if (!Armario.data) Armario.load().catch(() => {}); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Abre direto numa peça (menu, Banco, admin). */
win.openAt = function (id) { this.open(); prefs.tab = 'pecas'; S.sel.pecas = Number(id); draw(); };
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('.fe-close')) win.close();
	else if (t('.fe-help')) guide.open();
	else if (t('.fe-retry')) { failed = ''; draw(); refresh(); }
	else if (t('button:disabled')) return;
	else if ((x = t('[data-t]'))) { prefs.tab = x.dataset.t; save(); draw(); }
	else if (!F.st) return;
	else if ((x = t('[data-coleta]'))) coleta(+x.dataset.coleta);
	else if ((x = t('[data-apaga]'))) apaga(+x.dataset.apaga);
	else if (t('[data-acende]')) acende();
	else if ((x = t('[data-forno]'))) { S.forno = +x.dataset.forno; const f = F.fornos().find(k => k.k === S.forno); if (f) S.ling = f.item; drawLing(); }
	else if ((x = t('[data-n]'))) { const l = F.lingotes.get(S.ling); S.n = x.dataset.n === 'max' ? Math.max(1, Math.min(F.st.fila, dapara(l))) : S.n + +x.dataset.n; drawLrec(); }
	else if ((x = t('[data-ling]'))) { S.ling = +x.dataset.ling; drawLing(); }
	else if ((x = t('[data-set]'))) { S.set = x.dataset.set; S.sel.sets = 0; drawSets(); }
	else if ((x = t('[data-pc]'))) { S.sel.sets = +x.dataset.pc; for (const n of $$('.pc')) n.classList.toggle('on', n === x); painel('sets'); }
	else if (t('[data-goalset]')) { const s = F.sets.find(k => k.id === S.set); goal(versaoDe(s).ids.filter(id => !F.tem(id) && F.pecas.get(id)?.on && !prefs.meta.includes(id))); }
	else if ((x = t('[data-goal]'))) goal([+x.dataset.goal]);
	else if ((x = t('[data-make]'))) fazer(+x.dataset.make);
	else if ((x = t('[data-map]'))) { if (x.dataset.map) WorldData.actions?.open?.(x.dataset.map); }
	else if (t('.fe-goadm')) globalThis.__ferreiroAdmin?.open();
	else if ((x = t('[data-where]')) && !t('.islot')) { const id = +x.dataset.where, map = F.mapasDe(id)[0]; if (F.lingotes.has(id)) { S.ling = id; prefs.tab = 'ling'; draw(); } else if (map) WorldData.actions?.open?.(map); else Banco.open(id); }
	else if ((x = t('.fe-plist [data-id]'))) { S.sel.pecas = +x.dataset.id; plist.sync(); painel('pecas'); }
}
function onChange(event) {
	const n = event.target, f = n.dataset.f;
	if (n.classList.contains('fe-kafra')) { prefs.kafra = F.prefs.kafra = n.checked; save(); F.load(false).catch(e => say(e.message, 'bad')); }
	else if (n.closest('.fe-cls')) { prefs.cls = +n.value; S.va = {}; S.sel.sets = 0; save(); draw(); }
	else if (n.classList.contains('fe-var')) { S.va[S.set] = +n.value; S.sel.sets = 0; drawSets(); }
	else if (n.classList.contains('fe-n')) { S.n = Number(n.value.replace(/\D/g, '')) || 1; drawLrec(); }
	else if (!F.st) return;
	else if (f === 'sfx') { S.sfx = n.value; drawSets(); }
	else if (f === 'lug' || f === 'fx') { S[f] = n.value; drawPecas(); }
	else if (f === 'cls') { S.cls = n.checked; drawPecas(); }
}
win.init = function () {
	const r = this.getRoot(), opt = (v, t) => `<option value="${v}">${t}</option>`, f = k => r.querySelector(`[data-f="${k}"]`), faixas = [MEDIO, FORTE, APELAO].map(n => opt(n, FAIXA[n])).join('');
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.fe-title');
	r.querySelector('.fe-cls select').innerHTML = opt(-2, 'A do personagem') + opt(-1, 'Toda classe') + CLASSES.map((c, n) => opt(n, c)).join('');
	r.querySelector('.fe-cls select').value = prefs.cls;
	r.querySelector('.fe-kafra').checked = prefs.kafra;
	f('sfx').innerHTML = opt('', 'Todas as faixas') + faixas;
	f('fx').innerHTML = opt('', 'Toda faixa') + faixas + opt(PROVA, FAIXA[PROVA]) + opt(RELIQUIA, FAIXA[RELIQUIA]);
	f('lug').innerHTML = optLugar();
	plist = VirtualList.attach(r.querySelector('.fe-plist'), { h: 44, empty: 'Nenhuma peça com esses filtros.', sync: (el, id) => pick(el, id, 'pecas'), make: id => {
		const el = document.createElement('div'), p = F.pecas.get(id);
		el.className = 'fe-row r-pec';
		el.dataset.id = id;
		el.innerHTML = `${slot(id)}<span class="cut">${esc(F.nome(id))}</span><small>${lugar(id)}</small><small class="num">nv ${F.info(id).nv || 1}</small>${tag(p.f)}<small class="cut">${esc(p.g)}</small>${marca(id)}`;
		fillSlots(el);
		return el;
	} });
	guide = WinGuide.attach(win, { title: 'Como funciona o Ferreiro', topics: () => topics(F), paint: fillSlots, go: where => { if (where.startsWith('map:')) WorldData.actions?.open?.(where.slice(4)); else { prefs.tab = where; draw(); } } });
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	let typing = 0;
	r.addEventListener('input', event => { const k = event.target.dataset.f; if (k !== 'q') return; S[k] = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active && F.st) drawPecas(); }, 150); });
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	const box = () => r.querySelector('#FerreiroWindow'), lists = () => plist.paint();
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1140, h: 700 }, onResize: lists });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply(), onChange: lists });
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.fe-key'), clear: r.querySelector('.fe-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); draw(); clearInterval(tick); tick = setInterval(() => { if (win.__active && F.st && prefs.tab === 'ling') { drawFornos(); } }, 1000); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (open) open.hidden = true; else this.close();
	return false;
};
win.onRemove = function () {
	clearInterval(tick);
	keyControl?.cancel?.();
	guide?.close();
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};
/** Troca de personagem do grupo: a mochila e a classe são de outro; nível, fornalhas e Kafra são da conta. */
win.onTrocaPersonagem = function () { F.forget(); S.va = {}; S.sel.sets = 0; if (this.__active) { draw(); refresh(); } };

let conta = 0;
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () {
	if (keepOpen && !win.__active) { win.append(); refresh(); }
	if (conta !== Session.AID) { conta = Session.AID; warned = new Set(); setTimeout(() => F.load(false).catch(() => { conta = 0; }), 5000); }   // para avisar da fornalha com a janela fechada
	else watch();
};
globalThis.__ferreiroWindow = win;
export const ferreiroIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'ferreiro.open', label: 'Abrir o Ferreiro', module: 'Ferreiro', group: 'midgard', icon: ferreiroIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
