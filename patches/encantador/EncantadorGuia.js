/** Assuntos do "Como funciona" do Encantador (WinGuide). Os números vêm da configuração do servidor. */
import G from 'UI/Components/UiTheme/WinGuide.js';
import { esc, fmt, zen } from 'UI/Components/CraftKit/OficioTela.js';
import { FAMS, LINHAS, SIGIL, HEART, CROWN, CORACAO } from './EncantadorDados.js';

export const topics = T => [
	{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('O Encantador prende nas suas peças encantamentos mais fortes que os da Forja, pagos com o que sai das dungeons.')
		+ G.steps([['Escolha a peça', 'Vale a que você está vestindo: arma, armadura, capa, botas ou topo da cabeça.'], ['Escolha o encantamento', 'À direita de cada um aparece quanto o seu golpe sobe no nível máximo. Clique num nível para ver o que ele dá.'], ['Encante', 'Perto do encantador. Cada nível é uma tentativa, com os materiais e a chance à mostra.']])
		+ G.note('<b>Falhar não quebra, não baixa o nível e soma chance</b> para a próxima tentativa.', 'ok') + G.go('enc', 'Encantar') },
	{ id: 'regras', icon: '📏', name: 'O que cabe onde', html: () => G.lead('Cada peça tem quatro espaços: os de carta, e o resto para encantamentos.')
		+ G.table(['Peça', 'O que aceita daqui'], [['Arma', 'um Supremo ou um Achado de arma'], ['Armadura, capa, botas e topo da cabeça', 'uma linha ou um Achado de peça em cada, sem repetir'], ['Escudo, acessórios, shadow e visual', 'nada']])
		+ G.p('Os encantamentos da Forja e o Selo continuam nos outros espaços da mesma peça. Se os quatro estiverem ocupados, você escolhe o que sai.')
		+ G.p('Duas peças vestidas com a mesma linha: só a mais forte conta. Com duas armas, vale o Supremo da mão direita.') },
	{ id: 'trocar', icon: '🔄', name: 'Trocar sem perder', html: () => G.lead('O que sai de uma peça nunca se perde.')
		+ G.p('Ele fica em <b>Guardados</b>, no nível em que estava, e volta de graça e sem chance de falha. Guardados é da conta: serve para os seus outros personagens.')
		+ G.p('Trocou de capa? Vista a nova: o encantamento da antiga, mesmo na mochila, vem para ela de graça.')
		+ G.p('O que era da Forja volta só para a mesma peça, no mesmo espaço. O Selo serve em outra cópia da mesma peça.') + G.go('gua', 'Ver os Guardados') },
	{ id: 'achados', icon: '✨', name: 'Achados', html: () => G.lead('São encantamentos que o Encantador não faz: caem prontos no Abismo.')
		+ G.steps([['Vença no Abismo', 'Em vitória com baú há uma chance de sair um. Os de arma só do Abismo IV em diante.'], ['Ele vai para Guardados', 'Na hora, e serve para qualquer personagem da conta.'], ['Ponha na peça', 'De graça e sem chance de falha. Tira e põe quantas vezes quiser.']])
		+ G.p('O Achado ocupa o lugar do encantamento daqui: na arma, o do Supremo; na peça, o da linha. Por isso é uma escolha, e não um bônus a mais.')
		+ G.p('Quase todos são um efeito de chance: liga sozinho enquanto você bate e dura alguns segundos. Quem bate rápido o mantém quase sempre ligado, e quem bate devagar aproveita menos. O "seu golpe" de um Achado é com o efeito ligado.')
		+ G.p('Saem primeiro os que a sua conta nunca achou.') },
	{ id: 'materiais', icon: '💎', name: 'Materiais', html: () => G.lead('Cada linha pede o material de duas dungeons. O Supremo pede o de três.')
		+ G.table(['Linha', 'Materiais'], FAMS.slice(0, LINHAS).map(f => [esc(f.n), f.m.map(m => G.item(m, T.nome(m))).join(' ')]))
		+ G.table(['Níveis', 'Pede também', 'De onde vem'], [['1 a 3', 'nada', 'qualquer dificuldade'], ['4 a 6', G.item(CORACAO, T.nome(CORACAO)), T.origem(CORACAO)], ['7 e 8', G.item(SIGIL, T.nome(SIGIL)), T.origem(SIGIL)], ['9 e 10', G.item(HEART, T.nome(HEART)), T.origem(HEART)], ['Joias', G.item(CROWN, T.nome(CROWN)), T.origem(CROWN)]])
		+ G.note('O <b>Abismo</b> fica na janela Dungeons, embaixo do Pesadelo: vença uma dungeon no Pesadelo para abri-lo nela. Cada nível vencido abre o próximo em todas.') + G.go('mat', 'Ver os materiais') },
	{ id: 'custo', icon: '🎲', name: 'Custos e chances', html: () => G.lead('O custo cresce com o nível. O Supremo começa no custo do nível 7 e termina no da última Joia.')
		+ (T.cat ? G.table(['Nível', 'Cada material', 'Especial', 'Dust', 'Zeny', 'Chance', 'Cada falha soma'], Array.from({ length: 13 }, (_x, i) => i + 1).map(p => [p > 10 ? `Joia ${p - 3}` : p, fmt(T.v(`mat${p}`)), T.v(`esp${p}`) ? fmt(T.v(`esp${p}`)) : '–', fmt(T.v(`dust${p}`)), zen(T.v(`zeny${p}`) * 1000), `${T.v(`ch${p}`)}%`, T.v(`so${p}`) ? `${T.v(`so${p}`)}%` : '–'])) : '') },
	{ id: 'golpe', icon: '⚔', name: 'O que é "seu golpe"', html: () => G.lead('É quanto cada golpe seu aumenta: x1,20 quer dizer 20% mais dano.')
		+ G.p('O servidor faz a conta com o seu personagem de agora: as peças, as cartas, os buffs e as habilidades com que você mais bate, pelo que o Medidor de DPS já mediu. Com os buffs ligados o número fica mais perto do da luta.')
		+ G.p('Não entram a velocidade de ataque e a conjuração, e é uma estimativa: espere alguns por cento de diferença.') },
];
