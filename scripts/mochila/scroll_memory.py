"""Rolagem das janelas sobrevive à troca de mapa (Asa de Mosca inclusive).

Toda troca de mapa passa por UIManager.removeComponents(), que faz remove() em todas as
janelas; o host sai do DOM e o navegador zera a rolagem. Quando a janela volta (HUD no mapa
pronto, `keepOpen` das nossas janelas, Kafra reaberta), as listas estavam no topo.

  1. UIManager.removeComponents() liga GUIComponent.keepScroll enquanto desmonta;
  2. GUIComponent.remove(): com keepScroll ligado, guarda a rolagem de cada elemento rolado
     (caminho de índices a partir do contêiner + tag/classes); fora dele (X, Esc, fechar de
     verdade) esquece, e a janela reabre no topo como antes;
  3. GUIComponent.append(): devolve a rolagem guardada e a reaplica por alguns segundos
     enquanto a lista ainda chega (Mercado pede ao servidor depois do mapa, o inventário
     refaz a lista no onAppend). Para assim que o jogador mexe na janela (roda, clique,
     tecla). Elemento que estava no fim volta no fim (chat).

Validade: 2 min por padrão (o mapa volta bem antes); Kafra 10 min (o servidor fecha o
storage no warp e ela só volta quando o jogador a reabre); janelas de conteúdo avulso
(NPC, loja de NPC, ItemInfo) não lembram. Tabela: GUIComponent.scrollMemory.
Idempotente (guardas próprios); falha alto se uma âncora mudar.
"""
import sys


def _insert(source, anchor, text, guard, where, before=False):
    if guard in source:
        return source
    if source.count(anchor) != 1:
        sys.exit(f"scroll_memory: anchor not unique in {where}: {anchor!r}")
    return source.replace(anchor, (text + anchor) if before else (anchor + text), 1)


STATIC = (
    "\n"
    "\t/** Mochila: > 0 enquanto UIManager.removeComponents() desmonta (troca de mapa). */\n"
    "\tstatic keepScroll = 0;\n"
    "\n"
    "\t/** Mochila: por quanto tempo (ms) a rolagem guardada vale, por nome; 0 não guarda. */\n"
    "\tstatic scrollMemory = {\n"
    "\t\tdefault: 2 * 60 * 1000,\n"
    "\t\tStorage: 10 * 60 * 1000,\n"
    "\t\tNpcBox: 0,\n"
    "\t\tNpcMenu: 0,\n"
    "\t\tNpcStore: 0,\n"
    "\t\tItemInfo: 0\n"
    "\t};\n"
)

METHODS = r"""	// ─── Mochila: scroll memory ────────────────────────────

	/**
	 * Where a scrolled element sits, so the same element is found again after
	 * the window comes back (lists may have been rebuilt meanwhile).
	 */
	_scrollPlace(el) {
		const place = { tag: el.tagName, cls: el.getAttribute('class') || '', path: null };
		if (el === this._host) return place;
		if (!this._container || !this._container.contains(el)) return null;
		const path = [];
		for (let node = el; node !== this._container; node = node.parentElement) {
			const parent = node.parentElement;
			if (!parent) return null;
			path.unshift(Array.prototype.indexOf.call(parent.children, node));
		}
		place.path = path;
		return place;
	}

	_scrollFind(place) {
		if (!place.path) return this._host;
		let el = this._container;
		for (let i = 0; el && i < place.path.length; ++i) el = el.children[place.path[i]];
		if (el && el.tagName === place.tag) return el;
		const classes = place.cls.split(/\s+/).filter(Boolean);
		if (!classes.length || !this._container) return null;
		const found = this._container.querySelectorAll(place.tag.toLowerCase() + classes.map(c => '.' + CSS.escape(c)).join(''));
		return found.length === 1 ? found[0] : null;
	}

	/**
	 * Called by remove() while the window is still in the DOM. Only a map change
	 * (UIManager.removeComponents) keeps the scroll; a real close forgets it.
	 */
	_rememberScroll() {
		this._stopScrollRestore();
		this.__savedScroll = null;
		if (!GUIComponent.keepScroll || !this._host) return;
		const own = this.scrollMemory;
		const table = GUIComponent.scrollMemory;
		const ttl = own ?? table[this.name] ?? table.default;
		if (!ttl) return;
		const list = [];
		// Only elements that can scroll (overflow not visible), and never inside
		// content-visibility auto/hidden: reading scrollTop of every element there
		// forces one layout per element (Atlas with a map detail open: 1.9 s frozen
		// on every warp, #715). Same walk as ThemeScroll collect (#703).
		const nodes = [this._host];
		const stack = this._container ? [this._container] : [];
		while (stack.length) {
			const el = stack.pop();
			const cs = getComputedStyle(el);
			if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') nodes.push(el);
			if (cs.contentVisibility === 'auto' || cs.contentVisibility === 'hidden') continue;
			for (let c = el.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
		}
		for (const el of nodes) {
			const top = el.scrollTop;
			const left = el.scrollLeft;
			if (top <= 0 && left <= 0) continue;
			const place = this._scrollPlace(el);
			if (!place) continue;
			place.top = top;
			place.left = left;
			place.bottom = top > 0 && top + el.clientHeight >= el.scrollHeight - 2;
			list.push(place);
		}
		if (list.length) this.__savedScroll = { at: Date.now(), ttl, list };
	}

	/**
	 * Called at the end of append(). Applies the kept scroll now and again while
	 * the content arrives, until the player touches the window or time runs out.
	 */
	_restoreScroll() {
		const saved = this.__savedScroll;
		this.__savedScroll = null;
		this._stopScrollRestore();
		if (!saved || !this._host || Date.now() - saved.at > saved.ttl) return;
		const host = this._host;
		// No requestAnimationFrame: it stops while the game window is in the
		// background, which is when the bot uses the Fly Wing.
		const apply = () => {
			for (const place of saved.list) {
				const el = this._scrollFind(place);
				if (!el) continue;
				const top = place.bottom ? el.scrollHeight - el.clientHeight : place.top;
				if (Math.abs(el.scrollTop - top) > 1) el.scrollTop = top;
				if (Math.abs(el.scrollLeft - place.left) > 1) el.scrollLeft = place.left;
			}
		};
		const observer = new MutationObserver(apply);
		observer.observe(this._shadow || host, {
			childList: true,
			subtree: true,
			characterData: true,
			attributes: true,
			attributeFilter: ['style', 'class']
		});
		const timers = [50, 250, 800, 1600, 3000, 5000, 8000].map(ms => setTimeout(apply, ms));
		const stop = () => this._stopScrollRestore();
		const events = ['wheel', 'mousedown', 'pointerdown', 'touchstart', 'keydown'];
		events.forEach(type => host.addEventListener(type, stop, true));
		const expire = setTimeout(stop, 10000);
		this.__scrollRestore = () => {
			observer.disconnect();
			timers.forEach(clearTimeout);
			clearTimeout(expire);
			events.forEach(type => host.removeEventListener(type, stop, true));
		};
		apply();
	}

	_stopScrollRestore() {
		const stop = this.__scrollRestore;
		this.__scrollRestore = null;
		if (stop) stop();
	}

"""

