/**
 * Falas da Halloween Town nativa (épico 39), traduzidas do evento original de Lil Art.
 * Nomes e termos do jogo ficam em inglês (Casper, Blair, Halloween Town, Blue Moon, Jack-o'-Champion, Halloween Coin...).
 *
 * FALAS[chave] = { who, where, lines: [...], card: índice da linha que vai no cartão (padrão: a última) }
 * O servidor manda "@@event halloween fala <chave> [extra]"; o cartão mostra uma linha e o Diário guarda todas.
 * Funções recebem o extra (número ou nome) e devolvem o mesmo formato.
 */
export const PESSOAS = {
	casper: { who: 'Casper', portrait: 'hw_casper.bmp', tone: 'var(--ui-gold)' },
	blair: { who: 'Blair', portrait: 'hw_blair.bmp', tone: 'var(--ui-trait)' },
	crianca: { who: 'Lost Child', portrait: '', tone: 'var(--ui-info)' },
	heroi: { who: '', portrait: '', tone: 'var(--ui-ac)' },
	narra: { who: 'Halloween Town', portrait: '', tone: 'var(--ui-tx-2)' },
	jakk: { who: 'Jakk', portrait: 'hw_jakk.bmp', tone: 'var(--ui-gold)' },
};

/** A história que o Casper contava em Niflheim (janela de entrada → "Ler a história completa"). */
export const HISTORIA = [
	'Você... você consegue me ver? Então ainda dá tempo. Por favor, escute. São 23:59, e em um minuto o portal para Halloween Town se fecha deste lado.',
	'Havia uma bruxa chamada Blair. O povo de Halloween Town a amarrou numa estaca e a queimou viva.',
	'Mas a alma dela não foi embora. Ficou para trás, branca como cinza e retorcida de ódio, rondando a cidade e caçando quem tinha posto fogo na sua pele.',
	'O bosque a acolheu. Ela fez dele a sua casa, fundo nas sombras... e quanto mais fundo ia, menos importava quem ela matava. A vingança já não bastava.',
	'Ela destruiu a cidade inteira. Os que ela matou viraram monstros. Os que sobreviveram fugiram até Umbala e nunca mais voltaram.',
	'Eu? Fui a última alma que ela sugou. Ela já estava cansada, o poder dela minguava, e não conseguiu me corromper. Saí disso assim: uma sombra... mas ainda eu mesmo.',
	'Hoje é noite de Halloween. Hoje as sombras estão mais fortes, e a Blair quer que elas engulam Midgard inteira. Ninguém nunca foi forte o bastante para enfrentá-la.',
	'Só um nobre guerreiro da luz poderia detê-la. E por sorte, ou por destino, encontrei você faltando um minuto para o portal fechar.',
	'Tome esta vassoura. Está empoeirada, mas conhece o caminho. Escolha para qual lua voar... e quanto mais brilhante a lua, mais furiosos os mortos.',
];

const CRIANCAS = [
	'',
	'Já é de manhã? A mamãe disse para esperar perto das abóboras até o sino tocar... o sino tocou faz muito tempo.',
	'Eu era um vampiro no Halloween! Um vampiro bem assustador! ...Aí as sombras chegaram, e agora sou um fantasma de verdade. Não gosto disso.',
	'Escondi todos os meus doces para as crianças grandes não pegarem. Agora não acho nem os doces NEM a minha casa.',
	'Você é um herói? O Casper diz que heróis sempre voltam pelos pequenos. Eu fiquei contando... contei até um milhão.',
	'Minha irmã mais velha correu para Umbala. Disse que voltaria para me buscar. Ela vem?',
	'Não estou com medo. NÃO estou. ...Você pode segurar minha mão mesmo assim? Fantasmas podem dar as mãos, né?',
];

