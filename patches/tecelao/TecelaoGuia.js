/** Assuntos do "Como funciona" do Tecelão (WinGuide). Os números vêm da configuração do servidor. */
import G from 'UI/Components/UiTheme/WinGuide.js';
import { fmt, horas, zen } from 'UI/Components/CraftKit/OficioTela.js';

/** Técnicas da aba Nível (#1711): [nível, nome, texto]. Os valores vêm do catálogo (TEC, em tecelao.cpp); 0 = desligada, some da lista. */
const TEXTOS = {
	linha: ['Linha econômica', v => `Os três tecidos comuns pedem ${v}% menos Dust.`], troca: ['Troca de fios', v => `${v} fios iguais viram 1 de outro tipo, à sua escolha. Fica no Tear.`],
	retalho: ['Retalhos', v => `${v}% de chance de o visual devolver um tecido.`], fregues: ['Freguês antigo', v => `Os visuais custam ${v}% menos Dust e zeny.`],
	olho: ['Olho de fio', v => `Os fios caem ${v}% mais para você, por cima da gum.`], desfia: ['Desfiar', v => `${v} visuais que você fez e já estão no Armário viram 1 tecido.`],
};
export const tecnicas = T => (T.cat?.tec || []).filter(t => t[2] > 0).map(([n, k, v]) => [n, TEXTOS[k][0], TEXTOS[k][1](v)]);
export function topics(T) {
	const v = T.v, raw = k => (T.cat ? fmt(v(k)) : '…'), a = T.cat ? T.abatesTec() : 0, custo = n => (a ? `${horas(a * n)} h, ou ${horas(a * n / 3)} h com gum` : '…');
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('O Tecelão faz chapéus e capas que só vinham de quest, evento ou de lugar nenhum, e também efeitos e pegadas.')
			+ G.steps([['Escolha', 'A lista já mostra só o que falta no seu Armário. O quadro à direita diz quais tecidos ele pede. O clique direito traz mais opções.'], ['Cace os fios', `São seis, 1 em ${T.cat ? fmt(T.chanceFio()) : '…'} mortes do monstro certo.`], ['Faça o visual', 'Perto do tecelão. O Fazer já tece o que faltar, e nunca falha. O desenho entra no Armário sozinho, e o item fica com você.']])
			+ G.note('Marque o que você quer na <b>Meta</b>: ela diz onde caçar primeiro, e um aviso aparece quando cair um fio dela.', 'ok')
			+ G.p('<b>Dá agora</b> mostra só o que os seus fios e tecidos já pagam. Para marcar vários de uma vez: Ctrl + clique, ou <b>Marcar vários</b> no toque.') + G.go('vis', 'Ver os visuais') },
		{ id: 'fios', icon: '🧵', name: 'Fios e tecidos', html: () => G.lead('O fio cai só do monstro certo. Os outros monstros do mapa não dão.')
			+ (T.fios.length ? G.table(['Fio', 'Cai de', 'Onde', 'Vira'], T.fios.map(f => [G.item(f.id, T.nome(f.id)), T.mobs(f) || 'Dawn and Dusk', T.onde(f) || 'baú da vitória', T.nome(T.tecidos[f.tec])])) : '')
			+ G.p(`Cada tecido gasta ${raw('fio')} de cada um dos dois fios e ${raw('tdust')} de Essence Dust. Bônus de drop, como a gum, também valem para o fio.`)
			+ G.p('O botão <b>Caçar</b> de cada fio leva você e o seu Auto Caça só atrás do monstro dele, ou manda o grupo e os moradores do lounge numa missão que para quando juntar o que falta.')
			+ G.p('O fio que alguém do grupo pega fica na mochila dele. Para tecer, traga para a sua ou guarde na Kafra.') + G.go('tear', 'Abrir o tear') },
		{ id: 'custo', icon: '👒', name: 'Quanto custa', html: () => G.lead('O visual comum pede um tecido só; o raro pede os três; o lendário pede o Eclipse Brocade.')
			+ G.table(['Visual', 'Tecidos', 'Dust', 'Zeny', 'Caça, do zero'], [['Comum', raw('comum'), raw('cdust'), zen(v('czeny')), custo(v('comum'))], ['Raro', raw('raro'), raw('rdust'), zen(v('rzeny')), custo(v('raro'))], ['Lendário', `${raw('lend')} brocados`, raw('ldust'), zen(v('lzeny')), 'baús da Dawn and Dusk']])
			+ G.p('Os <b>efeitos</b> custam como raro, e as <b>pegadas</b>, como comum. Ao fazer, já entram no Armário, nos lugares Efeito e Pegada; a carta fica com você.')
			+ G.p('O Eclipse Brocade junta fio do baú da dungeon Dawn and Dusk com um Angel Silk e um Phantom Velvet.')
			+ G.p('As horas contam 1.500 mortes por hora do monstro certo. Como há outros monstros nos mesmos mapas, na prática leva mais.') },
		{ id: 'colecoes', icon: '🎁', name: 'Coleções', html: () => G.lead('Cada coleção junta visuais de um tema. Complete no Armário e receba o prêmio, uma vez por conta.')
			+ G.p('Vale o visual que já está no seu Armário, mesmo que não tenha vindo do Tecelão. O prêmio é só material: nenhuma coleção dá atributo.') + G.go('col', 'Ver as coleções') },
		{ id: 'nivel', icon: '⭐', name: 'Nível e técnicas', html: () => G.lead('O nível é da conta toda e sobe ao tecer e ao fazer visual.')
			+ G.p(`Cada nível aumenta a chance de sair um tecido a mais. Agora, a sua é de ${T.st ? (T.st.extra / 10).toLocaleString('pt-BR') : '…'}%.`)
			+ G.p('Todo visual já abre no nível 1. O nível também ensina técnicas:')
			+ G.table(['Nível', 'Técnica', ''], tecnicas(T).map(([n, a, b]) => [n, a, b]))
			+ G.p('O <b>Eclipse Thread</b>, do baú da Dawn and Dusk, não entra na Troca, no Olho de fio nem no Desfiar.')
			+ G.p('<b>Desfiar</b> só aceita visual que você fez depois de 30/12/2026, na mochila, sem carta e fora do corpo.')
			+ G.p('Fios, tecidos e os visuais que o Tecelão faz não vão para o Mercado.') + G.go('nivel', 'Ver a aba Nível') },
	];
}
