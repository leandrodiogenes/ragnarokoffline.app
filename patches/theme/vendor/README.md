# patches/theme/vendor — bibliotecas de terceiros do kit

## codemirror.js (CodeMirror 6, MIT, #1034)

Editor de código usado pelo **`CodeArea`** do kit (`../CodeArea.js`). É um pacote único (ESM, minificado), para não mexer no
`package.json` do fork do roBrowser: o `theme.py` copia esta pasta junto com o kit. Licença em `CODEMIRROR-LICENSE`.

**O que entra:** o que `codemirror-entry.js` exporta (state, view, commands, language, autocomplete e `@lezer/highlight`).
Entra também a busca (`@codemirror/search`): o Ctrl+F com o foco no CodeArea abre a busca dele, em português e por cima do texto.

**Gerar de novo** (numa pasta temporária, fora do repositório):

```bash
npm init -y
npm install @codemirror/state @codemirror/view @codemirror/commands @codemirror/language @codemirror/autocomplete @codemirror/search @lezer/highlight esbuild
cp <repo>/patches/theme/vendor/codemirror-entry.js entry.js
npx esbuild entry.js --bundle --format=esm --minify --legal-comments=none --outfile=out.js
```

Depois ponha o cabeçalho de licença (as duas primeiras linhas do `codemirror.js` atual, com as versões novas) e troque o arquivo.
Precisou de mais uma função? Exporte em `codemirror-entry.js` e gere de novo.
