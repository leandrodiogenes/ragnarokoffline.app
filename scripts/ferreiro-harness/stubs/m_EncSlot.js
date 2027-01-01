/** ItemSlot, ItemTile e itemName da página do Encantador: os ícones e nomes da prévia. */
import { nomeE, picE } from './encantador.js';
const img = id => { const i = document.createElement('img'); i.className = 'is-img'; i.width = i.height = 24; i.style.imageRendering = 'pixelated'; i.src = picE(id) || ''; return i; };
export const itemName = it => nomeE(it.ITID) || `Item #${it.ITID}`;
export default { SIZE: 48, STEP: 52, fill(el, it) { el.replaceChildren(img(it.ITID)); el.title = itemName(it); return el; }, create(it) { const el = document.createElement('span'); el.style.cssText = 'position:relative;width:48px;height:48px;display:grid;place-items:center;border-radius:7px;border:1px solid var(--ui-slot-line);background:var(--ui-slot-bg)'; el.append(img(it.ITID)); el.insertAdjacentHTML('beforeend', `<i style="position:absolute;left:2px;top:0;font:700 10px/12px Arial;color:var(--ui-gold)">+${it.RefiningLevel}</i>`); return el; } };
