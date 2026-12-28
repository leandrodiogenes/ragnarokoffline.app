// Midgard -- as cenas da prosa do lounge (#1612). Motor e regras: prosa.hpp e prosa.cpp. SEM SPOILER: o usuário pediu surpresa; não cite as falas
// em resposta, guia, backlog ou commit.
//
// Uma cena:  @chave opções       e as falas, uma por linha:   A: texto ~emote     A* ação     - 3 (pausa em segundos)
//   A, B, C, D = quem fala; G e P = quem ganhou e quem perdeu o jokenpô; quantas letras aparecem, tantos personagens a cena pede.
// Opções (separadas por espaço; todas têm de valer):
//   t=conversa (padrão) | solo | placa (até 36 bytes) | afk (1ª linha placa, 2ª a volta) | chegada | emote | parado | resposta
//   ja=, jb=, jc=  jeito de cada um: pao conv dorm cole dram zoe certo com desc mole (vários com vírgula)
//   ha=, hb=       humor: ruim | bom          par=amigos | rixa | novos
//   div=0 | A | B  ninguém deve, A deve a B, B deve a A (min=N: pelo menos N)
//   fato=tipo:quem missao queda carta mvp nivel roupa refino quebrou prato, de quem (A, B, F ausente, V você); max=horas (padrão 72)
//   fio=nome       lembrança deixada por outra cena com os mesmos dois (dias=N: há pelo menos N dias); semfio=nome
//   hora=madrugada | manha | tarde | noite    ca=, cb= classe: sword mage archer aco merch thief tk gun ninja doram nov
//   fora=1 precisa de alguém em missão ({F})  nv=A | B quem tem bem mais nível    rico=A    pesado=A    peso=N chance (padrão 3)
// Efeitos: ef=afeto+2,ha+5,hb-3,div+30 (A passa a dever mais 30 a B),div-10,div=0,juros,lembra:nome,esquece:nome
// Troca: {A} {B} {C} {D} {F} {V} {G} {P} nomes; {nd} dívida; {n} número do fato; {txt} monstro, item ou prato do fato; {t} há quanto tempo;
//   {pa} e {pb} placar; {A:o|a} conforme o sexo; {o|a} o de quem fala.

#ifndef MIDGARD_PROSA_FALAS_HPP
#define MIDGARD_PROSA_FALAS_HPP

