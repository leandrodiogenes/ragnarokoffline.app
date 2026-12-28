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
import { clearPlayerStatuses } from 'Renderer/Effects/RagEffect/StatusChange.js';
import Camera from 'Renderer/Camera.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import Preferences from 'Core/Preferences.js';
import PartyFriends from 'UI/Components/PartyFriends/PartyFriends.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';

/** F5 (#791): opção da troca (o widget do grupo mostra): voo de câmera às nuvens (ligado). */
export const trocaPrefs = Preferences.get('GrupoTroca', { voo: true }, 1.0);
globalThis.__grupoTrocaPrefs = trocaPrefs;

/*
 * Voo de câmera (#791). A câmera sobe e as nuvens vão aparecendo conforme ela sobe (canvas próprio, por cima do canvas do
 * jogo); lá em cima a troca acontece escondida (o mapa recarrega), a câmera "voa" até o personagem novo (as nuvens passam
 * pela tela no sentido do voo, mais rápido quanto mais longe ele estava) e desce nele.
 *   widget: await __grupoVoo.antes() -> pede a troca -> (servidor) troca() -> mapa pronto -> onMapReady -> voa e desce
 *   erro da troca: __grupoVoo.cancela() desce no mesmo personagem.
 *   em outro mapa (#1553): sobe igual, carrega o mapa dele e desce nele, sem a viagem entre os dois pontos.
 * A troca pelo @grupo (sem o widget) não espera a subida: as nuvens fecham na hora e o resto é igual.
 */
const VOO_LONGE = 2.1;      // quanto a câmera se afasta (vezes o zoom de antes)
const SUBIDA_MS = 750;
const PAUSA_MS = 180;       // lá em cima, depois do mapa pronto
const VIAGEM_MS = [250, 1100]; // voo entre os dois personagens: mínimo e máximo (cresce com a distância)
const DESCIDA_MS = 950;
const SEGURANCA_MS = 7000;  // o mapa não ficou pronto: desce assim mesmo
const NUVEM_MAX = 0.85;     // opacidade de cada nuvem (translúcidas: o jogo aparece por trás)
const NEVOA_MAX = 0.15;     // véu do céu lá em cima
let voo = null;             // { z0, k, raf, seguranca, subiu, de, para } enquanto a troca não termina

// ---------------------------------------------------------------- nuvens (canvas)

const ceu = { canvas: null, ctx: null, sprites: [], nuvens: [], raf: 0, t: 0, ox: 0, oy: 0, vx: 0, vy: 0, k: 0 };

/**
 * Uma faixa de névoa desenhada uma vez num canvas pequeno (como no Ashes of Midgard): alongada e curva, feita de muitos
 * tufos grandes e bem transparentes ao longo de uma linha, com o miolo mais branco e as bordas esfiapadas e desfocadas.
 */
function spriteNuvem(seed) {
	let r = seed * 9301 + 49297;
	const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
	const W = 640, H = 260;
	const tufos = document.createElement('canvas');
	tufos.width = W;
	tufos.height = H;
	const g = tufos.getContext('2d');
	const curva = (rnd() - 0.5) * H * 0.5, onda = 1 + rnd() * 2;
	const n = 70 + Math.floor(rnd() * 30);
	for (let i = 0; i < n; i++) {
		const t = rnd();
		const grossura = Math.sin(t * Math.PI);               // mais grossa no meio, fina nas pontas
		const x = W * (0.08 + 0.84 * t);
		const y = H / 2 + curva * Math.sin(t * Math.PI * onda) + (rnd() - 0.5) * H * 0.32 * grossura;
		const raio = (24 + rnd() * 52) * (0.35 + 0.65 * grossura);
		const alfa = 0.09 + 0.22 * grossura * rnd();
		const grad = g.createRadialGradient(x, y, 0, x, y, raio);
		grad.addColorStop(0, `rgba(255,255,255,${alfa})`); // tema:sobre-o-jogo (névoa do voo)
		grad.addColorStop(1, 'rgba(255,255,255,0)'); // tema:sobre-o-jogo
		g.fillStyle = grad;
		g.beginPath();
		g.arc(x, y, raio, 0, Math.PI * 2);
		g.fill();
	}
	const c = document.createElement('canvas');
	c.width = W;
	c.height = H;
	const f = c.getContext('2d');
	f.filter = 'blur(9px)';
	f.drawImage(tufos, 0, 0);
	return c;
}

