/**
 * Grupo de personagens da conta, F0 (épico 55, #786): troca o "eu" do client quando o servidor passa a conexão para
 * outro personagem (`@grupo trocar`, servidor em third-party/midgard/.../grupo.cpp).
 *
 * O servidor manda, nesta ordem:
 *   1. ZC_AID (0x283): o MapEngine já troca Session.AID e o GID da entidade (onReceiveAccountID);
 *   2. `@@event grupo troca <visual>`: aqui, o resto do "eu" (Session.GID, Session.Character, um Session.Entity novo com
 *      o visual, nome e níveis; ícones de buff limpos);
 *   3. o mapa de novo (ZC_NPCACK_MAPMOVE): o MapEngine recarrega o mapa com o novo "eu" e o servidor manda a ficha
 *      inteira dele (mochila, equipamento, skills, atalhos, status; HP, SP, zeny, velocidade e buffs no grupo_map_loaded).
 *
 * <visual> = <aid> <gid> <sexo> <classe> <cabelo> <cor do cabelo> <cor da roupa> <arma> <escudo> <topo baixo> <topo>
 *            <meio> <capa> <body2> <nível> <nível de classe> <zeny> <direção> <direção da cabeça> <nome...>
 *
 * F0 é teste técnico: a tela pisca (o mapa recarrega). Sem recarregar, com o voo de câmera, é a F5 (#791).
 */
import Session from 'Engine/SessionStorage.js';
import DB from 'DB/DBManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import BasicInfo from 'UI/Components/BasicInfo/BasicInfo.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Player from 'Renderer/Entity/Player.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';

const CAMPOS = 19;
/** Direção de antes da troca: o mapa recarregado deixa o "eu" olhando para o norte; volta no onMapReady. */
let pendingDir = null;

function troca(text) {
	const parts = String(text || '').trim().split(/\s+/);
	if (parts.shift() !== 'troca' || parts.length <= CAMPOS) return;
	const n = parts.slice(0, CAMPOS).map(Number);
	const name = parts.slice(CAMPOS).join(' ');
	if (n.some(Number.isNaN) || !n[0] || !n[1] || !name) return;
	const [aid, gid, sex, job, head, headpalette, bodypalette, weapon, shield, bottom, top, mid, robe, body2, blvl, jlvl, zeny, dir, headDir] = n;
	pendingDir = { dir, headDir };
	const look = { sex, job, head, headpalette, bodypalette, weapon, shield, accessory: bottom, accessory2: top, accessory3: mid, Robe: robe };

	Session.AID = aid;
	Session.GID = gid;
	Session.Character = { ...(Session.Character || {}), ...look, GID: gid, name, level: blvl, joblevel: jlvl, money: zeny, body: body2 };
	// Party, clã, pet e homúnculo são do personagem: o servidor manda os do novo depois do mapa.
	Session.petId = 0;
	Session.homunId = 0;
	Session.hasParty = false;
	Session.isPartyLeader = false;
	Session.hasGuild = false;
	Session.guildPermission = 0;

	// Um "eu" novo, como a seleção de personagem faz (CharEngine.buildPlayer). Reaproveitar o antigo deixava o chapéu do
	// personagem anterior: o sprite dele terminava de carregar depois da troca e voltava para a cabeça (#786).
	const old = Session.Entity;
	const me = new Player({ ...look, GID: aid, name, level: blvl });
	me.joblevel = jlvl;
	me.money = zeny;
	if (body2 > 0) me.body = body2;
	if (old) {
		me.onWalkEnd = old.onWalkEnd;
		if (old.position) me.position.set(old.position);
	}
	Session.Entity = me;
	// Ícones de buff são do personagem: o servidor manda os do novo depois do mapa (grupo_map_loaded).
	try {
		if (StatusIcons.__loaded) StatusIcons.clean();
	} catch (error) {
		console.error('[GrupoTroca] StatusIcons', error);
	}
	try {
		if (PACKETVER.value >= 20200520) {
			BasicInfo.selectUIVersionWithJob(DB.getJobClass(job));
			BasicInfo.prepare();
		}
		BasicInfo.update('blvl', blvl);
		BasicInfo.update('jlvl', jlvl);
		BasicInfo.update('zeny', zeny);
		BasicInfo.update('name', name);
		BasicInfo.update('job', job);
	} catch (error) {
		console.error('[GrupoTroca] BasicInfo', error);
	}
	try {
		UIManager.getComponent('GrupoWidget')?.trocou?.(gid);   // widget: o "você" muda na hora, sem esperar o mapa
	} catch {
		// sem o widget: segue
	}
	console.info('[GrupoTroca] agora você é', name, { aid, gid, job });
}

const comp = new GUIComponent('GrupoTroca', '');
comp.render = () => '<div></div>';
comp.needFocus = false;
comp.escapeManaged = false;
comp.serverEvent = troca;
/** MapEngine, mapa pronto com o "eu" na tela: aplica a direção que o personagem tinha (mesma conversão do ZC_CHANGE_DIRECTION). */
comp.onMapReady = () => {
	if (!pendingDir || !Session.Entity) return;
	const { dir, headDir } = pendingDir;
	pendingDir = null;
	if (dir >= 0 && dir < 8) Session.Entity.direction = [4, 3, 2, 1, 0, 7, 6, 5][dir];
	Session.Entity.headDir = headDir;
};
export default UIManager.addComponent(comp);
