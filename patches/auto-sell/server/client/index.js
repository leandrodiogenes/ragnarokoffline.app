// Auto Sell — botão do menu Esc.
//
// A janela (regras por ID ou pela assinatura, mochila por versão com tooltip,
// catálogo, ignorados) e o tick de 8 s agora são a AutoSellWindow do client do
// jogo (source, patches/AutoSellWindow.js no fork). Este plugin só põe o botão
// no menu Esc e abre/fecha a janela. O servidor continua em npc/auto_sell.txt.
export default function init(_parameters, api) {
  if (!api.ui?.menuButton) throw new Error('Auto Sell requer a API de mods do Ragnarok Offline 1.8.5.');
  api.ui.menuButton({
    background: 'esc_auto_sell_a.bmp',
    hover: 'esc_auto_sell_b.bmp',
    down: 'esc_auto_sell_c.bmp',
    title: 'Itens automáticos',
    onClick: () => {
      const win = globalThis.__autoSellWindow;
      if (win?.toggle) win.toggle();
      else console.warn('[Auto Sell] A janela do Auto Sell não está neste client (recompile o client com scripts/mochila/autosell.py).');
    }
  });
}
