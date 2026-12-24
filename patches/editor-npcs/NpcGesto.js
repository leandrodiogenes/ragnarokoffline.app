/**
 * NpcGesto — escolher um gesto de NPC (#1213): animação, quanto dura, emote e balão, numa linha só.
 *   row(chave, gesto, { talk, text, poses })   // HTML da linha; `talk`: vale "enquanto conversa"; `text`: false tira o balão (a fala já está na caixa)
 *   readInput(el, gesto) -> true               // um campo da linha mudou (el.dataset.g = "<chave>|<campo>"); escreve no gesto
 *   posesOf(npc) -> Promise<[[número, nome]]>  // as animações que o desenho tem; walks(npc) -> Promise<0 não anda | 1 desliza: andando é igual a parado | 2 anda>
 *   HEAD, CSS
 */
import { loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { sourceOf } from './NpcDesenho.js';
import { moves } from './NpcSprite.js';

const PEOPLE = [[2, 'Sentado'], [3, 'Pegando item'], [4, 'Em guarda'], [12, 'Conjurando'], [5, 'Atacando 1'], [10, 'Atacando 2'], [11, 'Atacando 3'], [6, 'Levando um golpe'], [8, 'Caído']];
const BEAST = { 2: 'Atacando', 3: 'Levando um golpe', 4: 'Caindo' };
const SECS = [[0, 'Uma vez'], [2, 'Por 2 s'], [3, 'Por 3 s'], [5, 'Por 5 s'], [10, 'Por 10 s'], [20, 'Por 20 s'], [60, 'Por 1 min']];
export const EMOTES = [[18, 'Sorriso'], [3, 'Coração'], [0, 'Exclamação !'], [1, 'Interrogação ?'], [2, 'Nota musical'], [5, 'Ideia'], [8, 'Dinheiro $'], [9, 'Pensando…'], [15, 'Obrigado'], [17, 'Desculpa'], [21, 'Joinha'], [33, 'OK'], [29, 'Risada'], [28, 'Choro'], [7, 'Raiva'], [6, 'Irritado'],
	[4, 'Gota de suor'], [45, 'Sono'], [46, 'Parabéns'], [40, 'Vergonha'], [41, 'Carinho'], [56, 'Blá-blá-blá'], [57, 'Desânimo'], [30, 'Beijo'], [44, 'Vem cá'], [26, 'Ajuda!'], [52, 'Faísca'], [55, 'Cantarolando']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const select = (attr, list, now) => `<span class="ui-select"><select ${attr}>${list.map(([v, t]) => `<option value="${v}"${String(v) === String(now) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></span>`;

export const CSS = `
.ng{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.95fr) minmax(0,.95fr) minmax(0,1.5fr);gap:6px;align-items:center;min-width:0;flex:1}.ng.no-t{grid-template-columns:1fr 1fr 1fr}
.ng .ui-select,.ng select,.ng .ui-input{width:100%;min-width:0;box-sizing:border-box}
.ng-h{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
`;
export const HEAD = '<div class="ng ng-h"><span>Animação</span><span>Quanto dura</span><span>Emote</span><span>Balão de fala</span></div>';
export function row(key, g, { talk = false, text = true, poses = [] } = {}) {
	const list = [[-1, 'Nenhuma'], [0, 'Parado'], ...poses], secs = [...SECS, ...(talk ? [[99, 'Enquanto conversa']] : [])];
	if (g.pose >= 0 && !list.some(p => p[0] === g.pose)) list.push([g.pose, `Animação ${g.pose} (não tem neste desenho)`]);
	if (!secs.some(s => s[0] === g.secs)) secs.push([g.secs, `Por ${g.secs} s`]);
	const faces = [[-1, 'Nenhum'], ...EMOTES];
	if (!faces.some(e => e[0] === g.emote)) faces.push([g.emote, `Emote ${g.emote}`]);
	return `<div class="ng${text ? '' : ' no-t'}">${select(`data-g="${key}|pose"`, list, g.pose)}${select(`data-g="${key}|secs"${g.pose < 0 ? ' disabled' : ''}`, secs, g.secs)}${select(`data-g="${key}|emote"`, faces, g.emote)}${text ? `<input class="ui-input" data-g="${key}|text" maxlength="110" placeholder="Nada" value="${esc(g.text)}">` : ''}</div>`;
}
export function readInput(el, g) {
	const field = el.dataset.g?.split('|')[1];
	if (!field) return false;
	g[field] = field === 'text' ? el.value : Number(el.value);
	return true;
}

/** Animações que existem no desenho, fora Parado e Andando. */
export async function posesOf(n) {
	if (!n) return [];
	if (n.look) return PEOPLE;
	const mob = n.sprite ? await loadMob(n.sprite).catch(() => null) : null, kind = sourceOf(n), out = [];
	if (!mob) return out;
	const drawn = a => (mob.act.actions[a * 8]?.animations || []).some(f => (f.layers || []).some(l => l.index >= 0));
	for (let a = 2; a * 8 < mob.act.actions.length && a <= 30; a++) if (drawn(a)) out.push([a, (kind !== 'npc' && kind !== 'own' && BEAST[a]) || `Animação ${a}`]);
	return out;
}
export async function walks(n) {
	if (!n) return 0;
	if (n.look) return 2;
	const mob = n.sprite ? await loadMob(n.sprite).catch(() => null) : null;
	if (!mob) return 0;
	return moves(mob).walks ? 2 : (mob.act.actions[8]?.animations || []).some(f => (f.layers || []).some(l => l.index >= 0)) ? 1 : 0;
}
