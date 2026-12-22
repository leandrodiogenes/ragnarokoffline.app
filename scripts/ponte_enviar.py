"""Manda um pacote do Rock Explorer para o jogo aberto pela ponte de rascunhos (#1084). Serve de teste e de exemplo.
Contrato: ro-source/docs/editor-itens/PONTE.md.

    py -3 ponte_enviar.py item-20625.zip --posicao 8192                nome e descrição saem do item.json do pacote
    py -3 ponte_enviar.py x.zip --tipo costume --nome "Asa azul" --dados "{\\"l\\": 2048, \\"w\\": 100}"
    py -3 ponte_enviar.py --estado
"""
import argparse
import io
import json
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path


def call(base, path, body=None):
    req = urllib.request.Request(f'{base}/v1/ponte/{path}', data=body, headers={'X-RO-Ponte': '1', 'Content-Type': 'application/zip'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise SystemExit(f'Recusado ({e.code}): {json.loads(e.read()).get("erro")}') from None
    except urllib.error.URLError:
        raise SystemExit('O launcher não respondeu. Ele precisa estar aberto neste PC.') from None


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('zip', nargs='?')
    a.add_argument('--estado', action='store_true', help='só mostra a situação do jogo')
    a.add_argument('--tipo', default='costume')
    a.add_argument('--nome')
    a.add_argument('--chave')
    a.add_argument('--posicao', type=int, help='dados.l: 1024, 2048 e 4096 = visual de cabeça (topo, meio, baixo); 8192 = visual de capa')
    a.add_argument('--dados', default='{}', help='JSON com os campos da aba Dados')
    a.add_argument('--porta', type=int, default=3340)
    a.add_argument('--esperar', type=float, default=60, help='segundos esperando o jogo criar')
    o = a.parse_args()
    base = f'http://127.0.0.1:{o.porta}'
    if o.estado or not o.zip:
        print(json.dumps(call(base, 'estado'), ensure_ascii=False))
        return
    raw = Path(o.zip).read_bytes()
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        item = json.loads(z.read('item.json')) if 'item.json' in z.namelist() else {}
    data = {**json.loads(o.dados), **({'l': o.posicao} if o.posicao else {})}
    order = {'v': 1, 'origem': 'ponte_enviar', 'chave': o.chave or f"item:{item.get('id', Path(o.zip).stem)}", 'tipo': o.tipo,
             'nome': o.nome or item.get('name') or Path(o.zip).stem, 'descricao': item.get('description') or '', 'dados': data}
    out = io.BytesIO(raw)
    with zipfile.ZipFile(out, 'a', zipfile.ZIP_DEFLATED) as z:
        z.writestr('pedido.json', json.dumps(order, ensure_ascii=False))
    r = call(base, 'pedidos', out.getvalue())
    print(json.dumps(r, ensure_ascii=False))
    end = time.time() + o.esperar
    while r['estado'] in ('na_fila', 'criando') and time.time() < end:
        time.sleep(.5)
        r = call(base, f"pedidos/{r['pedido']}")
    print(json.dumps(r, ensure_ascii=False))


if __name__ == '__main__':
    main()
