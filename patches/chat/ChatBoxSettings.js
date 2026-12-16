/**
 * UI/Components/ChatBoxSettings/ChatBoxSettings.js: configurações do chat
 * novo (#324), no lugar da janela de filtros do roBrowser.
 *
 * Canais, aparência e anti-spam valem para a aba escolhida (#768); tema,
 * cores dos canais e mensagens escondidas valem para o chat inteiro. Tudo
 * aplica na hora e fica salvo (Preferences
 * 'ChatV2', pelo ChatBox). O ChatBox é lido pelo UIManager para não criar
 * import circular com o ChatBox.js.
 */

import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import cssText from './ChatBoxSettings.css?raw';
import { CHANNELS, GROUPS, BY_ID } from 'UI/Components/ChatBox/ChatChannels.js';

const ChatBoxSettings = new GUIComponent('ChatBoxSettings', cssText);
ChatBoxSettings.scaleName = 'ChatBox';
ChatBoxSettings.isOpen = false;
ChatBoxSettings.activeTab = null;
// Compatibilidade: o ChatBox antigo guardava os filtros aqui.
ChatBoxSettings.tabOption = [];

const _preferences = Preferences.get('ChatV2Settings', { x: 480, y: 160 }, 1.0);
const chat = () => UIManager.getComponent('ChatBox');
const FONT_SIZES = [11, 12, 13, 14, 16, 18];

ChatBoxSettings.render = () => `
<div class="cs">
	<div class="cs-title">
		<span class="cs-diamond"></span>
		<span class="cs-heading">Configurações do chat</span>
		<span class="cs-flex"></span>
		<button class="cs-x" type="button" title="Fechar">×</button>
	</div>
	<div class="cs-scope">
		<span class="cs-scope-l">Aba</span>
		<select class="cs-tabpick" title="Trocar de aba"></select>
		<input class="cs-tabname" type="text" maxlength="24" spellcheck="false" title="Nome da aba" />
		<span class="cs-hint cs-scope-hint">Canais, aparência e anti-spam abaixo valem só para esta aba.</span>
	</div>
	<div class="cs-cols">
		<section class="cs-col cs-channels">
			<div class="cs-h"><span class="cs-dot"></span>Canais desta aba
				<span class="cs-actions">
					<button type="button" class="cs-chip" data-act="all">Todos</button>
					<button type="button" class="cs-chip" data-act="none">Nenhum</button>
				</span>
			</div>
			<div class="cs-groups"></div>
		</section>
		<section class="cs-col cs-look">
			<div class="cs-h"><span class="cs-dot"></span>Aparência desta aba</div>
			<div class="cs-box">
				<label class="cs-range">Fundo <span class="cs-val" data-val="opacity"></span>
					<input type="range" min="0" max="100" step="1" data-set="opacity" /></label>
				<label class="cs-range">Fundo quando ocioso <span class="cs-val" data-val="idleOpacity"></span>
					<input type="range" min="0" max="100" step="1" data-set="idleOpacity" /></label>
				<label class="cs-check"><input type="checkbox" data-set="idleFade" /><i></i>Esmaecer quando não estou usando</label>
				<div class="cs-label">Tamanho da letra</div>
				<div class="cs-sizes cs-font"></div>
				<label class="cs-check"><input type="checkbox" data-set="timestamps" /><i></i>Mostrar horário</label>
				<label class="cs-check"><input type="checkbox" data-set="tags" /><i></i>Mostrar tag do canal</label>
				<label class="cs-check"><input type="checkbox" data-set="serverColors" /><i></i>Usar cores enviadas pelo servidor</label>
			</div>
			<div class="cs-h"><span class="cs-dot"></span>Menos spam nesta aba</div>
			<div class="cs-box">
				<label class="cs-check"><input type="checkbox" data-set="collapseRepeats" /><i></i>Juntar mensagens repetidas (×N)</label>
				<label class="cs-check"><input type="checkbox" data-set="aggregateLoot" /><i></i>Somar loot do mesmo item</label>
			</div>
			<button type="button" class="cs-chip cs-copyall" title="Copia aparência e anti-spam desta aba para as outras (os canais de cada uma não mudam)">Usar estas opções em todas as abas</button>
		</section>
	</div>
	<div class="cs-global">
		<div class="cs-h"><span class="cs-dot"></span>Todo o chat <span class="cs-hint">(vale para todas as abas)</span></div>
		<div class="cs-gcols">
			<div class="cs-box">
				<div class="cs-label">Tema do chat <span class="cs-hint">(também em Esc › Aparência)</span></div>
				<div class="cs-sizes cs-theme"></div>
				<div class="cs-label">Cores dos canais <span class="cs-hint">(quadradinho ao lado de cada canal)</span></div>
				<button type="button" class="cs-chip cs-colors" title="Volta as cores padrão de todos os canais">Restaurar cores</button>
			</div>
			<div class="cs-box">
				<div class="cs-label">Mensagens escondidas <span class="cs-hint">(botão direito numa linha › Esconder)</span></div>
				<div class="cs-hidden"></div>
			</div>
		</div>
	</div>
	<div class="cs-foot">
		<button type="button" class="cs-btn cs-reset" title="Apaga as abas atuais e cria Geral, Conversa, Loot e Combate">Restaurar abas padrão</button>
		<span class="cs-flex"></span>
		<button type="button" class="cs-btn cs-primary cs-close">Fechar</button>
	</div>
</div>`;

