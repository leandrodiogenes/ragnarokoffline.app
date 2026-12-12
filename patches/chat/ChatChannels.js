/**
 * ChatChannels: as categorias do chat novo (#321).
 *
 * Toda linha do chat ganha um canal. As abas escolhem canais, a tag da linha
 * mostra o canal e a cor vem daqui (o jogador pode trocar a cor nas
 * configurações). O client antigo tinha 22 "filtros", mas 252 das ~320
 * mensagens caíam em PUBLIC_LOG; a classificação abaixo reparte de novo.
 *
 * Ordem de decisão em classify():
 *   1. categoria explícita: meta.channel, ou a marca "@@chat <canal> " que o
 *      servidor põe no começo de um dispbottom (#326);
 *   2. tipo do pacote (sussurro, grupo, guilda, anúncio...);
 *   3. regras de texto para o que chegou como "Sistema" (mods de terceiros,
 *      mensagens do jogo que não dizem de onde vêm);
 *   4. o filtro legado que a chamada passou.
 */

/** Grupos da janela de configurações. */
export const GROUPS = [
	{ id: 'chat', label: 'Conversa' },
	{ id: 'system', label: 'Sistema' }
];

/**
 * Canais. `color` é a cor padrão da tag e do texto; `text` (opcional) é a cor
 * do corpo quando ela difere da tag (sistema com texto mais neutro).
 */
export const CHANNELS = [
	{ id: 'local', group: 'chat', label: 'Local', tag: 'Local', color: '#ecebe6' },
	{ id: 'party', group: 'chat', label: 'Grupo', tag: 'Grupo', color: '#a8dc5a' },
	{ id: 'guild', group: 'chat', label: 'Guilda', tag: 'Guilda', color: '#78eee2' },
	{ id: 'clan', group: 'chat', label: 'Clã', tag: 'Clã', color: '#86b8ff' },
	{ id: 'whisper', group: 'chat', label: 'Sussurro', tag: 'Sussurro', color: '#ff74d4' },
	{ id: 'channel', group: 'chat', label: 'Canais', tag: 'Canal', color: '#4fe0ad' },
	{ id: 'announce', group: 'chat', label: 'Anúncios', tag: 'Anúncio', color: '#ffd05c' },

	{ id: 'system', group: 'system', label: 'Geral', tag: 'Sistema', color: '#b9b5aa', text: '#d9d5cb' },
	{ id: 'loot', group: 'system', label: 'Loot', tag: 'Loot', color: '#5fd1a0', text: '#d9d5cb' },
	{ id: 'zeny', group: 'system', label: 'Zeny', tag: 'Zeny', color: '#f3c24e', text: '#d9d5cb' },
	{ id: 'exp', group: 'system', label: 'Experiência', tag: 'EXP', color: '#b59cff', text: '#d9d5cb' },
	{ id: 'equip', group: 'system', label: 'Equipamento', tag: 'Equip', color: '#8db4ff', text: '#d9d5cb' },
	{ id: 'status', group: 'system', label: 'Status', tag: 'Status', color: '#7fcfe8', text: '#d9d5cb' },
	{ id: 'combat', group: 'system', label: 'Combate', tag: 'Combate', color: '#ff9a72', text: '#d9d5cb' },
	{ id: 'skillfail', group: 'system', label: 'Falha de skill', tag: 'Falha', color: '#ff8585', text: '#e8c9c9' },
	{ id: 'social', group: 'system', label: 'Avisos sociais', tag: 'Social', color: '#c3d98a', text: '#d9d5cb' },
	{ id: 'market', group: 'system', label: 'Comércio', tag: 'Mercado', color: '#f0a259', text: '#d9d5cb' },
	{ id: 'mail', group: 'system', label: 'Correio', tag: 'Correio', color: '#f2d095', text: '#d9d5cb' },
	{ id: 'hunt', group: 'system', label: 'Caçadas e MVP', tag: 'MVP', color: '#ff6565', text: '#e3d6d0' },
	{ id: 'bot', group: 'system', label: 'Bot', tag: 'Bot', color: '#a493ff', text: '#d9d5cb' },
	{ id: 'event', group: 'system', label: 'Eventos', tag: 'Evento', color: '#ff92c8', text: '#d9d5cb' },
	{ id: 'quest', group: 'system', label: 'Quests', tag: 'Quest', color: '#e3c07a', text: '#d9d5cb' },
	{ id: 'midgard', group: 'system', label: 'Midgard', tag: 'Midgard', color: '#c79bff', text: '#d9d5cb' },
	{ id: 'error', group: 'system', label: 'Erros', tag: 'Aviso', color: '#ff5d5d', text: '#ffb3a8' }
];

