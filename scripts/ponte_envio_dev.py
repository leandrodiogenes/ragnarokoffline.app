"""Launcher de mentira para testar a ponte com o servidor de teste do Sprite Studio, sem tocar no launcher de verdade.

    set RO_STUDIO_CODE=<código criado no Studio de teste>
    py -3 ragnarokoffline.app/scripts/ponte_envio_dev.py --studio http://127.0.0.1:4182 [--porta 3341]      (de ro-source)

Sobe as mesmas rotas do launcher (`/v1/ponte/*`, launcher/configs.py) em outra porta, com a fila numa pasta temporária e o Studio
apontado para o endereço dado. O launcher aberto, as opções dele e os dados do jogo não são lidos nem mudados.

- **Jogo → Studio:** faça o papel do jogo com um POST do pacote (o `Origin` é o da página do jogo):
      curl -s -X POST --data-binary @pacote.zip -H "Origin: http://127.0.0.1:3338" http://127.0.0.1:3341/v1/ponte/envios
  A resposta é a que o jogo recebe: `{"ok": true, "envio": …, "abrir": true}` ou `{"erro": "…"}`.
  `POST /v1/ponte/envios/<envio>/abrir` (mesmo `Origin`) só escreve aqui o endereço que seria aberto no navegador.
- **Studio → jogo:** as quatro rotas de quem envia respondem como no launcher (`GET /v1/ponte/estado` já traz `"aceita": ["item"]`).
  Não há jogo aberto deste lado: o pedido fica `na_fila`. A caixa de saída (`/api/saida/*`) é buscada no endereço dado, com `&aceita=item`.
"""
import argparse
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'launcher'))
import configs  # noqa: E402
import envio  # noqa: E402
import itemfiles  # noqa: E402
import studio  # noqa: E402


def main() -> int:
    sys.stdout.reconfigure(encoding='utf-8')
    args = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    args.add_argument('--studio', required=True, help='endereço do Studio de teste, ex.: http://127.0.0.1:4182')
    args.add_argument('--porta', type=int, default=3341)
    opts = args.parse_args()
    url, code = studio.clean_url(opts.studio), studio.clean_code(os.environ.get('RO_STUDIO_CODE'))
    if not url:
        print('Endereço inválido: https, ou http só em 127.0.0.1 e localhost.')
        return 2
    if opts.porta == configs.PORT:
        print(f'A porta {configs.PORT} é a do launcher de verdade: escolha outra.')
        return 2
    if not code:
        print('Sem RO_STUDIO_CODE: o envio vai responder que o Studio não está ligado.')
    tmp = tempfile.TemporaryDirectory()
    itemfiles.data_dir = lambda: Path(tmp.name)
    configs.ponte_sites = lambda: ['https://ragstudio.control3.com.br', url] if url.startswith('https://') else ['https://ragstudio.control3.com.br']
    sender = envio.sender()
    sender.target = lambda: (url, code)
    sender.launch = lambda where: print('abriria no navegador:', where)
    box = studio.Outbox()
    box.target = lambda: (url, code)
    if code:
        threading.Thread(target=box.fetch_loop, daemon=True).start()
        threading.Thread(target=box.report_loop, daemon=True).start()
    server = configs._Server(('127.0.0.1', opts.porta), configs.Handler)
    print(f'Launcher de teste em http://127.0.0.1:{opts.porta}, Studio em {url}. Ctrl+C encerra.')
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        last = None
        while True:
            now = box.snapshot() if code else None
            if now != last:
                print('caixa de saída:', now)
                last = now
            time.sleep(2)
    except KeyboardInterrupt:
        server.shutdown()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
