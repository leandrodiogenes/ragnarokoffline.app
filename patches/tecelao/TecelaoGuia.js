/** Assuntos do "Como funciona" do Tecelão (WinGuide). Os números vêm da configuração do servidor. */
import G from 'UI/Components/UiTheme/WinGuide.js';
import { fmt, horas, zen } from 'UI/Components/CraftKit/OficioTela.js';

export function topics(T) {
	const v = T.v, raw = k => (T.cat ? fmt(v(k)) : '…'), a = T.cat ? T.abatesTec() : 0, custo = n => (a ? `${horas(a * n)} h, ou ${horas(a * n / 3)} h com gum` : '…');
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('O Tecelão faz chapéus e capas que só vinham de quest, evento ou de lugar nenhum.')
			+ G.steps([['Escolha', 'A lista já mostra só o que falta no seu Armário. A cor no canto diz qual tecido o visual pede.'], ['Cace os fios', `São seis, 1 em ${raw('chance')} mortes do monstro certo.`], ['Teça', 'Cada tecido junta fios de dois lugares. Sai na hora e nunca falha.'], ['Faça o visual', 'Perto do tecelão. O desenho entra no Armário sozinho, e o item fica com você.']])
			+ G.note('Marque o que você quer na <b>Meta</b>: ela diz onde caçar primeiro.', 'ok') + G.go('vis', 'Ver os visuais') },
		{ id: 'fios', icon: '🧵', name: 'Fios e tecidos', html: () => G.lead('O fio cai só do monstro certo. Os outros monstros do mapa não dão.')
			+ (T.fios.length ? G.table(['Fio', 'Cai de', 'Onde', 'Vira'], T.fios.map(f => [G.item(f.id, T.nome(f.id)), T.mobs(f) || 'Dawn and Dusk', T.onde(f) || 'baú da vitória', T.nome(T.tecidos[f.tec])])) : '')
			+ G.p(`Cada tecido gasta ${raw('fio')} de cada um dos dois fios e ${raw('tdust')} de Essence Dust. Bônus de drop, como a gum, também valem para o fio.`) + G.go('tear', 'Abrir o tear') },
		{ id: 'custo', icon: '👒', name: 'Quanto custa', html: () => G.lead('O visual comum pede um tecido só; o raro pede os três; o lendário pede o Eclipse Brocade.')
			+ G.table(['Visual', 'Tecidos', 'Dust', 'Zeny', 'Caça, do zero'], [['Comum', raw('comum'), raw('cdust'), zen(v('czeny')), custo(v('comum'))], ['Raro', raw('raro'), raw('rdust'), zen(v('rzeny')), custo(v('raro'))], ['Lendário', `${raw('lend')} brocados`, raw('ldust'), zen(v('lzeny')), 'baús da Dawn and Dusk']])
			+ G.p('O Eclipse Brocade junta fio do baú da dungeon Dawn and Dusk com um Angel Silk e um Phantom Velvet.')
			+ G.p('As horas contam 1.500 mortes por hora do monstro certo. Como há outros monstros nos mesmos mapas, na prática leva mais.') },
		{ id: 'nivel', icon: '⭐', name: 'Nível', html: () => G.lead('O nível é da conta toda e sobe ao tecer e ao fazer visual.')
			+ G.p(`Cada nível aumenta a chance de sair um tecido a mais. Agora, a sua é de ${T.st ? (T.st.extra / 10).toLocaleString('pt-BR') : '…'}%.`)
			+ G.p('Todo visual já abre no nível 1: o nível só faz o fio render mais.')
			+ G.p('Fios, tecidos e os visuais que o Tecelão faz não vão para o Mercado.') + G.go('nivel', 'Ver a aba Nível') },
	];
}
