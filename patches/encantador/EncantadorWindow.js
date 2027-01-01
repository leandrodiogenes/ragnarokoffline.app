/**
 * Janela Encantador (#1826): um Supremo na arma e uma linha em armadura, capa, botas e topo, com materiais das dungeons. Prévia aprovada: ro-source/docs/encantamentos/janela.html.
 * Contas e pedidos: Encantador.js. Peças de tela divididas com os outros ofícios: OficioTela.js. Servidor: encantador.cpp (protocolo no .hpp). Instalado por scripts/mochila/encantador.py.
 *
 * Nada muda de lugar: as abas estão sempre montadas, cada bloco tem altura fixa, e o que ainda não chegou do servidor aparece como "…" no mesmo lugar.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import OficioKit from 'UI/Components/CraftKit/OficioKit.js';
import { DUST, ZENY, esc, fillSlots, fmt, ing, lido, slot, zen } from 'UI/Components/CraftKit/OficioTela.js';
import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import T, { CLASSES, CORACAO, CROWN, FAMS, GRADE, HEART, LINHAS, LUGAR, ONDE, SIGIL, SKILLS, SUPREMO } from './Encantador.js';
import { topics } from './EncantadorGuia.js';
import html from './EncantadorWindow.html?raw';
import base from 'UI/Components/CraftKit/OficioTela.css?raw';
import css from './EncantadorWindow.css?raw';

const win = new GUIComponent('EncantadorWindow', base + css);
win.render = () => html;
const icon = new GUIComponent('EncantadorIcon', ':host{--ui-mod:#7d6bd6;right:3px;top:319px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Encantador"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M12 3l6 7-6 11-6-11z"/><path d="M6 10h12"/><path style="stroke:var(--ui-gold)" d="M19 3v4M17 5h4M4 16v4M2 18h4"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('EncantadorWindow', { x: 200, y: 60, w: 0, h: 0, max: false, hotkey: null, kafra: true, tab: 'enc' }, 1.0);
const save = () => prefs.save?.();
T.prefs.kafra = prefs.kafra;
const S = { lugar: -1, f: -1, ver: 0, cat: 0, ordem: new Map() };   // ver: nível à mostra (0 = o próximo); cat: família da aba Todos, 'k' = skills, 'a' = Achados
let keepOpen = false, busy = false, failed = '', resizer = null, maxer = null, guide = null, keyControl = null, escolha = null;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const say = (text, tone = 'ok') => UiTheme.winToast(win, text, tone);
const setHTML = (box, text) => { const top = box.scrollTop; box.innerHTML = text; fillSlots(box); box.scrollTop = top; };
const vazio = t => `<div class="ui-empty">${t}</div>`;
const vz = x => `x${x.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const sinal = (n, un) => `${n > 0 ? '+' : ''}${fmt(n)}${un}`;
const nomeF = f => FAMS[f].n, nomeFN = (f, n) => (T.unico(f) ? nomeF(f) : `${nomeF(f)}, ${T.nomeN(f, n)}`);
const noN = (f, n) => (T.skill(f) ? 'na arma' : !T.sup(f) && n > 10 ? `na ${T.nomeN(f, n)}` : `no ${T.nomeN(f, n)}`), oN = (f, n) => (!T.sup(f) && n > 10 ? 'a ' : 'o ') + T.nomeN(f, n);
const peca = () => T.vestidas()[S.lugar] || null;

/** O golpe que o servidor calculou, ou null enquanto não chega; quando chega, a janela se redesenha. */
const contas = new Map();
let pinta = 0;
function gp(p, f) {
	if (!p || T.cheia(p) && !T.saem(p).length) return { erro: '' };
	const k = `${T.rev}.${p.uid}.${f}`;
	if (!contas.has(k)) {
		if (contas.size > 200) contas.clear();
		contas.set(k, null);
		T.golpe(p, f).then(r => { contas.set(k, r); clearTimeout(pinta); pinta = setTimeout(draw, 0); });
	}
	return contas.get(k);
}

