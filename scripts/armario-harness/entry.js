import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import win, { armarioIcon } from 'PATCHES/armario/ArmarioWindow.js';
import { cssSlot, servidor } from './stubs/jogo.js';
win._css = cssSlot + win._css;
win.setTransport(servidor);
armarioIcon.prepare();
document.body.append(armarioIcon._host);
window.H = { win, UiTheme };
win.open();
