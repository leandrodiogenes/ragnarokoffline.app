/**
 * Administrar o Tecelão (épico 91): sugestões de visuais que faltam, a lista dele e as receitas e regras. Só GM 99. Aberta pela janela do Tecelão.
 * Tudo vale na hora: o servidor grava e avisa todos ("@@event tecelao catalogo"). "Não quero" é a mesma marca do Banco de itens.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco, { WHY } from 'UI/Components/BancoWindow/Banco.js';
import { animaNoHover, desenha, esc, fillSlots, fmt, fold, gira, horas, ing, lido, maisDoItem, palco, slot, tile, zen } from 'UI/Components/CraftKit/OficioTela.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import T from './Tecelao.js';
import html from './TecelaoAdmin.html?raw';
import base from 'UI/Components/CraftKit/OficioTela.css?raw';
import css from './TecelaoAdmin.css?raw';

const win = new GUIComponent('TecelaoAdmin', base + css);
win.render = () => html;
const prefs = Preferences.get('TecelaoAdmin', { x: 280, y: 100, w: 0, h: 0, max: false, group: 'raro' }, 1.0);
prefs.group ??= 'raro';   // preferência salva antes de existir
const LUGAR = Armario.PLACES.map(p => p.name);
const S = { a: 'sug', q: '', lug: '', why: '', iq: '', ir: '', on: 0, sel: new Set(), rar: new Map() };   // rar: raridade escolhida à mão nas sugestões, id -> 0 a 2
let busy = false, all = null, list = [], resizer = null, maxer = null, slist = null, ilist = null;

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const $$ = s => [...root().querySelectorAll(s)];
const say = (text, tone = 'ok') => UiTheme.winToast(win, text, tone);
const vazio = t => `<div class="ui-empty">${t}</div>`;
const plural = (n, um, mais) => `${fmt(n)} ${n === 1 ? um : mais}`;
const code = id => Banco.why(id)?.code || 'none';
const motivo = id => (code(id) === 'none' ? 'Nada no servidor entrega' : WHY[code(id)]?.[0] || Banco.line(id).filter(Boolean).join(', '));
const lugarDe = id => Armario.look(id)?.p ?? 0;
/** Visual que só vinha de quest, NPC, evento ou instância entra como comum; o que nada entregava, como raro. Efeito é raro e pegada, comum (#1719). */
const entraRaro = id => Armario.isFx(lugarDe(id)) ? lugarDe(id) === Armario.EFFECT : !['quest', 'npc', 'event', 'inst'].includes(code(id));
/** Com que raridade a sugestão entra: a escolhida à mão ou a sugerida. */
const raroDe = id => S.rar.get(id) ?? +entraRaro(id);
const poeRaro = (ids, r) => { for (const id of ids) if (r === +entraRaro(id)) S.rar.delete(id); else S.rar.set(id, r); slist.sync(); acoes(); detalhe(); };
const nao = id => Banco.mark(id) === 2;