export const FALAS = {
	chegada: { p: 'casper', where: 'chegada', card: 8, lines: [
		'Conseguimos! Está ouvindo? O sino da igreja. Meia-noite. O portal atrás de nós está selado até isto acabar.',
		'Bem-vindo a Halloween Town... ou ao que sobrou dela.',
		'Já foi o lugar mais animado de todos os reinos. Lanternas de abóbora em cada varanda, doces em cada porta, crianças fantasiadas correndo pela praça até o sol nascer.',
		'Agora olhe só. Ruínas, túmulos e árvores mortas. Cada monstro lá fora já foi meu vizinho.',
		'A Blair está lá embaixo no cemitério, arrancando as almas perdidas das covas e prendendo-as às sombras.',
		'Derrube-as antes que ela erga o bastante para atravessar até Midgard.',
		'Ah, e... algumas crianças da cidade nunca acharam o caminho de casa. Se ouvir um pequeno chorando, leve-o até a luz. Os coroados de fogo de abóbora são os Jack-o\'-Champions dela, e valem por dez.',
		'E as tigelas de doces nas portas? Bata se tiver coragem. Algumas são doces... outras são travessuras.',
		'As abóboras são a única coisa que os segura longe deste morro... vou soltá-las. Pronto? Lá vêm eles!',
	] },
	horda1fim: { p: 'casper', where: 'cemitério', lines: [
		'As almas estão se dispersando! A Blair continua no cemitério. Vá atrás dela!',
	] },
	cemiterio: { p: 'blair', where: 'cemitério', lines: [
		'Hehehe... então você é a luzinha que o Casper arrastou pelo portal no último minuto.',
		'Olhe só para você. Um simples mortal. O menor grão de poeira estelar, vagando pela eternidade.',
		'Eles me queimaram, sabia? Me amarraram e ficaram olhando minha pele estalar. Cada alma que você derrubou hoje era um deles... e você acha que isso significa alguma coisa?',
		'Derrube mil e não terá mudado nada no grande esquema das coisas. As sombras não acabam.',
		'Você nunca mais vai me alcançar. A próxima horda vai mandar você para o vazio!',
	] },
	chefe1: { p: 'blair', where: 'cemitério', lines: ['Quero ver você sobreviver a ISTO!'] },
	chefe2: { p: 'blair', where: 'a caminho da colina', lines: ['Meu servo vai arrastar você para as sombras!'] },
	chefe1fim: { p: 'casper', where: 'cemitério', lines: [
		'Você venceu! Venha me encontrar perto da casa velha, depois do cemitério. Preciso te contar uma coisa.',
	] },
	casa: { p: 'casper', where: 'a casa do Casper', card: 4, lines: [
		'Está vendo esta casa? A escura, com as venezianas penduradas e a porta que não fecha mais?',
		'Eu morava aqui. Quando a Blair chegou, minha mãe ficou naquela porta, entre ela e eu. Nem uma vassoura ela tinha para lutar... só as duas mãos.',
		'Ela se sacrificou para me salvar. No fim, não adiantou. Mas a Blair ficou tão esgotada depois de levá-la que não conseguiu terminar o serviço comigo.',
		'Não podemos deixar a Blair escapar. Se ela atravessar o portal, todo filho de Midgard perde a mãe do jeito que eu perdi a minha.',
		'Toda criança merece sair para pedir doces! Cada uma delas tem esse direito!',
		'...Desculpe. Fantasmas ficam emotivos. Ela está mandando mais deles. Vamos!',
	] },
	chama: { p: 'casper', where: '', lines: ['Psst! Aqui! Fale comigo!'] },
	fuga: { p: 'casper', where: 'a caminho da colina', lines: [
		'Ufa! Achei que você já seria um deles a esta altura.',
		'A Blair fugiu pela ponte, até a colina antiga. Está escondida nas sombras, atrás do servo mais forte dela.',
		'E... ele já nos achou. Vou ficar invisível em algum canto. Boa sorte!',
	] },
	chefe2fim: { p: 'casper', where: 'colina antiga', lines: [
		'O servo dela caiu, o caminho está aberto! A Blair espera na colina antiga.',
		'Cuidado: os mortos estão vagando pela cidade toda...',
	] },
	colina: { p: 'blair', where: 'colina antiga', card: 3, lines: [
		{ p: 'heroi', text: 'Vou parar a sua loucura, Blair!' },
		'Mwahahaha... HAHAHAHAHA!',
		'Me parar? Estes bosques me acolheram quando o fogo ainda estava na minha pele. Cada raiz, cada galho, cada coisa que rasteja nas sombras deles responde a mim.',
		'E o único desejo deles hoje é o mesmo que o meu: nunca mais ser incomodado por você.',
	] },
	portal: { p: 'casper', where: 'portal do céu', lines: [
		'Você conseguiu! O bosque está quieto... quieto demais.',
		'Isto tem de terminar onde começou. A Blair voltou para o portal do céu, bem onde chegamos. Ela está tentando escapar para Midgard!',
		'Rápido, antes que o portal se abra para ela!',
	] },
	transforma: { p: 'blair', where: 'portal do céu', card: 4, lines: [
		'VOCÊ DE NOVO?! Mais um passo e eu teria atravessado o portal!',
		'Uma formiga! Uma formiga INSIGNIFICANTE não vai arruinar os meus planos!',
		'Não há nada que você possa fazer. As sombras vão engolir Midgard, e ela será o meu reino de Halloween, para todo o sempre!',
		{ p: 'narra', text: 'A pele pálida da Blair racha como pergaminho velho e queimado. Algo enorme rasga o caminho para fora dela.' },
		'Contemplem a minha verdadeira forma!',
		{ p: 'casper', text: 'As sombras dela a protegem! Acenda as 4 jack-o\'-lanterns em volta do portal: fique parado ao lado de uma até ela pegar fogo!' },
	] },
	escudocai: { p: 'casper', where: 'portal do céu', lines: ['A luz queima as sombras dela! Ataque agora, antes que voltem!'] },
	escudovolta: { p: 'casper', where: 'portal do céu', lines: ['As sombras apagaram as lanternas! Acenda de novo!'] },
	finalfim: { p: 'casper', where: 'portal do céu', lines: [
		'Ela... ela não é mais um monstro.',
		'Olhe, no portal do céu... aquela é a Blair. A Blair de verdade. Vá até ela.',
	] },
	paz: { p: 'blair', where: 'portal do céu', lines: [
		'...Está quieto. Pela primeira vez desde o fogo, está tão quieto.',
		'As sombras se foram. Consigo sentir minha própria alma de novo... branca, e limpa, como era antes de acenderem a fogueira.',
		'Obrigada, guerreiro da luz. Você limpou cada pedaço de maldade de mim.',
		'Agora, enfim... posso descansar em paz.',
	] },
	espera: { p: 'casper', where: '', lines: ['Continue! Eu acho você quando estiver seguro. Provavelmente.'] },
	provoca: { p: 'blair', where: '', lines: ['Hehehe... minhas almas vão te despedaçar muito antes de você chegar até mim.'] },
	tempo: { p: 'casper', where: '', lines: ['A meia-noite acabou! O portal está fechando, segure firme na vassoura!'] },
};