// ---------------------------------------------------------------- Encantar
const itemDe = p => { let real = null; try { real = Equipment.getUI().getWorn(p.idx + 2); } catch (_e) { /* ainda sem a tela de equipamento */ } return real?.ITID === p.id ? real : { ITID: p.id, IsIdentified: 1, RefiningLevel: p.r, enchantgrade: p.g, slot: { card1: p.c[0], card2: p.c[1], card3: p.c[2], card4: p.c[3] } }; };
const TIPO = { carta: 'Carta', forja: 'Da Forja', selo: 'Selo', enc: 'Do Encantador' };
const esp4 = p => T.espacos(p).map(e => (e.tipo === 'nada' ? '' : e.card ? `<span class="en-e4 ${e.tipo}" title="${TIPO[e.tipo]}: ${esc(T.nome(e.card))}">${slot(e.card)}</span>` : e.tipo === 'carta' ? '<span class="en-e4" title="Slot de carta, vazio">C</span>' : '<span class="en-e4 livre" title="Livre para encantamento"></span>')).join('');
function resumo(p) {
	const e = T.de(p), n = T.livre(p);
	return e ? esc(nomeFN(e.f, e.n)) : n ? `<span class="ui-muted">${n} ${n > 1 ? 'livres' : 'livre'}</span>` : '<span class="ui-muted">Sem espaço livre</span>';
}
function drawPecas() {
	const box = $('.en-pcs');
	setHTML(box, T.vestidas().map((p, n) => (p ? `<button class="en-pc ${n === S.lugar ? 'on' : ''}" data-pc="${n}"><span class="tl"></span><span style="min-width:0"><small class="cut">${LUGAR[n]}</small><b class="cut" title="${esc(T.nome(p.id))}">${esc(T.nome(p.id))}</b></span><span class="st">${esp4(p)}<span class="cut">${resumo(p)}</span></span></button>`
		: `<button class="en-pc" disabled><span class="en-casa"></span><span style="min-width:0"><small class="cut">${LUGAR[n]}</small><b class="cut">Nada vestido</b></span><span class="st"></span></button>`)).join(''));
	box.querySelectorAll('[data-pc]').forEach(b => { const p = T.vestidas()[+b.dataset.pc]; b.querySelector('.tl').replaceWith(ItemTile.create(itemDe(p), { count: 0 })); });
}
/** A ordem da lista: do que mais ajuda para o que não ajuda. Fica a mesma enquanto a janela está aberta, para nada pular depois de encantar. */
function ordem(p) {
	const fs = T.aceita(p.lugar), k = `${p.uid}`, r = gp(p, -1);
	if (S.ordem.has(k) && S.ordem.get(k).length === fs.length) return S.ordem.get(k);
	if (!r) return null;
	const nota = f => (r.t?.get(f) > 1.004 ? r.t.get(f) : f === 6 ? 1.003 : f === 7 ? 1.002 : r.t ? 0 : 1);
	const l = [...fs].sort((a, b) => nota(b) - nota(a) || a - b);
	if (r.t) S.ordem.set(k, l);
	return l;
}
const soAjuda = f => ({ 6: 'Defesa', 7: 'Cura', 11: 'Defesa', 15: 'Cura' }[f] || (T.achado(f) ? 'Outro efeito' : 'Não ajuda'));
function onde(f, p) {
	const t = T.tem(f, p), mx = T.teto(f);
	if (T.achado(f)) return t.em === 'aqui' ? 'Achado, nesta peça' : t.em === 'guardado' ? 'Achado, guardado' : `Achado, ${t.em === 'peca' ? LUGAR[t.peca.lugar] : 'na mochila'}`;
	return !t.n ? (T.skill(f) ? 'um nível só' : `vai até ${oN(f, mx)}`) : t.em === 'aqui' ? (T.skill(f) ? 'nesta peça' : `${T.nomeN(f, t.n)} de ${T.nomeN(f, mx).replace('nível ', '')}`) : t.em === 'guardado' ? `guardado, ${T.nomeN(f, t.n)}` : `${t.em === 'peca' ? LUGAR[t.peca.lugar] : 'Mochila'}: ${T.nomeN(f, t.n)}`;
}
function drawLista(p) {
	const sup = S.lugar === 0, l = p && ordem(p), r = p && gp(p, -1);
	$('.en-lt').textContent = sup ? 'Supremos' : 'Linhas';
	$('.en-ls').textContent = sup ? 'A arma aceita um' : 'Cada peça aceita uma, sem repetir';
	if (!p) { setHTML($('.en-lista'), vazio('Vista uma peça para encantar.')); return; }
	if (l && !l.includes(S.f)) { S.f = T.de(p)?.f ?? l.find(f => !T.tem(f, p).n) ?? l[0]; S.ver = 0; }
	if (!l) { $('.en-lista').innerHTML = T.aceita(p.lugar).map(() => '<div class="en-li"><span class="ui-skel" style="width:34px;height:34px"></span><span class="ui-skel" style="width:60%;height:14px"></span><span></span></div>').join(''); return; }
	setHTML($('.en-lista'), l.map(f => { const t = T.tem(f, p), x = r?.t?.get(f);
		return `<button class="en-li ${f === S.f ? 'on' : ''}" data-f="${f}">${slot(FAMS[f].ids[Math.max(0, t.n - 1)])}<span style="min-width:0"><b class="cut">${esc(nomeF(f))}</b><small class="cut">${esc(FAMS[f].d)}</small></span><span class="lv num"><b>${!r ? '…' : r.erro !== undefined ? '–' : x > 1.004 ? vz(x) : soAjuda(f)}</b><small class="cut">${esc(onde(f, p))}</small></span></button>`; }).join(''));
}
/** O que o nível dá, ao lado do que esta família já dá: [nome, agora, nele, unidade]. */
function compara(f, a, b, p) {
	const de = new Map((a ? T.efeitos(f, a, p) : []).map(x => [x[0] + x[2], x])), para = new Map(T.efeitos(f, b, p).map(x => [x[0] + x[2], x]));
	return [...new Set([...para.keys(), ...de.keys()])].map(k => [(para.get(k) || de.get(k))[0], de.get(k)?.[1], para.get(k)?.[1], (para.get(k) || de.get(k))[2]]);
}
/** Tudo o que o painel e o botão precisam saber da família escolhida nesta peça. */
function plano(p) {
	const f = S.f, mx = T.teto(f), t = T.tem(f, p), n = t.n, cheio = n >= mx, prox = Math.min(mx, n + 1), ver = Math.min(FAMS[f].ids.length, S.ver || prox), aqui = T.de(p), mover = n > 0 && t.em !== 'aqui';
	const c = ver > n && ver <= mx ? T.custo(f, ver) : null;
	return { f, mx, t, n, cheio, prox, ver, aqui, mover, c, troca: aqui && aqui.f !== f, longe: !mover && ver !== prox, falta: c && ver === prox && !mover ? T.falta(c) : [] };
}
const PARA = { 3: ' O resto é a Acute Jewel, na arma.', 7: ' A Joia dela perde a cura.' };
function porque(p, k) {
	const { f, n, t, ver, mx, prox, aqui } = k, sai = k.troca ? ` ${nomeFN(aqui.f, aqui.n)}, sai e fica guardado.` : '', la = t.em === 'peca' ? `Está em "${LUGAR[t.peca.lugar]}"` : t.em === 'mochila' ? `Está em ${T.nome(t.peca.id)}, na mochila` : 'Está guardado';
	if (p.no) return p.no;
	if (T.achado(f) && !k.mover) return 'O efeito liga sozinho durante a luta.';
	if (k.mover) return `${la}${T.achado(f) ? '' : `, ${noN(f, n)}`}. Vem de graça e sem chance de falha.${sai}`;
	if (k.longe) return `Você está vendo ${oN(f, ver)}. ${k.cheio ? 'Este encantamento está completo.' : `O próximo passo é ${oN(f, prox)}.`}`;
	if (k.cheio) return !T.sup(f) && mx < FAMS[f].ids.length ? `Na peça, ${nomeF(f)} para no ${mx}.${PARA[f] || ''}` : 'Este encantamento está completo.';
	if (k.falta.length) return `Falta ${k.falta.length > 2 ? `${k.falta.slice(0, 2).join(', ')} e mais ${k.falta.length - 2}` : k.falta.join(' e ')}.`;
	if (T.longe()) return 'Só dá para encantar perto do encantador.';
	return sai.trim() || (T.cheia(p) ? 'Os quatro espaços estão ocupados: você escolhe o que sai, e fica guardado.' : 'Falhar não quebra nem baixa o nível.');
}
function drawLado(p) {
	const box = $('.en-lado');
	if (!p || S.f < 0 || !T.aceita(p.lugar).includes(S.f)) { box.innerHTML = `<div class="ui-panel fe-scroll">${vazio(p ? 'Calculando o seu golpe…' : 'Escolha uma peça.')}</div>`; return; }
	const k = plano(p), { f, n, ver, c, mx } = k, r = gp(p, f), g1 = r?.n?.[ver - 1], g0 = r?.de ?? 1, ach = T.achado(f), linhas = ach ? [] : compara(f, n, ver, p), comEle = ach || (k.aqui && T.achado(k.aqui.f));
	const acao = k.mover ? (k.t.em === 'guardado' ? 'Pôr na peça' : 'Trazer para esta peça') : k.longe && !k.cheio ? `Voltar ao ${T.nomeN(f, k.prox)}` : k.cheio ? (ach ? 'Nesta peça' : 'Completo') : k.troca ? 'Trocar' : 'Encantar';
	const livre = (k.longe && !k.cheio && !k.mover) || (!p.no && !T.longe() && !busy && !(T.cheia(p) && !T.saem(p).length) && (k.mover || (!k.cheio && !k.falta.length)));
	const nota = c ? [c.bonus && `${c.base}% mais ${c.ch - c.base}% das falhas`, c.so && c.ch < 100 && `Cada falha soma ${c.so}%`].filter(Boolean).join('. ') : '';
	setHTML(box, `<div class="en-hd">${slot(FAMS[f].ids[ver - 1])}<h3 class="cut" style="flex:1;min-width:0">${esc(nomeF(f))} ${T.unico(f) ? '' : T.nomeN(f, ver)}</h3></div>
		<div class="en-tr">${Array.from({ length: mx }, (_x, j) => `<button class="${j < n ? 'ok' : ''} ${j + 1 === ver ? 'px' : ''}" data-v="${j + 1}" title="${esc([T.nomeN(f, j + 1), ...T.efeitos(f, j + 1, p).map(([a, b, u]) => `${a} ${sinal(b, u)}`)].join('\n'))}" aria-pressed="${j + 1 === ver}">${T.curto(f, j + 1)}${!T.sup(f) && j === 10 ? '<small>Joia</small>' : j === 0 && mx > 1 ? '<small>Clique num nível para ver</small>' : ''}</button>`).join('')}</div>
		<div class="ui-panel en-da"><table class="ui-table"><thead><tr><th>O que dá</th><th class="r">${ach ? '' : n ? `Você, ${T.nomeN(f, n).replace('nível ', '')}` : 'Agora'}</th><th class="r">${ach ? '' : T.unico(f) ? 'Com ele' : T.nomeN(f, ver).replace('nível', 'Nível')}</th></tr></thead><tbody>${ach ? FAMS[f].e.map(x => `<tr><td colspan="3" class="wrap">${esc(x)}</td></tr>`).join('') : linhas.map(([q, a, b, u]) => `<tr><td>${esc(q)}</td><td class="r">${a === undefined ? '–' : sinal(a, u)}</td><td class="r ${ver === n || Math.abs(a || 0) === Math.abs(b || 0) ? '' : Math.abs(b || 0) > Math.abs(a || 0) ? 'en-bom' : 'en-mau'}">${b === undefined ? 'perde' : sinal(b, u)}</td></tr>`).join('') || '<tr><td colspan="3">Nada com a sua peça de agora.</td></tr>'}</tbody></table></div>
		<div class="en-go" title="Estimado pelo servidor com o seu personagem de agora${comEle ? '. A conta do Achado é com o efeito dele ligado' : ''}"><span>Seu golpe <small>${comEle ? 'com o efeito ligado' : 'estimado'}</small></span><b class="${g1 > g0 + .004 ? 'en-bom' : g1 < g0 - .004 ? 'en-mau' : ''}">${!r ? '…' : g1 === undefined ? '–' : Math.abs(g1 - g0) < .005 ? (g1 > 1.004 ? vz(g1) : 'não muda') : `${vz(g0)} → ${vz(g1)}`}</b></div>
		<div class="ui-panel en-ing">${c ? c.mats.map(([m, q]) => ing(m, q, { nome: T.nome(m), tem: T.have(m), onde: T.origem(m) })).join('') + ing(DUST, c.dust, { nome: `Dust${c.mats.length > 3 ? ` e ${zen(c.zeny)} de zeny` : ''}`, tem: T.st.dust, onde: 'Reciclagem' }) + (c.mats.length < 4 ? ing(ZENY, c.zeny, { nome: 'Zeny', tem: T.st.zeny }) : '') : vazio(k.mover || n ? 'Nada a pagar.' : 'Este nível não sai aqui.')}</div>
		<div class="en-ch"><b>${c ? `${c.ch}%` : ''}</b><span>${c ? 'de chance neste passo' : ''}</span><small class="cut">${nota}</small></div>
		<div class="en-why">${esc(porque(p, k))}</div><button class="ui-btn pri en-faz" ${livre ? '' : 'disabled'}>${acao}</button>`);
}
function drawEnc() {
	const v = T.vestidas();
	if (!v[S.lugar]) { S.lugar = [3, 1, 2, 4, 0].find(n => v[n]) ?? -1; S.ver = 0; }
	drawPecas();
	drawLista(v[S.lugar]);
	drawLado(v[S.lugar]);
}

