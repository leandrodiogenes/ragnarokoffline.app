/**
 * UI/Components/NomesWindow/NomesWindow.js — Esc → Nomes dos personagens (#1611).
 *
 * Escolhe quando o nome dos players aparece no mapa e o que ele mostra. Vale na hora. Guardado por conta no banco (@cdata, espaço "nomes"),
 * com o localStorage como cópia local. O desenho é do Renderer/Entity/NomePlayer.js. Instalado por scripts/mochila/nomes.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import PACKETVER from 'Network/PacketVerManager.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import { nomePlayer, texto, PADRAO, CORES } from 'Renderer/Entity/NomePlayer.js';
import { aoMudar, grupoEstado, jobName, lugarDe, MODOS } from 'UI/Components/GrupoWidget/GrupoWidget.js';

const guardado = Preferences.get('NomesPlayers', { v: { ...PADRAO } }, 1.0);
nomePlayer.cfg = { ...PADRAO, ...(guardado.v || {}) };
nomePlayer.classe = jobName;
nomePlayer.eu = () => Session.Entity;
nomePlayer.ask = entity => {
	entity.display.load = entity.display.TYPE.LOADING;
	const pkt = PACKETVER.value >= 20180307 ? new PACKET.CZ.REQNAME2() : new PACKET.CZ.REQNAME();
	pkt.AID = entity.GID;
	Network.sendPacket(pkt);
};
const PARTES = [
	['Todo player', [['nivel', 'Nível', 'De base'], ['nome', 'Nome', ''], ['classe', 'Classe', ''], ['party', 'Grupo (party)', 'O nome da party'], ['guilda', 'Guilda e cargo', 'Ou o clã'], ['titulo', 'Título', 'O das conquistas'], ['emblema', 'Emblema', 'Da guilda ou do clã']]],
	['Só os seus personagens', [['job', 'Nível de classe', 'Ao lado do nível: 274/60'], ['vida', 'HP e SP', 'Em porcentagem'], ['faz', 'O que está fazendo', 'Caçando, descansando, seguindo…'], ['humor', 'Humor', 'De quem está no lounge']]],
];
const ROTULOS = { nao: 'Igual', verde: 'Verde', ciano: 'Ciano', laranja: 'Laranja', lilas: 'Lilás' };
const CHAVES = Object.keys(PADRAO).filter(k => typeof PADRAO[k] === 'boolean');
ClientData.bind('nomes', {
	owner: () => Number(Session.AID) || 0,
	read: () => ({ quem: nomePlayer.cfg.quem, cor: nomePlayer.cfg.cor, ...Object.fromEntries(CHAVES.map(k => [k, nomePlayer.cfg[k] ? '1' : '0'])) }),
	apply(d) {
		const v = { ...nomePlayer.cfg };
		for (const k of CHAVES) if (d[k] !== undefined) v[k] = d[k] === '1';
		if (d.quem === 'todos' || d.quem === 'meus') v.quem = d.quem;
		if (d.cor in CORES) v.cor = d.cor;
		usa(v, false);
	},
});
function usa(v, grava = true) {
	nomePlayer.cfg = v;
	nomePlayer.versao++;
	guardado.v = v;
	guardado.save?.();
	if (grava) ClientData.touch('nomes');
	if (win.__active) desenha();
}

/** O estado do Grupo traz o que só se sabe dos seus: nível de classe, vida, o que fazem e o humor. */
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0);
function dosMeus() {
	const s = grupoEstado(), v = new Map();
	const poe = (gid, d) => { if (gid) v.set(Number(gid), { ...d, chave: `${d.nv}/${d.nj}/${d.hp}/${d.sp}/${d.faz}/${d.humor}` }); };
	for (const m of [...(s?.g || []), ...(Array.isArray(s?.v) ? [s.v] : [])]) {
		const l = m[0] === s.me ? 0 : lugarDe(m);
		poe(m[26], { nv: m[3], nj: m[4], hp: pct(m[5], m[6]), sp: pct(m[7], m[8]), grupo: m !== s.v && m[0] !== s.me, faz: m[0] === s.me ? '' : m[11] ? 'caído' : ['', 'descansando', 'em missão', 'esperando'][l] || m[13] || (MODOS[m[12]]?.[0] || '').toLowerCase(), humor: m[27] || '' });
	}
	for (const m of s?.mr || []) if (m[1]) poe(m[1], { nv: m[5], nj: 0, hp: -1, sp: -1, faz: (s.mm || []).find(x => x[0] === m[0])?.[23] ? 'em missão' : 'no lounge', humor: m[7] || '' });
	nomePlayer.meus = v;
}
aoMudar(dosMeus);