function montarCeu() {
	if (ceu.canvas) return;
	if (!ceu.sprites.length) for (let i = 1; i <= 8; i++) ceu.sprites.push(spriteNuvem(i * 7));
	const c = document.createElement('canvas');
	c.setAttribute('data-grupo-nuvem', '');
	// Logo depois do canvas do mapa e na mesma camada (z-index 0): a névoa cobre só o mundo; toda a interface vem depois no
	// <body> e é desenhada por cima (com z-index 2 ela cobria a HUD que não tem z-index próprio).
	c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;';
	const mapa = Renderer.canvas;
	if (mapa?.parentNode) mapa.after(c);
	else document.body.prepend(c);
	ceu.canvas = c;
	ceu.ctx = c.getContext('2d');
	ceu.nuvens = [];
	// Cada nuvem aparece a partir de uma altura (limiar): quanto mais sobe, mais nuvens. As de perto (z alto) são maiores,
	// andam mais e só aparecem bem lá em cima.
	for (let i = 0; i < 18; i++) {
		const z = 0.35 + Math.random() * 0.65;
		ceu.nuvens.push({ x: Math.random() * 1.6 - 0.3, y: Math.random() * 1.4 - 0.2, z, limiar: 0.05 + Math.random() * 0.75 * (0.4 + z * 0.6),
			giro: -0.5 + Math.random() * 0.4, sprite: ceu.sprites[i % ceu.sprites.length], vel: 0.006 + Math.random() * 0.01 });
	}
	ceu.t = performance.now();
	ceu.ox = ceu.oy = ceu.vx = ceu.vy = 0;
	ceu.raf = requestAnimationFrame(desenharCeu);
}

function desmontarCeu() {
	cancelAnimationFrame(ceu.raf);
	ceu.canvas?.remove();
	ceu.canvas = ceu.ctx = null;
}

function desenharCeu(agora) {
	if (!ceu.canvas) return;
	const dt = Math.min(0.05, (agora - ceu.t) / 1000);
	ceu.t = agora;
	const c = ceu.canvas, g = ceu.ctx;
	const W = Math.round(c.clientWidth * 0.75), H = Math.round(c.clientHeight * 0.75);   // 3/4 da tela basta para nuvem
	if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
	const k = ceu.k;
	g.clearRect(0, 0, W, H);
	// Névoa por trás das nuvens: lá em cima cobre o chão inteiro (a troca acontece escondida).
	const nevoa = Math.max(0, Math.min(1, (k - 0.55) / 0.45));
	if (nevoa > 0) {
		const grad = g.createLinearGradient(0, 0, 0, H);
		grad.addColorStop(0, `rgba(214,228,244,${NEVOA_MAX * nevoa})`); // tema:sobre-o-jogo (céu do voo)
		grad.addColorStop(1, `rgba(236,241,248,${NEVOA_MAX * 0.8 * nevoa})`); // tema:sobre-o-jogo
		g.fillStyle = grad;
		g.fillRect(0, 0, W, H);
	}
	ceu.ox += ceu.vx * dt;
	ceu.oy += ceu.vy * dt;
	const base = Math.max(W, H) * 0.46;
	for (const n of ceu.nuvens) {
		n.x += n.vel * n.z * dt;   // vento: da esquerda para a direita, devagar
		const a = Math.max(0, Math.min(1, (k - n.limiar) / 0.22));
		if (a <= 0) continue;
		// Subindo, a névoa "chega perto": cresce um pouco.
		const escala = base * n.z * (0.8 + 0.4 * k);
		const x = ((n.x + ceu.ox * n.z) % 1.6 + 1.6) % 1.6 - 0.3;
		const y = ((n.y + ceu.oy * n.z) % 1.4 + 1.4) % 1.4 - 0.2;
		g.globalAlpha = a * NUVEM_MAX * (0.6 + 0.4 * n.z);
		g.save();
		g.translate(x * W, y * H);
		g.rotate(n.giro);
		g.drawImage(n.sprite, -escala, -escala * 0.41, escala * 2, escala * 0.81);
		g.restore();
	}
	g.globalAlpha = 1;
	ceu.raf = requestAnimationFrame(desenharCeu);
}

// ---------------------------------------------------------------- câmera