// ---------------------------------------------------------------- Todos
const PEDE = p => (p < 4 ? 'Só os materiais' : T.nome(T.especial(p))), DE = p => (p < 4 ? 'Qualquer dificuldade' : p < 7 ? 'Pesadelo' : T.origem(T.especial(p)));
function notaDe(f, p) {
	if (f < LINHAS) return T.teto(f) < FAMS[f].ids.length ? `Na peça, para no ${T.teto(f)}.${PARA[f] || ''}` : 'Depois do 10 vira Joia, que troca parte do efeito: o traço mostra o que ela perde.';
	return p ? `Valores com a sua arma +${p.r}${p.g ? `, grade ${GRADE[p.g]}` : ', sem grade'}, e os seus traits de agora. Só um Supremo, porque ele fica na arma.` : 'Vista uma arma para ver os valores dela.';
}
function drawTodos() {
	const item = (k, n, d, ic) => `<button class="en-li ${String(S.cat) === String(k) ? 'on' : ''}" data-c="${k}">${slot(ic)}<span style="min-width:0"><b class="cut">${esc(n)}</b><small class="cut">${esc(d)}</small></span></button>`, sec = t => `<div class="ui-sec"><span>${t}</span></div>`;
	const fam = f => item(f, nomeF(f), FAMS[f].d, FAMS[f].ids[0]);
	setHTML($('.en-cat'), sec('Linhas: armadura, capa, botas e topo') + FAMS.slice(0, LINHAS).map((_f, i) => fam(i)).join('') + sec('Supremos: só na arma') + FAMS.slice(LINHAS, SKILLS).map((_f, i) => fam(i + LINHAS)).join('') + item('k', 'Skill da sua classe', '18 classes', FAMS[SKILLS].ids[0]) + sec('Achados: caem prontos no Abismo') + item('a', 'Achados', `Você já achou ${T.ACHADOS.filter(T.jaAchou).length} de ${T.ACHADOS.length}`, FAMS[T.ACHADOS[0]].ids[0]));
	const th = $('.en-th'), nt = $('.en-nt'), tab = $('.en-tab');
	if (S.cat === 'k') {
		const arma = T.vestidas()[0], val = f => T.efeitos(f, 1, arma || {})[0]?.[1];
		setHTML(th, `${slot(FAMS[SKILLS].ids[0])}<h3>Skill da sua classe</h3><span class="ui-muted cut">Só a skill escolhida, na arma</span>`);
		nt.textContent = `Paga com ${fmt(T.v('marca'))} Marcas da Provação da classe. Arma +9 dá 30%, +12 dá 35% e +16 dá 40%.${arma && T.st.classe >= 0 ? ` Na sua, +${arma.r}: ${val(T.aceita(0).find(T.skill))}%.` : ''}`;
		tab.innerHTML = `<table class="ui-table"><thead><tr><th style="width:190px">Classe</th><th>Skills que você pode escolher</th></tr></thead><tbody>${CLASSES.map(([c], i) => `<tr class="${i === T.st.classe ? 'eu' : ''}"><td><b>${c}</b></td><td class="wrap">${FAMS.filter(f => f.c === i).map(f => esc(f.n)).join(', ')}</td></tr>`).join('')}</tbody></table>`;
		return;
	}
	if (S.cat === 'a') {
		const v = T.vestidas(), pc = [v[3], v[1], v[2], v[4]].find(x => x && (T.livre(x) || x.spot >= 0)), ra = v[0] && gp(v[0], -1), rp = pc && gp(pc, -1);
		const val = (r, f) => (!r ? (r === null ? '…' : '–') : r.erro !== undefined ? '–' : r.t.get(f) > 1.004 ? vz(r.t.get(f)) : '–');
		const onde1 = f => { const t = T.tem(f, null); return !t.n ? (T.jaAchou(f) ? 'já achou' : '') : t.em === 'guardado' ? 'em Guardados' : t.em === 'peca' ? LUGAR[t.peca.lugar] : 'na mochila'; };
		setHTML(th, `${slot(FAMS[T.ACHADOS[0]].ids[0])}<h3>Achados</h3><span class="ui-muted cut">O Encantador não faz estes</span>`);
		nt.textContent = nt.title = 'Caem prontos em vitória no Abismo com baú e vão para Guardados. Os de arma, do Abismo IV em diante. Seu golpe é com o efeito ligado.';
		setHTML(tab, `<table class="ui-table en-ach"><thead><tr><th colspan="2">Achado</th><th>Vai em</th><th>O que dá</th><th class="r">Seu golpe</th><th>Você</th></tr></thead><tbody>${T.ACHADOS.map(f => `<tr class="${T.tem(f, null).n ? 'eu' : ''}"><td>${slot(FAMS[f].ids[0])}</td><td class="wrap"><b>${esc(nomeF(f))}</b></td><td>${T.sup(f) ? 'Arma' : 'Peça'}</td><td class="wrap">${FAMS[f].e.map(esc).join('<br>')}</td><td class="r num">${val(T.sup(f) ? ra : rp, f)}</td><td class="ui-muted">${onde1(f)}</td></tr>`).join('')}</tbody></table>`);
		return;
	}
	const f = S.cat, v = T.vestidas(), dono = v.find(p => p && T.de(p)?.f === f), p = T.sup(f) ? v[0] : dono || [v[3], v[1], v[2], v[4]].find(x => x && (T.livre(x) || x.spot >= 0)) || null, mx = T.teto(f), w = p ? T.tem(f, p).n : 0, r = p && gp(p, f);
	const niv = Array.from({ length: mx }, (_x, j) => T.efeitos(f, j + 1, p || {})), col = [...new Map(niv.flat().map(x => [x[0] + x[2], x[0]]))], val = (j, k) => { const x = niv[j].find(y => y[0] + y[2] === k); return x ? sinal(x[1], x[2]) : '–'; };
	const gol = j => (!p || r?.erro !== undefined ? '–' : !r ? '…' : vz(r.n[j])), ch = j => `${T.v(`ch${T.passo(f, j + 1)}`)}%`, eu = j => (j + 1 === w ? 'eu' : '');
	setHTML(th, `${slot(FAMS[f].ids[0])}<h3>${esc(nomeF(f))}</h3><span class="ui-muted cut">${esc(FAMS[f].d)}</span>`);
	nt.textContent = nt.title = notaDe(f, p);
	setHTML(tab, mx <= 5 ? `<table class="ui-table"><thead><tr><th>O que dá</th>${niv.map((_x, j) => `<th class="r ${eu(j)}">Nível ${j + 1}</th>`).join('')}</tr></thead><tbody>${col.map(([k, n]) => `<tr><td>${esc(n)}</td>${niv.map((_x, j) => `<td class="r ${eu(j)}">${val(j, k)}</td>`).join('')}</tr>`).join('')}${[['Seu golpe', gol], ['Chance', ch], ['Pede', j => esc(PEDE(T.passo(f, j + 1)))], ['De onde vem', j => esc(DE(T.passo(f, j + 1)))]].map(([t, fn]) => `<tr><td><b>${t}</b></td>${niv.map((_x, j) => `<td class="r ${eu(j)}">${fn(j)}</td>`).join('')}</tr>`).join('')}</tbody></table>`
		: `<table class="ui-table"><thead><tr><th>Nível</th>${col.map(([, n]) => `<th class="r">${esc(n)}</th>`).join('')}<th class="r">Seu golpe</th><th class="r">Chance</th><th>Pede</th><th>De onde vem</th></tr></thead><tbody>${niv.map((_x, j) => `<tr class="${eu(j)}"><td><b>${T.nomeN(f, j + 1).replace('nível ', '')}</b></td>${col.map(([k]) => `<td class="r">${val(j, k)}</td>`).join('')}<td class="r">${gol(j)}</td><td class="r">${ch(j)}</td><td>${esc(PEDE(T.passo(f, j + 1)))}</td><td class="ui-muted">${esc(DE(T.passo(f, j + 1)))}</td></tr>`).join('')}</tbody></table>`);
}

