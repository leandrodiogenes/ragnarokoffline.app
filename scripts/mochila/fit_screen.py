"""Janela redimensionável maior que a tela encolhe até caber (#348).

Quem redimensiona uma janela no monitor grande e depois joga num Full HD ficava com a janela
maior que a tela: o ClampToViewport só move (topo/esquerda em 0) e a pega de redimensionar
ficava fora da tela, sem como diminuir.

Agora, ao abrir uma janela arrastável (GUIComponent._fixPositionOverflow, fim do append) e a
cada mudança de tamanho da tela (UIManager.fixResizeOverflow, só janelas arrastáveis), se ela
passa da tela:
  - largura: diminui a largura em px do host (ou, sem ela, do maior elemento com largura em px);
  - altura: diminui o maior elemento com altura em px dentro da janela (o corpo/lista que o
    redimensionar controla), sem passar de um mínimo;
e depois o ClampToViewport a põe dentro da tela como antes. O tamanho salvo pela janela não é
tocado: de volta ao monitor grande, ela abre no tamanho de antes. A escala da janela (UIScale,
CSS `scale`) é levada em conta. Janela sem tamanho em px (só conteúdo) fica como está.
Idempotente (guarda "fit-screen"); falha alto se uma âncora mudar.
"""
import sys

GUARD = "fit-screen"

FIT = r"""
/**
 * fit-screen (#348): a draggable window bigger than the screen shrinks to fit. Width comes off
 * the host's px width (else the widest px-width element), height off the tallest px-height
 * element inside it (the body the resize grip drives). Only inline px sizes are touched, so a
 * window sized by its content alone is left as it is; the window's saved size is not changed.
 */
const FIT_MIN_W = 220;
const FIT_MIN_H = 80;
function fitPx(node, prop) {
	const v = node.style?.[prop];
	return typeof v === 'string' && /^\d+(\.\d+)?px$/.test(v) ? parseFloat(v) : 0;
}
export function fitToViewport(el, WIDTH, HEIGHT) {
	if (!el || !el.isConnected || getComputedStyle(el).display === 'none') return;
	let rect = el.getBoundingClientRect();
	if (rect.width <= WIDTH + 1 && rect.height <= HEIGHT + 1) return;
	const scale = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1;
	const nodes = [el, ...(el.shadowRoot ? el.shadowRoot.querySelectorAll('*') : []), ...el.querySelectorAll('*')];
	if (rect.width > WIDTH + 1) {
		const over = (rect.width - WIDTH) / scale;
		let best = fitPx(el, 'width') ? el : null;
		if (!best) {
			for (const n of nodes) if (fitPx(n, 'width') && (!best || n.offsetWidth > best.offsetWidth)) best = n;
		}
		if (best) best.style.width = `${Math.max(FIT_MIN_W, Math.floor(fitPx(best, 'width') - over))}px`;
		rect = el.getBoundingClientRect();
	}
	if (rect.height > HEIGHT + 1) {
		const over = (rect.height - HEIGHT) / scale;
		let best = null;
		for (const n of nodes) {
			const h = fitPx(n, 'height');
			if (h - over >= FIT_MIN_H && (!best || h > fitPx(best, 'height'))) best = n;
		}
		if (best) best.style.height = `${Math.floor(fitPx(best, 'height') - over)}px`;
	}
}
"""

FIX_OLD = (
    "\t\tif (!this._host || !this._isDraggable) return;\n"
    "\t\tconst WIDTH = getRenderer()?.width ?? window.innerWidth;\n"
    "\t\tconst HEIGHT = getRenderer()?.height ?? window.innerHeight;\n"
)
FIX_NEW = FIX_OLD + "\t\tfitToViewport(this._host, WIDTH, HEIGHT); // fit-screen (#348)\n"

RES_OLD = (
    "\t\t\tif (!el) continue;\n"
    "\t\t\tClampToViewport(el, WIDTH, HEIGHT, component.magnet);\n"
)
RES_NEW = (
    "\t\t\tif (!el) continue;\n"
    "\t\t\tif (component._isDraggable) fitToViewport(el, WIDTH, HEIGHT); // fit-screen (#348)\n"
    "\t\t\tClampToViewport(el, WIDTH, HEIGHT, component.magnet);\n"
)


def _write(path, text, raw):
    path.write_text(text, encoding="utf-8", newline="\r\n" if b"\r\n" in raw else "\n")


def _patch(path, edits):
    raw = path.read_bytes()
    s = raw.decode("utf-8").replace("\r\n", "\n")
    if GUARD in s:
        return
    for old, new in edits:
        if s.count(old) != 1:
            sys.exit(f"fit_screen: anchor not unique in {path.name}: {old[:60]!r}")
        s = s.replace(old, new, 1)
    _write(path, s, raw)


def _import_fit(s, path):
    import re
    m = re.search(r"^import ClampToViewport from '([^']+)';\n", s, re.M)
    if not m:
        sys.exit(f"fit_screen: no ClampToViewport import in {path.name}")
    return s.replace(m.group(0), m.group(0) + f"import {{ fitToViewport }} from '{m.group(1)}';\n", 1)


def apply(root, rb):
    ui = rb / "src/UI"
    clamp = ui / "ClampToViewport.js"
    raw = clamp.read_bytes()
    s = raw.decode("utf-8").replace("\r\n", "\n")
    if GUARD not in s:
        _write(clamp, s.rstrip("\n") + "\n" + FIT, raw)

    for name, old, new in (("GUIComponent.js", FIX_OLD, FIX_NEW), ("UIManager.js", RES_OLD, RES_NEW)):
        path = ui / name
        raw = path.read_bytes()
        s = raw.decode("utf-8").replace("\r\n", "\n")
        if GUARD in s:
            continue
        if s.count(old) != 1:
            sys.exit(f"fit_screen: anchor not unique in {name}: {old[:60]!r}")
        s = _import_fit(s.replace(old, new, 1), path)
        _write(path, s, raw)
    print("windows bigger than the screen shrink to fit (#348)")
