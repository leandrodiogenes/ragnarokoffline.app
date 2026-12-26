# Oficina de Afixos

Janela nativa em `patches/AffixWorkshop.{js,html,css}`, integrada ao build por
`scripts/mochila/affix_workshop.py`. O controlador do servidor é o mod em
`server/`; uma cópia instalada fica em `state/mods/affix-workshop`.

## Uso

- Botão ✦ na HUD ou `@affixworkshop`.
- Os sete preços da Oficina são editáveis no diálogo Admin, visível apenas
  para GM 99. Os valores iniciais de Mover/Remover/Reroll vêm do Affix Forge.
- Costume e shadow não podem receber afixo, e nenhum item tem o mesmo afixo duas
  vezes (DEC-65). Se o destino já tem o tipo, o novo entra no lugar dele. Mover
  todos recusa uma origem com repetido. A janela, o NPC (`S_Rule`, comando nativo
  `afixoregra`) e o `setitemidx` recusam; o campo do antigo limite de 1 a 5 cópias
  continua no `aw.config` só pelo formato e vale sempre 1.
- No Reroll, clique nos afixos a travar. Tipo, valor, parâmetro e posição dos
  travados permanecem iguais; apenas os outros são sorteados. É preciso deixar
  pelo menos um afixo livre, então o máximo é travar 4. Sem travas cobra o
  preço base do Reroll; com travas, cobra o preço configurado para 1, 2, 3 ou
  4 afixos travados, que SUBSTITUI o preço base (não soma). Configurações
  antigas de 8 campos usam os preços padrão de trava; as de 13 campos (versão
  com adicionais) são convertidas para base + adicional até um GM salvar.
- O Reroll deriva a faixa do nível base exigido pelo item: 1–30=T1, 31–60=T2,
  61–99=T3, 100–150=T4, 151–199=T5, 200+=T6. Usa os pools por espaço e as
  faixas numéricas das caixas ARPG, sem seleção manual nem escala do Forge.
  A redução de nível via afixo não afeta `ITEMINFO_EQUIPLEVELMIN`.
- Remover e Extrair continuam aceitando costume e shadow (item antigo com afixo).
- Extração seletiva destrói o equipamento, guarda os afixos marcados no banco
  da conta e cobra o preço configurado por afixo selecionado.
- Aplicar um afixo do banco consome uma unidade da rolagem e cobra o preço
  configurado (60.000 zeny por padrão).
- O banco abre em um diálogo próprio, pelo contador no topo ou pela aba Aplicar.
  A busca é independente da busca de equipamentos. Rolagens ficam agrupadas
  por tipo; o `?` do grupo mostra as faixas uma vez, sem repeti-las em cada valor.
- Converter um pergaminho antigo guarda todos os seus afixos e consome o item;
  é gratuito por padrão. O banco não tem número fixo de rolagens: o teto é a cota
  `mod_store_account_bytes` do app (64 KB por conta ≈ 2.300 rolagens diferentes;
  cada uma ocupa chave + 8 bytes). `bank <página> [tamanho 1-200]` devolve
  `ok|total|entradas|capacidade`.
- O cliente mostra a prévia; o servidor valida o slot real e a assinatura dos
  cinco afixos antes de cobrar ou apagar qualquer item.
- `scripts/mochila/affix_metadata.py` gera `AffixMetadata.json` das tabelas do
  Forge e das caixas ARPG T1–T6. A cor indica a raridade do tipo no pool Forge,
  não a origem do item. A UI distingue faixas base, faixas das caixas e caps
  absolutos. Atributos como DEX não têm cap absoluto no Forge.
- O teto de "perfeito" é o topo das Caixas ARPG (T6), não um limite do jogo. A Forge
  multiplica o sorteio por (100 + 2×nível do monstro)% nos afixos planos e
  (100 + nível)% nos percentuais; sem cap, passa do topo das caixas (DEF 10–20 vira
  66–133 em monstro nível 283). O `?` mostra a faixa da Forge nos níveis 1, 100, 200 e
  283 (`MAX_MOB_LEVEL` em `AffixWorkshop.js`, maior nível dos mob_db em 2026-12-12),
  de onde começa o perfeito e um aviso quando o valor do item passa do topo das
  caixas (#397). A tabela assume `value_mult` 100.
- Favoritos e equipamentos de aluguel são bloqueados: os comandos de recriação
  usados pelos NPCs originais não preservam esses dados.

## Ciclo de vida

`OnRequest` começa com `freeloop(1)` antes de `getinventorylist` e dos loops de
validação. O botão da HUD é recriado quando o mapa fica pronto; seu `onAppend`
reabre a janela se `keepOpen` estiver ativo. X e Esc desligam `keepOpen`.
Consultas automáticas de status esperam 2,5 segundos após o teleporte. Operações
que alteram itens nunca são repetidas automaticamente.
Enquanto a janela está aberta, adições, remoções, mudanças de quantidade,
trocas de equipamento e marcações de favorito atualizam a lista após 150 ms.
Assinaturas dos espaços alterados são descartadas e consultadas novamente.
As prévias usam uma cópia dos afixos do item, sem alterar os dados recebidos
do servidor nem acumular aplicações ao trocar o espaço de destino.

## Protocolo

`@affixworkshopui <id> <op> [args]` responde por `@@reply`. Operações enviam
índice real e assinatura do item (`id` + cinco trios de ID, valor e parâmetro
do afixo). O servidor lê o inventário novamente e recusa uma assinatura que
não corresponda. O índice do pacote tem offset +2 em relação a
`@inventorylist_idx` e `delitemidx`; o servidor converte antes de consumir.

O status inclui os afixos de cada pergaminho: por ser um item Etc, o pacote
normal do inventário do roBrowser não traz seus random options.
Assinaturas e afixos dos equipamentos selecionados vêm de `signature <slot>`.
Essa consulta curta evita que uma lista grande de assinaturas chegue incompleta
e mantém a prévia alinhada com a validação de `S_Find`.
O banco é listado em páginas de 12 pilhas para manter as respostas curtas.
`config <sete preços> <limite> <quatro preços de trava>` só aceita GM 99 e grava todos os campos em uma
única chave global `aw.config` do mod store. `status` informa preços, limite e
permissão para que o cliente mostre o botão Admin somente ao GM. `reroll`
aceita uma máscara de 5 bits indicando os espaços travados. O servidor deriva a
faixa do nível base do item; pedidos antigos com um perfil manual são recusados.

## Limite do teste local

O cliente foi compilado e instalado no runtime, mas uma partida já aberta
mantém o código e os scripts anteriores em memória. Reinicie o jogo para
carregar o novo bundle e para o app aplicar o mod ativado. Depois, teste com
equipamentos descartáveis antes de usar um item importante.

## Itens protegidos

Item favorito, de aluguel ou **travado** (Alt+clique na mochila, `ItemMarks`) não
entra na Oficina, nem como origem nem como destino. O client recusa na escolha, no
plano (se a marca vier depois) e de novo no `execute`. Favorito e aluguel o servidor
também recusa em `S_Find`; a trava só existe no client (Preferences), então a
barreira dela é o client.
