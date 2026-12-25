/**
 * UI/Components/MercadoWindow/MercadoAdminCfg.js — os ajustes do Painel Admin do Mercado em seções (tarefa 725).
 * GERADO a partir de ro-source/docs/mercado/admin/configs.js (a prévia): mude lá e copie para cá.
 * Chave = cfg.<chave> no servidor (S_AdminKeys do mercado.txt; o motor recebe as da economia).
 */
export const SECOES = [
  {
    id: 'mundo', titulo: 'Mundo fake: quem dropa os itens', icone: '🗺',
    intro: `De onde vêm os itens que aparecem no Mercado. Um mundo de personagens fake caça nos mapas reais do servidor, todo dia,
      com as chances de drop reais e os rates do servidor. O que eles dropam e não guardam vira anúncio ou vai para uma ordem de compra.
      É aqui que se decide se uma carta é "encontrável" ou rara de verdade.`,
    itens: [
      { k: 'mundo_cacadores', nome: 'Caçadores no mundo', pad: 1000, min: 50, max: 5000, passo: 50, un: 'pessoas', sim: ['cacadores', 1],
        curto: 'Quantos personagens fake caçam por dia.',
        longo: `Cada caçador tem um nível sorteado (mais gente perto do nível 110) e caça um mapa da faixa dele. Mais caçadores = mais de
          tudo aparecendo: cartas menos raras e material mais barato. Com 1.000, uma carta como a Bloody Knight aparece ~4 vezes por mês.` },
      { k: 'mundo_abates', nome: 'Abates por caçador por dia', pad: 1000, min: 100, max: 5000, passo: 100, un: 'monstros', sim: ['abates_dia', 1],
        curto: 'Quantos monstros cada caçador mata por dia.',
        longo: `Multiplica o drop do mundo inteiro, como os caçadores. A diferença: mais abates por pessoa não muda quantas pessoas vendem
          (cada uma vende o lote do dia dela), só o tamanho do lote.` },
      { k: 'farm_pct', nome: 'Caçadores que farmam carta', pad: 25, min: 0, max: 100, passo: 1, un: '%', sim: ['farm', 100],
        curto: 'Parte do mundo que passa o dia num monstro só, atrás da carta dele.',
        longo: `Como num servidor de verdade: tem gente que só farma carta. Eles escolhem um monstro da faixa de nível deles, com mais
          chance para os que dão carta cara. É o que deixa as cartas valiosas "possíveis". 0% = ninguém farma; as cartas raras ficam muito raras.` },
      { k: 'farm_abates', nome: 'Abates de quem farma', pad: 600, min: 100, max: 3000, passo: 50, un: 'monstros', sim: ['farm_abates', 1],
        curto: 'Quem farma mata menos por dia (anda atrás de um monstro só).',
        longo: `Mais alto = cada farmer acha mais cartas daquele monstro por dia.` },
      { k: 'farm_peso_pct', nome: 'Quanto o valor da carta atrai', pad: 50, min: 0, max: 150, passo: 5, un: '%', sim: ['farm_peso', 100],
        curto: 'Se o farmer escolhe o monstro pelo valor da carta.',
        longo: `0% = escolhe qualquer monstro da faixa (todas as cartas aparecem igual). 100% = vai muito mais atrás das cartas caras
          (cartas caras ficam menos raras, as baratas mais). 50% fica no meio.` },
      { k: 'album_dia', nome: 'Old Card Album abertos por dia', pad: 20, min: 0, max: 200, passo: 1, un: 'por dia', sim: ['album_dia', 1],
        curto: 'Cartas aleatórias que entram no mundo todo dia.',
        longo: `Cada álbum dá uma carta qualquer (comum ou de MVP). É a principal fonte de carta de MVP: sem álbum, uma carta de MVP
          específica pode levar meses para aparecer.` },
      { k: 'album_mvp_pct', nome: 'Álbum que dá carta de MVP', pad: 10, min: 0, max: 50, passo: 1, un: '%', sim: ['album_mvp', 100],
        curto: 'Chance de a carta do álbum ser de MVP.',
        longo: `Com 20 álbuns por dia e 10%, entram 2 cartas de MVP por dia no mundo, espalhadas entre as ~147 que existem.` },
      { k: 'mvp_mortes_dia', nome: 'Mortes de cada MVP por dia', pad: 30, min: 0, max: 300, passo: 5, un: '÷10', fmt: v => `${(v / 10).toLocaleString('pt-BR')} por dia`, sim: ['mvp_dia', 10],
        curto: 'Quantas vezes o mundo mata cada MVP por dia.',
        longo: `Cada morte rola os drops do MVP com o rate "MVP card drops" do servidor. Com 3 por dia e 20x, uma carta de MVP de 0,01%
          sai pelo MVP ~1 vez por mês e meio; o álbum soma por cima.` },
    ],
    leitura: true,   // mostra os rates do servidor (só leitura)
  },
  {
    id: 'vendedores', titulo: 'Vendedores: como quem dropa vende', icone: '🏷',
    intro: `Quando um caçador fake dropa algo que vale mais no Mercado do que no NPC, ele decide o que fazer: guardar, vender na hora
      para uma ordem de compra ou anunciar. Cada vendedor tem um preço mínimo próprio e um jeito (com pressa, paciente ou ganancioso).`,
    itens: [
      { k: 'vend_guarda_carta_pct', nome: 'Guardam a carta', pad: 20, min: 0, max: 60, passo: 1, un: '%', sim: ['guarda_carta', 100],
        curto: 'Quem dropa uma carta e fica com ela.',
        longo: `Esses nunca chegam ao Mercado. Exceção: se houver uma ordem de compra de pelo menos 1,5× o preço, ninguém guarda
          (a oferta é tentadora). Mais alto = menos cartas à venda.` },
      { k: 'vend_guarda_pct', nome: 'Guardam os outros itens', pad: 10, min: 0, max: 60, passo: 1, un: '%', sim: ['guarda', 100],
        curto: 'O mesmo, para equipamento e material.', longo: `` },
      { k: 'vend_pressa_pct', nome: 'Com pressa', pad: 30, min: 0, max: 80, passo: 1, un: '%', sim: ['pressa', 100],
        curto: 'Vendem para a melhor ordem que cubra o mínimo deles, na hora.',
        longo: `O vendedor com pressa aceita qualquer ordem acima do mínimo (70% a 88% do preço). Se não tiver ordem, anuncia barato
          (90% a 100%) e baixa 8% por dia. Mais vendedores com pressa = sua ordem enche mais fácil e aparecem pechinchas.` },
      { k: 'vend_ganancia_pct', nome: 'Gananciosos', pad: 12, min: 0, max: 50, passo: 1, un: '%', sim: ['ganancia', 100],
        curto: 'Anunciam de 30% a 80% acima do mercado e baixam devagar.',
        longo: `Eles fazem o preço "flutuar pra cima": às vezes um comerciante paga. Só vendem para a sua ordem se ela cobrir o que pedem.` },
      { k: 'vend_pedida_pct', nome: 'Quanto o paciente pede acima', pad: 6, min: -20, max: 40, passo: 1, un: '%', sim: ['pedida', 100],
        curto: 'Média do que o vendedor paciente pede acima do preço de mercado.',
        longo: `O resto (nem pressa, nem ganância) é paciente: anuncia perto do preço (em média +6%), baixa 2% a 5% por dia até o
          mínimo dele e desiste depois de 1 a 2 semanas. Pedida mais alta = sua ordem a 100% enche menos.` },
      { k: 'vend_resist', nome: 'Resistência a ordens', pad: 15, min: 3, max: 40, passo: 1, un: '÷10', fmt: v => (v / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1 }), sim: ['aceita_exp', 10],
        curto: 'Se a sua ordem fica entre o mínimo e o pedido do vendedor, a chance de ele aceitar.',
        longo: `É o número que mais mexe na "ordem a preço de mercado". 1,5 (padrão): a 100% do preço, você leva ~1 em 3 cartas que
          aparecem. 0,8: ~1 em 2. 3,0: quase só quem paga acima. Não muda nada para quem paga mais do que o vendedor pede.` },
      { k: 'min_carta_de', nome: 'Mínimo de carta e equipamento: de', pad: 30, min: 0, max: 100, passo: 5, un: '% do valor', sim: ['reserva_unico_min', 100],
        curto: 'Abaixo disso do VALOR do item ninguém larga uma carta ou equipamento.',
        longo: `Cada vendedor sorteia o mínimo dele entre "de" e "até". É o que impede uma carta de afundar quando sobra: o vendedor
          prefere guardar a vender por quase nada. Valor = preço da tabela (não o preço do momento).` },
      { k: 'min_carta_ate', nome: 'Mínimo de carta e equipamento: até', pad: 60, min: 0, max: 120, passo: 5, un: '% do valor', sim: ['reserva_unico_max', 100], curto: '', longo: `` },
      { k: 'min_pilha_de', nome: 'Mínimo de material e consumível: de', pad: 10, min: 0, max: 100, passo: 5, un: '% do valor', sim: ['reserva_pilha_min', 100],
        curto: 'O mesmo, para o que empilha.',
        longo: `Mais baixo = material que sobra cai mais (até o piso anti-NPC, 1,24× o que o NPC paga). É o que deixa o lixo barato.` },
      { k: 'min_pilha_ate', nome: 'Mínimo de material e consumível: até', pad: 30, min: 0, max: 120, passo: 5, un: '% do valor', sim: ['reserva_pilha_max', 100], curto: '', longo: `` },
    ],
  },
  {
    id: 'comerciantes', titulo: 'Comerciantes: quem compra no Mercado', icone: '🛒',
    intro: `Os compradores fake. Cada item tem quantos aparecem por dia (tabela; ajuste por item em "Preço de itens"). Cada um chega
      com um teto em volta do VALOR do item e leva o anúncio mais barato que cabe. Eles disputam com você: compram as cartas
      anunciadas e deixam ordens de compra quando não acham nada.`,
    itens: [
      { k: 'demanda_pct', nome: 'Demanda', pad: 100, min: 10, max: 500, passo: 10, un: '%', sim: ['demanda', 100],
        curto: 'Multiplica os comerciantes por dia de todos os itens.',
        longo: `Mais demanda = os anúncios somem mais rápido (inclusive os seus, que vendem mais) e há mais ordens fake disputando com
          a sua. Atenção: hoje está em 300%. As prévias foram feitas com 100%.` },
      { k: 'com_variacao_pct', nome: 'Variação do quanto pagam', pad: 35, min: 5, max: 100, passo: 5, un: '%', sim: ['teto_sigma', 100],
        curto: 'Quanto o teto de cada comerciante varia em volta do valor do item.',
        longo: `Baixo = todos pagam parecido (o preço fica perto do valor). Alto = alguns pagam muito mais e outros muito menos
          (o preço oscila mais e anúncios caros às vezes vendem).` },
      { k: 'com_navega_pct', nome: 'Não pegam o mais barato', pad: 30, min: 0, max: 100, passo: 5, un: '%', sim: ['navega', 100],
        curto: 'Comerciante que olha as lojas e leva outro que não o mais barato.',
        longo: `Faz sobrar alguma pechincha para você: nem todo comerciante varre o mais barato primeiro.` },
      { k: 'com_ordem_pct', nome: 'Deixam ordem quando falta', pad: 40, min: 0, max: 100, passo: 5, un: '%', sim: ['deixa_ordem', 100],
        curto: 'Sem nada que caiba no bolso, abre uma ordem de compra por 1 a 3 dias.',
        longo: `Essas ordens fake concorrem com a sua: quem dropa vende para a ordem mais alta. Mais alto = menos cartas chegam a ser
          anunciadas e sua ordem precisa pagar mais para ganhar.` },
      { k: 'com_barato_pct', nome: 'Barato atrai mais', pad: 50, min: 0, max: 150, passo: 5, un: '%', sim: ['elasticidade', 100],
        curto: 'Quanto a demanda cresce quando o item fica barato.',
        longo: `Item a metade do valor atrai ~40% mais comerciantes (com 50%). Segura a queda: quando um item sobra, mais gente compra.` },
    ],
  },
  {
    id: 'lotes', titulo: 'Compras dos seus anúncios', icone: '📦',
    intro: `Quantas unidades um comerciante leva de uma vez de um anúncio SEU de item que empilha (poção, material, minério).
      A compra média é o MENOR destes três números: unidades pela procura, unidades que cabem no zeny por compra e o máximo de unidades.
      Estes ajustes não decidem SE um item caro vende: isso vem do valor do item ("Preço de itens") e de "Variação do quanto pagam".
      Equipamento, carta, ovo e refinado saem sempre de 1 em 1, por qualquer preço.`,
    itens: [
      { k: 'lote_k_pct', nome: 'Unidades por compra (pela procura)', pad: 50, min: 0, max: 500, passo: 10, un: '%', curto: 'Quanto mais comerciantes por dia o item tem, mais unidades cada um leva.',
        longo: `Conta: este número × a raiz dos comerciantes por dia do item. Com 50%: item com 100 comerciantes por dia sai em compras de
          ~5 unidades; com 400 por dia, ~10. 100% dobra essas compras. 0% = toda compra leva 1 unidade.` },
      { k: 'lote_valor_base', nome: 'Zeny por compra (limita as unidades)', pad: 75000, min: 0, max: 2000000000, passo: 1000, un: 'z', curto: 'Quanto zeny cabe numa compra: limita as unidades do lote, não o preço do item.',
        longo: `Unidades por compra = no máximo este valor ÷ preço da unidade. Com 75.000 z, um item de 5.000 z sai em compras de até
          ~15 unidades. Item que custa mais do que este valor continua vendendo, de 1 em 1. Para um item caro sair em lotes maiores,
          aumente (até 2.000.000.000 z).` },
      { k: 'lote_max', nome: 'Máximo de unidades por compra', pad: 50, min: 1, max: 500, passo: 1, un: 'unidades', curto: 'Limite da compra média, em unidades, por mais procurado ou barato que o item seja.', longo: `Atacadistas podem levar até 4× isso.` },
      { k: 'atacado_pct', nome: 'Compradores atacadistas', pad: 10, min: 0, max: 50, passo: 1, un: '%', curto: 'Chance de um comprador levar de 2× a 4× a compra média.', longo: `` },
    ],
  },
  {
    id: 'preco', titulo: 'Preço de referência', icone: '⚖',
    intro: `O VALOR de cada item: a âncora dos comerciantes e o ponto de partida do preço. Vem da tabela de preços kRO corrigida pelo
      rate do servidor. O preço de mercado anda em volta dele conforme oferta e procura. Ajuste de um item só: "Preço de itens".`,
    itens: [
      { k: 'carta_preco_pct', nome: 'Preço das cartas', pad: 500, min: 10, max: 5000, passo: 10, un: '%', sim: ['carta_mult', 100],
        curto: 'Multiplica o valor de todas as cartas comuns.', longo: `500 = 5× a tabela. Cartas eram baratas demais pela tabela kRO.` },
      { k: 'carta_mvp_preco_pct', nome: 'Preço das cartas de MVP', pad: 1000, min: 10, max: 10000, passo: 10, un: '%', sim: ['carta_mvp_mult', 100],
        curto: 'Multiplica o valor das cartas de MVP.', longo: `Carta de MVP = carta do próprio MVP (tarefa 724: a Bigfoot, que o Eddga também dropa, é comum).` },
      { k: 'sealed_preco_pct', nome: 'Preço das cartas Sealed', pad: 150, min: 100, max: 1000, passo: 10, un: '% da normal', curto: 'Sobre o preço da carta normal correspondente.', longo: `150 = 50% mais cara.` },
      { k: 'costume_preco_pct', nome: 'Preço das costumes', pad: 2, min: 1, max: 1000, passo: 1, un: '%', sim: ['costume_mult', 100],
        curto: 'Multiplica o valor de todas as costumes.', longo: `A tabela kRO trata costume como item de cash (mediana 23 mi, até 447 mi). 2% = mediana ~470 mil, a mais cara ~9 mi. Mudou o número: o preço e os anúncios e ordens dos comerciantes vão junto na hora; os seus ficam.` },
      { k: 'shadow_preco_pct', nome: 'Preço das shadow gear', pad: 20, min: 1, max: 1000, passo: 1, un: '%', sim: ['shadow_mult', 100],
        curto: 'Multiplica o valor de todas as shadow gear.', longo: `Pela tabela kRO: mediana 1,1 mi, até 168 mi. 20% = mediana ~220 mil, a mais cara ~34 mi. Muda na hora como o das costumes.` },
      { k: 'refino_pct', nome: 'Valor do refino', pad: 80, min: 0, max: 100, passo: 5, un: '% do custo', curto: 'Quanto do custo da Forja o comerciante paga a mais por uma peça refinada sua.', longo: `Custo médio de chegar ao refino pela Forja (zeny e minério, com as falhas; Dust não conta), pelos custos que você deixou nela. Mudou a Forja, muda aqui. Até 100%: acima disso, refinar para vender viraria lucro certo. 0 = refino não vale nada.` },
    ],
  },
  {
    id: 'conta', titulo: 'Regras para você (conta)', icone: '👤',
    intro: `Limites e proteções da sua conta no Mercado. Não mexem na economia.`,
    itens: [
      { k: 'armazem_slots', nome: 'Slots do Armazém', pad: 2000, min: 50, max: 5000, passo: 50, un: 'itens', curto: 'Itens diferentes no Armazém do Mercado.', longo: `` },
      { k: 'anuncios_max', nome: 'Anúncios ao mesmo tempo', pad: 30, min: 1, max: 200, passo: 1, un: 'anúncios', curto: 'Quantos anúncios seus podem estar abertos.', longo: `` },
      { k: 'anuncio_repetido', nome: 'Anunciar de novo um item já anunciado', pad: 1, tipo: 'switch', curto: 'Ligado: pode ter dois anúncios do mesmo item.', longo: `Desligado: um anúncio por item.` },
      { k: 'anuncio_e_ordem', nome: 'Anúncio e ordem do mesmo item', pad: 0, tipo: 'switch', curto: 'Ligado: pode vender e ter ordem de compra do mesmo item ao mesmo tempo.',
        longo: `Desligado é uma proteção: impede comprar o próprio anúncio pela ordem.` },
    ],
  },
  {
    id: 'rua', titulo: 'Rua de Prontera (aparência)', icone: '🏪',
    intro: `As lojas com cara de jogador nas calçadas de Prontera. Depois da migração elas só MOSTRAM os anúncios dos vendedores do
      mundo fake (e as ordens dos comerciantes). Não criam mais estoque: mexer aqui não muda preço nem raridade.`,
    itens: [
      { k: 'vendedores', nome: 'Lojas de venda na rua', pad: 100, min: 10, max: 400, passo: 10, un: 'lojas', curto: 'Quantas lojas de venda existem (cerca de 70% abertas).',
        longo: `Diminuir esconde as que sobram. Os anúncios do mundo fake são distribuídos entre as lojas abertas.` },
      { k: 'compradores', nome: 'Lojas de compra na rua', pad: 30, min: 0, max: 150, passo: 5, un: 'lojas', curto: 'Lojas que mostram as ordens de compra dos comerciantes.', longo: `` },
      { k: 'rotacao_min', nome: 'Tempo de loja aberta', pad: 240, min: 30, max: 1440, passo: 10, un: 'minutos', curto: 'Quanto cada loja fica aberta (±12%) antes de fechar.', longo: `` },
      { k: 'fechada_min_pct', nome: 'Fechada: mínimo', pad: 30, min: 10, max: 300, passo: 5, un: '% do aberto', curto: 'Quanto tempo a loja fica fechada, no mínimo.', longo: `` },
      { k: 'fechada_max_pct', nome: 'Fechada: máximo', pad: 60, min: 10, max: 300, passo: 5, un: '% do aberto', curto: 'No máximo.', longo: `` },
    ],
  },
  {
    id: 'relogio', titulo: 'Relógio do mercado', icone: '⏱',
    intro: `De quanto em quanto tempo o Mercado anda e o que acontece com o tempo em que o servidor ficou desligado.`,
    itens: [
      { k: 'tick_seg', nome: 'Intervalo do tick', pad: 300, min: 30, max: 3600, passo: 10, un: 'segundos', curto: 'Tempo entre dois ciclos (preço, vendedores, comerciantes, seus anúncios).',
        longo: `Mais curto = o mercado reage mais rápido, com mais trabalho no servidor. O resultado por dia é o mesmo.` },
      { k: 'parado_h', nome: 'Servidor parado', pad: 6, min: 1, max: 48, passo: 1, un: 'horas', curto: 'Desligado por mais que isso, as lojas da rua reabrem em fase nova.',
        longo: `O tempo parado é sempre simulado ao ligar (vendedores, comerciantes, suas ordens), no máximo um dia de mercado por vez.` },
    ],
  },
];