namespace midgard {

const char* const PROSA_FALAS[] = {
// ---------------------------------------------------------------- dívida das poções e outras contas
R"P(
@poc_pede div=0 peso=5 ef=div+30,afeto+1
A: Me empresta umas poções? Devolvo semana que vem.
B: Você disse isso mês passado. ~think
A: E devolvi!
B: Devolveu os vidros. Vazios.
A: ...Reciclagem é importante. ~sweat
B: Trinta. E eu tô anotando.

@poc_pede2 div=0 ja=zoe,com peso=3 ef=div+20
A: Cê tem poção sobrando?
B: Sobrando não. Tenho poção.
A: Perfeito, me vê vinte. ~kek
B: Não foi isso que eu disse...
A: Foi o que eu ouvi. Valeu!

@poc_cobra div=A min=20 peso=5 ef=div+5,hb-2
B: Então... aquelas {nd} poções.
A: Que poções? ~question
B: As {nd} poções.
A: Ah, ESSAS poções.
B: Essas.
A: Tô esperando o preço baixar. ~sweat

@poc_juros div=A min=30 jb=pao,certo peso=6 ef=juros,hb+4
B: Atualizei a sua conta.
A: Que conta?
B: Juros, correção, taxa de abertura de caderninho. ~money
A: Isso é agiotagem! ~surprise
B: É economia. Deu {nd}, arredondando pra cima.

@poc_paga1 div=A min=40 peso=3 ef=div-1,afeto+2,hb-3
A: Vim pagar a minha dívida! ~cool
B: Sério? Tudo? ~surprise
A: Toma.
B: ...Isso é uma Red Potion.
A: É um começo. Faltam {nd}.

@poc_paga2 div=A min=60 ha=bom peso=3 ef=div=0,afeto+8,hb+15,ha+5
A: Ó. Tá tudo aí. Pode contar.
B: Quem é você e o que fez com {A:o|a} {A}? ~surprise
A: As pessoas mudam.
B: Eu vou emoldurar essa poção aqui. ~cry
A: Agora... cê me empresta umas dez?

@poc_vinganca div=B min=30 ja=desc peso=3 ef=hb-2
A: Eu contei. Faltam {nd}.
B: Bom dia pra você também.
A: Só vai ser bom dia com {nd} poções. ~stare

@poc_testemunha div=A min=30 peso=4 ef=afeto-1
B: {C}, você viu quando eu emprestei as poções, não viu?
C: Eu? Eu não vi nada, eu nem tava aqui. ~sweat
A: Tá vendo? Sem testemunha. ~merong
B: {C}, você ganhou cinco poções pra ficar quiet{C:o|a}!
C: Quatro.

@poc_troca div=A min=20 jb=cole peso=3 ef=div-15,afeto+1
A: E se eu te pagar em Jellopy?
B: Quantas?
A: Todas. ~kek
B: ...Fecha. Mas eu nego se perguntarem.

@poc_heranca div=A min=80 ja=dram peso=4
A: Se eu cair na próxima missão, diga à minha família...
B: Que você me deve {nd} poções?
A: ...que eu morri sem dívidas.
B: Então não morre. ~stare

@zeny_racha peso=3 ef=afeto-1
A: Vamos rachar a conta do almoço?
B: Você comeu quatro pratos.
A: E você olhou. Olhar também alimenta.

@zeny_banco ja=pao peso=3
A: Eu não sou pão-dur{A:o|a}. Eu sou previdente.
B: Você pediu desconto pra Kafra.
A: E consegui um cupom. ~money
B: De quê?
A: De nada. Mas de graça.

@zeny_rico rico=A peso=3 ef=hb-2
B: {A}, você tá com zeny saindo pelos bolsos.
A: Que isso, é tudo ilusão de ótica.
B: Sua bolsa tilintou.
A: São... ossos. Eu coleciono ossos. ~sweat

@zeny_vaquinha peso=3
A: Tô fazendo uma vaquinha.
B: Pra quê?
A: Pra mim.
C: Pelo menos é sincer{A:o|a}. ~kek

@loja1 semfio=loja peso=2 ef=lembra:loja,afeto+2
A: E se a gente abrisse uma loja?
B: De quê?
A: De coisas.
B: Que tipo de coisas?
A: Das que a gente tem. ~aha
B: A gente tem Jellopy.
A: EXATO.

@loja2 fio=loja dias=1 peso=6 ef=esquece:loja,lembra:loja_b
A: Sobre a nossa loja... já escolhi o nome.
B: Qual?
A: "Jellopy & Filhos".
B: A gente não tem filhos.
A: Dá um ar de tradição.

@loja3 fio=loja_b dias=1 peso=6 ef=esquece:loja_b,afeto+3,ha-3
A: Fechei o caixa do primeiro dia.
B: E aí? ~money
A: Vendemos uma Jellopy.
B: Pra quem?!
A: Pra mim. Eu quis dar uma força.
)P",
// ---------------------------------------------------------------- o que aconteceu de verdade
R"P(
@mis_volta fato=missao:A max=6 peso=12 ef=ha+3
B: Olha quem voltou! Rendeu?
A: {n} minutos lá fora. Meu corpo voltou, a alma tá na Kafra.
B: Trouxe alguma coisa pra mim? ~shy
A: Trouxe histórias.
B: Isso não refina. ~chup

@mis_volta2 fato=missao:A max=8 jb=dorm peso=10
A: Voltei. {n} minutos de trabalho duro.
B: Eu também me esforcei.
A: Você dormiu.
B: {n} minutos. Sem parar. ~sleepy

@mis_volta3 fato=missao:A max=8 jb=pao peso=9
B: Foi pra missão e nem me chamou.
A: Você disse que tava cansad{B:o|a}.
B: Cansad{B:o|a} de trabalhar de graça. Tinha loot? ~money
A: Tinha.
B: Então eu tava ótim{B:o|a}.

@mis_volta4 fato=missao:A max=10 ja=conv peso=9
A: Fui, vi e venci.
B: Foi, viu e pediu Asa de Mosca emprestada.
A: Detalhes de bastidor. ~cool

@mis_nova fato=missao:B max=48 peso=4
A: Me leva na próxima missão?
B: Você reclama do sol, da areia, dos monstros...
A: Mas eu reclamo com carisma. ~smile

@mis_saudade fato=missao:B max=30 ja=mole peso=5 ef=afeto+3
A: Senti falta de você enquanto tava em missão.
B: Sério? ~shy
A: Sério. Ninguém mais aqui ri das minhas piadas.
B: Eu não rio das suas piadas.
A: Mas você tenta.

@que_chao fato=queda:B max=24 peso=11 ef=hb-3
A: Cuidado aí com o chão, {B}.
B: Por quê?
A: Vocês já se conhecem. ~kek
B: Foi UMA vez.

@que_lag fato=queda:A max=24 peso=9
B: Fiquei sabendo que você caiu.
A: Foi lag.
B: A gente joga offline.
A: Foi lag MENTAL. ~sweat

@que_quem fato=queda:A max=24 peso=9
B: Quem te derrubou?
A: {txt}. E olha, era enorme.
B: Maior que os outros?
A: Maior que o meu HP, com certeza. ~otl

@que_tipo fato=queda:B max=36 jb=conv peso=8 ef=hb-2
A: Você não era imbatível?
B: Eu tava testando a Ressurreição.
A: E aí?
B: Funciona. De nada. ~cool

@que_priest fato=queda:A max=30 cb=aco peso=9 ef=afeto-1
A: Eu gritei "HEAL"!
B: Eu ouvi.
A: E?!
B: Achei que era elogio. ~smile

@que_dram fato=queda:A max=30 ja=dram peso=9
A: Eu vi a luz, {B}. Uma luz branca, linda...
B: Era a tela de morte.
A: Tinha botões, {B}. BOTÕES. ~cry

@que_seguro fato=queda:B max=48 ja=zoe peso=6
A: Tô vendendo seguro contra queda.
B: Quanto custa?
A: Pra você, o dobro. É perfil de risco. ~kek

@que_mapa fato=queda:F max=48 fora=1 peso=6
A: {F} foi pra missão de novo.
B: Depois daquela queda? Que coragem.
A: Que memória curta, você quer dizer.

@car_gz fato=carta:A max=48 peso=14 ef=ha+8,hb-2
A: Gente. GENTE.
B: O que foi? ~surprise
A: {txt}. Caiu. Pra. Mim. ~delight
B: ...gz.
A: Fala com emoção!
B: gz com ódio no coração. ~chup

@car_inveja fato=carta:B max=72 ja=cole peso=11 ef=ha-4
A: Eu soube da {txt}.
B: Pois é, dei sorte. ~smile
A: Posso ver?
B: Pode.
A: Posso segurar?
B: Você tá suando, {A}. ~sweat

@car_quanto fato=carta:A max=72 jb=pao peso=9
B: Quanto você quer na {txt}?
A: Não tá à venda.
B: Todo mundo tem um preço. O meu é cinco mil.
A: Pela carta?
B: Não, por mim. A carta eu pago fiado. ~money

@car_eu fato=carta:F max=72 fora=1 peso=6
A: Sabia que {F} achou uma {txt}?
B: Sabia. Contou pra mim, pra Kafra e pra um Poring.
A: O Poring ficou feliz?
B: Mais que eu. ~hum

@mvp_conta fato=mvp:A max=24 peso=10 ef=ha+4
A: Derrubei {txt} hoje.
B: Sozinh{A:o|a}?
A: Eu dei o último golpe.
B: E o primeiro, quem deu?
A: ...{txt}. Em mim. ~otl

@mvp_varios fato=mvp:A max=24 ja=conv peso=9
A: Já perdi a conta de quantos MVPs caíram hoje.
B: Foram {n}.
A: Você tá contando? ~surprise
B: Alguém precisa conferir as suas histórias.

@mvp_medo fato=mvp:B max=48 ja=desc peso=6
A: Os MVPs sabem quem você é, {B}.
B: Que bom, fama!
A: Não. Tem uma lista. Você tá no topo. ~stare

@niv_parabens fato=nivel:A max=48 peso=12 ef=ha+6,afeto+1
B: Nível {n}! Parabéns! ~grat
A: Nem doeu.
B: Foram três dias e você chorou duas vezes.
A: De alegria. A segunda, pelo menos.

@niv_festa fato=nivel:B max=48 ja=com peso=9
A: {B} subiu de nível! Vai ter bolo?
B: Não tem bolo.
A: Então subiu pra quê? ~hungry

@niv_velho fato=nivel:A max=72 ja=dram peso=7
A: Nível {n}... estou ficando velh{o|a}.
B: Isso é experiência.
A: É dor nas costas, {B}. Tenho {n} delas. ~cry

@rou_nova fato=roupa:B max=30 peso=11 ef=hb+4
A: Visual novo, {B}?
B: Gostou? ~shy
A: Combinou.
B: Obrigad{B:o|a}!
A: Com outra pessoa. Mas combinou. ~kek

@rou_copia fato=roupa:B max=48 ja=conv peso=7
A: Esse visual aí eu usei primeiro.
B: Você nunca usou isso.
A: Na minha cabeça, usei. E ficou melhor. ~cool

@rou_elogio fato=roupa:A max=48 jb=mole peso=8 ef=ha+8,afeto+3
A: Será que exagerei no visual?
B: Você tá lind{A:o|a}.
A: Mesmo?
B: Se alguém rir, eu seguro a risada junto com você.

@ref_deu fato=refino:A max=48 peso=11 ef=ha+6
A: Mais {n}. MAIS {n}! ~delight
B: Respira.
A: Eu ouvi o martelo cantar, {B}.
B: Esconde essa arma antes que o Hollgrehenn te veja feliz.

@ref_quebrou fato=quebrou:A max=48 peso=12 ef=hb+1
B: E aquele refino?
A: Não quero falar sobre isso.
B: Deu ruim?
A: Eu falei que NÃO QUERO FALAR. ~cry
B: ...Quer uma Jellopy?
A: Quero.

@ref_supersti fato=quebrou:B max=72 ja=certo peso=8
A: Você refinou na lua errada.
B: Isso é superstição.
A: Quem quebrou a arma foi você ou eu? ~think

@pra_cheiro fato=prato:B max=24 peso=10
A: Que cheiro é esse?
B: Fiz {txt}.
A: Era pra ter essa cor?
B: Come de olho fechado, igual eu cozinhei. ~sweat

@pra_critico fato=prato:B max=36 ja=com peso=10 ef=ha+6,afeto+2
A: Quem fez {txt}?
B: Eu. Por quê?
A: Casa comigo.
B: ...É sério?
A: Não sei, tem repeteco? ~hungry
)P",
// ---------------------------------------------------------------- fios: histórias que continuam em outro dia
R"P(
@geraldo1 semfio=geraldo ja=mole,zoe,dorm peso=3 ef=lembra:geraldo
A: Adotei um Poring.
B: Cadê?
A: É invisível. O nome dele é Geraldo.
B: ... ~sweat
A: Você tá pisando nele.