// ---------------------------------------------------------------- Guardados e Materiais
function drawGua() {
	const l = T.guardados(), solta = T.soltas();
	setHTML($('.en-gua'), l.map(g => { const e = T.nivelDe(g.card), meu = !g.origem && e;
		return `<div class="en-mt gd">${slot(g.card)}<b class="cut">${esc(meu ? nomeFN(e.f, e.n) : T.nome(g.card))}</b><span class="cut ui-muted">${meu ? (T.achado(e.f) ? 'Achado: ' : '') + (T.sup(e.f) ? 'Arma' : 'Armadura, capa, botas ou topo') : `Da ${g.origem === 2 ? 'mesma peça' : 'Forja'}: ${esc(T.nome(g.peca))}`}</span><button class="ui-btn" data-g="${g.id}" ${busy ? 'disabled' : ''}>Pôr na peça</button></div>`; }).join('')
		+ solta.map(p => { const e = T.de(p); return `<div class="en-mt gd">${slot(p.c[p.spot])}<b class="cut">${esc(nomeFN(e.f, e.n))}</b><span class="cut ui-muted">Em ${esc(T.nome(p.id))}, na mochila</span><button class="ui-btn" data-solta="${p.uid}">Ver</button></div>`; }).join('')
		|| vazio('Nada guardado. O que sair de uma peça aparece aqui, no nível em que estava, e volta de graça. Os Achados do Abismo também chegam aqui.'));
}
function drawMat() {
	const usa = m => (m === CORACAO ? 'Linhas do nível 4 ao 6' : m === SIGIL ? 'Linhas 7 e 8 e começo dos Supremos' : m === HEART ? 'Linhas 9 e 10 e meio dos Supremos' : m === CROWN ? 'Joias e fim dos Supremos' : SUPREMO.includes(m) ? 'Supremos da arma' : FAMS.slice(0, LINHAS).filter(f => f.m.includes(m)).map(f => f.n).join(' e ') || 'Supremo da sua skill');
	const ids = [...new Set([...(T.st.classe >= 0 ? [CLASSES[T.st.classe][1]] : []), CORACAO, ...FAMS.slice(0, LINHAS).flatMap(f => f.m), ...SUPREMO, SIGIL, HEART, CROWN])];
	setHTML($('.en-mat'), '<div class="en-mt cab"><span></span><span>Material</span><span class="q">Você tem</span><span>Serve para</span><span>De onde vem</span></div>' + ids.map(m => `<div class="en-mt" ${ONDE[m] || T.abismo(m) ? `data-where="${m}" title="Abrir a dungeon"` : ''}>${slot(m)}<b class="cut">${esc(T.nome(m))}</b><span class="q num">${fmt(T.have(m))}</span><span class="cut">${esc(usa(m))}</span><span class="cut ui-muted">${esc(T.origem(m))}</span></div>`).join(''));
}