export const BY_ID = Object.fromEntries(CHANNELS.map(channel => [channel.id, channel]));
export const ALL = CHANNELS.map(channel => channel.id);
export const isChannel = id => Object.prototype.hasOwnProperty.call(BY_ID, id);

/** Abas criadas na primeira vez (e por "Restaurar abas"). */
export const DEFAULT_TABS = [
	{
		name: 'Geral',
		channels: ['local', 'party', 'guild', 'clan', 'whisper', 'channel', 'announce', 'system', 'social', 'market',
			'mail', 'hunt', 'event', 'quest', 'midgard', 'error']
	},
	{ name: 'Conversa', channels: ['local', 'party', 'guild', 'clan', 'whisper', 'channel', 'announce'] },
	{ name: 'Loot', channels: ['loot', 'zeny', 'exp', 'equip'] },
	{ name: 'Combate', channels: ['combat', 'skillfail', 'status', 'bot', 'error'] }
];

/**
 * Filtros antigos do ChatBox (ChatBox.FILTER) -> canal. Os números 0..21 são
 * os do roBrowser; 30+ foram criados para o chat novo (o instalador troca
 * PUBLIC_LOG por eles em cada arquivo do Engine que só fala de um assunto).
 */
export const LEGACY_FILTER = {
	0: 'system', // PUBLIC_LOG
	1: 'local', // PUBLIC_CHAT
	2: 'whisper',
	3: 'party',
	4: 'guild',
	5: 'loot', // ITEM
	6: 'equip',
	7: 'status',
	8: 'loot', // PARTY_ITEM
	9: 'status', // PARTY_STATUS
	10: 'skillfail',
	11: 'social', // PARTY_SETUP
	12: 'equip', // EQUIP_DAMAGE
	13: 'event', // WOE
	14: 'social', // PARTY_SEARCH
	15: 'combat', // BATTLE
	16: 'combat', // PARTY_BATTLE
	17: 'exp',
	18: 'exp', // PARTY_EXP
	19: 'quest',
	20: 'event', // BATTLEFIELD
	21: 'clan',
	30: 'market',
	31: 'mail',
	32: 'social',
	33: 'zeny',
	34: 'error',
	35: 'hunt',
	36: 'bot'
};

/** Filtros novos expostos em ChatBox.FILTER (mesmos números da tabela acima). */
export const EXTRA_FILTERS = { MARKET: 30, MAIL: 31, SOCIAL: 32, ZENY: 33, ERROR: 34, HUNT: 35, BOT: 36 };

/**
 * Marca que o servidor põe no começo de uma mensagem de sistema para dizer o
 * canal: "@@chat loot Você obteve...". Só vale em mensagem sem remetente
 * (dispbottom chega sem "Nome : "), por isso um jogador não forja.
 */
export const MARKER = /^@@chat ([a-z]{2,12}) ?/;

/**
 * Prefixos "[Nome] " que mods e eventos usam. O nome vira a origem da linha
 * (texto esmaecido antes da mensagem) e decide o canal.
 */
