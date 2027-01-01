/**
 * UI/Components/BotWindow/BotWindow.js — a janela do Auto Caça (bot nativo).
 *
 * O cérebro é o módulo C++ do map-server (third-party/autocaca, comando @botui).
 * A janela só edita a configuração (um rascunho; Salvar manda tudo de uma vez e o
 * servidor valida tudo-ou-nada, com a revisão para não sobrescrever uma mudança feita
 * em outro lugar) e mostra o que o bot está fazendo (o servidor empurra o status a
 * cada 1 s por `@@event botui` enquanto a janela está aberta).
 *
 *   @botui <id> get                       -> ok|{rev, town, cfg, mobs, st}
 *   @botui <id> set <rev> semdano=0;rota=1;ign=1002,1063
 *                                         -> ok|{...} | erro|motivo | conflito|{...}
 *   @botui <id> on | off                  -> ok|{...} | erro|motivo
 *   @botui <id> menu 1|0                  -> ok  (liga/desliga o status ao vivo)
 *   @botui <id> usar <item> [<cid> 0|1]   -> ok|{l,e,kafra,g} (Usar na caçada, UsarNaCacada.js, #1340)
 *
 * Também exporta o BotIcon: botão fixo na HUD (fila dos ícones dos módulos, à esquerda do Selo), com um
 * ponto verde quando o bot está ligado. `@bot janela` no chat abre a janela.
 * Instalado por scripts/mochila/bot.py. Doc: ro-source/BOT-PROJECT.md (F3).
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import './UsarNaCacada.js';   // "Usar na caçada" no clique direito dos itens (#1340)
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import { itemIcon, searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { mountHotkeyControl, sameHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import { grupoEstado, aoMudar, moradoresNoMundo } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import { SLOT } from 'UI/Components/CozinhaWindow/CozinhaDados.js';   // espaço de buff das comidas e poções próprias (#1252)
import html from './BotWindow.html?raw';
import css from './BotWindow.css?raw';

const CMD = 'botui';
const BotWindow = new GUIComponent('BotWindow', css);
BotWindow.render = () => html;

const prefs = Preferences.get('BotWindow', { x: 220, y: 70, tab: 'cacada' }, 1.0);
/** #605: Sugerir pela fórmula ('f') ou pelo dano medido do Medidor de DPS ('m'). */
const sugPrefs = Preferences.get('BotSugerir', { by: 'm' }, 1.0);

// Abas que ainda não existem: em que fase chegam e o que vão ter.
const SOON = {
};

// Códigos de estado do servidor -> [o que aparece, a explicação].
const STATES = {
	desligado: ['Desligado', 'O bot está desligado: você controla o personagem. Ligue o Auto Caça para ele voltar a agir.'],
	'procurando-alvo': ['Procurando alvo', 'O bot está olhando em volta e ainda não escolheu um monstro.'],
	'indo-portal': ['Indo pelo portal', 'Os monstros da lista estão em outra sala deste mapa: o bot vai até o portal que leva até lá e entra nele.'],
	patrulhando: ['Indo até os monstros', 'Nenhum monstro da lista na tela: o bot anda até o próximo monstro vivo do mapa pelo caminho mais curto.'],
	'indo-ate-alvo': ['Indo até {alvo}', 'O bot escolheu {alvo} e está andando até ele.'],
	atacando: ['Atacando {alvo}', 'O bot está lutando contra {alvo}.'],
	'alvo-inalcancavel': ['Alvo fora de alcance', 'O monstro escolhido não tinha caminho (ou o bot não conseguiu acertá-lo). Ele procura outro.'],
	'alvo-imune': ['Alvo imune ao seu ataque', 'O elemento do seu ataque não fere esse monstro. O bot procura outro; ligue "Atacar mesmo sem causar dano" para bater assim mesmo.'],
	'sem-alvo-valido': ['Sem alvo válido', 'Nenhum monstro serve agora: estão desmarcados, escondidos, imunes ao seu ataque (ou às suas habilidades) ou longe demais. Revise a lista ou mude de mapa.'],
	'suspenso-manual': ['Pausado: você está no comando', 'Você mexeu no personagem, então o bot esperou. Ele volta sozinho 3 s depois do seu último comando.'],
	'usando-habilidade': ['Usando habilidade em {alvo}', 'O bot está usando as habilidades da aba Ataque, em rodízio.'],
	'habilidade-em-recarga': ['Habilidade em recarga', 'As habilidades da lista ainda estão em recarga. O bot usa de novo assim que ficarem prontas.'],
	'habilidade-recusada': ['O servidor recusou a habilidade', 'As habilidades não saíram neste alvo (silenciado, sem linha livre, falta de um requisito). O bot tenta de novo em alguns segundos ou vai para outro monstro.'],
	revelando: ['Revelando monstro escondido', 'Não há outro alvo por perto e um monstro da lista está escondido ao lado: o bot usou Ruwach ou Sight para ele aparecer.'],
	'sem-sp-para-habilidade': ['Sem SP para a habilidade', 'O SP não paga nenhuma habilidade da lista. O SP volta sozinho (ou com poção, na fase F5) e o bot usa de novo.'],
	'guardando-sp': ['Guardando SP para os buffs', 'O SP está abaixo do limite de "Guardar SP para os buffs" (aba Ataque): o bot não usa habilidade de ataque até o SP voltar.'],
	'condicao-da-habilidade': ['Condição da habilidade não vale agora', 'Todas as habilidades da lista estão fora por uma condição sua (HP do alvo, inimigos, efeito no alvo).'],
	'habilidade-vetada-na-area': ['Habilidade vetada na área', 'Há um monstro desmarcado ou MVP na área da habilidade: o bot espera ele sair ou usa outra.'],
	'habilidade-sem-efeito-elemento': ['Habilidades sem efeito neste elemento', 'As habilidades da lista não ferem o elemento deste monstro (ou o curam). O bot usa o ataque básico ou espera outro alvo.'],
	'habilidade-sem-arma': ['Habilidades não servem nesta arma', 'As habilidades da lista pedem outra arma ou munição. Equipe a certa ou mude a lista.'],
	'habilidade-sem-item': ['Falta item para as habilidades', 'As habilidades da lista gastam um item que não está na mochila.'],
	'sem-acao-viavel': ['Sem ação possível', 'Em "Só habilidades" o bot não usa o ataque básico, e nenhuma habilidade ligada da lista causa dano. Ponha uma habilidade de dano ou mude o modo de ataque.'],
	'recuperando-hp': ['Recuperando HP', 'A vida ficou abaixo do limite que você escolheu, então o bot bebeu uma poção.'],
	'recuperando-sp': ['Recuperando SP', 'O SP ficou abaixo do limite que você escolheu, então o bot bebeu uma poção.'],
	descansando: ['Descansando', 'O personagem sentou para recuperar HP ou SP, como você pediu. Levanta no limiar ou se for atacado.'],
	'usando-asa-de-mosca': ['Usando Asa de Mosca', 'Um dos gatilhos da Asa de Mosca disparou e o bot a usou para mudar de lugar.'],
	'mantendo-pocao-de-velocidade': ['Bebendo poção de velocidade', 'O efeito da poção acabou e o bot bebeu a próxima da lista.'],
	'revivido-pelo-token': ['Revivido pelo Token', 'O personagem caiu e o bot usou o Token de Siegfried para levantar ali mesmo.'],
	curando: ['Curando', 'Alguém ficou abaixo do limite de cura que você escolheu e o bot usou uma habilidade de cura.'],
	'mantendo-buffs': ['Mantendo buffs', 'Um buff acabou e o bot o renovou.'],
	'limpando-status': ['Limpando status', 'Alguém ficou com um status ruim e o bot usou a habilidade que tira.'],
	ressuscitando: ['Ressuscitando', 'Um aliado caiu ao alcance e o bot usou a ressurreição.'],
	'seguindo-lider': ['Seguindo o líder', 'O líder do grupo se afastou e o bot está indo até perto dele.'],
	apoiando: ['Apoiando o grupo', 'Postura "Só suporte": o bot só usa buffs e curas, sem atacar.'],
	recuando: ['Recuando', 'Postura "Dano à distância": um monstro colou em você e o bot recuou uns passos para atirar de longe.'],
	'preparando-municao': ['Trocando de munição', 'O bot está equipando a munição que mais fere este monstro.'],
	'sem-municao-compativel': ['Sem munição que fira o alvo', 'Nenhuma munição permitida da mochila fere este monstro. O bot procura outro alvo.'],
	'municao-fixa-indisponivel': ['Munição fixa acabou', 'A munição que você escolheu como fixa acabou. O bot não troca por outra sozinho.'],
	coletando: ['Coletando itens', 'Fora da luta, o bot está indo pegar um item do chão.'],
	vendendo: ['Vendendo (mochila pesada)', 'O peso passou do limite: o bot rodou o Auto Sell agora.'],
	'guardando-itens': ['Guardando itens no armazém', 'O bot rodou o Auto Store: guardou o excedente das regras "Guardar".'],
	repondo: ['Repondo do armazém', 'Fora da luta, o bot tirou do armazém o que as regras "Repor" pedem.'],
	explorando: ['Explorando (teste)', 'Modo de teste @bot explorar: anda até os monstros sem atacar.'],
	'sem-ap': ['Sem AP para a habilidade', 'As habilidades da lista gastam AP (4ª classe) e o AP acabou. O AP volta lutando; enquanto isso o bot usa o ataque básico.'],
	'habilidade-sem-montaria': ['Habilidades pedem falcão, montaria ou carrinho', 'As habilidades da lista pedem falcão, Peco, dragão, warg, Madogear, carrinho ou elemental. Monte ou chame o que falta.'],
	'sem-recurso': ['Faltam esferas, moedas ou zeny', 'As habilidades da lista gastam esferas, moedas, almas ou zeny e faltou. Com o gerador da classe aprendido (Summon Spirit Sphere, Flip Coin...) o bot repõe sozinho.'],
	'chegando-alcance': ['Chegando ao alcance da habilidade', 'A habilidade pronta alcança menos que o ataque básico: o bot para de bater de longe e chega perto para usá-la.'],
	'habilidade-alvo': ['Habilidades não servem neste alvo', 'As habilidades da lista só valem contra outro tipo de monstro (cura só fere morto-vivo; Divest só em chefe). O bot usa o ataque básico.'],
	'habilidade-perigosa': ['Habilidade perigosa esperando a hora', 'A habilidade perigosa da lista só sai com a proteção padrão valendo (HP alto, alvo chefe...). Veja a dica dela na aba Ataque.'],
	'esperando-combo': ['Esperando o combo', 'As habilidades da lista só saem depois de outra (combo) ou com um status que outra cria. O bot lança a de antes primeiro.'],
	'limite-zeny': ['Limite de zeny por hora', 'As habilidades que gastam zeny (Mammonite, Cart Termination...) já gastaram o limite da última hora (aba Ataque, Recursos da classe).'],
	'gerando-recurso': ['Gerando recurso', 'O bot está criando esferas, moedas ou amuletos para as habilidades da lista.'],
	'encantando-arma': ['Encantando a arma', 'O bot pôs na arma o elemento que mais fere este monstro (Endow, Aspersio, Mild Wind ou conversor).'],
	homunculo: ['Cuidando do homúnculo', 'O bot chamou de volta ou reviveu o homúnculo.'],
	cantando: ['Cantando', 'Uma canção ou dança está tocando para o grupo. Enquanto ela toca o jogo não deixa o ataque básico.'],
	invocando: ['Invocando', 'O bot invocou o elemental, robô, planta ou criatura da aba Suporte.'],
	escondido: ['Andando escondido', 'Furtividade ligada: o bot se esconde (Cloaking, Camouflage...) para chegar ao próximo monstro e sai ao chegar.'],
	'desligando-postura': ['Desligando a postura', 'Sem luta há alguns segundos: o bot desligou a alternância que gasta SP (Maximize Power, Gospel...) ou parou a canção.'],
	preso: ['Sem caminho até o alvo', 'Há monstro vivo da lista no mapa, mas a sala onde você está não tem caminho até ele (ex.: a saída é um portal de script). Em poucos segundos o bot usa a Asa de Mosca.'],
	'preso-asa': ['Sem caminho: usando a Asa', 'A sala não tinha caminho até os monstros vivos: o bot usou a Asa de Mosca e confere de novo onde caiu.'],
	'portal-script': ['Indo pelo portal da sala', 'Sem Asa de Mosca (ou mapa sem teleporte) e sem caminho até os monstros: o bot entra no portal da sala, que leva a outra parte do mapa.'],
	'indo-ponto': ['Indo para um ponto (teste)', 'Modo de teste @bot ir.']
};

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let ask = null;
let server = null;          // última resposta completa do servidor
let draft = null;           // { semdano, rota, ign: Set }
let live = null;            // último status (get ou @@event)
let alvo = null;            // #792: { cid, nome } = configurando um membro do grupo (pedidos com `para <cid>`); null = você
let papel = null;           // #806: 'jogo' | 'membro' = editando esse perfil do personagem (pedidos com `como <papel>`); null = o ativo
let busy = false;
let tab = prefs.tab || 'cacada';
let keepOpen = false;       // aberta pelo jogador e não fechada por ele: volta depois da Asa/troca de mapa
let paneScroll = 0;         // onde a rolagem estava quando a Asa desmontou a janela
const sprites = new Map();  // mob id -> { canvas, mob, box } (MobSprite do Bestiário: cabe inteiro no quadro)
const serverNames = new Map(); // nomes que o servidor manda (#266): monstros que a tabela do client não tem
let lastFrame = 0;

