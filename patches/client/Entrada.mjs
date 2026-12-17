// Entrada automática no jogo (épico 55, #798): o login automático do mod `autologin` trazido para dentro do client, do nosso
// jeito e ciente do grupo de personagens.
//
//   - Lembra o login (credencial da app, que a página nunca vê; RememberLogin.mjs) e o último personagem **da conta do
//     login**. Com o grupo, quem você controla pode ser de uma conta ligada: ele não está na lista da seleção. Antes, o mod
//     gravava esse membro e, no próximo login, procurava por ele na conta principal e parava na seleção.
//   - Saiu controlando um membro: entra no personagem da conta principal e, quando o grupo volta (#788), troca sozinho para
//     o membro. Você continua de onde parou.
//   - Esc → Seleção de personagem: o próximo início para na seleção. Esc → Sair: o login continua lembrado.
//   - Shift segurado ao abrir o jogo: pula uma vez.
//
// Liga só com o mod `autologin` desligado (os dois brigariam pela tela de login). O estado do mod é aproveitado na 1ª vez.
import Runtime from './ExtensionRuntime.mjs';
import Configs from 'Core/Configs.js';
import Session from 'Engine/SessionStorage.js';
import UIManager from 'UI/UIManager.js';

const KEY = 'ragnarok:entrada';
const MOD_KEY = `ragnarok:plugin:autologin:state`;
const LIST_WAIT_MS = 6000;     // quanto a seleção pode levar para listar o personagem lembrado
const PLAY_WAIT_MS = 20000;    // depois do Jogar, quanto esperar o mapa antes de devolver a tela
const REDRAW_WAIT_MS = 1500;   // a seleção some e volta enquanto loga: só conta como fechada se não voltar nisso
const MAX_REFUSALS = 2;        // recusas seguidas antes de esquecer o login
const MAPA_ESPERA_MS = 3000;   // servidor de mapas ainda carregando: espera antes de tentar de novo
const MAPA_TENTATIVAS = 10;    // ~30 s

const CARD_CSS = `
:host { all: initial; }
.veil { position: fixed; inset: 0; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 14vh;
  box-sizing: border-box; background: var(--ui-scrim); font: 13px/1.45 var(--ui-font);
  color: var(--ui-tx); }
.card { min-width: 280px; max-width: 380px; padding: 16px 18px; border-radius: var(--ui-r-lg); text-align: center;
  background: var(--ui-bg); border: 1px solid var(--ui-win-line); box-shadow: var(--ui-shadow); }
.title { font-size: 15px; font-weight: 600; margin-bottom: 2px; }
.sub { color: var(--ui-tx-2); font-size: 12px; }
.hint { color: var(--ui-tx-3); font-size: 12px; margin-top: 8px; }
.row { display: flex; gap: 8px; justify-content: center; margin-top: 12px; }
button { padding: 5px 14px; border-radius: var(--ui-r-sm); border: 1px solid var(--ui-line-2); cursor: pointer;
  background: var(--ui-btn-bg); color: var(--ui-tx); font: inherit; }
button:hover { background: var(--ui-btn-bg-h); }
`;

export function readState(value) {
	const s = value && typeof value === 'object' ? value : {};
	const id = v => (Number.isInteger(v) && v > 0 ? v : null);
	const txt = v => (typeof v === 'string' ? v.slice(0, 32) : '');
	return {
		remembered: s.remembered === true,
		username: txt(s.username),
		characterId: id(s.characterId),
		characterName: txt(s.characterName),
		membroId: id(s.membroId),          // membro do grupo que você controlava ao sair (conta ligada)
		membroNome: txt(s.membroNome),
		refusals: Number.isInteger(s.refusals) && s.refusals > 0 ? Math.min(s.refusals, 99) : 0,
		plainHttpNoted: s.plainHttpNoted === true,
	};
}

/** Opções (por enquanto as mesmas do mod; tela própria no Esc depois). */
const OPCOES_PADRAO = { personagem: true, esquecerAoSair: false, voltarMembro: true };