@geraldo2 fio=geraldo dias=1 peso=6 ef=esquece:geraldo,lembra:geraldo_b,afeto+2
B: Como tá o Geraldo?
A: Você perguntou dele! ~cry
B: Eu só tô sendo educad{B:o|a}.
A: Ele gostou de você. Fez pof.

@geraldo3 fio=geraldo_b dias=2 peso=6 ef=esquece:geraldo_b,lembra:geraldo_c,ha-8
A: O Geraldo fugiu.
B: Como você sabe?
A: Tá tudo quieto demais. ~cry
B: ...Olha ali, atrás do banco. Acho que ouvi um pof.
A: GERALDO!

@geraldo4 fio=geraldo_c dias=3 peso=5 ef=esquece:geraldo_c,afeto+4
B: Não ri. Mas eu trouxe uma maçã pro Geraldo.
A: ...
B: Eu falei pra não rir.
A: Eu tô chorando, é diferente. ~luv

@meia1 semfio=meia peso=3 ef=lembra:meia,ha-2
A: Alguém viu a minha meia?
B: Qual?
A: A esquerda.
B: Tem uma meia aqui, mas é direita.
A: ...Então o ladrão tem critério. ~think

@meia2 fio=meia dias=1 peso=6 ef=esquece:meia,lembra:meia_b
A: Montei uma lista de suspeitos da minha meia.
B: E quem tá na lista?
A: Todo mundo que tem pé.
B: Isso inclui você.
A: Eu já me interroguei. Fui convincente. ~stare

@meia3 fio=meia_b dias=2 peso=6 ef=esquece:meia_b,afeto-2,ha+4
B: {A}, sua meia tava no varal.
A: O varal! O cúmplice!
B: Foi você que pendurou.
A: Ele me usou. ~stare

@livro1 semfio=livro ja=dram,certo,conv peso=3 ef=lembra:livro
A: Estou escrevendo um livro sobre a gente.
B: Que legal! E eu apareço?
A: Na página três.
B: Fazendo o quê?
A: Interrompendo. ~hum

@livro2 fio=livro dias=1 peso=6 ef=esquece:livro,lembra:livro_b
B: E o livro?
A: Capítulo dois. Você morre.
B: QUÊ? ~surprise
A: É um recurso narrativo.
B: Volta eu!
A: Depende. Trouxe lanche?

@livro3 fio=livro_b dias=2 peso=6 ef=esquece:livro_b,afeto+3
A: Terminei o livro. Você ressuscita no final.
B: Aí sim! E o que acontece comigo?
A: Morre de novo. Mas com dignidade.
B: ...Tá bom. Assina o meu? ~shy

@banda1 semfio=banda peso=3 ef=lembra:banda
A: A gente devia montar uma banda.
B: Você toca o quê?
A: Nas pessoas. Emocionalmente.
B: Eu toco o terror. ~cool
C: Eu toco a campainha.
A: Fechou o trio.

@banda2 fio=banda dias=1 peso=6 ef=esquece:banda,lembra:banda_b
A: Nome da banda: "Os Weight 90%".
B: Porque a gente é pesado?
A: Porque a gente não consegue atacar. ~kek

@banda3 fio=banda_b dias=2 peso=6 ef=esquece:banda_b,afeto+4
B: E o nosso primeiro show?
A: Marquei. Aqui. Agora.
B: Eu nem ensaiei!
A: Ninguém tá olhando mesmo.
A: LÁ-LÁ-LÁ! ~hum
B: Lá... lá? ~shy
A: Encerramos a turnê.

