/**
 * NpcSom — os sons do desenho de um NPC, para escolher quais ele não faz (#1255).
 *   await soundsOf(npc, poses) -> [{ name, label, when }]   // `name`: como o .act guarda (latin1), é ele que vai no campo `v` do NPC
 *   list(sons, vida) -> HTML das linhas; toggle(vida, sons, i, calar); hear(sons[i]) -> Promise<tocou?>; stop()
 * vida.mute = todos calados, inclusive os que o desenho ganhar depois; vida.quiet = os nomes calados um a um.
 * "atk" não é som de arquivo: é o golpe da arma, que NPC não tem.
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import { loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import SoundKit from 'UI/Components/SoundKit/SoundKit.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const body = n => new Promise(done => { try { Client.loadFile(`${DB.getBodyPath(n.sprite, n.look.sex)}.act`, act => done(act || null), () => done(null)); } catch { done(null); } });

export async function soundsOf(n, poses = []) {
	const act = !n ? null : n.look ? await body(n) : n.sprite ? (await loadMob(n.sprite).catch(() => null))?.act : null, found = new Map();
	for (const [i, action] of (act?.actions || []).entries()) for (const f of action.animations || []) {
		const name = f.sound >= 0 ? act.sounds?.[f.sound] : '', pose = Math.floor(i / 8);
		if (!name || name === 'atk') continue;
		if (!found.has(name)) found.set(name, new Set());
		found.get(name).add(pose === 0 ? 'Parado' : pose === 1 ? 'Andando' : poses.find(p => p[0] === pose)?.[1] || (n.look && SpriteFile.HUMAN[pose]) || `Animação ${pose}`);
	}
	return [...found].map(([name, when]) => ({ name, label: SpriteFile.soundName(name), when: [...when].join(', ') }));
}

export const CSS = `
.nv-s{display:grid;grid-template-columns:30px minmax(0,1fr) minmax(0,1.2fr) auto;gap:8px;align-items:center;min-height:36px;padding:0 8px 0 4px}
.nv-s b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;
export const list = (sounds, l) => sounds.map((s, i) => `<div class="nv-s"><button class="ui-iconbtn" data-hear="${i}" title="Ouvir">▶</button><b title="${esc(s.label)}">${esc(s.label)}</b><span class="hint ne-sum" title="${esc(s.when)}">${esc(s.when)}</span><label class="ui-switch"><input type="checkbox" data-hush="${i}"${l.mute || l.quiet.includes(s.name) ? ' checked' : ''}><i></i>Calar</label></div>`).join('');
/** Soltar um com todos calados deixa os outros calados. Nome que não é deste desenho sai da lista. */
export function toggle(l, sounds, i, off) {
	const now = new Set(sounds.map(s => s.name).filter(name => l.mute || l.quiet.includes(name)));
	if (off) now.add(sounds[i].name); else now.delete(sounds[i].name);
	l.mute = false;
	l.quiet = [...now];
}
export const hear = s => SoundKit.game(s.name).then(sound => { SoundKit.play(sound, { solo: true }); return true; }, () => false);
export const stop = SoundKit.stop;
