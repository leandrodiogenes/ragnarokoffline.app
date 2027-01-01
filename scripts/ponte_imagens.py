"""Manda ao jogo aberto só o ícone e a arte de itens que já existem, pela ponte (#1838). Contrato: ro-source/docs/editor-itens/PONTE.md.

    py -3 ponte_imagens.py <pasta> [--so 59852,59860]      pares <número>-<Nome_do_item>-icone.png e -arte.png (24x24 e 75x100)
    py -3 ponte_imagens.py <pasta> --ver                   só lista o que mandaria

O jogo confere se o número e o nome batem e grava na hora, com Desfazer no aviso. De outro programa: `enviar(...)` e `consultar(...)`.
"""
import argparse
import io
import json
import re
import sys
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

PORTA = 3340


class Recusado(Exception):
    pass


def _call(path, body=None, porta=PORTA):
    req = urllib.request.Request(f'http://127.0.0.1:{porta}/v1/ponte/{path}', data=body, headers={'X-RO-Ponte': '1', 'Content-Type': 'application/zip'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        raise Recusado(json.loads(e.read()).get('erro') or f'Erro {e.code}') from None
    except urllib.error.URLError:
        raise Recusado('O launcher não respondeu. Ele precisa estar aberto neste PC.') from None


def pronto(porta=PORTA):
    """'' se dá para mandar agora; senão, o que falta, em português."""
    e = _call('estado?tipo=imagens', porta=porta)
    if 'imagens' not in e.get('aceita', []):
        return 'O launcher aberto é de antes desta função: atualize o launcher.'
    return {'pronto': '', 'antigo': 'O jogo aberto é de antes desta função: recarregue o client.', 'sem_gm': 'Entre no jogo com um personagem GM 99.'}.get(e.get('jogo'), 'O jogo está fechado.')


def enviar(item, nome, icone, arte, origem='ia-itens', chave=None, porta=PORTA):
    """icone e arte = bytes de PNG ou BMP. Devolve o número do pedido."""
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('pedido.json', json.dumps({'v': 1, 'origem': origem, 'chave': chave or f'{origem}:{item}', 'tipo': 'etc', 'nome': nome, 'item': int(item), 'imagens': True}, ensure_ascii=False))
        for kind, data in (('icone', icone), ('arte', arte)):
            z.writestr(f"{kind}.{'bmp' if data[:2] == b'BM' else 'png'}", data)
    return _call('pedidos', out.getvalue(), porta)['pedido']


def consultar(pedido, porta=PORTA):
    return _call(f'pedidos/{pedido}', porta=porta)


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('pasta', type=Path)
    a.add_argument('--so', default='', help='números separados por vírgula')
    a.add_argument('--ver', action='store_true')
    a.add_argument('--porta', type=int, default=PORTA)
    a.add_argument('--esperar', type=float, default=60)
    o = a.parse_args()
    only, items = {int(x) for x in o.so.split(',') if x.strip()}, []
    for f in sorted(o.pasta.glob('*-icone.png')):
        m = re.match(r'(\d+)-(.+)-icone\.png$', f.name)
        art = m and f.with_name(f'{m[1]}-{m[2]}-arte.png')
        if m and art.is_file() and (not only or int(m[1]) in only):
            items.append((int(m[1]), m[2].replace('_', ' '), f, art))
    if only - {x[0] for x in items}:
        raise SystemExit(f'Sem o par de imagens: {sorted(only - {x[0] for x in items})}')
    print(f'{len(items)} itens:', ', '.join(f'{i} {n}' for i, n, *_ in items))
    if o.ver or not items:
        return
    try:
        if falta := pronto(o.porta):
            raise SystemExit(falta)
        sent = {enviar(i, n, f.read_bytes(), art.read_bytes(), porta=o.porta): n for i, n, f, art in items}
        end = time.time() + o.esperar
        while sent and time.time() < end:
            for pid in list(sent):
                v = consultar(pid, o.porta)
                if v['estado'] not in ('na_fila', 'criando'):
                    print(f"  {sent.pop(pid)}: {'no jogo' if v.get('aplicado') else 'esperando o Salvar na ficha' if v['estado'] == 'pronto' else v['estado'] + ', ' + v.get('motivo', '')}")
            time.sleep(.5)
        if sent:
            print('Ainda na fila:', ', '.join(sent.values()))
    except Recusado as e:
        raise SystemExit(str(e)) from None


if __name__ == '__main__':
    main()
