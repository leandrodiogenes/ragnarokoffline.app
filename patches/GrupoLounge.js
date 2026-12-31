/**
 * Lounge do Grupo e o que o Grupo põe fora das janelas dele (épico 95):
 * - pose deitada de quem descansa (#1565): só o desenho; no servidor ele está em pé. Vem no estado (@grupoui estado, posição 25) e vai para o
 *   NpcPose, que a mantém enquanto ele não anda;
 * - clique em quem descansa (#1567): janela pequena com uma fala e os botões Vir comigo, Jogar com ele, Mandar caçar e Ficha. Num morador,
 *   que está fora do grupo (#1598): Jogar com ele (#1605, sem loading), Mandar caçar (#1738), Entrar no grupo (com o limite de nível), Tirar do lounge e Ficha;
 * - lugares do lounge (#1565): editor nas Opções da janela do Grupo (`editor(caixa, toast)`), marcando o ponto no chão com o AreasNoChao;
 * - menu do item (#1557, #1558): Mandar para ▸ e Usar em todos.
 * Servidor: lounge.hpp e grupo_extra.hpp. Instalado por scripts/mochila/grupo.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Mouse from 'Controls/MouseEventHandler.js';
import DB from 'DB/DBManager.js';
import EntityManager from 'Renderer/EntityManager.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import ItemMenu from 'UI/Components/ItemMenu/ItemMenu.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import AreasNoChao from 'UI/Components/MapaMonstros/AreasNoChao.js';
import NpcPose from 'UI/Components/NpcEditor/NpcPose.js';
import { grupoEstado, aoMudar, perguntar, acao, trocar, esc, jobName, lugarDe, dura, nomeMapa, ondeMissao, moradores, missaoDoMorador, pedir, visita } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import css from './GrupoLounge.css?raw';

const st = () => grupoEstado(), membros = () => st()?.g || [], outros = () => membros().filter(m => m[0] !== st()?.me);
const DEITADO = 8;   // ação de caído do personagem
const aqui = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');

// ---------------------------------------------------------------- pose deitada
const deitados = new Set();   // gid
function poses() {
	const agora = new Set([...outros().filter(m => lugarDe(m) === 1 && m[25] === 2 && !m[11]).map(m => m[26]), ...moradores().filter(m => m[2] === 2).map(m => m[1])].filter(Boolean));
	for (const gid of agora) if (!deitados.has(gid)) { deitados.add(gid); NpcPose.event(`${gid} ${DEITADO} -1`); }
	for (const gid of [...deitados]) if (!agora.has(gid)) {
		deitados.delete(gid);
		NpcPose.event(`${gid} -1 -1`);
		const e = EntityManager.get(gid);
		if (e && e.action === DEITADO) e.setAction({ action: e.ACTION.IDLE, frame: 0, repeat: true, play: true });
	}
}
// Levantou andando antes de o estado novo chegar: sem isto ele deslizaria deitado (o client não troca a ação de quem está caído).
let vigia = 0;
function vigiar() {
	if (!deitados.size) { clearInterval(vigia); vigia = 0; return; }
	for (const gid of deitados) { const e = EntityManager.get(gid); if (e?.action === DEITADO && e.walk?.total > 0) { deitados.delete(gid); NpcPose.event(`${gid} -1 -1`); e.setAction({ action: e.ACTION.WALK, frame: 0, repeat: true, play: true }); } }
}
aoMudar(() => { poses(); if (deitados.size && !vigia) vigia = setInterval(vigiar, 250); });

// ---------------------------------------------------------------- conversa
const win = new GUIComponent('GrupoFala', css);
win.render = () => `<div id="GrupoFala" class="ui-win"><div class="ui-win-title gf-title"><span class="ui-title-text"></span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="gf-tx"></div><div class="ui-muted gf-sub"></div>
	<div class="gf-b"></div></div></div>`;
const B = { vem: ['Vem comigo'], joga: ['Jogar com ele'], caca: ['Mandar caçar…'], ficha: ['Ficha'], entra: ['Entrar no grupo'], sai: ['Tirar do lounge'] };
/** O primeiro é o principal; `preso` = o que fica desligado (o motivo vai no texto de cima). */
const botoes = (v, preso = '') => v.map((k, i) => `<button class="ui-btn ${i ? '' : 'pri'}" data-a="${k}" ${k === preso ? 'disabled' : ''}>${B[k][0]}</button>`).join('');
win.placement = false;   // abre perto do clique, não guarda lugar
let com = 0;
const $ = s => win.getRoot()?.querySelector(s);
win.init = function () {
	this.draggable('.gf-title');
	this.getRoot().addEventListener('click', async e => {
		const a = e.target.closest('[data-a]')?.dataset.a, m = membros().find(x => x[0] === com), jan = UIManager.getComponent('GrupoWindow');
		if (!a) return;
		if (a === 'entra' || a === 'sai') return morador(a);
		if (a === 'joga' && !m) { const nome = $('.ui-title-text').textContent; win.remove(); trocar(com, nome); return; }   // morador (#1605)
		if (a !== 'x' && a !== 'ficha' && a !== 'caca' && !m) { win.remove(); return; }
		win.remove();
		if (a === 'vem') acao(`chamar ${com}`);
		if (a === 'joga') trocar(com, m[1]);
		if (a === 'caca') jan?.mandarCacar?.({ quem: [com] });
		if (a === 'ficha') jan?.abrir?.(com);
	});
};
/** Morador (#1598): entra no grupo, se o nível deixar, ou sai do lounge. A janela só fecha se deu certo; a recusa aparece nela. */
async function morador(a) {
	const cid = com, nome = $('.ui-title-text').textContent;
	const r = await acao(a === 'entra' ? `carregar ${cid}` : `mora ${cid} 0`, a === 'entra' ? `${nome} entrou no grupo.` : '', true);
	if (!r.ok) { if (win.__active) UiTheme.winToast(win, r.texto, 'bad'); return; }
	win.remove();
	NotifyCenter.aviso({ icon: a === 'entra' ? '＋' : '☾', title: 'Lounge', text: r.texto, cls: 'rank' });
	setTimeout(() => pedir(true), 900);
}
win.onKeyDown = function (e) { if (e.key !== 'Escape') return true; this.remove(); return false; };
/** `m`: [cid, nome, classe, base]; `mora`: está fora do grupo. */
async function conversa(m, mora = false) {
	com = m[0];
	if (!win.__active) win.append(); else win.focus?.();
	const ultima = (st()?.ms || []).find(x => x.fim && x.q.split(',').some(y => +y.split(':')[0] === com)), h = win._host;
	$('.ui-title-text').textContent = m[1];
	$('.gf-tx').textContent = '…';
	const fora = !!visita(), limite = mora && !fora ? UIManager.getComponent('GrupoWindow')?.limite?.(m[3]) || '' : '';
	$('.gf-b').innerHTML = mora ? botoes(['joga', 'caca', 'entra', 'sai', 'ficha'], limite || fora ? 'entra' : '') : fora ? botoes(['joga', 'vem', 'caca', 'ficha'], 'vem') : botoes(['vem', 'joga', 'caca', 'ficha']);
	const aviso = fora ? '. Você está fora do grupo: volte para alguém dele para chamar os outros.' : '';
	if (mora) $('.gf-sub').textContent = `${jobName(m[2])} · Nv ${m[3]} · mora no lounge${limite ? `. Não entra no grupo: ${limite}.` : aviso}`;
	else $('.gf-sub').textContent = `${jobName(m[2])} · Nv ${m[3]}${ultima ? ` · última missão: ${ondeMissao(ultima)}, ${dura(ultima.s)}` : ''}${aviso}`;
	h.style.left = `${Math.max(8, Math.min(innerWidth - 340, Mouse.screen.x + 24))}px`;
	h.style.top = `${Math.max(8, Math.min(innerHeight - 220, Mouse.screen.y - 60))}px`;
	const r = await perguntar(`fala ${com}`).catch(() => '');
	if (win.__active && com === m[0]) $('.gf-tx').textContent = r.startsWith('ok|') ? `“${r.slice(3)}”` : 'Ele não respondeu agora.';
}
/** Chamado pelo EntityControl no clique num personagem: true = era alguém seu descansando. */
globalThis.__grupoClique = entity => {
	const v = moradores().find(x => x[1] && x[1] === entity.GID);
	if (v && missaoDoMorador(v[0])) return false;   // #1738: em missão, como quem é do grupo
	if (v) { conversa([v[0], v[3], v[4], v[5]], true); return true; }
	const m = outros().find(x => x[26] === entity.GID);
	if (!m || lugarDe(m) !== 1) return false;
	conversa(m);
	return true;
};

