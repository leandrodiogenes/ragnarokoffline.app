// O menu de verdade (patches/PopupMenu.js), que também guarda as entradas em window.MENU para o teste ler.
import Menu from 'PATCHES/PopupMenu.js';
export default { ...Menu, open(x, y, itens, o) { window.MENU = itens.filter(Boolean); return Menu.open(x, y, itens, o); } };
