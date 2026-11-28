# Bounty Marker nativo

O Bounty Marker faz parte do build do projeto. Ele não depende de um mod em
`state/mods`:

- `patches/BountyWindow.{js,html,css}` é a janela compilada no `Online.js`.
- `scripts/patch-bounty-client.py` instala a janela, o botão BM e os dados do
  item no source do roBrowser antes da compilação.
- `patches/bounty/server/npc/bounty_ui.txt` é o NPC do rAthena: vendedor em
  `prontera 152 184` por 10.000.000 zeny, busca dos monstros do mapa,
  validação dos drops, contagem e recompensa.
- `scripts/apply-bounty-server.py` coloca o NPC e o item na árvore do rAthena
  antes de construir a imagem do servidor.

Drop natural do item caçado não altera o contador: é loot normal. Só o
pagamento ao atingir a meta zera a contagem. "Cancelar caçada"
(`@bountyui <id> cancel`) encerra a caçada e as repetições pendentes; o
marcador da caçada em andamento não é devolvido (as repetições ainda não
iniciadas não gastaram nada).

O client busca monstros por nome ou ID na sua tabela e pede ao servidor a lista
de drops e metas. O botão "Monstros deste mapa" consulta unidades vivas de todo
o mapa. O servidor é a autoridade para iniciar a caçada e conceder o item.

As variáveis `bh_target`, `bh_item`, `bh_goal`, `bh_progress` e `bh_lucky` (este último não é mais usado e é zerado)
continuam com os nomes do antigo bounty-hunt; o progresso existente do
personagem pode ser lido pela implementação nativa. O item usado vira um
crédito permanente `bh_marker_credit`, gasto ao iniciar uma caçada. Assim,
fechar a janela não perde o marcador de 10 milhões.

Para usar no jogo instalado, é necessário construir e instalar **o client e a
imagem do servidor** desta árvore. Antes de iniciar a imagem nova, desative o
mod antigo `bounty-hunt` nas configurações do jogo: ambos usam o item 50071,
o comando `@bounty` e as mesmas variáveis de progresso.

## Repetição

Uma caçada roda uma vez. Ao escolher o drop, o campo "Repetir N vez(es)"
grava `bh_repeat = N`. No pagamento, se `bh_repeat > 0`, o NPC consome um
Bounty Marker (um crédito `bh_marker_credit` primeiro, senão um 50071 da
mochila), zera o contador e recomeça a mesma caçada. Sem marcador, a caçada
termina e avisa no chat. Durante a caçada, "Alterar" (`@bountyui <id> repeat N`)
muda as repetições restantes; 0 encerra depois da atual. O status responde
`ok|alvo|item|progresso|meta|créditos|repetições|marcadores na mochila`.