// ---------------------------------------------------------------- menu do item
const USAVEL = new Set([0, 2, 11]);
function mandar(item, m) {
	const total = Number(item.count) || 1, nome = DB.getItemName?.(item, { showItemOptions: false }) || 'item';
	const vai = async q => { const r = await acao(`mandar ${m[0]} ${item.index - 2} ${q}`, '', true); NotifyCenter.aviso({ icon: r.ok ? '⇄' : '⚠', title: r.ok ? 'Item enviado' : 'Não deu para mandar', text: r.texto, cls: 'rank' }); };
	if (total <= 1) return vai(1);
	const v = [1, 10, 100, 1000].filter(q => q < total);
	PopupMenu.open(Mouse.screen.x, Mouse.screen.y, [{ title: `${nome} para ${m[1]}` }, { label: `Tudo (${total.toLocaleString('pt-BR')})`, action: () => vai(total) },
		total > 2 && { label: `Metade (${Math.floor(total / 2).toLocaleString('pt-BR')})`, action: () => vai(Math.floor(total / 2)) }, ...v.reverse().map(q => ({ label: q.toLocaleString('pt-BR'), action: () => vai(q) }))]);
	return undefined;
}
ItemMenu.registrar((item, where) => {
	if (where !== 'inventory' || !outros().length || !(item?.index >= 2)) return [];
	const vestido = item.WearState > 0, out = [{ label: 'Mandar para', icon: '⇄', disabled: vestido, hint: vestido ? 'Tire do corpo primeiro' : '',
		submenu: outros().map(m => ({ label: m[1], detail: `${jobName(m[2])} · mochila ${m[18]}/${m[19]} · peso ${m[21] ? Math.round(m[20] / m[21] * 100) : 0}%`, action: () => mandar(item, m) })) }];
	if (USAVEL.has(item.type)) out.push({ label: 'Usar em todos', icon: '✶', hint: 'Cada um que está com você usa o seu; a Kafra completa quem não tem', action: async () => {
		const r = await acao(`usar ${item.ITID}`, '', true);
		NotifyCenter.aviso({ icon: r.ok ? '✶' : '⚠', title: 'Usar em todos', text: r.texto, cls: 'rank' });
	} });
	return out;
}, { lugar: 'meio', ordem: 60 });