const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Anima a altura de `de` até `ate` (0 = embaixo, 1 = nas nuvens) em `ms`: zoom da câmera e nuvens juntos. */
function animar(de, ate, ms, fim) {
	if (!voo) return;
	cancelAnimationFrame(voo.raf);
	const v = voo;
	const t0 = performance.now();
	const passo = agora => {
		if (voo !== v) return;
		const t = Math.min(1, (agora - t0) / ms);
		const k = de + (ate - de) * ease(t);
		v.k = ceu.k = k;
		Camera.zoom = Camera.zoomFinal = zoomDoVoo(v);
		if (t < 1) v.raf = requestAnimationFrame(passo);
		else fim?.();
	};
	v.raf = requestAnimationFrame(passo);
}

/*
 * A câmera durante o voo. O jogo mexe nela no meio da troca: a recarga do mapa chama Camera.init (põe a câmera em cima do
 * personagem novo) e logo depois volta o zoom guardado. Com o voo ativo, o zoom vem sempre da animação e a câmera segue
 * `voo.alvo` (um ponto que anda do personagem antigo até o novo) em vez do personagem: assim nada pula.
 */
const camUpdate = Camera.update, camInit = Camera.init;
/** #1553: ele estava em outro mapa. O ponto do personagem antigo não vale lá: sem viagem, a câmera desce direto no novo. */
function conferirMapa() { if (voo?.alvo && voo.mapa !== MapRenderer.currentMap) voo.alvo = null; }
function zoomDoVoo(v) {
	return v.z0 * (1 + (VOO_LONGE - 1) * v.k);
}
if (typeof camUpdate === 'function') {
	Camera.update = function (...args) {
		if (voo) {
			conferirMapa();
			this.zoom = this.zoomFinal = zoomDoVoo(voo);
			if (voo.alvo) this.target = voo.alvo;
		}
		return camUpdate.apply(this, args);
	};
}
if (typeof camInit === 'function') {
	Camera.init = function (...args) {
		const r = camInit.apply(this, args);
		conferirMapa();
		if (voo?.alvo) {
			this.target = voo.alvo;
			this.position[0] = -voo.alvo.position[0];
			this.position[1] = -voo.alvo.position[1];
			this.position[2] = voo.alvo.position[2];
		}
		return r;
	};
}

function novoVoo(subiu) {
	voo = { z0: Camera.zoomFinal, k: 0, raf: 0, subiu, alvo: null };
	voo.seguranca = setTimeout(vooDesce, SEGURANCA_MS);
	montarCeu();
}
function posicao(e) {
	return e?.position ? [e.position[0], e.position[1], e.position[2] || 0] : null;
}
/** A troca chegou: a câmera fica parada onde estava o personagem antigo até o mapa novo ficar pronto. */
function prenderAlvo(antigo) {
	const p = posicao(antigo);
	if (voo && p && !voo.alvo) { voo.alvo = { position: p }; voo.mapa = MapRenderer.currentMap; }
}

/** Começa a subir. Resolve quando as nuvens cobriram a tela (aí o widget pede a troca). */
function vooAntes() {
	if (!trocaPrefs.voo || voo) return Promise.resolve();
	novoVoo(false);
	return new Promise(resolve => animar(0, 1, SUBIDA_MS, () => { if (voo) voo.subiu = true; resolve(); }));
}
/** Troca sem a subida (pelo @grupo): fecha as nuvens na hora. */
function vooJa() {
	if (!trocaPrefs.voo || voo) return;
	novoVoo(true);
	voo.k = ceu.k = 1;
}
/** Mapa pronto (ou erro): voa até o personagem novo por dentro das nuvens e desce. */
function vooDesce() {
	if (!voo || voo.descendo) return;
	const v = voo;
	conferirMapa();
	v.descendo = true;
	clearTimeout(v.seguranca);
	cancelAnimationFrame(v.raf);
	const fim = () => {
		ceu.vx = ceu.vy = 0;
		v.alvo = null;
		Camera.target = Session.Entity || Camera.target;   // daqui em diante a câmera segue o personagem de novo
		animar(v.k, 0, DESCIDA_MS, () => {
			if (voo !== v) return;
			voo = null;
			Camera.zoom = Camera.zoomFinal = v.z0;
			desmontarCeu();
		});
	};
	// Viagem por dentro das nuvens: o alvo da câmera anda do personagem antigo até o novo; as nuvens passam no sentido
	// contrário (a câmera anda, elas ficam), mais rápido quanto mais longe.
	const de = v.alvo?.position, para = posicao(Session.Entity);
	const dx = de && para ? para[0] - de[0] : 0, dy = de && para ? para[1] - de[1] : 0;
	const dist = Math.hypot(dx, dy);
	if (!de || !para || dist < 0.5) {
		setTimeout(() => { if (voo === v) fim(); }, v.subiu ? PAUSA_MS : PAUSA_MS + 200);
		return;
	}
	const viagem = Math.round(Math.min(VIAGEM_MS[1], VIAGEM_MS[0] + dist * 18));
	const vel = dist / 18 / Math.max(0.25, viagem / 1000);
	ceu.vx = -(dx / dist) * vel * 0.25;
	ceu.vy = (dy / dist) * vel * 0.25;   // y do mapa cresce para o norte; na tela, para cima
	const ini = de.slice();
	const t0 = performance.now() + PAUSA_MS;
	const passo = agora => {
		if (voo !== v) return;
		const t = Math.max(0, Math.min(1, (agora - t0) / viagem));
		const e = ease(t);
		v.alvo.position = [ini[0] + dx * e, ini[1] + dy * e, ini[2] + ((para[2] || 0) - ini[2]) * e];
		if (t < 1) v.raf = requestAnimationFrame(passo);
		else fim();
	};
	v.raf = requestAnimationFrame(passo);
}
globalThis.__grupoVoo = { antes: vooAntes, cancela: vooDesce, ativo: () => !!voo };