const SOURCE_CHANNEL = [
	[/^(companions?|auto[- ]?ca[cç]a|auto[- ]?hunt|bot|huntcraft|autoloot|cpo debug|pop quiz)$/i, 'bot'],
	[/^(loot)$/i, 'loot'],
	[/^(auto-?id|stack fix|auto[- ]?store|auto[- ]?sell|selo|reciclagem)$/i, 'system'],
	[/^(mercado|prontera market|mercado central|loja|vending)$/i, 'market'],
	[/^(mvp|ca[cç]adas?|bounty|bounty marker|bossnia|hunting mission)$/i, 'hunt'],
	[/^(midgard|observat[oó]rio|forja|arsenal|comp[eê]ndio|legado|tabuleiro|poderes|besti[aá]rio|guia de quests|caixa|caixa de itens|oficina de cartas|reciclagem|rune tablet)$/i, 'midgard'],
	// Eventos e as falas dos NPCs deles nos avisos do mapa ([Casper]: ..., [Nightwing]: ...).
	[/^(royal nightmare|halloween town|black sun|evento|event|rn bgm|casper|blair|nightwing|nightmare queen|goddess of nightmare)$/i, 'event']
];

/**
 * Regras de texto para linhas que chegaram como sistema (ou como "fala" sem
 * remetente). Primeira que casar vence. Mantém as mais específicas em cima.
 */
