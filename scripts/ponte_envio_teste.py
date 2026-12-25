"""Teste da ponte do jogo para o Sprite Studio (#1299) e do campo `item` da volta (#1086, #1301): launcher/envio.py, ponte.py e as rotas.

    py -3 ragnarokoffline.app/scripts/ponte_envio_teste.py        (de ro-source)

Tudo em 127.0.0.1 e numa pasta temporária: não toca no launcher aberto, nos dados do jogo nem no Studio de verdade.
"""
import hashlib
import io
import json
import sys
import tempfile
import threading
import urllib.error
import urllib.request
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'launcher'))
import configs  # noqa: E402
import envio  # noqa: E402
import itemfiles  # noqa: E402
import ponte  # noqa: E402
import studio  # noqa: E402

sys.stdout.reconfigure(encoding='utf-8')
CODE = 'codigo-do-teste-1234'
GAME, OLD = 'clienteaaaa', 'clientebbbb'
bad = 0


def check(name, ok, extra=''):
    global bad
    bad += not ok
    print(('ok    ' if ok else 'FALHA ') + name, '' if ok else extra)


def refused(fn):
    try:
        fn()
    except (envio.Recusado, ponte.Refused) as exc:
        return exc
    return None


# ------------------------------------------------------------------ o pacote do jogo
def game_pack(item=2208, change=None, drop=(), extra=None, stored=True):
    names = envio.caminhos(item)
    body = {'v': 1, 'origem': 'ragnarok-offline', 'chave': f'jogo:item:{item}', 'tipo': 'armadura', 'item': item, 'rascunho': False, 'nome': 'Ribbon',
            'descricao': 'Uma fita.', 'dados': {'l': 256, 'w': 100}, 'desenho': {'peca': 'cabeca', 'view': 17, 'proprio': False, 'original': '리본'},
            'arquivos': json.loads(json.dumps(names)), 'faltou': [], 'gerado': '2026-12-25T12:00:00Z'}
    if change:
        change(body)
    files = {}
    for s in ('m', 'f'):
        files[names['vestido'][s]['spr']] = b'SP' + s.encode() * 400
        files[names['vestido'][s]['act']] = b'AC' + s.encode() * 400
    files[names['chao']['spr']], files[names['chao']['act']] = b'SP' + b'c' * 90, b'AC' + b'c' * 90
    files[names['icone']], files[names['arte']] = b'BM' + b'i' * 90, b'BM' + b'a' * 90
    files.update(extra or {})
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED) as z:
        z.writestr('jogo.json', json.dumps(body, ensure_ascii=False))
        for name, data in files.items():
            if name not in drop:
                z.writestr(name, data)
    return out.getvalue()


N = envio.caminhos(2208)
manifest, notes, packed = envio.check_envio(game_pack())
check('pacote certo passa, sem avisos', manifest['item'] == 2208 and notes == [], notes)
check('o pacote sai regravado com compressão e com os mesmos arquivos', len(packed) < len(game_pack()) and envio.check_envio(packed)[0] == manifest
      and len(zipfile.ZipFile(io.BytesIO(packed)).namelist()) == 9)
check('arquivo que o jogo.json não cita vira aviso e fica de fora', any('não cita' in n for n in envio.check_envio(game_pack(extra={'lixo.txt': b'x'}))[1])
      and 'lixo.txt' not in zipfile.ZipFile(io.BytesIO(envio.check_envio(game_pack(extra={'lixo.txt': b'x'}))[2])).namelist())


def one_sex(b):
    b['arquivos'] = {**b['arquivos'], 'vestido': {'f': b['arquivos']['vestido']['f']}}
    b['arquivos'].pop('arte')


