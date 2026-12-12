# Página de teste do chat (sem o jogo)

Roda o ChatBox real (`patches/chat/`) com o resto do client simulado em `stubs/`.
Serve para layout, rolagem, menus, configurações e classificação de mensagens.

```bash
bash scripts/chat-harness/hbuild.sh          # compila com o vite do vendor
python -m http.server 8941 --directory scripts/chat-harness
```

Abra `http://127.0.0.1:8941/`. No console: `feed()` manda um lote de mensagens de exemplo;
`ChatBox` e `ChatBoxSettings` ficam em `window`. Preferências ficam no localStorage com
prefixo `h:` (`localStorage.clear()` volta ao padrão).