/**
 * A party é do personagem. O servidor manda a do novo depois do mapa (se ele tiver uma); sem party, não manda nada e a janela
 * ficava com a do anterior. Esvazia como a saída de party do próprio client, sem a mensagem de "saiu da party" no chat.
 */
function limparParty() {
	const addText = ChatBox.addText;
	try {
		ChatBox.addText = () => {};
		PartyFriends.removePartyMember?.(Session.AID, '');
	} catch (error) {
		console.error('[GrupoTroca] party', error);
	} finally {
		ChatBox.addText = addText;
	}
}

const CAMPOS = 19;
/** O "eu" do último mapa pronto: no aviso da troca o Session.AID já é o do novo (ZC_AID chega antes). */
let euAntes = { aid: 0, gid: 0, name: '' };
/** Direção de antes da troca: o mapa recarregado deixa o "eu" olhando para o norte; volta no onMapReady. */
let pendingDir = null;

function troca(text) {
	const parts = String(text || '').trim().split(/\s+/);
	if (parts.shift() !== 'troca' || parts.length <= CAMPOS) return;
	const n = parts.slice(0, CAMPOS).map(Number);
	const name = parts.slice(CAMPOS).join(' ');
	if (n.some(Number.isNaN) || !n[0] || !n[1] || !name) return;
	const [aid, gid, sex, job, head, headpalette, bodypalette, weapon, shield, bottom, top, mid, robe, body2, blvl, jlvl, zeny, dir, headDir] = n;
	// Antes de o "eu" mudar: quem guarda dado por personagem fecha o do anterior (o Medidor de DPS grava a luta dele).
	try {
		window.dispatchEvent(new CustomEvent('ro-personagem-trocando', { detail: { aid, gid, name, de: { ...euAntes } } }));
	} catch (error) {
		console.error('[GrupoTroca] aviso de troca', error);
	}
	pendingDir = { dir, headDir };
	vooJa();   // pelo widget já está lá em cima; pelo @grupo, fecha as nuvens agora
	prenderAlvo(Session.Entity);   // antes de o "eu" mudar: a câmera fica onde ele estava
	// Sem piscar: na recarga do mapa que vem a seguir o MapRenderer não apaga monstros e personagens (scripts/mochila/grupo.py);
	// tira só a cópia do personagem novo, que vira o "eu". O antigo fica na tela como o membro que ficou.
	globalThis.__grupoTroca = { aid, until: Date.now() + 5000 };
	limparParty();   // antes de o Session.AID mudar: é a party do "eu" de agora que sai
	try {
		UIManager.getComponent('ShortCut')?.clean?.();   // #801: atalhos do anterior somem; os do novo chegam com o mapa
	} catch (error) {
		console.error('[GrupoTroca] atalhos', error);
	}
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
		// O "eu" antigo não anda mais por este client, mas continua na tela como membro (troca sem piscar): o fim da andada
		// dele ainda chama onWalkEnd(). Com null, o desenho do mapa quebrava a cada quadro e tudo sumia (#808). Função vazia,
		// como o padrão do EntityWalk.
		old.onWalkEnd = function onWalkEnd() {};
	}
	Session.Entity = me;
	// Ícones de buff são do personagem: o servidor manda os do novo depois do mapa (grupo_map_loaded).
	try {
		if (StatusIcons.__loaded) StatusIcons.clean();
	} catch (error) {
		console.error('[GrupoTroca] StatusIcons', error);
	}
	// #1010: os status guardados também. Todos os personagens da conta têm o mesmo ID no client, e o mapa que recarrega
	// reaplicava os efeitos do anterior no novo (as esferas do Sun Stance do Sky Emperor em qualquer personagem).
	clearPlayerStatuses();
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
	// Aviso para quem guarda dado do personagem (Medidor de DPS e as janelas da F5): limpar e pedir de novo.
	try {
		window.dispatchEvent(new CustomEvent('ro-personagem-trocou', { detail: { aid, gid, name } }));
	} catch (error) {
		console.error('[GrupoTroca] aviso de troca', error);
	}
	console.info('[GrupoTroca] agora você é', name, { aid, gid, job });
}

