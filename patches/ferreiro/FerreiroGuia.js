/** Assuntos do "Como funciona" do Ferreiro (WinGuide). Os números vêm da configuração do servidor. */
import G from 'UI/Components/UiTheme/WinGuide.js';
import { APELAO, FAIXA, FORTE, MEDIO, PROVA, RELIQUIA } from './Ferreiro.js';
import { fmt, horas, tag } from './FerreiroTela.js';

const pct = n => `${(n / 10).toLocaleString('pt-BR')}%`;
export function topics(F) {
	const c = F.cat?.cfg, s = F.st, v = k => (c ? c[k][0] : '…'), ling = [...F.lingotes.values()], link = (id, sub) => [id, F.nome(id), sub];
	const mins = k => (v(k) ? `${v(k)} min` : 'na hora');
	return [
		{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('O Ferreiro faz sets e peças que já existem no jogo e que você não tinha como conseguir.')
			+ G.steps([['Escolha', 'Um set ou uma peça solta. O botão <b>Pôr na meta</b> soma os materiais de tudo o que você marcar.'], ['Junte', 'Minério de mapas pouco usados, Titan Core dos MVPs, baús que sobram e as matérias-primas da Alquimia.'],
				['Acenda a fornalha', 'Cada lingote leva um tempo de verdade, que conta também com o jogo fechado.'], ['Faça a peça', 'Perto do ferreiro. Ela nunca falha e nasce sem afixo, pronta para a Forja.']])
			+ G.note('Nenhuma receita gasta equipamento seu.', 'ok') + G.go('sets', 'Ver os sets') },
		{ id: 'fornalha', icon: '🔥', name: 'Fornalha', html: () => G.lead('Só o lingote leva tempo. Você acende, vai caçar e volta depois.')
			+ G.facts([[mins('t_comum'), 'lingote comum'], [mins('t_fino'), 'lingote fino'], [mins('t_raro'), 'lingote raro'], [fmt(v('fila')), 'lingotes por fornalha']])
			+ G.p(`Você começa com ${v('fornos')} fornalhas; abre mais uma no nível 30 e outra no 60. O tempo encolhe com o nível, até 25% a menos no 100.`)
			+ G.p(`O lingote <b>nunca falha</b>. Ao coletar, cada um tem ${s ? pct(s.extra) : '…'} de chance de sair um a mais, e a chance cresce com o nível.`)
			+ G.p('<b>Apagar</b> devolve o material do que ainda não ficou pronto. Quando a fornalha termina, aparece um aviso no topo da tela, mesmo com esta janela fechada.') + G.go('ling', 'Abrir a fornalha') },
		{ id: 'lingotes', icon: '🧱', name: 'Lingotes', html: () => G.lead('São oito, de oito lugares diferentes. O de cima pede o de baixo, então nada sobra.')
			+ (ling.length ? G.table(['Lingote', 'Minério', 'Onde cai', 'Abates, do zero'], ling.map(l => [G.item(l.id, F.nome(l.id)), F.nome(l.mats[0][0]), F.onde(l.mats[0][0])[0].replace(/^.*?: /, ''), fmt(l.abates)])) : '')
			+ G.p('Cada peça pede lingotes diferentes conforme o item, para um set inteiro passar por vários mapas.') },
		{ id: 'alquimia', icon: '⚗️', name: 'Da Alquimia', html: () => G.lead('Quatro matérias-primas só existem na Alquimia. Cada uma entra na receita da seguinte.')
			+ G.chain([link(59862, 'lingotes finos e raros'), link(59863, 'peças Médio'), link(59864, 'peças Forte'), link(59861, 'peças Apelão')])
			+ G.p('Elas ficam na família <b>Para o Ferreiro</b>, na janela da Alquimia. O Titan Core não é de lá: cai de MVP.') },
		{ id: 'faixas', icon: '⭐', name: 'Faixas e nível', html: () => G.lead('A faixa diz a força da peça, o preço dela e o nível de Ferreiro que ela pede. O nível é da conta toda.')
			+ G.table(['Faixa', 'Nível', 'Dust', 'Zeny', 'Horas de caça por peça'], [MEDIO, FORTE, APELAO].map(f => { const r = F.receita(0, f, 0), q = k => r.find(x => x[0] === k)?.[1] || 0, a = F.abates(r); return [tag(f), F.nivelDe(f), fmt(q('dust')), fmt(q('zeny')), a ? `${horas(a)} (${horas(a / 3)} com gum)` : 'só baús']; }))
			+ G.p('Você ganha EXP ao coletar lingote e ao fazer peça. Como regra, dois sets de uma faixa abrem a seguinte.')
			+ G.p(`${FAIXA[FORTE]} e ${FAIXA[APELAO]} pedem também material das dungeons, e ${FAIXA[APELAO]} pede o raro do Pesadelo.`)
			+ G.p('O material sai no baú das dungeons nossas: Ashen Throne para Yorscalp e Constelação, Bone Gambit para Gaebolg e Dim Glacier.')
			+ G.p(`<b>${FAIXA[PROVA]}</b>: peças de uma classe só, feitas com a Marca que o personagem ganha na Provação dela. Não pedem nível de Ferreiro.`)
			+ G.p(`<b>${FAIXA[RELIQUIA]}</b>: uma peça única para cada dungeon nova, feita com o material do baú dela. Servem em qualquer classe.`) },
		{ id: 'visuais', icon: '👒', name: 'E os visuais?', html: () => G.lead('Chapéus e capas saíram daqui: agora são do <b>Tecelão</b>, com tecidos de fios raros.') + G.p('Ele fica perto do ferreiro, e a janela dele abre pelo ícone na tela.') },
	];
}
