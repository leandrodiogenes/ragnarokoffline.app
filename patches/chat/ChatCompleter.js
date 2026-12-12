/**
 * Autocompletar de comandos na entrada do chat (#328).
 *
 * Digite "@" (comandos do servidor) ou "/" (comandos do client) e o começo do nome: a
 * lista aparece acima da entrada. Tab completa o destacado, ↑/↓ e Shift+Tab escolhem,
 * Esc fecha, clique escolhe. Enter envia o que está escrito, a não ser que você tenha
 * escolhido na lista com as setas. Os comandos que você mais usa vêm primeiro; um
 * comando que não está no catálogo entra na lista depois de usado duas vezes.
 *
 * A lista de "@" vem do ChatCommands.json que o chat.py gera do COMMANDS-CATALOG.md e dos
 * ACMD_DEF dos nossos scripts; a de "/" vem do ProcessCommand (Commands.list).
 */

const MAX_ROWS = 60;
const MAX_USAGE = 200;
const KIND = { player: ['', 0], used: ['usado', 0], client: ['client', 0], mod: ['mod', 1], gm: ['GM', 2] };

function escapeHTML(text) {
	return String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

export default class ChatCompleter {
	/**
	 * @param {object} options
	 * @param {HTMLElement} options.input - a entrada (contenteditable)
	 * @param {HTMLElement} options.anchor - onde a lista é posta (posicionado, a lista fica acima dele)
	 * @param {Array} options.commands - [{ n, a, d, k }] dos @comandos
	 * @param {Function} options.slash - () => [{ name, description, aliases }]
	 * @param {object} options.usage - { '@autoloot': 3, ... } (mutável; salvo por onUsage)
	 * @param {Function} options.onUsage - chamado depois de registrar um uso
	 */
	constructor({ input, anchor, commands, slash, usage, onUsage }) {
		this.input = input;
		this.commands = commands || [];
		this.slash = slash || (() => []);
		this.usage = usage || {};
		this.onUsage = onUsage || (() => {});
		this.rows = [];
		this.index = 0;
		this.navigated = false;
		this.token = null;

		this.box = document.createElement('div');
		this.box.className = 'cb-suggest';
		this.box.innerHTML = '<div class="sg-list"></div><div class="sg-help">Tab completa · ↑↓ escolhe · Esc fecha</div>';
		this.list = this.box.querySelector('.sg-list');
		anchor.appendChild(this.box);

		// Clique escolhe sem tirar o foco da entrada.
		this.list.addEventListener('mousedown', event => {
			event.preventDefault();
			event.stopPropagation();
			const row = event.target.closest('.sg-row');
			if (row) this.accept(Number(row.dataset.i));
		});
		this.list.addEventListener('mousemove', event => {
			const row = event.target.closest('.sg-row');
			if (row && Number(row.dataset.i) !== this.index) this.select(Number(row.dataset.i), false);
		});
		input.addEventListener('input', () => this.update());
		input.addEventListener('blur', () => this.close());
	}

	get isOpen() {
		return this.box.classList.contains('open');
	}

	/** O comando sendo digitado: "@" ou "/" no começo e o cursor ainda no primeiro nome. */
	readToken() {
		const input = this.input;
		if (input.querySelector('.item-link')) return null;
		const text = input.textContent.replace(/ /g, ' ');
		const match = /^([@/])([^\s]*)/.exec(text);
		if (!match) return null;
		// Dentro do shadow DOM o window.getSelection() não enxerga o cursor: pergunta à raiz.
		// Sem cursor conhecido, vale se não há nada escrito depois do comando.
		const rootNode = input.getRootNode();
		const selection = rootNode.getSelection ? rootNode.getSelection() : window.getSelection();
		const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
		if (range && input.contains(range.endContainer)) {
			const before = document.createRange();
			before.selectNodeContents(input);
			before.setEnd(range.endContainer, range.endOffset);
			if (before.toString().length > match[0].length) return null;
		} else if (text.length > match[0].length) {
			return null;
		}
		return { prefix: match[1], word: match[2], rest: text.slice(match[0].length) };
	}

	pool(prefix) {
		if (prefix === '/') {
			return this.slash().map(c => ({ n: c.name, a: c.aliases || [], d: c.description || '', k: 'client' }));
		}
		const known = new Set();
		for (const c of this.commands) {
			known.add(c.n);
			for (const alias of c.a || []) known.add(alias);
		}
		const learned = Object.keys(this.usage)
			.filter(key => key[0] === '@' && this.usage[key] >= 2 && !known.has(key.slice(1)))
			.map(key => ({ n: key.slice(1), a: [], d: 'Você já usou este comando', k: 'used' }));
		return this.commands.concat(learned);
	}

	matches(prefix, word) {
		const query = word.toLowerCase();
		const found = [];
		for (const c of this.pool(prefix)) {
			let score = -1;
			let alias = '';
			if (c.n.startsWith(query)) score = 0;
			else if ((alias = (c.a || []).find(a => a.startsWith(query)) || '')) score = 1;
			else if (query.length >= 2 && c.n.includes(query)) score = 2;
			if (score < 0) continue;
			found.push({ ...c, score, alias, used: this.usage[prefix + c.n] || 0 });
		}
		const rank = c => (KIND[c.k] || KIND.gm)[1];
		found.sort((x, y) => y.used - x.used || x.score - y.score || rank(x) - rank(y) || x.n.length - y.n.length || x.n.localeCompare(y.n));
		return found.slice(0, MAX_ROWS);
	}

	/** Digitação: mostra a lista enquanto o primeiro nome for um comando começado. */
	update() {
		const token = this.readToken();
		if (!token || (!token.word && !this.isOpen)) return this.close();
		this.show(token);
	}

	show(token) {
		this.token = token;
		this.rows = this.matches(token.prefix, token.word);
		if (!this.rows.length || (this.rows.length === 1 && this.rows[0].n === token.word.toLowerCase())) return this.close();
		this.index = 0;
		this.navigated = false;
		const typed = token.word.length;
		this.list.innerHTML = this.rows.map((c, i) => {
			const [label] = KIND[c.k] || KIND.gm;
			const name = c.score === 0
				? `<b>${escapeHTML(token.prefix + c.n.slice(0, typed))}</b>${escapeHTML(c.n.slice(typed))}`
				: escapeHTML(token.prefix + c.n);
			const aliases = c.alias ? `<span class="sg-alias">${escapeHTML(token.prefix + c.alias)}</span>` : '';
			const kind = label ? `<span class="sg-kind k-${c.k}">${label}</span>` : '';
			return `<div class="sg-row" data-i="${i}"><span class="sg-name">${name}</span>${aliases}<span class="sg-desc">${escapeHTML(c.d || '')}</span>${kind}</div>`;
		}).join('');
		this.box.classList.add('open');
		this.select(0, false);
	}

	select(index, navigated = true) {
		if (!this.rows.length) return;
		this.index = (index + this.rows.length) % this.rows.length;
		if (navigated) this.navigated = true;
		this.list.querySelectorAll('.sg-row.on').forEach(row => row.classList.remove('on'));
		const row = this.list.children[this.index];
		row?.classList.add('on');
		if (row) {
			const top = row.offsetTop;
			if (top < this.list.scrollTop) this.list.scrollTop = top;
			else if (top + row.offsetHeight > this.list.scrollTop + this.list.clientHeight)
				this.list.scrollTop = top + row.offsetHeight - this.list.clientHeight;
		}
	}

	move(delta) {
		this.select(this.index + delta);
	}

	close() {
		this.box.classList.remove('open');
		this.rows = [];
		this.navigated = false;
	}

	/** Troca o nome digitado pelo escolhido e põe o cursor depois do espaço. */
	accept(index = this.index) {
		const c = this.rows[index];
		const token = this.token || this.readToken();
		if (!c || !token) return this.close();
		const rest = token.rest.replace(/^\s+/, '');
		const head = `${token.prefix}${c.n} `;
		this.input.textContent = head + rest;
		const node = this.input.firstChild;
		const selection = window.getSelection();
		if (node && selection) selection.collapse(node, head.length);
		this.close();
		this.input.dispatchEvent(new Event('chat-completed'));
	}

	/** Tab: completa o destacado; sem lista aberta, abre (ou completa direto se só há um). */
	onTab(shift) {
		if (this.isOpen) {
			if (shift) this.move(-1);
			else this.accept();
			return true;
		}
		const token = this.readToken();
		if (!token) return false;
		this.show(token);
		if (this.isOpen && this.rows.length === 1) this.accept(0);
		return true;
	}

	/** Enter com a lista aberta: só escolhe se a pessoa navegou nela com as setas. */
	onEnter() {
		if (this.isOpen && this.navigated) {
			this.accept();
			return true;
		}
		this.close();
		return false;
	}

	onEscape() {
		if (!this.isOpen) return false;
		this.close();
		return true;
	}

	/** Registra o comando enviado (os mais usados vêm primeiro). */
	record(text) {
		const match = /^([@/])([a-z0-9_]+)/i.exec(text || '');
		if (!match) return;
		const key = match[1] + match[2].toLowerCase();
		this.usage[key] = (this.usage[key] || 0) + 1;
		const keys = Object.keys(this.usage);
		if (keys.length > MAX_USAGE) {
			keys.sort((x, y) => this.usage[x] - this.usage[y]);
			for (const old of keys.slice(0, keys.length - MAX_USAGE)) delete this.usage[old];
		}
		this.onUsage(this.usage);
	}
}
