/**
 * Administrar o Ferreiro (épico 88, #1465): sugestões de peças que faltam no servidor, a lista dele, os sets, a receita de cada faixa e as regras. Só GM 99.
 * Aberta pela janela do Ferreiro. Tudo vale na hora: o servidor grava e avisa todos ("@@event ferreiro catalogo"). Prévia: ro-source/docs/ferreiro/preview.html.
 * "Não quero" é a mesma marca do Banco de itens; a de um set inteiro fica só neste client.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import F, { CLASSES, FAIXA, MEDIO, FORTE, APELAO, PROVA, RELIQUIA, REC } from './Ferreiro.js';
import { FORCA, SUGESTOES } from './FerreiroDados.js';
import { achou, descricao, esc, fillSlots, fmt, fold, horas, ing, lido, lugar, lugarIgual, optLugar, slot, zen } from './FerreiroTela.js';
import html from './FerreiroAdmin.html?raw';
import base from 'UI/Components/CraftKit/OficioTela.css?raw';
import css from './FerreiroAdmin.css?raw';

const win = new GUIComponent('FerreiroAdmin', base + css);
win.render = () => html;
const prefs = Preferences.get('FerreiroAdmin', { x: 260, y: 90, w: 0, h: 0, max: false, nao: [] }, 1.0);
const save = () => prefs.save?.();
const CATS = [['sets', 'Sets incompletos', 'Conjuntos do jogo em que falta uma ou mais peças. Incluir põe as que faltam e cria a página do set.'], ['sem', 'Sem origem', 'Peças que nada no servidor entrega.'],
	['quest', 'Quest e NPC', 'Só vêm de quest, evento, instância ou de um NPC que pede itens.'], ['caixa', 'Presas nas caixas', 'Saem do Relicário ou do Arsenal, no sorteio.'],
	['cash', 'Pacotes de cash', 'Estão nos pacotes da loja, que vão sair dela.']];
const GRUPO = { sem: 1, quest: 2, caixa: 3, cash: 4 };
const S = { a: 'sug', cat: 'sets', q: '', lug: '', cls: '-1', faixa: MEDIO, so: true, iq: '', ifx: '', on: 0, sel: new Set() };
let busy = false, list = [], groups = null, resizer = null, maxer = null, slist = null, ilist = null;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const say = (text, tone = 'ok') => UiTheme.winToast(win, text, tone);
const vazio = t => `<div class="ui-empty">${t}</div>`;
const naCaixa = id => Banco.from(id, 'own');
const plural = (n, um, mais) => `${fmt(n)} ${n === 1 ? um : mais}`;

// ---------------------------------------------------------------- sugestões
const nao = id => Banco.mark(id) === 2;
const setKey = i => SUGESTOES[i][1].join('.');
const semCaminho = id => !Banco.ready() || Banco.state(id) !== 0;
/** Peças de cada grupo que ainda não estão na lista. Refeito quando a lista ou o Banco mudam. */
function build() {
	groups = { sem: [], quest: [], caixa: [], cash: [], sets: [] };
	const name = Object.fromEntries(Object.entries(GRUPO).map(([k, n]) => [n, k]));
	for (const [k, [a, b, g]] of Object.entries(FORCA)) {
		const id = +k;
		if (g && !F.pecas.has(id) && (g > 2 || semCaminho(id))) groups[name[g]].push([id, Math.max(a, b)]);
	}
	for (const k of Object.keys(GRUPO)) groups[k] = groups[k].sort((a, b) => b[1] - a[1]).map(x => x[0]);
	const inSets = new Set(F.sets.flatMap(s => s.vars.map(v => [...v.ids].sort().join('.'))));
	groups.sets = SUGESTOES.map((_s, i) => i).filter(i => !inSets.has([...SUGESTOES[i][1]].sort().join('.')) && SUGESTOES[i][1].some(id => !F.pecas.has(id)));
}
const escondido = x => (S.cat === 'sets' ? prefs.nao.includes(setKey(x)) : nao(x));
const visiveis = c => groups[c].filter(x => (c === 'sets' ? !prefs.nao.includes(setKey(x)) : !nao(x)));
const nomes = new Map();   // set sugerido -> nome escrito pelo admin
function nomeSet(i) {
	if (nomes.has(i)) return nomes.get(i);
	const ids = SUGESTOES[i][1], c = {};
	for (const id of ids) for (const w of new Set(F.nome(id).split(' '))) if (w.length > 3) c[w] = (c[w] || 0) + 1;
	const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
	return top?.[1] > 1 ? `Conjunto ${top[0]}` : `Conjunto da ${F.nome(ids[0])}`;
}
function drawSug(keep = false) {
	if (!groups) build();
	const c = CATS.find(x => x[0] === S.cat), q = fold(S.q.trim()), sets = S.cat === 'sets', cl = +S.cls;
	$('.fa-cats').innerHTML = CATS.map(([k, n]) => `<button data-cat="${k}" class="${k === S.cat ? 'on' : ''}">${n}<span class="c num">${fmt(visiveis(k).length)}</span></button>`).join('');
	$('.fa-desc').textContent = c[2];
	const hid = groups[S.cat].filter(escondido).length;
	$('.fa-nao').textContent = `Escondidas nesta lista: ${fmt(hid)}`;
	$('.fa-volta').disabled = !hid;
	$('[data-f="lug"]').disabled = sets;
	$('[data-f="cls"]').disabled = sets;
	list = visiveis(S.cat).filter(x => (sets ? !q || fold(nomeSet(x)).includes(q) || SUGESTOES[x][1].some(id => achou(id, q)) : achou(x, q) && lugarIgual(x, S.lug) && F.cabe(x, cl)));
	if (!keep || !list.includes(S.on)) S.on = list[0] ?? -1;
	const box = $('.fa-list'), mode = sets ? 't' : 's';
	if (box.dataset.mode !== mode) { box.dataset.mode = mode; slist = null; }
	slist ||= VirtualList.attach(box, { h: 44, empty: 'Nada aqui com esses filtros.', make: sets ? rowSet : rowSug,
		sync: (el, x) => { el.classList.toggle('on', x === S.on); el.classList.toggle('sel', S.sel.has(x)); } });
	slist.set(list, keep);
	acoes();
	detalhe();
}
function row(cls, x, inner) { const el = document.createElement('div'); el.className = `fe-row ${cls}`; el.dataset.x = x; el.innerHTML = inner; fillSlots(el); return el; }
const forcaTxt = id => { const [a, b] = F.forca(id); return `${Math.max(a, b)} ${b > a ? 'mágica' : 'física'}`; };
const rowSug = id => row('r-sug', id, `<span class="ck" data-ck>✓</span>${slot(id)}<span class="cut">${esc(F.nome(id))}</span><small>${lugar(id)}</small><small class="num">${F.info(id).nv || 1}</small><small class="num">${forcaTxt(id)}</small><small class="cut">${esc(F.origem(id))}</small>`);
const rowSet = i => { const [f, ids] = SUGESTOES[i], miss = ids.filter(id => !F.pecas.has(id) && semCaminho(id)).length; return row('r-sset', i, `<span class="ck" data-ck>✓</span><span class="cut">${esc(nomeSet(i))}</span><small>falta${miss === 1 ? '' : 'm'} ${miss}</small><small class="num">força ${f}</small><span class="minis">${ids.map(id => slot(id, 'sm')).join('')}</span>`); };
function acoes() {
	const n = S.sel.size;
	$('.fa-n').textContent = n ? plural(n, 'marcado', 'marcados') : 'Nada marcado';
	$('.fa-inc').disabled = $('.fa-naoq').disabled = !n || busy;
	$('[data-f="so"]').disabled = !['caixa', 'sets'].includes(S.cat);
	$('.fa-todos').disabled = !list.length;
}
function detalhe() {
	const box = $('.fa-det'), x = S.on;
	if (x === -1 || x === undefined) { box.innerHTML = `<div class="ui-panel fe-scroll">${vazio('Escolha uma sugestão.')}</div>`; return; }
	if (S.cat === 'sets') {
		const ids = SUGESTOES[x][1];
		box.innerHTML = `<label class="ui-field"><span>Nome do set</span><input class="ui-input fa-nome" maxlength="60" value="${esc(nomeSet(x))}"></label>
			<div class="ui-panel fe-scroll">${ids.map(id => `<div class="fe-ing">${slot(id, 'sm')}<span style="min-width:0"><span class="cut">${esc(F.nome(id))}</span><small class="cut">${lugar(id)}</small></span><small>${esc(F.pecas.has(id) ? 'já na lista' : F.origem(id).slice(0, 34))}</small></div>`).join('')}</div>
			<div class="ui-panel fe-scroll">${F.bonus(ids).map(([, l]) => `<div style="padding:7px 10px;border-bottom:1px solid var(--ui-line)">${l.map(esc).join(' · ')}</div>`).join('') || vazio('Bônus de conjunto sem resumo aqui.')}</div>`;
	} else {
		const f = S.faixa, m = F.receita(x, f, 0), a = F.abates(m);
		box.innerHTML = `<div class="fe-rh">${slot(x)}<span><b class="cut">${esc(F.nome(x))}</b><small>#${x} · ${lugar(x)} · nível ${F.info(x).nv || 1}</small></span></div>
			<div class="kv"><span>Hoje</span><b class="cut" title="${esc(F.origem(x))}">${esc(F.origem(x))}</b><span>Força estimada</span><span>${F.forca(x)[0]} física, ${F.forca(x)[1]} mágica</span></div>
			<div class="ui-panel fe-lines">${descricao(x)}</div>
			<small style="flex:none">Receita na faixa ${FAIXA[f]}: ${a ? `${fmt(a)} abates, ${horas(a)} h` : 'só baús, Dust e zeny'}</small><div class="ui-panel fe-scroll">${m.map(([k, n]) => ing(k, n, false)).join('')}</div>`;
	}
	fillSlots(box);
}