got = envio.check_envio(game_pack(change=one_sex))
check('um sexo só e sem arte: passa, com aviso', any('feminino' in n for n in got[1]) and any('arte' in n for n in got[1]), got[1])
cases = {
    'não é .zip': b'nada',
    'versão desconhecida': game_pack(change=lambda b: b.update(v=2)),
    'chave que não é a do item': game_pack(change=lambda b: b.update(chave='item:1')),
    'tipo desconhecido': game_pack(change=lambda b: b.update(tipo='monstro')),
    'sem nome': game_pack(change=lambda b: b.update(nome=' ')),
    'rascunho sem ser true/false': game_pack(change=lambda b: b.update(rascunho=1)),
    'dados com campo desconhecido': game_pack(change=lambda b: b.update(dados={'zz': 1})),
    'desenho que não é de cabeça': game_pack(change=lambda b: b['desenho'].update(peca='capa')),
    'arquivo citado que falta': game_pack(drop=(N['vestido']['m']['act'],)),
    'nome de arquivo fora do contrato': game_pack(change=lambda b: b['arquivos'].update(icone='icone.bmp')),
    '.spr que não é .spr': game_pack(extra={N['vestido']['f']['spr']: b'XX' + b'0' * 50}),
    'nenhum desenho vestido': game_pack(change=lambda b: b['arquivos'].update(vestido={})),
}
for name, raw in cases.items():
    check(f'recusa: {name}', refused(lambda: envio.check_envio(raw)) is not None)
big = refused(lambda: envio.check_envio(game_pack(extra={N['vestido']['m']['spr']: b'SP' + b'\0' * (envio.MAX_OPEN + 1)}, stored=False)))
check('recusa: mais de 16 MB aberto (413)', big is not None and big.status == 413, big)


# ------------------------------------------------------------------ um Studio de mentira
class Fake:
    """A caixa de entrada, no mínimo: guarda o pacote e diz onde abrir."""

    def __init__(self):
        self.packs, self.status, self.answer, self.redirect, self.hits, self.asked = {}, 0, None, '', 0, []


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

        def do_GET(self):   # a espera da caixa de saída: só para ver o que o launcher pergunta
            fake.asked.append(parse_qs(urlsplit(self.path).query))
            self.reply(200, {})

        def do_PUT(self):
            fake.hits += 1
            url = urlsplit(self.path)
            raw = self.rfile.read(int(self.headers['Content-Length']))
            parts = url.path.split('/')
            if fake.redirect:
                return self.reply(302, headers={'Location': fake.redirect + self.path})
            if self.headers.get('Authorization') != 'Bearer ' + CODE:
                return self.reply(401, {'erro': 'código'})
            if fake.status:
                return self.reply(fake.status, {'erro': 'Falta o desenho.'} if fake.status == 400 else b'<html>erro</html>')
            if parts[:3] != ['', 'api', 'entrada'] or len(parts) != 4:
                return self.reply(404)
            args = parse_qs(url.query)
            if args.get('v') != ['1'] or args.get('sha256') != [hashlib.sha256(raw).hexdigest()] or self.headers.get('Content-Type') != 'application/zip':
                return self.reply(400, {'erro': 'Pedido fora do contrato.'})
            if fake.packs.get(parts[3], raw) != raw:
                return self.reply(409)
            fake.packs[parts[3]] = raw
            return self.reply(200, fake.answer if fake.answer is not None else {'ok': True, 'id': parts[3], 'abrir': f'/ui/editor/?jogo={parts[3]}'})

    server = ThreadingHTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_address[1]}'


tmp = tempfile.TemporaryDirectory()
itemfiles.data_dir = lambda: Path(tmp.name)
fake, other = Fake(), Fake()
server, URL = serve(fake)
server2, URL2 = serve(other)
code, opened = [CODE], []
sender = envio.sender()
sender.target = lambda: (URL, code[0])
sender.launch = opened.append

# ------------------------------------------------------------------ entregar
check('estado: ligado, com o endereço', sender.state()['studio'] == 'ligado' and sender.state()['endereco'] == URL)
sent = sender.send(game_pack())
eid = sent['envio']
check('chegou: o Studio guardou o pacote regravado e o jogo recebe o recibo',
      sent['ok'] and sent['abrir'] is True and sent['nome'] == 'Ribbon' and sent['item'] == 2208 and fake.packs.get(eid) == packed, sent)
check('o que o Studio guardou passa na conferência', envio.check_envio(fake.packs[eid])[0]['chave'] == 'jogo:item:2208')
sender.open(eid)
check('Abrir no Studio: o endereço do Studio mais o caminho devolvido', opened == [f'{URL}/ui/editor/?jogo={eid}'], opened)
check('envio desconhecido não abre nada', refused(lambda: sender.open('0' * 16)) is not None and refused(lambda: sender.open('../x')) is not None and len(opened) == 1)
for path in ('https://outro.site/x', '//outro.site/x', 'ui/editor', '/a\\b', 5, None):
    fake.answer = {'ok': True, 'id': 'x', 'abrir': path}
    got = sender.send(game_pack())
    if got['abrir'] or refused(lambda: sender.open(got['envio'])) is None:
        check(f'endereço de fora é ignorado: {path!r}', False, got)
        break