// ---------------------------------------------------------------- sugestões
/** Um item por desenho que falta no Armário e que não se consegue. Refeito quando a lista, o Banco ou o Armário mudam. */
function build() {
	all = [];
	if (!Banco.ready() || !Armario.visuals) return;
	const done = new Set([...T.visuais.keys()].flatMap(id => Armario.looks(id).map(l => l.key))), used = new Set();   // item com desenho e efeito está em dois visuais: na lista, uma vez só
	for (const l of Armario.visuals.values()) {
		if (Armario.data?.have.has(l.key) || done.has(l.key) || l.ids.some(id => Banco.state(id) === 0)) continue;
		const id = [...l.ids].sort((a, b) => a - b).find(x => !Banco.created(x) || Banco.editState(x) === 1);
		if (id && !used.has(id)) { used.add(id); all.push(id); }
	}
	all.sort((a, b) => T.nome(a).localeCompare(T.nome(b), 'pt-BR'));
}
function drawSug(keep = false) {
	if (!all) build();
	const q = fold(S.q.trim());
	list = all.filter(id => !nao(id) && (!q || fold(T.nome(id)).includes(q) || String(id) === q) && (S.lug === '' || lugarDe(id) === +S.lug) && (!S.why || code(id) === S.why));
	if (!list.includes(S.on)) S.on = list[0] || 0;
	const de = (keys, of, title) => keys.map(k => ({ key: `${prefs.group}${k}`, title: title(k), items: list.filter(id => of(id) === k) }));
	slist.set(list, keep, prefs.group === 'raro' ? de([0, 1], id => +entraRaro(id), k => (k ? 'Sugeridos como raros: nada no servidor entrega, e os efeitos' : 'Sugeridos como comuns: quest, NPC, evento ou instância, e as pegadas')) : prefs.group === 'lug' ? de(LUGAR.map((_l, n) => n), lugarDe, k => LUGAR[k]) : null);
	acoes();
	detalhe();
}
function acoes() {
	const n = S.sel.size, hid = all.filter(nao).length;
	$('.ta-n').textContent = n ? plural(n, 'marcado', 'marcados') : 'Nada marcado';
	$('.ta-inc').disabled = $('.ta-nao').disabled = !n || busy;
	$('.ta-todos').disabled = !list.length;
	const rs = new Set([...S.sel].map(raroDe)), sel = $('[data-f="rar"]');
	sel.disabled = !n || busy;
	sel.value = !n ? '' : rs.size > 1 ? 'v' : String([...rs][0]);
	$('.ta-volta').disabled = !hid;
	$('.ta-volta').title = hid ? `${plural(hid, 'visual escondido', 'visuais escondidos')}: tira a marca Não quero` : 'Nenhum visual escondido';
}
function detalhe() {
	const box = $('.ta-det'), id = S.on;
	if (!id) { box.innerHTML = `<div class="ui-panel fe-scroll">${vazio('Escolha um visual.')}</div>`; return; }
	const raro = raroDe(id);
	box.innerHTML = `<div class="fe-rh">${slot(id)}<span><b class="cut">${esc(T.nome(id))}</b><small>${LUGAR[lugarDe(id)]} · #${id}</small></span></div>
		<div class="fe-look" style="height:200px">${palco(300, 190)}</div>
		<div class="kv"><span>Por que não vem</span><b class="cut" title="${esc(motivo(id))}">${esc(motivo(id))}</b><span>Entra como</span><span class="ui-seg">${T.RARO.map((t, r) => `<button data-rar="${r}" class="${r === raro ? 'on' : ''}" ${r === +entraRaro(id) ? 'title="A raridade sugerida"' : ''}>${t}</button>`).join('')}</span></div>
		<div class="ui-panel fe-scroll">${T.pede(id, raro).map(([m, n]) => ing(m, n, { nome: T.nome(m), onde: T.origem(m), have: false })).join('')}</div>`;
	fillSlots(box);
	gira(box.querySelector('.fe-look'), id, { play: true });
}

