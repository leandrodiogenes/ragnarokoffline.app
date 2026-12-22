"""Teste do lado do launcher da ponte de rascunhos (#1084): launcher/ponte.py e as rotas do configs.py, com um client de mentira.

    py -3 ragnarokoffline.app/scripts/ponte_teste.py        (de ro-source)

Sobe o serviço numa porta livre com uma pasta temporária: não toca no launcher aberto nem nos dados do jogo.
"""
import http.client
import io
import json
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'launcher'))
import configs  # noqa: E402
import itemfiles  # noqa: E402
import ponte  # noqa: E402

GAME = 'http://127.0.0.1:3338'
A, B = 'clienteaaaa', 'clientebbbb'
bad = 0


def check(name, ok, extra=''):
    global bad
    bad += not ok
    print(('ok    ' if ok else 'FALHA ') + name, '' if ok else extra)


def call(method, path, body=None, headers=None, origin=GAME, host=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=40)
    h = {**({'Origin': origin} if origin else {}), **({'Host': host} if host else {}), **(headers or {})}
    data = json.dumps(body).encode() if isinstance(body, dict) else body
    c.request(method, '/v1/ponte/' + path, data, h)
    r = c.getresponse()
    raw = r.read()
    c.close()
    return r.status, json.loads(raw) if r.headers['Content-Type'].startswith('application/json') and raw else raw


def pack(files=None, order=None, raw_order=None, **kw):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        if raw_order is not None or order is not False:
            z.writestr('pedido.json', raw_order if raw_order is not None else json.dumps(
                {'v': 1, 'origem': 'teste', 'chave': 'item:1', 'tipo': 'costume', 'nome': 'Asa', 'descricao': 'x', 'dados': {'l': 2048}, **(order or {}), **kw}))
        for name, data in (files or {'sprite/item/a.spr': b'SP' + b'0' * 50}).items():
            z.writestr(name, data)
    return out.getvalue()


def refused(name, blob, part, status=400):
    s, r = call('POST', 'pedidos', blob)
    check(name, s == status and part in str(r), (s, r))


ponte.HOLD = 3   # a espera longa de verdade é de 25 s
tmp = tempfile.TemporaryDirectory()
itemfiles.data_dir = lambda: Path(tmp.name)
server = configs._Server(('127.0.0.1', 0), configs.Handler)
PORT = server.server_address[1]
threading.Thread(target=server.serve_forever, daemon=True).start()
fila = lambda: ponte.queue(Path(tmp.name))
new = lambda **kw: call('POST', 'pedidos', pack(**kw))

# quem pode chamar
check('página do mesmo PC', call('GET', 'estado')[0] == 200)
check('página de fora', call('GET', 'estado', origin='http://site.com')[0] == 403)
check('página de fora com o cabeçalho', call('GET', 'estado', origin='http://site.com', headers={'X-RO-Ponte': '1'})[0] == 403)
check('programa sem o cabeçalho', call('GET', 'estado', origin=None)[0] == 403)
check('programa com o cabeçalho', call('GET', 'estado', origin=None, headers={'X-RO-Ponte': '1'})[0] == 200)
check('domínio apontado para este PC', call('GET', 'estado', origin=None, headers={'X-RO-Ponte': '1'}, host='site.com')[0] == 403)
check('envio sem permissão', call('POST', 'pedidos', pack(), origin='http://site.com')[0] == 403)
check('OPTIONS do envio', call('OPTIONS', 'pedidos')[0] == 204)

