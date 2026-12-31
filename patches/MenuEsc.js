/**
 * Menu Esc novo (épico 31: #427 janela, #428 layout e tema).
 *
 * Desenha o menu dentro do próprio componente `Escape`, que continua sendo o mesmo para o EscapeRouter, para o botão Opção da HUD
 * e para o MapEngine: abrir e fechar é o `display` do host, como antes. A janela antiga (`#Escape`) fica escondida e os botões dela
 * viram cartões; um clique no cartão clica no botão antigo. Assim todo botão que outro script acrescentar ao Esc (Notificações,
 * Tooltips, plugins do MenuHooks...) aparece aqui sozinho, na aba Configurações.
 *
 * Cartões: janelas nativas pelos atalhos do jogo (mostra a tecla real), módulos do HudButtonDock (contador `small.on` e luz `i.on`
 * do ícone da HUD) e os botões do Esc antigo. Fixados (até 10, teclas 1–0), abas, busca, usados há pouco, botão direito, arrastar.
 * Preferências no localStorage (`Preferences` 'MenuEsc'): layout, lado, densidade, escurecer, fixados, recentes.
 * O tema é global (épico 33): UiTheme, escolhido no cartão Aparência (Configurações), que este menu desenha (renderLook).
 *
 * Instalado por scripts/mochila/menu_esc.py (último do apply.py). Prévia aprovada: ro-source/docs/menu-esc/prototipo.html.
 */
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import BattleMode from 'Controls/BattleMode.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import JanelaHub from 'UI/Components/JanelaHub/JanelaHub.js';
import TouchScroll from 'UI/TouchScroll.js';
import Configs from 'Core/Configs.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { hotkeyTyping, mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';

