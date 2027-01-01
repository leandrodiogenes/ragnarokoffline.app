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

# site liberado (#1285): só os da lista do launcher, só as rotas de quem envia
STUDIO = 'https://ragstudio.control3.com.br'
check('lista de sites: só https, só o endereço', configs.parse_sites(
    'ragstudio.control3.com.br/app, HTTPS://A.com:8443/ http://b.com https://c.com:443;ftp://d https://u@e.com') == [STUDIO, 'https://a.com:8443', 'https://c.com'])
check('o Studio já vem na lista', configs.parse_sites(configs.settings.DEFAULTS['ponte_sites']) == [STUDIO])
configs.ponte_sites = lambda: [STUDIO]


def site(method, path, origin=STUDIO, body=None, headers=None, host=None):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=40)
    c.request(method, path, body, {'Origin': origin, **({'Host': host} if host else {}), **(headers or {})})
    r = c.getresponse()
    raw = r.read()
    c.close()
    return r.status, r.headers.get('Access-Control-Allow-Origin'), json.loads(raw) if raw else {}, r.headers


check('site liberado: estado', site('GET', '/v1/ponte/estado')[:2] == (200, STUDIO))
s, cors, _, h = site('OPTIONS', '/v1/ponte/pedidos', headers={
    'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type', 'Access-Control-Request-Private-Network': 'true'})
check('site liberado: OPTIONS do envio', (s, cors, h.get('Access-Control-Allow-Private-Network')) == (204, STUDIO, 'true') and 'content-type' in h['Access-Control-Allow-Headers'], (s, dict(h)))
s, cors, sent, _ = site('POST', '/v1/ponte/pedidos', body=pack(chave='site:1'), headers={'Content-Type': 'application/zip'})
check('site liberado: envio', (s, cors) == (200, STUDIO) and sent.get('estado') == 'na_fila', (s, sent))
pid = sent.get('pedido', 'x')
check('site liberado: consulta', site('GET', f'/v1/ponte/pedidos/{pid}')[2].get('chave') == 'site:1')
closed = [site('GET', f'/v1/ponte/espera?cliente={A}&gm=1'), site('GET', f'/v1/ponte/pedidos/{pid}/zip'),
          site('POST', f'/v1/ponte/pedidos/{pid}/resultado', body=b'{}'),
          site('OPTIONS', f'/v1/ponte/pedidos/{pid}/resultado', headers={'Access-Control-Request-Method': 'POST'}),
          site('GET', '/v1/lista'), site('GET', '/v1/itens/estado'), site('POST', '/v1/itens/limpar', body=b'{}'), site('OPTIONS', '/v1/salvar')]
check('site liberado: rotas do client e o resto da porta fechados', all(r[:2] == (403, None) for r in closed), [r[:2] for r in closed])
check('site liberado: o jogo não foi dado como aberto', call('GET', 'estado')[1]['jogo'] == 'fechado')
check('site liberado: cancelar', site('POST', f'/v1/ponte/pedidos/{pid}/cancelar', body=b'')[2].get('estado') == 'cancelado')
check('outro site', site('GET', '/v1/ponte/estado', origin='https://site.com')[:2] == (403, None))
check('o mesmo site sem https', site('GET', '/v1/ponte/estado', origin=STUDIO.replace('https', 'http'))[:2] == (403, None))
check('site liberado por um domínio apontado para este PC', site('GET', '/v1/ponte/estado', host='site.com')[:2] == (403, None))
configs.ponte_sites = lambda: []
check('lista vazia: nenhum site', site('GET', '/v1/ponte/estado')[:2] == (403, None) and site('OPTIONS', '/v1/ponte/pedidos')[0] == 403)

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
refused('"rascunho" no pedido: o campo é "item" (#1086)', pack(rascunho=2912345), 'use "item"')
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

