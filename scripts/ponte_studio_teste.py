"""Teste da caixa de saída do Sprite Studio (#1286): launcher/studio.py contra um servidor do Studio de mentira.

    py -3 ragnarokoffline.app/scripts/ponte_studio_teste.py        (de ro-source)

Tudo em 127.0.0.1 e numa pasta temporária: não toca no launcher aberto, nos dados do jogo nem no Studio de verdade.
"""
import hashlib
import io
import json
import sys
import tempfile
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'launcher'))
import itemfiles  # noqa: E402
import ponte  # noqa: E402
import studio  # noqa: E402

CODE = 'codigo-do-teste-1234'
GAME = 'clienteaaaa'
bad = 0


def check(name, ok, extra=''):
    global bad
    bad += not ok
    print(('ok    ' if ok else 'FALHA ') + name, '' if ok else extra)


def pack(**kw):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('pedido.json', json.dumps({'v': 1, 'origem': 'sprite-studio', 'chave': 'item:1', 'tipo': 'costume', 'nome': 'Asa', 'dados': {'l': 2048}, **kw}))
        z.writestr('sprite/item/a.spr', b'SP' + b'0' * 50)
    return out.getvalue()


class Fake:
    """O que o servidor do Studio precisa fazer, no mínimo."""

    def __init__(self):
        self.packs, self.results, self.asked, self.cancel, self.gone = {}, {}, [], set(), set()
        self.sha, self.redirect, self.old, self.again, self.hits = {}, '', False, False, 0

    def offer(self):
        for sid in self.packs:
            if self.again or sid not in self.results:
                return {'pedido': {'id': sid, 'bytes': len(self.packs[sid]), 'sha256': self.sha.get(sid) or hashlib.sha256(self.packs[sid]).hexdigest()}}
        return {}


def serve(fake):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def reply(self, status, body=b'', headers=None):
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(status)
            for k, v in (headers or {}).items():
                self.send_header(k, v)
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def route(self, body=None):
            fake.hits += 1
            url = urlsplit(self.path)
            parts = url.path.split('/')[3:]   # depois de /api/saida/
            if fake.redirect:
                return self.reply(302, headers={'Location': fake.redirect + self.path})
            if fake.old:
                return self.reply(404)
            if self.headers.get('Authorization') != 'Bearer ' + CODE:
                return self.reply(401, {'erro': 'código'})
            if parts == ['espera']:
                fake.asked.append(parse_qs(url.query))
                return self.reply(200, fake.offer())
            if len(parts) == 2 and parts[1] == 'zip' and parts[0] in fake.packs:
                return self.reply(200, fake.packs[parts[0]])
            if len(parts) == 2 and parts[1] == 'resultado' and body is not None and parts[0] in fake.packs and parts[0] not in fake.gone:
                fake.results.setdefault(parts[0], []).append(body)
                return self.reply(200, {'ok': True, 'cancelar': parts[0] in fake.cancel})
            return self.reply(404)

        def do_GET(self):
            self.route()

        def do_POST(self):
            self.route(json.loads(self.rfile.read(int(self.headers['Content-Length']))))

    server = ThreadingHTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_address[1]}'


def failed(fn):
    try:
        fn()
    except studio.Failed as exc:
        return exc
    return None


tmp = tempfile.TemporaryDirectory()
itemfiles.data_dir = lambda: Path(tmp.name)
fake, other = Fake(), Fake()
server, URL = serve(fake)
server2, URL2 = serve(other)
code = [CODE]
fila = lambda: ponte.queue(Path(tmp.name))
last = lambda sid: fake.results[sid][-1]


def new_box():
    b = studio.Outbox()
    b.target = lambda: (URL, code[0])
    return b


box = new_box()