// ---------------------------------------------------------------- na lista e regras
function rowInc(id) {
	const p = T.visuais.get(id), el = document.createElement('div');
	el.className = 'fe-row r-inc';
	el.dataset.x = id;
	el.innerHTML = `${slot(id)}<span class="cut">${esc(T.nome(id))}</span><small>${LUGAR[lugarDe(id)]}</small><small class="cut">${T.tem(id) ? 'você já tem' : p.raro === 2 ? esc(T.nome(T.tecidos[3])) : p.raro ? 'os três tecidos' : esc(T.nome(T.tecidos[T.tecDe(id)]))}</small><span class="ui-select"><select data-m="raro"><option value="0">Comum</option><option value="1" ${p.raro === 1 ? 'selected' : ''}>Raro</option><option value="2" ${p.raro === 2 ? 'selected' : ''}>Lendário</option></select></span><label class="ui-switch" title="Aparece na janela do jogador"><input type="checkbox" data-m="on" ${p.on ? 'checked' : ''}><i></i></label><button class="ui-btn sm" data-tira="${id}">Tirar</button>`;
	if (!p.on) el.style.opacity = '.6';
	fillSlots(el);
	return el;
}
function drawInc(keep = true) {
	const q = fold(S.iq.trim()), l = [...T.visuais.values()].filter(p => (S.ir === '' || (S.ir === 'off' ? !p.on : +p.raro === +S.ir)) && (!q || fold(T.nome(p.id)).includes(q) || String(p.id) === q)).map(p => p.id).sort((a, b) => T.nome(a).localeCompare(T.nome(b), 'pt-BR'));
	ilist.set(l, keep);
	$('.ta-in').textContent = plural(l.length, 'visual', 'visuais');
}
const linha = (k, t, s, st) => { const c = T.cat.cfg[k], z = /zeny/.test(k); return `<div class="ui-row"><div class="lab">${t}<small>${s || '&nbsp;'}</small></div><span class="ui-num" title="De ${fmt(c[2])} a ${fmt(c[3])}. Padrão: ${fmt(c[1])}"><button data-r="${k}" data-d="-${st}">−</button><input data-r="${k}" value="${z ? zen(c[0]) : fmt(c[0])}"><button data-r="${k}" data-d="${st}">+</button></span></div>`; };
function drawRec() {
	const a = T.abatesTec(), custo = n => `${fmt(a * n)} mortes: ${horas(a * n)} h, ou ${horas(a * n / 3)} h com gum`, ff = [...T.visuais.values()].filter(p => p.on && !T.tem(p.id)), tot = ff.reduce((n, p) => n + T.abates(p.id), 0);
	const texto = (t, s) => `<div class="ui-row"><div class="lab"><b>${t}</b><small>${s}</small></div></div>`, card = (t, l) => `<div class="ui-card"><h3 class="ui-sec">${t}</h3>${l.join('')}</div>`;
	$('.ta-cards').innerHTML = card('Fios e tecidos', [linha('chance', 'Fio: 1 em quantas mortes', 'só do monstro certo', 25), linha('fio', 'Fios de cada tipo por tecido', 'cada tecido usa dois tipos', 1), linha('tdust', 'Dust por tecido', '', 25), linha('extra', 'Chance de um tecido a mais, em ‰', '50 = 5%', 10), linha('extra_nv', 'Quanto ela cresce por nível, em ‰', '', 1)])
		+ card('Visual comum', [linha('comum', 'Tecidos', 'de um tipo só, conforme o visual', 1), linha('cdust', 'Essence Dust', '', 50), linha('czeny', 'Zeny', '', 250000), texto('Quanto custa', custo(T.v('comum')))])
		+ card('Visual raro', [linha('raro', 'Tecidos', 'repartidos entre os três tipos', 1), linha('rdust', 'Essence Dust', '', 50), linha('rzeny', 'Zeny', '', 250000), texto('Quanto custa', custo(T.v('raro')))])
		+ card('Visual lendário', [linha('lend', 'Eclipse Brocade', 'o fio dele vem do baú da Dawn and Dusk', 1), linha('ldust', 'Essence Dust', '', 50), linha('lzeny', 'Zeny', '', 250000), linha('bfio', 'Eclipse Thread por brocado', 'mais um Angel Silk e um Phantom Velvet', 1), linha('bdust', 'Dust por brocado', '', 25)])
		+ card('Técnicas', [linha('linha', 'Linha econômica: % a menos de Dust', 'nível 10; 0 desliga a técnica', 5), linha('troca', 'Troca: fios por 1 de outro', 'nível 30', 1), linha('retalho', 'Retalhos: % de voltar um tecido', 'nível 40', 5), linha('fregues', 'Freguês antigo: % a menos', 'nível 50; Dust e zeny', 5), linha('olho', 'Olho de fio: % a mais de fio', 'nível 60', 5), linha('desfia', 'Desfiar: visuais por tecido', 'nível 80', 1)])
		+ (T.cat.cfg.coltec ? card('Prêmio das coleções', [linha('coltec', 'Tecidos de cada tipo', 'uma vez por conta, em cada coleção', 1), linha('coldust', 'Essence Dust', '', 50), linha('colbroc', 'Eclipse Brocade', 'só na coleção lendária', 1)]) : '')
		+ card('Regras', [linha('npc', 'Exigir o tecelão por perto', '1 = sim, 0 = de qualquer lugar', 1), linha('exp', 'EXP de Tecelão, em %', '100 = normal', 10), texto('A coleção toda', `faltam ${fmt(ff.length)} visuais: ${horas(tot)} h, ou ${horas(tot / 3)} h com gum`)])
		+ `<div class="ui-card"><h3 class="ui-sec">Para testar</h3><div class="ui-row"><div class="lab">Meu nível de Tecelão<small>muda só a sua conta</small></div><span class="ui-num"><input class="ta-lv" inputmode="numeric" style="width:60px" value="${T.st.lv}"></span><button class="ui-btn ta-setlv">Mudar</button></div></div>`;
}
function draw(keep = true) {
	if (!win.__active) return;
	for (const b of $$('.ta-tabs button')) b.classList.toggle('on', b.dataset.a === S.a);
	for (const p of $$('.fe-pane')) p.hidden = p.dataset.p !== S.a;
	if (!T.cat || !T.st) return;
	if (!all) build();
	$('.ta-ic').textContent = fmt(T.visuais.size);
	$('.ta-sc').textContent = fmt(all.filter(id => !nao(id)).length);
	if (keep && root().activeElement?.matches?.('input[data-r], .ta-lv')) return;
	({ sug: drawSug, inc: drawInc, rec: drawRec })[S.a](keep);
}