# conferência do pacote
refused('não é zip', b'oi' * 50, 'não é um .zip')
refused('zip cortado', pack()[:80], 'cortado')
refused('sem pedido.json', pack(order=False), 'Falta o pedido.json')
refused('pedido.json quebrado', pack(raw_order='{'), 'JSON válido')
refused('pedido.json que é lista', pack(raw_order='[]'), 'objeto')
refused('versão desconhecida', pack(v=2), 'versão 2')
refused('tipo desconhecido', pack(tipo='nave'), '"tipo"')
refused('sem nome', pack(nome=' '), '"nome"')
refused('sem chave', pack(chave=None), '"chave"')
refused('campo de dados desconhecido', pack(dados={'zz': 1}), 'zz')
refused('valor fora do limite', pack(dados={'sl': 9}), 'dados.sl')
refused('posição misturada', pack(dados={'l': 0x100 | 0x400}), 'grupo só')
refused('troca de rascunho (#1086)', pack(rascunho=2912345), 'só cria rascunho novo')
refused('caminho com ..', pack({'../x.spr': b'SP'}), 'caminho proibido')
refused('caminho absoluto', pack({'/x.spr': b'SP'}), 'caminho proibido')
refused('letra de disco', pack({'C:/x.spr': b'SP'}), 'caminho proibido')
refused('.spr acima de 100 MB', pack({'sprite/item/g.spr': b'SP' + b'0' * (100 << 20)}), '100,0 MB', 413)
refused('imagem acima de 4 MB', pack({'texture/item/g.bmp': b'BM' + b'0' * (4 << 20)}), 'por imagem', 413)
refused('zip bomba', pack({f'a/{i}.spr': b'\0' * (4 << 20) for i in range(51)}), 'desenho inteiro', 413)
refused('arquivos demais', pack({f'{i}.txt': b'' for i in range(5001)}), 'demais')
liar = bytearray(pack({'x.spr': b'SP' + b'0' * 5000}))
at = liar.rfind(b'PK\x01\x02')
liar[at + 24:at + 28] = (100).to_bytes(4, 'little')
refused('tamanho mentiroso', bytes(liar), 'estragado')
s, r = call('POST', 'pedidos', b'PK\x03\x04' + b'0' * ponte.MAX_ZIP)
check('zip grande demais', s == 413 and '200 MB' in str(r), (s, r))
check('nada ficou na fila', call('GET', 'estado')[1]['na_fila'] == 0)

# fila com o jogo fechado
check('jogo fechado', call('GET', 'estado')[1]['jogo'] == 'fechado')
s, one = new(files={'sprite/악세사리/남/남_x.spr': b'SP1', 'item.json': b'{}', 'x.exe': b'MZ'}, extra=1)
check('entra na fila', s == 200 and one['estado'] == 'na_fila' and 'extra' in one['avisos'][0], one)
again = call('POST', 'pedidos', pack({'sprite/악세사리/남/남_x.spr': b'SP1', 'item.json': b'{}', 'x.exe': b'MZ'}, extra=1))[1]
check('mesmo pacote de novo: o mesmo pedido', again['pedido'] == one['pedido'] and again['repetido'], again)
two = new(nome='Asa 2')[1]
v = call('GET', f"pedidos/{one['pedido']}")[1]
check('mesma chave, pacote novo: troca', v['estado'] == 'cancelado' and v['codigo'] == 'trocado', v)
ponte._queues.clear()
check('a fila sobrevive ao launcher reabrir', call('GET', 'estado')[1]['na_fila'] == 1)