const TEXT_RULES = [
	[/^You got [\d.,]+ zeny\b|\bzeny\b.*\b(obtained|received|gained)\b|^\+?[\d.,]+ ?z(eny)?\b/i, 'zeny'],
	[/^(You got|You have obtained|Obtained|Voc[eê] obteve|Obteve)\b/i, 'loot'],
	// #327: drops dos mods (afixo oculto, baús ARPG, "You found X." do Eden, peso no drop).
	[/\bdropped with .* hidden\b|^You found\b|too heavy to pick up/i, 'loot'],
	[/experience (gained|earned)|\bexp(erience)? (bonus|gained)|base exp|job exp|rewarded with [\d.,]+ (base|job)/i, 'exp'],
	[/\b(MVPs?|Boss monster|is already spawned)\b|apareceu em|nasceu em/i, 'hunt'],
	[/\b(Caçada|Caçadas|Bounty)\b|^Fragmentos (de|trocados)\b|\bderrotado! Falta|^Chefe derrotado/i, 'hunt'],
	[/\b(Royal Nightmare|Halloween Town|Black Sun)\b/i, 'event'],
	[/^Fully healed\b|\bReceived .*\bBuffs\b/i, 'status'],
	[/\bNot quite: it's\b|@cl[a-z]+ /i, 'bot'],
	[/\b(has been equipped|is taken off|is unequipped|is damaged|has been damaged)\b|^Ammunition\b/i, 'equip'],
	[/\b(Companion|companions?|roaming)\b/i, 'bot'],
	[/\b(vend|vending|buyer|comprador|Mercado|Market|shop)\b/i, 'market'],
	[/\b(party|guild|friend|clan)\b.*\b(joined|left|invited|created|disbanded|accepted|rejected|online|offline|leader)\b/i, 'social'],
	[/\b(mail|rodex|correio)\b/i, 'mail'],
	[/\b(quest|miss[aã]o)\b/i, 'quest']
];

/**
 * Separa a origem do começo da linha: "[Origem] texto", ou "Origem: texto"
 * quando a origem é conhecida (Caçada:, Forja:, Bounty Marker:...). Fala de
 * jogador é "Nome : texto" (espaço antes dos dois pontos) e não cai aqui.
 */
export function splitSource(text) {
	// "[Origem] texto" e "[Origem]: texto" (falas de NPC nos avisos de evento).
	const match = /^\[([^\]\n]{1,24})\]:? +/.exec(text);
	if (match) return { source: match[1].trim(), rest: text.slice(match[0].length) };
	const colon = /^([A-Za-zÀ-ú][A-Za-zÀ-ú' -]{1,22}): +(?=\S)/.exec(text);
	if (colon && channelForSource(colon[1].trim())) return { source: colon[1].trim(), rest: text.slice(colon[0].length) };
	return null;
}

function channelForSource(source) {
	for (const [pattern, channel] of SOURCE_CHANNEL) if (pattern.test(source)) return channel;
	return null;
}

function channelForText(text) {
	for (const [pattern, channel] of TEXT_RULES) if (pattern.test(text)) return channel;
	return null;
}

/**
 * Bits de ChatBox.TYPE, repetidos aqui para não importar o ChatBox (evita
 * dependência circular).
 */
const TYPE = { SELF: 1, PUBLIC: 2, PRIVATE: 4, PARTY: 8, GUILD: 16, ANNOUNCE: 32, ERROR: 64, INFO: 128, BLUE: 256, ADMIN: 512, MAIL: 1024, CLAN: 2048 };

/**
 * Decide o canal da mensagem e tira dela a marca do servidor e a origem.
 * Muda `message` (channel, text, source) e devolve o canal.
 *
 * @param {object} message - { text, colorType, filterType, override, meta }
 */
export function classify(message) {
	const meta = message.meta || {};
	const colorType = message.colorType | 0;
	const legacy = LEGACY_FILTER[message.filterType] || 'system';
	let channel = isChannel(meta.channel) ? meta.channel : null;

	// 1. Marca do servidor (só em texto puro, que é o que o dispbottom manda).
	if (!message.override && typeof message.text === 'string') {
		const mark = MARKER.exec(message.text);
		if (mark) {
			message.text = message.text.slice(mark[0].length);
			if (!channel && isChannel(mark[1])) channel = mark[1];
			message.fromServer = true;
		}
	}

	// Origem "[Nome] " (só em texto puro). "[ #main ]" é canal de conversa do rAthena.
	if (!message.override && typeof message.text === 'string') {
		const split = splitSource(message.text);
		if (split) {
			message.source = split.source;
			message.text = split.rest;
			if (split.source.startsWith('#')) channel = channel || 'channel';
			else channel = channel || channelForSource(split.source);
		}
	}

	detectSender(message, legacy, colorType, channel);
	if (channel) return (message.channel = channel);

	// 2. Tipo do pacote.
	if (colorType & TYPE.PRIVATE || legacy === 'whisper') return (message.channel = 'whisper');
	if (colorType & TYPE.ANNOUNCE) {
		const plain = message.override ? '' : String(message.text || '');
		if (/\b(MVPs?|Boss)\b|apareceu|nasceu|spawned/i.test(plain)) return (message.channel = 'hunt');
		return (message.channel = /\b(Royal Nightmare|Halloween Town|Black Sun)\b/i.test(plain) ? 'event' : 'announce');
	}
	if (legacy === 'party' || legacy === 'guild' || legacy === 'clan') return (message.channel = legacy);
	if (legacy === 'local' && message.sender) return (message.channel = 'local');

	// 3. Texto de sistema: regras (inclui fala do servidor sem remetente).
	if (legacy === 'system' || legacy === 'local' || legacy === 'loot') {
		const plain = message.override ? stripTags(message.text) : String(message.text || '');
		const byText = channelForText(plain);
		if (byText && !(legacy === 'loot' && byText === 'market')) return (message.channel = byText);
		if ((legacy === 'system' || legacy === 'loot') && colorType & TYPE.ERROR) return (message.channel = 'error');
		if (legacy === 'local') return (message.channel = 'system');
	}

	// 4. Filtro legado.
	return (message.channel = legacy);
}

const SPEECH = /^([^:\n]{1,40}?) : ([\s\S]*)$/;

/**
 * Fala "Nome : texto" -> message.sender / message.speech. A fala do próprio
 * jogador e a mensagem do servidor chegam pelo mesmo pacote (0x8e): só é fala
 * quando o nome é o do personagem (message.myName).
 */
function detectSender(message, legacy, colorType, channel) {
	if (message.override || message.sender || typeof message.text !== 'string' || colorType & TYPE.ANNOUNCE) return;
	const chatty = ['local', 'party', 'guild', 'clan'].includes(legacy) || channel === 'channel';
	if (!chatty) return;
	const match = SPEECH.exec(message.text);
	if (!match) return;
	const name = match[1].trim();
	if (colorType & TYPE.SELF && legacy === 'local' && name !== message.myName) return;
	message.sender = name;
	message.speech = match[2];
	message.self = !!message.myName && name === message.myName;
	if (!message.self && message.myName && message.myName.length > 2) {
		const lower = message.speech.toLowerCase();
		message.mention = lower.includes(message.myName.toLowerCase());
	}
}

export function stripTags(html) {
	return String(html || '').replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}