const root = () => BotWindow.getRoot();
const $ = s => root()?.querySelector(s);
const mobName = id => MonsterNameTable[id] || serverNames.get(+id) || `Monstro #${id}`;

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function message(text, kind) {
	const m = $('.bw-msg');
	if (!m) return;
	m.textContent = m.title = text || '';   // uma linha só: texto longo não aumenta o rodapé; inteiro no title e no aviso
	m.className = `bw-msg ${kind || ''}`;
	UiTheme.winResult(BotWindow, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}

/** #806: o que vale para o perfil que está sendo editado (o resto, como ligar o bot, é sempre do perfil ativo). */
const PAPEL_VERBOS = /^(get|set|sugerir|perfil-)/;
/** Linha do @botui; com um membro escolhido no seletor vai como `para <cid> ...` (o servidor responde na sua conexão). */
function linha(verb, text) {
	let l = text ? `${verb} ${text}` : verb;
	if (papel && PAPEL_VERBOS.test(verb)) l = `como ${papel} ${l}`;   // #806: o outro perfil do personagem
	return alvo ? `para ${alvo.cid} ${l}` : l;
}

async function request(verb, text, timeout = 6000) {
	if (!ask) throw new Error('Ponte com o servidor indisponível.');
	let raw;
	try {
		raw = await ask(CMD, linha(verb, text), timeout);
	} catch (e) {
		// Logo depois da Asa/troca de mapa o servidor ainda está no warp e o comando se perde: tenta de novo.
		if (!/no answer/.test(e.message)) throw e;
		await new Promise(r => setTimeout(r, 1000));
		raw = await ask(CMD, linha(verb, text), timeout);
	}
	const bar = raw.indexOf('|');
	const kind = bar < 0 ? raw : raw.slice(0, bar);
	const rest = bar < 0 ? '' : raw.slice(bar + 1);
	let data = null;
	if (rest.startsWith('{')) {
		try { data = JSON.parse(rest); } catch { data = null; }
	}
	return { kind, data, text: rest };
}

// ---------------------------------------------------------------------------
// Rascunho
// ---------------------------------------------------------------------------
const MAX_SKILLS = 8;
const slotFrom = a => ({ id: a[0], lv: a[1], on: !!a[2], hpmin: a[3], hpmax: a[4], emin: a[5], emax: a[6], efx: !!a[7], noele: !!a[8] });

const supFrom = a => ({ id: a[0], lv: a[1], on: !!a[2], dest: a[3], lim: a[4], boss: !!a[5], fill: !!a[6] });

function draftFrom(data) {
	const cfg = data?.cfg, atk = data?.atk;
	return {
		semdano: !!cfg?.semdano, rota: !!cfg?.rota, mvp: !!cfg?.mvp, mvpprio: !!cfg?.mvpprio, chefeprio: !!cfg?.chefeprio, volta: Number(cfg?.volta ?? 2), defender: cfg ? cfg.defender !== 0 : true, ign: new Set((cfg?.ign || []).map(Number)),
		modo: Number(atk?.modo || 0), gsp: Number(atk?.gsp || 0), ele: Number(atk?.ele ?? 50), dano: atk?.dano === undefined ? null : !!atk.dano, sk: (atk?.sk || []).map(slotFrom),
		...sobFrom(data?.sob), ...conFrom(data?.con),
		sup: (data?.sup?.sk || []).map(supFrom),
		postura: Number(data?.grp?.postura ?? 1), seguir: !!data?.grp?.seguir,
		raio: Number(data?.grp?.raio ?? 9), ajuda: !!data?.grp?.ajuda,   // #871
		luta: Number(data?.grp?.luta || 0), protege: !!data?.grp?.protege,   // #872
		mun: {
			on: !!data?.mun?.on, modo: Number(data?.mun?.modo || 0), fixa: Number(data?.mun?.fixa || 0),
			perm: (data?.mun?.perm || []).map(Number), pm: new Map((data?.mun?.pm || []).map(([m, i]) => [Number(m), Number(i)]))
		},
		col: { on: !!data?.col?.on, raio: Number(data?.col?.raio || 10), ign: (data?.col?.ign || []).map(Number) },
		fb: { mapa: String(data?.fb?.mapa || ''), fila: data?.fb ? !!data.fb.fila : true, morte: !!data?.fb?.morte },
		prep: {
			morte: Number(data?.prep?.morte || 0), max: Number(data?.prep?.max || 3),
			inicio: !!data?.prep?.inicio, manter: !!data?.prep?.manter,
			min: Number(data?.prep?.min || 0), hp: Number(data?.prep?.hp || 0),
			mapa: String(data?.prep?.mapa || 'arpg_hub'), npc: String(data?.prep?.npc || 'Master Buffer#hub')
		},
		moc: {
			on: data?.moc ? !!data.moc.on : true, x: Number(data?.moc?.x || 70), y: Number(data?.moc?.y || 85),
			acao: Number(data?.moc?.acao || 0), cidade: Number(data?.moc?.cidade || 0), repor: data?.moc ? !!data.moc.repor : true
		},
		// Classes (#480-#489): limite de zeny/h, encanto da arma, furtividade, homúnculo e a classe da última sugestão vista
		cls: {
			zeny: Number(data?.cls?.zeny ?? 50000), endow: !!data?.cls?.endow, conv: !!data?.cls?.conv,
			hide: !!data?.cls?.hide, hom: !!data?.cls?.hom, hate: !!data?.cls?.hate, feel: !!data?.cls?.feel
		},
		sugcls: Number(data?.cls?.sug || 0)
	};
}

function potFrom(a) {
	const v = a || [1, 1, 50, 0];
	return { on: !!v[0], any: !!v[1], pct: Number(v[2]) || 50, item: Number(v[3]) || 0 };
}
function sobFrom(sob) {
	const sit = sob?.sit || [0, 0, 100];
	const full = sob?.full || [0, 20, 20, 607];
	return {
		hp: potFrom(sob?.hp), sp: potFrom(sob?.sp),
		full: { on: !!full[0], hp: Number(full[1]) || 0, sp: Number(full[2]) || 0, item: Number(full[3]) || 607 },
		sit: { hp: Number(sit[0]) || 0, sp: Number(sit[1]) || 0, stand: Number(sit[2]) || 100 },
		nao: (sob?.nao || []).map(Number),
		token: sob ? !!sob.token : true
	};
}
function listFrom(a) {
	return { on: !!a?.[0], ids: (a?.[1] || []).map(Number) };
}
function conFrom(con) {
	const a = con?.asa || [0, 14, 0, 0, 0, 0];
	return {
		vel: listFrom(con?.vel), cura: listFrom(con?.cura), exp: listFrom(con?.exp), buf: listFrom(con?.buf),
		kafra: { on: con?.kafra ? !!con.kafra[0] : true, n: Number(con?.kafra?.[1]) || 3 },
		asa: { mvp: !!a[0], dist: Number(a[1]) || 14, hp: Number(a[2]) || 0, cercado: Number(a[3]) || 0, semalvo: Number(a[4]) || 0, reserva: Number(a[5]) || 0 }
	};
}

// Os dois grupos que o servidor grava (um pedido cada: a linha de comando tem limite de tamanho).
const huntKey = d => `defender=${d.defender ? 1 : 0};mvp=${d.mvp ? 1 : 0};semdano=${d.semdano ? 1 : 0};rota=${d.rota ? 1 : 0};ign=${[...d.ign].sort((a, b) => a - b).join(',')}`;
// Cada habilidade "id:nv:on:hpmin:hpmax:emin:emax:efeito:sem-elemento", sem os campos vazios do fim (cabe na linha).
function slotKey(s) {
	const v = [s.id, s.lv, s.on ? 1 : 0, s.hpmin, s.hpmax, s.emin, s.emax, s.efx ? 1 : 0, s.noele ? 1 : 0];
	const def = [null, 0, 1, -1, -1, -1, -1, 0, 0];
	while (v.length > 1 && v[v.length - 1] === def[v.length - 1]) v.pop();
	return v.join(':');
}
const atkKey = d => `modo=${d.modo};gsp=${d.gsp};ele=${d.ele};${d.dano === null ? '' : `dano=${d.dano ? 1 : 0};`}sk=${d.sk.map(slotKey).join('|')}`;
// "id:nv:on:destino:hp"; no fim, ":1" quando o buff é só em chefe/MVP e ":0:1" ou ":1:1" quando junta AP (#1745).
const supKey = d => `sup=${d.sup.map(x => `${x.id}:${x.lv}:${x.on ? 1 : 0}:${x.dest}:${x.lim}${x.fill ? `:${x.boss ? 1 : 0}:1` : x.boss ? ':1' : ''}`).join('|')}`;
const grpKey = d => `postura=${d.postura};seguir=${d.seguir ? 1 : 0};raio=${d.raio};ajuda=${d.ajuda ? 1 : 0};luta=${d.luta};protege=${d.protege ? 1 : 0}`;
const munKey = d => `mun=${d.mun.on ? 1 : 0}:${d.mun.modo}:${d.mun.fixa};perm=${d.mun.perm.join(',')};pm=${[...d.mun.pm].sort((a, b) => a[0] - b[0]).map(([m, i]) => `${m}-${i}`).join(',')}`;
const colKey = d => `col=${d.col.on ? 1 : 0}:${d.col.raio};cign=${d.col.ign.join(',')}`;
const fbKey = d => `fb=${d.fb.fila ? 1 : 0}:${d.fb.morte ? 1 : 0};fbmapa=${d.fb.mapa}`;
const prepKey = d => `prep=${d.prep.morte}:${d.prep.max}:${d.prep.inicio ? 1 : 0}:${d.prep.manter ? 1 : 0}:${d.prep.min}:${d.prep.hp};pmapa=${d.prep.mapa};pnpc=${d.prep.npc}`;
const mocKey = d => `moc=${d.moc.on ? 1 : 0}:${d.moc.x}:${d.moc.y}:${d.moc.acao}:${d.moc.cidade}:${d.moc.repor ? 1 : 0}`;
const potKey = p => `${p.on ? 1 : 0}:${p.any ? 1 : 0}:${p.pct}:${p.item}`;
const sobKey = d => `hp=${potKey(d.hp)};sp=${potKey(d.sp)};full=${d.full.on ? 1 : 0}:${d.full.hp}:${d.full.sp}:${d.full.item};sit=${d.sit.hp}:${d.sit.sp}:${d.sit.stand};token=${d.token ? 1 : 0}`;
const listKey = l => `${l.on ? 1 : 0}:${l.ids.join(',')}`;
const conKey = d => `vel=${listKey(d.vel)};cura=${listKey(d.cura)};exp=${listKey(d.exp)};asa=${d.asa.mvp ? 1 : 0}:${d.asa.dist}:${d.asa.hp}:${d.asa.cercado}:${d.asa.semalvo}:${d.asa.reserva}`;
const bufKey = d => `buf=${listKey(d.buf)};kafra=${d.kafra.on ? 1 : 0}:${d.kafra.n}`;
const naoKey = d => `nao=${d.nao.join(',')}`;
// Grupo próprio (#267): a linha da Caçada leva a lista de ignorados e não pode crescer (254 bytes por pedido).
const prioKey = d => `mvpprio=${d.mvpprio ? 1 : 0};chefeprio=${d.chefeprio ? 1 : 0};volta=${d.volta}`;  // #388: chefe no mesmo grupo; volta (s)
// Classes (#480, #485, #486, #488, #489): grupo próprio
const clsKey = d => `zeny=${d.cls.zeny};endow=${d.cls.endow ? 1 : 0}:${d.cls.conv ? 1 : 0};hide=${d.cls.hide ? 1 : 0};hom=${d.cls.hom ? 1 : 0};hate=${d.cls.hate ? 1 : 0};feel=${d.cls.feel ? 1 : 0};sugcls=${d.sugcls}`;

function dirtyGroups() {
	if (!server || !draft) return [];
	const s = draftFrom(server);
	const out = [];
	if (huntKey(s) !== huntKey(draft)) out.push(huntKey(draft));
	if (atkKey(s) !== atkKey(draft)) out.push(atkKey(draft));
	if (sobKey(s) !== sobKey(draft)) out.push(sobKey(draft));
	if (conKey(s) !== conKey(draft)) out.push(conKey(draft));
	if (bufKey(s) !== bufKey(draft)) out.push(bufKey(draft));
	if (naoKey(s) !== naoKey(draft)) out.push(naoKey(draft));
	if (prioKey(s) !== prioKey(draft)) out.push(prioKey(draft));
	if (supKey(s) !== supKey(draft)) out.push(supKey(draft));
	if (grpKey(s) !== grpKey(draft)) out.push(grpKey(draft));
	if (munKey(s) !== munKey(draft)) out.push(munKey(draft));
	if (colKey(s) !== colKey(draft)) out.push(colKey(draft));
	if (mocKey(s) !== mocKey(draft)) out.push(mocKey(draft));
	if (prepKey(s) !== prepKey(draft)) out.push(prepKey(draft));
	if (fbKey(s) !== fbKey(draft)) out.push(fbKey(draft));
	if (clsKey(s) !== clsKey(draft)) out.push(clsKey(draft));
	return out;
}
const isDirty = () => dirtyGroups().length > 0;

/** Guarda os nomes que vêm na lista de monstros (6º campo, #266). */
function learnNames(data) {
	for (const row of data?.mobs || [])
		if (row[5]) serverNames.set(+row[0], row[5]);
}

function accept(data, { keepDraft = false } = {}) {
	if (!data) return;
	server = data;
	learnNames(data);
	if (papel && data.editando && data.editando === data.papel) papel = null;   // #806: o escolhido virou o em uso
	drawPapel();
	live = data.st || live;
	if (!keepDraft || !draft) draft = draftFrom(data);
	draw();
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function drawTabs() {
	root().querySelectorAll('.bw-nav button').forEach(b => {
		b.classList.toggle('on', b.dataset.tab === tab);
		b.classList.toggle('soon', !!SOON[b.dataset.tab]);
	});
	const pane = SOON[tab] ? 'soon' : tab;
	root().querySelectorAll('.bw-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === pane));
	if (SOON[tab]) {
		$('.bw-soon-title').textContent = SOON[tab][0];
		$('.bw-soon-text').textContent = SOON[tab][1];
	}
}

function spriteFor(id) {
	let s = sprites.get(id);
	if (!s) {
		const canvas = el('canvas');
		canvas.width = 88;
		canvas.height = 88;
		s = { canvas, mob: null, box: null };
		sprites.set(id, s);
		loadMob(id).then(mob => {
			if (!mob) { sprites.delete(id); canvas.title = 'Sem imagem'; return; }
			s.mob = mob;
			s.box = bounds(mob, 0);
			drawMob(canvas, mob, { box: s.box });
		});
	}
	return s;
}

/** #1626: a caçada em andamento caça só estes alvos; a lista abaixo volta a valer quando ela acabar. O lugar é fixo, no título. */
function drawFoco() {
	const at = $('.bw-foco'), names = (server?.foco || []).map(mobName);
	at.textContent = names.length ? `Agora, pela caçada, só: ${names.join(', ')}` : '';
	at.title = names.length ? `${names.join(', ')}\nA lista abaixo volta a valer quando a caçada acabar ou se você mudar a lista.` : '';
}
function drawMobs() {
	const box = $('.bw-mobs');
	box.replaceChildren();
	drawFoco();
	const mobs = mobRows();
	if (!mobs.length) {
		box.append(el('div', 'bw-empty', server?.town ? 'Cidade: o bot não caça aqui.' : 'Nenhum monstro neste mapa.'));
		return;
	}
	mobs.sort((a, b) => (a.mvp - b.mvp) || a.lv - b.lv || mobName(a.id).localeCompare(mobName(b.id)));
	for (const mob of mobs) {
		const card = el('label', 'bw-mob');
		const check = el('input');
		check.type = 'checkbox';
		const text = el('div', 'bw-mob-text');
		text.append(el('b', '', mobName(mob.id)));
		if (mob.mvp && !draft.mvp) {
			card.classList.add('mvp');
			check.disabled = true;
			text.append(el('small', 'mvp', 'MVP · ligue "Caçar MVPs"'));
		} else {
			const on = !draft.ign.has(mob.id);
			check.checked = on;
			card.classList.toggle('off', !on);
			text.append(el('small', `bw-mob-n${mob.mvp ? ' mvp' : mob.chefe ? ' chefe' : ''}`, mobLine(mob)));
			check.addEventListener('change', () => {
				if (check.checked) draft.ign.delete(mob.id); else draft.ign.add(mob.id);
				card.classList.toggle('off', !check.checked);
				drawFoot();
			});
		}
		card.dataset.mob = mob.id;   // tooltip de monstro (#390) no lugar do title
		card.append(check, spriteFor(mob.id).canvas, text);
		box.append(card);
	}
}

function mobRows() {
	// 7º campo: chefe (#388, a mesma base do Álbum)
	return (server?.mobs || []).map(([id, alive, lv, mvp, due, , chefe]) => ({ id, alive, lv, mvp: !!mvp, chefe: !!chefe, due: due ?? -1 }));
}
function mobLine(mob) {
	return `${mob.mvp ? 'MVP · ' : mob.chefe ? 'Chefe · ' : ''}Nv ${mob.lv} · ${mob.alive ? `${mob.alive} vivo${mob.alive === 1 ? '' : 's'}` : mvpWait(mob.due)}`;
}

/**
 * Contador de vivos (#387): a lista de monstros só vinha no `get` (abrir a janela, teleporte, salvar), e o
 * status de 1 s não traz os vivos. Com a aba Caçada na tela, pede o `get` de novo a cada MOB_POLL_MS e troca
 * só os números (rascunho, marcações e rolagem ficam). Se a lista de monstros mudou, redesenha a lista.
 */
const MOB_POLL_MS = 4000;
let mobPolling = false;
setInterval(async () => {
	if (mobPolling || busy || !ask || !server || !BotWindow.__active || tab !== 'cacada' || document.hidden) return;
	mobPolling = true;
	try {
		const r = await request('get');
		if (r.kind !== 'ok' || !r.data?.mobs || !BotWindow.__active || busy) return;
		learnNames(r.data);
		const before = (server.mobs || []).map(m => m[0]).sort((a, b) => a - b).join(',');
		server.mobs = r.data.mobs;
		server.foco = r.data.foco;
		drawFoco();
		server.town = r.data.town;
		const now = server.mobs.map(m => m[0]).sort((a, b) => a - b).join(',');
		if (now !== before) { drawMobs(); return; }
		for (const mob of mobRows()) {
			const small = root().querySelector(`.bw-mob[data-mob="${mob.id}"] .bw-mob-n`);
			if (small) small.textContent = mobLine(mob);
		}
	} catch {
		// sem resposta: os números da tela continuam até a próxima vez
	} finally {
		mobPolling = false;
	}
}, MOB_POLL_MS);

/** MVP morto (relógio das Caçadas): quando nasce. */
function mvpWait(due) {
	if (due === -2) return 'outro do grupo nasce no lugar';
	if (due < 0) return '0 vivos';
	if (due < 60) return 'nascendo';
	const m = Math.ceil(due / 60);
	return m < 90 ? `nasce em ${m} min` : `nasce em ${Math.floor(m / 60)} h ${m % 60} min`;
}

function fill(template, alvo) {
	return template.replace(/\{alvo\}/g, alvo || 'o monstro');
}

function since(ms) {
	const s = Math.floor((ms || 0) / 1000);
	const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
	return h ? `${h} h ${m} min` : m ? `${m} min ${r} s` : `${r} s`;
}

function drawLive() {
	const st = live || { on: 0, s: 'desligado' };
	const alvo = st.t ? mobName(st.t) : '';
	const [label, why] = STATES[st.s] || [st.s, ''];
	const on = !!st.on;
	$('.bw-dot').className = `bw-dot ${on ? (st.s === 'suspenso-manual' ? 'paused' : 'on') : ''}`;
	$('.bw-live-text').textContent = fill(label, alvo);
	$('.bw-adv-state').textContent = fill(label, alvo);
	$('.bw-adv-why').textContent = fill(why, alvo);
	$('.bw-adv-since').textContent = on ? `Ligado há ${since(st.up)}.` : 'Bot desligado.';
	const set = (sel, v) => { $(sel).textContent = String(v ?? 0); };
	set('.bw-s-k', st.k);
	set('.bw-s-d', st.d);
	set('.bw-s-p', st.p);
	set('.bw-s-r', st.r);
	set('.bw-s-st', st.st);
	set('.bw-s-su', st.su);
	const hours = Math.max((st.up || 0) / 3600000, 1 / 60);
	const perHour = v => (on && st.up > 60000 ? Math.round((v || 0) / hours) : 0).toLocaleString('pt-BR');
	$('.bw-s-xh').textContent = perHour(st.xh);
	$('.bw-s-jh').textContent = perHour(st.jh);
	$('.bw-s-zh').textContent = `${(st.zh || 0).toLocaleString('pt-BR')} (${perHour(st.zh)}/h)`;
	$('.bw-s-id').textContent = since(st.id || 0);
	set('.bw-s-dt', st.dt);
	set('.bw-s-sw', st.sw);
	set('.bw-s-lo', st.lo);
	$('.bw-s-vn').textContent = `${(st.vn || 0).toLocaleString('pt-BR')} (${(st.vz || 0).toLocaleString('pt-BR')} z)`;
	$('.bw-s-gn').textContent = `${(st.gn || 0).toLocaleString('pt-BR')} / ${(st.rn || 0).toLocaleString('pt-BR')}`;
	if (st.pw !== undefined) $('.bw-moc-peso').textContent = `${st.pw}%`;
	set('.bw-s-pt', st.pt);
	set('.bw-s-w', st.w);
	set('.bw-s-it', st.it);
	$('.bw-s-c').textContent = st.c ? `${st.c}${st.sk ? ` (última: ${skillName(st.sk)})` : ''}` : '0';
	$('.bw-s-pos').textContent = st.m ? `${st.m} (${st.x}, ${st.y})` : '—';
	$('.bw-map').textContent = st.m || server?.map || '—';
	$('.bw-map').dataset.map = st.m || server?.map || '';
	const sw = $('.bw-on');
	if (!busy) sw.checked = on;
	sw.disabled = busy || !!alvo || (!!server?.town && !on);
	sw.closest('label').title = alvo ? (ehMorador(alvo.cid) ? `O bot de ${alvo.nome} liga sozinho quando ele vai em missão.` : `O bot de ${alvo.nome} liga e desliga pelo modo do grupo (Seguir, Solo, Parado).`)
		: server?.town && !on ? 'Cidade: o bot não liga aqui.' : 'Liga e desliga o bot';
	if (!alvo) BotIcon.update(on, st.s);
	if (draft && tab === 'ataque') {
		const mi = $('.bw-sk-mi');
		mi.hidden = !st.mi;
		if (st.mi) mi.textContent = `Acabou ${itemName(st.mi)}: a habilidade da lista que gasta esse item fica de fora até você repor.`;
	}
	if (draft && tab === 'avancado') drawDiag();
	if (draft && tab === 'ataque') {
		const pause = $('.bw-mun-pause');
		pause.hidden = !st.mp;
		if (st.mp) $('.bw-mun-pause-text').textContent = `Troca automática PAUSADA: você equipou ${itemName(st.mp)} à mão.`;
	}
}

function drawFoot() {
	const dirty = isDirty();
	$('.bw-save').disabled = busy || !dirty;
	$('.bw-discard').disabled = busy || !dirty;
	if (dirty && !busy && !$('.bw-msg').classList.contains('error')) message('Alterações não salvas.');
}

const MODE_HINT = [
	'O bot só usa o ataque básico da arma. As habilidades da lista ficam guardadas.',
	'O bot usa as habilidades da lista quando ficam prontas e o ataque básico entre elas (lutadores, arqueiros).',
	'O bot nunca usa o ataque básico: só as habilidades da lista, chegando no alcance delas (magos). Sem SP, ele espera.'
];
const KIND = ['No alvo', 'No chão', 'Em volta de você', 'Em você'];

// ---------------------------------------------------------------------------
// Catálogo de classes (#480): dicas por habilidade, "Sugerir pela classe", perigosas (#486), diagnóstico (#491)
// Guia por classe: ro-source/docs/classes/.
// ---------------------------------------------------------------------------
// Papéis: os mesmos bits do servidor (autocaca_classes.hpp).
const R = {
	TARGET: 1 << 0, AREA: 1 << 1, FINISH: 1 << 2, CBUFF: 1 << 3, OBUFF: 1 << 4, DEBUFF: 1 << 5, COMBO: 1 << 6, GEN: 1 << 7,
	DANGER: 1 << 8, HEALATK: 1 << 9, AMP: 1 << 10, ENDOW: 1 << 11, SONG: 1 << 12, SUMMON: 1 << 13, STEALTH: 1 << 14,
	STANCE: 1 << 15, UNDEAD: 1 << 16, DEMON: 1 << 17, BOSS: 1 << 18, KEEP: 1 << 19
};
const MOUNT = ['', 'pede escudo', 'pede Peco', 'pede falcão', 'pede carrinho', 'pede dragão', 'pede warg', 'pede montar no warg',
	'pede Madogear', 'pede elemental invocado', 'só escondido', 'pede postura do Star Emperor', 'pede montaria'];
const RES = ['', 'esfera', 'moeda', 'alma', 'servo', 'amuleto'];
// Perigosa: o que o bot faz por padrão (#486). O número vem do servidor (Danger).
const DANGER = [
	() => '',
	hp => `Custa HP: o bot só usa com o seu HP acima de ${hp}%.`,
	hp => `Bloqueia as poções: o bot só usa com o HP acima de ${hp}% e contra chefe/MVP.`,
	() => 'Gasta tudo (SP e esferas): o bot só usa em chefe/MVP ou com o alvo pela metade do HP.',
	() => 'Gasta zeny: o bot respeita o limite de zeny por hora (aba Ataque, Recursos da classe).',
	hp => `Prende você no lugar: o bot só usa contra chefe/MVP e com o HP acima de ${hp}%.`,
	() => 'Teleporta, se mata ou tira você do lugar: o bot nunca usa sozinho.'
];
const catOf = id => (server?.cat || []).find(c => c[0] === id);

/** Dicas curtas da habilidade ("pede falcão", "gasta 12 AP", "só depois de Estin"). */
function skillHints(id) {
	const c = catOf(id);
	if (!c) return [];
	const [, roles, ap, mount, zeny, res, after, danger, , , item, gives] = c;
	const out = [];
	if (after > 0) out.push(`só depois de ${skillName(after)}`);
	else if (after < 0) out.push(`pede ${skillName(-after)} antes (o bot lança)`);
	if (ap > 0) out.push(`gasta ${ap} AP`);
	if (gives > 0) out.push(`dá ${gives} AP`);
	if (mount) out.push(MOUNT[mount] || 'pede montaria');
	if (res) {
		const n = res % 100, t = RES[Math.floor(res / 100)] || 'recurso';
		out.push(`gasta ${n} ${t}${n > 1 ? 's' : ''}`);
	}
	if (zeny > 0) out.push(`gasta ${zeny.toLocaleString('pt-BR')} zeny`);
	if (item > 0) out.push(`gasta ${itemName(item)}`);
	if (roles & R.HEALATK) out.push((roles & R.DEMON) ? 'fere só morto-vivo e demônio' : 'fere só morto-vivo');
	else if (roles & R.UNDEAD) out.push((roles & R.DEMON) ? 'só em morto-vivo e demônio' : 'só contra morto-vivo');
	if (roles & R.BOSS) out.push('só em chefe/MVP');
	if (roles & R.AMP) out.push('sai logo antes do golpe forte');
	else if (roles & R.DEBUFF) out.push('debuff: uma vez por alvo');
	if (roles & R.GEN) out.push('gera recurso');
	if (roles & R.ENDOW) out.push('encanta a arma');
	if (roles & R.STEALTH) out.push('furtividade');
	if (roles & R.STANCE) out.push('ligada só lutando');
	if (roles & R.KEEP) out.push('postura: fica ligada');
	if (danger === 6) out.push('nunca no automático');
	else if (danger > 0 || (roles & R.DANGER)) out.push('perigosa');
	return out;
}

/** Texto da proteção padrão da perigosa ('' = não é perigosa). */
function dangerText(id) {
	const c = catOf(id);
	if (!c) return '';
	const [, roles, , , zeny, , , danger, , hpmin] = c;
	if (danger > 0) return DANGER[danger](hpmin);
	if ((roles & R.DANGER) && zeny > 0) return DANGER[4]();
	return '';
}

/** Linha de dicas embaixo do nome (o tooltip mostra a regra completa da perigosa). */
function appendHints(name, id) {
	const hints = skillHints(id);
	if (!hints.length) return;
	const h = el('small', `bw-hints${dangerText(id) ? ' warn' : ''}`, hints.join(' · '));
	h.title = [dangerText(id), ...hints].filter(Boolean).join('\n');
	name.append(h);
}

/** Confirmação dentro da janela (kit: ui-dialog, z-index 110). Resolve true no botão de confirmar; Esc ou fora cancela. */
let confirmClose = null;
function confirmBox(title, text, okLabel) {
	return new Promise(resolve => {
		const box = $('.bw-dialog');
		box.querySelector('h3').textContent = title;
		box.querySelector('p').textContent = text;
		box.querySelector('.bw-dialog-ok').textContent = okLabel;
		box.hidden = false;
		const done = v => {
			box.hidden = true;
			box.onclick = null;
			confirmClose = null;
			resolve(v);
		};
		box.onclick = e => {
			if (e.target === box || e.target.closest('.bw-dialog-cancel')) done(false);
			else if (e.target.closest('.bw-dialog-ok')) done(true);
		};
		confirmClose = () => done(false);
	});
}

/** "+ Usar" de uma perigosa pede confirmação mostrando a regra padrão (#486). */
async function addChecked(id, push) {
	const text = dangerText(id);
	if (text && !(await confirmBox(`${skillName(id)} é perigosa`, `${text} Pôr na lista assim mesmo?`, 'Pôr na lista'))) return;
	push();
}

/** #480: "Sugerir pela classe": o servidor monta com o que você aprendeu e a arma; vai para o rascunho (não salva). */
async function suggest(part) {
	if (!draft) return;
	try {
		message('Montando a sugestão para a sua classe...');
		const r = await request(sugPrefs.by === 'm' ? 'sugerir m' : 'sugerir');
		if (r.kind !== 'ok' || !r.data) throw new Error(r.text || 'Sem resposta.');
		const d = r.data;
		if (part !== 'sup') {
			draft.sk = (d.sk || []).map(slotFrom);
			draft.modo = Number(d.modo ?? draft.modo);
			if (draft.dano !== null) draft.dano = !!d.dano;   // #1730
		}
		if (part !== 'atk') draft.sup = (d.sup || []).map(supFrom);
		draft.sugcls = Number(d.cls || draft.sugcls);
		draw();
		const perig = (d.perig || []).map(skillName);
		const where = part === 'sup' ? 'Suporte' : part === 'atk' ? 'Ataque' : 'Ataque e Suporte';
		const med = d.med?.sk || [], got = med.filter(x => x[1] > 0), races = ['Amorfo', 'Morto-vivo', 'Bruto', 'Planta', 'Inseto', 'Peixe', 'Demônio', 'Humanoide', 'Anjo', 'Dragão'];
		const medText = !d.med ? '' : !med.length ? ' Sem alvo medido ainda: ordem pela fórmula.' : got.length
			? ` Ordem pelo dano medido contra ${races[d.med.race] || '?'} · ${['Pequeno', 'Médio', 'Grande'][d.med.size] || '?'} (${got.length} de ${med.length} skills medidas).`
			: ' Nenhuma skill com 5 usos medidos contra esse tipo: ordem pela fórmula.';
		const oneText = part !== 'sup' && d.hp1 ? ` Os monstros daqui (${Number(d.hp1).toLocaleString('pt-BR')} de HP) morrem num uso: primeiro as mais rápidas.` : '';
		const npcText = part !== 'atk' && d.npc ? ' Os buffs que o NPC do preparo já dá ficaram de fora.' : '';
		// #1850: a skill entra mesmo sem o consumível; aqui diz o que fazer ou comprar para ela sair
		const itens = [...new Set((d.falta || []).filter(f => part === 'sup' ? f[3] === 1 : part === 'atk' ? f[3] === 0 : true).map(f => f[1]))].map(itemName);
		const faltaText = itens.length ? ` Falta na mochila: ${itens.slice(0, 5).join(', ')}${itens.length > 5 ? ` e mais ${itens.length - 5}` : ''}. Sem isso, o bot pula essas skills.` : '';
		message(`Sugestão montada (${where}).${faltaText}${oneText || medText}${npcText} Confira e clique em Salvar.`
			+ (perig.length ? ` Perigosas que ficaram de fora: ${perig.slice(0, 4).join(', ')}${perig.length > 4 ? '...' : ''}.` : ''), 'ok');
	} catch (e) {
		message(`Não foi possível sugerir: ${e.message}`, 'error');
	}
}

/** Cartões da classe na aba Ataque: nome, aviso de classe nova e os recursos da classe. */
function drawCls() {
	const c = server?.cls || {};
	$('.bw-cls-name').textContent = c.nome || '—';
	const fresh = !!c.id && c.id !== draft.sugcls && (server?.learn || []).length > 0;
	$('.bw-cls-new').hidden = !fresh;
	$('.bw-cls-new-text').textContent = fresh ? `Você agora é ${c.nome}: há uma sugestão de configuração para a classe nova.` : '';
	const k = draft.cls;
	if (root().activeElement !== $('.bw-zeny')) $('.bw-zeny').value = String(k.zeny);
	$('.bw-endow').checked = k.endow;
	$('.bw-conv').checked = k.conv;
	$('.bw-conv').disabled = !k.endow;
	$('.bw-hide').checked = k.hide;
	$('.bw-hom').checked = k.hom;
	$('.bw-hate').checked = k.hate;
	$('.bw-feel').checked = k.feel;
	$('.bw-feel-row').hidden = !c.sg;   // #612: Feeling por mapa, mesma linha de classes
	$('.bw-hate-row').hidden = !c.sg;   // #612: só Star Gladiator, Star Emperor e Sky Emperor (quem tem o Hatred)
	$('.bw-hom-hint').textContent = c.temhom ? 'Você tem homúnculo.' : 'Você ainda não tem homúnculo (crie com o Embryo): a opção vale quando tiver.';
}

let diagNow = [];   // [id, vezes, motivo mais comum, segundos desde a última] (#491)
const WHY = ['—', 'conjurando', 'recarga', 'sem SP', 'guardando SP', 'longe do alvo', 'condição sua', 'arma ou munição errada', 'falta item',
	'monstro desmarcado na área', 'elemento não fere', 'lista vazia', 'sem AP', 'falta falcão/montaria/carrinho', 'faltam esferas/zeny',
	'alvo não serve', 'perigosa esperando', 'fora do combo', 'limite de zeny', 'o servidor recusou'];

/** Avançado: por que cada habilidade não saiu (#491). */
function drawDiag() {
	const box = $('.bw-diag');
	if (!box) return;
	box.replaceChildren();
	const st = live || {};
	const total = (st.tb || 0) + (st.ts || 0);
	$('.bw-diag-split').textContent = total
		? `Tempo de luta: ataque básico ${Math.round((st.tb || 0) * 100 / total)}% · habilidades ${Math.round((st.ts || 0) * 100 / total)}%.`
		: 'Ainda sem luta nesta sessão.';
	if (!diagNow.length) {
		const row = el('tr');
		const td = el('td', 'bw-empty', 'Nenhuma habilidade no rodízio (aba Ataque), ou o bot ainda não lutou.');
		td.colSpan = 4;
		row.append(td);
		box.append(row);
		return;
	}
	for (const [id, casts, why, ago] of diagNow) {
		const row = el('tr');
		const name = el('td');
		const img = el('img');
		img.alt = '';
		skillIcon(img, id);
		name.append(img, ` ${skillName(id)}`);
		row.append(name, el('td', '', casts ? `${casts}×` : 'não saiu'),
			el('td', '', ago >= 0 ? `há ${since(ago * 1000)}` : '—'),
			el('td', why >= 0 && why !== 2 ? 'warn' : '', why >= 0 ? WHY[why] || '?' : '—'));
		box.append(row);
	}
}


const skillName = id => DB.getSkillName(id) || SkillInfo[id]?.SkillName || `Habilidade #${id}`;
function skillIcon(img, id) {
	img.dataset.tipSkill = id; // tooltip de habilidade (#553) em todo ícone desta janela
	const file = SkillInfo[id]?.Name;
	if (file) Client.loadFile(`${DB.INTERFACE_PATH}item/${file}.bmp`, url => { if (url) img.src = url; });
}
const learnOf = id => (server?.learn || []).find(l => l[0] === id);

let eleNow = new Map();  // habilidade -> eficácia (%) contra o alvo atual
/** Selo da eficácia: Forte, Normal, Fraca ou Nula, pelo limite da aba (#129). */
function paintEle(span) {
	const pct = eleNow.get(Number(span.dataset.id));
	const s = draft?.sk?.find(x => x.id === Number(span.dataset.id));
	span.textContent = pct === undefined ? '' : `${pct}%`;
	span.className = 'bw-sk-ele' + (pct === undefined ? '' : pct <= 0 ? ' nula' : pct > 100 ? ' forte' : pct < (draft?.ele || 0) ? ' fraca' : '');
	span.title = pct === undefined ? '' : s?.noele || !draft?.ele ? `Contra o alvo atual: ${pct}% (sem prioridade por elemento)`
		: pct <= 0 ? `Contra o alvo atual: ${pct}%. Não fere: o bot não usa.`
		: pct > 100 ? `Contra o alvo atual: ${pct}%. Forte: sai primeiro.`
		: pct < draft.ele ? `Contra o alvo atual: ${pct}%. Fraca: só quando nenhuma melhor serve.` : `Contra o alvo atual: ${pct}%.`;
}

function condSummary(s) {
	const parts = [];
	if (s.hpmin >= 0 || s.hpmax >= 0) parts.push(`alvo ${s.hpmin >= 0 ? s.hpmin : 0}–${s.hpmax >= 0 ? s.hpmax : 100}% HP`);
	if (s.emin >= 0 || s.emax >= 0) parts.push(`${s.emin >= 0 ? s.emin : 0}–${s.emax >= 0 ? s.emax : '∞'} inimigos`);
	if (s.efx) parts.push('só sem o efeito');
	if (s.noele) parts.push('ignora o elemento');
	return parts.join(' · ');
}

function numberField(value, min, max, onChange) {
	const input = el('input');
	input.type = 'number';
	input.min = String(min);
	input.max = String(max);
	input.placeholder = '—';
	input.value = value >= 0 ? String(value) : '';
	input.addEventListener('change', () => {
		const raw = input.value.trim();
		const n = raw === '' ? -1 : Math.max(min, Math.min(max, Math.round(Number(raw))));
		input.value = n >= 0 ? String(n) : '';
		onChange(Number.isFinite(n) ? n : -1);
	});
	return input;
}

const openCond = new Set();  // habilidades com o editor de condições aberto

function drawSkillRow(s, i) {
	const info = learnOf(s.id);
	const row = el('div', `bw-sk${s.on ? '' : ' off'}`);
	const main = el('div', 'bw-sk-main');
	const img = el('img');
	img.alt = '';
	skillIcon(img, s.id);
	const name = el('div', 'bw-sk-name');
	name.append(el('b', '', skillName(s.id)));
	const detail = [];
	if (info) detail.push(`${KIND[info[2]] || ''} · alcance ${info[4]}`);
	const cond = condSummary(s);
	if (cond) detail.push(cond);
	const sub = el('small', '', detail.join(' · ') || ' ');
	if (!info) { sub.textContent = 'Você não tem mais esta habilidade: o bot pula'; sub.className = 'warn'; }
	else if (info[5] === 0) { sub.textContent = `${detail.join(' · ')} · pede outra arma/munição`; sub.className = 'warn'; }
	else if (info[5] === 2) { sub.textContent = `${detail.join(' · ')} · falta o item que ela gasta`; sub.className = 'warn'; }
	else if (info[5] === 3) { sub.textContent = `${detail.join(' · ')} · pede falcão, montaria ou carrinho`; sub.className = 'warn'; }
	else if (info[5] === 4) { sub.textContent = 'O bot nunca usa esta habilidade sozinho: tire da lista'; sub.className = 'warn'; }
	else if (!info[3]) sub.textContent += ' · não causa dano';
	name.append(sub);
	appendHints(name, s.id);

	const level = el('select');
	const max = info ? info[1] : Math.max(1, s.lv);
	level.append(new Option('Aprendido', '0'));
	for (let lv = 1; lv <= max; lv++) level.append(new Option(`Nv ${lv}`, String(lv)));
	level.value = String(Math.min(s.lv, max));
	level.title = 'Nível de uso: um nível menor gasta menos SP';
	level.addEventListener('change', () => { s.lv = Number(level.value); drawFoot(); });

	const condBtn = el('button', `bw-ico${openCond.has(s.id) || cond ? ' on' : ''}`, '⚙');
	condBtn.title = 'Condições';
	condBtn.addEventListener('click', () => { if (openCond.has(s.id)) openCond.delete(s.id); else openCond.add(s.id); drawAtk(); });

	const sw = el('label', 'bw-switch');
	const swIn = el('input');
	swIn.type = 'checkbox';
	swIn.checked = s.on;
	swIn.addEventListener('change', () => { s.on = swIn.checked; row.classList.toggle('off', !s.on); drawFoot(); });
	sw.append(swIn, el('i'));
	sw.title = s.on ? 'Ligada: o bot usa esta habilidade' : 'Desligada: o bot pula esta habilidade';

	const up = el('button', 'bw-ico', '↑');
	up.disabled = i === 0;
	up.title = 'Mover para cima';
	up.addEventListener('click', () => { [draft.sk[i - 1], draft.sk[i]] = [draft.sk[i], draft.sk[i - 1]]; drawAtk(); drawFoot(); });
	const down = el('button', 'bw-ico', '↓');
	down.disabled = i === draft.sk.length - 1;
	down.title = 'Mover para baixo';
	down.addEventListener('click', () => { [draft.sk[i + 1], draft.sk[i]] = [draft.sk[i], draft.sk[i + 1]]; drawAtk(); drawFoot(); });
	const del = el('button', 'bw-ico', '×');
	del.title = 'Tirar do rodízio';
	del.addEventListener('click', () => { draft.sk.splice(i, 1); openCond.delete(s.id); drawAtk(); drawFoot(); });

	// Eficácia contra o alvo atual (#129): atualizada pelo status ao vivo, sem redesenhar a lista
	const ele = el('span', 'bw-sk-ele');
	ele.dataset.id = String(s.id);
	paintEle(ele);
	main.append(el('span', 'bw-sk-n', String(i + 1)), img, name, ele, level, condBtn, sw, up, down, del);
	row.append(main);

	if (openCond.has(s.id)) {
		const box = el('div', 'bw-cond');
		const hp = el('label');
		hp.append('HP do alvo de', numberField(s.hpmin, 0, 100, n => { s.hpmin = n; drawFoot(); }), '% a',
			numberField(s.hpmax, 0, 100, n => { s.hpmax = n; drawFoot(); }), '%');
		const en = el('label');
		en.append('Monstros te atacando de', numberField(s.emin, 0, 30, n => { s.emin = n; drawFoot(); }), 'a',
			numberField(s.emax, 0, 30, n => { s.emax = n; drawFoot(); }));
		const fx = el('label');
		const fxIn = el('input');
		fxIn.type = 'checkbox';
		fxIn.checked = s.efx;
		fxIn.addEventListener('change', () => { s.efx = fxIn.checked; drawFoot(); });
		fx.append(fxIn, 'Só quando o efeito dela no alvo acabou');
		const ne = el('label');
		const neIn = el('input');
		neIn.type = 'checkbox';
		neIn.checked = s.noele;
		neIn.addEventListener('change', () => { s.noele = neIn.checked; drawFoot(); });
		ne.append(neIn, 'Ignorar o elemento: fica sempre na ordem da lista');
		box.append(hp, en, fx, ne, el('small', '', 'Vazio = sem limite.'));
		row.append(box);
	}
	return row;
}

function drawAtk() {
	drawCls();
	root().querySelectorAll('.bw-modes button').forEach(b => b.classList.toggle('on', Number(b.dataset.modo) === draft.modo));
	$('.bw-mode-hint').textContent = MODE_HINT[draft.modo] || '';
	$('.bw-sk-count').textContent = `${draft.sk.length} de ${MAX_SKILLS}`;

	const list = $('.bw-sk-list');
	list.replaceChildren();
	if (!draft.sk.length) list.append(el('div', 'bw-empty', 'Nenhuma habilidade na lista: o bot usa só o ataque básico (ou não ataca em "Só habilidades").'));
	draft.sk.forEach((s, i) => list.append(drawSkillRow(s, i)));

	const learn = $('.bw-sk-learn');
	learn.replaceChildren();
	const inList = new Set(draft.sk.map(s => s.id));
	// "CPO:" = habilidades dos companheiros (mod companion-party-overhaul): não são suas.
	const rest = (server?.learn || []).filter(l => !inList.has(l[0]) && !skillName(l[0]).startsWith('CPO:'));
	if (!rest.length) learn.append(el('div', 'bw-empty', (server?.learn || []).length ? 'Todas já estão na lista.' : 'Você ainda não tem habilidade de ataque.'));
	for (const [id, lv, kind, dmg, reach, gear] of rest) {
		const chip = el('div', 'bw-learn');
		const img = el('img');
		img.alt = '';
		skillIcon(img, id);
		const name = el('div', 'bw-sk-name');
		name.append(el('b', '', skillName(id)));
		const sub = el('small', gear === 1 ? '' : 'warn',
			gear === 0 ? 'pede outra arma' : gear === 2 ? 'falta o item' : gear === 3 ? 'pede falcão, montaria ou carrinho'
				: gear === 4 ? 'nunca no automático' : `${KIND[kind]} · Nv ${lv} · alcance ${reach}${dmg ? '' : ' · sem dano'}`);
		name.append(sub);
		appendHints(name, id);
		const add = el('button', 'bw-btn', '+ Usar');
		add.disabled = draft.sk.length >= MAX_SKILLS || gear === 4;
		add.title = gear === 4 ? 'O bot nunca usa esta habilidade sozinho (teleporta, se mata ou tira você do lugar).'
			: add.disabled ? `Até ${MAX_SKILLS} habilidades. Tire uma da lista para pôr outra.` : 'Pôr no fim do rodízio';
		add.addEventListener('click', () => addChecked(id, () => {
			draft.sk.push({ id, lv: 0, on: true, hpmin: -1, hpmax: -1, emin: -1, emax: -1, efx: false, noele: false });
			drawAtk();
			drawFoot();
		}));
		chip.append(img, name, add);
		learn.append(chip);
	}
	const noDamage = draft.modo === 2 && !draft.sk.some(s => s.on && learnOf(s.id)?.[3]);
	$('.bw-sk-warn').textContent = noDamage
		? 'Em "Só habilidades" o bot não usa o ataque básico, e nenhuma habilidade ligada da lista causa dano: ele vai ficar sem ação. Ponha uma habilidade de dano ou mude o modo.'
		: '';

	$('.bw-dano-on').checked = !!draft.dano;
	$('.bw-dano-on').disabled = draft.dano === null;   // servidor de antes da #1730
	$('.bw-ele-on').checked = draft.ele > 0;
	const eleSlider = $('.bw-ele');
	eleSlider.value = String(draft.ele > 0 ? draft.ele : Number(eleSlider.value) || 50);
	$('.bw-ele-val').textContent = `${eleSlider.value}%`;
	eleSlider.disabled = draft.ele === 0;
	eleSlider.closest('.bw-slider').classList.toggle('off', draft.ele === 0);

	$('.bw-gsp-on').checked = draft.gsp > 0;
	const slider = $('.bw-gsp');
	slider.value = String(draft.gsp > 0 ? draft.gsp : Number(slider.value) || 30);
	$('.bw-gsp-val').textContent = `${slider.value}%`;
	slider.disabled = draft.gsp === 0;
	slider.closest('.bw-slider').classList.toggle('off', draft.gsp === 0);
}

const itemName = id => DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
function itemImg(id) {
	const img = el('img');
	img.alt = '';
	itemIcon(id).then(url => { if (url) img.src = url; }).catch(() => {});
	return img;
}
function showItemInfo(id, event) {
	event?.preventDefault?.();
	event?.stopImmediatePropagation?.();
	ItemTooltip.hide?.();
	if (!DB.getItemInfo(id)) return;
	if (ItemInfo.uid === id && ItemInfo.__active) { ItemInfo.remove(); return; }
	ItemInfo.append();
	ItemInfo.uid = id;
	ItemInfo.setItem({ ITID: id, IsIdentified: 1, count: 1, type: DB.getItemInfo(id).type ?? 0 });
}
const invOf = key => (server?.inv?.[key] || []).map(([id, n, auto]) => ({ id, n, auto }));

function drawPot(key) {
	const box = $(`.bw-pot[data-pot="${key}"]`);
	const pot = draft[key];
	const label = key === 'hp' ? 'HP' : 'SP';
	box.replaceChildren();
	const sw = el('label', 'bw-switch');
	const on = el('input');
	on.type = 'checkbox';
	on.checked = pot.on;
	on.addEventListener('change', () => { pot.on = on.checked; drawSob(); drawFoot(); });
	sw.append(on, el('i'), el('span', '', `Poção de ${label}`));
	const sw2 = el('label', 'bw-switch');
	const any = el('input');
	any.type = 'checkbox';
	any.checked = pot.any;
	any.disabled = !pot.on;
	any.addEventListener('change', () => { pot.any = any.checked; drawFoot(); });
	sw2.append(any, el('i'), el('span', '', 'Automático (qualquer poção compatível)'));
	const sel = el('select', 'bw-sel');
	sel.disabled = !pot.on;
	sel.append(new Option('Qualquer poção compatível', '0'));
	const have = invOf(key);
	for (const { id, n } of have) {
		const never = draft.nao.includes(id);
		const opt = new Option(`${itemName(id)} (${never ? 'nunca usar' : n})`, String(id));
		opt.disabled = never;
		sel.append(opt);
	}
	if (pot.item && !have.some(h => h.id === pot.item)) sel.append(new Option(`${itemName(pot.item)} (acabou)`, String(pot.item)));
	sel.value = String(pot.item || 0);
	sel.addEventListener('change', () => { pot.item = Number(sel.value); drawFoot(); });
	const slider = el('div', `bw-slider${pot.on ? '' : ' off'}`);
	const txt = el('span');
	const val = el('b', '', `${pot.pct}%`);
	txt.append('Beber com ', val, ' ou menos');
	const range = el('input');
	range.type = 'range';
	range.min = '1';
	range.max = '99';
	range.value = String(pot.pct);
	range.disabled = !pot.on;
	range.addEventListener('input', () => { pot.pct = Number(range.value); val.textContent = `${pot.pct}%`; drawFoot(); });
	slider.append(txt, range);
	box.append(sw, sw2, el('p', 'bw-hint', 'Se a escolhida acabar, bebe outra compatível da mochila em vez de parar.'), sel, slider);
	if (!have.length) box.append(el('p', 'bw-hint', `Nenhuma poção de ${label} na mochila.`));
}

// Itens de cura da mochila: clicar marca "nunca usar". Os de porcentagem só saem se você os escolher acima.
function drawNever() {
	const box = $('.bw-nao');
	box.replaceChildren();
	const shown = new Map();
	for (const h of [...invOf('hp'), ...invOf('sp')]) shown.set(h.id, h);
	for (const id of draft.nao) if (!shown.has(id)) shown.set(id, { id, n: 0, auto: 1 });
	if (!shown.size) box.append(el('div', 'bw-empty', 'Nenhum item de cura na mochila.'));
	for (const { id, n, auto } of shown.values()) {
		const never = draft.nao.includes(id);
		const chip = itemChip(id, n, { note: never ? 'nunca usar' : auto ? `×${n}` : `×${n} · só se escolhido` });
		chip.classList.toggle('never', never);
		chip.addEventListener('click', () => {
			if (never) {
				draft.nao = draft.nao.filter(x => x !== id);
			} else {
				if (draft.nao.length >= 16) { message('No máximo 16 itens em "Nunca usar".', 'error'); return; }
				draft.nao.push(id);
				for (const k of ['hp', 'sp']) if (draft[k].item === id) draft[k].item = 0;
			}
			drawSob();
			drawFoot();
		});
		box.append(chip);
	}
}

function drawFull() {
	const f = draft.full;
	$('.bw-full-on').checked = f.on;
	const have = invOf('full');
	const sel = $('.bw-full-item');
	sel.replaceChildren();
	for (const { id, n } of have) sel.append(new Option(`${itemName(id)} (${n})`, String(id)));
	if (!have.some(x => x.id === f.item)) sel.append(new Option(`${itemName(f.item)} (acabou)`, String(f.item)));
	sel.value = String(f.item);
	sel.disabled = !f.on;
	const count = have.find(x => x.id === f.item)?.n || 0;
	$('.bw-full-preview').replaceChildren(itemImg(f.item), el('span', '', `${itemName(f.item)} · ${count} na mochila`));
	for (const key of ['hp', 'sp']) {
		$(`.bw-full-${key}`).value = String(f[key]);
		$(`.bw-full-${key}`).disabled = !f.on;
		$(`.bw-full-${key}-val`).textContent = f[key] ? `${f[key]}%` : 'desligado';
	}
}

// Último valor ligado de cada campo opcional (desligar = 0 no servidor; religar volta a este).
const prepMem = { min: 30, hp: 25 };

function drawFb() {
	const f = draft.fb;
	if (root().activeElement !== $('.bw-fb-mapa')) $('.bw-fb-mapa').value = f.mapa;
	$('.bw-fb-fila').checked = f.fila;
	$('.bw-fb-morte').checked = f.morte;
	root().querySelectorAll('.bw-fb .bw-switch').forEach(e => e.classList.toggle('off', !f.mapa));
}

function drawPrep() {
	const p = draft.prep;
	$('.bw-prep-morte').value = String(p.morte);
	$('.bw-prep-max').value = String(p.max);
	root().querySelectorAll('.bw-prep-maxl').forEach(e => e.classList.toggle('off', p.morte !== 1));
	$('.bw-prep-inicio').checked = p.inicio;
	$('.bw-prep-manter').checked = p.manter;
	$('.bw-prep-min-on').checked = p.min > 0;
	$('.bw-prep-min').value = String(p.min > 0 ? p.min : prepMem.min);
	$('.bw-prep-min').disabled = !(p.min > 0);
	$('.bw-prep-hp-on').checked = p.hp > 0;
	$('.bw-prep-hp').value = String(p.hp > 0 ? p.hp : prepMem.hp);
	$('.bw-prep-hp').disabled = !(p.hp > 0);
	if (document.activeElement !== $('.bw-prep-mapa') && root().activeElement !== $('.bw-prep-mapa')) $('.bw-prep-mapa').value = p.mapa;
	if (root().activeElement !== $('.bw-prep-npc')) $('.bw-prep-npc').value = p.npc;
	const buffs = server?.prep?.buffs;
	$('.bw-prep-buffs').textContent = buffs === undefined ? '—' : buffs ? 'ativos' : 'não ativos';
}

function drawSob() {
	drawPrep();
	drawPot('hp');
	drawPot('sp');
	drawNever();
	drawFull();
	for (const k of ['hp', 'sp']) {
		const v = draft.sit[k];
		$(`.bw-sit-${k}-on`).checked = v > 0;
		const range = $(`.bw-sit-${k}`);
		if (v > 0) range.value = String(v);
		range.disabled = v === 0;
		range.closest('.bw-slider').classList.toggle('off', v === 0);
		$(`.bw-sit-${k}-val`).textContent = `${range.value}%`;
	}
	$('.bw-stand').value = String(draft.sit.stand);
	$('.bw-stand-val').textContent = `${draft.sit.stand}%`;
	$('.bw-token').checked = draft.token;
	const tokens = server?.inv?.token || 0;
	$('.bw-token-hint').textContent = `Ao cair com um Token na mochila (você tem ${tokens}), o bot levanta você ali mesmo e segue (usa a Asa para sair dali, se tiver). Sem Token, o bot desliga e espera você.`;
}

function drawList(key) {
	const card = $(`.bw-card[data-list="${key}"]`);
	const list = draft[key];
	card.querySelector('.bw-list-on').checked = list.on;
	const box = card.querySelector('.bw-items');
	box.replaceChildren();
	const have = invOf(key);
	const shown = [...have];
	for (const id of list.ids) if (!shown.some(h => h.id === id)) shown.push({ id, n: 0 });
	if (!shown.length) {
		box.append(el('div', 'bw-empty', {
			vel: 'Nenhuma poção de velocidade na mochila (Concentração, Despertar, Fúria, Aceleração).',
			cura: 'Nenhum item que tire status na mochila (Poção Verde, Panaceia, Geleia Real, Água Benta, Erva Verde).',
			buf: 'Nenhum item de buff na mochila (comidas de atributo, poções de ATK/MATK, HIT/FLEE, resistência...).',
			exp: 'Nenhum bônus de EXP na mochila (Manual de Batalha, Chiclete, Manual de Classe).'
		}[key]));
		return;
	}
	// Comida com espaço próprio: uma ativa por espaço. Marcou duas do mesmo, a de trás é reserva (#1252).
	const SEAT = ['', 'prato', 'bebida', 'sobremesa', 'poção', 'lanche', 'revestimento'], seatOf = id => (key === 'buf' && SLOT[id]) || 0;
	const spare = id => seatOf(id) && list.ids.slice(0, list.ids.indexOf(id)).some(o => seatOf(o) === seatOf(id));
	for (const { id, n } of shown) {
		const order = list.ids.indexOf(id);
		const chip = el('button', `bw-item${order >= 0 ? ' on' : ''}`), seat = seatOf(id) ? `${SEAT[seatOf(id)]}${order >= 0 && spare(id) ? ' (reserva)' : ''} · ` : '';
		if (order >= 0) chip.append(el('em', '', String(order + 1)));
		chip.append(itemImg(id), el('span', '', itemName(id)), el('small', '', `${seat}${n ? `×${n}` : 'acabou'}`));
		ItemTooltip.attach(chip, id, { note: () => (order >= 0 ? `Marcado (${order + 1}º)${spare(id) ? ': reserva, entra quando o de antes acabar' : ''}: clique para tirar` : 'Clique para marcar (vai para o fim da ordem)') });
		chip.addEventListener('contextmenu', e => showItemInfo(id, e));
		chip.addEventListener('click', () => {
			if (order >= 0) list.ids.splice(order, 1);
			else if (list.ids.length < 16) list.ids.push(id);
			else { message('No máximo 16 itens na lista.', 'error'); return; }
			drawList(key);
			drawFoot();
		});
		box.append(chip);
	}
}

function drawCon() {
	drawList('vel');
	drawList('cura');
	drawList('exp');
	drawList('buf');
	$('.bw-kafra-on').checked = draft.kafra.on;
	$('.bw-kafra-n').value = String(draft.kafra.n);
	$('.bw-kafra-n').disabled = !draft.kafra.on;
	const a = draft.asa;
	const wing = server?.inv?.wing || [0, 0];
	$('.bw-wing-count').textContent = `${wing[0]} na mochila${wing[1] ? ' + infinita' : ''}`;
	$('.bw-asa-mvp').checked = a.mvp;
	const dist = $('.bw-asa-dist');
	if (![...dist.options].some(o => Number(o.value) === a.dist)) dist.append(new Option(`${a.dist} células`, String(a.dist)));
	dist.value = String(a.dist);
	dist.disabled = !a.mvp;
	root().querySelectorAll('.bw-asa-on').forEach(sw => {
		const k = sw.dataset.asa;
		sw.checked = a[k] > 0;
		const input = root().querySelector(`.bw-asa-v[data-asa="${k}"]`);
		input.disabled = a[k] === 0;
		if (a[k] > 0) input.value = String(a[k]);
		else if (!input.value) input.value = String({ hp: 20, cercado: 4, semalvo: 10 }[k]);
	});
	$('.bw-asa-reserva').value = String(a.reserva);
}

const SUP_CAT = ['BUFF', 'CURA', 'LIMPEZA', 'RESSURREIÇÃO', 'CHÃO', 'CANÇÃO', 'INVOCAÇÃO'];
const supWhere = info => (info[5] ? 'no chão, onde você está' : `alcance ${info[4]}${info[3] ? ' · só em você' : ''}`);
const MAX_SUP = 12;
const DEST = ['Em mim', 'No grupo', 'No líder', 'Eu + líder', 'No homúnculo'];
const supLearn = id => (server?.suplearn || []).find(l => l[0] === id);

function drawSupRow(x, i) {
	const info = supLearn(x.id);
	const row = el('div', `bw-sk${x.on ? '' : ' off'}`);
	const main = el('div', 'bw-sk-main');
	const img = el('img');
	img.alt = '';
	skillIcon(img, x.id);
	const name = el('div', 'bw-sk-name');
	const title = el('b');
	if (info) title.append(el('span', `bw-tag c${info[2]}`, SUP_CAT[info[2]]));
	title.append(skillName(x.id));
	name.append(title);
	name.append(el('small', info ? '' : 'warn', info ? supWhere(info) : 'Você não tem mais esta habilidade: o bot pula'));
	appendHints(name, x.id);

	const dest = el('select');
	const selfOnly = info ? !!info[3] : false;
	DEST.forEach((label, k) => { if (!selfOnly || k === 0) dest.append(new Option(label, String(k))); });
	dest.value = String(selfOnly ? 0 : x.dest);
	dest.title = 'Quem recebe';
	dest.addEventListener('change', () => { x.dest = Number(dest.value); drawFoot(); });

	const level = el('select');
	const max = info ? info[1] : Math.max(1, x.lv);
	level.append(new Option('Aprendido', '0'));
	for (let lv = 1; lv <= max; lv++) level.append(new Option(`Nv ${lv}`, String(lv)));
	level.value = String(Math.min(x.lv, max));
	level.addEventListener('change', () => { x.lv = Number(level.value); drawFoot(); });

	main.append(el('span', 'bw-sk-n', String(i + 1)), img, name, dest, level);
	if (info && info[2] === 1) {
		const lim = el('label', 'bw-cond');
		lim.style.cssText = 'border:0;padding:0;';
		lim.append('HP abaixo de', numberField(x.lim, 1, 99, n => { x.lim = n > 0 ? n : 60; drawFoot(); }), '%');
		main.append(lim);
	}
	if (info && info[2] === 0) {
		// Buff caro (Calamity Gale, 120 AP): só gasta lutando contra chefe/MVP.
		const boss = el('label', 'bw-cond bw-boss');
		boss.title = 'Só usa este buff lutando contra um chefe ou MVP (bom para buff que gasta muito AP ou SP)';
		const cb = el('input');
		cb.type = 'checkbox';
		cb.checked = !!x.boss;
		cb.addEventListener('change', () => { x.boss = cb.checked; drawFoot(); });
		boss.append(cb, 'Só em chefe/MVP');
		const opts = el('div', 'bw-sup-opts');
		opts.append(boss);
		const cost = Number(catOf(x.id)?.[2] || 0);
		if (cost > 0) {
			// #1745: quem dá AP passa na frente no rodízio, sem parar de atacar, até dar para usar este buff.
			const fill = el('label', 'bw-cond bw-boss');
			fill.title = `Junta ${cost} AP para este buff: quem dá AP sai primeiro, uma sim, outra não, e o resto do ataque segue. Quem gasta AP espera. Volta a juntar 3 minutos antes de o buff acabar.`;
			const fb = el('input');
			fb.type = 'checkbox';
			fb.checked = !!x.fill;
			fb.addEventListener('change', () => {
				x.fill = fb.checked;
				drawFoot();
				if (x.fill && !draft.sk.some(s => s.on && Number(catOf(s.id)?.[11] || 0) > 0))
					UiTheme.winToast(BotWindow, 'Nenhuma habilidade ligada na aba Ataque dá AP: ponha uma (a dica dela diz "dá AP").', 'warn');
			});
			fill.append(fb, 'Juntar AP');
			opts.append(fill);
		}
		main.append(opts);
	}
	const sw = el('label', 'bw-switch');
	const swIn = el('input');
	swIn.type = 'checkbox';
	swIn.checked = x.on;
	swIn.addEventListener('change', () => { x.on = swIn.checked; row.classList.toggle('off', !x.on); drawFoot(); });
	sw.append(swIn, el('i'));
	const up = el('button', 'bw-ico', '↑');
	up.disabled = i === 0;
	up.addEventListener('click', () => { [draft.sup[i - 1], draft.sup[i]] = [draft.sup[i], draft.sup[i - 1]]; drawSup(); drawFoot(); });
	const down = el('button', 'bw-ico', '↓');
	down.disabled = i === draft.sup.length - 1;
	down.addEventListener('click', () => { [draft.sup[i + 1], draft.sup[i]] = [draft.sup[i], draft.sup[i + 1]]; drawSup(); drawFoot(); });
	const del = el('button', 'bw-ico', '×');
	del.title = 'Tirar do suporte';
	del.addEventListener('click', () => { draft.sup.splice(i, 1); drawSup(); drawFoot(); });
	main.append(sw, up, down, del);
	row.append(main);
	return row;
}

function drawSup() {
	$('.bw-sup-count').textContent = `${draft.sup.length} de ${MAX_SUP}`;
	const list = $('.bw-sup-list');
	list.replaceChildren();
	if (!draft.sup.length) list.append(el('div', 'bw-empty', 'Nenhuma habilidade de suporte na lista.'));
	draft.sup.forEach((x, i) => list.append(drawSupRow(x, i)));
	const learn = $('.bw-sup-learn');
	learn.replaceChildren();
	const inList = new Set(draft.sup.map(x => x.id));
	const rest = (server?.suplearn || []).filter(l => !inList.has(l[0]) && !skillName(l[0]).startsWith('CPO:'));
	if (!rest.length) learn.append(el('div', 'bw-empty', (server?.suplearn || []).length ? 'Todas já estão na lista.' : 'Você ainda não tem habilidade de suporte.'));
	for (const info of rest) {
		const [id, lv, cat] = info;
		const chip = el('div', 'bw-learn');
		const img = el('img');
		img.alt = '';
		skillIcon(img, id);
		const name = el('div', 'bw-sk-name');
		const t = el('b');
		t.append(el('span', `bw-tag c${cat}`, SUP_CAT[cat]), skillName(id));
		name.append(t, el('small', '', `Nv ${lv} · ${supWhere(info)}`));
		appendHints(name, id);
		const add = el('button', 'bw-btn', '+ Usar');
		add.disabled = draft.sup.length >= MAX_SUP;
		add.addEventListener('click', () => addChecked(id, () => {
			draft.sup.push({ id, lv: 0, on: true, dest: 0, lim: 60, boss: false, fill: false });
			drawSup();
			drawFoot();
		}));
		chip.append(img, name, add);
		learn.append(chip);
	}
}

const POSTURES = [
	['Tanque', 'Protege o grupo: quem ataca um aliado vira alvo antes, como se atacasse você.'],
	['Dano corpo a corpo', 'Aproxima e ataca (o padrão).'],
	['Dano à distância', 'Ataca de longe: se um monstro colar em você e sua arma alcança longe, recua uns passos.'],
	['Suporte e ataque', 'Cura e buffs primeiro (buff até no meio da luta), depois ataca.'],
	['Só suporte', 'Cura e buffs, nunca ataca. Segue o líder do grupo.']
];

function drawGrp() {
	const box = $('.bw-postures');
	box.replaceChildren();
	POSTURES.forEach(([title, desc], k) => {
		const b = el('button', `bw-posture${draft.postura === k ? ' on' : ''}`);
		const text = el('div');
		text.append(el('b', '', title), el('small', '', desc));
		b.append(el('i'), text);
		b.addEventListener('click', () => { draft.postura = k; drawGrp(); drawFoot(); });
		box.append(b);
	});
	$('.bw-seguir').checked = draft.seguir || draft.postura === 4;
	$('.bw-seguir').disabled = draft.postura === 4;
	$('.bw-grp-raio').value = String(draft.raio);   // #871
	$('.bw-grp-raio-v').textContent = String(draft.raio);
	$('.bw-grp-ajuda').checked = draft.ajuda || draft.luta === 1;
	$('.bw-grp-ajuda').disabled = draft.luta === 1;   // #872: o Defensor sempre ajuda quem ele segue
	root().querySelectorAll('[data-luta]').forEach(b => b.classList.toggle('on', +b.dataset.luta === draft.luta));
	$('.bw-grp-protege').checked = draft.protege;
	$('.bw-grp-protege').closest('.bw-row').classList.toggle('off', draft.luta !== 1);
	$('.bw-grp-protege').disabled = draft.luta !== 1;
	const g = server?.grp || {};
	$('.bw-party-info').textContent = !g.party
		? 'Você não está num grupo: os destinos "No grupo" e "No líder" do Suporte valem quando estiver. Os companheiros contam como grupo.'
		: `${g.here || 1} do grupo neste mapa${g.lead ? ' · você é o líder' : ''}. Os bots do grupo podem bater no mesmo monstro.${g.hom ? ' Seu homúnculo pode receber suporte.' : ''}`;
}

const ELE = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombrio', 'Fantasma', 'Maldito'];

function itemChip(id, n, { on = false, order = -1, note = '', removable = false } = {}) {
	const chip = el('button', `bw-item${on ? ' on' : ''}`);
	if (order >= 0) chip.append(el('em', '', String(order + 1)));
	chip.append(itemImg(id), el('span', '', itemName(id)));
	if (note) chip.append(el('small', '', note));
	if (removable) chip.append(el('span', 'bw-x', '×'));
	ItemTooltip.attach(chip, id);
	chip.addEventListener('contextmenu', e => showItemInfo(id, e));
	return chip;
}

function drawMun() {
	const m = draft.mun;
	const inv = (server?.invmun || []).map(([id, n, ele]) => ({ id, n, ele }));
	$('.bw-mun-on').checked = m.on;
	root().querySelectorAll('input[name="bw-mun-modo"]').forEach(r => { r.checked = Number(r.value) === m.modo; r.disabled = !m.on; });
	const fixa = $('.bw-mun-fixa');
	fixa.replaceChildren();
	fixa.append(new Option('— escolha —', '0'));
	for (const a of inv) fixa.append(new Option(`${itemName(a.id)} (${a.n})`, String(a.id)));
	if (m.fixa && !inv.some(a => a.id === m.fixa)) fixa.append(new Option(`${itemName(m.fixa)} (acabou)`, String(m.fixa)));
	fixa.value = String(m.fixa || 0);
	fixa.disabled = !m.on || m.modo !== 1;

	const st = live || {};
	const pause = $('.bw-mun-pause');
	pause.hidden = !st.mp;
	if (st.mp) $('.bw-mun-pause-text').textContent = `Troca automática PAUSADA: você equipou ${itemName(st.mp)} à mão.`;
	$('.bw-mun-now').textContent = inv.length
		? `Munição atual: ${st.am ? itemName(st.am) : 'nenhuma'}`
		: 'Nenhuma munição na mochila que sirva na arma equipada (flecha para arco, bala/esfera para arma de fogo, shuriken/kunai para ninja).';

	const perm = $('.bw-mun-perm');
	perm.replaceChildren();
	const shown = [...inv];
	for (const id of m.perm) if (!shown.some(a => a.id === id)) shown.push({ id, n: 0, ele: 0 });
	if (!shown.length) perm.append(el('div', 'bw-empty', 'Nenhuma.'));
	for (const a of shown) {
		const on = m.perm.includes(a.id);
		const chip = itemChip(a.id, a.n, { on, note: `${ELE[a.ele] || ''}${a.n ? ` ×${a.n}` : ' · acabou'}` });
		chip.addEventListener('click', () => {
			if (on) m.perm = m.perm.filter(x => x !== a.id); else m.perm.push(a.id);
			drawMun();
			drawFoot();
		});
		perm.append(chip);
	}

	const rules = $('.bw-mun-rules');
	rules.replaceChildren();
	const mobs = (server?.mobs || []).filter(x => !x[3]).map(x => x[0]);
	for (const mob of new Set([...mobs, ...m.pm.keys()])) {
		const row = el('div', 'bw-rule');
		const nameEl = el('span', '', mobName(mob));
		nameEl.dataset.mob = mob;
		row.append(nameEl);
		const sel = el('select', 'bw-sel');
		sel.append(new Option('Como o geral', '0'));
		for (const a of inv) sel.append(new Option(itemName(a.id), String(a.id)));
		const cur = m.pm.get(mob) || 0;
		if (cur && !inv.some(a => a.id === cur)) sel.append(new Option(`${itemName(cur)} (acabou)`, String(cur)));
		sel.value = String(cur);
		sel.disabled = !m.on;
		sel.addEventListener('change', () => {
			const v = Number(sel.value);
			if (v) m.pm.set(mob, v); else m.pm.delete(mob);
			drawFoot();
		});
		row.append(sel);
		rules.append(row);
	}
	if (!rules.children.length) rules.append(el('div', 'bw-empty', 'Nenhum monstro neste mapa.'));
}

function drawCol() {
	const c = draft.col;
	$('.bw-col-on').checked = c.on;
	$('.bw-col-raio').value = String(c.raio);
	$('.bw-col-val').textContent = String(c.raio);
	$('.bw-col-raio').closest('.bw-slider').classList.toggle('off', !c.on);
	const box = $('.bw-col-ign');
	box.replaceChildren();
	if (!c.ign.length) box.append(el('div', 'bw-empty', 'Nenhum item ignorado: o bot pega tudo dentro do raio.'));
	for (const id of c.ign) {
		const chip = itemChip(id, 0, { removable: true });
		chip.title = 'Clique para deixar de ignorar';
		chip.addEventListener('click', () => { c.ign = c.ign.filter(x => x !== id); drawCol(); drawFoot(); });
		box.append(chip);
	}
	drawColSearch();
}

// Cidades do @go (o número é o do comando; 0 aqui = ponto de save).
const GO_CITIES = [
	[0, 'Prontera'], [1, 'Morroc'], [2, 'Geffen'], [3, 'Payon'], [4, 'Alberta'], [5, 'Izlude'], [6, 'Al de Baran'],
	[7, 'Lutie'], [8, 'Comodo'], [9, 'Juno'], [10, 'Amatsu'], [11, 'Gonryun'], [12, 'Umbala'], [13, 'Niflheim'],
	[14, 'Louyang'], [17, 'Jawaii'], [18, 'Ayothaya'], [19, 'Einbroch'], [20, 'Lighthalzen'], [21, 'Einbech'],
	[22, 'Hugel'], [23, 'Rachel'], [24, 'Veins'], [25, 'Moscovia']
];

function drawMoc() {
	const m = draft.moc;
	$('.bw-moc-on').checked = m.on;
	$('.bw-moc-x').value = String(m.x);
	$('.bw-moc-xv').textContent = String(m.x);
	$('.bw-moc-y').value = String(m.y);
	$('.bw-moc-yv').textContent = String(m.y);
	$('.bw-moc-acao').value = String(m.acao);
	const sel = $('.bw-moc-cidade');
	if (!sel.options.length) {
		const save = server?.moc?.save ? ` (${server.moc.save})` : '';
		sel.append(new Option(`Ponto de save${save}`, '0'));
		for (const [n, name] of GO_CITIES) sel.append(new Option(name, String(n + 1)));
	}
	sel.value = String(m.cidade);
	$('.bw-moc-cidl').classList.toggle('off', m.acao === 1);
	$('.bw-moc-repor').checked = m.repor;
	root().querySelectorAll('.bw-moc-s').forEach(e => e.classList.toggle('off', !m.on));
	if (server?.moc?.peso !== undefined && $('.bw-moc-peso').textContent === '—') $('.bw-moc-peso').textContent = `${server.moc.peso}%`;
}

function drawColSearch() {
	const res = $('.bw-col-res');
	res.replaceChildren();
	const q = $('.bw-col-q').value.trim().replace(/^#/, '');
	if (q.length < 2) return;
	const found = searchItems(q, 40).filter(it => !draft.col.ign.includes(it.id));
	if (!found.length) res.append(el('div', 'bw-empty', 'Nenhum item com esse nome.'));
	for (const it of found) {
		const chip = itemChip(it.id, 0, { note: '+ ignorar' });
		chip.addEventListener('click', () => {
			if (draft.col.ign.length >= 16) { message('No máximo 16 itens ignorados.', 'error'); return; }
			draft.col.ign.push(it.id);
			drawCol();
			drawFoot();
		});
		res.append(chip);
	}
}

let confirmDel = null;
function drawProf() {
	const list = $('.bw-prof-list');
	list.replaceChildren();
	const perfis = server?.perfis || [];
	const active = server?.perfil || '';
	if (!perfis.length) list.append(el('div', 'bw-empty', 'Nenhum perfil salvo.'));
	for (const [slug, nome] of perfis) {
		const row = el('div', `bw-prof${slug === active ? ' on' : ''}`);
		row.append(el('b', '', nome));
		if (slug === active) row.append(el('small', '', 'em uso'));
		const load = el('button', 'bw-btn', 'Carregar');
		load.addEventListener('click', () => profAction('aplicar', slug, `Perfil "${nome}" carregado.`));
		const ren = el('button', 'bw-btn', 'Renomear');
		ren.addEventListener('click', () => {
			const novo = $('.bw-prof-name').value.trim();
			if (!novo) { message('Digite o nome novo no campo abaixo e clique em Renomear de novo.', 'error'); $('.bw-prof-name').focus(); return; }
			profAction('renomear', `${slug} ${novo}`, `Perfil renomeado para "${novo}".`);
		});
		const del = el('button', `bw-btn danger${confirmDel === slug ? ' confirm' : ''}`, confirmDel === slug ? 'Confirmar' : 'Excluir');
		del.addEventListener('click', () => {
			if (confirmDel !== slug) { confirmDel = slug; drawProf(); return; }
			confirmDel = null;
			profAction('excluir', slug, `Perfil "${nome}" excluído.`);
		});
		row.append(load, ren, del);
		list.append(row);
	}
	const sel = $('.bw-profile-sel');
	sel.replaceChildren();
	sel.append(new Option(perfis.length ? (active ? '' : 'Nenhum perfil em uso') : 'Nenhum perfil salvo', ''));
	for (const [slug, nome] of perfis) sel.append(new Option(nome, slug));
	sel.value = active;
	if (!active) sel.options[0].textContent = perfis.length ? 'Nenhum perfil em uso' : 'Nenhum perfil salvo';
}

async function profAction(action, arg, okText) {
	if (busy) return;
	if (action !== 'excluir' && action !== 'renomear' && isDirty()) {
		message('Há alterações não salvas: salve ou descarte antes de usar os perfis.', 'error');
		drawProf();
		return;
	}
	busy = true;
	try {
		const r = await request(`perfil-${action}`, arg);
		busy = false;
		if (r.kind === 'ok') {
			accept(r.data);
			message(okText, 'ok');
		} else {
			message(r.text || 'Não foi possível.', 'error');
		}
	} catch (e) {
		message(e.message, 'error');
	} finally {
		busy = false;
		drawFoot();
	}
}

/** "Priorizar MVPs" (#267) só vale com "Caçar MVPs" ligado. */
function drawPrio() {
	$('.bw-mvpprio').checked = draft.mvpprio;
	$('.bw-mvpprio').disabled = !draft.mvp;
	$('.bw-mvpprio-card').classList.toggle('bw-faded', !draft.mvp);
	$('.bw-chefeprio').checked = draft.chefeprio;   // #388: vale sozinho (chefe não precisa de "Caçar MVPs")
	if (root().activeElement !== $('.bw-volta')) $('.bw-volta').value = String(draft.volta);
}

function draw() {
	if (!BotWindow.__active || !draft) return;
	drawWho();
	drawTabs();
	$('.bw-semdano').checked = draft.semdano;
	$('.bw-mvp').checked = draft.mvp;
	drawPrio();
	drawFb();
	$('.bw-defender').checked = draft.defender;
	drawKeys();
	$('.bw-rota').checked = draft.rota;
	drawMobs();
	drawAtk();
	drawSob();
	drawCon();
	drawSup();
	drawGrp();
	drawMun();
	drawCol();
	drawMoc();
	drawProf();
	drawDiag();
	drawLive();
	drawFoot();
}

// O sprite de cada monstro, desenhado a cada quadro enquanto a aba Caçada está à vista.
function renderSprites() {
	if (!BotWindow.__active || tab !== 'cacada') return;
	const now = Date.now();
	if (now - lastFrame < 100) return;
	lastFrame = now;
	for (const { canvas, mob, box } of sprites.values())
		if (mob && canvas.isConnected) drawMob(canvas, mob, { box, time: now });
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------
async function load(quiet) {
	try {
		const r = await request('get');
		if (r.kind !== 'ok') throw new Error(r.text || 'Resposta inesperada.');
		accept(r.data);
		if (!quiet) message('');
	} catch (e) {
		message(`${e.message} Feche e abra a janela para tentar de novo.`, 'error');
	}
}

async function save() {
	if (!isDirty() || busy) return true;
	busy = true;
	drawFoot();
	message('Salvando...');
	try {
		// Um pedido por grupo alterado (Caçada, Ataque), em sequência, cada um com a revisão
		// que o anterior devolveu. O rascunho fica até o último dar certo.
		const mine = draft;
		let rev = server.rev;
		let last = null;
		for (const body of dirtyGroups()) {
			const r = await request('set', `${rev} ${body}`);
			if (r.kind === 'conflito') {
				busy = false;
				accept(r.data);
				message('A configuração mudou em outro lugar (ex.: pelo chat). Recarreguei a versão do servidor; refaça a mudança.', 'error');
				return false;
			}
			if (r.kind !== 'ok' || !r.data) {
				busy = false;
				if (last) accept(last, { keepDraft: true });
				draft = mine;
				message(r.text || 'Não foi possível salvar.', 'error');
				return false;
			}
			last = r.data;
			rev = r.data.rev;
		}
		busy = false;
		if (last) accept(last);
		message('Salvo.', 'ok');
		return true;
	} catch (e) {
		busy = false;
		message(e.message, 'error');
		return false;
	} finally {
		busy = false;
		drawFoot();
	}
}

async function toggleOn(want) {
	if (busy) return;
	if (want && isDirty() && !(await save())) {
		drawLive();
		return;
	}
	busy = true;
	message(want ? 'Ligando...' : 'Desligando...');
	try {
		const r = await request(want ? 'on' : 'off');
		busy = false;
		if (r.kind === 'ok') {
			accept(r.data, { keepDraft: true });
			message(want ? 'Bot ligado.' : 'Bot desligado.', 'ok');
		} else {
			message(r.text || 'Não foi possível.', 'error');
		}
	} catch (e) {
		message(e.message, 'error');
	} finally {
		busy = false;
		drawLive();
		drawFoot();
	}
}

// ---------------------------------------------------------------------------
// Ciclo de vida
// ---------------------------------------------------------------------------
BotWindow.setTransport = fn => { ask = fn; };
/** Pedido de outra peça ao Auto Caça, sempre do personagem que você controla (UsarNaCacada, #1340). */
BotWindow.pedir = linha => ask ? ask(CMD, linha, 8000) : Promise.reject(Error('Ponte com o servidor indisponível.'));
/** A configuração mudou por fora: relê, se não houver nada por salvar. */
BotWindow.recarregar = () => { if (BotWindow.__active && !isDirty() && !busy) load(true); };

/** Liga o Auto Caça de quem você controla, com o aviso no chat (Viagem: religar ao voltar ao farm, #1714). */
BotWindow.ligar = () => toggleFromKey(true);

/** Bot ligado agora (último status do servidor). A celebração de carta (#415) não espera o fim da luta com o bot jogando. */
BotWindow.isOn = () => !!live?.on;

/** `@@event botui <json>`: status ao vivo, ou {"open":1} (@bot janela). */
BotWindow.serverEvent = function (text) {
	let data;
	try { data = JSON.parse(text); } catch { return; }
	if (data.open) { this.open(); return; }
	if (data.falta) {   // #1340: a comida da lista acabou na mochila e na Kafra
		const [, id, quem] = data.falta, img = el('span');
		img.append(itemImg(id));
		NotifyCenter.aviso({ icon: img, title: `Acabou: ${itemName(id)}`, text: `${quem} ficou sem, e não há mais na Kafra.`, click: () => BotWindow.open() });
		return;
	}
	if (alvo) return;   // #792: o status ao vivo é do personagem que você controla; o do membro vem pelo get
	if (data.dg) {  // diagnóstico por habilidade (linha própria, #491)
		diagNow = data.dg;
		if (this.__active && tab === 'avancado') drawDiag();
		return;
	}
	if (data.ef) {  // eficácia das habilidades contra o alvo (linha própria, #129)
		eleNow = new Map(data.ef);
		if (this.__active) root().querySelectorAll('.bw-sk-ele').forEach(paintEle);
		return;
	}
	// O status chega em várias linhas, cada uma com parte dos campos (limite de 255 letras, #150): junta ao último.
	live = { ...(live || {}), ...data };
	if (this.__active) drawLive();
	else BotIcon.update(!!live.on, live.s);
};

BotWindow.open = async function () {
	keepOpen = true;
	if (!this.__active) this.append();
	message('Carregando...');
	await load();
	request('menu', '1').catch(() => {});
};

/**
 * Volta depois da Asa/troca de mapa (a troca desmonta toda a interface): na hora, como o Mercado,
 * com o que já estava na tela (rascunho não salvo incluso) e a rolagem onde você estava. A
 * atualização do servidor vem depois, em silêncio, quando o mapa já assentou.
 */
BotWindow.reopen = function () {
	if (this.__active) return;
	this.append();
	draw();
	const panes = $('.bw-panes');
	if (panes) {
		panes.scrollTop = paneScroll;
		requestAnimationFrame(() => { panes.scrollTop = paneScroll; });
	}
	clearTimeout(refreshTimer);
	refreshTimer = setTimeout(async () => {
		if (!this.__active) return;
		try {
			const r = await request('get');
			if (r.kind === 'ok' && this.__active) {
				const top = $('.bw-panes')?.scrollTop ?? 0;
				accept(r.data, { keepDraft: isDirty() });
				const p2 = $('.bw-panes');
				if (p2) p2.scrollTop = top;
			}
		} catch {
			// sem resposta: os dados da tela continuam valendo
		}
		request('menu', '1').catch(() => {});
	}, 0);   // #1191: sem espera; a ponte segura o pedido feito na troca de mapa
};
let refreshTimer = null;

BotWindow.close = function () {
	keepOpen = false;
	if (alvo) { alvo = null; server = null; draft = null; }
	if (isDirty()) draft = draftFrom(server);  // fechar sem salvar = descartar (só quando VOCÊ fecha)
	if (this.__active) this.remove();
};
BotWindow.toggle = function () { if (this.__active) this.close(); else this.open(); };

// ---------------------------------------------------------------- #792: configurar um membro do grupo
function membrosDoGrupo() {
	const g = grupoEstado();
	if (g?.v && g.g?.length) return { ...g, g: [...g.g, g.v] };   // #1605: você está com um morador, fora do grupo
	return g?.g?.length >= 2 || (g?.g?.length && doLounge().length) ? g : null;
}
/** #1738: os moradores do lounge também vão em missão, então também se configuram aqui. */
const doLounge = () => moradoresNoMundo().filter(m => m[0] !== grupoEstado()?.me && !grupoEstado()?.g?.some(x => x[0] === m[0]));
const ehMorador = cid => doLounge().some(m => m[0] === cid);
function drawWho() {
	const sel = $('.bw-who'), g = membrosDoGrupo();
	if (!sel) return;
	sel.closest('.bw-box').hidden = !g;
	const t = $('.bw-title');
	if (t) t.textContent = alvo ? `Auto Caça · ${alvo.nome}` : 'Auto Caça';
	if (!g) return;
	const op = m => `<option value="${m[0]}"${(alvo ? alvo.cid : g.me) === m[0] ? ' selected' : ''}>${m[1].replace(/[<&]/g, '')}${m[0] === g.me ? ' (você)' : ''}</option>`;
	const la = doLounge();
	// quem está aberto e não está em nenhuma das listas (saiu do jogo) continua aparecendo: o seletor nunca mostra outro nome
	const html = g.g.map(op).join('') + (la.length ? `<optgroup label="Moradores do lounge">${la.map(op).join('')}</optgroup>` : '')
		+ (alvo && ![...g.g, ...la].some(m => m[0] === alvo.cid) ? op([alvo.cid, alvo.nome]) : '');
	if (sel.innerHTML !== html) sel.innerHTML = html;
}
/** #806: perfil editado (Jogando / Como membro). O ativo é o que o bot usa agora; o outro fica guardado para o outro papel. */
function drawPapel() {
	const sel = $('.bw-papel');
	if (!sel) return;
	const ativo = server?.papel || 'jogo', editando = server?.editando || ativo;
	const html = [['jogo', 'Jogando'], ['membro', 'Como membro']]
		.map(([v, n]) => `<option value="${v}"${v === editando ? ' selected' : ''}>${n}${v === ativo ? ' (em uso)' : ''}</option>`).join('');
	if (sel.innerHTML !== html) sel.innerHTML = html;
	sel.closest('.bw-box').hidden = !membrosDoGrupo();
}
function escolherPapel(valor) {
	if (isDirty()) { message('Há alterações não salvas: salve ou descarte antes de trocar de perfil.', 'error'); drawPapel(); return; }
	papel = valor === (server?.papel || 'jogo') ? null : valor;
	server = null;
	draft = null;
	if (BotWindow.__active) { message('Carregando...'); load(); }
}
/** Troca o personagem configurado. O rascunho não salvo do anterior é descartado (seria gravado no outro). */
function escolherAlvo(cid, nome) {
	const g = grupoEstado();
	alvo = !cid || cid === g?.me ? null : { cid, nome: nome || [...(g?.g || []), ...doLounge()].find(m => m[0] === cid)?.[1] || `#${cid}` };
	papel = alvo && ehMorador(cid) ? 'membro' : null;   // #1738: a missão usa o perfil "Como membro"; o morador pode estar com o "Jogando" ativo
	server = null;
	draft = null;
	live = null;
	drawWho();
	if (BotWindow.__active) { message('Carregando...'); load(); }
}
// #821: o seletor Personagem (e o Perfil) acompanham o grupo com a janela aberta: quem entra ou sai aparece na hora.
aoMudar(() => { if (BotWindow.__active) { drawWho(); drawPapel(); } });
/** Janela do Grupo e barra: "Configurar no Auto Caça…" de um membro. */
BotWindow.openFor = function (cid, nome) {
	keepOpen = true;
	if (!this.__active) this.append();
	escolherAlvo(Number(cid), nome);
};

BotWindow.init = function () {
	// tooltips (#390): monstros da aba Caçada e das regras de munição; o mapa atual no topo
	MobTooltip.delegate(root(), '.bw-mob[data-mob]', n => +n.dataset.mob, { foot: ['Clique: caçar ou ignorar'] });
	MobTooltip.delegate(root(), '.bw-rule [data-mob]', n => +n.dataset.mob);
	MapTooltip.delegate(root(), '.bw-map[data-map]', n => n.dataset.map || null);
	SkillTooltip.delegate(root(), '[data-tip-skill]', n => +n.dataset.tipSkill);   // habilidades (#553)
	this._host.style.left = `${prefs.x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.bw-titlebar');
	initResize();
	$('.bw-close').addEventListener('click', () => this.close());
	root().querySelectorAll('.bw-nav button').forEach(b => b.addEventListener('click', () => {
		tab = b.dataset.tab;
		prefs.tab = tab;
		prefs.save?.();
		drawTabs();
		$('.bw-panes').scrollTop = 0;
		paneScroll = 0;
	}));
	$('.bw-on').addEventListener('change', e => toggleOn(e.target.checked));
	// #792: seletor de personagem (só com grupo de personagens): configura um membro sem trocar para ele
	const quem = document.createElement('div');
	quem.className = 'bw-box';
	quem.hidden = true;
	quem.innerHTML = '<small>Personagem</small><select class="bw-sel bw-who" title="Configurar o Auto Caça de outro personagem do grupo, sem trocar"></select>';
	$('.bw-top').insertBefore(quem, $('.bw-top .bw-box'));
	$('.bw-who').addEventListener('change', e => escolherAlvo(Number(e.target.value)));
	// #806: perfil do personagem: "Jogando" (você joga com ele) ou "Como membro" (bot do grupo)
	const qual = document.createElement('div');
	qual.className = 'bw-box';
	qual.hidden = true;
	qual.innerHTML = '<small>Perfil</small><select class="bw-sel bw-papel" title="Jogando: quando você joga com ele. Como membro: quando ele caça como membro do grupo. Cada um guarda a sua configuração; o que está em uso é o atual."></select>';
	$('.bw-top').insertBefore(qual, $('.bw-top .bw-box').nextSibling);
	$('.bw-papel').addEventListener('change', e => escolherPapel(e.target.value));
	$('.bw-semdano').addEventListener('change', e => { draft.semdano = e.target.checked; drawFoot(); });
	$('.bw-mvp').addEventListener('change', e => { draft.mvp = e.target.checked; drawPrio(); drawMobs(); drawFoot(); });
	$('.bw-mvpprio').addEventListener('change', e => { draft.mvpprio = e.target.checked; drawFoot(); });
	$('.bw-chefeprio').addEventListener('change', e => { draft.chefeprio = e.target.checked; drawFoot(); });
	$('.bw-defender').addEventListener('change', e => { draft.defender = e.target.checked; drawFoot(); });
	ItemTooltip.attach($('.bw-full-preview'), () => draft?.full?.item || 607);
	$('.bw-full-on').addEventListener('change', e => {
		draft.full.on = e.target.checked;
		if (draft.full.on && !draft.full.hp && !draft.full.sp) draft.full.hp = 20;
		drawFull(); drawFoot();
	});
	$('.bw-full-item').addEventListener('change', e => { draft.full.item = Number(e.target.value); drawFull(); drawFoot(); });
	for (const key of ['hp', 'sp']) $(`.bw-full-${key}`).addEventListener('input', e => {
		draft.full[key] = Number(e.target.value);
		if (!draft.full.hp && !draft.full.sp) draft.full.on = false;
		drawFull(); drawFoot();
	});
	for (const name of ['toggle', 'open']) {
		keyControls[name] = mountHotkeyControl({
			root: root(),
			record: root().querySelector(`.bw-key[data-key="${name}"]`),
			clear: root().querySelector(`.bw-key-clear[data-key="${name}"]`),
			get: keys[name].key,   // a função do hub: o HotkeyControl avisa tecla repetida (#564)
			set(value) {
				const other = name === 'toggle' ? 'open' : 'toggle';
				if (sameHotkey(keys[other].key(), value)) keys[other].set(null);
				keys[name].set(value);
				drawKeys();
			},
			theme: 'dark',
		});
	}
	$('.bw-rota').addEventListener('change', e => { draft.rota = e.target.checked; drawFoot(); });
	root().querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => {
		const all = b.dataset.all === '1';
		for (const [id, , , mvp] of server?.mobs || []) {
			if (mvp && !draft.mvp) continue;
			if (all) draft.ign.delete(id); else draft.ign.add(id);
		}
		draw();
	}));
	root().querySelectorAll('.bw-modes button').forEach(b => b.addEventListener('click', () => {
		draft.modo = Number(b.dataset.modo);
		drawAtk();
		drawFoot();
	}));
	$('.bw-dano-on').addEventListener('change', e => { draft.dano = e.target.checked; drawFoot(); });
	$('.bw-ele-on').addEventListener('change', e => {
		draft.ele = e.target.checked ? (Number($('.bw-ele').value) || 50) : 0;
		drawAtk();
		drawFoot();
	});
	$('.bw-ele').addEventListener('input', e => {
		$('.bw-ele-val').textContent = `${e.target.value}%`;
		if (draft.ele > 0) { draft.ele = Number(e.target.value); drawFoot(); }
	});
	$('.bw-gsp-on').addEventListener('change', e => {
		draft.gsp = e.target.checked ? (Number($('.bw-gsp').value) || 30) : 0;
		drawAtk();
		drawFoot();
	});
	$('.bw-gsp').addEventListener('input', e => {
		$('.bw-gsp-val').textContent = `${e.target.value}%`;
		if (draft.gsp > 0) { draft.gsp = Number(e.target.value); drawFoot(); }
	});
	for (const k of ['hp', 'sp']) {
		$(`.bw-sit-${k}-on`).addEventListener('change', e => {
			draft.sit[k] = e.target.checked ? (Number($(`.bw-sit-${k}`).value) || 30) : 0;
			if (draft.sit[k] && draft.sit.stand <= draft.sit[k]) draft.sit.stand = Math.min(100, draft.sit[k] + 10);
			drawSob();
			drawFoot();
		});
		$(`.bw-sit-${k}`).addEventListener('input', e => {
			$(`.bw-sit-${k}-val`).textContent = `${e.target.value}%`;
			if (draft.sit[k] > 0) {
				draft.sit[k] = Number(e.target.value);
				if (draft.sit.stand <= draft.sit[k]) {
					draft.sit.stand = Math.min(100, draft.sit[k] + 1);
					$('.bw-stand').value = String(draft.sit.stand);
					$('.bw-stand-val').textContent = `${draft.sit.stand}%`;
				}
				drawFoot();
			}
		});
	}
	$('.bw-stand').addEventListener('input', e => {
		const floor = Math.max(draft.sit.hp, draft.sit.sp) + 1;
		draft.sit.stand = Math.max(floor, Number(e.target.value));
		e.target.value = String(draft.sit.stand);
		$('.bw-stand-val').textContent = `${draft.sit.stand}%`;
		drawFoot();
	});
	$('.bw-token').addEventListener('change', e => { draft.token = e.target.checked; drawFoot(); });
	const clampNum = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; };
	$('.bw-prep-morte').addEventListener('change', e => { draft.prep.morte = Number(e.target.value); drawPrep(); drawFoot(); });
	$('.bw-prep-max').addEventListener('change', e => { draft.prep.max = clampNum(e.target.value, 1, 50, 3); drawPrep(); drawFoot(); });
	$('.bw-prep-inicio').addEventListener('change', e => { draft.prep.inicio = e.target.checked; drawFoot(); });
	$('.bw-prep-manter').addEventListener('change', e => { draft.prep.manter = e.target.checked; drawFoot(); });
	$('.bw-prep-min-on').addEventListener('change', e => { draft.prep.min = e.target.checked ? prepMem.min : 0; drawPrep(); drawFoot(); });
	$('.bw-prep-min').addEventListener('change', e => { draft.prep.min = prepMem.min = clampNum(e.target.value, 1, 600, 30); drawPrep(); drawFoot(); });
	$('.bw-prep-hp-on').addEventListener('change', e => { draft.prep.hp = e.target.checked ? prepMem.hp : 0; drawPrep(); drawFoot(); });
	$('.bw-prep-hp').addEventListener('change', e => { draft.prep.hp = prepMem.hp = clampNum(e.target.value, 5, 90, 25); drawPrep(); drawFoot(); });
	$('.bw-fb-mapa').addEventListener('input', e => { draft.fb.mapa = e.target.value.trim().replace(/[;=\s]/g, ''); drawFb(); drawFoot(); });
	$('.bw-fb-fila').addEventListener('change', e => { draft.fb.fila = e.target.checked; drawFoot(); });
	$('.bw-fb-morte').addEventListener('change', e => { draft.fb.morte = e.target.checked; drawFoot(); });
	$('.bw-prep-mapa').addEventListener('input', e => { draft.prep.mapa = e.target.value.trim().replace(/[;=\s]/g, ''); drawFoot(); });
	$('.bw-prep-npc').addEventListener('input', e => { draft.prep.npc = e.target.value.replace(/[;=]/g, '').trim(); drawFoot(); });
	$('.bw-seguir').addEventListener('change', e => { draft.seguir = e.target.checked; drawFoot(); });
	$('.bw-grp-raio').addEventListener('input', e => { draft.raio = Number(e.target.value); $('.bw-grp-raio-v').textContent = e.target.value; drawFoot(); });   // #871
	$('.bw-grp-ajuda').addEventListener('change', e => { draft.ajuda = e.target.checked; drawFoot(); });
	root().querySelectorAll('[data-luta]').forEach(b => b.addEventListener('click', () => { draft.luta = +b.dataset.luta; drawGrp(); drawFoot(); }));   // #872
	$('.bw-grp-protege').addEventListener('change', e => { draft.protege = e.target.checked; drawFoot(); });
	$('.bw-mun-on').addEventListener('change', e => { draft.mun.on = e.target.checked; drawMun(); drawFoot(); });
	root().querySelectorAll('input[name="bw-mun-modo"]').forEach(r => r.addEventListener('change', () => {
		draft.mun.modo = Number(r.value);
		drawMun();
		drawFoot();
	}));
	$('.bw-mun-fixa').addEventListener('change', e => { draft.mun.fixa = Number(e.target.value); drawFoot(); });
	$('.bw-mun-resume').addEventListener('click', async () => {
		try {
			const r = await request('retomar-municao');
			if (r.kind === 'ok') { accept(r.data, { keepDraft: true }); message('Troca automática de munição retomada.', 'ok'); }
		} catch (e) { message(e.message, 'error'); }
	});
	$('.bw-col-on').addEventListener('change', e => { draft.col.on = e.target.checked; drawCol(); drawFoot(); });
	$('.bw-moc-on').addEventListener('change', e => { draft.moc.on = e.target.checked; drawMoc(); drawFoot(); });
	$('.bw-moc-x').addEventListener('input', e => {
		draft.moc.x = Number(e.target.value);
		if (draft.moc.y < draft.moc.x) draft.moc.y = draft.moc.x;
		drawMoc();
		drawFoot();
	});
	$('.bw-moc-y').addEventListener('input', e => {
		draft.moc.y = Math.max(Number(e.target.value), draft.moc.x);
		drawMoc();
		drawFoot();
	});
	$('.bw-moc-acao').addEventListener('change', e => { draft.moc.acao = Number(e.target.value); drawMoc(); drawFoot(); });
	$('.bw-moc-cidade').addEventListener('change', e => { draft.moc.cidade = Number(e.target.value); drawFoot(); });
	$('.bw-moc-repor').addEventListener('change', e => { draft.moc.repor = e.target.checked; drawFoot(); });
	$('.bw-col-raio').addEventListener('input', e => { draft.col.raio = Number(e.target.value); $('.bw-col-val').textContent = e.target.value; drawFoot(); });
	let colTyping = 0;
	$('.bw-col-q').addEventListener('input', () => { clearTimeout(colTyping); colTyping = setTimeout(drawColSearch, 200); });
	$('.bw-prof-save').addEventListener('click', () => {
		const nome = $('.bw-prof-name').value.trim();
		if (!/^[A-Za-z0-9 _-]{1,24}$/.test(nome)) { message('Nome de perfil: de 1 a 24 letras sem acento, números, espaço, - ou _.', 'error'); return; }
		profAction('salvar', nome, `Perfil "${nome}" salvo.`);
	});
	$('.bw-profile-sel').addEventListener('change', e => {
		const slug = e.target.value;
		if (slug) profAction('aplicar', slug, 'Perfil carregado (o bot não liga sozinho).');
	});
	root().querySelectorAll('.bw-card[data-list]').forEach(card => {
		card.querySelector('.bw-list-on').addEventListener('change', e => { draft[card.dataset.list].on = e.target.checked; drawFoot(); });
	});
	$('.bw-kafra-on').addEventListener('change', e => { draft.kafra.on = e.target.checked; drawCon(); drawFoot(); });
	$('.bw-kafra-n').addEventListener('change', e => { draft.kafra.n = Math.max(1, Math.min(50, Math.trunc(Number(e.target.value)) || 3)); e.target.value = String(draft.kafra.n); drawFoot(); });
	$('.bw-asa-mvp').addEventListener('change', e => { draft.asa.mvp = e.target.checked; drawCon(); drawFoot(); });
	$('.bw-asa-dist').addEventListener('change', e => { draft.asa.dist = Number(e.target.value); drawFoot(); });
	const ASA_RANGE = { hp: [5, 80], cercado: [2, 10], semalvo: [3, 120] };
	root().querySelectorAll('.bw-asa-on').forEach(sw => sw.addEventListener('change', () => {
		const k = sw.dataset.asa;
		const input = root().querySelector(`.bw-asa-v[data-asa="${k}"]`);
		const [lo, hi] = ASA_RANGE[k];
		draft.asa[k] = sw.checked ? Math.max(lo, Math.min(hi, Number(input.value) || lo)) : 0;
		drawCon();
		drawFoot();
	}));
	root().querySelectorAll('.bw-asa-v').forEach(input => input.addEventListener('change', () => {
		const k = input.dataset.asa;
		const [lo, hi] = ASA_RANGE[k];
		const n = Math.max(lo, Math.min(hi, Math.round(Number(input.value) || lo)));
		input.value = String(n);
		if (draft.asa[k] > 0) { draft.asa[k] = n; drawFoot(); }
	}));
	$('.bw-asa-reserva').addEventListener('change', e => {
		draft.asa.reserva = Math.max(0, Math.min(99, Math.round(Number(e.target.value) || 0)));
		e.target.value = String(draft.asa.reserva);
		drawFoot();
	});
	// O jogo não pode ler o que se digita nos campos (atalhos, chat).
	root().addEventListener('keydown', e => {
		if (e.target?.matches?.('input, select')) {
			e.stopPropagation();
			if (e.key === 'Escape') { if (confirmClose) confirmClose(); else BotWindow.close(); }
		}
	}, true);
	// Classes (#480, #485, #486, #488, #489)
	root().querySelectorAll('.bw-sug').forEach(b => b.addEventListener('click', () => suggest(b.dataset.sug)));
	const sugBy = () => root().querySelectorAll('.bw-sugby button').forEach(b => b.classList.toggle('on', b.dataset.b === sugPrefs.by));
	root().querySelectorAll('.bw-sugby button').forEach(b => b.addEventListener('click', () => { sugPrefs.by = b.dataset.b; sugPrefs.save(); sugBy(); }));
	sugBy();
	$('.bw-cls-later').addEventListener('click', () => {
		draft.sugcls = Number(server?.cls?.id || 0);
		drawAtk();
		drawFoot();
	});
	$('.bw-volta').addEventListener('change', e => {
		draft.volta = clampNum(e.target.value, 0, 60, 2);
		e.target.value = String(draft.volta);
		drawFoot();
	});
	$('.bw-zeny').addEventListener('change', e => {
		draft.cls.zeny = clampNum(e.target.value, 0, 10000000, 50000);
		e.target.value = String(draft.cls.zeny);
		drawFoot();
	});
	$('.bw-endow').addEventListener('change', e => { draft.cls.endow = e.target.checked; drawCls(); drawFoot(); });
	$('.bw-conv').addEventListener('change', e => { draft.cls.conv = e.target.checked; drawFoot(); });
	$('.bw-hide').addEventListener('change', e => { draft.cls.hide = e.target.checked; drawFoot(); });
	$('.bw-hom').addEventListener('change', e => { draft.cls.hom = e.target.checked; drawFoot(); });
	$('.bw-hate').addEventListener('change', e => { draft.cls.hate = e.target.checked; drawFoot(); });
	$('.bw-feel').addEventListener('change', e => { draft.cls.feel = e.target.checked; drawFoot(); });
	$('.bw-save').addEventListener('click', save);
	$('.bw-discard').addEventListener('click', () => {
		draft = draftFrom(server);
		message('Alterações descartadas.', 'ok');
		draw();
	});
};

BotWindow.onAppend = function () {
	Renderer.render(renderSprites);
	resizer?.apply();
};

// ---------------------------------------------------------------------------
// Tamanho (WinResize, #1016): bordas e cantos. prefs.w/h = largura e altura da janela (0 = padrão do CSS, 880 x 640).
// Antes só a altura mudava e já era a da janela inteira (prefs.h): continua valendo sem migração.
// ---------------------------------------------------------------------------
const MIN = { w: 880, h: 420 };
let resizer = null;
function initResize() {
	resizer = WinResize.attach(BotWindow, { box: () => $('#BotWindow'), prefs, min: MIN });
	resizer.apply();
}

BotWindow.onKeyDown = function (event) {
	if (event.key === 'Escape' && confirmClose) { confirmClose(); return false; }
	if (event.key === 'Escape') { this.close(); return false; }
	return true;
};

BotWindow.onRemove = function () {
	Object.values(keyControls).forEach(control => control.cancel());
	Renderer.stop(renderSprites);
	paneScroll = $('.bw-panes')?.scrollTop ?? 0;
	if (!keepOpen) request('menu', '0').catch(() => {});
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	prefs.save?.();
};

// ---------------------------------------------------------------------------
// Atalhos de teclado (gravados por você; como o Alt+X do Mercado, mas configuráveis)
// ---------------------------------------------------------------------------
const keyPrefs = Preferences.get('BotWindowKeys', { toggle: null, open: { code: 'KeyB', alt: true, ctrl: false, shift: false } }, 1.0);
// Hub de atalhos (#569): as duas teclas moram no HotkeyHub; BotWindowKeys segue como cópia (escrita dupla).
// Valem com a ponte pronta (ask), como antes, em qualquer tela.
const keys = {
	open: Hotkeys.register({
		id: 'bot.open', label: 'Abrir o Auto Caça', module: 'Auto Caça', group: 'caca', scope: 'always',
		default: { code: 'KeyB', alt: true }, legacy: { prefs: keyPrefs, field: 'open' },
		when: () => Boolean(ask), run: () => BotWindow.toggle(),
	}),
	toggle: Hotkeys.register({
		id: 'bot.toggle', label: 'Ligar / desligar o Auto Caça', module: 'Auto Caça', group: 'caca', scope: 'always',
		legacy: { prefs: keyPrefs, field: 'toggle' },
		when: () => Boolean(ask), run: () => { toggleFromKey(); },
	}),
};
const keyControls = {};

function drawKeys() {
	Object.values(keyControls).forEach(control => control.refresh());
}

async function toggleFromKey(want = !(live && live.on)) {
	try {
		const r = await request(want ? 'on' : 'off');
		const text = r.kind === 'ok' ? `Auto Caça ${want ? 'ligado' : 'desligado'}.` : `Auto Caça: ${r.text || 'não foi possível.'}`;
		ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
		if (r.data) {
			server = r.data;
			learnNames(server);
			live = r.data.st || live;
			if (BotWindow.__active) drawLive(); else BotIcon.update(!!live?.on, live?.s);
		}
	} catch (e) {
		ChatBox.addText(`Auto Caça: ${e.message}`, ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);
	}
}


globalThis.__botWindow = BotWindow;

// ---------------------------------------------------------------------------
// Ícone fixo na HUD, na fila dos ícones dos módulos: 145 Cash, 195 Bounty, 247 Caçadas,
// 299 Oficina de Afixos, 351 Mercado, 403 Selo, 455 Auto Caça.
// ---------------------------------------------------------------------------
const iconCss = `:host{--ui-mod:#6a9fd8;right:455px;top:17px;width:48px;height:48px;z-index:60}
#BotIcon{position:relative;width:48px;height:48px}
#BotIcon button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}
#BotIcon svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#BotIcon i{position:absolute;right:3px;bottom:3px;width:11px;height:11px;border-radius:50%;background:var(--ui-tx-3);border:1px solid var(--ui-line);pointer-events:none}
#BotIcon i.on{background:var(--ui-ok);box-shadow:0 0 6px var(--ui-ok)}
#BotIcon i.paused{background:var(--ui-warn);box-shadow:0 0 6px var(--ui-warn)}`;
// Arte própria: espada na diagonal dentro de uma seta circular (automático).
const ICON_SVG = '<svg viewBox="0 0 32 32" aria-hidden="true">'
	+ '<path d="M26 9.5A11.5 11.5 0 1 0 27.5 18" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.4" stroke-linecap="round"/>'
	+ '<path d="M27.5 4.5v6h-6" fill="none" style="stroke:var(--ui-gold)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'
	+ '<path d="M20.5 9.5l-9 9" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'
	+ '<path d="M10 17l5 5M9.5 22.5l-2 2" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
	+ '</svg>';
const BotIcon = new GUIComponent('BotIcon', iconCss);
BotIcon.render = () => `<div id="BotIcon"><button class="ui-hudbtn" title="Auto Caça">${ICON_SVG}</button><i></i></div>`;
BotIcon.needFocus = false;
BotIcon.mouseMode = GUIComponent.MouseMode.CROSS;
let iconTimer = null;
let iconState = { on: false, s: 'desligado' };
BotIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => BotWindow.toggle());
};
BotIcon.update = function (on, s) {
	iconState = { on: !!on, s: s || iconState.s };
	const dot = this.getRoot?.()?.querySelector('i');
	if (!dot) return;
	dot.className = iconState.on ? (iconState.s === 'suspenso-manual' ? 'paused' : 'on') : '';
	const label = (STATES[iconState.s] || ['Desligado'])[0].replace(/\{alvo\}/g, 'o monstro');
	this.getRoot().querySelector('button').title = iconState.on ? `Auto Caça: ${label}` : 'Auto Caça (desligado)';
};
// A cada mapa pronto o ícone volta; pergunta o estado um pouco depois (o servidor ainda está no warp)
// e reabre o status ao vivo se a janela continuar aberta.
BotIcon.onAppend = function () {
	this.update(iconState.on, iconState.s);
	// A Asa de Mosca e a troca de mapa desmontam a interface: se o jogador deixou a janela aberta, ela volta.
	if (keepOpen && !BotWindow.__active) {
		if (server && draft) BotWindow.reopen();
		else BotWindow.open();
		return;
	}
	clearTimeout(iconTimer);
	iconTimer = setTimeout(async () => {
		try {
			const r = await request('get', '', 6000);
			if (r.kind !== 'ok') return;
			if (BotWindow.__active) {
				accept(r.data, { keepDraft: isDirty() });
				request('menu', '1').catch(() => {});
			} else {
				server = r.data;
				learnNames(server);
				live = r.data.st;
				BotIcon.update(!!live?.on, live?.s);
			}
		} catch {
			// sem resposta: o próximo mapa tenta de novo
		}
	}, 2500);
};

/**
 * Troca de personagem do grupo (#801): configuração, rascunho e status são do personagem. O rascunho não salvo do anterior
 * não vale para o novo (seria gravado nele): descarta e carrega o do novo na hora.
 */
BotIcon.onTrocaPersonagem = function () {
	clearTimeout(iconTimer);
	clearTimeout(refreshTimer);
	if (alvo && alvo.cid === grupoEstado()?.me) alvo = null;   // #792: passou a ser você
	papel = null;   // #806: o personagem mudou de papel na troca: volta a editar o que está em uso
	server = null;
	draft = null;
	live = null;
	iconState = { on: false, s: 'desligado' };
	BotIcon.update(false, 'desligado');
	if (BotWindow.__active) {
		BotWindow.open();
		return;
	}
	request('get', '', 6000).then(r => {
		if (r.kind !== 'ok') return;
		server = r.data;
		learnNames(server);
		live = r.data.st;
		BotIcon.update(!!live?.on, live?.s);
	}).catch(() => {});
};

export const botIcon = UIManager.addComponent(BotIcon);
botIcon.hotkey = () => keys.open.key(); // tecla mostrada no botão da HUD (HudButtonDock): a de abrir
export default UIManager.addComponent(BotWindow);