# opções
check('endereço: https, e http só neste PC', [studio.clean_url(u) for u in (
    'ragstudio.control3.com.br/', 'HTTPS://A.com:8443/x', 'http://a.com', 'http://127.0.0.1:4182', 'http://localhost:4182/', 'ftp://a.com', 'https://u@a.com', '')] == [
    'https://ragstudio.control3.com.br', 'https://a.com:8443', '', 'http://127.0.0.1:4182', 'http://localhost:4182', '', '', ''])
check('código: inteiro ou nada', (studio.clean_code('  ' + CODE + ' '), studio.clean_code('curto'), studio.clean_code('com espaço no meio')) == (CODE, '', ''))
check('o endereço do Studio já vem; o código, não', (studio.clean_url(studio.settings.DEFAULTS['studio_url']), studio.settings.DEFAULTS['studio_code']) == ('https://ragstudio.control3.com.br', ''))

# desligado e código errado
code[0] = ''
check('sem código: desligado, nenhum pedido sai', box.fetch_once() is False and box.snapshot()['state'] == 'off' and fake.hits == 0)
code[0] = 'codigo-errado-9999'
exc = failed(box.fetch_once)
box._fail(exc)
check('código errado: avisa e não insiste', exc.status == 401 and box.snapshot()['state'] == 'recusado' and 'código' in box.snapshot()['text'], box.snapshot())
code[0] = CODE

# o caminho feliz
check('nada esperando', box.fetch_once() is False and box.snapshot()['state'] == 'ok' and fake.asked[-1] == {'v': ['1'], 'jogo': ['fechado'], 'aceita': ['item,imagens,monstro,npc,arma,escudo']}, fake.asked)
fake.packs['p1'] = pack()
check('chegou um pacote', box.fetch_once() is True and fila().state()['na_fila'] == 1)
check('o Studio fica sabendo: na fila, jogo fechado', (last('p1')['estado'], last('p1')['jogo'], last('p1')['chave']) == ('na_fila', 'fechado', 'item:1') and 'pedido' not in last('p1'), last('p1'))
n = len(fake.results['p1'])
box.report_once()
check('sem mudança, sem aviso', len(fake.results['p1']) == n)
got = fila().wait(GAME, True, lambda: False)['pedido']
box.report_once()
check('o jogo abriu', last('p1')['jogo'] == 'pronto' and last('p1')['estado'] == 'na_fila', last('p1'))
fila().result(got['id'], {'cliente': GAME, 'estado': 'criando', 'passo': 'Gravando'})
box.report_once()
check('criando', (last('p1')['estado'], last('p1')['passo']) == ('criando', 'Gravando'), last('p1'))
fila().result(got['id'], {'cliente': GAME, 'estado': 'pronto', 'rascunho': 2912345, 'avisos': ['a']})
box.report_once()
check('pronto, com o número do rascunho', (last('p1')['estado'], last('p1')['rascunho'], last('p1')['avisos']) == ('pronto', 2912345, ['a']) and not box.tracked(), last('p1'))
check('terminou: não é oferecido nem avisado de novo', box.fetch_once() is False and last('p1')['estado'] == 'pronto')

# pacotes ruins: o motivo volta para o aparelho
fake.packs['p2'] = b'oi' * 50
box.fetch_once()
check('não é zip', (last('p2')['estado'], last('p2')['codigo']) == ('recusado', 'pacote') and 'não é um .zip' in last('p2')['motivo'] and not box.tracked(), last('p2'))
fake.packs['p3'] = pack(chave='item:3')
fake.sha['p3'] = '0' * 64
box.fetch_once()
check('chegou diferente do que saiu', last('p3')['codigo'] == 'pacote' and 'diferente' in last('p3')['motivo'], last('p3'))
fake.packs['p4'] = pack(chave='item:4', tipo='nave')
box.fetch_once()
check('pedido.json errado', last('p4')['estado'] == 'recusado' and '"tipo"' in last('p4')['motivo'], last('p4'))
check('nenhum deles entrou na fila', fila().state()['na_fila'] == 0)

