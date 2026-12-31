/**
 * Telas da janela do Grupo (épico 95): Visão geral (#1560), Missões (#1562 a #1564, #1585, #1586, #1595) e Composições (#1554).
 * Prévia aprovada: ro-source/docs/grupo-personagens/lugares/. O servidor é o missao.hpp (@grupoui missao | tempo | comp | cfg).
 *
 * A GrupoWindow monta o HTML, chama `desenhar(tela)` e entrega os cliques; aqui não há janela própria. Quem desenha o personagem é ela
 * (`liga({ figura })`). Item, monstro e mapa usam os componentes do jogo (ItemSlot, mobSprite, mapPic), e a ficha do mapa à direita é o
 * próprio MapTooltip (embed). Os nós de imagem são guardados e reaproveitados: a tela se redesenha a cada poucos segundos sem piscar.
 */
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import MobTooltip, { mapPic, mobSprite } from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { grupoEstado, pedir, perguntar, acao, trocar, esc, pct, jobName, MODOS, LUGARES, lugarDe, dura, nomeMapa, nomeMob, nomeDoServidor, missaoDe, ondeMissao, comps, usarComp, teclaComp, moradores, moradoresNoMundo } from 'UI/Components/GrupoWidget/GrupoWidget.js';

import { curto } from 'UI/Components/GrupoWidget/GrupoWidgetCard.js';

const n = v => Math.round(Number(v) || 0).toLocaleString('pt-BR');
const nomes = v => (v.length < 2 ? v[0] || '' : `${v.slice(0, -1).join(', ')} e ${v.at(-1)}`);
const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const hex = t => [...new TextEncoder().encode(t)].map(b => b.toString(16).padStart(2, '0')).join('');
const st = () => grupoEstado(), g = () => st()?.g || [], mora = cid => moradoresNoMundo().find(m => m[0] === +cid), P = cid => g().find(m => m[0] === +cid) || mora(cid) || (st()?.v?.[0] === +cid ? st().v : undefined), eu = () => st()?.me, outros = () => g().filter(m => m[0] !== eu());
const op = () => st()?.o || {}, hora = () => `${String(Math.floor((op().hora ?? 240) / 60)).padStart(2, '0')}:${String((op().hora ?? 240) % 60).padStart(2, '0')}`;
const porDia = m => Math.floor(m[3] / (op().niveis || 80)) * 3600, saldo = m => m[24] || 0;
const saldoTx = m => (saldo(m) > 0 ? dura(saldo(m)) : 'sem tempo');
const ativas = () => (st()?.ms || []).filter(x => !x.fim), emMissao = () => ativas().reduce((s, x) => s + x.eq.length, 0);
const TIPOS = [['Um mapa', 'Caça num mapa que você escolhe'], ['MVPs', 'Vai de MVP em MVP, conforme nascem'], ['Chefes', 'Vai de chefe em chefe'], ['Por abates', 'Completa a contagem dos mapas e mata o MVP deles']];

/** Guardado na conta deste PC: grupos do Atlas que aparecem no início e a última escolha de quando parar. */
const prefs = Preferences.get('GrupoTelas', { grupos: null, seg: 7200, segOn: true, qd: 5, qdOn: true }, 1.0);

let R = null, cx = {};   // raiz da janela; { figura(cid) -> canvas, toast }
const $ = s => R?.querySelector(s);
const nos = new Map();   // chave -> nó de imagem (item, monstro, mapa, personagem)
/** O desenho do monstro ou do mapa chegou depois: troca os nós em branco dele, no mesmo tamanho. */
function chegou(tipo, id) {
	for (const [chave, no] of nos) {
		const [, t, i, x] = chave.split(':');
		if (t !== tipo || i !== String(id)) continue;
		const novo = tipo === 'mob' ? mobSprite(+id, +x) : mapPic(id, 'gmm');
		if (tipo === 'mapa') { novo.style.width = novo.style.height = `${x}px`; novo.dataset.tipMap = id; } else novo.dataset.tipMob = id;
		no.replaceWith(novo);
		nos.set(chave, novo);
	}
}
/** Troca os lugares marcados no HTML pelos desenhos do jogo. `area` separa quem aparece duas vezes na mesma tela. */
function pinta(raiz, area) {
	let k = 0;
	for (const el of raiz.querySelectorAll('[data-fig]')) {
		const [tipo, id, x] = el.dataset.fig.split(':'), chave = `${area}:${el.dataset.fig}:${k++}`, q = +el.dataset.q || 0;
		let no = nos.get(chave);
		if (!no) {
			if (tipo === 'item') {
				no = document.createElement('span');
				ItemSlot.fill(no, { ITID: +id, IsIdentified: 1, count: q || 1 }, { count: q });
				no.classList.add('islot');
			} else if (tipo === 'mob') no = mobSprite(+id, +x);
			else if (tipo === 'mapa') { no = mapPic(id, 'gmm'); no.style.width = no.style.height = `${x}px`; }
			else no = cx.figura(+id, `${area}${k}`);
			if (nos.size > 900) nos.clear();
			nos.set(chave, no);
		} else if (tipo === 'item') ItemSlot.fill(no, { ITID: +id, IsIdentified: 1, count: q || 1 }, { count: q });   // mesma caixinha, quantidade nova
		else if (tipo === 'pj') cx.figura(+id, `${area}${k}`);   // mudou de roupa: o mesmo canvas ganha o desenho novo
		el.replaceWith(no);
		if (tipo === 'mob') no.dataset.tipMob = id;
		if (tipo === 'mapa') no.dataset.tipMap = id;
	}
}
const item = (id, q = 0) => `<i data-fig="item:${id}" data-q="${q}"></i>`, mob = (id, px) => `<i data-fig="mob:${id}:${px}"></i>`, mapa = (id, px) => `<i data-fig="mapa:${id}:${px}"></i>`;
const pj = cid => `<span class="mi-art"><i data-fig="pj:${cid}"></i></span>`;
/** Só troca o HTML quando ele mudou, e guarda a rolagem. */
function poe(el, html, area) {
	if (!el || el.__html === html) return false;
	const y = el.scrollTop, dentro = [...el.querySelectorAll('.ui-panel')].map(p => p.scrollTop);
	// a tela pode se redesenhar no meio da digitação (o tempo de missão andou): o campo continua com o foco, o texto e o cursor
	const at = R.activeElement, campo = el.contains(at) && at.matches?.('input[type="text"]') ? ('gBusca' in at.dataset ? '[data-g-busca]' : at.dataset.gCampo ? `[data-g-campo="${at.dataset.gCampo}"]` : '') : '';
	const antes = campo && { v: at.value, a: at.selectionStart, b: at.selectionEnd };
	el.__html = html;
	el.innerHTML = html;
	if (antes) { const novo = el.querySelector(campo); if (novo && !novo.disabled) { novo.value = antes.v; novo.focus({ preventScroll: true }); novo.setSelectionRange(antes.a, antes.b); } }
	pinta(el, area);
	el.scrollTop = y;
	el.querySelectorAll('.ui-panel').forEach((p, i) => { p.scrollTop = dentro[i] || 0; });
	return true;
}