REMOVE_GUARD = "UIManager keeps window scroll"
REMOVE_ANCHOR = (
    "\t\tconst keys = Object.keys(this.components);\n"
    "\t\tconst count = keys.length;\n"
    "\n"
    "\t\tfor (let i = 0; i < count; ++i) {\n"
    "\t\t\tthis.components[keys[i]]?.remove();\n"
    "\t\t}\n"
)
REMOVE_NEW = (
    "\t\tconst keys = Object.keys(this.components);\n"
    "\t\tconst count = keys.length;\n"
    "\n"
    "\t\t// Mochila: UIManager keeps window scroll across a map change (Fly Wing too)\n"
    "\t\tGUIComponent.keepScroll++;\n"
    "\t\ttry {\n"
    "\t\t\tfor (let i = 0; i < count; ++i) {\n"
    "\t\t\t\tthis.components[keys[i]]?.remove();\n"
    "\t\t\t}\n"
    "\t\t} finally {\n"
    "\t\t\tGUIComponent.keepScroll--;\n"
    "\t\t}\n"
)


def _write(path, text, raw):
    # mantém o fim de linha do arquivo (o checkout do vendor no Windows vem em CRLF)
    path.write_text(text, encoding="utf-8", newline="\r\n" if b"\r\n" in raw else "\n")


def apply(root, rb):
    path = rb / "src/UI/GUIComponent.js"
    raw = path.read_bytes()
    s = path.read_text(encoding="utf-8")
    s = _insert(s, "\tstatic MouseMode = MouseMode;\n", STATIC, "static keepScroll = 0;", "GUIComponent.js (static)")
    s = _insert(s, "\t// ─── Lifecycle: remove ", METHODS, "_rememberScroll() {",
                "GUIComponent.js (methods)", before=True)
    s = _insert(s, "\t\t// Fix position overflow\n\t\tthis._fixPositionOverflow();\n",
                "\n\t\t// Mochila: scroll kept by a map change\n\t\tthis._restoreScroll();\n",
                "this._restoreScroll();", "GUIComponent.js (append)")
    s = _insert(s, "\t\t\t// Hook\n\t\t\tif (this.onRemove) {\n",
                "\t\t\t// Mochila: a map change keeps the scroll, a real close forgets it\n"
                "\t\t\tthis._rememberScroll();\n\n",
                "this._rememberScroll();", "GUIComponent.js (remove)", before=True)
    _write(path, s, raw)

    path = rb / "src/UI/UIManager.js"
    raw = path.read_bytes()
    s = path.read_text(encoding="utf-8")
    if REMOVE_GUARD not in s:
        if s.count(REMOVE_ANCHOR) != 1:
            sys.exit(f"scroll_memory: anchor not unique in UIManager.js (removeComponents): {REMOVE_ANCHOR!r}")
        s = s.replace(REMOVE_ANCHOR, REMOVE_NEW, 1)
    _write(path, s, raw)

    print("installed scroll memory (janelas guardam a rolagem na troca de mapa)")