const comp = new GUIComponent('GrupoTroca', '');
comp.render = () => '<div></div>';
comp.needFocus = false;
comp.escapeManaged = false;
comp.serverEvent = troca;
/** MapEngine, mapa pronto com o "eu" na tela: aplica a direção que o personagem tinha (mesma conversão do ZC_CHANGE_DIRECTION). */
/**
 * F5b (#801): depois de uma troca do grupo, com o mapa pronto, cada janela que guarda dado do personagem limpa e pede de novo
 * na hora (sem os 2,5 s que elas esperam a cada mapa: aqui o mapa já está pronto e o pedido vai depois do LoadEndAck).
 * Janela: `comp.onTrocaPersonagem = () => { ... }`. Módulo sem janela: `addEventListener('ro-personagem-pronto', ...)`.
 */
function avisarJanelas() {
	for (const c of Object.values(UIManager.components || {})) {
		if (typeof c?.onTrocaPersonagem !== 'function') continue;
		try {
			c.onTrocaPersonagem();
		} catch (error) {
			console.error('[GrupoTroca] onTrocaPersonagem', c.name, error);
		}
	}
	try {
		window.dispatchEvent(new CustomEvent('ro-personagem-pronto', { detail: { gid: Session.GID } }));
	} catch (error) {
		console.error('[GrupoTroca] aviso de pronto', error);
	}
}

/**
 * #813: controlando um membro (conta interna), voltar à seleção de personagem levava o client ao char-server com a conta do
 * membro, onde não há seleção. Antes de pedir a seleção, troca para o personagem que está na conta principal (`pr` no estado do
 * grupo: do grupo ou morador do lounge, #1604) e só então segue. O MapEngine liga o Escape.onCharSelectionRequest a cada login: o envoltório é refeito
 * no mapa pronto, uma vez por função.
 */
function envolverSelecao() {
	const esc = UIManager.getComponent('Escape');
	const orig = esc?.onCharSelectionRequest;
	if (typeof orig !== 'function' || orig.__grupo) return;
	const envolta = function (...args) {
		const st = UIManager.getComponent('GrupoWidget')?.estado?.();
		const lider = Array.isArray(st?.pr) ? st.pr : st?.g?.find(m => m[15] === 1);
		if (!lider || lider[0] === st.me || st.g?.find(m => m[0] === lider[0])?.[11]) return orig.apply(this, args);
		const widget = UIManager.getComponent('GrupoWidget');
		let feito = false;
		const seguir = () => {
			if (feito) return;
			feito = true;
			removeEventListener('ro-personagem-pronto', aoChegar);
			setTimeout(() => orig.apply(this, args), 400);
		};
		const aoChegar = () => seguir();
		addEventListener('ro-personagem-pronto', aoChegar);
		setTimeout(seguir, 15000);   // a troca não veio: segue assim mesmo
		widget?.trocarPara?.(lider[0], lider[1]);
	};
	envolta.__grupo = true;
	esc.onCharSelectionRequest = envolta;
}

comp.onMapReady = () => {
	globalThis.__grupoTroca = null;
	envolverSelecao();
	euAntes = { aid: Number(Session.AID) || 0, gid: Number(Session.GID) || 0, name: String(Session.Character?.name || '') };
	vooDesce();
	if (pendingDir) setTimeout(avisarJanelas, 300);
	if (!pendingDir || !Session.Entity) return;
	const { dir, headDir } = pendingDir;
	pendingDir = null;
	if (dir >= 0 && dir < 8) Session.Entity.direction = [4, 3, 2, 1, 0, 7, 6, 5][dir];
	Session.Entity.headDir = headDir;
};
export default UIManager.addComponent(comp);