ChatBoxSettings.init = function init() {
	const root = this.getRoot();
	this.draggable('.cs-title');
	root.querySelector('.cs-x').addEventListener('click', () => this.close());
	root.querySelector('.cs-close').addEventListener('click', () => this.close());
	root.querySelector('.cs-reset').addEventListener('click', () => {
		const box = chat();
		if (!box) return;
		box.restoreDefaultTabs();
		this.updateTab(box.activeTab);
	});

	const tabName = root.querySelector('.cs-tabname');
	tabName.addEventListener('change', () => {
		const box = chat();
		box?.tabStore.rename(this.activeTab, tabName.value);
		const view = box?.views.get(this.activeTab);
		const label = view?.caption?.querySelector('.cb-tname');
		if (label) label.textContent = box.tabStore.get(this.activeTab)?.name || '';
		view?.floating?.setTitle?.(box.tabStore.get(this.activeTab)?.name || '');
		box?.saveSettings();
		fillTabPicker();
	});
	tabName.addEventListener('keydown', event => {
		if (event.key === 'Enter') tabName.blur();
	});
	root.querySelector('.cs-tabpick').addEventListener('change', event => this.updateTab(Number(event.target.value)));

	root.querySelector('.cs-colors').addEventListener('click', () => {
		const box = chat();
		if (!box) return;
		box.settings.colors = {};
		box.applySettings();
		box.saveSettings();
		buildChannels();
		paintValues();
	});
	root.querySelector('.cs-copyall').addEventListener('click', () => {
		chat()?.copyLookToAll(this.activeTab);
		paintValues();
	});

	root.querySelector('.cs-actions').addEventListener('click', event => {
		const action = event.target.closest('button')?.dataset.act;
		const box = chat();
		if (!action || !box) return;
		box.setTabChannels(this.activeTab, action === 'all' ? CHANNELS.map(c => c.id) : []);
		buildChannels();
	});

	root.querySelectorAll('[data-set]').forEach(input => {
		const key = input.dataset.set;
		const apply = () => {
			const box = chat();
			if (!box || this.activeTab == null) return;
			// Só a aba escolhida (#768).
			box.setTabLook(this.activeTab, key, input.type === 'checkbox' ? input.checked : Number(input.value) / 100, {
				rows: input.type === 'checkbox'
			});
			paintValues();
		};
		input.addEventListener(input.type === 'range' ? 'input' : 'change', apply);
	});

	// Botão direito, roda do mouse e toque aqui não chegam ao mapa.
	root.querySelector('.cs').addEventListener('mousedown', event => event.stopPropagation());
	root.querySelector('.cs').addEventListener('wheel', event => event.stopPropagation());
	// Toque: interface, não chão (ver keepTouches no ChatBox.js, #333).
	this._host.setAttribute('data-ui-touch', '');
	// Tema do chat trocado no Esc › Aparência com esta janela aberta: marca a escolha certa.
	UiTheme.on(() => { if (this._host?.isConnected) paintValues(); });
};