// ---------------------------------------------------------------- pedidos
async function send(lines, done) {
	if (busy) return;
	busy = true;
	try { for (const l of lines) await T.ask(l); await T.load(); say(done); } catch (e) { say(e.message, 'bad'); await T.load().catch(() => {}); }
	busy = false;
	all = null;
	draw();
}
const lotes = (ids, n = 1500) => { const out = []; for (let i = 0; i < ids.length; i += n) out.push(ids.slice(i, i + n).join(',')); return out; };
/** Põe as sugestões na lista. `raro` = a mesma raridade para todas; sem ele, a de cada uma. */
async function incluir(l = [...S.sel], raro = null) {
	const por = [0, 1, 2].map(r => l.filter(id => (raro ?? raroDe(id)) === r)), conta = por.map((x, r) => x.length && plural(x.length, ['comum', 'raro', 'lendário'][r], ['comuns', 'raros', 'lendários'][r])).filter(Boolean).join(', ');
	if (l.length > 60 && !await UiTheme.winConfirm(win, { title: `Incluir ${fmt(l.length)} visuais?`, text: `${conta}. Todos já aparecem para os jogadores.`, ok: 'Incluir' })) return;
	await send(por.flatMap((x, r) => lotes(x).map(ids => `incluir ${r} ${ids}`)), `Incluído: ${conta}. Já aparece no Tecelão.`);
	for (const id of l) if (T.visuais.has(id)) { S.sel.delete(id); S.rar.delete(id); }
	draw();
}
/** Clique direito numa sugestão: vale para ela ou, se ela está entre os marcados, para todos eles. */
function menuSug(event, id) {
	event.preventDefault();
	if (busy) return;
	const l = S.sel.has(id) && S.sel.size > 1 ? [...S.sel] : [id], um = l.length === 1;
	if (um) { S.on = id; slist.sync(); detalhe(); }
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: um ? T.nome(id) : plural(l.length, 'marcado', 'marcados') },
		...T.RARO.map((t, r) => ({ label: `Incluir como ${t.toLowerCase()}`, icon: '+', note: !um ? '' : r === +entraRaro(id) ? `${T.pedeTxt(id, r)} · sugerido` : T.pedeTxt(id, r), action: () => incluir(l, r) })),
		'-',
		um && { label: S.sel.has(id) ? 'Desmarcar' : 'Marcar', icon: '✓', action: () => { if (!S.sel.delete(id)) S.sel.add(id); slist.sync(); acoes(); } },
		{ label: 'Não quero', icon: '–', hint: 'Some das sugestões; Trazer de volta desfaz', action: () => marca(l, 2, `${plural(l.length, 'sugestão escondida', 'sugestões escondidas')}.`) },
		...(um ? maisDoItem(id) : []),
	], { wide: true });
}
async function marca(ids, v, done) {
	try { await Banco.setMark(ids, v); S.sel.clear(); say(done); } catch (e) { say(e.message, 'bad'); }
	draw();
}
async function trazer() {
	const l = all.filter(nao);
	if (await UiTheme.winConfirm(win, { title: `Trazer ${plural(l.length, 'visual', 'visuais')} de volta?`, text: 'A marca "Não quero" deles sai também do Banco de itens.', ok: 'Trazer' })) marca(l, 0, `${fmt(l.length)} de volta às sugestões.`);
}
function regra(k, n) {
	const c = T.cat.cfg[k], now = Math.max(c[2], Math.min(c[3], n));
	if (now === c[0]) { drawRec(); return; }
	send([`cfgset ${k}=${now}`], 'Salvo. Já vale para todos.');
}

