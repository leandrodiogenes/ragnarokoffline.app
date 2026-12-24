/**
 * UI/Components/JanelaHub/JanelaHub.js — registro único das janelas do jogo que se abrem pelo nome (#1206).
 * Um NPC abre qualquer uma com `dispbottom "@@event janela <nome>";` (o Editor de NPCs escreve isso sozinho), e o Menu Esc usa a mesma abertura.
 *
 *   Janela com botão na HUD: nada a fazer, o HudButtonDock.register já basta. O nome é o do componente do ícone sem "Icon" (AlquimiaIcon → Alquimia).
 *   Janela sem botão na HUD:
 *     import JanelaHub from 'UI/Components/JanelaHub/JanelaHub.js';
 *     JanelaHub.register({ id: 'Joias', label: 'Joalheria', open: () => win.open() });   // `when`: () => bool, opcional
 *
 *   JanelaHub.list()          // [{ id, label, art }] em ordem alfabética; `art` = HTML do ícone da HUD ('' = sem ícone)
 *   JanelaHub.labelOf(id)     // nome para mostrar; null = essa janela não existe
 *   JanelaHub.open(id)        // abre ou traz para a frente; false = não existe ou não serve para este personagem
 *   JanelaHub.serverEvent(id) // ExtensionBridge: "@@event janela <id>"; avisa na tela quando não dá para abrir
 */
import UIManager from 'UI/UIManager.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';

const own = new Map();   // id -> { id, label, open, when }
const collator = new Intl.Collator('pt-BR');
const idOf = entry => String(entry.id).replace(/Icon$/, '');
const comp = name => { try { return UIManager.getComponent(name); } catch { return null; } };
const shown = c => Boolean(c?.__active && c._host?.isConnected && c._host.style.display !== 'none');
const docked = () => { try { return HudButtonDock.ordered().filter(e => e.id !== 'MenuEscIcon'); } catch { return []; } };

function artOf(entry) {
	const button = entry.icon?.getRoot?.()?.querySelector('button.ui-hudbtn, button')?.cloneNode(true);
	button?.querySelectorAll('.ui-hudname, small, i').forEach(x => x.remove());
	return button?.innerHTML.trim() || '';
}
export function register({ id, label, open: run, when = null }) { if (id && run) own.set(id, { id, label: label || id, open: run, when }); }
export function list() {
	const out = docked().map(e => ({ id: idOf(e), label: e.label, art: artOf(e) }));
	for (const w of own.values()) if (!w.when || w.when()) out.push({ id: w.id, label: w.label, art: '' });
	return out.sort((a, b) => collator.compare(a.label, b.label));
}
export const labelOf = id => own.get(id)?.label || docked().find(e => idOf(e) === id)?.label || null;
/** Abre a janela de um botão da HUD; já aberta, só vem para a frente (o clique no botão a fecharia). */
export function openEntry(entry) {
	const base = idOf(entry), win = [base, `${base}Window`].map(comp).find(shown);
	if (win) win.focus?.();
	else entry.icon?.getRoot?.()?.querySelector('button')?.click();
}
export function open(id) {
	const w = own.get(id);
	if (w) { if (w.when && !w.when()) return false; w.open(); return true; }
	const entry = docked().find(e => idOf(e) === id);
	if (!entry?.icon?.getRoot?.()) return false;
	openEntry(entry);
	return true;
}
export function serverEvent(text) {
	const id = String(text).trim();
	if (!open(id)) NotifyCenter.aviso({ title: 'Janela indisponível', text: labelOf(id) ? 'Este personagem não usa essa janela.' : 'A janela deste NPC não existe neste client.' });
}
const JanelaHub = { register, list, labelOf, open, openEntry, serverEvent };
globalThis.__janelaHub = JanelaHub;
export default JanelaHub;