@bau1 semfio=bau ja=desc,dram peso=3 ef=lembra:bau
A: Tem algo errado com aquele canto ali.
B: Que canto?
A: Não olha! ~panic
B: Você pediu pra...
A: Ele sabe que a gente sabe.

@bau2 fio=bau dias=1 peso=6 ef=esquece:bau
B: Fui lá ver o seu canto assombrado.
A: E voltou VIV{B:O|A}? ~surprise
B: Era uma vassoura.
A: É isso que ela quer que você pense.

@dieta1 semfio=dieta ja=com peso=5 ef=lembra:dieta
A: Comecei uma dieta.
B: Quando?
A: Agora.
B: Você tá mastigando.
A: É a despedida. ~hungry

@dieta2 fio=dieta dias=1 peso=6 ef=esquece:dieta
B: Como vai a dieta?
A: Perdi dois.
B: Dois quilos?
A: Dois lanches. Achei que tinha deixado na Kafra. ~cry

@aposta1 semfio=aposta peso=4 ef=lembra:aposta
A: Aposto que eu fico mais tempo sem falar que você.
B: Aceito.
- 5
A: ...
B: ...
- 4
A: Como vai o placar?
B: Um a zero pra mim. ~merong

@aposta2 fio=aposta dias=1 peso=6 ef=esquece:aposta,afeto+2
A: Quero revanche daquela aposta do silêncio.
B: Tá. Valendo!
- 6
C: Oi, gente! ~smile
B: Oi!
A: GANHEI! ~delight
B: {C}, sai daqui.

@segredo1 semfio=segredo peso=3 ef=lembra:segredo,afeto+1
A: Posso te contar um segredo?
B: Claro.
A: Eu tenho medo de Lunatic.
B: Do coelhinho?
A: Os olhos, {B}. Os OLHOS. ~panic

@segredo2 fio=segredo dias=1 peso=5 ef=esquece:segredo,afeto-3,ha-4
B: Ei, pessoal, {A} tem medo de...
A: NÃO.
C: De quê? ~question
B: ...de compromisso.
A: Ufa. ~sweat

@banco1 par=rixa peso=6 ef=afeto-2
A: Esse lugar é meu.
B: Tem o seu nome?
A: Tem a minha marca.
B: Isso é ketchup. ~stare

@banco2 par=rixa peso=5 ef=afeto-1,hb-3
A: Você respirou perto de mim.
B: O ar é de todos.
A: Esse aqui eu já tava usando. ~anger

@paz1 par=rixa ha=bom peso=6 ef=afeto+15,ha+4,hb+6
A: Olha... desculpa por ontem.
B: Qual parte?
A: Escolhe uma, tá no pacote. ~sorry
B: Tá. Desculpa também. Eu escondi o seu chapéu.
A: Que chapéu?
B: ...Esquece.

@amigo1 par=amigos peso=5 ef=afeto+1,hb+3
A: Sabe o que eu gosto em você?
B: O quê? ~shy
A: Você não pergunta por que eu tô falando com uma parede.
B: Tava? Achei que era comigo.

@amigo2 par=amigos hora=noite peso=5 ef=ha+4,hb+4
A: Se tudo isso acabasse amanhã, o que você faria?
B: Vendia os itens antes do servidor cair.
A: Eu ia dizer "ficar com os amigos".
B: Depois. Depois de vender. ~smile
)P",
// ---------------------------------------------------------------- papo de player
R"P(
@pap_refino peso=3
A: +9 ou nada.
B: E deu o quê?
A: ...Nada. ~otl

@pap_build ja=certo peso=3
A: Você distribuiu os pontos em LUK?
B: Achei o nome bonito.
A: ... ~confuse
B: E dei sorte de você ser paciente.

@pap_build2 ja=conv peso=3
A: Minha build é única.
B: Porque ninguém mais quis.
A: Exclusiva, {B}. A palavra é exclusiva.

@pap_meta peso=3
A: Li num fórum que a nossa classe tá morta.
B: Quando?
A: 2008.
B: E a gente tá aqui.
A: Somos fantasmas muito teimosos. ~spark

@pap_lag peso=2
A: Tá lagando pra você?
B: Não.
A: ...
B: {A}?
- 3
A: Tá lagando pra você?

@pap_buff cb=aco peso=4 ef=hb-2
A: buff pls
B: Cadê o "bom dia"?
A: bom dia buff pls ~shy

@pap_buff2 ca=aco peso=4
A: Vocês só falam comigo quando querem buff.
B: Mentira!
A: Então conversa comigo.
B: ...Como vai a sua Blessing? ~sweat

@pap_priest ca=aco cb=sword peso=4 ef=afeto+1
A: Para de correr na frente da cura!
B: Então cura mais rápido!
A: Ou você apanha mais devagar. ~stare

@pap_mago ca=mage peso=3
A: Eu precisava de cinco segundos pra conjurar.
B: Eu segurei cinco segundos.
A: Você correu em círculos gritando.
B: Por cinco segundos. ~cool

@pap_arqueiro ca=archer cb=sword peso=3
A: De longe a visão é linda.
B: De perto tem bafo.
A: Por isso eu fico longe.

@pap_ladrao ca=thief peso=4 ef=hb-2
B: Alguém viu a minha carteira?
A: Essa aqui?
B: Onde você achou?!
A: Eu tenho dedos muito... observadores. ~shy

@pap_merch ca=merch peso=4
A: Pra você, faço por dois milhões.
B: É uma maçã.
A: Uma maçã com história.
B: Que história?
A: A de quando alguém pagou dois milhões. ~money

@pap_tk ca=tk peso=4
A: O sol me contou uma coisa hoje.
B: Que coisa?
A: Que você não passou protetor. ~smile

@pap_ninja ca=ninja peso=3
A: Eu sou uma sombra. Ninguém me vê.
B: Eu tô te vendo.
A: Você viu o que eu quis que visse.
B: Tem comida na sua cara.
A: ...Isso também. ~sweat

@pap_gun ca=gun peso=3
A: Uma bala, um alvo.
B: Você atirou catorze vezes.
A: Eram catorze balas muito determinadas. ~cool