function paintValues() {
	const root = ChatBoxSettings.getRoot();
	const box = chat();
	if (!root || !box || ChatBoxSettings.activeTab == null) return;
	const settings = box.tabSettings(ChatBoxSettings.activeTab);
	root.querySelectorAll('[data-set]').forEach(input => {
		const value = settings[input.dataset.set];
		if (input.type === 'checkbox') input.checked = !!value;
		else input.value = String(Math.round((Number(value) || 0) * 100));
	});
	root.querySelectorAll('[data-val]').forEach(span => {
		span.textContent = `${Math.round((Number(settings[span.dataset.val]) || 0) * 100)}%`;
	});
	// Tema próprio do chat (#477): a escolha mora no UiTheme, não nas configurações do chat.
	const themes = root.querySelector('.cs-theme');
	const cur = UiTheme.get().chat;
	themes.replaceChildren(
		...UiTheme.OPTIONS.chat.map(([value, label]) => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'cs-chip';
			button.classList.toggle('on', cur === value);
			button.textContent = label;
			button.addEventListener('click', () => { UiTheme.set({ chat: value }); paintValues(); });
			return button;
		})
	);
	const sizes = root.querySelector('.cs-font');
	sizes.replaceChildren(
		...FONT_SIZES.map(size => {
			const button = document.createElement('button');
			button.type = 'button';
			button.className = 'cs-chip';
			button.classList.toggle('on', Number(settings.fontSize) === size);
			button.textContent = `${size}`;
			button.style.fontSize = `${Math.min(size, 15)}px`;
			button.addEventListener('click', () => {
				chat().setTabLook(ChatBoxSettings.activeTab, 'fontSize', size);
				paintValues();
			});
			return button;
		})
	);
	const hidden = root.querySelector('.cs-hidden');
	const rules = box.settings.hidden || [];
	if (!rules.length) {
		hidden.innerHTML = '<div class="cs-empty">Nenhuma. Clique com o botão direito numa mensagem de sistema para esconder as iguais.</div>';
	} else {
		hidden.replaceChildren(
			...rules.map((rule, index) => {
				const row = document.createElement('div');
				row.className = 'cs-rule';
				const tag = document.createElement('span');
				tag.className = 'cs-rtag';
				const channel = BY_ID[rule.channel] || BY_ID.system;
				tag.textContent = channel.tag;
				tag.style.setProperty('--c', chat().channelColors(channel.id).tag);
				const text = document.createElement('span');
				text.className = 'cs-rtext';
				text.textContent = rule.sample || rule.shape;
				text.title = rule.sample || rule.shape;
				const remove = document.createElement('button');
				remove.type = 'button';
				remove.className = 'cs-rdel';
				remove.title = 'Voltar a mostrar';
				remove.textContent = '×';
				remove.addEventListener('click', () => {
					const box = chat();
					box.settings.hidden.splice(index, 1);
					box.saveSettings();
					paintValues();
				});
				row.append(tag, text, remove);
				return row;
			})
		);
	}
}

function buildChannels() {
	const root = ChatBoxSettings.getRoot();
	const box = chat();
	const tab = box?.tabStore.get(ChatBoxSettings.activeTab);
	if (!root || !tab) return;
	const groups = root.querySelector('.cs-groups');
	groups.replaceChildren(
		...GROUPS.map(group => {
			const block = document.createElement('div');
			block.className = 'cs-group';
			const title = document.createElement('div');
			title.className = 'cs-gtitle';
			const members = CHANNELS.filter(channel => channel.group === group.id);
			const allOn = members.every(channel => tab.channels.includes(channel.id));
			title.innerHTML = `<label class="cs-check"><input type="checkbox" ${allOn ? 'checked' : ''} /><i></i>${group.label}</label>`;
			title.querySelector('input').addEventListener('change', event => {
				const set = new Set(box.tabStore.get(ChatBoxSettings.activeTab).channels);
				for (const channel of members) event.target.checked ? set.add(channel.id) : set.delete(channel.id);
				box.setTabChannels(ChatBoxSettings.activeTab, [...set]);
				buildChannels();
			});
			const grid = document.createElement('div');
			grid.className = 'cs-grid';
			for (const channel of members) grid.appendChild(channelRow(channel, tab));
			block.append(title, grid);
			return block;
		})
	);
}