// ---------------------------------------------------------------- Administrar (só GM)
const COLS = [['mat', 'Cada material'], ['esp', 'Especial'], ['dust', 'Dust'], ['zeny', 'Zeny, em mil'], ['ch', 'Chance %'], ['so', 'Falha soma %']];
const campo = k => { const c = T.cat.cfg[k]; return `<input class="ui-input" data-r="${k}" inputmode="numeric" value="${fmt(c[0])}" title="De ${fmt(c[2])} a ${fmt(c[3])}. Padrão: ${fmt(c[1])}">`; };
function drawAdm() {
	if (root().activeElement?.matches?.('.en-adm input')) return;
	const passo = (k, t, s, st = 1) => `<div class="ui-row"><div class="lab">${t}<small>${s || '&nbsp;'}</small></div><span class="ui-num"><button data-r="${k}" data-d="-${st}">−</button>${campo(k)}<button data-r="${k}" data-d="${st}">+</button></span></div>`, opt = (list, f) => list.map(([x, n]) => `<option value="${x}" ${x === f ? 'selected' : ''}>${esc(n)}</option>`).join('');
	$('.en-adm').innerHTML = `<div class="ui-card"><h3 class="ui-sec">Custo e chance de cada passo. Vale na hora, para todos</h3><table class="ui-table"><thead><tr><th>Passo</th>${COLS.map(([, t]) => `<th class="r">${t}</th>`).join('')}<th>Especial</th></tr></thead><tbody>${Array.from({ length: 13 }, (_x, i) => i + 1).map(p => `<tr><td><b>${p > 10 ? `Joia ${p - 3}` : `Nível ${p}`}</b></td>${COLS.map(([k]) => `<td class="r">${campo(k + p)}</td>`).join('')}<td class="ui-muted">${p < 4 ? '–' : esc(T.nome(T.especial(p)))}</td></tr>`).join('')}</tbody></table><small>O Supremo começa no passo 7 e termina no 13.</small></div>
		<div class="en-duo"><div class="ui-card"><h3 class="ui-sec">Até que nível cada linha vai</h3>${FAMS.slice(0, LINHAS).map((f, i) => passo(`teto${i}`, f.n, f.ids.length > 10 ? '11 a 13 são as Joias 8 a 10' : '')).join('')}</div>
		<div class="ui-card"><h3 class="ui-sec">Regras</h3>${passo('npc', 'Exigir o encantador por perto', '1 = sim, 0 = de qualquer lugar')}${passo('marca', 'Marcas por skill', 'da Provação da classe')}</div>
		<div class="ui-card"><h3 class="ui-sec">Para testar</h3><div class="ui-row"><div class="lab">Pôr em Guardados<small>só na sua conta, sem gastar nada</small></div></div><div class="ui-row"><span class="ui-select"><select class="en-df">${opt(FAMS.map((f, i) => [i, f.n]), 0)}</select></span><span class="ui-num"><input class="ui-input en-dn" inputmode="numeric" value="1"></span><button class="ui-btn en-dar">Pôr</button></div></div></div>`;
}
async function regra(k, n) {
	const c = T.cat.cfg[k], now = Math.max(c[2], Math.min(c[3], n));
	if (now === c[0]) { drawAdm(); return; }
	try { await T.ask(`cfgset ${k}=${now}`); await T.load(); say('Salvo. Já vale para todos.'); } catch (e) { say(e.message, 'bad'); }
	draw();
}