@pap_doram ca=doram peso=4
B: Posso fazer carinho?
A: Não.
B: ...
A: Tá, atrás da orelha. Dez segundos. ~shy

@pap_novato nv=A peso=3 ef=afeto+2
B: {A}, me ensina a ficar forte?
A: Primeiro: mate dez mil monstros.
B: E segundo?
A: Mate outros dez mil, mas reclamando. É a parte importante. ~goodboy

@pap_carona nv=A peso=3
B: Me leva pra upar?
A: Tem limite de nível, {B}.
B: Limite é uma coisa da nossa cabeça.
A: Não, é uma opção na janela do Grupo.

@pap_mochila pesado=A peso=6
B: {A}, sua mochila tá gemendo.
A: Tá tudo sob controle.
B: O que tem aí?
A: Coisas que um dia eu vou precisar.
B: Tem uma porta aí dentro.
A: UM DIA, {B}. ~stare

@pap_afk peso=3
A: {B}? Tá aí?
- 4
A: {B}?
- 4
B: Voltei. O que eu perdi?
A: Uma guerra, dois casamentos e o meu respeito.

@pap_drop peso=3
A: 0,01% de chance.
B: É pouco.
A: Mas não é zero.
B: Você tá nisso há quanto tempo?
A: Que ano é hoje? ~confuse

@pap_kafra peso=3
A: Acho que a Kafra sorriu pra mim.
B: Ela sorri pra todo mundo.
A: Mas pra mim ela disse "volte sempre".
B: ...Ai, {A}. ~cry

@pap_poring peso=3
A: Já pensou que o Poring é feliz?
B: Já.
A: Ele não paga refino.
B: Ele não paga nada.
A: A gente é que é o monstro, {B}. ~think

@pap_tutorial ja=certo peso=2
A: Você pulou o tutorial, né?
B: Que tutorial?
A: Isso explica tudo.

@pap_patch peso=2
A: Saiu patch novo.
B: O que mudou?
A: Você continua fraco.
B: Então nem precisava de patch. ~chup

@pap_guild peso=3
A: Vamos fazer uma guilda?
B: Quem vai ser o líder?
A: Eu.
B: Eu.
C: Eu.
A: Três guildas, então. ~sweat

@pap_foto peso=2
A: Todo mundo junto, foto!
B: Eu pisquei.
C: Eu também.
A: Ninguém tirou ainda.

@pap_nick peso=3
A: De onde veio o seu nome, {B}?
B: Os bons já tavam usados.
A: Faz sentido. ~hum

@pap_nerf ja=dram peso=3
A: Nerfaram a minha alegria.
B: Em quanto?
A: Trinta por cento.
B: Ainda tá acima da média.

@pap_regra ja=certo jb=zoe peso=3
A: É proibido correr no lounge.
B: Quem disse?
A: Eu fiz uma placa.
B: Eu fiz uma fogueira com ela. ~kek

@pap_dorme ja=dorm peso=4
B: {A}, acorda.
A: Tô acordad{o|a}.
B: Você tava roncando.
A: Era um canto de guerra. ~sleepy

@pap_dorme2 jb=dorm peso=3
A: Você já dormiu hoje?
B: Já.
A: Quantas vezes?
B: Tô na terceira. Você tá no meu sonho. ~sleepy

@pap_come ja=com peso=4 ef=hb-1
A: Você vai comer isso?
B: Isso é uma erva medicinal.
A: Isso é um sim ou um não? ~hungry

@pap_descon ja=desc peso=4
A: Por que você tá me olhando?
B: Porque você tá falando comigo.
A: Conveniente. Muito conveniente. ~stare

@pap_mole ja=mole peso=4 ef=hb+5,afeto+2
A: Só passei pra dizer que você tá indo bem.
B: ...Em quê?
A: Em geral. ~luv

@pap_mole2 ja=mole hb=ruim peso=9 ef=hb+15,afeto+4
A: Ei. Dia ruim?
B: Dá pra ver?
A: Você tá olhando pra parede há dez minutos.
B: É uma parede compreensiva.
A: Vem cá. Eu fico aqui com você e a parede. ~luv

@pap_ruim ha=ruim peso=5
B: Tá tudo bem?
A: Tá.
B: Tá mesmo?
A: Não. Mas vai ficar. Ou não. Enfim. ~sweat

@pap_bom ha=bom peso=4 ef=hb+3
A: Que dia lindo!
B: O que aconteceu?
A: Nada ruim! ~delight
B: ...Suspeito.

@pap_cole ja=cole peso=4
A: Falta uma carta pro meu álbum.
B: Só uma?
A: De cada.
B: ... ~confuse

@pap_cole2 jb=cole peso=3
A: Pra que tanta carta?
B: Quer que eu mostre?
A: Não, eu só...
B: Essa aqui é de 2003. Senta. ~aha

@pap_madru hora=madrugada peso=7
A: Que horas são?
B: Hora de dormir.
A: Só mais uma run.
B: Você disse isso às onze. ~sleepy

@pap_madru2 hora=madrugada peso=6
A: De madrugada o drop é melhor.
B: Isso é comprovado?
A: Por mim. Que não durmo. Há três dias. ~confuse

@pap_manha hora=manha peso=5
A: Bom dia, flor do dia!
B: Fala baixo.
A: BOM DIA!
B: Eu tenho uma arma, {A}. ~anger

@pap_tarde hora=tarde peso=3
A: Tarde boa pra não fazer nada.
B: Você também não fez nada de manhã.
A: Aquecimento. ~cool

@pap_noite hora=noite peso=4
A: Olha as estrelas.
B: Lindas.
A: Quanto será que dropam? ~think

@fora_cade fora=1 peso=5
A: Cadê {F}?
B: Em missão desde cedo.
A: Deve estar perdid{F:o|a}.
B: Deve estar na frente do portal perguntando onde é o portal. ~kek

@fora_paz fora=1 peso=4
A: Tá um silêncio bom hoje, né?
B: É que {F} saiu.
A: Ah. ~aha
B: Não conta que eu falei.

@fora_aposta fora=1 peso=4
A: Aposto que {F} volta com nada.
B: Aposto que volta com fome.
C: Aposto que volta com desculpa. ~hum