function channelRow(channel, tab) {
	const box = chat();
	const row = document.createElement('div');
	row.className = 'cs-ch';
	const label = document.createElement('label');
	label.className = 'cs-check';
	const input = document.createElement('input');
	input.type = 'checkbox';
	input.checked = tab.channels.includes(channel.id);
	input.addEventListener('change', () => {
		const set = new Set(box.tabStore.get(ChatBoxSettings.activeTab).channels);
		input.checked ? set.add(channel.id) : set.delete(channel.id);
		box.setTabChannels(ChatBoxSettings.activeTab, [...set]);
		buildChannels();
	});
	label.append(input, document.createElement('i'), document.createTextNode(channel.label));
	const color = document.createElement('input');
	color.type = 'color';
	color.className = 'cs-swatch';
	color.value = box.channelColors(channel.id).tag;
	color.title = `Cor de ${channel.label}`;
	color.addEventListener('input', () => {
		box.settings.colors[channel.id] = color.value;
		box.applySettings({ rows: false });
	});
	color.addEventListener('change', () => box.saveSettings());
	label.title = `Tag: ${channel.tag}`;
	row.append(label, color);
	return row;
}

function fillTabPicker() {
	const root = ChatBoxSettings.getRoot();
	const box = chat();
	if (!root || !box) return;
	const pick = root.querySelector('.cs-tabpick');
	pick.replaceChildren(
		...box.tabStore.list().map(tab => {
			const option = document.createElement('option');
			option.value = String(tab.id);
			option.textContent = tab.location === 'floating' ? `${tab.name} (destacada)` : tab.name;
			option.selected = tab.id === ChatBoxSettings.activeTab;
			return option;
		})
	);
}

/** Mostra as opções da aba `id`. */
ChatBoxSettings.updateTab = function updateTab(id) {
	const box = chat();
	const tab = box?.tabStore.get(id);
	if (!tab) return;
	this.activeTab = tab.id;
	const root = this.getRoot();
	root.querySelector('.cs-tabname').value = tab.name;
	fillTabPicker();
	buildChannels();
	paintValues();
};

ChatBoxSettings.refresh = function refresh() {
	if (this.isOpen) this.updateTab(this.activeTab);
};

ChatBoxSettings.open = function open(id) {
	this.isOpen = true;
	if (!this.__active) this.append();
	this._host.style.display = '';
	this.updateTab(id);
	// Acende as abas destacadas que estavam no fundo de ocioso: o que mudar aqui aparece na hora.
	chat()?.applySettings?.({ rows: false });
	this.focus?.();
};

ChatBoxSettings.close = function close() {
	if (!this.isOpen) return;
	savePosition();
	this.isOpen = false;
	this.activeTab = null;
	if (this._host) this._host.style.display = 'none';
};

/** O MapEngine põe a janela em todo mapa; ela só aparece se estava aberta. */
ChatBoxSettings.onAppend = function onAppend() {
	const rect = this._host.getBoundingClientRect();
	this._host.style.top = `${Math.max(0, Math.min(_preferences.y, Renderer.height - rect.height))}px`;
	this._host.style.left = `${Math.max(0, Math.min(_preferences.x, Renderer.width - rect.width))}px`;
	if (!this.isOpen) this._host.style.display = 'none';
};

ChatBoxSettings.onRemove = function onRemove() {
	savePosition();
	this.isOpen = false;
	this.activeTab = null;
};

/** Esc: fecha esta janela (o EscapeRouter chama remove() neste nome). */
ChatBoxSettings.onKeyDown = function onKeyDown(event) {
	if ((event.key === 'Escape' || event.which === 27) && this.isOpen) {
		this.close();
		event.stopImmediatePropagation();
		return false;
	}
	return true;
};

function savePosition() {
	const host = ChatBoxSettings._host;
	if (!host || host.style.display === 'none') return;
	_preferences.x = parseInt(host.style.left, 10) || 0;
	_preferences.y = parseInt(host.style.top, 10) || 0;
	_preferences.save();
}

export default UIManager.addComponent(ChatBoxSettings);
