/**
 * Configurações salvas (#277): cópias das configurações deste client (posição das janelas, atalhos, gráficos...)
 * guardadas pelo launcher no PC do servidor. Regras e transporte: Plugins/Ragnarok/ConfigStore.mjs.
 * Abre pelo menu Esc, pelo atalho gravado na janela (também na seleção de personagem) e sozinha num client novo (#276),
 * na seleção de personagem: no login ela sumiria (com o login lembrado a tela passa direto e a troca fecha as janelas).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { ConfigStore } from 'Plugins/Ragnarok/ConfigStore.mjs';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import html from './ConfigSalvasWindow.html?raw';
import css from './ConfigSalvasWindow.css?raw';

const win = new GUIComponent('ConfigSalvasWindow', css);
win.render = () => html;

const prefs = Preferences.get('ConfigSalvasWindow', { x: -1, y: -1, hotkey: null }, 1.0);
let keyControl = null, keepOpen = false, copies = [], busy = false, offered = false;

const root = () => win.getRoot();
const $ = sel => root().querySelector(sel);
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function message(text, tone = '') { const m = $('.cs-message'); m.textContent = text || ''; m.className = `cs-message ${tone}`; UiTheme.winResult(win, text, tone); }
function button(text, click, cls = '') { const b = el('button', cls, text); b.addEventListener('click', click); return b; }

function when(ms) {
	if (!ms) return '—';
	const d = new Date(ms), now = new Date(), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
	const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
	if (days === 0) return `hoje ${hm}`;
	if (days === 1) return `ontem ${hm}`;
	return `${d.toLocaleDateString('pt-BR')} ${hm}`;
}
const screenText = s => (Array.isArray(s) && s[0] ? `${s[0]}×${s[1]}` : '—');
const isMine = copy => copy.id === ConfigStore.device().id;

/** Posição de uma janela aberta, para a cópia não levar a posição de antes do último teleporte. */
ConfigStore.setPosition(key => {
	if (key === 'ChatBox') return null;   // guarda o pé da janela, não o topo
	const c = UIManager.components[key], host = c?._host;
	if (!c?.__active || !host?.isConnected || host.style.display === 'none') return null;
	const x = parseInt(host.style.left, 10), y = parseInt(host.style.top, 10);
	return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
});

/** Roda uma ação mostrando o erro na própria janela; uma por vez. */
async function act(work, done) {
	if (busy) return;
	busy = true;
	try {
		await work();
		if (done) message(done, 'good');
	} catch (error) { message(error.message, 'error'); } finally { busy = false; }
}

// ---------------------------------------------------------------- lista
async function refresh() {
	try { copies = await ConfigStore.list(); } catch (error) {
		if (!win.__active) return;
		$('.cs-on').hidden = true;
		$('.cs-off').hidden = false;
		$('.cs-off-text').textContent = error.message;
		return;
	}
	if (!win.__active) return;
	$('.cs-on').hidden = false;
	$('.cs-off').hidden = true;
	draw();
}
function draw() {
	const me = ConfigStore.device(), mine = copies.find(isMine);
	$('.cs-fresh').hidden = !me.fresh;
	if (root().activeElement !== $('.cs-device')) $('.cs-device').value = me.name;
	$('.cs-auto').textContent = mine ? `salva sozinho · ${when(mine.salvo)}` : me.fresh ? '' : 'salva sozinho a cada minuto';
	const list = $('.cs-list');
	list.replaceChildren(...copies.map(row));
	if (!copies.length) list.append(el('div', 'cs-empty', 'Nenhuma cópia ainda.'));
}
function row(copy) {
	const r = el('div', `cs-row${isMine(copy) ? ' mine' : ''}`);
	const name = el('div'), kind = copy.tipo === 'nome' ? `com nome${copy.aparelho ? ` · ${copy.aparelho}` : ''}` : isMine(copy) ? 'automática · este client' : 'automática';
	name.append(el('b', '', copy.nome || 'Sem nome'), el('small', '', kind));
	const acts = el('div', 'cs-acts');
	const more = button('⋯', event => menu(copy, event), 'cs-more');
	more.title = 'Mais opções';
	acts.append(button('Recuperar', () => askRestore(copy)), more);
	r.append(name, el('span', '', screenText(copy.tela)), el('span', '', when(copy.salvo)), acts);
	r.addEventListener('contextmenu', event => { event.preventDefault(); menu(copy, event); });
	return r;
}
function menu(copy, event) {
	PopupMenu.open(event.clientX, event.clientY, [
		{ title: copy.nome || 'Cópia' },
		copy.tipo === 'nome' && { label: 'Atualizar com as configurações de agora', action: () => askUpdate(copy) },
		{ label: 'Versões anteriores', disabled: !copy.versoes?.length, hint: 'Nenhuma ainda', action: () => showVersions(copy) },
		{ label: 'Renomear', action: () => askRename(copy) },
		'-',
		{ label: 'Apagar', danger: true, action: () => askDelete(copy) },
	]);
}