@fora_quarto fora=1 peso=3
A: {F} deixou a cama vazia.
B: E?
A: Já virou meu armário. ~shy

@quatro1 peso=5
A: Quem quer ir pra dungeon levanta a mão.
B* levanta
C* senta
D: Eu não ouvi a pergunta.
A: Tá, somos meio grupo. ~otl

@quatro2 peso=5 ef=afeto+1
A: Cada um fala um defeito seu. Eu começo: sou perfeccionista.
B: Eu sou humilde demais.
C: Eu falo a verdade.
D: Eu tava mentindo? Não, era só isso mesmo. ~kek

@tres1 peso=4
A: Eu tenho uma dúvida.
B: Fala.
C: Lá vem.
A: Se o Zombie morre de novo, ele vira o quê?
B: ...
C: Experiência. ~think

@tres2 peso=4
A: Vocês confiam em mim?
B: Pra quê?
C: Depende do valor. ~money

@tres3 peso=4
A: Telefone sem fio! {B}, passa adiante: "o Baphomet é bonito".
B: {C}, "o banheiro tá esquisito".
C: ...Eu já sabia. Todo mundo sabia. ~sweat

@tres4 peso=4 ja=dram
A: Eu declaro este banco território livre!
B: Livre de quê?
A: Livre de {C}.
C: Eu tô sentad{C:o|a} nele. ~merong
)P",
// ---------------------------------------------------------------- jokenpô
R"P(
@jo1 peso=4 ef=afeto+1
A: Jokenpô. Quem perder busca água.
B: Fechado.
A* jokenpo
G: GANHEI! ~delight
P: Melhor de três?
G: Água, {P}. Gelada.

@jo2 peso=4
A: Pedra, papel, tesoura?
B: Você sempre faz a mesma coisa.
A: Dessa vez não.
A* jokenpo
P: Eu odeio esse jogo. ~chup
G: Tá {pa} a {pb}, pra constar.

@jo3 par=rixa peso=6 ef=afeto+2
A: Vamos resolver isso como gente grande.
B: Duelo?
A: Jokenpô.
A* jokenpo
G: A justiça foi feita. ~cool
P: A justiça trapaceou.

@jo4 par=amigos peso=5
A: Valendo a última fatia!
B: Valendo a última fatia!
A* jokenpo
P: Vai, pode comer...
G: ...Metade? ~shy
P: Metade! ~luv
)P",
// ---------------------------------------------------------------- sozinhos
R"P(
@s1 t=solo
A: Onde foi que eu deixei a minha dignidade... ah, no último refino.

@s2 t=solo
A: Um dia eu vou organizar a minha Kafra. Hoje não é esse dia.

@s3 t=solo
A: Eu juro que esse Poring me olhou torto.

@s4 t=solo
A* volta
A: Pronto, já fiz o meu exercício de hoje. ~sweat

@s5 t=solo ja=dorm peso=5
A: Cinco minutinhos... ~sleepy

@s6 t=solo ja=dorm peso=5
A: Se alguém perguntar, eu tô meditando. ~sleepy

@s7 t=solo ja=com peso=5
A: Será que Red Herb combina com arroz? ~think

@s8 t=solo ja=com peso=5
A: Senti cheiro de comida. Alguém tá escondendo comida. ~hungry

@s9 t=solo ja=pao peso=5
A: ...oito, nove, dez. Tá tudo aqui. Vou contar de novo. ~money

@s10 t=solo ja=pao peso=4
A: Quem deixou a tocha acesa? Isso é zeny queimando!

@s11 t=solo ja=conv peso=5
A: Às vezes eu me canso de ser incrível. ~cool

@s12 t=solo ja=conv peso=4
A: Podem olhar. É de graça. Por enquanto.

@s13 t=solo ja=dram peso=5
A: Ninguém entende a solidão de quem tem 3% de ASPD a menos. ~cry

@s14 t=solo ja=dram peso=4
A: Se eu sumir, digam que foi num pôr do sol. ~otl

@s15 t=solo ja=zoe peso=5
A: Quem ler isso deve cinco zeny pra mim. ~merong

@s16 t=solo ja=zoe peso=4
A: Amarrei os cadarços de alguém. Não vou dizer de quem. ~kek

@s17 t=solo ja=certo peso=4
A: Tecnicamente, um lounge deveria ter mais cadeiras.

@s18 t=solo ja=certo peso=4
A: Já li o manual duas vezes. Continuo sendo o único. ~think

@s19 t=solo ja=desc peso=5
A: Aquele NPC não piscou. Eu contei. ~stare

@s20 t=solo ja=desc peso=4
A: Eles acham que eu não percebi. Eu percebi. O quê? Ainda não sei.

@s21 t=solo ja=mole peso=5
A: Eu gosto de vocês. Só isso. Podem continuar. ~luv

@s22 t=solo ja=cole peso=5
A: Se eu alinhar as cartas por cor, a energia flui melhor. ~aha

@s23 t=solo ja=cole peso=4
A: Trocaria um rim por uma GTB. Nem precisa ser o meu.

@s24 t=solo ca=aco
A: Deus me ouve. O tanque, não. ~chup

@s25 t=solo ca=mage
A: Eu não me perco. Eu exploro teorias geográficas. ~think

@s26 t=solo ca=sword
A: Já apanhei tanto que criei calo na alma. ~cool

@s27 t=solo ca=archer
A: Flecha perdida é flecha livre.

@s28 t=solo ca=thief
A: Achei uma coisa no chão. Do bolso de alguém. ~shy

@s29 t=solo ca=merch
A: Compro, vendo, troco. Só não dou. ~money

@s30 t=solo ca=tk
A: A lua tá bonita hoje. Ela sabe. Eu avisei.

@s31 t=solo ca=ninja
A: Eu nunca estive aqui. ~whisp

@s32 t=solo hora=madrugada peso=5
A: Quem precisa dormir quando se tem arrependimento? ~sleepy

@s33 t=solo hora=manha peso=4
A: Ainda não falem comigo. Tô carregando. 12%...

@s34 t=solo ha=ruim peso=5
A: Hoje até a minha sombra andou longe de mim. ~chup

@s35 t=solo ha=ruim peso=5
A: Vou fingir que tô ocupad{o|a}. Ninguém me chama. ~sweat

