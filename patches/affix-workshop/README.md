# Oficina de Afixos

Janela nativa em `patches/AffixWorkshop.{js,html,css}`, integrada ao build por
`scripts/mochila/affix_workshop.py`. O controlador do servidor é o mod em
`server/`; uma cópia instalada fica em `state/mods/affix-workshop`.

## Uso

- Botão ✦ na HUD ou `@affixworkshop`.
- Mover um/todos, remover e reroll usam os preços configurados no Affix Forge.
- Extração seletiva destrói o equipamento, guarda os afixos marcados no banco
  da conta e custa 100.000 zeny por equipamento.
- Aplicar um afixo do banco consome uma unidade da rolagem e custa 60.000 zeny.
- O banco abre em um diálogo próprio, pelo contador no topo ou pela aba Aplicar.
  A busca é independente da busca de equipamentos. Rolagens ficam agrupadas
  por tipo; o `?` do grupo mostra as faixas uma vez, sem repeti-las em cada valor.
- Converter um pergaminho antigo guarda todos os seus afixos e consome o item
  gratuitamente. O banco comporta 300 rolagens diferentes.
- O cliente mostra a prévia; o servidor valida o slot real e a assinatura dos
  cinco afixos antes de cobrar ou apagar qualquer item.
- `scripts/mochila/affix_metadata.py` gera `AffixMetadata.json` das tabelas do
  Forge e das caixas ARPG T1–T6. A cor indica a raridade do tipo no pool Forge,
  não a origem do item. A UI distingue faixas base, faixas das caixas e caps
  absolutos. Atributos como DEX não têm cap absoluto no Forge.
- Favoritos e equipamentos de aluguel são bloqueados: os comandos de recriação
  usados pelos NPCs originais não preservam esses dados.

## Ciclo de vida

`OnRequest` começa com `freeloop(1)` antes de `getinventorylist` e dos loops de
validação. O botão da HUD é recriado quando o mapa fica pronto; seu `onAppend`
reabre a janela se `keepOpen` estiver ativo. X e Esc desligam `keepOpen`.
Consultas automáticas de status esperam 2,5 segundos após o teleporte. Operações
que alteram itens nunca são repetidas automaticamente.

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

## Limite do teste local

O cliente foi compilado e instalado no runtime, mas uma partida já aberta
mantém o código e os scripts anteriores em memória. Reinicie o jogo para
carregar o novo bundle e para o app aplicar o mod ativado. Depois, teste com
equipamentos descartáveis antes de usar um item importante.