// ---------------------------------------------------------------- diálogos
function closeDialog() { $('.cs-over').hidden = true; $('.cs-dialog').replaceChildren(); }
function dialog(title, nodes, buttons) {
	const row = el('div', 'cs-btns');
	row.append(...buttons);
	$('.cs-dialog').replaceChildren(el('h4', '', title), ...nodes, row);
	$('.cs-over').hidden = false;
}
const confirmBox = (title, text, label, work) => dialog(title, [el('p', '', text)], [button('Cancelar', closeDialog), button(label, () => { closeDialog(); work(); }, 'main')]);

function askRestore(copy, version) {
	const here = ConfigStore.screen(), other = Array.isArray(copy.tela) && copy.tela[0] && (Math.abs(copy.tela[0] - here[0]) > 60 || Math.abs(copy.tela[1] - here[1]) > 120);
	// Com as janelas presas à borda ou ao centro (Esc → Janelas na tela, #589), outra tela não tira nada do lugar.
	const anchored = !!globalThis.__windowPlace?.state?.on;
	const nodes = [el('p', '', `${copy.nome} · ${when(version || copy.salvo)}`)];
	const checks = ConfigStore.GROUPS.map(([id, label, hint]) => {
		const line = el('label', 'cs-check'), box = el('input');
		box.type = 'checkbox';
		box.value = id;
		box.checked = !(other && !anchored && id === 'janelas');
		line.append(box, el('span', '', label), el('small', '', hint));
		nodes.push(line);
		return box;
	});
	if (other && anchored) nodes.push(el('p', '', `Esta cópia é de uma tela ${screenText(copy.tela)}; esta tem ${screenText(here)}. As janelas se ajustam a esta tela pela borda ou pelo centro mais próximo.`));
	else if (other) nodes.push(el('p', 'warn', `Esta cópia é de uma tela ${screenText(copy.tela)}; esta tem ${screenText(here)}. As janelas podem ficar fora do lugar, por isso vêm desmarcadas.`));
	nodes.push(el('p', '', `O jogo recarrega e volta para o login (com o login lembrado, entra sozinho).${ConfigStore.device().fresh ? '' : ' As configurações de agora ficam guardadas em "Versões anteriores" deste client.'}`));
	dialog('Recuperar configurações', nodes, [button('Cancelar', closeDialog), button('Recuperar e recarregar', () => {
		const groups = checks.filter(c => c.checked).map(c => c.value);
		if (!groups.length) return;
		closeDialog();
		message('Recuperando…');
		act(() => ConfigStore.restore(copy.id, version, groups));
	}, 'main')]);
}
function showVersions(copy) {
	const lines = copy.versoes.map(v => {
		const line = el('div', 'cs-vers');
		line.append(el('span', '', when(v)), button('Recuperar', () => askRestore(copy, v)));
		return line;
	});
	dialog(`Versões anteriores: ${copy.nome}`, lines, [button('Fechar', closeDialog)]);
}
function askText(title, value, label, done) {
	const input = el('input');
	input.type = 'text';
	input.maxLength = 60;
	input.value = value;
	const ok = () => { const text = input.value.trim(); if (!text) return; closeDialog(); done(text); };
	guard(input, ok, closeDialog);
	dialog(title, [input], [button('Cancelar', closeDialog), button(label, ok, 'main')]);
	setTimeout(() => { input.focus(); input.select(); }, 0);
}
function askRename(copy) {
	askText('Renomear cópia', copy.nome || '', 'Renomear', name => act(async () => {
		// A cópia automática deste client leva o nome dele: renomeia os dois.
		if (isMine(copy)) await ConfigStore.setName(name.slice(0, 40)); else await ConfigStore.rename(copy.id, name);
		await refresh();
	}, 'Renomeada.'));
}
function askUpdate(copy) {
	confirmBox('Atualizar cópia', `Trocar o conteúdo de "${copy.nome}" pelas configurações de agora? A versão de hoje fica em "Versões anteriores".`, 'Atualizar',
		() => act(async () => { await ConfigStore.saveNamed(copy.nome, copy.id); await refresh(); }, 'Cópia atualizada.'));
}
function askDelete(copy) {
	confirmBox('Apagar cópia', isMine(copy) ? `Apagar "${copy.nome}"? É a cópia automática deste client; ela volta a ser criada em até um minuto.`
		: `Apagar "${copy.nome}"? O arquivo ainda fica um tempo na pasta client-configs/apagadas do servidor.`, 'Apagar',
		() => act(async () => { await ConfigStore.remove(copy.id); await refresh(); }, 'Cópia apagada.'));
}
function help() {
	dialog('Como funciona', [
		el('p', '', 'A posição das janelas, os atalhos, os gráficos e as preferências ficam só neste navegador. Aqui eles são copiados para o PC do servidor, pelo launcher.'),
		el('p', '', 'Este client salva a cópia dele sozinho. Use "Salvar com nome" para guardar um arranjo que você quer manter, como um para o ultrawide e outro para o notebook.'),
		el('p', '', 'Em outro PC: abra o jogo pelo endereço da rede e recupere a cópia que quiser. No launcher, ligue "Aceitar outros PCs da rede".'),
		el('p', '', 'Login, travas de item e páginas da Kafra não entram: o login fica na máquina e o resto fica salvo no servidor do jogo.'),
	], [button('Fechar', closeDialog)]);
}
/** Digitar aqui não vira atalho do jogo. */
function guard(input, enter, escape) {
	for (const type of ['keydown', 'keyup', 'keypress']) input.addEventListener(type, event => {
		event.stopPropagation();
		if (type !== 'keydown') return;
		if (event.key === 'Enter') enter?.();
		if (event.key === 'Escape') escape?.();
	});
}