@s36 t=solo ha=bom peso=4
A: Lá-lá-lá... opa, tem gente. ~hum

@s37 t=solo ha=bom peso=4
A: Hoje eu dropava até carta de MVP. Tô sentindo. ~spark

@s38 t=solo fato=quebrou:A max=48 peso=9
A: Ela era tão jovem... tinha só mais {n}. ~cry

@s39 t=solo fato=carta:A max=48 peso=9
A: Boa noite, {txt}. Dorme bem, meu tesouro. ~luv

@s40 t=solo fato=queda:A max=20 peso=8
A: {txt} teve sorte. Eu tava de costas. E de frente. ~otl

@s41 t=solo fato=missao:A max=8 peso=7
A: Meus pés pediram demissão. ~otl

@s42 t=solo fato=nivel:A max=30 peso=8
A: Nível {n}. Continuo sem saber cozinhar. ~smile

@s43 t=solo pesado=A peso=6
A: Eu não tô pesad{o|a}. O chão é que tá fraco.

@s44 t=solo
A* senta
A* levanta
A* senta
A* levanta
A: Tá funcionando. ~smile

@s45 t=solo
A: Se eu ficar bem parado, viro NPC. Vantagem: não pago aluguel.

@s46 t=solo
A: Alguém me belisca? Não, espera. Esquece, tem Thief aqui.

@s47 t=solo
A: Eu ia falar uma coisa importante. Era boa, inclusive.

@s48 t=solo fora=1 peso=4
A: Saudade d{F:o|a} {F}. Não contem. ~shy
)P",
// ---------------------------------------------------------------- placas (até 36 bytes) e AFK
R"P(
@p1 t=placa
A: C> Old Card Album
@p2 t=placa
A: S> alma, pouco uso
@p3 t=placa
A: LFG so falta healer
@p4 t=placa
A: Procuro party. Sou legal.
@p5 t=placa ja=pao peso=6
A: Aceito doacoes
@p6 t=placa ja=pao peso=5
A: Olhar: 10z. Falar: 50z
@p7 t=placa ja=conv peso=6
A: Autografos aqui
@p8 t=placa ja=dorm peso=6
A: Nao perturbe (serio)
@p9 t=placa ja=com peso=6
A: C> comida. Qualquer uma.
@p10 t=placa ja=desc peso=6
A: EU SEI O QUE VOCE FEZ
@p11 t=placa ja=mole peso=6
A: Abraco gratis
@p12 t=placa ja=zoe peso=6
A: Nao olhe pra tras
@p13 t=placa ja=zoe peso=5
A: S> placa usada
@p14 t=placa ja=cole peso=6
A: T> carta por carta. Mostra?
@p15 t=placa ja=certo peso=6
A: Tiro duvidas (leia o manual)
@p16 t=placa ja=dram peso=6
A: Ultimo dia da minha vida
@p17 t=placa ca=aco peso=5
A: Buff: 1 "por favor"
@p18 t=placa ca=merch peso=5
A: Promocao! (nao e)
@p19 t=placa ca=thief peso=5
A: S> carteiras. Varias.
@p20 t=placa ca=mage peso=4
A: Frito qualquer coisa
@p21 t=placa ca=tk peso=4
A: Previsao do tempo: sol
@p22 t=placa ha=ruim peso=5
A: Hoje nao.
@p23 t=placa ha=bom peso=4
A: HOJE TEM!
@p24 t=placa
A: B> amigos S> conselhos
@p25 t=placa
A: Upando paciencia 99/99
@p26 t=placa
A: Quem pegou minha meia?
@p27 t=placa
A: S> Jellopy rara (so as boas)
@p28 t=placa hora=madrugada peso=6
A: Alguem acordado?
@p29 t=placa
A: Recruto pra guilda. Tem bolo
@p30 t=placa
A: Volto ja (disse ontem)

@afk1 t=afk peso=4
A: AFK janta
A: Voltei. Era sopa. ~hungry
@afk2 t=afk peso=4
A: AFK cachorro
A: Voltei, era o cachorro. Comeu o carteiro. O cachorro tá bem. ~sweat
@afk3 t=afk peso=4
A: AFK 5 min
A: Voltei! Perdi alguma coisa? ~smile
@afk4 t=afk peso=4
A: AFK mae chamou
A: Voltei. Não era nada. Era a louça. ~otl
@afk5 t=afk peso=3 hora=noite
A: AFK so vou ver uma coisa
A: Voltei. Vi três temporadas. ~sleepy
@afk6 t=afk peso=3
A: AFK banheiro
A: Voltei. Não perguntem. ~shy
@afk7 t=afk peso=3 ja=dorm
A: AFK (dormindo)
A: Hã? Quem? Eu não dormi. ~sleepy
@afk8 t=afk peso=3
A: AFK campainha
A: Voltei. Era engano. Mas ficou pra um café. ~confuse
)P",
// ---------------------------------------------------------------- com você: chegada, emote, parado e resposta
R"P(
@c1 t=chegada
A: {V}! Finalmente! Bora? ~delight
@c2 t=chegada
A: Olha só quem apareceu. ~smile
@c3 t=chegada ja=pao peso=5
A: {V}! Trouxe zeny? Quer dizer, saudade! ~money
@c4 t=chegada ja=com peso=5
A: {V}! Trouxe lanche? ~hungry
@c5 t=chegada ja=dorm peso=5
A: Já é de manhã? Ah, oi, {V}. ~sleepy
@c6 t=chegada ja=conv peso=5
A: Pode aplaudir, {V}, eu espero. ~cool
@c7 t=chegada ja=desc peso=5
A: Senha? ...Tá, é {V:o|a} {V}. Pode passar. ~stare
@c8 t=chegada ja=dram peso=5
A: {V}! Achei que tinha nos esquecido! ~cry
@c9 t=chegada ja=mole peso=6
A: Que bom te ver, {V}. ~luv
@c10 t=chegada ja=zoe peso=5
A: Escondam tudo, {V} chegou! ~kek
@c11 t=chegada ja=certo peso=5
A: {V}, você tá 14 minutos atrasad{V:o|a}. ~think
@c12 t=chegada ja=cole peso=5
A: {V}! Caiu carta? Caiu? ~aha
@c13 t=chegada ha=ruim peso=6
A: Ah. Oi. ~sweat
@c14 t=chegada fato=queda:V max=12 peso=12
A: {V}, soube do encontro com {txt}. A gente não ri. Muito. ~kek
@c15 t=chegada fato=carta:V max=24 peso=14
A: É verdade que caiu uma {txt}?! Deixa eu ver! ~surprise
@c16 t=chegada fato=nivel:V max=24 peso=12
A: Nível {n}! Fala, lenda! ~grat
@c17 t=chegada fato=mvp:V max=12 peso=9
A: Voltou inteir{V:o|a}! E {txt}? ~surprise
@c18 t=chegada fato=roupa:V max=24 peso=11
A: Ui, {V}, visual novo! Vai pra festa ou pro refino? ~smile
@c19 t=chegada fato=quebrou:V max=24 peso=11
A: Ninguém fala de refino perto d{V:o|a} {V}. Opa. ~sweat
@c20 t=chegada hora=madrugada peso=7
A: {V}, você viu que horas são? ~sleepy