// ---------------------------------------------------------------- ícones (traço simples, 24x24)
export const P = {
	bank: '<path d="M3 9l9-5 9 5zM5 10v7M10 10v7M14 10v7M19 10v7M3 20h18"/>',
	mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
	trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.5 5M17 6h3c0 3-1 5-3.5 5M12 14v4M8 20h8"/>',
	calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>',
	medal: '<circle cx="12" cy="15" r="5"/><path d="M9 11 6 3h4l2 5 2-5h4l-3 8"/>',
	sparkle: '<path d="M12 3l1.8 6.2L20 11l-6.200 1.800L12 19l-1.800-6.200L4 11l6.200-1.800z"/>',
	user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
	shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/>',
	bag: '<path d="M6 8h12l-1 13H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
	spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
	scroll: '<path d="M7 4h11v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-1h11"/><path d="M7 4a2 2 0 0 0-2 2v11"/><path d="M10 9h5M10 13h5"/>',
	compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
	crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
	book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/>',
	bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
	box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
	scale: '<path d="M12 3v18M7 21h10"/><path d="M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z"/>',
	coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>',
	inbox: '<path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/><path d="M12 3v7m-3-3 3 3 3-3"/>',
	seal: '<circle cx="12" cy="9" r="6"/><path d="m9 14-2 7 5-3 5 3-2-7"/>',
	gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13"/><path d="M12 8c-2-4-6-4-6-1.5S10 8 12 8zM12 8c2-4 6-4 6-1.5S14 8 12 8z"/>',
	recycle: '<path d="M7 19H4l3.5-6M17 19h3l-3.5-6M9 6l3-3 3 3"/><path d="M8 19h8M5.5 13 9 7M18.5 13 15 7"/>',
	gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3 7.5 9 12 21l4.5-12L15 3"/>',
	cards: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v13"/>',
	hanger: '<path d="M12 9V7.5a2 2 0 1 1 1.5-1.9M12 9l9 6.5a1.4 1.4 0 0 1-.8 2.5H3.8a1.4 1.4 0 0 1-.8-2.5z"/>',
	pot: '<path d="M4 11h16v5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM2 11h20M8 7c0-1.5 1.5-1.5 1.5-3M14 7c0-1.5 1.5-1.5 1.5-3"/>',
	flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
	hammer: '<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7 3 15l3 3 8-8"/>',
	swords: '<path d="M4 4l9 9M4 4v4M4 4h4M20 4l-9 9M20 4v4M20 4h-4"/><path d="M8 16l-3 3M16 16l3 3M7 13l4 4M17 13l-4 4"/>',
	album: '<rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="4" height="5"/><rect x="13" y="6" width="4" height="5"/><rect x="7" y="13" width="4" height="5"/><rect x="13" y="13" width="4" height="5"/>',
	cross: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
	flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
	skull: '<path d="M12 3a7 7 0 0 0-7 7v4l2 2v3h10v-3l2-2v-4a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="11" r="1.4"/><circle cx="14.5" cy="11" r="1.4"/>',
	paw: '<circle cx="7" cy="10" r="2"/><circle cx="17" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 2-2 1-4 0-4-2z"/>',
	castle: '<path d="M3 21V9l3-2V4h3v2h6V4h3v3l3 2v12M8.5 21v-6a3.5 3.5 0 0 1 7 0v6M3 21h18"/>',
	flame: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-6 1-9z"/>',
	pumpkin: '<path d="M12 7c-1-2 0-3 2-4"/><ellipse cx="12" cy="14" rx="8" ry="7"/><path d="M9 12l1.5 1.5M15 12l-1.5 1.5M8.5 17c2 1.5 5 1.5 7 0"/>',
	event: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m12 13 1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z"/>',
	palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15.5" cy="8" r="1"/>',
	eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
	map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
	globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
	dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
	users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.5.5 4 2.5 4 6"/>',
	banner: '<path d="M6 3h12v17l-6-4-6 4z"/><path d="M9 8h6"/>',
	heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
	chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
	smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2"/><path d="M9 10h.01M15 10h.01"/>',
	monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
	sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
	keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
	layout: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
	info: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21l4-4 4 4"/><path d="M12 8v.01M12 11v3"/>',
	cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/>',
	tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
	bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
	gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
	star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
	open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
	first: '<path d="M12 19V5M5 12l7-7 7 7"/>',
	all: '<path d="M4 6h16M4 12h16M4 18h16"/>',
	go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
	left: '<path d="M15 6l-6 6 6 6"/>',
	revive: '<path d="M12 21V9"/><path d="m7 13 5-5 5 5"/><path d="M5 4h14"/>',
	hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
	shieldok: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
	down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
	power: '<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>',
	swap: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="m17 8 3 3-3 3M20 11h-6"/>',
	x: '<path d="M6 6l12 12M18 6 6 18"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};
export const svg = (n, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${P[n] || P.layout}</svg>`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- catálogo
const CATS = [
	{ id: 'all', label: 'Tudo', icon: 'all' },
	{ id: 'char', label: 'Personagem', icon: 'user' },
	{ id: 'item', label: 'Itens', icon: 'bag' },
	{ id: 'hunt', label: 'Caça e mundo', icon: 'cross' },
	// Eventos (épico 39): cada evento novo entra com uma linha em MODULES na categoria 'event' (docs/eventos/GUIA.md)
	{ id: 'event', label: 'Eventos', icon: 'event' },
	{ id: 'social', label: 'Social', icon: 'users' },
	{ id: 'cfg', label: 'Configurações', icon: 'layout' },
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));

// Janelas nativas: abrem pelo mesmo caminho do atalho de teclado (onShortCut), e a tecla mostrada é a gravada no jogo.
const NATIVE = [
	['WinStats', 'TOGGLE', 'char', 'Atributos', 'user', 'status stats'],
	['Equipment', 'TOGGLE', 'char', 'Equipamento', 'shield', 'equip'],
	['Inventory', 'TOGGLE', 'char', 'Mochila', 'bag', 'inventario inventory itens'],
	['SkillList', 'TOGGLE', 'char', 'Habilidades', 'spark', 'skills habilidade'],
	['Quest', 'TOGGLE', 'char', 'Quests', 'scroll', 'missoes'],
	['TrocaPersonagem', 'TOGGLE', 'char', 'Personagens', 'swap', 'trocar personagem char conta alt troca'],
	['WorldMap', 'TOGGLE', 'hunt', 'Mapa-múndi', 'globe', 'world map mundo'],
	['PartyFriends', 'PARTY', 'social', 'Grupo', 'users', 'party'],
	['PartyFriends', 'FRIEND', 'social', 'Amigos', 'heart', 'friends'],
	['Guild', 'TOGGLE', 'social', 'Clã', 'banner', 'guild cla'],
	['Emoticons', 'TOGGLE', 'social', 'Emotes', 'smile', 'emocoes emote'],
	['ChatRoomCreate', 'TOGGLE', 'social', 'Sala de chat', 'chat', 'chat room sala'],
	// só existiam na janela de dados básicos (#1767); o último campo é a opção do client que liga a janela. O Companions fica fora: é do mod desligado.
	['Navigation', 'TOGGLE', 'hunt', 'Navegação', 'compass', 'navegar caminho rota navigation'],
	['Bank', 'TOGGLE', 'item', 'Banco (zeny)', 'bank', 'banco zeny depositar sacar bank', 'enableBank'],
	['Rodex', 'TOGGLE', 'social', 'Correio', 'mail', 'carta mail rodex correio mensagem'],
	['Achievement', 'TOGGLE', 'char', 'Conquistas', 'trophy', 'achievement conquista titulo', 'enableAchievements'],
	['CheckAttendance', 'TOGGLE', 'char', 'Presença diária', 'calendar', 'attendance presenca premio diario', 'enableCheckAttendance'],
	['Reputation', 'TOGGLE', 'char', 'Reputação', 'medal', 'reputation reputacao faccao'],
	['AdventureGuide', 'TOGGLE', 'char', 'Guia de aventura', 'sparkle', 'adventure guide aventura'],
];

// Módulos do HudButtonDock, pelo rótulo: categoria, ícone e palavras de busca. Módulo novo sem linha aqui cai em Itens com o
// ícone da própria HUD.
const MODULES = {
	'Auto Caça': ['hunt', 'cross', 'bot'],
	'Selos': ['item', 'seal', 'indestrutivel selo'],
	'Mercado Central': ['item', 'scale', 'leilao vender comprar'],
	'Oficina de afixos': ['item', 'gem', 'afixo'],
	'Caçadas': ['hunt', 'flag', 'mvp chefes'],
	'Bounty': ['hunt', 'skull', 'recompensa'],
	'Auto Sell': ['item', 'coin', 'vender venda'],
	'Auto Store': ['item', 'inbox', 'guardar'],
	'Warehouse Manager · Kafra': ['item', 'box', 'kafra storage armazem'],
	'Observatório': ['hunt', 'eye', ''],
	'Central de Reciclagem': ['item', 'recycle', 'reciclar'],
	'Oficina de Cartas': ['item', 'cards', 'carta'],
	'Forja': ['item', 'hammer', 'refino'],
	'Cozinha': ['item', 'pot', 'cooking comida prato receita banquete culinaria chef ingrediente buff'],
	'Armário de visuais': ['char', 'hanger', 'visual costume aparencia transmog roupa chapeu capa conjunto guarda-roupa armario'],
	'Banco de itens': ['item', 'search', 'database item onde conseguir drop caixa quest visual catalogo'],
	'Alquimia': ['item', 'flask', 'pocao potion pharmacy twilight alchemist genetic biolo'],
	'Bestiário': ['hunt', 'paw', 'monstros'],
	'Legado de classes': ['char', 'crown', 'legado'],
	'Arsenal': ['item', 'swords', ''],
	'Compêndio': ['char', 'book', ''],
	'Guia de Quests': ['char', 'compass', 'episodios'],
	'Álbum de Cartas': ['item', 'album', 'cartas'],
	'Bossnia': ['hunt', 'flame', 'chefes'],
	'Dungeons': ['hunt', 'castle', 'instancia memorial dungeon endless tower old glast heim guia chefe masmorra'],
	'Atlas de mapas': ['hunt', 'map', 'teleporte mapa'],
	'Viagem': ['hunt', 'map', 'teleporte ida volta farm ponto roda'],
	'Campo de Treino': ['hunt', 'swords', 'dummy treino dps boneco'],
	'Medidor de DPS': ['hunt', 'bolt', 'dps dano medidor teste rotacao desligar ligar'],
	'Guia da classe': ['char', 'book', 'guia classe rotacao skills taekwon star gladiator emperor sky astros feeling hatred'],
	// eventos
	'Halloween Town': ['event', 'pumpkin', 'evento halloween casper blair jakk moedas coins tickets cash niflheim abobora'],
};

// Botões do Esc antigo, pela classe. Classe sem linha aqui vira cartão em Configurações com o texto do botão.
const LEGACY = {
	graphics: ['gfx', 'Gráficos', 'monitor', 'video resolucao fps'],
	sound: ['snd', 'Som', 'sound', 'musica volume'],
	hotkey: ['keys', 'Atalhos de teclado', 'keyboard', 'hotkey teclas tecla atalho barra de habilidades macros bandeiras conflito repetida'],
	'hud-layout': ['hud', 'Atalhos da HUD', 'layout', 'icones'],
	'caixa-cfg': ['cxpre', 'Preço da Caixa', 'tag', 'caixa de itens'],
	'config-salvas': ['saves', 'Configurações salvas', 'cloud', 'backup copias'],
	'tooltips-cfg': ['tips', 'Tooltips', 'info', 'dicas'],
	'nomes-cfg': ['nomes', 'Nomes dos personagens', 'info', 'nome nomes player players personagem nivel nível classe guilda grupo titulo título mostrar sempre visivel visível cabeça'], // #1611
	'dano-cfg': ['dano', 'Números de dano', 'swords', 'dano numeros números golpe critico crítico opacidade tamanho transparencia transparência grupo cura miss damage'], // #1691
	'hotbar-cfg': ['hotb', 'Barra de atalhos', 'layout', 'hotbar barra atalhos habilidades skills buffs buff linhas colunas losango auto caça caca tecla tamanho travar'], // #1759
	'carta-cfg': ['notif', 'Notificações', 'bell', 'avisos loot carta celebracao som'],
	'posicoes-cfg': ['wins', 'Janelas na tela', 'monitor', 'widget widgets escala posicao posição janela janelas resolucao resolução monitor ultrawide tamanho tela ancora âncora borda centro'],
	'expcard-cfg': ['expc', 'Cartões de EXP', 'star', 'exp experiencia experiência cartao cartão drop chance abates nivel nível xp'], // épico 47 (#650)
	'caixas-cfg': ['cxlj', 'Caixas', 'tag', 'caixas arsenal relicario relicário costume shadow arpg tier drop chance peso'], // épico 50 (#706)
	'ceu-cfg': ['ceu', 'Céu e nuvens', 'cloud', 'ceu céu nuvem nuvens fundo abismo estrelas camada vento clima tempo mapa'], // épico 63 (#960)
};
const NOT_TILES = new Set(['node', 'resurection', 'savepoint', 'charselect', 'exit', 'cancel']);
const DEF_PIN_LABELS = ['Auto Caça', 'Mercado Central', 'Warehouse Manager · Kafra', 'Caçadas', 'Atlas de mapas', 'Mochila'];

// ---------------------------------------------------------------- preferências
const prefs = Preferences.get('MenuEsc', {
	theme: 'dark', layout: 'central', side: 'dir', dens: 'normal', dim: 'dim', recent: true, search: true,
	tab: 'all', pins: null, used: [], hotkey: null
}, 1.0);
const save = () => prefs.save();

// ---------------------------------------------------------------- estado
let Esc = null;          // o componente Escape
let mx = null;           // raiz do menu (dentro do shadow root do Escape)
let $ = () => null;
let ITEMS = [], BY = {};
let view = 'grid';       // grid | cfg | look
const inCfg = () => view === 'cfg' || view === 'look';
let sel = 0;             // resultado escolhido na busca
let visible = false;
let hkControl = null;     // Gravar/Limpar do atalho secundário (#431), remontado a cada desenho da configuração
const listeners = [];    // avisados ao abrir/fechar (tela de morte)

function shown(c) {
	return Boolean(c?.__active && c._host?.isConnected && c._host.style.display !== 'none');
}
function comp(name) {
	try { return UIManager.getComponent(name); } catch { return null; }
}
function keyLabel(component, cmd) {
	try {
		const s = BattleMode.shortcutToKeyString(component, cmd);
		if (!s || s === 'None') return '';
		return s.split(' + ').map(p => (p.length > 1 && /^[A-Z]+$/.test(p) ? p[0] + p.slice(1).toLowerCase() : p)).join('+');
	} catch { return ''; }
}

// A lista de tudo o que se abre no jogo, montada a cada abertura: módulo novo, contador do ícone e botão novo no Esc entram sem reiniciar.
// É a fonte única também dos botões da HUD (#1767): o HudButtonDock a pede por `setCatalog`. `id` não muda de uma versão para outra (fixados e vagas o guardam).
function itens() {
	const list = [];
	for (const [name, cmd, c, l, i, kw, liga] of NATIVE) {
		const component = comp(name);
		if (!component || (liga && !Configs.get(liga))) continue;
		list.push({ id: `nat:${name}:${cmd}`, c, l, i, kw, k: keyLabel(name, cmd), tecla: () => keyLabel(name, cmd), run() {
			if (cmd === 'TOGGLE' && shown(component)) return component.focus?.();
			if (typeof component.onShortCut === 'function') component.onShortCut({ cmd });
			else component.toggle?.();
		} });
	}
	let entries = [];
	try { entries = HudButtonDock.ordered(); } catch { /* sem dock */ }
	for (const e of entries) {
		const [c, i, kw] = MODULES[e.label] || ['item', null, ''];
		const iroot = e.icon?.getRoot?.();
		const small = iroot?.querySelector('small.on');
		const badge = small ? small.textContent.trim() : '';
		const note = iroot?.querySelector('i.on') ? 'Ligado' : '';
		// Ícone igual ao do botão da HUD (a arte do próprio módulo); o nome e a tecla do tile ficam de fora.
		const hudBtn = iroot?.querySelector('button.ui-hudbtn, button')?.cloneNode(true);
		hudBtn?.querySelectorAll('.ui-hudname').forEach(x => x.remove());
		const art = hudBtn?.innerHTML.trim() || '';
		const k = Hotkeys.label(e.icon?.hotkey?.());   // tecla do módulo, do hub (#573)
		list.push({ id: `hud:${e.id}`, c, l: e.label, i: art ? null : i, art, kw, badge, note, k, run: () => JanelaHub.openEntry(e) });
	}
	// Cartões de módulos sem botão na HUD (ex.: Contador de Loot, épico 51): cada um empurra uma função que devolve
	// { id, c, l, i, kw, note, run } em globalThis.__escTiles; é lida a cada abertura (o "Ligado" fica atual).
	for (const make of globalThis.__escTiles || []) {
		try { const t = make(); if (t?.id && t.l) list.push(t); } catch { /* módulo com erro não derruba o menu */ }
	}
	const eroot = Esc.getRoot();
	eroot.querySelectorAll('#Escape .container button').forEach(btn => {
		const cls = [...btn.classList].find(x => x !== 'hooked') || '';
		if (NOT_TILES.has(cls)) return;
		const known = LEGACY[cls];
		const label = known ? known[1] : (btn.title || btn.textContent || '').trim();
		if (!label) return;
		const id = known ? known[0] : (btn.classList.contains('hooked') ? `hook:${label}` : `esc:${cls}`);
		list.push({ id, c: 'cfg', l: label, i: known ? known[2] : 'gear', kw: known ? known[3] : '', run() { btn.click(); } });
	});
	list.push({ id: 'look', c: 'cfg', l: 'Aparência', i: 'palette', kw: 'tema claro escuro letra fonte tamanho densidade cor modulo destaque titulo tooltip aviso barra rolagem visual chat classicas classico originais antigas editor codigo script', self: 'look', run: () => abreAqui('look') });
	list.push({ id: 'escm', c: 'cfg', l: 'Menu Esc', i: 'gear', kw: 'layout fixados gaveta painel atalho', self: 'cfg', run: () => abreAqui('cfg') });
	return list;
}
/** Aparência e Menu Esc abrem dentro do próprio menu: um botão da HUD precisa abrir o menu antes. */
function abreAqui(tela) {
	show();
	view = tela;
	renderBody();
}
function collect() {
	const list = itens();
	ITEMS = list;
	BY = Object.fromEntries(list.map(x => [x.id, x]));
	if (!Array.isArray(prefs.pins)) {
		prefs.pins = DEF_PIN_LABELS.map(l => list.find(x => x.l === l)?.id).filter(Boolean);
		save();
	}
}
const pins = () => prefs.pins.filter(id => BY[id]).slice(0, 10);

// ---------------------------------------------------------------- desenho
function icon(it) {
	return it.i ? svg(it.i) : `<span class="art">${it.art || svg('layout')}</span>`;
}
function tileHtml(it) {
	const pinned = prefs.pins.includes(it.id);
	return `<button class="tile c-${it.c}${pinned ? ' pinned' : ''}${it.note ? ' has-note' : ''}" data-id="${esc(it.id)}" draggable="true" title="${esc(it.l)}">
		<span class="star" data-star="${esc(it.id)}" title="${pinned ? 'Desafixar' : 'Fixar no topo'}">${svg('star', pinned ? 'fill="currentColor"' : '')}</span>
		${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}
		<span class="ic">${icon(it)}</span><span class="l">${esc(it.l)}</span>
		${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ''}
		${it.note ? `<span class="note">● ${esc(it.note)}</span>` : ''}
	</button>`;
}
function renderPins() {
	const list = pins();
	let h = '';
	for (let n = 0; n < 10; n++) {
		const it = BY[list[n]];
		const key = n === 9 ? '0' : String(n + 1);
		if (it) {
			h += `<div class="pin${it.note ? ' has-note' : ''}" data-pin="${n}" data-id="${esc(it.id)}" draggable="true" title="${esc(it.l)} (tecla ${key} com o menu aberto${it.k ? `; ${esc(it.k)} no jogo` : ''})">
				<span class="k">${key}</span>${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}
				<span class="pi">${icon(it)}${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ''}</span><span class="l">${esc(it.l)}</span>
				${it.note ? `<span class="note">● ${esc(it.note)}</span>` : ''}</div>`;
		} else {
			h += `<div class="pin empty" data-pin="${n}"><span class="k">${key}</span><span class="l">vazio</span></div>`;
		}
	}
	$('.pinrow').innerHTML = h;
	$('.pin-n').textContent = `${list.length} de 10`;
}
function renderTabs() {
	$('.tabs').innerHTML = CATS.map(c => {
		const n = c.id === 'all' ? ITEMS.length : ITEMS.filter(x => x.c === c.id).length;
		return `<button class="tab${prefs.tab === c.id ? ' on' : ''}" data-tab="${c.id}">${svg(c.icon)}${c.label}<span class="c">${n}</span></button>`;
	}).join('');
}
function renderBody() {
	const q = $('.q'), term = q.value.trim(), body = $('.body');
	mx.classList.toggle('searching', !!term);
	mx.classList.toggle('incfg', inCfg() && !term);
	$('.b-cfg').classList.toggle('on', view === 'cfg');
	if (term) return renderSearch(term);
	if (view === 'cfg') return renderCfg();
	if (view === 'look') return renderLook();
	let h = '';
	if (prefs.tab === 'all' || !CAT[prefs.tab]) {
		const rec = (prefs.used || []).map(id => BY[id]).filter(Boolean);
		if (prefs.recent && rec.length) {
			h += `<div class="sec">Usados há pouco</div><div class="recent">${rec.map(it =>
				`<button class="chip c-${it.c}" data-open="${esc(it.id)}">${icon(it)}${esc(it.l)}</button>`).join('')}</div>`;
		}
		for (const c of CATS.slice(1)) {
			const items = ITEMS.filter(x => x.c === c.id);
			if (items.length) h += `<div class="group"><div class="sec">${c.label}</div><div class="grid">${items.map(tileHtml).join('')}</div></div>`;
		}
	} else {
		h = `<div class="grid">${ITEMS.filter(x => x.c === prefs.tab).map(tileHtml).join('')}</div>`;
	}
	body.innerHTML = h;
}
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function hl(text, term) {
	const i = norm(text).indexOf(norm(term));
	return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + term.length)) + '</mark>' + esc(text.slice(i + term.length));
}
const SYS_ACTIONS = [
	{ sys: 'char', l: 'Trocar personagem', s: 'Sistema', i: 'swap', kw: 'char select personagem trocar' },
	{ sys: 'exit', l: 'Sair do jogo', s: 'Sistema', i: 'power', kw: 'sair exit fechar logout' },
];
function renderSearch(term) {
	const t = norm(term), body = $('.body');
	const win = ITEMS.filter(x => norm(`${x.l} ${x.kw || ''} ${CAT[x.c].label}`).includes(t))
		.sort((a, b) => (norm(a.l).startsWith(t) ? 0 : 1) - (norm(b.l).startsWith(t) ? 0 : 1));
	const act = SYS_ACTIONS.filter(x => norm(`${x.l} ${x.kw}`).includes(t));
	if (!win.length && !act.length) {
		body.innerHTML = `<div class="empty-s">Nada encontrado para “${esc(term)}”.</div>`;
		return;
	}
	let h = '', idx = 0;
	if (win.length) {
		h += '<div class="sec">Janelas e ajustes</div>' + win.map(it =>
			`<button class="res c-${it.c}${idx++ === sel ? ' sel' : ''}" data-open="${esc(it.id)}"><span class="ic">${icon(it)}</span>
			<span class="t"><b>${hl(it.l, term)}</b><small>${CAT[it.c].label}${prefs.pins.includes(it.id) ? ' · fixado' : ''}</small></span>${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}<span class="go">Abrir ↵</span></button>`).join('');
	}
	if (act.length) {
		h += '<div class="sec" style="margin-top:14px">Sistema</div>' + act.map(a =>
			`<button class="res act${idx++ === sel ? ' sel' : ''}" data-sysres="${a.sys}"><span class="ic">${svg(a.i)}</span>
			<span class="t"><b>${hl(a.l, term)}</b><small>${a.sys === 'char' && comp('TrocaPersonagem') ? 'Abre a janela Personagens' : 'Pede confirmação no rodapé'}</small></span><span class="go">↵</span></button>`).join('');
	}
	body.innerHTML = h;
}

// Configuração do próprio menu (#428). O mesmo desenho serve de base para as telas de configuração do jogo (#421).
function renderCfg() {
	const seg = (key, opts) => `<span class="seg2">${opts.map(([v, l]) => `<button data-set="${key}" data-v="${v}" class="${prefs[key] === v ? 'on' : ''}">${l}</button>`).join('')}</span>`;
	const sw = key => `<button class="sw${prefs[key] ? ' on' : ''}" data-sw="${key}" aria-label="${key}"></button>`;
	const side = prefs.side === 'esq';
	$('.body').innerHTML = `
	<div class="cfg-top"><button class="back" data-back>${svg('left')}Voltar</button><div><h2>Menu Esc</h2><div class="sub">Fica salvo neste computador e muda na hora. Tema e letra: cartão <b>Aparência</b>.</div></div></div>
	<div class="card"><h3>Layout</h3>
		<div class="lay-pick">
			<button class="lay${prefs.layout === 'central' ? ' on' : ''}" data-set="layout" data-v="central">
				<div class="mini"><i style="left:22%;right:22%;top:14%;bottom:14%"></i></div><b>Painel central</b><small>Abas em linha, grade larga.</small></button>
			<button class="lay${prefs.layout === 'lateral' ? ' on' : ''}" data-set="layout" data-v="lateral">
				<div class="mini"><i style="${side ? 'left' : 'right'}:0;width:38%;top:0;bottom:0;border-radius:${side ? '0 4px 4px 0' : '4px 0 0 4px'}"></i></div><b>Gaveta lateral</b><small>Abas na vertical, o jogo continua visível.</small></button>
		</div>
		<div class="row" style="${prefs.layout === 'lateral' ? '' : 'opacity:.4;pointer-events:none'}"><div class="lab"><b>Lado da gaveta</b><small>Só para a gaveta lateral.</small></div>${seg('side', [['esq', 'Esquerda'], ['dir', 'Direita']])}</div>
	</div>
	<div class="card"><h3>Aparência</h3>
		<div class="row"><div class="lab"><b>Tamanho dos cartões</b></div>${seg('dens', [['normal', 'Normal'], ['compact', 'Compacto']])}</div>
		<div class="row"><div class="lab"><b>Escurecer o jogo atrás do menu</b></div>${seg('dim', [['dim', 'Escurecer'], ['nodim', 'Transparente']])}</div>
		<div class="row"><div class="lab"><b>Mostrar "Usados há pouco"</b><small>Na aba Tudo.</small></div>${sw('recent')}</div>
		<div class="row"><div class="lab"><b>Mostrar a busca</b><small>Digitar com o menu aberto busca mesmo assim.</small></div>${sw('search')}</div>
	</div>
	<div class="card"><h3>Atalho</h3>
		<div class="row"><div class="lab"><b>Atalho secundário</b><small>Abre o menu no mapa, além do Esc, e fecha quando ele está aberto.</small></div><span class="hk"><button class="hk-rec"></button><button class="hk-clr">Limpar</button></span></div>
	</div>
	<div class="card"><h3>Fixados</h3>
		<div class="row"><div class="lab"><b>Restaurar fixados</b><small>Volta aos fixados iniciais.</small></div><button class="btn" data-resetpins>Restaurar</button></div>
	</div>`;
	hkControl?.cancel();
	hkControl = mountHotkeyControl({
		root: Esc.getRoot(), record: $('.hk-rec'), clear: $('.hk-clr'), emptyLabel: 'Nenhum',
		get: menuKey.key,
		set: menuKey.set,
	});
}

// Cartão Aparência (épico 33, #443): tema e opções do visual de TODAS as janelas (UiTheme), não só deste menu.
function renderLook() {
	const o = UiTheme.get();
	const seg = (key, opts) => `<span class="seg2">${opts.map(([v, l]) => `<button data-look="${key}" data-v="${v}" class="${String(o[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</span>`;
	const opt = key => UiTheme.OPTIONS[key];
	// quatro temas (#1775): cada cartão é uma família (skin) no escuro ou no claro; com "Seguir o Windows" o cartão ligado é o que está valendo
	const th = (v, theme, skin, l, sub) => `<button class="th ${v}${o.resolved === theme && o.skin === skin ? ' on' : ''}" data-theme="${theme}" data-skin="${skin}">
		<div class="sw8"><div class="tb"></div><div class="ct"><i></i><i></i><i></i><i></i><i></i><i></i></div></div><b>${l}</b><small>${sub}</small></button>`;
	$('.body').innerHTML = `
	<div class="cfg-top"><button class="back" data-back>${svg('left')}Voltar</button><div><h2>Aparência</h2><div class="sub">Vale para todas as janelas do jogo, fica salvo neste computador e muda na hora.</div></div></div>
	<div class="card"><h3>Tema</h3>
		<div class="theme-pick four">${th('dark', 'dark', 'padrao', 'Escuro', 'Azul-noite com dourado.')}${th('light', 'light', 'padrao', 'Claro', 'As cores da Mochila.')}${th('obsidiana', 'dark', 'ouro', 'Obsidiana', 'O visual da barra de atalhos.')}${th('marfim', 'light', 'ouro', 'Marfim', 'Papel claro com ouro velho.')}</div>
		<div class="row"><div class="lab"><b>Seguir o Windows</b><small>Alterna entre o escuro e o claro do par escolhido (Escuro e Claro, ou Obsidiana e Marfim).</small></div><button class="sw${o.theme === 'auto' ? ' on' : ''}" data-themeauto aria-label="Seguir o Windows"></button></div>
		<div class="row"><div class="lab"><b>Cor de destaque</b><small>Botão principal, aba e opção ligadas, campo em foco. Cada cor tem uma versão para o escuro e outra para o claro. Obsidiana e Marfim guardam a escolha delas.</small></div></div>
		<div class="acc-pick">${opt('accent').map(([v, l]) => `<button class="acc${String(o.accent) === v ? ' on' : ''}" data-look="accent" data-v="${v}" title="${l}" style="--d: var(${v === 'theme' ? '--ui-ac-theme' : `--acc-${v}-d`}); --l: var(${v === 'theme' ? '--ui-ac-theme' : `--acc-${v}-l`})"><i class="${v === 'theme' ? 'th-dot' : ''}"></i><span>${l}</span></button>`).join('')}</div>
	</div>
	<div class="card"><h3>Janelas</h3>
		<div class="row"><div class="lab"><b>Cor por módulo</b><small>Faixa: a cor de cada janela só no título. Destaque: botões e abas também.</small></div>${seg('ident', opt('ident'))}</div>
		<div class="row"><div class="lab"><b>Tamanho da letra</b></div>${seg('fs', opt('fs'))}</div>
		<div class="row"><div class="lab"><b>Título das janelas</b><small>Serifado é o estilo antigo do Midgard.</small></div>${seg('title', opt('title'))}</div>
		<div class="row"><div class="lab"><b>Densidade</b><small>Compacta encolhe botões, campos e espaços.</small></div>${seg('dens', opt('dens'))}</div>
		<div class="row"><div class="lab"><b>Janelas clássicas</b><small>Basic Information, atalhos, NPC, Habilidades, Grupo, Quests e as outras antigas do jogo.</small></div>${seg('classic', opt('classic'))}</div>
	</div>
	<div class="card"><h3>Sobre o jogo</h3>
		<div class="row"><div class="lab"><b>Tooltips e avisos</b><small>Sempre escuros lê melhor sobre mapas claros.</small></div>${seg('tips', opt('tips'))}</div>
		<div class="row"><div class="lab"><b>Widgets</b><small>Cada um pode ter o seu tema: botão direito nele → Tema, ou a lista com todos.</small></div><button class="btn" data-widgetthemes>Abrir a lista</button></div>
		<div class="row"><div class="lab"><b>Chat</b><small>Tema da janela do chat e das abas destacadas, separado do resto.</small></div>${seg('chat', opt('chat'))}</div>
		<div class="row"><div class="lab"><b>Editores de código</b><small>Campos de script com cores (Editor de itens e outros editores), separados do resto.</small></div>${seg('code', opt('code'))}</div>
		<div class="row"><div class="lab"><b>Barra de rolagem</b><small>Nas janelas novas e nas clássicas no tema. Do jogo é a barra em imagem antiga.</small></div>${seg('sb', opt('sb'))}</div>
	</div>
	<div class="card"><h3>Padrão</h3>
		<div class="row"><div class="lab"><b>Restaurar o padrão</b><small>Volta letra, densidade e opções acima ao começo. O tema fica.</small></div><button class="btn" data-lookreset>Restaurar</button></div>
	</div>`;
}

// Atalho secundário (#431), pelo hub (#572): abre no mapa e fecha com o menu aberto (escopo menu: vale com ele aberto).
// Digitando no chat ou gravando outro atalho, não é com ele. Uma tecla sem Ctrl/Alt/Shift com texto na busca é digitação.
// prefs.hotkey segue como cópia (escrita dupla).
const menuKey = Hotkeys.register({
	id: 'menu.alt', label: 'Abrir / fechar o menu Esc', module: 'Menu Esc', group: 'interface', scope: 'menu', typing: true,
	legacy: { prefs, field: 'hotkey' },
	when: () => Boolean(Esc?.__active),
	run: event => {
		const key = menuKey.key();
		if (visible) {
			if (!key.alt && !key.ctrl && !key.shift && $('.q').value) return false;
			hide();
		} else {
			if (hotkeyTyping(event)) return false;
			show();
		}
	},
});
// Com o menu aberto, as teclas sem Ctrl/Alt são dele (busca, 1-0, setas): nenhum atalho do hub age, só o do próprio menu.
Hotkeys.guard('menuEsc', event => visible && !event.altKey && !event.ctrlKey, { allow: ['menu'] });
// Outro atalho agiu com o menu aberto (Alt+tecla, Ctrl+tecla): o menu sai da frente, como faz com os atalhos do jogo.
window.addEventListener('ro-hotkey-run', e => { if (visible && e.detail?.id !== 'menu.alt') hide(); });

function renderHead() {
	const e = Session.Entity;
	const job = e ? String(MonsterTable[e.job] || '') : '';
	const map = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	let mapName = map;
	try { mapName = DB.getMapName(`${map}.rsw`, '') || map; } catch { /* nome cru */ }
	const pos = e?.position ? ` ${Math.round(e.position[0])}, ${Math.round(e.position[1])}` : '';
	const initials = job.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
	$('.avatar').textContent = initials;
	$('.nm').textContent = e?.display?.name || '';
	$('.sub').innerHTML = `${esc(job)}${e ? ` · Nv ${e.clevel ?? '?'} / ${e.joblevel ?? '?'}` : ''}<span class="map"><i>·</i>${esc(mapName)}${esc(pos)}</span>`
		+ (e && Number.isFinite(Number(e.money)) ? `<i>·</i>${Number(e.money).toLocaleString('pt-BR')} z` : '');
}

function applyLook() {
	$('.menu').className = `menu ${prefs.layout === 'lateral' ? 'lateral' : 'central'} ${prefs.side === 'esq' ? 'esq' : 'dir'}`;
	mx.classList.toggle('compact', prefs.dens === 'compact');
	mx.classList.toggle('nodim', prefs.dim === 'nodim');
	mx.classList.toggle('nosearch', !prefs.search);
}
function renderAll() {
	applyLook();
	const hk = $('.hk-help'), key = menuKey.key();
	hk.hidden = !key;
	hk.textContent = key ? Hotkeys.label(key) : '';
	renderHead();
	renderPins();
	renderTabs();
	renderBody();
}

// ---------------------------------------------------------------- ações
let toastTimer = 0;
function toast(msg) {
	const t = $('.toast');
	t.innerHTML = msg;
	t.classList.add('on');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}
function hide() {
	if (Esc?.ui?.hide) Esc.ui.hide();
	else if (Esc?._host) Esc._host.style.display = 'none';
}
function show() {
	if (Esc?.ui?.show) Esc.ui.show();
	else if (Esc?._host) Esc._host.style.display = '';
	Esc?.focus?.();
}
function openItem(id) {
	const it = BY[id];
	if (!it) return;
	if (it.self) {
		view = it.self === 'look' ? 'look' : 'cfg';
		$('.q').value = '';
		renderBody();
		return;
	}
	prefs.used = [id, ...(prefs.used || []).filter(x => x !== id)].slice(0, 6);
	save();
	hide();
	try { it.run(); } catch (error) { console.error('[MenuEsc] não abriu', it.l, error); }
}
function togglePin(id) {
	const i = prefs.pins.indexOf(id);
	if (i >= 0) prefs.pins.splice(i, 1);
	else if (pins().length >= 10) return toast('Já há 10 fixados. Tire um antes.');
	else prefs.pins.push(id);
	prefs.pins = prefs.pins.filter(x => BY[x] || !ITEMS.length);
	save();
	renderPins();
	renderBody();
}

// Sair (e Trocar personagem sem a janela Personagens): o segundo clique confirma (sem window.confirm). Clica no botão antigo, que avisa os ExitHooks.
const SYS = { char: 'Trocar personagem', exit: 'Sair do jogo' };
function sysAction(btn) {
	const k = btn.dataset.sys;
	const label = btn.querySelector('span');
	// Trocar personagem abre a janela Personagens (épico 32), que já pergunta antes de sair; sem ela, o caminho antigo.
	const troca = k === 'char' ? comp('TrocaPersonagem') : null;
	if (troca?.open) { hide(); troca.open(); return; }
	if (btn.classList.contains('confirm')) {
		btn.classList.remove('confirm');
		label.textContent = SYS[k];
		hide();
		Esc.getRoot().querySelector(k === 'char' ? '#Escape .charselect' : '#Escape .exit')?.click();
		return;
	}
	mx.querySelectorAll('.btn.confirm').forEach(b => { b.classList.remove('confirm'); b.querySelector('span').textContent = SYS[b.dataset.sys]; });
	btn.classList.add('confirm');
	label.textContent = 'Clique de novo para confirmar';
	setTimeout(() => {
		if (btn.classList.contains('confirm')) { btn.classList.remove('confirm'); label.textContent = SYS[k]; }
	}, 3000);
}

// ---------------------------------------------------------------- menu de contexto
function hideCtx() { const c = $('.ctx'); if (c) c.style.display = 'none'; }
function openCtx(event, id) {
	const it = BY[id];
	if (!it) return;
	const pinned = prefs.pins.includes(id);
	const c = $('.ctx');
	c.innerHTML = `<button data-c="open">${svg('open')}Abrir</button>
		<button data-c="pin">${svg('star')}${pinned ? 'Desafixar' : 'Fixar no topo'}</button>
		${pinned ? `<button data-c="first">${svg('first')}Mover para o primeiro</button>` : ''}`;
	c.style.display = 'block';
	const box = mx.getBoundingClientRect();
	c.style.left = `${Math.min(event.clientX - box.left, box.width - 210)}px`;
	c.style.top = `${Math.min(event.clientY - box.top, box.height - c.offsetHeight - 8)}px`;
	c.onclick = ev => {
		const b = ev.target.closest('button');
		if (!b) return;
		hideCtx();
		if (b.dataset.c === 'open') openItem(id);
		if (b.dataset.c === 'pin') togglePin(id);
		if (b.dataset.c === 'first') { prefs.pins = [id, ...prefs.pins.filter(x => x !== id)]; save(); renderPins(); }
	};
}

// ---------------------------------------------------------------- teclado (só com o menu aberto)
function moveFocus(key) {
	const root = Esc.getRoot();
	const tiles = [...$('.body').querySelectorAll('.tile')];
	if (!tiles.length) return;
	const cur = root.activeElement;
	if (!tiles.includes(cur)) { tiles[0].focus(); return; }
	const a = cur.getBoundingClientRect(), cx = a.left + a.width / 2, cy = a.top + a.height / 2;
	let best = null, bd = 1e9;
	for (const t of tiles) {
		if (t === cur) continue;
		const b = t.getBoundingClientRect(), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
		const ok = key === 'ArrowLeft' ? dx < -4 && Math.abs(dy) < a.height / 2
			: key === 'ArrowRight' ? dx > 4 && Math.abs(dy) < a.height / 2
				: key === 'ArrowUp' ? dy < -4 : dy > 4;
		if (!ok) continue;
		const d = Math.abs(dx) + Math.abs(dy) * (key === 'ArrowUp' || key === 'ArrowDown' ? 1 : 3);
		if (d < bd) { bd = d; best = t; }
	}
	if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
}
function onKey(event) {
	if (event.isComposing) return;
	if (!visible || event.key === 'Escape') return;
	const root = Esc.getRoot();
	const active = document.activeElement;
	const ours = active === Esc._host;
	// Outro campo de texto fora do menu (chat): não é com o menu.
	if (!ours && active && (active.matches?.('input, textarea') || active.isContentEditable)) return;
	const q = $('.q');
	const inSearch = root.activeElement === q;
	if (event.altKey || event.ctrlKey || event.metaKey) {
		if (inSearch && event.ctrlKey) { event.stopImmediatePropagation(); return; } // Ctrl+A/C/V no campo de busca
		if (event.altKey && event.key !== 'Alt') hide(); // atalho do jogo (Alt+E...) segue para o jogo e o menu sai da frente
		return;
	}
	// Com o menu aberto o teclado é dele: números, letras e Enter não chegam à barra de atalhos nem ao chat.
	event.stopImmediatePropagation();
	const body = $('.body');
	if (q.value && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
		const rows = [...body.querySelectorAll('.res')];
		if (!rows.length) return;
		event.preventDefault();
		if (event.key === 'Enter') { rows[Math.min(sel, rows.length - 1)].click(); return; }
		sel = (sel + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
		rows.forEach((r, i) => r.classList.toggle('sel', i === sel));
		rows[sel].scrollIntoView({ block: 'nearest' });
		return;
	}
	if (!q.value && /^[0-9]$/.test(event.key)) {
		event.preventDefault();
		const n = event.key === '0' ? 9 : Number(event.key) - 1;
		const id = pins()[n];
		if (id) openItem(id);
		return;
	}
	if (!q.value && !inCfg() && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
		event.preventDefault();
		moveFocus(event.key);
		return;
	}
	if (event.key === 'Enter') {
		const a = root.activeElement;
		if (a && a.matches('.tile, .pin[data-id], .chip, .res, button')) { event.preventDefault(); a.click(); }
		return;
	}
	if (event.key.length === 1 && !inSearch && !inCfg()) q.focus();
}

// ---------------------------------------------------------------- Esc dentro do menu: uma camada por tecla
function onEscape() {
	if (!visible) return false;
	if ($('.ctx').style.display === 'block') { hideCtx(); return true; }
	const q = $('.q');
	if (q.value) { q.value = ''; sel = 0; renderBody(); return true; }
	if (inCfg()) { view = 'grid'; renderBody(); return true; }
	return false;
}

// ---------------------------------------------------------------- montagem
const HTML = `
<div class="mx">
	<div class="dim"></div>
	<div class="menu central dir" role="dialog" aria-label="Menu">
		<div class="head">
			<div class="char"><div class="avatar"></div><div><div class="nm"></div><div class="sub"></div></div></div>
			<input class="q" data-ui-search placeholder="Buscar janela ou ajuste…" autocomplete="off" spellcheck="false"><kbd class="q-kbd">digite</kbd>
			<button class="hbtn b-cfg" title="Configurar este menu">${svg('gear')}</button>
			<button class="hbtn b-close" title="Fechar (Esc)">${svg('x')}</button>
		</div>
		<div class="pins">
			<div class="sec">Fixados <span class="n pin-n"></span><span class="grow"></span><span class="lnk">Para tirar: botão direito → Desafixar, ou arraste para a grade</span></div>
			<div class="pinrow"></div>
		</div>
		<nav class="tabs"></nav>
		<div class="body"></div>
		<div class="foot">
			<div class="help"><span><kbd>Esc</kbd><kbd class="hk-help" hidden></kbd>fecha</span><span><kbd>1–0</kbd>abre fixado</span><span><kbd>←↑→↓</kbd><kbd>Enter</kbd>navegar</span><span><kbd>Botão direito</kbd>opções</span></div>
			<button class="btn" data-sys="char">${svg('swap')}<span>Trocar personagem</span></button>
			<button class="btn red" data-sys="exit">${svg('power')}<span>Sair do jogo</span></button>
			<button class="btn pri b-resume">Continuar</button>
		</div>
	</div>
	<div class="ctx"></div>
	<div class="toast"></div>
</div>`;

function bind() {
	const body = $('.body');
	mx.addEventListener('mousedown', event => { if (!event.target.closest('.ctx')) hideCtx(); });
	mx.addEventListener('click', event => {
		const el = event.target.closest('[data-look],[data-theme],[data-themeauto],[data-widgetthemes],[data-lookreset],[data-star],[data-open],[data-set],[data-sw],[data-back],[data-resetpins],[data-sysres],.tile,.pin[data-id],.tab,[data-sys]');
		if (!el) return;
		if (el.dataset.look) { UiTheme.set({ [el.dataset.look]: el.dataset.v }); renderLook(); return; }
		if (el.dataset.theme) { UiTheme.set({ theme: el.dataset.theme, skin: el.dataset.skin }); renderLook(); return; }
		if ('widgetthemes' in el.dataset) { hide(); UIManager.getComponent('PosicoesWindow')?.open?.(); return; }
		if ('themeauto' in el.dataset) { const t = UiTheme.get(); UiTheme.set({ theme: t.theme === 'auto' ? t.resolved : 'auto' }); renderLook(); return; }
		if ('lookreset' in el.dataset) { UiTheme.reset(); renderLook(); toast('Aparência restaurada'); return; }
		if (el.dataset.star) { event.stopPropagation(); togglePin(el.dataset.star); return; }
		if (el.dataset.open) { openItem(el.dataset.open); return; }
		if (el.dataset.set) { prefs[el.dataset.set] = el.dataset.v; save(); applyLook(); renderPins(); renderBody(); return; }
		if (el.dataset.sw) { prefs[el.dataset.sw] = !prefs[el.dataset.sw]; save(); applyLook(); renderBody(); return; }
		if ('back' in el.dataset) { view = 'grid'; renderBody(); return; }
		if ('resetpins' in el.dataset) {
			prefs.pins = null;
			collect();
			toast('Fixados restaurados');
			renderPins();
			return;
		}
		if (el.dataset.sysres) { $('.q').value = ''; renderBody(); sysAction(mx.querySelector(`.foot [data-sys="${el.dataset.sysres}"]`)); return; }
		if (el.classList.contains('tile') || el.classList.contains('pin')) { openItem(el.dataset.id); return; }
		if (el.classList.contains('tab')) { prefs.tab = el.dataset.tab; view = 'grid'; save(); renderTabs(); renderBody(); body.scrollTop = 0; return; }
		if (el.dataset.sys) sysAction(el);
	});
	mx.addEventListener('contextmenu', event => {
		event.preventDefault();
		const el = event.target.closest('.tile,.pin[data-id],.res[data-open],.chip[data-open]');
		if (el) openCtx(event, el.dataset.id || el.dataset.open);
	});
	$('.dim').addEventListener('click', hide);
	$('.b-close').addEventListener('click', hide);
	$('.b-resume').addEventListener('click', hide);
	$('.b-cfg').addEventListener('click', () => { view = view === 'cfg' ? 'grid' : 'cfg'; $('.q').value = ''; renderBody(); });
	$('.q').addEventListener('input', () => { sel = 0; renderBody(); });

	// Arrastar: da grade para os fixados, reordenar fixados e tirar arrastando para a grade.
	let drag = null;
	mx.addEventListener('dragstart', event => {
		const el = event.target.closest?.('.tile,.pin[data-id]');
		if (!el) return;
		drag = { id: el.dataset.id, from: el.classList.contains('pin') ? Number(el.dataset.pin) : -1 };
		el.classList.add(el.classList.contains('pin') ? 'dragging' : 'drag');
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', drag.id);
	});
	mx.addEventListener('dragend', () => {
		mx.querySelectorAll('.dragging,.drag,.drop').forEach(x => x.classList.remove('dragging', 'drag', 'drop'));
		drag = null;
	});
	const row = $('.pinrow');
	row.addEventListener('dragover', event => {
		const slot = event.target.closest('.pin');
		if (!slot || !drag) return;
		event.preventDefault();
		row.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
		slot.classList.add('drop');
	});
	row.addEventListener('drop', event => {
		const slot = event.target.closest('.pin');
		if (!slot || !drag) return;
		event.preventDefault();
		const cur = pins();
		if (drag.from < 0 && !cur.includes(drag.id) && cur.length >= 10) { toast('Já há 10 fixados. Tire um antes.'); return; }
		const list = cur.filter(x => x !== drag.id);
		list.splice(Math.min(Number(slot.dataset.pin), list.length), 0, drag.id);
		prefs.pins = list.slice(0, 10);
		save();
		renderPins();
		renderBody();
	});
	body.addEventListener('dragover', event => { if (drag && drag.from >= 0) event.preventDefault(); });
	body.addEventListener('drop', event => { if (drag && drag.from >= 0) { event.preventDefault(); togglePin(drag.id); } });
	try { TouchScroll.attach(body); } catch { /* sem toque */ }
}

function onShow() {
	visible = true;
	try { collect(); } catch (error) { console.error('[MenuEsc] lista', error); }
	view = 'grid'; // abre sempre na grade; a configuração do menu é só uma passagem
	prefs.tab = 'all'; // abre sempre na aba Tudo (pedido do usuário, 14/12/2026); trocar de aba vale só até fechar
	$('.q').value = '';
	sel = 0;
	hideCtx();
	renderAll();
	setTimeout(() => { if (visible && prefs.search) $('.q').focus(); }, 30);
	listeners.forEach(fn => { try { fn(true); } catch { /* */ } });
}
function onHide() {
	visible = false;
	hideCtx();
	hkControl?.cancel();
	mx.querySelectorAll('.btn.confirm').forEach(b => { b.classList.remove('confirm'); b.querySelector('span').textContent = SYS[b.dataset.sys]; });
	listeners.forEach(fn => { try { fn(false); } catch { /* */ } });
}

/**
 * Liga o menu ao componente Escape. Chamado no fim do Escape.init().
 */
function attach(escape) {
	Esc = escape;
	const root = escape.getRoot();
	if (root.querySelector('.mx')) return;
	const style = document.createElement('style');
	style.textContent = CSS;
	root.appendChild(style);
	const holder = document.createElement('div');
	holder.innerHTML = HTML;
	mx = holder.firstElementChild;
	root.appendChild(mx);
	// busca do topo: campo único do kit (#555), mais alto aqui; a dica "digite" vai para dentro dele
	const qBox = UiTheme.search(mx.querySelector('.q'));
	qBox.classList.add('search');
	qBox.insertBefore(mx.querySelector('.q-kbd'), qBox.querySelector('.clr'));
	$ = s => mx.querySelector(s);
	escape.canStartDrag = () => false;
	escape._host.setAttribute('data-ui-touch', '');
	bind();
	HudButtonDock.setFiguras(P);
	HudButtonDock.setCatalog(itens);
	window.addEventListener('keydown', onKey, true);
	let was = escape._host.style.display !== 'none';
	new MutationObserver(() => {
		const now = escape._host.style.display !== 'none';
		if (now === was) return;
		was = now;
		if (now) onShow(); else onHide();
	}).observe(escape._host, { attributes: true, attributeFilter: ['style'] });
	if (was) onShow();
}

const MenuEsc = {
	attach,
	onEscape,
	show,
	hide,
	isOpen: () => visible,
	prefs,
	onToggle(fn) { listeners.push(fn); },
};
export default MenuEsc;

// ---------------------------------------------------------------- estilo (prévia aprovada, docs/menu-esc/prototipo.html)
const CSS = `
:host{left:0!important;top:0!important;width:100%!important;height:100%!important;scale:none!important;transform:none!important}
#Escape{display:none!important}
.mx{--bg:color-mix(in srgb,var(--ui-bg) 95%,transparent);--bg2:color-mix(in srgb,var(--ui-bg) 92%,var(--ui-tx) 3%);--tile:var(--ui-card);--tile-h:var(--ui-card-h);--line:var(--ui-line);--line2:var(--ui-line-2);
	--tx:var(--ui-tx);--tx2:var(--ui-tx-2);--tx3:var(--ui-tx-3);--ac:var(--ui-ac);--ac2:var(--ui-ac-soft);--ok:var(--ui-ok);--bad:var(--ui-bad);--blue:var(--ui-info);--lock:var(--ui-gold);
	position:absolute;inset:0;font:calc(var(--ui-fs) + 1px)/1.35 var(--ui-font);color:var(--tx);text-align:left;user-select:none}
.mx *{box-sizing:border-box}
.mx button{font:inherit;color:inherit}
.mx kbd{font:600 calc(var(--ui-fs) - 3px)/1 var(--ui-font);letter-spacing:.02em}
.dim{position:absolute;inset:0;background:var(--ui-scrim);backdrop-filter:blur(2px)}
.mx.nodim .dim{background:transparent;backdrop-filter:none}
.menu{position:absolute;display:grid;color:var(--tx);background:linear-gradient(180deg,var(--bg2),var(--bg));border:1px solid var(--line2);
	box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(14px);animation:mIn .16s ease-out}
@keyframes mIn{from{opacity:0}to{opacity:1}}
.menu.central{left:50%;top:50%;width:min(1060px,94%);height:min(720px,86%);border-radius:min(16px, var(--ui-r-max, 99px));transform:translate(-50%,-50%);
	grid-template-columns:1fr;grid-template-rows:auto auto auto 1fr auto;grid-template-areas:"head" "pins" "tabs" "body" "foot"}
.menu.lateral{top:0;bottom:0;width:min(660px,96%);grid-template-columns:172px 1fr;grid-template-rows:auto auto 1fr auto;
	grid-template-areas:"head head" "pins pins" "tabs body" "foot foot"}
.menu.lateral.dir{right:0;border-radius:min(16px, var(--ui-r-max, 99px)) 0 0 min(16px, var(--ui-r-max, 99px));border-right:0}
.menu.lateral.esq{left:0;border-radius:0 min(16px, var(--ui-r-max, 99px)) min(16px, var(--ui-r-max, 99px)) 0;border-left:0}
/* faixa do topo (personagem, busca, fixados) em cartão: no claro fica branca sobre o cinza da grade (tiles também em --ui-card) */
.head,.pins{background:var(--ui-card)}
.menu.central .head{border-radius:min(16px, var(--ui-r-max, 99px)) min(16px, var(--ui-r-max, 99px)) 0 0}.menu.lateral.dir .head{border-radius:min(16px, var(--ui-r-max, 99px)) 0 0 0}.menu.lateral.esq .head{border-radius:0 min(16px, var(--ui-r-max, 99px)) 0 0}
.head{grid-area:head;display:flex;align-items:center;gap:10px;padding:16px 18px 12px;border-bottom:1px solid var(--line)}
.char{display:flex;align-items:center;gap:11px;min-width:0;margin-right:4px}
.avatar{width:44px;height:44px;border-radius:min(12px, var(--ui-r-max, 99px));flex:none;display:grid;place-items:center;font-weight:700;font-size:calc(var(--ui-fs) + 2px);background:var(--ui-ac-soft);border:1px solid var(--line2);color:var(--ui-ac)}
.char .nm{font-weight:600;font-size:calc(var(--ui-fs) + 2px);white-space:nowrap}
.char .sub{color:var(--tx2);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap}
.char .sub i{font-style:normal;color:var(--tx3);margin:0 5px}
.menu.lateral .char .sub .map{display:none}
.search.ui-search{flex:1;gap:8px;min-width:120px;height:38px;padding:0 10px 0 12px;border-radius:10px}
.search svg{width:16px;height:16px}
.search input{user-select:text}
.search kbd{color:var(--tx3);border:1px solid var(--line2);border-radius:min(4px, var(--ui-r-max, 99px));padding:3px 5px}
.mx.nosearch .search{visibility:hidden}
.hbtn{width:36px;height:36px;border-radius:min(9px, var(--ui-r-max, 99px));border:1px solid var(--line);background:var(--tile);cursor:pointer;display:grid;place-items:center;color:var(--tx2);flex:none;padding:0}
.hbtn:hover{background:var(--tile-h);color:var(--tx)}
.hbtn.on{color:var(--ac);border-color:color-mix(in srgb,var(--ui-ac) 40%,transparent);background:var(--ac2)}
.hbtn.on:hover { filter: var(--ui-hov-f); }
.hbtn svg{width:18px;height:18px}
.btn{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--line2);background:var(--tile);cursor:pointer;display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
.btn:hover{background:var(--tile-h)}
.btn svg{width:16px;height:16px}
.btn.pri{background:var(--ac);border-color:var(--ac);color:var(--ui-on-ac);font-weight:600}
.btn.pri:hover{filter:var(--ui-hov-f)}
.btn.red{background:color-mix(in srgb,var(--ui-bad) 16%,transparent);border-color:color-mix(in srgb,var(--ui-bad) 50%,transparent);color:var(--ui-bad)}
.btn.confirm{background:color-mix(in srgb,var(--ui-bad) 85%,transparent);border-color:var(--bad);color:#fff}
.pins{grid-area:pins;padding:12px 18px 14px;border-bottom:1px solid var(--line)}
.sec{display:flex;align-items:center;gap:8px;margin-bottom:9px;color:var(--ui-sec-tx);font-size:calc(var(--ui-fs) - 2px);font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.sec .n{color:var(--tx3);font-weight:500;letter-spacing:0;text-transform:none}
.sec .grow{flex:1}
.sec .lnk{color:var(--tx3);font-weight:500;letter-spacing:0;text-transform:none}
.pinrow{display:grid;grid-template-columns:repeat(10,1fr);gap:8px}
.menu.lateral .pinrow{grid-template-columns:repeat(5,1fr)}
.pin{position:relative;height:80px;border-radius:min(12px, var(--ui-r-max, 99px));border:1px solid var(--line);background:linear-gradient(180deg,color-mix(in srgb,var(--ui-ac) 10%,transparent),color-mix(in srgb,var(--ui-ac) 3%,transparent));
	display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;cursor:pointer;padding:6px 4px;transition:transform .08s,background .12s,border-color .12s}
.pin:hover{border-color:color-mix(in srgb,var(--ui-ac) 45%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--ui-ac) 18%,transparent),color-mix(in srgb,var(--ui-ac) 5%,transparent))}
.pin:active{transform:scale(.97)}
.pin svg{width:24px;height:24px;color:var(--ui-gold)}
.pin .l{font-size:calc(var(--ui-fs) - 1.5px);text-align:center;line-height:1.15;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pin .k{position:absolute;left:6px;top:5px;color:var(--tx3);font-size:calc(var(--ui-fs) - 3px);font-weight:700}
.pin kbd{position:absolute;right:5px;top:5px;color:var(--tx3);background:var(--ui-field);border:1px solid var(--line);border-radius:min(4px, var(--ui-r-max, 99px));padding:2px 3px;font-size:calc(var(--ui-fs) - 4px)}
.pin.empty{background:none;border:1px dashed var(--line2);color:var(--tx3);cursor:default}
.pin.empty .l{font-size:calc(var(--ui-fs) - 2px)}
.pin.drop{border-color:var(--ac);border-style:solid;background:var(--ac2)}
.pin.dragging{opacity:.35}
.badge{position:absolute;right:6px;bottom:6px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--blue);color:var(--ui-on-ac);font-size:calc(var(--ui-fs) - 2px);font-weight:700;display:grid;place-items:center}
.pin .pi{position:relative;display:grid;place-items:center}
.pin .badge{right:-12px;top:-7px;bottom:auto;min-width:16px;height:16px;font-size:calc(var(--ui-fs) - 3px);padding:0 4px;box-shadow:0 0 0 2px #1a1f2c}
.note{position:absolute;left:0;right:0;bottom:5px;text-align:center;font-size:calc(var(--ui-fs) - 3px);color:var(--ok)}
.pin.has-note .l{margin-bottom:8px}
.pin.has-note svg{margin-top:-4px}
.art{display:grid;place-items:center;width:30px;height:30px;border-radius:min(7px, var(--ui-r-max, 99px));background:var(--ui-title-bg);border:1px solid var(--ui-line-2);color:var(--ui-tx);font-size:calc(var(--ui-fs) + 3px);overflow:hidden}
.art svg,.art img{width:22px!important;height:22px!important;color:var(--ui-tx)}
.art .ui-hudglyph{color:var(--ui-gold);font-size:18px;line-height:1}.chip .art .ui-hudglyph{font-size:11px}
.tabs{grid-area:tabs;display:flex;gap:4px;padding:10px 18px 0;border-bottom:1px solid var(--line)}
.tab{position:relative;display:flex;align-items:center;gap:7px;border:0;background:none;padding:9px 12px 11px;cursor:pointer;color:var(--tx2);border-radius:min(8px, var(--ui-r-max, 99px)) min(8px, var(--ui-r-max, 99px)) 0 0;white-space:nowrap}
.tab svg{width:16px;height:16px;opacity:.8;flex:none}
.tab .c{font-size:calc(var(--ui-fs) - 2px);color:var(--tx3);background:var(--ui-tile);border-radius:10px;padding:1px 6px}
.tab:hover{color:var(--tx);background:var(--tile)}
.tab.on{color:var(--tx)}
.tab.on:hover { filter: var(--ui-hov-f); }
.tab.on::after{content:"";position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:2px;background:var(--ac)}
.tab.on svg{color:var(--ac);opacity:1}
.menu.lateral .tabs{flex-direction:column;padding:12px 8px;border-bottom:0;border-right:1px solid var(--line);gap:2px}
.menu.lateral .tab{border-radius:min(8px, var(--ui-r-max, 99px));padding:9px 10px}
.menu.lateral .tab .c{margin-left:auto}
.menu.lateral .tab.on{background:var(--ac2)}
.menu.lateral .tab.on::after{left:-8px;right:auto;top:8px;bottom:8px;width:3px;height:auto}
.mx.searching .tabs,.mx.incfg .tabs{opacity:.35;pointer-events:none}
.body{grid-area:body;overflow:auto;padding:14px 18px 18px;scrollbar-width:thin;scrollbar-color:var(--ui-tx-3) transparent;min-height:0}
.group+.group{margin-top:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:8px}
.mx.compact .grid{grid-template-columns:repeat(auto-fill,minmax(104px,1fr))}
.tile{position:relative;height:92px;border-radius:min(12px, var(--ui-r-max, 99px));border:1px solid var(--line);background:var(--tile);cursor:pointer;
	display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:8px 6px;outline:0;transition:background .12s,border-color .12s,transform .08s}
.mx.compact .tile{height:76px;gap:6px}
.tile:hover,.tile:focus-visible{background:var(--tile-h);border-color:var(--line2)}
.tile:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--ui-ac) 55%,transparent)}
.tile:active{transform:scale(.97)}
.tile .ic{width:38px;height:38px;border-radius:min(10px, var(--ui-r-max, 99px));display:grid;place-items:center;background:var(--ui-tile)}
.mx.compact .tile .ic{width:30px;height:30px}
.tile .ic>svg{width:22px;height:22px}
.mx.compact .tile .ic>svg{width:19px;height:19px}
.tile .l{font-size:calc(var(--ui-fs) - 0.5px);text-align:center;line-height:1.15;max-width:100%}
.tile kbd{position:absolute;right:6px;top:6px;color:var(--tx3);background:var(--ui-field);border:1px solid var(--line);border-radius:min(4px, var(--ui-r-max, 99px));padding:2px 4px}
.tile .star{position:absolute;left:5px;top:5px;width:22px;height:22px;border-radius:min(6px, var(--ui-r-max, 99px));display:none;place-items:center;color:var(--tx3);cursor:pointer}
.tile:hover .star,.tile.pinned .star{display:grid}
.tile.pinned .star{color:var(--ac)}
.tile .star:hover{background:var(--ui-tile-h);color:var(--ac)}
.tile .star svg{width:14px;height:14px}
.tile.has-note .l{margin-bottom:6px}
.tile.drag{opacity:.4}
.c-char .ic{color:var(--ui-info);background:color-mix(in srgb,var(--ui-info) 10%,transparent)}
.c-item .ic{color:var(--ui-gold);background:color-mix(in srgb,var(--ui-ac) 10%,transparent)}
.c-hunt .ic{color:var(--ui-ok);background:color-mix(in srgb,var(--ui-ok) 10%,transparent)}
.c-social .ic{color:var(--ui-trait);background:color-mix(in srgb,var(--ui-trait) 10%,transparent)}
.c-cfg .ic{color:var(--ui-tx-2);background:var(--ui-tile-h)}
.recent{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
.chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:14px;border:1px solid var(--line);background:var(--tile);cursor:pointer;font-size:calc(var(--ui-fs) - 1px);color:var(--tx2)}
.chip:hover{background:var(--tile-h);color:var(--tx)}
.chip>svg{width:14px;height:14px}
.chip .art{width:18px;height:18px;border-radius:min(4px, var(--ui-r-max, 99px))}
.chip .art svg,.chip .art img{width:13px!important;height:13px!important}
.res{display:flex;align-items:center;gap:12px;width:100%;padding:9px 10px;border-radius:min(9px, var(--ui-r-max, 99px));border:1px solid transparent;background:none;cursor:pointer;text-align:left}
.res:hover,.res.sel{background:var(--tile-h);border-color:var(--line)}
.res.sel:hover { filter: var(--ui-hov-f); }
.res .ic{width:32px;height:32px;border-radius:min(8px, var(--ui-r-max, 99px));display:grid;place-items:center;flex:none}
.res .ic>svg{width:18px;height:18px}
.res .t{flex:1;min-width:0}
.res .t b{font-weight:600}
.res .t mark{background:none;color:var(--ac)}
.res .t small{display:block;color:var(--tx3);font-size:calc(var(--ui-fs) - 1.5px)}
.res kbd{color:var(--tx3);border:1px solid var(--line);border-radius:min(4px, var(--ui-r-max, 99px));padding:3px 5px}
.res .go{color:var(--tx3);font-size:calc(var(--ui-fs) - 2px)}
.res.act .ic{color:var(--ui-trait);background:color-mix(in srgb,var(--ui-trait) 12%,transparent)}
.empty-s{color:var(--tx3);padding:30px;text-align:center}
.cfg-top{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.hk{display:inline-flex;gap:6px;flex:none}
.hk .hk-record{min-width:120px}
.cfg-top h2{margin:0;font-size:calc(var(--ui-fs) + 3px);font-weight:600}
.cfg-top .sub{color:var(--tx3);font-size:calc(var(--ui-fs) - 1px)}
.back{height:30px;padding:0 10px;border-radius:min(8px, var(--ui-r-max, 99px));border:1px solid var(--line);background:var(--tile);cursor:pointer;display:inline-flex;align-items:center;gap:6px;color:var(--tx2)}
.back:hover{background:var(--tile-h);color:var(--tx)}
.back svg{width:14px;height:14px}
.card{border:1px solid var(--line);border-radius:min(12px, var(--ui-r-max, 99px));background:var(--ui-card);margin-bottom:12px}
.card h3{margin:0;padding:11px 14px 0;font-size:calc(var(--ui-fs) - 2px);font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--ui-sec-tx)}
.row{display:flex;align-items:center;gap:16px;padding:11px 14px;border-top:1px solid var(--line)}
.card h3+.row{border-top:0}
.row .lab{flex:1;min-width:0}
.row .lab b{display:block;font-weight:500}
.row .lab small{color:var(--tx3);font-size:calc(var(--ui-fs) - 1px)}
/* cor de destaque (#464): a bolinha mostra a versão do tema em uso; "Do tema" mostra o dourado e o azul lado a lado */
.acc-pick{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 14px}
.acc{display:inline-flex;align-items:center;gap:7px;padding:5px 11px 5px 6px;border:1px solid var(--line);border-radius:999px;background:var(--ui-field);color:var(--tx2);cursor:pointer;font-size:calc(var(--ui-fs) - 0.5px)}
.acc:hover{border-color:var(--line2);color:var(--tx)}
.acc.on{border-color:var(--ui-ac);color:var(--tx);font-weight:600;box-shadow:0 0 0 1px var(--ui-ac) inset}
.acc.on:hover { filter: var(--ui-hov-f); }
.acc i{width:16px;height:16px;border-radius:50%;background:var(--d);box-shadow:0 0 0 1px color-mix(in srgb,var(--tx) 25%,transparent)}
:host-context(html[data-ui-theme="light"]) .acc i{background:var(--l)}
.acc i.th-dot,:host-context(html[data-ui-theme="light"]) .acc i.th-dot{background:linear-gradient(135deg,var(--acc-gold-d) 50%,var(--acc-blue-l) 50%)}
.seg2{display:inline-flex;padding:3px;gap:3px;border-radius:min(9px, var(--ui-r-max, 99px));background:var(--ui-field);border:1px solid var(--line)}
.seg2 button{border:0;background:none;padding:5px 11px;border-radius:min(6px, var(--ui-r-max, 99px));cursor:pointer;color:var(--tx2);font-size:calc(var(--ui-fs) - 0.5px)}
.seg2 button:hover{color:var(--tx)}
.seg2 button.on{background:var(--ac);color:var(--ui-on-ac);font-weight:600}
.seg2 button.on:hover { filter: var(--ui-hov-f); }
.sw{position:relative;width:38px;height:22px;border-radius:11px;border:0;background:var(--ui-tile-h);cursor:pointer;flex:none;transition:background .15s;padding:0}
.sw::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
.sw.on{background:var(--ac)}
.sw.on::after{left:19px;background:#fff}
.theme-pick.four{grid-template-columns:repeat(4,1fr)}
.lay-pick,.theme-pick{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:4px 14px 14px}
.lay,.th{border:1px solid var(--line);border-radius:min(10px, var(--ui-r-max, 99px));background:var(--ui-field);padding:10px;cursor:pointer;text-align:left}
.lay:hover,.th:hover{border-color:var(--line2)}
.lay.on,.th.on{border-color:var(--ac);box-shadow:0 0 0 1px var(--ac) inset}
.th.on:hover { filter: var(--ui-hov-f); }
.lay.on:hover { filter: var(--ui-hov-f); }
.lay b,.th b{display:block;font-weight:600;margin-top:8px}
.lay small,.th small{color:var(--tx3);font-size:calc(var(--ui-fs) - 1px)}
.lay .mini{position:relative;height:78px;border-radius:6px;background:linear-gradient(160deg,#3f6337,#2c4528);overflow:hidden} /* tema:amostra */
.lay .mini i{position:absolute;background:rgba(18,24,36,.92);border:1px solid rgba(255,255,255,.18);border-radius:4px} /* tema:amostra */
.th .sw8{height:58px;border-radius:min(6px, var(--ui-r-max, 99px));overflow:hidden;display:grid;grid-template-rows:14px 1fr;border:1px solid rgba(0,0,0,.2)}
.th .sw8 .ct{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;padding:6px}
.th .sw8 .ct i{border-radius:min(3px, var(--ui-r-max, 99px));height:14px}
.th.dark .sw8 .tb{background:#1a2030}.th.dark .sw8 .ct{background:#121722}.th.dark .sw8 .ct i{background:#262d3d}.th.dark .sw8 .ct i:first-child{background:#5b4a28} /* tema:amostra */
.th.obsidiana .sw8{border-color:#94743a;border-radius:0}.th.obsidiana .sw8 .tb{background:linear-gradient(#1c1f29,#12151d);border-bottom:1px solid #94743a}.th.obsidiana .sw8 .ct{background:#0b0d13}.th.obsidiana .sw8 .ct i{background:#1d1f27;border:1px solid #54472d;border-radius:0}.th.obsidiana .sw8 .ct i:first-child{border-color:#e6bf6c} /* tema:amostra */
.th.marfim .sw8{border-color:#a9782c;border-radius:0}.th.marfim .sw8 .tb{background:linear-gradient(#fffaf0,#eee1c5);border-bottom:1px solid #a9782c}.th.marfim .sw8 .ct{background:#f6efdf}.th.marfim .sw8 .ct i{background:#fffdf8;border:1px solid #c9ad74;border-radius:0}.th.marfim .sw8 .ct i:first-child{border-color:#8a5c14} /* tema:amostra */
.th.light .sw8 .tb{background:linear-gradient(#f7f9fc,#dde3ee)}.th.light .sw8 .ct{background:#fff}.th.light .sw8 .ct i{background:linear-gradient(#fff,#e9eef6);border:1px solid #b7c0d0}.th.light .sw8 .ct i:first-child{border-color:#dca23a} /* tema:amostra */
.foot{grid-area:foot;display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid var(--line);background:var(--ui-field);border-radius:0 0 min(16px, var(--ui-r-max, 99px)) min(16px, var(--ui-r-max, 99px))}
.menu.lateral .foot{border-radius:0 0 0 min(16px, var(--ui-r-max, 99px))}
.menu.lateral.esq .foot{border-radius:0 0 min(16px, var(--ui-r-max, 99px)) 0}
.foot .help{flex:1;color:var(--tx3);font-size:calc(var(--ui-fs) - 1.5px);display:flex;gap:14px;flex-wrap:wrap;min-width:0}
.foot .help kbd{color:var(--tx2);border:1px solid var(--line2);border-radius:min(4px, var(--ui-r-max, 99px));padding:2px 5px;margin-right:4px}
.menu.lateral .foot .help{visibility:hidden}
.ctx{position:absolute;z-index:150;min-width:190px;padding:5px;border-radius:min(10px, var(--ui-r-max, 99px));background:var(--ui-menu-bg);border:1px solid var(--line2);box-shadow:0 14px 40px rgba(0,0,0,.5);display:none}
.ctx button{display:flex;width:100%;align-items:center;gap:9px;padding:7px 10px;border:0;background:none;border-radius:min(7px, var(--ui-r-max, 99px));cursor:pointer;text-align:left;font-size:var(--ui-fs)}
.ctx button:hover{background:var(--tile-h)}
.ctx button svg{width:15px;height:15px;color:var(--tx2)}
.toast{position:absolute;left:50%;bottom:84px;transform:translate(-50%,20px);z-index:160;background:var(--ui-menu-bg);border:1px solid var(--line2);color:var(--tx);
	padding:9px 16px;border-radius:min(10px, var(--ui-r-max, 99px));box-shadow:0 10px 30px rgba(0,0,0,.4);opacity:0;transition:.18s;pointer-events:none}
.toast.on{opacity:1;transform:translate(-50%,0)}

`;