else:
    check('endereço de outro site (ou sem a barra) é ignorado: o envio vale, sem botão de abrir', len(opened) == 1)
fake.answer = {'feito': 1}
check('resposta fora do combinado: o jogo ouve que pode não ter chegado', 'combinado' in str(refused(lambda: sender.send(game_pack()))))
fake.answer = None
for status, word in ((400, 'Falta o desenho.'), (404, 'ainda não recebe'), (409, 'Tente de novo'), (413, 'grande demais'), (500, 'erro 500')):
    fake.status = status
    exc = refused(lambda: sender.send(game_pack()))
    check(f'o Studio responde {status}: motivo em português', exc is not None and word in str(exc) and exc.status == 502, exc)
fake.status = 0
code[0] = 'codigo-errado-9999'
check('código errado (401): manda conferir no launcher', 'não aceitou o código' in str(refused(lambda: sender.send(game_pack()))))
sender.fetching = lambda: True
check('401 com a caixa de saída funcionando: o código está certo, é o Studio que ainda não recebe', 'ainda não recebe' in str(refused(lambda: sender.send(game_pack()))))
sender.fetching = lambda: False
code[0] = ''
hits = fake.hits
exc = refused(lambda: sender.send(game_pack()))
check('sem código: nada sai, e o motivo diz onde ligar', exc is not None and exc.status == 409 and 'Configurações' in str(exc) and fake.hits == hits and sender.state()['studio'] == 'sem_codigo', exc)
code[0] = CODE
hits = fake.hits
check('pacote errado nem sai do PC', refused(lambda: sender.send(cases['arquivo citado que falta'])) is not None and fake.hits == hits)
fake.redirect = URL2
check('redirecionamento não é seguido: o código não vai para outro endereço', refused(lambda: sender.send(game_pack())) is not None and other.hits == 0)
fake.redirect = ''
sender.target = lambda: ('http://127.0.0.1:9', CODE)
check('Studio fora do ar: "Sem contato"', 'Sem contato' in str(refused(lambda: sender.send(game_pack()))))
sender.target = lambda: (URL, code[0])


# ------------------------------------------------------------------ as rotas: só a página do jogo
web = configs._Server(('127.0.0.1', 0), configs.Handler)
threading.Thread(target=web.serve_forever, daemon=True).start()
PORT = web.server_address[1]


def call(path, body=None, headers=None):
    request = urllib.request.Request(f'http://127.0.0.1:{PORT}{path}', data=body, method='GET' if body is None else 'POST', headers=headers or {})
    try:
        with urllib.request.urlopen(request, timeout=10) as r:
            return r.status, json.loads(r.read() or b'{}')
    except urllib.error.HTTPError as exc:
        return exc.code, json.loads(exc.read() or b'{}')


JOGO = {'Origin': 'http://127.0.0.1:3338'}
check('rota: o jogo pergunta o estado', call('/v1/ponte/envios/estado', headers=JOGO) == (200, sender.state()))
status, got = call('/v1/ponte/envios', game_pack(), JOGO)
check('rota: o jogo manda e recebe o recibo', status == 200 and got.get('abrir') is True and got['envio'] in fake.packs, got)
check('rota: abrir', call(f"/v1/ponte/envios/{got['envio']}/abrir", b'', JOGO)[0] == 200 and opened[-1].endswith(got['envio']))
check('rota: pacote errado volta com o motivo', call('/v1/ponte/envios', b'nada', JOGO) == (400, {'erro': 'O arquivo não é um .zip.'}))
hits = fake.hits
for name, head in (('site liberado', {'Origin': 'https://ragstudio.control3.com.br'}), ('programa deste PC', {'X-RO-Ponte': '1'}), ('página de fora', {'Origin': 'https://mal.example'})):
    check(f'rota: {name} não manda nem pergunta',
          call('/v1/ponte/envios', game_pack(), head)[0] == 403 and call('/v1/ponte/envios/estado', headers=head)[0] == 403)