@e1 t=emote
A* emote
@e2 t=emote ja=zoe peso=5
A: Faz de novo, eu não gravei. ~kek
@e3 t=emote ja=conv peso=4
A: É comigo? Claro que é comigo. ~cool
@e4 t=emote ja=desc peso=4
A: O que você quis dizer com isso? ~stare
@e5 t=emote ja=mole peso=4
A: Awn. ~luv
@e6 t=emote ja=dorm peso=4
A: Hm? O quê? Concordo. ~sleepy

@i1 t=parado
A: {V} dormiu no teclado? ~question
@i2 t=parado ja=zoe peso=6
A: Shh, {V} tá AFK. Alguém tem uma caneta? ~merong
@i3 t=parado ja=mole peso=5
A: Deixa descansar. {V} merece. ~luv
@i4 t=parado ja=desc peso=5
A: Tá parad{V:o|a} demais. É uma armadilha. ~stare
@i5 t=parado ja=pao peso=5
A: Se {V} não voltar, eu fico com o zeny. ~money
@i6 t=parado ja=com peso=5
A: Será que {V} foi comer sem a gente? ~hungry
@i7 t=parado ja=dorm peso=6
A: Finalmente alguém que me entende. ~sleepy
@i8 t=parado ja=dram peso=5
A: {V}? {V}?! Fala comigo! ~panic
@i9 t=parado
A* volta
A: Nem piscou. ~think

@r1 t=resposta
A: Fala, {V}. Tava te esperando.
@r2 t=resposta
A: Se for missão, eu tô dentro. Se for favor, eu tô ocupad{o|a}.
@r3 t=resposta
A: Aqui tá bom. Podia ter mais comida, mas tá bom.
@r4 t=resposta ja=pao peso=6
A: Essa conversa é paga por minuto?
@r5 t=resposta ja=pao peso=5
A: Se achar zeny no chão, é meu. Eu deixei lá pra render.
@r6 t=resposta ja=conv peso=6
A: Você tem bom gosto. Veio falar justo comigo.
@r7 t=resposta ja=conv peso=5
A: Me leva na próxima. Os outros são bons, eu sou necessári{o|a}.
@r8 t=resposta ja=dorm peso=6
A: Hm? Tô ouvindo. Pode falar de olho fechado, eu ouço também.
@r9 t=resposta ja=cole peso=6
A: Se dropar carta repetida, lembra de mim. Se dropar nova, lembra mais ainda.
@r10 t=resposta ja=dram peso=6
A: Eu estava à beira do abismo. Aí você chegou. Era o meio-fio, mas mesmo assim.
@r11 t=resposta ja=zoe peso=6
A: Tem uma coisa nas suas costas. Mentira. Ou não.
@r12 t=resposta ja=certo peso=6
A: Fiz um relatório do lounge. Resumo: falta gente séria.
@r13 t=resposta ja=com peso=6
A: Você cheira a aventura. E a pão. Você tem pão?
@r14 t=resposta ja=desc peso=6
A: Fala baixo. As paredes têm ouvidos. Aquela ali tem dois.
@r15 t=resposta ja=mole peso=6
A: Tô bem, obrigad{o|a} por perguntar. Você não perguntou, mas eu senti.
@r16 t=resposta ha=ruim peso=7
A: Hoje não é o meu dia. Nem ontem foi. Mas valeu por vir falar comigo.
@r17 t=resposta ha=bom peso=5
A: Tô num dia ótimo! Me chama pra qualquer coisa. Menos trabalho.
@r18 t=resposta fato=queda:A max=24 peso=9
A: {txt} me pegou desprevenid{o|a}. {t}. Não que eu esteja contando.
@r19 t=resposta fato=carta:A max=72 peso=10
A: Já te contei da {txt}? Já? Vou contar de novo.
@r20 t=resposta fato=quebrou:A max=72 peso=9
A: Se você veio falar de refino, a porta é ali.
@r21 t=resposta fato=missao:A max=12 peso=8
A: Voltei de missão {t}. Ainda tem areia onde não devia ter areia.
@r22 t=resposta fato=mvp:A max=24 peso=8
A: {txt} mandou lembranças. Na verdade gritou. Mas eu entendi como lembrança.
@r23 t=resposta fato=nivel:A max=48 peso=8
A: Nível {n}! Pode me chamar de senhor{|a}. ...Tá, pode me chamar pelo nome.
@r24 t=resposta pesado=A peso=7
A: Me ajuda com essa mochila? Tem coisa aqui que nem é minha.
@r25 t=resposta hora=madrugada peso=6
A: Você devia dormir, {V}. Eu também. Vamos fingir que vamos.
@r26 t=resposta ca=aco peso=5
A: Quer buff? Fala "por favor". Eu espero.
@r27 t=resposta ca=sword peso=4
A: Se precisar de alguém pra apanhar no seu lugar, tô aqui.
@r28 t=resposta ca=mage peso=4
A: Eu tava quase entendendo o universo. Aí você falou comigo. Sem problema.
@r29 t=resposta ca=merch peso=4
A: Pra você eu faço preço de amigo. É mais caro, mas tem carinho.
@r30 t=resposta ca=tk peso=4
A: O sol tá do nosso lado hoje. A lua eu ainda não perguntei.
)P",
};

}  // namespace midgard

#endif  // MIDGARD_PROSA_FALAS_HPP