// ---------------------------------------------------------------- ciclo de vida
win.open = function () {
	keepOpen = true;
	offered = false;
	if (!this.__active) this.append();
	closeDialog();
	message('');
	draw();
	refresh();
};
win.close = function () {
	keepOpen = false;
	ConfigStore.dismissFresh();
	closeDialog();
	this.remove();
};
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** A cada mapa pronto: o teleporte e o login desmontam as janelas. */
win.reopen = function () { if (keepOpen && !this.__active) { this.append(); refresh(); } };
win.init = function () {
	this._host.style.left = `${prefs.x >= 0 ? prefs.x : Math.max(0, (window.innerWidth - 600) / 2)}px`;
	this._host.style.top = `${prefs.y >= 0 ? prefs.y : Math.max(0, (window.innerHeight - 420) / 3)}px`;
	this.draggable('.cs-title');
	$('.cs-close').addEventListener('click', () => this.close());
	$('.cs-help').addEventListener('click', help);
	$('.cs-retry').addEventListener('click', refresh);
	$('.cs-zero').addEventListener('click', () => this.close());
	$('.cs-over').addEventListener('mousedown', event => { if (event.target === $('.cs-over')) closeDialog(); });
	const device = $('.cs-device'), name = $('.cs-name');
	const rename = () => {
		const text = device.value.trim();
		if (!text || text === ConfigStore.device().name) return;
		act(async () => { await ConfigStore.setName(text); await refresh(); }, 'Nome salvo.');
	};
	const save = () => {
		const text = name.value.trim();
		if (!text) { message('Digite um nome para a cópia.', 'error'); name.focus(); return; }
		const same = copies.find(c => c.tipo === 'nome' && (c.nome || '').toLowerCase() === text.toLowerCase());
		if (same) { askUpdate(same); return; }
		act(async () => { await ConfigStore.saveNamed(text); name.value = ''; await refresh(); }, `"${text}" salva.`);
	};
	guard(device, () => { rename(); device.blur(); }, () => { device.value = ConfigStore.device().name; device.blur(); });
	guard(name, save, () => name.blur());
	$('.cs-device-save').addEventListener('click', rename);
	$('.cs-save').addEventListener('click', save);
	$('.cs-now').addEventListener('click', () => act(async () => { await ConfigStore.saveNow(); await refresh(); }, 'Salvo agora.'));
	keyControl = mountHotkeyControl({
		root: root(), record: $('.cs-key'), clear: $('.cs-key-clear'), theme: 'light',
		get: hotkey.key, set: hotkey.set,
	});
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!$('.cs-over').hidden) closeDialog(); else this.close();
	return false;
};
win.onRemove = function () {
	keyControl?.cancel?.();
	if (!offered) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); }
};
// Atalho pelo hub (#570): vale em qualquer tela, como antes (também na seleção de personagem). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'config.open', label: 'Abrir as Configurações salvas', module: 'Configurações salvas', group: 'interface',
	scope: 'always', legacy: { prefs, field: 'hotkey' }, run: () => win.toggle(),
});

// ---------------------------------------------------------------- client novo (#276)
// Espera a seleção de personagem (ou o mapa); sem cópia nenhuma no servidor, começa do zero em silêncio.
async function offer() {
	if (!ConfigStore.device().fresh || !ConfigStore.available()) return;
	const ready = () => Object.values(UIManager.components).some(c => c.__active && (/^CharSelect/.test(c.name) || c.name === 'Escape'));
	while (!ready()) await new Promise(done => setTimeout(done, 500));   // espera o tempo que o jogador levar para logar
	let found;
	try { found = await ConfigStore.list(); } catch { return; }   // launcher fechado: pergunta na próxima vez
	if (!ConfigStore.device().fresh) return;
	if (!found.length) { ConfigStore.dismissFresh(); return; }
	copies = found;
	win.open();
	// No alto, longe da lista de personagens (centralizada); essa posição não é lembrada.
	offered = true;
	win._host.style.top = '12px';
	setTimeout(() => { if (win.__active) win.focus(); }, 800);
}
offer();

export default UIManager.addComponent(win);