# monstro (#1090)
MOB = {'monster/Boneco.spr': b'SP' + b'0' * 50, 'monster/Boneco.act': b'AC' + b'0' * 50}
mob = lambda files=None, **kw: pack(files or MOB, tipo='monstro', **{'chave': 'monster:boneco', 'nome': 'Boneco', 'descricao': '', 'dados': {'base': 1002}, **kw})
refused('monstro: nome longo', mob(nome='Dragão do Fogo Eterno São'), 'passa de 23')
refused('monstro: letra proibida', mob(nome='Bon;eco'), 'não pode ter')
refused('monstro: campo de item', mob(dados={'l': 1024}), 'não conhece: l')
refused('monstro: tamanho fora', mob(dados={'tamanho': 1000}), 'dados.tamanho')
refused('monstro: sem o .act', mob({'a.spr': MOB['monster/Boneco.spr']}), '1 .spr e 0 .act')
refused('monstro: dois desenhos', mob({**MOB, 'b.spr': b'SP' + b'1' * 50, 'b.act': b'AC' + b'1' * 50}), '2 .spr')
refused('item com campo de monstro', pack(dados={'base': 1002}), 'não conhece: base')
wav = b'RIFF' + b'0' * 4 + b'WAVE' + b'0' * 60
refused('monstro: som que não é .wav', mob({**MOB, 'wav/a.wav': b'x' * 80}), 'não é um .wav')
refused('monstro: som grande demais', mob({**MOB, 'wav/a.wav': b'RIFF' + b'0' * (5 << 20)}), 'o máximo é 4,0 MB', 413)
refused('monstro: sons demais', mob({**MOB, **{f'wav/{i}.wav': wav for i in range(41)}}), '41 sons')
check('tipos no estado', 'monstro' in call('GET', 'estado')[1]['tipos'])
one = call('POST', 'pedidos', mob({**MOB, 'icone.png': b'x' * 30, 'wav/effect/a.wav': wav}, descricao='oi'))[1]
check('monstro na fila, sem descrição', one['estado'] == 'na_fila' and 'descrição' in one['avisos'][0], one)
check('client de antes não recebe monstro', call('GET', f'espera?cliente={A}&gm=1')[1] == {})
check('client de antes: jogo antigo só para monstro', (call('GET', 'estado?tipo=monstro')[1]['jogo'], call('GET', 'estado')[1]['jogo'], call('GET', f"pedidos/{one['pedido']}")[1]['jogo']) == ('antigo', 'pronto', 'antigo'))
r = call('GET', f'espera?cliente={A}&gm=1&tipos=monstro')[1]['pedido']
check('client novo recebe', r['id'] == one['pedido'] and r['tipo'] == 'monstro' and r['dados'] == {'base': 1002}, r)
check('jogo pronto para monstro', call('GET', 'estado?tipo=monstro')[1]['jogo'] == 'pronto')
check('só o desenho e os sons vão ao jogo', zipfile.ZipFile(io.BytesIO(call('GET', f"pedidos/{r['id']}/zip")[1])).namelist() == [*MOB, 'wav/effect/a.wav'])
for state in ({'estado': 'criando'}, {'estado': 'pronto', 'rascunho': 31240, 'desenho': 'ro_m31240_0a1b2c3d'}):
    call('POST', f"pedidos/{r['id']}/resultado", {'cliente': A, **state})
check('monstro pronto', call('GET', f"pedidos/{r['id']}")[1]['rascunho'] == 31240)
s, r = call('POST', f"pedidos/{r['id']}/cancelar", b'')
check('cancelar tarde fala do editor certo', s == 409 and 'Editor de monstros' in r['erro'], r)
fila().clients.clear()

# NPC (#1232)
npc = lambda files=None, **kw: pack(files or MOB, tipo='npc', **{'chave': 'npc:boneco', 'nome': 'Boneco', 'descricao': '', 'dados': {}, **kw})
refused('npc: letra proibida', npc(nome='Bon:eco'), 'não pode ter')
refused('npc: nome longo', npc(nome='Dragão do Fogo Eterno São'), 'passa de 23')
refused('npc: campo de monstro', npc(dados={'base': 1002}), 'não conhece: base')
refused('npc: sem o .act', npc({'a.spr': MOB['monster/Boneco.spr']}), '1 .spr e 0 .act')
refused('npc: duas imagens', npc({**MOB, 'a.png': b'x' * 30, 'b.png': b'y' * 30}), 'no máximo uma imagem')
refused('npc: cadastro estragado', npc(npc='com espaço'), 'não é o texto')
one = call('POST', 'pedidos', npc({**MOB, 'arte.png': b'x' * 30, 'wav/a.wav': wav}, npc='e=1;n=Boneco'))[1]
check('npc na fila, sem os sons', one['estado'] == 'na_fila' and 'sons' in one['avisos'][0], one)
check('client de antes não recebe npc', call('GET', f'espera?cliente={A}&gm=1&tipos=monstro')[1] == {})
check('client de antes: jogo antigo para npc', call('GET', 'estado?tipo=npc')[1]['jogo'] == 'antigo')
r = call('GET', f'espera?cliente={A}&gm=1&tipos=monstro,npc')[1]['pedido']
check('client novo recebe o npc', r['tipo'] == 'npc' and r['npc'] == 'e=1;n=Boneco', r)
check('só o desenho e a arte vão ao jogo', zipfile.ZipFile(io.BytesIO(call('GET', f"pedidos/{r['id']}/zip")[1])).namelist() == [*MOB, 'arte.png'])
call('POST', f"pedidos/{r['id']}/cancelar")
fila().clients.clear()