export function createEntrada(api, storage, env = globalThis) {
	const win = env.window || env;
	const doc = env.document;
	const later = env.setTimeout || setTimeout;
	const cancelLater = env.clearTimeout || clearTimeout;
	const read = key => { try { const v = storage?.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } };

	let saved = read(`${KEY}:state`);
	if (!saved) saved = read(MOD_KEY);   // 1ª vez: o que o mod já sabia (login lembrado, último personagem)
	let state = readState(saved);
	const opcoes = { ...OPCOES_PADRAO, ...(read(`${KEY}:opcoes`) || {}) };
	const save = next => {
		state = readState({ ...state, ...next });
		try { storage?.setItem(`${KEY}:state`, JSON.stringify(state)); } catch { /* sem storage: este início funciona */ }
	};
	const clear = () => save({ remembered: false, username: '', characterId: null, characterName: '', membroId: null, membroNome: '', refusals: 0 });

	// --- aviso curto, uma vez -------------------------------------------------
	let notice = null;
	function tell(message) {
		if (!doc?.createElement || !doc.body) return;
		const nc = globalThis.NotifyCenter || UIManager.getComponent?.('NotifyCenter');
		if (typeof nc?.aviso === 'function') { try { nc.aviso({ icon: '🔑', title: 'Entrada automática', text: message }); return; } catch { /* cai no aviso simples */ } }
		notice?.remove();
		notice = doc.createElement('div');
		notice.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483000;max-width:min(520px,90vw);'
			+ 'padding:9px 14px;border-radius:6px;background:var(--ui-bg);border:1px solid var(--ui-warn);'
			+ 'color:var(--ui-tx);font:13px/1.45 system-ui,sans-serif;box-shadow:var(--ui-shadow);pointer-events:none;';
		notice.textContent = message;
		doc.body.appendChild(notice);
		const shown = notice;
		later(() => { if (notice === shown) { shown.remove(); notice = null; } }, 9000);
	}

	// --- Shift pula uma vez ------------------------------------------------------
	let shift = false;
	const onKey = event => { if (event.key === 'Shift') shift = event.type === 'keydown'; };
	win.addEventListener?.('keydown', onKey, true);
	win.addEventListener?.('keyup', onKey, true);
	win.addEventListener?.('blur', () => { shift = false; });

	// --- as duas telas -----------------------------------------------------------
	// stage: 'idle' | 'login' (entrando) | 'charSelect' (esperando o personagem) | 'playing' (Jogar pressionado)
	let stage = 'idle';
	let removeLogin = null, removeCharSelect = null;
	let listTimer = null, playTimer = null, hideTimer = null;
	let submitted = false;
	let card = null;
	let mapaTentativas = 0, mapaTimer = null;

	function drawCard(root, title, sub, buttons) {
		if (!root || !doc?.createElement) return;
		const style = doc.createElement('style');
		style.textContent = CARD_CSS;
		const veil = doc.createElement('div'); veil.className = 'veil';
		const box = doc.createElement('div'); box.className = 'card';
		const heading = doc.createElement('div'); heading.className = 'title'; heading.textContent = title;
		const subEl = doc.createElement('div'); subEl.className = 'sub'; subEl.textContent = sub || '';
		const hint = doc.createElement('div'); hint.className = 'hint'; hint.textContent = 'Segure Shift ao abrir o jogo para pular isto.';
		const row = doc.createElement('div'); row.className = 'row';
		for (const [label, fn] of buttons) {
			const b = doc.createElement('button'); b.type = 'button'; b.textContent = label;
			b.addEventListener('click', fn);
			row.append(b);
		}
		box.append(heading, subEl, row, hint);
		veil.append(box);
		root.replaceChildren?.(style, veil);
		card = { root };
	}

	function release() {
		stage = 'idle';
		for (const t of [listTimer, playTimer, hideTimer, mapaTimer]) if (t) cancelLater(t);
		listTimer = playTimer = hideTimer = mapaTimer = null;
		mapaTentativas = 0;
		const login = removeLogin, charSelect = removeCharSelect;
		removeLogin = removeCharSelect = null;
		card = null;
		later(() => { login?.(); charSelect?.(); }, 0);
	}
	function stop(reason, message) {
		if (stage === 'idle') return;
		release();
		if (message) tell(message);
		else if (reason === 'cancelled') tell('Entrada automática parada neste início.');
	}

	async function signIn(view) {
		let answer;
		try {
			answer = await api.account.resume();
		} catch (error) {
			if (stage !== 'login') return;
			if (error?.code === 'revoked' || error?.code === 'none') {
				clear();
				return stop('stale', 'O login lembrado acabou (saiu em outro lugar, a senha mudou ou ficou 30 dias sem uso). Entre e jogue para ele ser lembrado de novo.');
			}
			return stop('unavailable', `Não deu para entrar sozinho: ${error?.message || 'o servidor não respondeu'}.`);
		}
		if (stage !== 'login') return;
		if (shift) return stop('cancelled');
		submitted = true;
		rememberedThisLogin = true;
		save({ username: answer.username });
		try { view.login(answer.username, answer.token); }
		catch (error) { stop('failed', `Não deu para entrar sozinho: ${error.message}`); }
	}

	function accepted() {
		if (stage !== 'login' || !submitted) return;
		const login = removeLogin;
		removeLogin = null;
		later(() => login?.(), 0);
		if (state.refusals) save({ refusals: 0 });
		stage = removeCharSelect ? 'charSelect' : 'idle';
		if (!removeCharSelect) card = null;
	}

	function onLoginShow(view) {
		if (stage !== 'login') return;
		if (submitted) {
			const refusals = state.refusals + 1;
			if (refusals >= MAX_REFUSALS) {
				api.account.forget();
				clear();
				return stop('refused', 'O servidor recusou o login lembrado duas vezes e ele foi esquecido. Entre e jogue para ser lembrado de novo.');
			}
			save({ refusals });
			return stop('refused', 'O servidor não aceitou a entrada automática. Ela será tentada de novo no próximo início.');
		}
		if (shift) return stop('cancelled');
		drawCard(view.root, state.username ? `Entrando como ${state.username}…` : 'Entrando…', '',
			[['Tela de login', () => stop('cancelled')]]);
		signIn(view);
	}

	function onCharSelect(view) {
		if (hideTimer) { cancelLater(hideTimer); hideTimer = null; }
		accepted();
		if (stage !== 'charSelect') return;
		const quem = state.characterName || 'seu personagem';
		if (!card || card.root !== view.root) {
			drawCard(view.root, `Entrando com ${quem}…`, state.membroId && opcoes.voltarMembro ? `e depois em ${state.membroNome || 'quem você controlava'}, quando o grupo voltar` : '',
				[['Escolher outro personagem', () => stop('cancelled')]]);
		}
		if (shift) return stop('cancelled');
		const character = view.characters.find(entry => entry.id === state.characterId);
		if (character && character.deletePending) {
			save({ characterId: null, characterName: '' });
			return stop('deleting', `${character.name} está marcado para apagar e não foi aberto. Escolha um personagem.`);
		}
		if (character && view.enabled && mapaTimer) {
			if (mapaTimer === 1) {
				drawCard(view.root, `Entrando com ${quem}…`, `O servidor de mapas ainda está carregando (tentativa ${mapaTentativas + 1}).`,
					[['Escolher outro personagem', () => stop('cancelled')]]);
				mapaTimer = later(() => { mapaTimer = null; if (stage === 'charSelect') onCharSelect(view); }, MAPA_ESPERA_MS);
			}
			return;
		}
		if (character && view.enabled) {
			stage = 'playing';
			if (listTimer) { cancelLater(listTimer); listTimer = null; }
			playTimer = later(() => stop('timeout', 'O jogo não abriu o personagem. Escolha de novo.'), PLAY_WAIT_MS);
			try { view.play(character.slot); }
			catch (error) { stop('failed', `Não deu para entrar sozinho: ${error.message}`); }
			return;
		}
		if (!listTimer) {
			listTimer = later(() => {
				listTimer = null;
				if (stage !== 'charSelect') return;
				save({ characterId: null, characterName: '' });
				stop('missing', `${quem} não está mais nesta conta. Escolha um personagem.`);
			}, LIST_WAIT_MS);
		}
	}

	/** CharEngine.onMapUnavailable (grupo.py): verdadeiro = a entrada cuida (sem a mensagem nativa). */
	function mapaIndisponivel() {
		if (stage !== 'playing') return false;
		if (playTimer) { cancelLater(playTimer); playTimer = null; }
		if (++mapaTentativas > MAPA_TENTATIVAS) {
			later(() => stop('mapas', 'O servidor de mapas não ficou pronto a tempo. Escolha o personagem de novo em alguns segundos.'), 0);
			return true;
		}
		stage = 'charSelect';
		card = null;
		mapaTimer = 1;   // a próxima vez que a seleção aparecer espera antes de jogar
		return true;
	}
	win.__entradaMapaIndisponivel = mapaIndisponivel;

	function begin() {
		if (!state.remembered) return false;
		if (shift) { tell('Shift segurado: entrada automática pulada neste início.'); return false; }
		stage = 'login';
		submitted = false;
		removeLogin = api.screens.replace('login', { show: onLoginShow, update() {}, hide() {} });
		if (opcoes.personagem && state.characterId) {
			removeCharSelect = api.screens.replace('charSelect', {
				show: onCharSelect,
				update: onCharSelect,
				hide() {
					if (stage !== 'charSelect') return;
					if (hideTimer) cancelLater(hideTimer);
					hideTimer = later(() => { hideTimer = null; if (stage === 'charSelect') stop('closed'); }, REDRAW_WAIT_MS);
				},
			});
		}
		return true;
	}

	// --- acompanhando o jogador ------------------------------------------------------
	let rememberedThisLogin = false;
	let contaDoLogin = 0;        // AID do login: depois de uma troca do grupo o Session.AID é o do membro
	let voltaPendente = false;   // depois do login, trocar para o membro quando o grupo voltar

	api.on('map:enter', () => {
		const player = api.snapshot().player;
		if (stage !== 'idle') release();
		if (!contaDoLogin) {
			contaDoLogin = Number(Session.AID) || 0;
			voltaPendente = !!(opcoes.voltarMembro && state.membroId);
		}
		const membro = contaDoLogin && Number(Session.AID) !== contaDoLogin;
		if (opcoes.personagem && player?.characterId) {
			// Membro de conta ligada: o login continua no da conta principal; o membro fica para trocar depois.
			if (membro) save({ membroId: player.characterId, membroNome: player.name || '' });
			else if (!voltaPendente) save({ characterId: player.characterId, characterName: player.name || '', membroId: null, membroNome: '' });
		}
		if (voltaPendente && !membro) {
			voltaPendente = false;
			const cid = state.membroId;
			try { UIManager.getComponent('GrupoWidget')?.trocarQuandoChegar?.(cid, state.membroNome); } catch { /* sem o widget: fica no principal */ }
		}
		if (state.refusals) save({ refusals: 0 });
		if (rememberedThisLogin || membro) return;
		rememberedThisLogin = true;
		api.account.remember().then(
			result => {
				save({ remembered: true, username: result.username });
				if (result.secure === false && !state.plainHttpNoted) {
					save({ plainHttpNoted: true });
					tell('Login lembrado por HTTP simples: quem estiver nesta rede poderia lê-lo. Para mais segurança, peça ao host o link HTTPS.');
				}
			},
			error => {
				if (error?.code !== 'unavailable' && error?.code !== 'unsupported') tell(`Não deu para lembrar este login: ${error.message}`);
			});
	}, { replay: false });

	api.on('exit', event => {
		contaDoLogin = 0;
		voltaPendente = false;
		if (event.to === 'charSelect') {
			save({ characterId: null, characterName: '', membroId: null, membroNome: '' });
			return;
		}
		rememberedThisLogin = false;
		if (opcoes.esquecerAoSair) {
			clear();
			api.account.forget();
		} else if (event.from === 'charSelect') {
			save({ characterId: null, characterName: '', membroId: null, membroNome: '' });
		}
	}, { replay: false });

	api.on('ui:append', item => {
		if (/^WinLogin(V\d+)?$/.test(item.name)) { rememberedThisLogin = false; contaDoLogin = 0; }
		if (/^(CharSelect(V\d+)?|WinList)$/.test(item.name)) accepted();
	}, { replay: false });

	return { begin, stop, get stage() { return stage; }, get state() { return state; } };
}

/** Liga a entrada automática nossa. Fica de fora com o mod `autologin` ligado (ele cuida da tela de login). */
export function install() {
	let plugins = {};
	try { plugins = Configs.get('plugins') || {}; } catch { /* sem config: segue */ }
	if (Object.hasOwn(plugins, 'autologin')) return null;
	const { api } = Runtime.scope('ragnarok:entrada');
	if (!api.screens?.supported?.() || !api.account) return null;
	let storage = null;
	try { storage = globalThis.localStorage; } catch { /* armazenamento bloqueado */ }
	const entrada = createEntrada(api, storage, globalThis);
	entrada.begin();
	return entrada;
}