// ---------------------------------------------------------------- editor dos lugares
const POSES = [[1, 'Em pé'], [2, 'Sentado'], [4, 'Deitado'], [8, 'Andando']], DIRS = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];
/** Desenha o editor em `box` (Opções da janela do Grupo). `fala(texto, tipo)` mostra o resultado. */
export async function editor(box, fala) {
	const ler = async () => { const r = await perguntar('lounge').catch(() => ''); return r.startsWith('ok|') ? JSON.parse(r.slice(3)) : null; };
	const d = await ler();
	if (!box.isConnected) return;
	if (!d) { box.innerHTML = '<span class="ui-muted">O servidor não respondeu. Abra esta aba de novo.</span>'; return; }
	const mostra = () => AreasNoChao.show(aqui() === d.m ? d.p.map(([, x, y, rx, ry], i) => ({ x, y, rx, ry, color: UiTheme.color('--ui-info'), label: `Lugar ${i + 1}` })) : []);
	box.innerHTML = `<div class="gwn-note">${d.p.length ? `Quem descansa fica em <b>${esc(nomeMapa(d.m))}</b>, um por lugar.` : `Sem lugares marcados, quem descansa fica no <b>${esc(nomeMapa(d.m))}</b>, em volta da chegada. Vá até onde quer o lounge e marque os lugares.`}</div>
		<div class="lg-l">${d.p.map((p, i) => `<div class="lg-i" data-id="${p[0]}"><b>${i + 1}</b><span class="tn ui-muted">${p[1]}, ${p[2]}</span><span class="lg-p">${POSES.map(([b, t]) => `<button class="ui-chip ${p[5] & b ? 'on' : ''}" data-pose="${b}">${t}</button>`).join('')}</span>
			<button class="ui-iconbtn" data-dir title="Para onde olha">${DIRS[p[6]] || '↓'}</button><span class="ui-num" title="Área em que anda, em células para cada lado"><button data-area="-1">−</button><input type="text" value="${p[3]}" disabled><button data-area="1">+</button></span><button class="ui-iconbtn" data-tira title="Apagar este lugar">×</button></div>`).join('')}</div>
		<div class="lg-b"><button class="ui-btn sm pri" data-novo>＋ Marcar lugar no chão</button><button class="ui-btn sm" data-ver ${d.p.length && aqui() === d.m ? '' : 'disabled'}>Mostrar no chão</button><button class="ui-btn sm" data-limpa ${d.p.length ? '' : 'disabled'}>Apagar todos</button></div>`;
	const manda = async linha => { const r = await perguntar(linha).catch(() => 'err|O servidor não respondeu.'); fala(r.slice(r.indexOf('|') + 1), r.startsWith('ok|') ? 'ok' : 'bad'); AreasNoChao.show([]); editor(box, fala); };
	const poe = p => manda(`lounge por ${p.join(' ')}`);
	box.onclick = async e => {
		const t = e.target.closest('button');
		if (!t) return;
		const p = d.p.find(x => x[0] === +t.closest('[data-id]')?.dataset.id);
		if ('novo' in t.dataset) {
			if (d.p.length && d.m !== aqui() && !await UiTheme.winConfirm(box, { title: 'Mudar o lounge de mapa?', text: `Os ${d.p.length} lugares de ${nomeMapa(d.m)} são apagados, e o lounge passa a ser aqui.`, ok: 'Mudar para cá' })) return;
			fala('Clique no chão onde ele deve ficar.', '');
			AreasNoChao.pick({ rx: 0, ry: 0, color: UiTheme.color('--ui-ac'), label: 'Lugar novo', done: (x, y) => poe([0, x, y, 0, 0, 3, 4]) });
		} else if ('ver' in t.dataset) { mostra(); setTimeout(() => AreasNoChao.show([]), 8000); }
		else if ('limpa' in t.dataset) { if (await UiTheme.winConfirm(box, { title: 'Apagar todos os lugares?', text: 'O lounge volta para o arpg_hub.', ok: 'Apagar', danger: true })) manda('lounge limpa'); }
		else if (p && t.dataset.pose) { p[5] ^= +t.dataset.pose; if (!p[5]) { p[5] = +t.dataset.pose; fala('Deixe pelo menos uma pose.', 'warn'); return; } poe(p); }
		else if (p && 'dir' in t.dataset) { p[6] = (p[6] + 1) % 8; poe(p); }
		else if (p && t.dataset.area) { p[3] = p[4] = Math.max(0, Math.min(20, p[3] + +t.dataset.area)); poe(p); }
		else if (p && 'tira' in t.dataset) manda(`lounge tira ${p[0]}`);
	};
}
export default UIManager.addComponent(win);
