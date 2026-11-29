# Caçadas — servidor (cópia versionada)

O servidor das Caçadas roda como **mod do app**, na pasta de dados do usuário:
`%APPDATA%\Ragnarok Offline\state\mods\cacadas\` (ligado em `state\mods\enabled.txt`).
Esta pasta é uma **cópia** dele, para ficar versionada junto com o client:

- `server/mod.json` — o mod e suas Settings (valores iniciais das regras);
- `server/npc/cacadas.txt` — NPC `cacadas_ctrl`: quadro por rodada, aceitar/trocar/entregar,
  contagem de abates, desafio, catálogo e Painel Admin (`@cacadasui ... adm_*`);
- `server/npc/cacadas_pool.txt` — GERADO por `server/tools/gen_pool.py` a partir do
  `mob-index.tsv` do mod `navigation-server-monsters` (mapas de caça e seus monstros).

Editar no mod (`state\mods\cacadas`), reabrir o app para testar e copiar de volta para cá
antes do commit. O client (janela, rastreador, botão, Painel Admin) é `patches/Cacadas*.{js,html,css}`,
instalado por `scripts/mochila/cacadas.py`. Doc mestre: `../CACADAS-PROJECT.md` (fora do fork).