# só o ícone e a arte (#1838)
import struct  # noqa: E402
png = lambda w, h: b'\x89PNG\r\n\x1a\n' + struct.pack('>I4sII', 13, b'IHDR', w, h) + b'0' * 30
bmp = lambda w, h: b'BM' + b'0' * 16 + struct.pack('<ii', w, h) + b'0' * 30
PICS = {'icone.png': png(24, 24), 'arte.png': png(75, 100)}
pic = lambda files=None, **kw: pack(files or PICS, **{'tipo': 'etc', 'chave': 'ia:1', 'nome': 'Raydric Ingot', 'descricao': '', 'dados': {}, 'item': 59852, 'imagens': True, **kw})
prog = {'headers': {'X-RO-Ponte': '1'}, 'origin': None}
refused('imagens: sem o número do item', pic(item=None), 'pede "item"')
refused('imagens: valor que não é sim ou não', pic(imagens='sim'), 'true ou false')
refused('imagens: com alvo de monstro', pic(tipo='monstro', item=None, alvo=1002), 'pede "item"')
refused('imagens: falta a arte', pic({'icone.png': png(24, 24)}), 'leva duas')
refused('imagens: tamanho errado', pic({**PICS, 'arte.png': png(384, 512)}), '75x100')
refused('imagens: arquivo que não é imagem', pic({**PICS, 'arte.png': b'x' * 60}), 'leva duas')
check('imagens: o launcher diz que aceita', 'imagens' in call('GET', 'estado')[1]['aceita'])
s, one = call('POST', 'pedidos', pic({**PICS, 'a.spr': b'SP' + b'0' * 50, 'a.act': b'AC' + b'0' * 50}), **prog)
check('imagens: na fila, sem o desenho vestido', s == 200 and '.spr e .act' in one['avisos'][0], one)
check('imagens: client de antes não recebe', call('GET', f'espera?cliente={A}&gm=1&tipos=monstro,npc,item&trocas=arma,escudo')[1] == {})
check('imagens: client de antes, jogo antigo', call('GET', 'estado?tipo=imagens')[1]['jogo'] == 'antigo')
take = lambda: call('GET', f'espera?cliente={A}&gm=1&tipos=monstro,npc,item,imagens')[1]['pedido']
r = take()
check('imagens: client novo recebe; programa do PC grava direto', (r['item'], r['imagens'], r['direto'], r['anterior']) == (59852, True, True, {'icones': []}), r)
check('imagens: só as duas vão ao jogo', zipfile.ZipFile(io.BytesIO(call('GET', f"pedidos/{r['id']}/zip")[1])).namelist() == [*PICS])
fim = lambda pid, **b: [call('POST', f'pedidos/{pid}/resultado', {'cliente': A, **x}) for x in ({'estado': 'criando'}, {'estado': 'pronto', 'rascunho': 59852, **b})]
fim(r['id'], aplicado=True, icone='ro_59852_00000001')
v = call('GET', f"pedidos/{r['id']}")[1]
check('imagens: pronto e aplicado', v['estado'] == 'pronto' and v['aplicado'] is True, v)
check('imagens: não mexe nas chaves dos rascunhos', 'ia:1' not in fila().keys)
ponte._queues.clear()
call('POST', 'pedidos', pic({'i.bmp': bmp(24, 24), 'a.bmp': bmp(75, -100)}, chave='outra', direto=True))
r = take()
check('imagens: lembra o que já pôs, mesmo com o launcher reaberto e outra chave', r['anterior'] == {'icones': ['ro_59852_00000001']}, r)
check('imagens: página não grava direto, nem pedindo', r['direto'] is False, r)
fim(r['id'], aplicado=False, icone='ro_59852_00000002')
check('imagens: a que ficou na ficha não conta', fila().pics == {'59852': ['ro_59852_00000001']}, fila().pics)
ids = [call('POST', 'pedidos', pic(chave=f'ia:{i}', item=59000 + i), **prog)[0] for i in range(ponte.MAX_QUEUE + 5)]
check('imagens: um ofício inteiro cabe na fila', set(ids) == {200}, ids)
check('imagens: não tomam a vaga dos outros pedidos', call('POST', 'pedidos', pack(chave='normal'))[0] == 200)
for x in [x for x in fila().items.values() if x['estado'] == 'na_fila']:
    fila().cancel(x['id'])