// ---------------------------------------------------------------- desenho geral
const DRAW = { enc: drawEnc, todos: drawTodos, gua: drawGua, mat: drawMat, adm: drawAdm };
function drawFoot() {
	const s = T.st, near = $('.en-near'), l = s.npc.l?.[0], falta = T.longe();
	near.disabled = !falta || !l;
	near.textContent = !falta ? 'Perto do encantador' : l ? 'Ver o encantador' : 'Nenhum encantador';
	near.title = (OficioKit.npc(s.npc, { quem: 'encantador', fazer: 'encantar', admin: s.admin })?.texto || 'Dá para encantar aqui').replace(/<[^>]+>/g, '');
	near.dataset.map = falta && l ? l[1] : '';
	$('.en-goadm').disabled = !s.admin;
	$('.en-goadm').classList.toggle('on', prefs.tab === 'adm');
	$('.en-gc').textContent = T.guardados().length;
}
function draw() {
	if (!win.__active) return;
	if (prefs.tab === 'adm' && T.st && !T.st.admin) prefs.tab = 'enc';
	for (const b of $$('.en-tabs button')) b.classList.toggle('on', b.dataset.t === prefs.tab);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== prefs.tab;
	if (!T.st || !T.cat) {
		const box = { enc: '.en-lista', todos: '.en-tab', gua: '.en-gua', mat: '.en-mat', adm: '.en-adm' }[prefs.tab];
		$(box).innerHTML = failed ? `<div class="ui-empty"><button class="ui-btn en-retry">${esc(/ligue|desligad/i.test(failed) ? failed : RETRY_TEXT)}</button></div>` : vazio('Lendo do servidor…');
		return;
	}
	drawFoot();
	DRAW[prefs.tab]();
}
async function refresh() {
	failed = '';
	await loadRetry(() => T.load(), { alive: () => win.__active, onFail: e => { failed = e.message; draw(); } });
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
function fechaDlg(v) { $('.en-dlg').hidden = true; const fn = escolha; escolha = null; fn?.(v); }
/** Peça com os quatro espaços ocupados: o jogador diz o que sai. -1 = não precisa; null = desistiu. */
function oQueSai(p) {
	if (!T.cheia(p)) return Promise.resolve(-1);
	const box = $('.en-dlg .box');
	box.innerHTML = `<div class="ui-sec"><span>O que sai da peça?</span></div><div class="body"><div>Os quatro espaços estão ocupados. O escolhido sai quando o novo entrar e fica guardado, sem se perder. Slot de carta não recebe encantamento.</div>${T.saem(p).map((e, i) => `<label class="en-op ui-radio"><input type="radio" name="sai" value="${e.k}" ${i ? '' : 'checked'}><i></i>${slot(e.card, 'sm')}<span>${esc(T.nome(e.card))}${e.tipo === 'forja' ? ', da Forja' : ''}</span></label>`).join('')}<div class="en-acts"><button class="ui-btn" data-dlg="0">Cancelar</button><button class="ui-btn pri" data-dlg="1">Tirar e continuar</button></div></div>`;
	fillSlots(box);
	$('.en-dlg').hidden = false;
	box.querySelector('[data-dlg="1"]').focus({ preventScroll: true });
	return new Promise(done => { escolha = done; });
}
async function faz() {
	const p = peca(), k = plano(p);
	if (!k.mover && k.longe && !k.cheio) { S.ver = 0; drawLado(p); return; }
	const sai = await oQueSai(p);
	if (sai === null) return;
	await act(async () => {
		if (k.mover) {
			await T.gastar(`trazer ${T.eq(p)} ${k.t.ref} ${sai}`);
			say(`${nomeFN(k.f, k.n)} na peça.`);
		} else {
			const r = await T.gastar(`tentar ${T.eq(p)} ${k.f} ${k.prox} ${k.c.ch} ${sai} ${prefs.kafra ? 1 : 0}`);
			if (r.hit) say(`${nomeFN(k.f, k.prox)}!`); else say(`Não deu. A próxima tem ${r.chance}%.`, 'warn');
		}
		S.ver = 0;
	});
}
function guardado(id) {
	const g = T.guardados().find(x => x.id === id), e = g && T.nivelDe(g.card);
	if (!g) return;
	if (g.origem) { act(async () => { await T.gastar(`voltar ${id}`); say(`${T.nome(g.card)} de volta na peça.`); }); return; }
	abre(e.f);
}
/** Vai para a aba Encantar com esta família escolhida, numa peça que a aceite. */
function abre(f) {
	const v = T.vestidas(), l = T.sup(f) ? 0 : v[S.lugar] && S.lugar > 0 && !T.de(v[S.lugar]) ? S.lugar : [3, 1, 2, 4].find(n => v[n] && !T.de(v[n])) ?? (S.lugar > 0 ? S.lugar : 3);
	if (!v[l]) { say(T.sup(f) ? 'Vista a arma que vai receber.' : 'Vista a peça que vai receber.', 'warn'); return; }
	if (!T.aceita(l).includes(f)) { say('Essa skill é de outra classe.', 'warn'); return; }
	prefs.tab = 'enc'; S.lugar = l; S.f = f; S.ver = 0;
	save();
	draw();
}
T.onChange(() => draw());

// ---------------------------------------------------------------- janela
win.setTransport = T.setTransport;
/** "@@event encantador catalogo" (o admin mudou um número) e "npc 0|1" (chegou perto ou se afastou). */
win.serverEvent = function (text) {
	if (/^catalogo/.test(text)) T.catalogChanged();
	else if (/^npc/.test(text) && win.__active) T.load().catch(() => {});
};
win.open = function () { keepOpen = true; S.ordem.clear(); if (!this.__active) this.append(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
/** Abre na aba Todos, nos Achados (chamado pelas Dungeons). */
win.achados = function () { prefs.tab = 'todos'; S.cat = 'a'; this.open(); draw(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('.en-close')) win.close();
	else if (t('.en-help')) guide.open();
	else if (t('.en-retry')) { failed = ''; draw(); refresh(); }
	else if (t('button:disabled')) return;
	else if ((x = t('[data-dlg]'))) fechaDlg(+x.dataset.dlg ? +$('.en-dlg input:checked').value : null);
	else if ((x = t('[data-t]'))) { prefs.tab = x.dataset.t; save(); draw(); if (x.dataset.t === 'enc' && T.st) T.load().catch(() => {}); }
	else if (!T.st) return;
	else if (t('.en-goadm')) { prefs.tab = prefs.tab === 'adm' ? 'enc' : 'adm'; draw(); }
	else if (t('.en-faz')) faz();
	else if ((x = t('[data-map]'))) { if (x.dataset.map) WorldData.actions?.open?.(x.dataset.map); }
	else if ((x = t('[data-v]'))) { S.ver = +x.dataset.v; drawLado(peca()); }
	else if ((x = t('[data-pc]'))) { S.lugar = +x.dataset.pc; S.ver = 0; S.f = -1; drawEnc(); }
	else if ((x = t('[data-f]'))) { S.f = +x.dataset.f; S.ver = 0; drawLista(peca()); drawLado(peca()); }
	else if ((x = t('[data-c]'))) { S.cat = /\D/.test(x.dataset.c) ? x.dataset.c : +x.dataset.c; drawTodos(); }
	else if ((x = t('[data-g]'))) guardado(+x.dataset.g);
	else if ((x = t('[data-solta]'))) { const p = T.soltas().find(y => y.uid === x.dataset.solta); if (p) abre(T.de(p).f); }
	else if ((x = t('[data-where]')) && !t('.islot')) { const o = ONDE[+x.dataset.where]; if (o) globalThis.__dungeons?.open(o[0]); else if (T.abismo(+x.dataset.where)) globalThis.__dungeons?.abismo?.(T.abismo(+x.dataset.where)); else Banco.open(+x.dataset.where); }
	else if ((x = t('button[data-r]'))) regra(x.dataset.r, T.v(x.dataset.r) + +x.dataset.d);
	else if (t('.en-dar')) act(async () => { const f = +$('.en-df').value, n = lido($('.en-dn').value); await T.ask(`dar ${f} ${n}`); say(`${nomeFN(f, n)} em Guardados.`); });
}
function onChange(event) {
	const n = event.target;
	if (n.classList.contains('en-kafra')) { prefs.kafra = T.prefs.kafra = n.checked; save(); T.load().catch(e => say(e.message, 'bad')); }
	else if (n.dataset.r && T.cat) { n.blur(); regra(n.dataset.r, lido(n.value)); }
}
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.en-title');
	r.querySelector('.en-kafra').checked = prefs.kafra;
	guide = WinGuide.attach(win, { title: 'Como funciona o Encantador', topics: () => topics(T), paint: fillSlots, go: where => { prefs.tab = where; draw(); } });
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	const box = () => r.querySelector('#EncantadorWindow');
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1180, h: 800 } });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply() });
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.en-key'), clear: r.querySelector('.en-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); draw(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = $$('.ui-dialog').find(d => !d.hidden);
	if (!open) this.close(); else if (open.classList.contains('en-dlg')) fechaDlg(null); else open.hidden = true;
	return false;
};
win.onRemove = function () {
	if (escolha) fechaDlg(null);
	keyControl?.cancel?.();
	guide?.close();
	if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; }
	save();
};
/** Troca de personagem do grupo: as peças são de outro; Guardados e Kafra são da conta. */
win.onTrocaPersonagem = function () { T.forget(); S.ordem.clear(); S.lugar = S.f = -1; if (this.__active) { draw(); refresh(); } };

icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); refresh(); } };
globalThis.__encantadorWindow = win;
export const encantadorIcon = UIManager.addComponent(icon);
const hotkey = Hotkeys.register({
	id: 'encantador.open', label: 'Abrir o Encantador', module: 'Encantador', group: 'midgard', icon: encantadorIcon,
	legacy: { prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});

export default UIManager.addComponent(win);