// Saem na migração (o modelo novo cobre). Mostradas só como aviso.
export const SAEM = [
  ['ritmo', 'Ritmo (1 a 3)', 'vira o conjunto de números que você escolher'],
  ['oferta_pct', 'Oferta (%)', 'substituída pelo Mundo fake'],
  ['spread_pct', 'Spread (%)', 'as ordens fake vêm dos comerciantes que não acharam o item'],
  ['mvp_loja_pct', 'Carta de MVP: chance em loja (hoje 5%)', 'a raridade vem do drop de MVP e dos álbuns'],
  ['mvp_oferta_pct', 'Carta de MVP: vendedores das suas ordens (hoje 3%)', 'idem'],
  ['mvp_ordem_pct', 'Carta de MVP: preço mínimo da ordem (hoje 150%)', 'cada vendedor tem o mínimo dele'],
  ['mvp_demanda_pct', 'Carta de MVP: compradores dos seus anúncios', 'a demanda por item fica em "Preço de itens"'],
  ['troca_tema_pct', 'Troca de tema ao reabrir', 'quem vende é quem dropa, não um tema'],
  ['extras_peso', 'Itens extras: frequência nas lojas', 'idem'],
];

// Rates do servidor (item_rate_*), só leitura: mudam em Configurações do app.
export const RATES = [
  ['rate_item', 'Item drops', 500, 'etc., cura e usáveis'],
  ['rate_equip', 'Equipment drops', 500, 'armas, armaduras, shadow'],
  ['rate_card', 'Card drops', 500, 'carta de monstro comum e chefe'],
  ['rate_card_mvp', 'MVP card drops', 2000, 'carta que cai de MVP'],
];