export const HTML = {
	v: `<div class="gwn-tela vg" data-tela-de="v" hidden><div class="vg-n"></div>
		<div class="ui-panel"><table class="ui-table"><thead><tr><th>Personagem</th><th>Lugar</th><th>HP</th><th>Peso</th><th class="r">Poções</th><th class="r">Gum</th><th class="r">Comidas</th><th class="r">Tempo de missão</th><th class="r">EXP/h</th><th class="r">Zeny</th></tr></thead><tbody></tbody></table></div>
		<div class="vg-pe"><span class="t"></span><button class="ui-btn" data-g="arrumar" title="Roda agora o Auto Sell, a reciclagem, o Auto Store e o Guardar da Mochila de cada um">Arrumar as mochilas de todos</button></div></div>`,
	m: `<div class="gwn-tela mi" data-tela-de="m" hidden>
		<div class="mi-l"><div class="mi-cab"><button class="ui-btn" data-g="nova">＋ Nova missão</button><span class="ui-grow"></span><span class="ui-muted tn mi-n"></span></div><div class="mi-lista"></div></div>
		<div class="mi-r"><div class="mi-rol"></div><div class="mi-pe"></div></div></div>`,
	c: `<div class="gwn-tela co" data-tela-de="c" hidden><div class="ui-panel"><div class="ui-list co-l"></div></div>
		<div class="co-r"><div class="mi-linha"><input type="text" class="ui-input co-nome" maxlength="24" placeholder="Nome da composição"><button class="ui-btn danger" data-g="comp-apaga">Excluir</button><button class="ui-btn pri" data-g="comp-usa">Usar agora</button></div>
			<div class="ui-panel"><table class="ui-table"><thead><tr><th>Personagem</th><th>Lugar</th><th>O que faz</th></tr></thead><tbody></tbody></table></div>
			<div class="gwn-note">Quem não está na composição vai descansar. Quem já está em missão termina a missão, a não ser que a composição o traga para perto. Quem está fora do jogo entra sozinho, e quem você controla fica como está. As teclas ficam em Esc → Atalhos de teclado.</div></div></div>`,
};

// ================================================================ Visão geral
let geral = {}, geralEm = 0;
async function lerGeral() {
	if (Date.now() - geralEm < 2500) return;
	geralEm = Date.now();
	try { const r = await perguntar('geral'); if (r.startsWith('ok|')) { geral = JSON.parse(r.slice(3)); desenharV(); } } catch { /* tenta no próximo */ }
}
const selo = m => (m[0] === eu() ? '<span class="ui-tag ac">♛ você</span>' : lugarDe(m) === 0 ? `<span class="ui-tag">${MODOS[m[12]]?.[0] || ''}</span>`
	: `<span class="ui-tag ${['', '', 'info', 'warn', 'info'][lugarDe(m)]}">${LUGARES[lugarDe(m)][0]} ${LUGARES[lugarDe(m)][1]}</span>`);
export const seloLugar = selo;
function desenharV() {
	const v = g(), conta = l => v.filter(m => (m[0] === eu() ? 0 : lugarDe(m)) === l).length, falta = [];
	poe($('.vg-n'), [['Com você', conta(4) ? `${conta(0)} e ${conta(4)} caçando` : conta(0)], ['Descansando', conta(1) + conta(3)], ['Em missão', `${emMissao()} de ${op().max || 4}`],
		['EXP por hora, somada', curto(v.reduce((s, m) => s + (geral[m[0]]?.[3] || 0), 0))], ['Zeny do grupo', n(v.reduce((s, m) => s + (m[17] || 0), 0))]]
		.map(([a, b]) => `<div class="ui-stat"><span>${a}</span><b>${b}</b></div>`).join(''), 'vn');
	poe($('.vg tbody'), v.map(m => {
		const d = geral[m[0]], pp = pct(m[20], m[21]), q = (ruim, t) => { if (ruim) falta.push(`${m[1]} ${t}`); return ruim ? 'falta' : ''; };
		const po = d ? q(d[2] < 100, `com ${n(d[2])} poções`) : '', pe = q(pp >= 80, `com ${pp}% de peso`), gu = d ? q(!d[0], 'sem Gum') : '', co = d ? q(!d[1], 'sem comida') : '';
		const mi = lugarDe(m) === 2 ? missaoDe(m[23]) : null, sk = '<span class="ui-sk vg-sk"></span>';
		return `<tr data-g-ficha="${m[0]}"><td><span class="quem">${pj(m[0])}<span><b>${esc(m[1])}</b><small>${esc(jobName(m[2]))} · Nv ${m[3]}</small></span></span></td>
			<td>${selo(m)}<small>${esc(m[11] ? 'caído' : mi ? ondeMissao(mi) : nomeMapa(m[9]))}</small></td><td><div class="ui-progress bad" style="--v:${pct(m[5], m[6])}%"><i></i></div><small>${pct(m[5], m[6])}%</small></td>
			<td><div class="ui-progress ${pp >= 80 ? '' : 'ok'}" style="--v:${pp}%"><i></i></div><small class="${pe}">${pp}%</small></td><td class="r ${po}">${d ? n(d[2]) : sk}</td><td class="r ${gu}">${d ? (d[0] ? dura(d[0]) : 'sem') : sk}</td>
			<td class="r ${co}">${d ? (d[1] ? `${d[1]}/6` : 'sem') : sk}</td><td class="r ${saldo(m) ? '' : 'falta'}">${saldoTx(m)}<small>+${dura(porDia(m))} às ${hora()}</small></td><td class="r">${d ? (d[3] ? curto(d[3]) : '–') : sk}</td><td class="r ui-zeny">${n(m[17])}</td></tr>`;
	}).join(''), 'v');
	const t = $('.vg-pe .t');
	poe(t, falta.length ? `<b class="falta">Falta para sair:</b> ${esc(falta.join(' · '))}` : '<b class="ui-ok-tx">Todos prontos para sair.</b>', 'vp');
	t.title = falta.join('\n');
	lerGeral();
}

