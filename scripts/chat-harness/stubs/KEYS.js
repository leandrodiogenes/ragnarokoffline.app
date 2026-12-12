const KEYS = { ENTER: 13, ESCAPE: 27, UP: 38, DOWN: 40, LEFT: 37, RIGHT: 39, BACKSPACE: 8, DELETE: 46, HOME: 36, END: 35, F1: 112, F10: 121, F11: 122, F12: 123, F24: 135, A: 65, C: 67, F: 70, V: 86, X: 88, Y: 89, Z: 90, ALT: false, SHIFT: false, CTRL: false, INSERT: false,
	getDeepActiveElement() { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; } };
export default KEYS;