fila().clients.clear()

# sons próprios de monstro (#1217)
import base64  # noqa: E402
import os  # noqa: E402
import sons  # noqa: E402
raiz = Path(tmp.name) / 'assets'
itemfiles.roots = lambda: [(raiz, True)]
def itens(path, body):
    c = http.client.HTTPConnection('127.0.0.1', PORT, timeout=40)
    c.request('POST', '/v1/itens/' + path, json.dumps(body), {'Origin': GAME})
    r = c.getresponse()
    out = r.status, json.loads(r.read())
    c.close()
    return out
b64 = lambda b: base64.b64encode(b).decode()
s, r = itens('sons', {'sons': {'a.wav': b64(wav), 'b.wav': b64(wav + b'1'), 'c.wav': b64(wav)}})
nomes = r.get('nomes', {})
check('som ganha nome próprio, e o repetido é um só', s == 200 and nomes['a.wav'] == nomes['c.wav'] != nomes['b.wav'] and len(list((raiz / 'data/wav').glob('*'))) == 2, r)
check('som ruim é recusado', itens('sons', {'sons': {'a.wav': b64(b'x' * 80)}})[0] == 400 and itens('sons', {'sons': {}})[0] == 400)
pasta = raiz / itemfiles._latin(itemfiles.SPRITE_DIRS['monstro'][1])
pasta.mkdir(parents=True)
(pasta / 'ro_m31234_00000000.act').write_bytes(b'AC' + nomes['a.wav'].encode() + b'\0')
itens('limpar', {'monstro': 1, 'manter': ['ro_m31234_00000000']})
check('limpar não mexe em som recém-chegado', len(list((raiz / 'data/wav').glob('*'))) == 2)
for f in Path(tmp.name).rglob('ro_som_*'):
    os.utime(f, (1, 1))
r = itens('limpar', {'monstro': 1, 'manter': ['ro_m31234_00000000']})[1]
check('limpar tira só o som que ninguém cita', r['sons'] == 1 and [f.name for f in (raiz / 'data/wav').glob('*')] == [nomes['a.wav']], r)

# desenho próprio de arma e escudo: um par por classe (#1044)
gear = lambda peca, keys, id=1207: itens('sprite', {'id': id, 'peca': peca, 'blobs': [b64(b'SP' + b'0' * 40), b64(b'AC' + b'0' * 40)], 'arquivos': {k: 0 if k.endswith('.spr') else 1 for k in keys}})
par = lambda *jobs: [f'{j}.{e}' for j in jobs for e in ('spr', 'act')]
s, r = gear('arma', par('m/기사', 'f/기사', 'm/summoner'))
res = r.get('arquivo', '')
onde = lambda *p: raiz.joinpath(*[itemfiles._latin(x) for x in p])
check('arma: um arquivo por classe, com o nome que o client pede', s == 200 and onde('data', 'sprite', '인간족', '기사', f'기사_남_{res}.spr').is_file()
      and onde('data', 'sprite', '인간족', '기사', f'기사_여_{res}.act').is_file() and onde('data', 'sprite', '도람족', 'summoner', f'summoner_남_{res}.spr').is_file(), r)
s, r = gear('escudo', par('m/기사'), 2101)
check('escudo: na pasta dos escudos', s == 200 and onde('data', 'sprite', '방패', '기사', f"기사_남_{r['arquivo']}.act").is_file(), r)
check('arma sem o par é recusada', gear('arma', ['m/기사.spr'])[0] == 400 and gear('arma', par('base'))[0] == 400 and gear('nuvem', par('m/기사'))[0] == 400)
s, r2 = gear('arma', par('m/기사'))
r = itens('limpar', {'id': 1207, 'manter': [r2['arquivo']]})[1]
left = sorted(f.stem.split('_ro_')[1] for f in raiz.rglob('*_ro_1207_*'))
check('limpar tira a versão antiga da arma, também a da classe Doram, e deixa a em uso', r['desenhos'] == 1 and set(left) == {r2['arquivo'][3:]}, (r, left))
check('limpar não mexe no escudo de outro item', len(list(raiz.rglob('*_ro_2101_*'))) == 2)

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
check('o pacote saiu do disco', not list(Path(tmp.name).rglob('fila/*.zip')))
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