// ================================================================ Missões
let sel = 0, det = null, detEm = 0, detLendo = 0, F = null, busca = '', mostra = 60;
const paraJa = () => ({ seg: { on: prefs.segOn, n: Math.round(prefs.seg / 60) }, qd: { on: prefs.qdOn, n: prefs.qd }, item: { on: false, id: 0, n: 100 } });
const forma = () => ({ quem: [], modos: {}, tipo: 0, mapa: '', mobs: [], listas: null, bot: 2, reserva: 0, ...paraJa() });
const lista = () => F.listas?.[F.tipo] || new Set();
const lerSpec = sp => { const f = sp.split(';'); return { tipo: +f[0], alvo: f[1], bot: +f[2], reserva: +f[3], seg: +f[4], qd: +f[5], item: +f[6], n: +f[7], mobs: (f[8] || '').split(',').map(Number).filter(Boolean) }; };
const quando = s => { const v = [s.seg && `depois de ${dura(s.seg)}`, s.item && `ao juntar ${n(s.n)} ${itemName(s.item) || `Item #${s.item}`}`, s.qd >= 0 && `se passar de ${s.qd} queda${s.qd === 1 ? '' : 's'}`].filter(Boolean); return v.length ? `Para ${v.join(', ')} ou quando você chamar.` : 'Só para quando você chamar.'; };
const specDaForma = () => ({ tipo: F.tipo, alvo: F.tipo ? [...lista()].join(',') : F.mapa, bot: F.bot, reserva: F.reserva, seg: F.seg.on ? F.seg.n * 60 : 0, qd: F.qd.on ? F.qd.n : -1, item: F.item.on ? F.item.id : 0, n: F.item.on ? F.item.n : 0, mobs: F.tipo ? [] : F.mobs });
const specTx = s => [s.tipo, s.alvo, s.bot, s.reserva, s.seg, s.qd, s.item, s.n, ...(s.mobs?.length ? [s.mobs.join(',')] : [])].join(';');

/** Começa um pedido novo, já com alguém ou com um mapa (menu do cartão, Atlas, Caçadas). `mobs` = caça só estes no mapa; `item` = { id, n }: para ao juntar (Tecelão, #1780). */
export function novaMissao({ quem = [], mapa: qual = '', tipo = 0, alvos = null, mobs = [], item: junta = null } = {}) {
	const antes = F;
	F = forma();
	F.quem = quem.length ? quem.map(Number) : antes?.quem || [];
	F.modos = antes?.modos || {};
	F.mapa = qual || antes?.mapa || '';
	F.tipo = tipo;
	F.mobs = qual ? mobs : [];
	if (junta) F.item = { on: true, id: junta.id, n: junta.n };
	if (alvos) (F.listas ||= {})[tipo] = new Set(alvos);
	sel = 0;
	busca = '';
}
export function verMissao(id) { sel = +id || 0; det = null; detEm = 0; }

/** Alvos das três caças, das Caçadas (nível, onde e situação), e as listas de hoje do bot como ponto de partida. */
let alvos = null, lendoAlvos = false;
async function lerAlvos() {
	if (lendoAlvos || (alvos && Date.now() - alvos.em < 20000)) return;
	lendoAlvos = true;
	try {
		const v = await UIManager.getComponent('CacadasWindow')?.alvosDoBot?.();
		if (v) {
			alvos = { ...v, em: Date.now() };
			if (F && !F.listas) F.listas = {};
			for (const k of [1, 2, 3]) if (F && !F.listas[k]) F.listas[k] = new Set(v.marcados[k]);
			desenharM();
		}
	} catch (error) { console.warn('[Grupo] alvos:', error?.message || error); } finally { lendoAlvos = false; }
}
async function lerDetalhe() {
	const x = missaoDe(sel);
	if (!x || (det?.id === sel && (det.fim || Date.now() - detEm < 2500)) || detLendo === sel) return;
	detEm = Date.now();
	detLendo = sel;
	try { const r = await perguntar(`missao ver ${detLendo}`); if (r.startsWith('ok|')) { det = JSON.parse(r.slice(3)); for (const [id, , , nome] of det.ca || []) nomeDoServidor(id, nome); detLendo = 0; desenharM(); } } catch { /* tenta no próximo */ } finally { detLendo = 0; }
}

function cartao(x) {
	const s = lerSpec(x.sp);
	return `<div class="mi-c ${x.id === sel ? 'sel' : ''}" data-g-ms="${x.id}"><div class="l"><b>${esc(nomes(x.nm.split(', ')))}</b><span class="ui-tag ${x.fim ? '' : 'info'}">${x.fim ? 'terminou' : dura(x.s)}</span></div>
		<div class="l"><small>${esc(x.fim ? x.mo : ondeMissao(x))}</small>${x.fim ? '' : s.tipo === 0 ? mapa(s.alvo, 24) : x.mob ? mob(x.mob, 24) : ''}</div>
		<div class="l"><small class="tn">Base +${curto(x.b)} · ${s.tipo ? `${x.nc} chefe${x.nc === 1 ? '' : 's'}` : `${n(x.ni)} itens`} · ${x.qd} queda${x.qd === 1 ? '' : 's'}</small></div></div>`;
}
function desenharM() {
	if (!F) F = forma();
	const v = ativas(), f = (st()?.ms || []).filter(x => x.fim), x = missaoDe(sel);
	if (sel && !x) sel = 0;
	$('.mi-n').textContent = `${emMissao()} de ${op().max || 4} em missão`;
	poe($('.mi-lista'), `${v.length ? v.map(cartao).join('') : '<div class="ui-empty">Ninguém em missão agora.</div>'}${f.length ? `<div class="gwn-h5">Terminadas</div>${f.map(cartao).join('')}` : ''}`, 'ml');
	$('[data-g="nova"]').classList.toggle('on', !x);
	const rol = $('.mi-rol'), de = x ? `m${x.id}` : 'f';
	if (rol.dataset.de !== de) { rol.dataset.de = de; rol.scrollTop = 0; }
	if (x) { detalhe(x); lerDetalhe(); } else formulario();
}
/** #1748: nível e quanto já tem do próximo, em centésimos de % (-1 = máximo). Servidor antigo não manda: fica só o nível. */
function expDe(nome, nv, v) {
	const max = v < 0, tx = v === undefined ? '' : max ? 'máximo' : `${(v / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
	return `<span class="tn">${nome} <b>${nv}</b></span><div class="ui-progress exp" style="--v:${max ? 100 : (v || 0) / 100}%"><i></i></div><small class="tn">${tx}</small>`;
}
function detalhe(x) {
	const s = lerSpec(x.sp), d = det?.id === x.id ? det : null, cap = x.nm.split(', ')[0];
	const eq = x.eq.map(([cid, modo, xb, xj], i) => { const m = P(cid); if (!m) return ''; const mine = cid === eu(); return `<div class="mi-m">${pj(cid)}<span><b>${esc(m[1])}</b>${i ? '' : ' <span class="ui-tag ac">♛ capitão</span>'}<small>${mine ? 'você está com este personagem' : esc(m[11] ? 'caído' : m[13] || (i && modo === 0 ? `segue ${P(x.eq[0][0])?.[1] || 'o capitão'}` : MODOS[modo]?.[0] || ''))}</small></span>
		<span><div class="ui-progress bad" style="--v:${pct(m[5], m[6])}%"><i></i></div><small>HP ${pct(m[5], m[6])}% · peso ${pct(m[20], m[21])}%</small></span><span class="tn" title="Tempo de missão que ainda resta. Não gasta enquanto você joga com ele.">⏳ ${saldoTx(m)}<small>${mine ? 'parado com você' : 'restam'}</small></span>
		<span class="b"><button class="ui-btn sm" data-g-play="${cid}" ${mine || m[11] ? 'disabled' : ''}>Jogar</button>${mora(cid) || (mine && st()?.v) ? `<button class="ui-btn sm" data-g-volta="${cid}" ${mine ? 'disabled' : ''} title="Só ele volta para o lounge; os outros continuam">☾ Lounge</button>` : `<button class="ui-btn sm" data-g-chama="${cid}" ${mine ? 'disabled' : ''} title="Só ele vem para o seu lado; os outros continuam">⤓ Chamar</button>`}</span>
		<div class="xp">${expDe('Nv', m[3], xb)}${expDe('Classe', m[4], xj)}</div></div>`; }).join('');
	const itens = [...(d?.it || [])].sort((a, b) => b[1] - a[1]), sk = '<div class="ui-sk gwn-sk-lg"></div>';
	const caidos = (d?.ca || []).slice(-40).reverse().map(([id, tp, seg]) => `<tr><td data-tip-mob="${id}"><span class="junto">${mob(id, 34)}${esc(nomeMob(id))}</span></td><td><span class="ui-tag ${tp === 2 ? 'ac' : ''}">${tp === 2 ? 'MVP' : 'Chefe'}</span></td><td class="r nw">aos ${dura(seg)}</td></tr>`).join('');
	const chefes = s.tipo > 0 || caidos;
	poe($('.mi-rol'), `<h4 class="mi-h">${x.fim ? 'Relatório: ' : ''}${esc(nomes(x.nm.split(', ')))} <small>${x.fim ? `${esc(x.mo)} · durou ${dura(x.s)}` : TIPOS[s.tipo][0]}</small></h4>
		<div class="mi-st"><div class="ui-stat"><span>Tempo</span><b>${dura(x.s)}</b></div><div class="ui-stat"><span>EXP de base</span><b title="${n(x.b)}">+${curto(x.b)}</b></div><div class="ui-stat"><span>EXP de classe</span><b title="${n(x.j)}">+${curto(x.j)}</b></div><div class="ui-stat"><span>Zeny</span><b class="ui-zeny">${curto(x.z)}</b></div><div class="ui-stat"><span>Abates</span><b>${n(x.ab)}</b></div><div class="ui-stat"><span>Quedas</span><b>${x.qd}${s.qd >= 0 ? ` de ${s.qd}` : ''}</b></div></div>
		${x.fim ? '' : `<div class="mi-alvo"><span class="ui-muted">${s.tipo === 0 ? 'Caçando em' : 'Alvo de agora'}</span>${s.tipo === 0 ? mapa(s.alvo, 44) : x.mob ? mob(x.mob, 44) : ''}<b>${esc(s.tipo === 0 ? nomeMapa(s.alvo) : x.mob ? nomeMob(x.mob) : 'nenhum vivo agora')}</b><span class="ui-muted">${s.tipo && x.mob ? esc(nomeMapa(x.mp)) : ''}</span></div><div class="mi-eq">${eq}</div>`}
		<div class="mi-2"><div class="mi-bloco">${chefes ? `<h4 class="mi-h">MVPs e chefes que caíram</h4>${d ? `<table class="ui-table"><tbody>${caidos || '<tr><td class="ui-muted">Nenhum ainda.</td></tr>'}</tbody></table>` : sk}` : ''}
			<h4 class="mi-h">Itens${s.tipo ? ` <small>loot de MVP com ${esc(cap)}</small>` : ''}</h4>${!d ? sk : chefes ? `<div class="its">${itens.map(([i, q]) => item(i, q)).join('') || '<span class="ui-muted">Nada ainda.</span>'}</div>`
				: `<table class="ui-table"><tbody>${itens.slice(0, 60).map(([i, q]) => `<tr><td><span class="junto">${item(i)}${esc(itemName(i) || `Item #${i}`)}</span></td><td class="r">${n(q)}${s.item === i ? ` de ${n(s.n)}` : ''}</td></tr>`).join('') || '<tr><td class="ui-muted">Nada ainda.</td></tr>'}</tbody></table>`}</div>
			<div class="mi-bloco"><h4 class="mi-h">O que aconteceu</h4>${d ? `<div class="mi-log">${d.lg.slice(-25).reverse().map(([seg, t]) => `<span><b class="tn">${dura(seg)}</b> ${esc(t)}</span>`).join('')}</div>` : sk}</div></div>`, 'md');
	poe($('.mi-pe'), x.fim ? '<span class="t">Os itens estão com cada um, ou na Kafra quando a mochila encheu.</span><button class="ui-btn" data-g="ms-apaga">Apagar relatório</button><button class="ui-btn pri" data-g="ms-denovo">Mandar de novo</button>'
		: `<span class="t">${esc(quando(s))}</span><button class="ui-btn" data-g="ms-visita" title="Você entra no mapa deles; a equipe continua a missão">➜ Ir até lá</button><button class="ui-btn danger" data-g="ms-fim" title="A missão acaba e todos vão descansar">Encerrar</button>`, 'mp');
}

const num = (k, max, suf = '') => `<span class="ui-num ${F[k].on ? '' : 'off'}"><button data-g-num="${k}" data-d="-1" ${F[k].on ? '' : 'disabled'}>−</button><input type="text" inputmode="numeric" value="${F[k].n}" data-g-campo="${k}" data-max="${max}" ${F[k].on ? '' : 'disabled'}>${suf ? `<span class="suf">${suf}</span>` : ''}<button data-g-num="${k}" data-d="1" ${F[k].on ? '' : 'disabled'}>+</button></span>`;
const chave = (k, t) => `<label class="ui-switch"><input type="checkbox" data-g-liga="${k}" ${F[k].on ? 'checked' : ''}><i></i>${t}</label>`;
/** Por que ele não pode ir ('' = pode). */
const impede = m => (m[0] === eu() ? 'você está com ele' : (mora(m[0]) ? m[23] : lugarDe(m) === 2) ? 'já está em missão' : saldo(m) <= 0 ? `mais tempo às ${hora()}` : '');
/** #1738: os moradores do lounge fora do grupo. A lista é a de quem mora lá: quem ainda está entrando no jogo já ocupa o lugar dele. */
function doLounge(vagas, pessoa) {
	return moradores().filter(x => !g().some(m => m[0] === x[0])).map(x => {
		const m = P(x[0]);
		if (m) return pessoa(m);
		const c = (st()?.c || []).find(y => y[0] === x[0]), por = x[6] || 'entrando no jogo…';
		return `<div class="mi-p off" title="${esc(por)}">${pj(x[0])}<span class="n"><b>${esc(c?.[1] || '…')}</b><small>${c ? `Nv ${c[3]} · ${esc(jobName(c[2]))}` : '…'}</small><small>…</small></span><span></span><div class="pe"><span class="corta">${esc(por)}</span></div></div>`;
	}).join('');
}
/** Equipe com morador tem party própria: diz se a EXP divide igual (o limite é o da #1737). '' = equipe só do grupo, ou um só. */
function expDaEquipe() {
	const v = F.quem.map(P).filter(Boolean), lv = v.map(m => m[3]), lim = op().expnivel ?? 15;
	if (v.length < 2 || !v.some(m => mora(m[0]))) return '';
	const dif = Math.max(...lv) - Math.min(...lv);
	return !lim || dif <= lim ? 'a EXP divide igual entre eles' : `cada um com a sua EXP: ${dif} níveis de diferença, e o limite para dividir é ${lim}`;
}
/** Quem lidera a escolha (o capitão, ou você enquanto ninguém foi marcado): o nível dele diz se o mapa serve. */
const lider = () => P(F.quem[0]) || P(eu()) || st()?.v || [];
function formulario() {
	F.quem = F.quem.filter(c => P(c) && !impede(P(c)));
	const vagas = (op().max || 4) - emMissao();
	const pessoa = m => {
		const i = F.quem.indexOf(m[0]), on = i >= 0, por = impede(m) || (!on && F.quem.length >= vagas ? 'limite de missões' : '');
		return `<div class="mi-p ${on ? 'on' : ''} ${por ? 'off' : ''}" ${por ? '' : `data-g-quem="${m[0]}"`}>${pj(m[0])}<span class="n"><b>${esc(m[1])}</b><small>Nv ${m[3]} · ${esc(jobName(m[2]))}</small><small class="${saldo(m) > 0 ? 'tempo' : 'falta'}" title="Tempo de missão guardado. Ganha ${dura(porDia(m))} por dia, às ${hora()}, e guarda até ${op().horas || 12} h.">⏳ ${saldoTx(m)}</small></span>
			<button class="ui-iconbtn mi-cap ${on && !i ? 'on' : ''}" data-g-cap="${m[0]}" style="visibility:${on ? 'visible' : 'hidden'}" title="${i ? 'Fazer capitão' : 'Capitão: escolhe o caminho; o loot de MVP da missão vai para ele, com o bônus dele'}">♛</button>
			<div class="pe">${por || (!on ? 'clique para mandar' : !i ? 'Capitão' : `<span class="ui-seg">${['Segue', 'Solo', 'Parado'].map((t, k) => `<button data-g-emodo="${m[0]}" data-v="${k}" class="${(F.modos[m[0]] || 0) === k ? 'on' : ''}">${t}</button>`).join('')}</span>`)}</div></div>`;
	};
	const quem = g().filter(m => !m.falta).map(pessoa).join(''), lounge = doLounge(vagas, pessoa);
	const pi = F.item.id ? itemName(F.item.id) || `Item #${F.item.id}` : 'Escolher item';
	const mudou = poe($('.mi-rol'), `<div class="mi-bloco"><h4 class="mi-h">Quem vai <small class="corta" title="${esc(expDaEquipe())}">${esc(expDaEquipe() || 'um ou vários; o primeiro é o capitão')}</small></h4><div class="mi-quem">${quem}</div>
			${lounge ? `<div class="gwn-h5">☾ Moradores do lounge <small>vão sem entrar no grupo; o limite de nível do grupo não vale</small></div><div class="mi-quem">${lounge}</div>` : ''}</div>
		<div class="mi-bloco cresce"><h4 class="mi-h">O que faz <span class="ui-seg">${TIPOS.map(([t, d], k) => `<button data-g-tipo="${k}" class="${F.tipo === k ? 'on' : ''}" title="${d}">${t}</button>`).join('')}</span></h4><div class="mi-que">${F.tipo === 0 ? mapas() : chefes()}</div></div>
		<div class="mi-bloco"><h4 class="mi-h">Quando para <small>além de quando você chamar ou o tempo de missão de cada um acabar</small></h4><div class="mi-para">
			<div class="mi-linha">${chave('seg', 'Depois de')}${num('seg', 14400, 'min')}</div><div class="mi-linha">${chave('qd', 'Se passar de')}${num('qd', 50, 'quedas')}</div>
			<div class="mi-linha">${chave('item', 'Ao juntar')}${num('item', 30000)}<button class="ui-btn mi-item" data-g="item" ${F.item.on ? '' : 'disabled'}>${F.item.id ? item(F.item.id) : ''}<span>${esc(pi)}</span> ▾</button></div></div></div>`, 'mf');
	if (F.tipo === 0) fichaDoMapa(mudou); else lerAlvos();
	peForma();
}
function peForma() {
	const s = specDaForma(), q = F.quem.map(c => P(c)?.[1]), ok = q.length && s.alvo && (!F.item.on || F.item.id);
	const tx = !q.length ? 'Escolha quem vai.' : !s.alvo ? (F.tipo ? 'Marque pelo menos um alvo.' : 'Escolha o mapa.') : F.item.on && !F.item.id ? 'Escolha o item que encerra a missão.'
		: `${nomes(q)} ${q.length > 1 ? 'vão' : 'vai'} ${F.tipo === 0 ? `para ${nomeMapa(F.mapa)}${F.mobs.length ? `, só atrás de ${nomes(F.mobs.map(nomeMob))}` : ''}` : `atrás de ${lista().size} ${F.tipo === 3 ? 'mapa(s) por abates' : 'alvo(s)'}`}. ${quando(s)}`;
	poe($('.mi-pe'), `<span class="t">${esc(tx)}</span><button class="ui-btn pri" data-g="mandar" ${ok ? '' : 'disabled'}>Mandar caçar</button>`, 'mp');
}

// ---------------------------------------------------------------- escolher o mapa: favoritos do Atlas primeiro, a ficha à direita
let ficha = null;
const cabe = (lv, meu) => (lv - meu > 10 ? 'bad' : lv - meu < -15 ? '' : 'ok');
const gruposOn = a => prefs.grupos || a.groups.map(x => x.id);
function mapas() {
	const cat = WorldData.cat(), a = WorldData.acct(), lv = lider()[3] || 0;
	if (!cat || !a) return '<div class="mapas"><div class="mapa-l"><div class="ui-sk gwn-sk"></div><div class="ui-sk gwn-sk"></div><div class="ui-sk gwn-sk"></div></div><div class="mapa-r"></div></div>';
	const serve = m => m.warp && m.tot > 0 && m.kind !== 0, on = gruposOn(a), q = plano(busca).trim();
	const acha = m => !q || plano(`${WorldData.title(m.id)} ${m.display} ${m.id}`).includes(q);
	const gs = [...a.groups, { id: 0, n: 'Sem grupo', c: 'var(--ui-tx-3)' }], fav = new Map();
	for (const [id, f] of [...a.favs].sort((x, y) => x[1].o - y[1].o)) { const m = cat.byId.get(id), k = a.groups.some(x => x.id === f.g) ? f.g : 0; if (m && serve(m)) fav.set(k, [...(fav.get(k) || []), m]); }
	const cor = m => { const f = a.favs.get(m.id); return f ? gs.find(x => x.id === f.g)?.c || gs.at(-1).c : 'transparent'; };
	const linha = m => { const t = WorldData.title(m.id); return `<div class="ui-li ${F.mapa === m.id ? 'on' : ''}" data-g-mapa="${esc(m.id)}"><i class="gd" style="background:${cor(m)}"></i><span class="nm"><span>${esc(t || m.display)}</span><small>${t && m.display !== m.id ? `${esc(m.display)} · ` : ''}${esc(m.id)}</small></span><span class="lv ${cabe(m.lvAvg, lv)}">Nv ${m.lvAvg}</span></div>`; };
	let html = '';
	for (const x of gs) { const v = (fav.get(x.id) || []).filter(acha); if (on.includes(x.id) && v.length) html += `<div class="grp"><i class="gd" style="background:${x.c}"></i>★ ${esc(x.n)}<small>${v.length}</small></div>${v.map(linha).join('')}`; }
	const vistos = new Set([...fav].filter(([k]) => on.includes(k)).flatMap(([, v]) => v.map(m => m.id)));
	const resto = cat.maps.filter(m => serve(m) && !vistos.has(m.id) && acha(m)).sort((x, y) => Math.abs(x.lvAvg - lv) - Math.abs(y.lvAvg - lv));   // o mais parecido com o nível dele primeiro
	if (resto.length) html += `<div class="grp">Outros mapas<small>${resto.length}</small></div>${resto.slice(0, mostra).map(linha).join('')}${resto.length > mostra ? `<button class="ui-btn ghost mais" data-g="mais">Mostrar mais ${Math.min(60, resto.length - mostra)}</button>` : ''}`;
	return `<div class="mapas"><div class="mapa-l"><input type="text" data-ui-search data-g-busca placeholder="Mapa ou o seu título" value="${esc(busca)}">
		<div class="grupos" title="Grupos dos seus favoritos no Atlas que aparecem no início da lista. Grupo sem mapa de caça não entra.">${gs.filter(x => fav.has(x.id)).map(x => `<button class="ui-chip ${on.includes(x.id) ? 'on' : ''}" data-g-grp="${x.id}"><i class="gd" style="background:${x.c}"></i>${esc(x.n)}<span class="n">${fav.get(x.id).length}</span></button>`).join('')}</div>
		<div class="ui-panel"><div class="ui-list">${html || '<div class="ui-empty">Nenhum mapa com esse nome.</div>'}</div></div></div>
		<div class="mapa-r"><div class="mapa-d"></div><div class="mapa-pe"><span class="t" title="${F.mobs.length ? esc(`Caça só ${nomes(F.mobs.map(nomeMob))}`) : ''}">${F.quem.length ? `Caça ${F.mobs.length ? `só ${esc(nomes(F.mobs.map(nomeMob)))}, ` : ''}com o Auto Caça de membro de ${esc(lider()[1] || '')}.` : F.mobs.length ? `Caça só ${esc(nomes(F.mobs.map(nomeMob)))}. Escolha quem vai.` : 'Escolha quem vai para conferir o nível.'}</span>${F.mobs.length ? '<button class="ui-btn sm" data-g="todosmobs" title="Volta a caçar os monstros marcados no Auto Caça de cada um">Caçar todos</button>' : ''}<button class="ui-btn sm" data-g="bot" ${F.quem.length ? '' : 'disabled'}>Auto Caça…</button><button class="ui-btn sm" data-g="atlas" ${F.mapa ? '' : 'disabled'}>Ver no Atlas</button></div></div></div>`;
}
function fichaDoMapa() {
	const i = $('[data-g-busca]'), foco = i && R.activeElement === i ? [i.selectionStart, i.selectionEnd] : null;
	UiTheme.searchAll($('.mapa-l') || document.createElement('div'));   // embrulha o campo no do kit: nisso ele perde o foco
	if (foco) { i.focus({ preventScroll: true }); i.setSelectionRange(...foco); }
	const box = $('.mapa-d');
	if (!box) return;
	if (!F.mapa) { if (!box.firstElementChild) box.innerHTML = '<div class="ui-empty">Escolha um mapa na lista.</div>'; return; }
	ficha ||= MapTooltip.embed();
	if (box.firstElementChild !== ficha.host) box.replaceChildren(ficha.host);
	const m = lider(), chave = `${F.mapa}:${m[0]}`;
	if (ficha.chave !== chave || !ficha.host.shadowRoot.querySelector('.s')) { ficha.chave = chave; ficha.show(F.mapa, { me: { lv: m[3], nome: m[0] === eu() ? '' : m[1] } }); }
}

// ---------------------------------------------------------------- escolher MVPs, chefes ou mapas por abates
/** Contagem de maratona (Tomb of the Fallen, 5.720 abates): a missão deixa para o fim e passa horas ali. */
const longo = a => (a.falta || 0) >= 1000;
function chefes() {
	const k = F.tipo, l = lista(), v = alvos?.[k];
	const topo = `<div class="mi-linha mi-topo">${k === 3 ? '<span class="ui-muted ex" title="Completa a contagem de cada mapa e mata o MVP dele.">Completa a contagem e mata o MVP de cada mapa.</span>' : `<span class="ui-select"><select data-g-sel="bot" title="Só o alvo, ou também os monstros marcados no mapa dele"><option value="2">Só o alvo</option><option value="1" ${F.bot === 1 ? 'selected' : ''}>O alvo e os marcados do mapa</option></select></span>`}<span class="ui-muted">Sem nenhum vivo:</span><span class="ui-select"><select data-g-sel="reserva"><option value="0">esperar no descanso</option><option value="1" ${F.reserva ? 'selected' : ''}>caçar no mapa reserva do capitão</option></select></span><span class="ui-grow"></span><button class="ui-btn sm" data-g="todos">Marcar todos</button><button class="ui-btn sm" data-g="nenhum" ${l.size ? '' : 'disabled'}>Desmarcar</button><span class="ui-muted tn mi-marc">${l.size} marcados</span></div>`;
	if (!v) return `${topo}<div class="ui-panel"><div class="ui-sk gwn-sk"></div><div class="ui-sk gwn-sk"></div><div class="ui-sk gwn-sk"></div></div>`;
	const cace = new Set(ativas().filter(x => lerSpec(x.sp).tipo === k && x.mob).map(x => `${x.mob}`));
	return `${topo}<div class="ui-panel"><div class="ui-list">${v.map(a => `<div class="ui-li" data-g-alvo="${esc(a.id)}"><span class="ui-check"><input type="checkbox" ${l.has(a.id) ? 'checked' : ''}><i></i></span>${mob(a.mob, 34)}<span class="nm" data-tip-mob="${a.mob}">${esc(nomeMob(a.mob))} <small>${a.lv ? `Nv ${a.lv} · ` : ''}${esc(a.maps.map(nomeMapa).slice(0, 2).join(', '))}${a.maps.length > 2 ? ` e mais ${a.maps.length - 2}` : ''}</small></span><span class="q">${cace.has(String(a.mob)) ? '<span class="falta" title="A equipe pula este alvo e vai ao próximo">outra equipe</span>' : a.vivo ? '<span class="ui-ok-tx">vivo</span>' : longo(a) ? `<span class="ui-warn-tx" title="A missão deixa este mapa para o fim e pode passar horas nele, até o tempo de missão acabar">leva horas · ${esc(a.texto || '')}</span>` : esc(a.texto || '')}</span></div>`).join('') || '<div class="ui-empty">Nada por aqui.</div>'}</div></div>`;
}

// ---------------------------------------------------------------- escolher o item que encerra
function menuItem(e) {
	const ids = [];
	if (F.tipo === 0 && F.mapa) for (const [it] of WorldData.mapPeek(F.mapa)?.drops || []) if (!ids.includes(it)) ids.push(it);
	PopupMenu.open(e.clientX, e.clientY, [{ title: 'Parar ao juntar' }, ...ids.map(id => ({ label: itemName(id) || `Item #${id}`, item: id, checked: F.item.id === id, action: () => { F.item.id = id; desenharM(); } })),
		!ids.length && { label: F.tipo ? 'Escolha um mapa para ver os drops, ou digite o ID' : 'Escolha o mapa primeiro', disabled: true }, '-',
		{ label: 'Pelo ID do item…', icon: '#', action: () => pedeId() }], { search: ids.length > 8, max: 420 });
}
function pedeId() {
	const box = $('.mi-r');
	const d = document.createElement('div');
	d.className = 'ui-dialog';
	d.innerHTML = '<div class="box"><h3>Item que encerra a missão</h3><p>O ID aparece no tooltip do item.</p><p><input class="ui-input" type="number" min="1" style="width:100%"></p><div class="acts"><button class="ui-btn ghost">Cancelar</button><button class="ui-btn pri">Escolher</button></div></div>';
	box.style.position = 'relative';
	box.append(d);
	const i = d.querySelector('input'), [nao, sim] = d.querySelectorAll('button');
	i.focus({ preventScroll: true });
	const fim = ok => { const id = +i.value; d.remove(); if (!ok) return; if (!DB.getItemInfo?.(id)?.identifiedDisplayName) return cx.toast('Não achei um item com esse ID.', 'bad'); F.item.id = id; desenharM(); };
	nao.onclick = () => fim(false);
	sim.onclick = () => fim(true);
	i.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') fim(true); if (ev.key === 'Escape') fim(false); });
}

// ================================================================ Composições
let compSel = 0;
const lerComp = c => { const f = c[2].split('|'), m = {}; for (const x of f[0].split(',')) { const [cid, lugar, modo, segue, k] = x.split(':').map(Number); if (cid) m[cid] = { lugar, modo, segue, k }; } return { id: c[0], nome: c[1], m, specs: f.slice(1) }; };
const gravaComp = c => { const ids = Object.entries(c.m).map(([cid, e]) => [cid, e.lugar, e.modo || 0, e.segue || 0, e.k || 0].join(':')); return `${ids.join(',')}${c.specs.length ? `|${c.specs.join('|')}` : ''}`; };
async function salvaComp(c, quieto = true) {
	const r = await perguntar(`comp salva ${c.id} ${hex(c.nome)} ${gravaComp(c)}`).catch(() => 'err|O servidor não respondeu.');
	if (!r.startsWith('ok|')) { cx.toast(r.slice(4), 'bad'); return 0; }
	await pedir(true);
	if (!quieto) cx.toast(`Composição ${c.nome} salva.`, 'ok');
	return +r.slice(3);
}
/** O grupo como está agora, com o nome pedido (#1554). */
export async function salvarAgora(nome) {
	const c = { id: 0, nome, m: {}, specs: [] };
	for (const m of g()) {
		const x = lugarDe(m) === 2 ? missaoDe(m[23]) : null;
		let k = 0;
		if (x) { k = c.specs.indexOf(x.sp); if (k < 0) k = c.specs.push(x.sp) - 1; }
		c.m[m[0]] = { lugar: x ? 2 : lugarDe(m) === 1 ? 1 : 0, modo: m[12], segue: x ? 0 : m[16] || 0, k };
	}
	compSel = await salvaComp(c, false) || compSel;
}
/** A composição é a de agora? (o chip fica aceso) */
export function valeComp(c) {
	const { m } = lerComp(c);
	return outros().length > 0 && outros().every(x => { const e = m[x[0]] || { lugar: 1 }, l = lugarDe(x) === 3 ? 0 : lugarDe(x); return e.lugar === l && (l !== 0 || ((e.modo || 0) === x[12] && (x[12] !== 0 || (e.segue || 0) === (x[16] || 0)))); });
}
/** Missões que dá para guardar: as da composição e as de agora e recentes, sem repetir. */
function specsDe(c) { const v = [...c.specs]; for (const x of st()?.ms || []) if (!v.includes(x.sp) && v.length < 12) v.push(x.sp); return v; }
const specNome = sp => { const s = lerSpec(sp); return `${s.tipo === 0 ? nomeMapa(s.alvo) : `${s.alvo.split(',').length} ${['', 'MVPs', 'chefes', 'mapas por abates'][s.tipo]}`}${s.seg ? `, até ${dura(s.seg)}` : ''}`; };
function desenharC() {
	const v = comps(), at = v.find(c => c[0] === compSel) || v[0];
	compSel = at?.[0] || 0;
	poe($('.co-l'), v.map((c, i) => `<div class="ui-li ${c[0] === compSel ? 'on' : ''}" data-g-comp="${c[0]}"><span class="ui-grow">${esc(c[1])}</span>${teclaComp(i) ? `<span class="ui-kbd">${esc(teclaComp(i))}</span>` : ''}</div>`).join('') || '<div class="ui-empty">Nenhuma composição.<br>Arrume o grupo do jeito que quiser e use “Salvar a de agora”.</div>', 'cl');
	for (const b of R.querySelectorAll('.co-r button, .co-r input')) b.disabled = !at;
	const nome = $('.co-nome');
	if (R.activeElement !== nome) nome.value = at?.[1] || '';
	if (!at) { poe($('.co tbody'), '', 'c'); return; }
	const c = lerComp(at), sp = specsDe(c);
	const gente = [...g().map(m => ({ cid: m[0], nome: m[1] })), ...Object.keys(c.m).map(Number).filter(cid => !P(cid)).map(cid => ({ cid, nome: (st()?.c || []).find(x => x[0] === cid)?.[1] || `#${cid}`, fora: true }))];
	poe($('.co tbody'), gente.map(({ cid, nome: nm, fora }) => {
		const e = c.m[cid] || { lugar: 1 }, j = e.lugar === 0;
		return `<tr><td><span class="junto">${pj(cid)}<span><b>${esc(nm)}</b><small>${fora ? 'fora do jogo: entra sozinho' : cid === eu() ? 'só vale quando você não está com ele' : ''}</small></span></span></td>
			<td><span class="ui-seg">${[[0, 'Com você'], [1, '☾ Descansando'], [2, '⚔ Em missão']].map(([l, t]) => `<button data-g-co="${cid}" data-v="${l}" class="${e.lugar === l ? 'on' : ''}" ${l === 2 && !sp.length ? 'disabled title="Mande uma missão primeiro: ela vira opção aqui"' : ''}>${t}</button>`).join('')}</span></td>
			<td><span class="junto">${e.lugar === 2 ? `<span class="ui-select"><select data-g-comi="${cid}">${sp.map((x, k) => `<option value="${k}" ${c.specs[e.k] === x ? 'selected' : ''}>${esc(specNome(x))}</option>`).join('')}</select></span>`
				: `<span class="ui-select"><select data-g-comodo="${cid}" ${j ? '' : 'disabled'}>${[['0:0', 'Segue quem você controla'], ...gente.filter(x => x.cid !== cid).map(x => [`0:${x.cid}`, `Segue ${x.nome}`]), ['1:0', 'Solo'], ['2:0', 'Parado']].map(([k, t]) => `<option value="${k}" ${`${e.modo || 0}:${e.segue || 0}` === k ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></span>`}</span></td></tr>`;
	}).join(''), 'c');
}
async function mudaComp(fn) {
	const at = comps().find(c => c[0] === compSel);
	if (!at) return;
	const c = lerComp(at);
	fn(c);
	at[1] = c.nome;
	at[2] = gravaComp(c);   // mostra já; o servidor confirma
	desenharC();
	await salvaComp(c);
}

// ================================================================ ligação com a janela
export function liga(raiz, contexto) {
	R = raiz;
	cx = contexto;
	const area = R.querySelector('.gwn-telas');
	MobTooltip.delegate(area, '[data-tip-mob]', x => +x.dataset.tipMob);
	MapTooltip.delegate(area, '[data-tip-map]', x => x.dataset.tipMap);
	area.addEventListener('click', clique);
	area.addEventListener('change', mudou);
	area.addEventListener('input', e => { if (!('gBusca' in e.target.dataset)) return; busca = e.target.value; mostra = 60; desenharM(); });
	WorldData.onChange((what, key) => { if (what === 'sprite' || what === 'mappic') { chegou(what === 'sprite' ? 'mob' : 'mapa', key); return; } if (cx.tela?.() === 'm' && !sel && F?.tipo === 0 && (what === 'cat' || what === 'acct')) desenharM(); });
}
export function desenhar(tela) { if (!R || !st()) return; if (tela === 'v') desenharV(); if (tela === 'm') desenharM(); if (tela === 'c') desenharC(); }

async function clique(e) {
	const t = e.target, d = t.closest('[data-g]')?.dataset.g, a = k => t.closest(`[data-g-${k}]`)?.dataset, x = missaoDe(sel);
	const diz = r => { cx.toast(r.texto, r.ok ? 'ok' : 'bad'); return r; };
	let q;
	if (d) {
		if (d === 'arrumar') return diz(await acao('arrumar'));
		if (d === 'nova') { novaMissao(); return desenharM(); }
		if (d === 'mais') { mostra += 60; return desenharM(); }
		if (d === 'item') return menuItem(e);
		if (d === 'todosmobs') { F.mobs = []; return desenharM(); }
		if (d === 'atlas') return WorldData.actions?.open?.(F.mapa);
		if (d === 'bot') { const m = lider(); return UIManager.getComponent('BotWindow')?.openFor?.(m[0], m[1]); }
		if (d === 'todos') {
			const v = alvos?.[F.tipo] || [], longos = v.filter(longo);
			F.listas[F.tipo] = new Set(v.filter(y => !longo(y)).map(y => y.id));
			if (longos.length) cx.toast(`${longos.map(y => nomeMapa(y.maps[0])).join(', ')} ficou de fora: faltam ${n(longos[0].falta)} abates. Marque à mão se quiser.`, 'warn');
			return desenharM();
		}
		if (d === 'nenhum') { F.listas[F.tipo] = new Set(); return desenharM(); }
		if (d === 'mandar') {
			const s = specDaForma(), b = t.closest('button');
			b.disabled = true;
			const r = await perguntar(`missao nova ${F.quem.map((c, i) => `${c}:${i ? F.modos[c] || 0 : 0}`).join(',')} ${specTx(s)}`).catch(() => 'err|O servidor não respondeu.');
			if (!r.startsWith('ok|')) { b.disabled = false; return cx.toast(r.slice(4), 'bad'); }
			Object.assign(prefs, { seg: F.seg.n * 60, segOn: F.seg.on, qd: F.qd.n, qdOn: F.qd.on });
			prefs.save?.();
			cx.toast(`${nomes(F.quem.map(c => P(c)?.[1]))} em missão.`, 'ok');
			F.quem = [];
			verMissao(+r.slice(3));
			await pedir();
			return desenharM();
		}
		if (d === 'ms-fim' && await UiTheme.winConfirm(R, { title: 'Encerrar a missão?', text: 'Todos vão descansar. O relatório fica guardado.', ok: 'Encerrar' })) return diz(await acao(`missao encerrar ${sel}`));
		if (d === 'ms-apaga') { const r = diz(await acao(`missao apagar ${sel}`)); if (r.ok) sel = 0; return; }
		if (d === 'ms-visita' && x) return diz(await acao(`ir ${x.eq[0]?.[0]}`));
		if (d === 'ms-denovo' && x) {
			const s = lerSpec(x.sp);
			novaMissao({ quem: x.q.split(',').map(y => +y.split(':')[0]), mapa: s.tipo ? '' : s.alvo, mobs: s.mobs, tipo: s.tipo, alvos: s.tipo ? s.alvo.split(',') : null });
			Object.assign(F, { bot: s.bot, reserva: s.reserva, modos: Object.fromEntries(x.q.split(',').map(y => y.split(':').map(Number))), seg: { on: s.seg > 0, n: s.seg ? s.seg / 60 : F.seg.n }, qd: { on: s.qd >= 0, n: s.qd >= 0 ? s.qd : F.qd.n }, item: { on: s.item > 0, id: s.item, n: s.n || 100 } });
			return desenharM();
		}
		if (d === 'comp-usa') return diz(await usarComp(compSel));
		if (d === 'comp-apaga') {
			const c = comps().find(y => y[0] === compSel);
			if (c && await UiTheme.winConfirm(R, { title: `Excluir ${c[1]}?`, text: 'A composição some da lista e da barra.', ok: 'Excluir', danger: true })) { diz(await acao(`comp apaga ${compSel}`)); compSel = 0; await pedir(true); desenharC(); }
			return;
		}
		return;
	}
	if ((q = a('play'))) return trocar(+q.gPlay, P(q.gPlay)?.[1] || '');
	if ((q = a('chama'))) return diz(await acao(`chamar ${q.gChama}`));
	if ((q = a('volta'))) return diz(await acao(`descansar ${q.gVolta}`));
	if ((q = a('ms'))) { verMissao(q.gMs); return desenharM(); }
	if ((q = a('cap'))) { F.quem = [+q.gCap, ...F.quem.filter(c => c !== +q.gCap)]; return desenharM(); }
	if ((q = a('emodo'))) { F.modos[q.gEmodo] = +q.v; return desenharM(); }
	if ((q = a('quem'))) { const c = +q.gQuem; F.quem = F.quem.includes(c) ? F.quem.filter(y => y !== c) : [...F.quem, c]; return desenharM(); }
	if ((q = a('tipo'))) { F.tipo = +q.gTipo; F.listas ||= {}; if (F.tipo) { F.listas[F.tipo] ||= alvos ? new Set(alvos.marcados[F.tipo]) : null; } return desenharM(); }
	if ((q = a('grp'))) { const v = gruposOn(WorldData.acct()), k = +q.gGrp; prefs.grupos = v.includes(k) ? v.filter(y => y !== k) : [...v, k]; prefs.save?.(); return desenharM(); }
	if ((q = a('mapa'))) { if (F.mapa !== q.gMapa) F.mobs = []; F.mapa = q.gMapa; return desenharM(); }
	if ((q = a('alvo'))) { e.preventDefault(); const l = lista(); if (!F.listas[F.tipo]) F.listas[F.tipo] = l; if (!l.delete(q.gAlvo)) l.add(q.gAlvo); return desenharM(); }
	if ((q = a('num'))) { const k = q.gNum; F[k].n = Math.max(1, F[k].n + (k === 'seg' ? 10 : k === 'item' ? 10 : 1) * +q.d); return desenharM(); }
	if ((q = a('comp'))) { compSel = +q.gComp; return desenharC(); }
	if ((q = a('co'))) return mudaComp(c => { const antes = c.m[q.gCo] || {}; let k = antes.k || 0; if (+q.v === 2) { const sp = c.specs[k] || specsDe(c)[0]; k = c.specs.indexOf(sp); if (k < 0) k = c.specs.push(sp) - 1; } c.m[q.gCo] = { modo: 0, segue: 0, ...antes, lugar: +q.v, k }; });
	if ((q = a('ficha'))) cx.ficha(+q.gFicha);
}
function mudou(e) {
	const t = e.target, d = t.dataset;
	if (d.gLiga) { F[d.gLiga].on = t.checked; return desenharM(); }
	if (d.gCampo) { F[d.gCampo].n = Math.max(1, Math.min(+d.max, parseInt(t.value.replace(/\D/g, ''), 10) || 1)); return desenharM(); }
	if (d.gSel) { F[d.gSel] = +t.value; return desenharM(); }
	if (d.gComi) return mudaComp(c => { const sp = specsDe(c)[+t.value]; let k = c.specs.indexOf(sp); if (k < 0) k = c.specs.push(sp) - 1; c.m[d.gComi].k = k; });
	if (d.gComodo) { const [modo, segue] = t.value.split(':').map(Number); return mudaComp(c => { c.m[d.gComodo] = { ...(c.m[d.gComodo] || {}), lugar: 0, modo, segue }; }); }
	if (t.classList.contains('co-nome')) { const nome = t.value.trim(); if (nome) return mudaComp(c => { c.nome = nome; }); desenharC(); }
	return undefined;
}