// ---------------------------------------------------------------- na lista, sets, receitas e regras
const optFaixas = (list, f) => list.map(n => `<option value="${n}" ${n === f ? 'selected' : ''}>${FAIXA[n]}</option>`).join('');
function rowInc(id) {
	const p = F.pecas.get(id), el = row('r-inc', id, `${slot(id)}<span style="min-width:0"><span class="cut">${esc(F.nome(id))}</span><small class="cut">${esc(p.g) || '&nbsp;'}</small></span><small>${lugar(id)}</small><small class="num">nv ${F.info(id).nv || 1}</small>
		<span class="ui-select"><select data-m="faixa">${optFaixas([MEDIO, FORTE, APELAO, PROVA, RELIQUIA], p.f)}</select></span><label class="ui-switch" title="Sai do Relicário e do Arsenal"><input type="checkbox" data-m="so" ${p.so ? 'checked' : ''}><i></i>Só aqui</label>
		<label title="Material de dungeon desta peça, pelo ID; vazio usa o padrão"><input class="ui-input" data-m="dung" inputmode="numeric" placeholder="material: padrão" value="${p.dung || ''}" ${p.f > MEDIO ? '' : 'disabled'} style="width:100%"></label>
		<label title="Nível de Ferreiro que esta peça pede; vazio usa o da faixa"><input class="ui-input" data-m="nivel" inputmode="numeric" placeholder="nv ${F.nivelDe(p.f)}" value="${p.nivel || ''}" style="width:100%"></label>
		<span class="ui-select" title="Lingote de família, no lugar do lingote do mesmo tipo"><select data-m="ling"><option value="0">Lingote: rodízio</option>${[...F.lingotes.values()].filter(l => l.fam).map(l => `<option value="${l.id}" ${l.id === p.ling ? 'selected' : ''}>${esc(F.nome(l.id))}</option>`).join('')}</select></span>
		<label class="ui-switch" title="Ligado: o Mercado Central negocia esta peça. Desligado: o Mercado recusa, como tudo o que é só do Ferreiro"><input type="checkbox" data-m="merc" ${p.merc ? 'checked' : ''}><i></i>Mercado</label>
		<label class="ui-switch" title="Aparece na janela do jogador"><input type="checkbox" data-m="on" ${p.on ? 'checked' : ''}><i></i></label><button class="ui-btn sm" data-tira="${id}">Tirar</button>`);
	if (!p.on) el.style.opacity = '.6';
	return el;
}
function drawInc(keep = true) {
	const q = fold(S.iq.trim()), l = [...F.pecas.values()].filter(p => (achou(p.id, q) || fold(p.g).includes(q)) && (S.ifx === '' || p.f === +S.ifx)).map(p => p.id);
	ilist ||= VirtualList.attach($('.fa-ilist'), { h: 44, make: rowInc, empty: 'Nada na lista com esses filtros.' });
	ilist.set(l, keep);
	$('.fa-in').textContent = plural(l.length, 'peça', 'peças');
}
function drawSets() {
	$('.fa-sets').innerHTML = F.sets.map(s => `<div class="fe-row r-set" data-id="${s.id}" ${s.on ? '' : 'style="opacity:.6"'}><span style="min-width:0"><b class="cut">${esc(s.nome)}</b><small class="cut">${esc(s.texto) || `${s.vars[0].ids.length} peças`}</small></span><small class="num">nível ${s.nv}</small><span class="ui-select"><select data-sf>${optFaixas([MEDIO, FORTE, APELAO], s.f)}</select></span><small class="num">${plural(s.vars.length, 'versão', 'versões')}</small><label class="ui-switch" title="Aparece na aba Sets"><input type="checkbox" data-son ${s.on ? 'checked' : ''}><i></i></label><button class="ui-btn sm" data-stira>Tirar</button></div>`).join('') || vazio('Nenhum set.');
}
function drawRec() {
	const num = (f, k, v, st) => `<span class="ui-num"><button data-rf="${f}" data-rk="${k}" data-d="-${st}">−</button><input data-rf="${f}" data-rk="${k}" value="${v}"><button data-rf="${f}" data-rk="${k}" data-d="${st}">+</button></span>`;
	$('.fa-faixas').innerHTML = [MEDIO, FORTE, APELAO, PROVA, RELIQUIA].map(f => { const n = FAIXA[f]; const a = F.abates(F.receita(0, f, 0)); return `<div class="ui-card"><h3 class="ui-sec">${n}</h3><div class="ui-row"><div class="lab">Nível de Ferreiro</div>${num(f, 'nv', F.nivelDe(f), 5)}</div>${REC.map(([t, , st], k) => `<div class="ui-row"><div class="lab">${t}</div>${num(f, k, k === 17 ? zen(F.cat.rec[f][k]) : fmt(F.cat.rec[f][k]), st)}</div>`).join('')}<div class="ui-row"><div class="lab"><b>${fmt(a)} abates</b><small>${horas(a)} h por peça, ou ${horas(a / 3)} h com gum</small></div></div></div>`; }).join('');
}
const REGRAS = [['Fornalha', [['fornos', 'Fornalhas no começo', 'mais uma no nível 30 e outra no 60'], ['fila', 'Lingotes por fornalha', ''], ['t_comum', 'Minutos do lingote comum', '0 = na hora'], ['t_fino', 'Minutos do lingote fino', ''], ['t_raro', 'Minutos do lingote raro', ''], ['extra', 'Chance de um lingote a mais, em ‰', '50 = 5%'], ['extra_nv', 'Quanto a chance cresce por nível, em ‰', '']]],
	['Técnicas', [['funda', 'Fornalha funda: lingotes a mais', 'nível 10; 0 desliga a técnica'], ['leve', 'Mão leve: % de a matéria-prima voltar', 'nível 50'], ['desconto', 'Bom negociante: % a menos', 'nível 80; Dust e zeny'], ['refundir', 'Refundir: % dos lingotes', 'nível 90'], ['obra', 'Obra-prima: % de os Titan Cores voltarem', 'nível 100']]],
	['Regras', [['npc', 'Exigir o ferreiro por perto', '1 = sim, 0 = de qualquer lugar'], ['exp', 'EXP de Ferreiro, em %', '100 = normal'], ['titan', 'Titan Core: 1 em cada N MVPs', '0 = não cai'], ['titan_nv', 'Nível mínimo do MVP', ''], ['dung', 'Material de dungeon padrão, pelo ID', 'usado por quem não tem um próprio'], ['pes', 'Raro do Pesadelo, pelo ID', '']]]];
