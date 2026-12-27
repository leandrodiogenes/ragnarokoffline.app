import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import KIT from 'PATCHES/theme/UiKit.css?raw';
import Mouse from './Mouse.js';
let zTop = 50;
export default class GUIComponent {
	static MouseMode = { CROSS: 0, STOP: 1, FREEZE: 2 };
	static scrollMemory = {};
	constructor(name, css) { this.name = name; this._css = css; this.magnet = {}; this.__active = false; this.__loaded = false; }
	get scale() { return parseFloat(this._host?.style.scale) || 1; }
	getRoot() { return this._shadow; }
	prepare() {
		if (this.__loaded) return;
		this._host = document.createElement('div'); this._host.id = this.name; this._host.style.position = 'absolute'; this._host.style.zIndex = '50';
		this._shadow = this._host.attachShadow({ mode: 'open' });
		const style = document.createElement('style'); style.textContent = KIT + (this._css || ''); this._shadow.appendChild(style);
		const c = document.createElement('div'); c.className = 'ui-component-root'; c.innerHTML = this.render ? this.render() : ''; this._shadow.appendChild(c); UiTheme.searchAll(c);
		document.body.appendChild(this._host); this.init && this.init(); this._host.remove(); this.__loaded = true;
	}
	append() { this.__active = true; if (!this.__loaded) this.prepare(); document.body.appendChild(this._host); if (this.onKeyDown && !this._kh) { this._kh = e => { if (this.onKeyDown(e) === false) e.preventDefault(); }; window.addEventListener('keydown', this._kh, true); } this.onAppend && this.onAppend(); this.focus(); }
	remove() { this.__active = false; this.onRemove && this.onRemove(); if (this._kh) { window.removeEventListener('keydown', this._kh, true); this._kh = null; } this._host && this._host.remove(); }
	focus() { if (this._host) this._host.style.zIndex = String(++zTop); }
	_fixPositionOverflow() {}
	cancelDrag() { this._stopDrag && this._stopDrag(); }
	// Como o GUIComponent.draggable do jogo: lê Mouse.screen num laço de quadros (quem o
	// atualiza é o mousemove/touchmove na janela) e só para no mouseup/touchend da janela.
	draggable(handle) {
		const el = typeof handle === 'string' ? this._shadow.querySelector(handle) : handle;
		if (!el) return;
		const host = () => this._host;
		const onStart = e => {
			if (this.canStartDrag && !this.canStartDrag(e)) return;
			this.cancelDrag();
			if (e.type === 'touchstart') { Mouse.screen.x = e.touches[0].pageX; Mouse.screen.y = e.touches[0].pageY; }
			else if (e.which !== 1) return;
			const x = host().offsetLeft - Mouse.screen.x, y = host().offsetTop - Mouse.screen.y;
			const sx = Mouse.screen.x, sy = Mouse.screen.y; let lx = sx, ly = sy, moved = false, raf;
			const end = (ev, cancelled = false) => {
				if (!(ev.type === 'touchend' || ev.which === 1 || ev.isTrigger)) return;
				cancelAnimationFrame(raf); window.removeEventListener('mouseup', end); window.removeEventListener('touchend', end);
				this._stopDrag = null; window.__dragging = false;
				this.onDragStop && this.onDragStop(ev, { moved, cancelled });
			};
			this._stopDrag = () => end({ isTrigger: true }, true);
			window.addEventListener('mouseup', end); window.addEventListener('touchend', end);
			window.__dragging = true;
			const loop = () => {
				const mx = Mouse.screen.x, my = Mouse.screen.y;
				if ((mx !== lx || my !== ly) && (moved || Math.hypot(mx - sx, my - sy) >= (this.dragThreshold || 0))) {
					moved = true; lx = mx; ly = my;
					host().style.left = mx + x + 'px'; host().style.top = my + y + 'px';
				}
				raf = requestAnimationFrame(loop);
			};
			raf = requestAnimationFrame(loop);
		};
		el.addEventListener('mousedown', onStart);
		el.addEventListener('touchstart', onStart);
	}
}
