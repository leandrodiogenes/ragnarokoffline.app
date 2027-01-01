"""Serve a página de teste da ponte de imagens (8971) e as rotas do launcher (3341) com a fila e os arquivos numa pasta temporária (#1838).
O launcher aberto e os dados do jogo não são lidos nem mudados.    py -3 scripts/ponte-harness/servidor.py   (da pasta do app; Ctrl+C encerra)"""
import functools
import http.server
import sys
import tempfile
import threading
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / 'launcher'))
import configs  # noqa: E402
import itemfiles  # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    itemfiles.data_dir = lambda: Path(tmp)
    itemfiles.roots = lambda: [(Path(tmp) / 'assets', True)]
    page = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(HERE))
    threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8971), page).serve_forever, daemon=True).start()
    print('página em http://127.0.0.1:8971, launcher de teste na 3341, arquivos em', tmp, flush=True)
    try:
        configs._Server(('127.0.0.1', 3341), configs.Handler).serve_forever()
    except KeyboardInterrupt:
        pass