function drawCfg() {
	$('.fa-cfg').innerHTML = REGRAS.map(([t, l]) => `<div class="ui-card"><h3 class="ui-sec">${t}</h3>${l.map(([k, n, s]) => `<div class="ui-row"><div class="lab">${n}<small>${s || '&nbsp;'}</small></div><input class="ui-input" data-cfg="${k}" inputmode="numeric" style="width:96px" value="${F.cat.cfg[k][0]}" title="De ${fmt(F.cat.cfg[k][2])} a ${fmt(F.cat.cfg[k][3])}. Padrão: ${fmt(F.cat.cfg[k][1])}"></div>`).join('')}</div>`).join('')
		+ '<div class="ui-card"><h3 class="ui-sec">Para testar</h3><div class="ui-row"><div class="lab">Meu nível de Ferreiro<small>muda só a sua conta</small></div><span class="ui-num"><input class="fa-lv" inputmode="numeric" style="width:60px"></span><button class="ui-btn fa-setlv">Mudar</button></div></div>';
	$('.fa-lv').value = F.st.lv;
}
function draw(keep = true) {
	if (!win.__active) return;
	for (const b of $$('.fa-tabs button')) b.classList.toggle('on', b.dataset.a === S.a);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== S.a;
	if (!F.cat || !F.st) return;
	$('.fa-ic').textContent = fmt(F.pecas.size);
	$('.fa-sc').textContent = fmt(F.sets.length);
	const digitando = root().activeElement?.matches?.('input[data-cfg], input[data-rk], .fa-nome');
	if (digitando && keep) return;
	({ sug: drawSug, inc: drawInc, sets: drawSets, rec: drawRec, cfg: drawCfg })[S.a](keep);
}

