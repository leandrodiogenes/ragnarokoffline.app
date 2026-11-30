# Auto Sell 0.1.0

Mod de venda automática para Ragnarok Offline 1.8.5. As regras são salvas por personagem no mod store do servidor. O catálogo, os ícones e a janela usam a mesma API do Storage Manager; a venda não depende do auxiliar local dele.

## Como usar

1. Feche e abra novamente o Ragnarok Offline para o cliente e o servidor carregarem o novo mod. Entre no mapa.
2. Pressione **Esc → Auto Sell**. Busque um item no **Catálogo** ou em **Meu inventário**. As abas filtram Usáveis, Equipamentos, Etc, Cartas, Munição e Outros.
3. Clique em **Adicionar**, escolha o número que aciona a regra e quantos itens manter. Por exemplo, **mais que 10** e **manter 0** vende tudo quando houver 11 ou mais. **Mais que 30** e **manter 30** vende somente o excedente de 30.
4. Salve a regra e ligue **Venda automática ligada**. Esse interruptor começa desligado para cada personagem. A avaliação ocorre a cada oito segundos enquanto o cliente está no mapa. É possível pausar uma regra sem removê-la.

### Escopo da regra

Ao adicionar ou editar uma regra, o campo **Aplicar em** escolhe onde ela vale:

- **Este personagem** (padrão) — só o personagem atual.
- **Toda a conta** — todos os personagens da sua conta.
- **Global (servidor)** — todos os personagens do servidor.

Cada item tem uma única regra, no escopo escolhido; mudar o escopo move a regra. A lista de regras mostra o escopo de cada uma, e a venda considera as regras dos três escopos (quando há conflito, a mais específica vence: personagem > conta > global). O interruptor **Venda automática ligada** continua por personagem. O campo "vender quando tiver mais que" começa em **0**.

### Itens sem valor de venda (descarte)

Agora dá para criar regra também para itens que o NPC não compra. Nesses, na hora do tick o Auto Sell **descarta** (apaga) o excedente em vez de vender — respeitando o "manter" e todas as proteções (nunca mexe em cópias equipadas, com carta, refinadas, encantadas, com opções, vinculadas, alugadas ou favoritas; e nunca em ovos de pet ou itens de cash). O editor avisa em vermelho quando a regra vai descartar, a lista marca "descarta (sem valor)", e o aviso de venda informa quantos itens foram descartados. Como é destrutivo, confira o item antes de ligar.

### Criação rápida e em lote

No **Meu inventário** e no **Catálogo**, cada item sem regra tem uma caixa de seleção. Marque um ou vários itens (ou use **Selecionar todos**) e clique em **Criar regra 0/0 · Personagem** ou **Criar regra 0/0 · Global**: cria de uma vez regras ativas com "vender quando tiver mais que 0" e "manter 0" (vende tudo) no escopo escolhido. Para valores personalizados, use **Adicionar** (abre o editor). A seleção é limpa ao trocar de aba.

### Busca mais fácil

- **Ignorar / Devolver:** no **Meu inventário** ou no **Catálogo**, o botão **Ignorar** oculta um item da listagem (sem criar regra). Itens ocultos ficam na aba **Ignorados**, onde o botão **Devolver** os traz de volta. Serve só para limpar a busca e evitar escolher um item por engano — não afeta regras já existentes. O limite é de 300 itens ignorados por personagem, salvos no mod store do servidor.
- **Só sem regra:** marque essa opção para listar apenas itens que ainda não têm regra de venda (vale para Inventário e Catálogo).
- **Preço unitário:** cada linha mostra o valor de venda por unidade (`z/un`), pelo preço do banco de itens (sem o bônus de Overcharge, que entra só na venda real).

O gatilho e a quantidade mantida são contados apenas entre as cópias elegíveis. O servidor ignora cópias equipadas, vinculadas, temporárias, refinadas, encantadas, com cartas, opções aleatórias, quebradas ou marcadas como favoritas. Ovos de pet e itens de cash não podem receber regra. O servidor usa o preço de venda do banco de itens e considera a habilidade Overcharge do personagem. A venda para antes de ultrapassar 1 bilhão de zeny.

## Limites desta versão

A operação usa `delitemidx` e credita zeny no script do servidor. Ela reproduz o preço e as condições de quantidade, mas não passa pela janela de comércio de um NPC. O rAthena não expõe a flag `Trade.NoSell` por `getiteminfo`; por isso, confira a regra de itens personalizados que tenham essa flag antes de ativar a venda. A lista de regras tem limite de 50 itens por personagem. O cliente precisa estar aberto e no mapa para disparar as avaliações.

## Estrutura para auto storage

As responsabilidades estão separadas: `client/index.js` faz busca, classificação, ícones e edição; `npc/auto_sell.txt` guarda regras por personagem e executa a ação no servidor. Uma futura ação de depósito pode usar o mesmo navegador de itens e controles de quantidade com outro namespace de regras e outro executor, sem alterar as regras de venda já salvas.