// ---------------------------------------------------------------- janela
win.open = function () {
	if (!this.__active) this.append(); else this.focus?.();
	all = null;
	draw(false);
	Promise.allSettled([T.load(), Banco.load(), Armario.data ? Armario.catalog() : Armario.load()]).then(() => { all = null; draw(false); });
};
win.close = function () { this.remove(); };
const redo = () => { all = null; if (win.__active && !busy) draw(); };
T.onChange(what => { if (what === 'estado') redo(); });
Banco.onChange(redo);
Armario.onChange(redo);
function onClick(event) {
	const t = s => event.target.closest(s);
	let x;
	if (t('.ta-close')) win.close();
	else if (t('.ta-back')) globalThis.__tecelaoWindow?.open();
	else if (t('button:disabled')) return;
	else if ((x = t('[data-a]'))) { S.a = x.dataset.a; draw(false); }
	else if (!T.cat || busy) return;
	else if (t('.ta-todos')) { const every = list.every(k => S.sel.has(k)); S.sel = new Set(every ? [] : list); slist.sync(); acoes(); }
	else if (t('.ta-inc')) incluir();
	else if ((x = t('[data-rar]'))) poeRaro([S.on], +x.dataset.rar);
	else if (t('.ta-nao')) marca([...S.sel], 2, `${plural(S.sel.size, 'sugestão escondida', 'sugestões escondidas')}.`);
	else if (t('.ta-volta')) trazer();
	else if ((x = t('.ta-list [data-id]'))) { const k = +x.dataset.id; if (t('[data-ck]')) { if (S.sel.has(k)) S.sel.delete(k); else S.sel.add(k); acoes(); } else { S.on = k; detalhe(); } slist.sync(); }
	else if ((x = t('[data-tira]'))) { const id = +x.dataset.tira; UiTheme.winConfirm(win, { title: `Tirar ${T.nome(id)} da lista?`, text: 'Volta para as sugestões.', ok: 'Tirar' }).then(ok => { if (ok) send([`tira ${id}`], `${T.nome(id)} saiu da lista.`); }); }
	else if ((x = t('button[data-r]'))) { const k = x.dataset.r, now = T.v(k), d = +x.dataset.d; regra(k, now === T.cat.cfg[k][2] && d > now && d > 1 ? d : now + d); }
	else if (t('.ta-setlv')) { const lv = lido($('.ta-lv').value); send([`nivel ${lv}`], `Seu Tecelão está no nível ${lv}.`); }
}
function onChange(event) {
	const n = event.target, f = n.dataset.f, m = n.dataset.m;
	if (f === 'lug' || f === 'why') { S[f] = n.value; if (T.cat) drawSug(); }
	else if (f === 'group') { prefs.group = n.value; prefs.save?.(); if (T.cat) drawSug(); }
	else if (f === 'rar') { if (n.value in T.RARO) poeRaro([...S.sel], +n.value); else acoes(); }
	else if (f === 'ir') { S.ir = n.value; if (T.cat) drawInc(false); }
	else if (!T.cat) return;
	else if (m) { const id = +n.closest('[data-x]').dataset.x, v = n.type === 'checkbox' ? +n.checked : +n.value; send([`muda ${m} ${v} ${id}`], m === 'raro' ? 'Receita trocada.' : v ? 'Ligado.' : 'Desligado: some da janela do jogador.'); }
	else if (n.dataset.r) regra(n.dataset.r, lido(n.value));
}
win.init = function () {
	const r = this.getRoot(), f = k => r.querySelector(`[data-f="${k}"]`), opt = (v, t) => `<option value="${v}">${t}</option>`;
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ta-title');
	f('lug').innerHTML = opt('', 'Todo lugar') + LUGAR.map((l, n) => opt(n, l)).join('');
	f('why').innerHTML = opt('', 'Todo motivo') + ['quest', 'npc', 'inst', 'event', 'none'].map(k => opt(k, WHY[k][0])).join('');
	slist = VirtualList.attach(r.querySelector('.ta-list'), { h: 118, w: 98, folga: 6, firme: true, empty: 'Nada aqui com esses filtros.', settle: desenha, make: id => tile(id, '<span class="ck" data-ck>✓</span><span class="ui-tag fx ta-rar"></span>'),
		sync: (el, id) => { el.classList.toggle('on', id === S.on); el.classList.toggle('sel', S.sel.has(id)); const r = S.rar.get(id), tag = el.querySelector('.ta-rar'); tag.className = `ui-tag fx ta-rar ${['visual', 'apelao', 'lendario'][r] || ''}`; tag.textContent = T.RARO[r] || ''; } });
	r.querySelector('.ta-list').addEventListener('contextmenu', event => { const x = event.target.closest('[data-id]'); if (x && T.cat) menuSug(event, +x.dataset.id); });
	animaNoHover(r.querySelector('.ta-list'));
	f('group').value = prefs.group;
	ilist = VirtualList.attach(r.querySelector('.ta-ilist'), { h: 44, make: rowInc, empty: 'Nenhum visual com esses filtros.' });
	r.addEventListener('click', onClick);
	r.addEventListener('change', onChange);
	let typing = 0;
	r.addEventListener('input', event => { const k = event.target.dataset.f; if (k !== 'q' && k !== 'iq') return; S[k] = event.target.value; clearTimeout(typing); typing = setTimeout(() => { if (win.__active && T.cat) (k === 'q' ? drawSug : drawInc)(false); }, 150); });
	r.addEventListener('keydown', event => { if (event.target.matches('input, select') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	const box = () => r.querySelector('#TecelaoAdmin'), lists = () => { slist.paint(); ilist.paint(); };
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1080, h: 620 }, onResize: lists });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply(), onChange: lists });
};
win.onAppend = function () { resizer?.apply(); maxer?.apply(); draw(false); };
win.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };
win.onRemove = function () { if (!maxer?.on()) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; } prefs.save?.(); };
globalThis.__tecelaoAdmin = win;

export default UIManager.addComponent(win);