// ---------------------------------------------------------------- pedidos
/** Manda e relê; o aviso de catálogo do servidor também chega, e aí nada muda de novo. */
async function send(lines, done) {
	if (busy) return false;
	busy = true;
	let ok = true;
	try { const r = []; for (const l of lines) r.push(await F.ask(l)); await F.load(); say(typeof done === 'function' ? done(r) : done); } catch (e) { say(e.message, 'bad'); ok = false; await F.load(false).catch(() => {}); }
	busy = false;
	groups = null;
	draw();
	return ok;
}
const lotes = (ids, n = 1500) => { const out = []; for (let i = 0; i < ids.length; i += n) out.push(ids.slice(i, i + n).join(',')); return out; };
const enc = s => encodeURIComponent(s).replace(/'/g, '%27') || '-';
async function incluir() {
	const marked = [...S.sel], so = S.so ? 1 : 0;
	let lines = [];
	if (S.cat === 'sets') {
		for (const i of marked) {
			const ids = SUGESTOES[i][1], nome = enc(nomeSet(i)), novos = ids.filter(id => !F.pecas.has(id) && (naCaixa(id) ? !F.info(id).arma : semCaminho(id)));   // arma de caixa continua no Arsenal
			if (novos.length) lines.push(`incluir ${S.faixa} ${so} 0 ${nome} ${novos.join(',')}`);
			lines.push(`setnovo ${S.faixa} ${Math.max(...ids.map(id => F.info(id).nv || 1))} ${nome} ${enc('Único')}:-:${ids.join('.')}`);
		}
	} else lines = lotes(marked).map(l => `incluir ${S.faixa} ${S.cat === 'caixa' ? so : 0} 0 - ${l}`);
	if (marked.length > 60 && !await UiTheme.winConfirm(win, { title: `Incluir ${fmt(marked.length)}?`, text: `Todos entram na faixa ${FAIXA[S.faixa]} e já aparecem para os jogadores.`, ok: 'Incluir' })) return;
	S.sel.clear();
	await send(lines, `${plural(marked.length, 'incluído', 'incluídos')}. Já aparece na janela do Ferreiro.`);
}
async function naoQuero() {
	const l = [...S.sel];
	S.sel.clear();
	try { if (S.cat === 'sets') { prefs.nao = [...new Set([...prefs.nao, ...l.map(setKey)])]; save(); } else await Banco.setMark(l, 2); say(plural(l.length, 'sugestão escondida', 'sugestões escondidas') + '.'); } catch (e) { say(e.message, 'bad'); }
	drawSug(true);
}
async function trazer() {
	const l = groups[S.cat].filter(escondido);
	if (!await UiTheme.winConfirm(win, { title: `Trazer ${fmt(l.length)} de volta?`, text: S.cat === 'sets' ? 'Voltam para as sugestões.' : 'A marca "Não quero" delas sai também do Banco de itens.', ok: 'Trazer' })) return;
	try { if (S.cat === 'sets') { prefs.nao = prefs.nao.filter(k => !l.some(i => setKey(i) === k)); save(); } else await Banco.setMark(l, 0); say(`${fmt(l.length)} de volta às sugestões.`); } catch (e) { say(e.message, 'bad'); }
	drawSug(true);
}
function mudaRec(f, k, v) {
	if (k === 'nv') { send([`cfgset nv${f}=${Math.max(1, Math.min(100, v))}`], 'Nível salvo. Já vale para todos.'); return; }
	const r = [...F.cat.rec[f]];
	r[k] = Math.max(0, Math.min(+k === 17 ? 999999999 : +k === 16 ? 1000000 : k < 3 ? 10 : 9999, v));
	if (r[k] !== F.cat.rec[f][k]) send([`rec ${f} ${r.join(',')}`], 'Receita salva. Já vale para todos.'); else drawRec();
}

// ---------------------------------------------------------------- janela
win.setTransport = F.setTransport;
win.open = function () {
	if (!this.__active) this.append(); else this.focus?.();
	groups = null;
	draw(false);
	Promise.allSettled([F.load(), Banco.load()]).then(() => { groups = null; draw(false); });
};
win.close = function () { this.remove(); };
const redo = () => { groups = null; if (win.__active && !busy) draw(); };
F.onChange(what => { if (what === 'estado') redo(); });
Banco.onChange(redo);
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('.fa-close')) win.close();
	else if (t('.fa-back')) globalThis.__ferreiroWindow?.open();
	else if (t('button:disabled')) return;
	else if ((x = t('[data-a]'))) { S.a = x.dataset.a; draw(false); }
	else if (!F.cat || busy) return;
	else if ((x = t('[data-cat]'))) { S.cat = x.dataset.cat; S.sel.clear(); S.on = -1; S.lug = ''; $('[data-f="lug"]').value = ''; drawSug(); }
	else if (t('.fa-todos')) { const all = list.every(k => S.sel.has(k)); S.sel = new Set(all ? [] : list); slist.sync(); acoes(); }
	else if (t('.fa-inc')) incluir();
	else if (t('.fa-naoq')) naoQuero();
	else if (t('.fa-volta')) trazer();
	else if ((x = t('.fa-list [data-x]'))) {
		const k = +x.dataset.x;
		if (t('[data-ck]')) { if (S.sel.has(k)) S.sel.delete(k); else S.sel.add(k); acoes(); } else { S.on = k; detalhe(); }
		slist.sync();
	}
	else if ((x = t('[data-tira]'))) { const id = +x.dataset.tira; UiTheme.winConfirm(win, { title: `Tirar ${F.nome(id)} da lista?`, text: 'Volta para as sugestões. Se ela era só do Ferreiro, volta também para as caixas.', ok: 'Tirar' }).then(ok => { if (ok) send([`tira ${id}`], `${F.nome(id)} saiu da lista.`); }); }
	else if ((x = t('[data-stira]'))) { const id = x.closest('[data-id]').dataset.id, s = F.sets.find(k => k.id === id); UiTheme.winConfirm(win, { title: `Tirar o set ${s.nome}?`, text: 'Some só a página do set. As peças continuam na lista.', ok: 'Tirar' }).then(ok => { if (ok) send([`settira ${id}`], `${s.nome} saiu dos sets.`); }); }
	else if ((x = t('button[data-rf]'))) { const f = +x.dataset.rf, k = x.dataset.rk, now = k === 'nv' ? F.nivelDe(f) : F.cat.rec[f][k], d = +x.dataset.d; mudaRec(f, k, k === 'nv' && now === 1 && d > 0 ? d : now + d); }
	else if (t('.fa-setlv')) { const lv = lido($('.fa-lv').value); send([`nivel ${lv}`], `Seu Ferreiro está no nível ${lv}.`); }
}
function onChange(event) {
	const n = event.target, f = n.dataset.f, m = n.dataset.m;
	if (n.classList.contains('fa-nome')) { nomes.set(S.on, n.value.trim() || nomeSet(S.on)); slist.redo(); }
	else if (f === 'lug' || f === 'cls') { S[f] = n.value; drawSug(); }
	else if (f === 'faixa') { S.faixa = +n.value; detalhe(); }
	else if (f === 'so') S.so = n.checked;
	else if (f === 'ifx') { S.ifx = n.value; drawInc(false); }
	else if (!F.cat) return;
	else if (m) { const id = +n.closest('[data-x]').dataset.x, v = n.type === 'checkbox' ? +n.checked : lido(n.value); send([`muda ${m} ${v} ${id}`], { faixa: 'Faixa trocada.', so: v ? 'Saiu das caixas: agora vem só do Ferreiro.' : 'Voltou para as caixas e continua no Ferreiro.', on: v ? 'Ligada.' : 'Desligada: some da janela do jogador.', dung: 'Material de dungeon trocado.', nivel: 'Nível salvo.', ling: 'Lingote trocado.', merc: v ? 'O Mercado volta a negociar esta peça.' : 'O Mercado não negocia mais esta peça.' }[m]); }
	else if (n.dataset.sf !== undefined || n.dataset.son !== undefined) { const id = n.closest('[data-id]').dataset.id; send([`setmuda ${id} ${n.dataset.sf !== undefined ? `faixa ${n.value}` : `on ${+n.checked}`}`], 'Set salvo. As peças dele têm a própria faixa.'); }
	else if (n.dataset.rf) mudaRec(+n.dataset.rf, n.dataset.rk, lido(n.value));
	else if (n.dataset.cfg) send([`cfgset ${n.dataset.cfg}=${lido(n.value)}`], 'Salvo. Já vale para todos.');
}
win.init = function () {
	const r = this.getRoot(), opt = (v, t) => `<option value="${v}">${t}</option>`, f = k => r.querySelector(`[data-f="${k}"]`);
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.fa-title');
	f('lug').innerHTML = optLugar();
	f('cls').innerHTML = opt(-1, 'Toda classe') + CLASSES.map((c, n) => opt(n, c)).join('');
	f('faixa').innerHTML = optFaixas([MEDIO, FORTE, APELAO], S.faixa);
	f('ifx').innerHTML = opt('', 'Toda faixa') + [MEDIO, FORTE, APELAO, PROVA, RELIQUIA].map(n => opt(n, FAIXA[n])).join('');
	f('so').checked = S.so;
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	let typing = 0;
	r.addEventListener('input', event => { const k = event.target.dataset.f; if (k !== 'q' && k !== 'iq') return; S[k] = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active && F.cat) (k === 'q' ? drawSug : drawInc)(false); }, 150); });
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	const box = () => r.querySelector('#FerreiroAdmin'), lists = () => { slist?.paint(); ilist?.paint(); };
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1140, h: 640 }, onResize: lists });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply(), onChange: lists });
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); draw(false); };
win.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };
win.onRemove = function () { if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; } save(); };
globalThis.__ferreiroAdmin = win;

export default UIManager.addComponent(win);