# client sem GM e com GM
box = {}
t = threading.Thread(target=lambda: box.update(r=call('GET', f'espera?cliente={A}&gm=0')))
t.start()
time.sleep(.4)
check('sem GM 99', call('GET', 'estado')[1]['jogo'] == 'sem_gm')
fila().clients.clear()
r = call('GET', f'espera?cliente={B}&gm=1')[1]['pedido']
check('GM recebe o pedido', r['id'] == two['pedido'] and r['nome'] == 'Asa 2' and r['anterior'] is None, r)
check('jogo pronto', call('GET', 'estado')[1]['jogo'] == 'pronto')
pid = r['id']
res = lambda cid, **b: call('POST', f'pedidos/{pid}/resultado', {'cliente': cid, **b})
check('resultado sem pegar', res(B, estado='pronto', rascunho=5)[0] == 409)
check('pega', res(B, estado='criando')[0] == 200)
check('outro client não pega', res(A, estado='criando')[0] == 409)
check('cancelar tarde demais', call('POST', f'pedidos/{pid}/cancelar', b'')[0] == 409)
check('mesma chave durante a criação', new(nome='Asa 3')[0] == 409)
s, z = call('GET', f'pedidos/{pid}/zip')
check('pacote reescrito', zipfile.ZipFile(io.BytesIO(z)).namelist() == ['sprite/item/a.spr'])
res(B, estado='criando', rascunho=2912345, passo='Gravando')
fila().items[pid]['ate'] = 0
r = call('GET', f'espera?cliente={A}&gm=1')[1]['pedido']
check('jogo fechou no meio: volta com o rascunho', r['id'] == pid and r['rascunho'] == 2912345, r)
check('outro client retoma', res(A, estado='criando')[0] == 200)
check('o primeiro perdeu a vez', res(B, estado='pronto', rascunho=1)[0] == 409)
check('servidor caiu: volta para a fila', res(A, estado='na_fila', motivo='caiu')[0] == 200 and call('GET', f'pedidos/{pid}')[1]['estado'] == 'na_fila')
fila().items[pid]['depois'] = 0
res(A, estado='criando')
check('pronto', res(A, estado='pronto', rascunho=2912346, avisos=['a'], icone='ro_2912346_00000000')[0] == 200)
v = call('GET', f'pedidos/{pid}')[1]
check('consulta do resultado', v['estado'] == 'pronto' and v['rascunho'] == 2912346 and v['avisos'] == ['a'], v)
check('o pacote saiu do disco', not list(Path(tmp.name).rglob('*.zip')))
pid = new()[1]['pedido']
r = call('GET', f'espera?cliente={A}&gm=1')[1]['pedido']
check('mesma chave: avisa do rascunho anterior', r['anterior']['rascunho'] == 2912346, r)
res(A, estado='criando')
res(A, estado='recusado', motivo='Já existe', codigo='repetido', rascunho=2912346)
v = call('GET', f'pedidos/{pid}')[1]
check('recusado com motivo', v['estado'] == 'recusado' and v['motivo'] == 'Já existe' and v['rascunho'] == 2912346, v)
pid = new()[1]['pedido']
check('cancelar', call('POST', f'pedidos/{pid}/cancelar', b'')[1]['estado'] == 'cancelado')
pid = new()[1]['pedido']
for _ in range(ponte.TRIES):
    fila().items[pid]['depois'] = 0
    res(A, estado='criando')
    res(A, estado='na_fila', motivo='caiu')
check('desiste depois de tentar', call('GET', f'pedidos/{pid}')[1]['codigo'] == 'interrompido')
ids = [new(chave=f'k{i}') for i in range(ponte.MAX_QUEUE + 1)]
check('fila cheia', ids[-2][0] == 200 and ids[-1][0] == 409, ids[-1])
check('pedido que não existe', call('GET', 'pedidos/' + '0' * 16)[0] == 404 and call('GET', 'pedidos/..')[0] == 404)
# client que fecha a conexão some na hora
fila().clients.clear()
c = http.client.HTTPConnection('127.0.0.1', PORT)
c.request('GET', f'/v1/ponte/espera?cliente={A}&gm=0', headers={'Origin': GAME})
time.sleep(.3)
seen = call('GET', 'estado')[1]['jogo']
c.sock.close()
time.sleep(1.6)
check('janela fechada: jogo fechado', seen == 'sem_gm' and call('GET', 'estado')[1]['jogo'] == 'fechado')
t.join()
check('a espera acaba sozinha', box['r'] == (200, {}), box)
server.shutdown()
tmp.cleanup()
print('\nTudo certo.' if not bad else f'\n{bad} falha(s).')
sys.exit(bool(bad))