check('rota: nenhum deles chegou ao Studio', fake.hits == hits)
check('rota: o site liberado continua com as rotas de quem envia', call('/v1/ponte/estado', headers={'Origin': 'https://ragstudio.control3.com.br'})[0] == 200)


# ------------------------------------------------------------------ a volta: `item` no pedido.json
def back_pack(**kw):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('pedido.json', json.dumps({'v': 1, 'origem': 'sprite-studio', 'chave': 'jogo:item:2208', 'tipo': 'armadura', 'nome': 'Ribbon', **kw}))
        z.writestr('sprite/a/남_item_2208.spr', b'SP' + b'0' * 50)
        z.writestr('sprite/a/남_item_2208.act', b'AC' + b'0' * 50)
    return out.getvalue()


ask = lambda **kw: ponte.check_request(json.dumps({'v': 1, 'chave': 'k', 'tipo': 'costume', 'nome': 'Asa', **kw}).encode())
check('item: aceito e guardado no pedido', ask(item=2912345)[0].get('item') == 2912345 and ask()[0].get('item') is None)
got = ask(item=5, dados={'l': 2048}, descricao='x')
check('item: dados e descrição ficam de fora, com aviso', got[0]['dados'] == {} and got[0]['descricao'] == '' and any('só o desenho' in n for n in got[1]), got)
check('item: número inválido é recusado', all(refused(lambda v=v: ask(item=v)) for v in (0, -1, 'a', True, 10 ** 9, 1.5)))
check('item: não vale para monstro nem NPC', refused(lambda: ask(tipo='monstro', item=5)) is not None and refused(lambda: ask(tipo='npc', item=5)) is not None)
check('"rascunho" continua recusado, e a recusa manda usar "item"', '"item"' in str(refused(lambda: ask(rascunho=5))))

ponte.HOLD = 0.3
q = ponte.queue(Path(tmp.name))
never = lambda: False
check('estado: o launcher diz que aceita item', q.state()['aceita'] == ['item'])
pid = q.add(back_pack(item=2208))['pedido']
check('client de antes (sem tipos=item) não recebe o pedido, e o jogo aparece como antigo',
      q.wait(OLD, True, never, 'monstro,npc') == {} and q.view(pid)['jogo'] == 'antigo' and q.state('item')['jogo'] == 'antigo' and q.state()['jogo'] == 'pronto')
got = q.wait(GAME, True, never, 'monstro,npc,item')
check('client que sabe trocar recebe, com o número do item', got.get('pedido', {}).get('id') == pid and got['pedido']['item'] == 2208, got)
q.result(pid, {'cliente': GAME, 'estado': 'criando'})
q.result(pid, {'cliente': GAME, 'estado': 'pronto', 'rascunho': 2208, 'aplicado': False, 'avisos': ['Falta salvar.']})
view = q.view(pid)
check('item que já existe: pronto, aplicado false, e a lista de chaves não muda',
      view['estado'] == 'pronto' and view['rascunho'] == 2208 and view['aplicado'] is False and 'jogo:item:2208' not in q.keys, view)
pid = q.add(back_pack(item=2912345, chave='studio:asa'))['pedido']
q.wait(GAME, True, never, 'item')
q.result(pid, {'cliente': GAME, 'estado': 'criando'})
q.result(pid, {'cliente': GAME, 'estado': 'pronto', 'rascunho': 2912345, 'aplicado': True, 'desenho': 'ro_2912345_abc'})
view = q.view(pid)
check('rascunho: pronto, aplicado true, e a chave guarda o desenho novo',
      view['aplicado'] is True and q.keys['studio:asa'] == {'rascunho': 2912345, 'nome': 'Ribbon', 'icone': '', 'desenho': 'ro_2912345_abc'}, (view, q.keys))
pid = q.add(back_pack(chave='studio:novo'))['pedido']
check('pedido sem item continua indo para qualquer client', q.wait(OLD, True, never, '').get('pedido', {}).get('id') == pid)
q.cancel(pid)

box = studio.Outbox()
box.target = lambda: (URL, CODE)
box.fetch_once()
check('caixa de saída: a espera diz ao Studio aceita=item', fake.asked and fake.asked[-1].get('aceita') == ['item'], fake.asked)

for s in (server, server2, web):
    s.shutdown()
print('\nTUDO CERTO' if not bad else f'\n{bad} FALHA(S)')
sys.exit(1 if bad else 0)