/** Falas com um número ou nome no fim ("fala crianca3 Fulano", "fala lanterna 2"). */
export function falaVariavel(key, extra, ctx) {
	let m;
	if ((m = /^crianca(\d)$/.exec(key))) {
		const c = +m[1];
		return [
			{ p: 'crianca', where: extra ? `achada por ${extra}` : '', text: CRIANCAS[c] || '' },
			{ p: 'casper', where: `crianças ${ctx.kids}/6`, text: 'Shh, está tudo bem. Siga o luar, pequeno: ele leva até em casa. Sua família espera do outro lado.', card: true },
		];
	}
	if (key === 'choro') return [{ p: 'casper', where: 'criança perdida', text: 'Ouço uma criança chorando em algum lugar da cidade! A marca laranja no minimapa mostra onde.', card: true }];
	if (key === 'criancasome') return [{ p: 'casper', where: 'criança perdida', text: 'Não... as sombras levaram o pequeno.', card: true }];
	if (key === 'campeao') {
		const n = +extra || 1;
		return [{ p: 'casper', where: 'horda', text: n > 1 ? `${n} Jack-o'-Champions caíram! ${n * 10} moedas para todos!` : `Um Jack-o'-Champion caiu! ${n * 10} moedas para todos!`, card: true, secs: 4 }];
	}
	if (key === 'lanterna') return [{ p: 'casper', where: 'portal do céu', text: `Uma lanterna está acesa! ${extra}/4!`, card: true, secs: 4 }];
	if (key === 'restam') return [{ p: 'casper', where: 'portal', text: `Faltam ${extra} minuto${+extra === 1 ? '' : 's'} para o portal fechar!`, card: true }];
	if ((m = /^horda(\d)$/.exec(key))) {
		// "fala hordaN <meta> <id,id,id>": a fala chega antes do estado da horda nova
		const [goal, ids] = String(extra || '').split(' ');
		const names = ids ? ids.split(',').map(Number).filter(Boolean).map(ctx.mobName) : ctx.mobs.filter(Boolean);
		return [
			{ p: 'casper', where: `horda ${m[1]}`, text: `Horda ${m[1]}! Derrote ${+goal || ctx.goal} de cada: ${names.join(', ')}.`, card: true },
			{ p: 'casper', where: `horda ${m[1]}`, text: 'Seis Jack-o\'-Champions lideram a horda, coroados de fogo de abóbora. Cada um vale por dez!' },
		];
	}
	if (key === 'adeus') {
		const out = [
			{ p: 'casper', text: 'Acabou. Acabou de verdade. Você parou a loucura da Blair de uma vez por todas.' },
			{ p: 'casper', text: 'As crianças de Midgard vão bater nas portas hoje sem nunca saber o quanto as sombras chegaram perto. Esse é o melhor tipo de final, não é?' },
		];
		if (ctx.kids >= 6) out.push({ p: 'casper', text: 'E os pequenos... os seis, em casa. Minha mãe ficou numa porta por mim uma vez. Hoje você ficou nela por cada um deles.' });
		out.push({ p: 'casper', text: 'Obrigado, herói. Sempre que o mal se erguer de novo, me chame. Vou lutar ao seu lado.' });
		out.push({ p: 'casper', text: 'Agora segure firme nessa vassoura. Vamos para casa.', card: true });
		return out.map(l => ({ ...l, where: 'o tesouro da Blair' }));
	}
	return null;
}

/** As tigelas de doces: "doce <0-3> <quem>". */
export const DOCES = [
	n => `${n} bateu numa porta: DOCE! Um punhado de doces e 15 Halloween Coins, e o grupo foi abençoado.`,
	n => `${n} achou uma tigela de tesouro de verdade! 40 Halloween Coins para todos!`,
	n => `${n} bateu numa porta: TRAVESSURA! Tinha um Jack-o'-Champion escondido nos doces...`,
	n => `${n} bateu numa porta: TRAVESSURA! A abóbora explodiu na cara!`,
];
