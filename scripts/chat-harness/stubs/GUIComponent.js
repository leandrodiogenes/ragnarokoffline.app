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
		const style = document.createElement('style'); style.textContent = this._css || ''; this._shadow.appendChild(style);
		const c = document.createElement('div'); c.className = 'ui-component-root'; c.innerHTML = this.render ? this.render() : ''; this._shadow.appendChild(c);
		document.body.appendChild(this._host); this.init && this.init(); this._host.remove(); this.__loaded = true;
	}
	append() { this.__active = true; if (!this.__loaded) this.prepare(); document.body.appendChild(this._host); if (this.onKeyDown && !this._kh) { this._kh = e => { if (this.onKeyDown(e) === false) e.preventDefault(); }; window.addEventListener('keydown', this._kh, true); } this.onAppend && this.onAppend(); this.focus(); }
	remove() { this.__active = false; this.onRemove && this.onRemove(); if (this._kh) { window.removeEventListener('keydown', this._kh, true); this._kh = null; } this._host && this._host.remove(); }
	focus() { if (this._host) this._host.style.zIndex = String(++zTop); }
	_fixPositionOverflow() {}
	cancelDrag() { this._stopDrag && this._stopDrag(); }
	draggable(handle) {
		const el = typeof handle === 'string' ? this._shadow.querySelector(handle) : handle;
		if (!el) return;
		el.addEventListener('mousedown', e => {
			if (e.button !== 0 || (this.canStartDrag && !this.canStartDrag(e))) return;
			const sx = e.clientX, sy = e.clientY, l = parseFloat(this._host.style.left) || 0, t = parseFloat(this._host.style.top) || 0; let moved = false;
			const mv = m => { moved = true; this._host.style.left = l + m.clientX - sx + 'px'; this._host.style.top = t + m.clientY - sy + 'px'; };
			const up = ev => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); this.onDragStop && this.onDragStop(ev, { moved, cancelled: false }); };
			this._stopDrag = up; window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
		});
	}
}