const CSS = `
:host{width:400px;--ui-mod:#7d8fb8}
.nw-title{touch-action:none}
.nw-mostra{position:relative;height:92px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:var(--ui-r-md);background:var(--ui-well);border:1px solid var(--ui-line);
	font:12px Arial,sans-serif;color:#fff;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000;overflow:hidden;white-space:nowrap} /* tema:amostra */
.nw-mostra .nw-dele{margin-top:8px}
.nw-cor{padding:4px 12px 12px}
.nw-cor .ui-seg{display:flex}
.nw-cor button{flex:1;padding:0 4px}
.nw-g{display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;padding:4px 12px 12px}
.nw-g .ui-switch{min-width:0}
.nw-pe{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
`;
const win = new GUIComponent('NomesWindow', CSS);
const chave = ([k, t, d]) => `<label class="ui-switch" title="${d || t}"><input type="checkbox" data-k="${k}"><i></i>${t}</label>`;
win.render = () => `<div id="NomesWindow" class="ui-win">
	<div class="ui-win-title nw-title"><span class="ui-title-text">Nomes dos personagens</span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="nw-mostra"><span></span><span></span><span class="nw-dele"></span></div>
		<div class="ui-card"><h3 class="ui-sec">Quando aparece</h3>
			<div class="ui-row"><div class="lab">Sempre na tela<small>Desligado: só com o mouse em cima</small></div><label class="ui-switch"><input type="checkbox" data-k="sempre"><i></i></label></div>
			<div class="ui-row"><div class="lab">De quem</div><span class="ui-seg"><button data-quem="todos">Todos</button><button data-quem="meus">Só os meus</button></span></div>
			<div class="ui-row"><div class="lab">No personagem que eu controlo</div><label class="ui-switch"><input type="checkbox" data-k="eu"><i></i></label></div></div>
		<div class="ui-card"><h3 class="ui-sec">Cor de quem é do meu grupo</h3><div class="nw-cor"><span class="ui-seg">${Object.keys(CORES).map(k => `<button data-cor="${k}"${k === 'nao' ? ' title="Branco, como os outros players"' : ''}>${ROTULOS[k]}</button>`).join('')}</span></div></div>
		${PARTES.map(([t, v]) => `<div class="ui-card"><h3 class="ui-sec">${t}</h3><div class="nw-g">${v.map(chave).join('')}</div></div>`).join('')}
	</div>
	<div class="ui-win-foot"><span class="nw-pe">Vale na hora, em qualquer computador</span><span class="grow"></span><button class="ui-btn ghost" data-a="padrao">Voltar ao padrão</button></div></div>`;
win.needFocus = true;
const $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
function desenha() {
	const c = nomePlayer.cfg, e = Session.Entity, meu = nomePlayer.meus.get(e?.GID);
	for (const i of $$('[data-k]')) { i.checked = !!c[i.dataset.k]; if (i.dataset.k === 'eu') i.disabled = !c.sempre; }
	for (const b of $$('[data-quem]')) { b.classList.toggle('on', b.dataset.quem === c.quem); b.disabled = !c.sempre; }
	for (const b of $$('[data-cor]')) b.classList.toggle('on', b.dataset.cor === c.cor);
	// prévia com o seu personagem; o que ele não tem vira exemplo, para dar para ver onde fica
	const [um, dois] = texto({ nv: e?.clevel || 274, nj: meu?.nj || 60, nome: e?.display?.name || 'Dearlord', classe: jobName(e?.job ?? 4257), titulo: e?.display?.title_name || 'Título', party: e?.display?.party_name || 'Grupo',
		guilda: e?.display?.guild_name || 'Guilda', cargo: e?.display?.guild_rank || 'Cargo', hp: meu?.hp ?? 100, sp: meu?.sp ?? 100, faz: 'descansando', humor: 'animado' });
	const [a, b, d] = $$('.nw-mostra span');
	a.textContent = um || '(nada para mostrar)';
	b.textContent = dois;
	// e um do grupo, para ver a cor
	const s = grupoEstado(), m = (s?.g || []).find(v => v[0] !== s.me);
	d.textContent = texto({ nv: m?.[3] || 258, nome: m?.[1] || 'TiffaCura', classe: jobName(m?.[2] ?? 4256) }, { ...c, job: false })[0];
	d.style.color = CORES[c.cor] || '';
}
win.init = function () {
	this._host.style.left = `${Math.max(0, (innerWidth - 400) / 2)}px`;
	this._host.style.top = '90px';
	this.draggable('.nw-title');
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, q = e.target.closest('[data-quem]')?.dataset.quem, cor = e.target.closest('[data-cor]')?.dataset.cor;
		if (a === 'x') this.close();
		if (a === 'padrao') usa({ ...PADRAO });
		if (q) usa({ ...nomePlayer.cfg, quem: q });
		if (cor) usa({ ...nomePlayer.cfg, cor });
	});
	r.addEventListener('change', e => { const k = e.target.dataset.k; if (k) { e.target.blur(); usa({ ...nomePlayer.cfg, [k]: e.target.checked }); } });
};
win.onAppend = desenha;
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.onKeyDown = function (e) { if (e.key !== 'Escape') return true; this.close(); return false; };
export default UIManager.addComponent(win);