# cancelar pelo aparelho
fake.packs['p5'] = pack(chave='item:5')
fake.cancel.add('p5')
box.fetch_once()
box.report_once()
check('cancelado pelo aparelho', (last('p5')['estado'], last('p5')['codigo']) == ('cancelado', 'cancelado') and fila().state()['na_fila'] == 0 and not box.tracked(), last('p5'))

# o Studio oferece de novo o que já chegou
fake.packs['p6'] = pack(chave='item:6')
box.fetch_once()
fake.again, n = True, len(fake.results['p6'])
fake.packs = {'p6': fake.packs['p6']}
check('oferecido de novo: não duplica, só avisa de novo', box.fetch_once() is False and fila().state()['na_fila'] == 1 and len(fake.results['p6']) == n + 1)
fake.again = False

# o launcher reabre no meio
box = new_box()
check('reabriu: continua acompanhando', list(box.tracked()) == ['p6'])
got = fila().wait(GAME, True, lambda: False)['pedido']
fila().result(got['id'], {'cliente': GAME, 'estado': 'criando'})
fila().result(got['id'], {'cliente': GAME, 'estado': 'recusado', 'motivo': 'Já existe', 'codigo': 'repetido', 'rascunho': 2912345})
box.report_once()
check('recusado pelo jogo, com o motivo', (last('p6')['estado'], last('p6')['motivo'], last('p6')['codigo']) == ('recusado', 'Já existe', 'repetido') and not box.tracked(), last('p6'))

# o Studio esqueceu o pedido
fake.packs['p7'] = pack(chave='item:7')
fake.gone.add('p7')
box.fetch_once()
check('o Studio não tem mais o pedido: sai da fila daqui', fila().state()['na_fila'] == 0 and not box.tracked())

# sem rede no aviso: guarda e manda depois
fake.packs = {'p8': pack(chave='item:8')}
box.fetch_once()
server.shutdown()
server.server_close()
got = fila().wait(GAME, True, lambda: False)['pedido']
fila().result(got['id'], {'cliente': GAME, 'estado': 'criando'})
fila().result(got['id'], {'cliente': GAME, 'estado': 'pronto', 'rascunho': 2912346})
check('Studio fora do ar: o aviso fica guardado', failed(box.report_once) is not None and list(box.tracked()) == ['p8'])
exc = failed(box.fetch_once)
box._fail(exc)
check('Studio fora do ar: a espera falha sem derrubar', exc.status == 0 and box.snapshot()['state'] == 'erro')

# o código não segue um redirecionamento, e Studio de antes da caixa de saída
server, URL = serve(fake)
fake.redirect = URL2
exc = failed(box.fetch_once)
check('redirecionamento não é seguido', exc is not None and exc.status == 302 and other.hits == 0, (exc, other.hits))
fake.redirect, fake.old = '', True
exc = failed(box.fetch_once)
box._fail(exc)
check('Studio sem a caixa de saída', exc.status == 404 and box.snapshot()['state'] == 'antigo')
fake.old = False
box.report_once()
check('Studio voltou: o aviso guardado chega', last('p8')['estado'] == 'pronto' and last('p8')['rascunho'] == 2912346 and not box.tracked(), last('p8'))

# as duas linhas de trabalho de verdade: resposta vazia na hora não vira laço, e o pacote chega sozinho
import time  # noqa: E402
fake.hits, fake.packs = 0, {}
threading.Thread(target=box.fetch_loop, daemon=True).start()
threading.Thread(target=box.report_loop, daemon=True).start()
time.sleep(2.6)
check('espera vazia: no máximo um pedido por segundo', 2 <= fake.hits <= 4, fake.hits)
fake.packs['p9'] = pack(chave='item:9')
time.sleep(2.2)
check('em andamento: o pacote entra e o Studio é avisado', fila().state()['na_fila'] == 1 and last('p9')['estado'] == 'na_fila')

server.shutdown()
server2.shutdown()
tmp.cleanup()
print('\nTudo certo.' if not bad else f'\n{bad} falha(s).')
sys.exit(bool(bad))
