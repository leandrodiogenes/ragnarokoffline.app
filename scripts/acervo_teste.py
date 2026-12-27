"""Teste do acervo do Studio (#1462): launcher/acervo.py, acervo_jogo.py e grf.py contra um jogo e um Studio de mentira.

    py -3 ragnarokoffline.app/scripts/acervo_teste.py        (de ro-source)

Tudo em 127.0.0.1 e numa pasta temporária: não toca no launcher aberto, nos dados do jogo nem no Studio de verdade. O Studio de mentira segue
ragnarok-sprite-studio/docs/acervo.md; contra o servidor deles, em versão descartável, o teste é à mão (ver o backlog #1462).
"""
import gzip
import hashlib
import io
import json
import socket
import struct
import sys
import tempfile
import threading
import zipfile
import zlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'launcher'))
import acervo  # noqa: E402
import acervo_jogo as J  # noqa: E402
import envio  # noqa: E402
import grf  # noqa: E402

sys.stdout.reconfigure(encoding='utf-8')
CODE = 'codigo-do-teste-1234'
bad = 0


def check(name, ok, extra=''):
    global bad
    bad += not ok
    print(('ok    ' if ok else 'FALHA ') + name, '' if ok else extra)


# ------------------------------------------------------------------ o GRF
def make_grf(path: Path, files: dict, header_only=()):
    """Um GRF 0x200 pequeno. `header_only`: nomes protegidos só no começo (a cifra de uma rodada é o próprio inverso)."""
    body, table = b'', b''
    for name, data in files.items():
        packed = zlib.compress(data)
        raw = packed + b'\0' * (-len(packed) % 8)
        flags = 1
        if name in header_only:
            raw, flags = grf.decode(raw, 4, len(packed)), 5
        table += name.replace('/', '\\').encode('cp949') + b'\0' + struct.pack('<IIIBI', len(packed), len(raw), len(data), flags, len(body))
        body += raw
    packed = zlib.compress(table)
    path.write_bytes(b'Master of Magic\0' + b'\0' * 14 + struct.pack('<IIII', len(body), 0, len(files) + 7, 0x200) + body + struct.pack('<II', len(packed), len(table)) + packed)


def art(tag: str) -> tuple[bytes, bytes]:
    return b'SP' + tag.encode() * 40, b'AC' + tag.encode() * 40


# ------------------------------------------------------------------ o Studio
class Studio(BaseHTTPRequestHandler):
    listas, packs, refuse, log, tipos = {}, {}, set(), [], ['cabeca', 'capa', 'arma', 'escudo', 'monstro', 'npc']
    limites = {'fio': 8388608, 'aberto': 41943040, 'arquivos': 800, 'itens': 6000, 'versoes': 60}
    fail, ask, busy, overlap, after = [], 3000, 0, False, None
    protocol_version = 'HTTP/1.1'
    links, cut = [], []   # ligações abertas; `cut` = o que fazer com os próximos pacotes: 'corpo', 'resposta', 'depois', 'morre'

    def setup(self):
        super().setup()
        type(self).links.append(self.connection)

    def drop(self):
        self.close_connection = True
        self.connection.shutdown(socket.SHUT_RDWR)

    def log_message(self, *_):
        pass

    def answer(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    @classmethod
    def missing(cls, tipo):
        first, rest = [], []
        for item in cls.listas[tipo]['itens']:
            yours = item['criado'] or any(not v['original'] for v in item['versoes'])
            for v in item['versoes']:
                if v['h'] not in cls.packs and v['h'] not in cls.refuse and 'pulado' not in v and v['h'] not in first + rest:
                    (first if yours else rest).append(v['h'])
        return first + rest

    def handle_any(self):
        cls = type(self)
        cls.busy += 1
        cls.overlap |= cls.busy > 1
        try:
            cut = cls.cut.pop(0) if cls.cut and '/pacote/' in self.path else ''
            if cut in ('corpo', 'morre'):   # a ligação cai com o pacote pela metade
                self.rfile.read(int(self.headers['Content-Length']) // 2)
                if cut == 'morre':
                    threading.Thread(target=cls.die, daemon=True).start()
                return self.drop()
            raw = self.rfile.read(int(self.headers.get('Content-Length') or 0))
            url = urlsplit(self.path)
            cls.log.append((self.command, url.path.rsplit('acervo', 1)[-1]))
            if self.headers.get('Authorization') != 'Bearer ' + CODE:
                return self.answer(401, {'ok': False, 'erro': 'código'})
            if cls.fail:
                return self.answer(cls.fail.pop(0), {'ok': False, 'erro': 'de propósito'})
            if self.command == 'GET':
                return self.answer(200, {'v': 1, 'tipos': cls.tipos, 'limites': cls.limites, 'listas': {t: {'marca': b['marca'], 'faltam': len(cls.missing(t))} for t, b in cls.listas.items()}})
            if self.command == 'POST':
                return self.answer(200, {'ok': True})
            parts = url.path.split('/')
            if parts[-2] == 'lista':
                body = json.loads(gzip.decompress(raw) if self.headers.get('Content-Encoding') == 'gzip' else raw)
                for item in body['itens']:
                    if item['uso'] not in {v['h'] for v in item['versoes']} or len({v['h'] for v in item['versoes']}) != len(item['versoes']):
                        return self.answer(400, {'ok': False, 'erro': f'item {item["id"]} errado'})
                cls.listas[parts[-1]] = body
                left = cls.missing(parts[-1])
                return self.answer(200, {'ok': True, 'faltam': left[:cls.ask], 'restam': max(0, len(left) - cls.ask)})
            h = parts[-1]
            if hashlib.sha256(raw).hexdigest() != parse_qs(url.query)['sha256'][0]:
                return self.answer(409, {'ok': False, 'erro': 'sha256'})
            z = zipfile.ZipFile(io.BytesIO(raw))
            if json.loads(z.read('jogo.json'))['nome'] == 'Estragado':
                cls.refuse.add(h)
                return self.answer(400, {'ok': False, 'erro': 'não abre'})
            cls.packs[h] = raw
            if cls.after:   # antes da resposta: o launcher já manda o seguinte assim que ela chega
                cls.after(h)
            if cut == 'resposta':   # guardou, mas a resposta não chega inteira
                self.wfile.write(b'HTTP/1.1 200 OK\r\nContent-Length: 90\r\n\r\n{"ok"')
                return self.drop()
            self.answer(200, {'ok': True})
            if cut == 'depois':   # responde certo e fecha calado, como o nginx com uma ligação parada
                self.drop()
        finally:
            cls.busy -= 1

    do_GET = do_PUT = do_POST = handle_any


# ------------------------------------------------------------------ o jogo
HATS, ROBES, SHIELDS, PEOPLE = '악세사리', '로브', '방패', '인간족'
tmp = tempfile.TemporaryDirectory()
base = Path(tmp.name)
data, project, home = base / 'dados', base / 'projeto', base / 'casa'
(data / 'state/asset-config').mkdir(parents=True)
(data / 'state/assets').mkdir(parents=True)
(data / 'state/assets/Config.local.js').write_text('x', encoding='utf-8')
files = {}
for name, tag in (('poring', 'P'), ('drops', 'D'), ('estragado', 'E')):
    files[f'data/sprite/몬스터/{name}.spr'], files[f'data/sprite/몬스터/{name}.act'] = art(tag)
files['data/sprite/npc/1_f_maria.spr'], files['data/sprite/npc/1_f_maria.act'] = art('M')
for sex in '남여':
    files[f'data/sprite/{HATS}/{sex}/{sex}_리본.spr'], files[f'data/sprite/{HATS}/{sex}/{sex}_리본.act'] = art('R' + ('m' if sex == '남' else 'f'))
    files[f'data/sprite/{ROBES}/asa/{sex}/기사_{sex}.act'] = art('A')[1]
    files[f'data/sprite/{PEOPLE}/기사/기사_{sex}_단검.spr'], files[f'data/sprite/{PEOPLE}/기사/기사_{sex}_단검.act'] = art('G')
    files[f'data/sprite/{PEOPLE}/기사/기사_{sex}_단검_검광.spr'], files[f'data/sprite/{PEOPLE}/기사/기사_{sex}_단검_검광.act'] = art('luz')
    files[f'data/sprite/{SHIELDS}/기사/기사_{sex}_가드.spr'], files[f'data/sprite/{SHIELDS}/기사/기사_{sex}_가드.act'] = art('S')
files[f'data/sprite/{ROBES}/asa/asa.spr'] = art('A')[0]
files['data/texture/유저인터페이스/item/리본.bmp'] = b'BM' + b'i' * 60
make_grf(base / 'data.grf', files, header_only={'data/sprite/몬스터/drops.spr', 'data/sprite/npc/1_f_maria.act'})
(data / 'state/asset-config/DATA.INI').write_text(f'[Data]\n0={base / "data.grf"}\n', encoding='utf-8')

g = grf.Grf(base / 'data.grf')
check('GRF: lê todos, inclusive os protegidos no começo', all(g.read(g.files[n]) == d for n, d in files.items()))
check('GRF: o protegido está mesmo diferente no arquivo', g.packed(g.files['data/sprite/몬스터/drops.spr'])[:2] != b'\x78\x9c')
g.close()

TABLES = {'v': 1, 'mob': {'1002': ['Poring', 'poring'], '1113': ['Drops', 'drops'], '1062': ['Santa Poring', 'poring'], '1500': ['Estragado', 'estragado'], '1600': ['Sem arquivo', 'nada']},
          'npc': {'72': '1_f_maria'}, 'hom': {}, 'hat': {'17': '_리본'}, 'robe': {'3': 'asa'}, 'arma': {'1': '_단검'}, 'tipo': {},
          'item': {'2208': ['Ribbon', 'h', 17, 17, '리본', 'armadura', 256, 'Uma fita.'], '5000': ['Ribbon gêmeo', 'h', 17, 17, '리본', 'costume', 1024, ''], '5001': ['Ribbon sem ícone', 'h', 17, 17, 'nada', 'armadura', 256, ''],
                   '2589': ['Asa', 'r', 3, 3, '', 'armadura', 4, ''], '1201': ['Knife', 'a', 0, 1, '', 'arma', 2, ''], '1202': ['Knife [4]', 'a', 0, 1, '', 'arma', 2, ''], '2101': ['Guard', 'e', 1, 1, '', 'armadura', 32, '']}}


def own(owner: str, res: str, tag: str, folder='몬스터') -> None:
    d = data / 'state/item-editor' / owner
    d.mkdir(parents=True, exist_ok=True)
    spr, act = art(tag)
    with zipfile.ZipFile(d / f'sprite-{res}.zip', 'w') as z:
        z.writestr(f'data/sprite/{folder}/{res}.spr', spr)
        z.writestr(f'data/sprite/{folder}/{res}.act', act)


BANK = {**{k: [] for k in J.SQL}, 'marca': 'b0'}
CHIFRES, MAIOR = 'ro_m1002_aaaaaaaa', 'ro_m1002_bbbbbbbb'
own('m1002', CHIFRES, 'C')
own('m1002', MAIOR, 'CC')
own('npc-desenhos', 'ro_n_cccccccc', 'N', 'npc')
own('npc-desenhos', 'ro_n_dddddddd', 'NN', 'npc')


def run(url: str, bank=None, code=CODE) -> tuple[acervo.Trabalho, list]:
    Studio.log.clear()
    job = acervo.Trabalho(home, data, project, url, code, lambda: json.loads(json.dumps(bank)) if bank else None, None, sleep=lambda s: None)
    job.run()
    return job, [(m, p.split('/')[1] if '/' in p else '') for m, p in Studio.log]


acervo.fontes = lambda d, p: 'fixo'   # as tabelas de verdade precisam do projeto inteiro: aqui já vêm prontas
home.mkdir()
acervo._write(home / 'tabelas.json', {**TABLES, 'fontes': 'fixo'})
server = ThreadingHTTPServer(('127.0.0.1', 0), Studio)
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{server.server_address[1]}'
item = lambda tipo, i: next((x for x in Studio.listas[tipo]['itens'] if x['id'] == i), None)
names = lambda x: [(v['nome'], v['original']) for v in x['versoes']]
sent = lambda log: sum(p == 'pacote' for _, p in log)

job, log = run(url)
check('sem banco nunca lido: espera o servidor do jogo, sem mandar nada', job.state['fase'] == 'banco' and not Studio.listas, job.state)

# ---- primeira carga, interrompida
Studio.after = lambda h: Studio.fail.extend([503] * 5) if len(Studio.packs) == 3 else None
job, log = run(url, BANK)
check('primeira carga interrompida: guarda o que foi e diz que espera', job.state['fase'] == 'erro' and len(Studio.packs) == 3 and job.state['esperando'] > 0, (job.state, len(Studio.packs)))
Studio.after = None
first = set(Studio.packs)
job, log = run(url, BANK)
check('continua de onde parou', job.state['fase'] == 'ok' and first < set(Studio.packs) and sent(log) == len(Studio.packs) - 3, (job.state, sent(log), len(Studio.packs)))
check('um pedido por vez', not Studio.overlap)
check('tudo em dia: nada falta em tipo nenhum', all(not Studio.missing(t) for t in Studio.listas) and all(t['falta'] == 0 for t in job.state['tipos'].values()), job.state)
check('desenho que o Studio não abre: 400 não vira erro nem se repete', len(Studio.refuse) == 1 and job.state['recusados'] == 1)
check('monstros com o mesmo desenho dividem o pacote', item('monstro', '1002')['uso'] == item('monstro', '1062')['uso'] and item('monstro', '1002')['uso'] != item('monstro', '1113')['uso'])
check('monstro sem arquivo não vem', item('monstro', '1600') is None)
check('NPC do jogo pelo nome do desenho', names(item('npc', '1_f_maria')) == [('1_f_maria', True)])
check('mesmo chapéu e mesmo ícone: um pacote; ícone diferente: outro', item('cabeca', '2208')['uso'] == item('cabeca', '5000')['uso'] != item('cabeca', '5001')['uso'])
check('armas do mesmo tipo dividem o genérico', item('arma', '1201')['uso'] == item('arma', '1202')['uso'])

# ---- os pacotes
for tipo, i in (('monstro', '1113'), ('cabeca', '2208'), ('capa', '2589'), ('arma', '1201'), ('escudo', '2101')):
    raw = Studio.packs[item(tipo, i)['uso']]
    try:
        manifest = envio.check_envio(raw)[0]
        check(f'pacote de {tipo}: passa na conferência da ponte', manifest['acervo'] is True and manifest['desenho']['peca'] == tipo, manifest)
    except envio.Recusado as exc:
        check(f'pacote de {tipo}: passa na conferência da ponte', False, exc)
manifest = envio.check_envio(Studio.packs[item('npc', '1_f_maria')['uso']])[0]
check('NPC do próprio jogo: sem alvo, com acervo', 'alvo' not in manifest and manifest['chave'] == 'jogo:npc-sprite:1_f_maria', manifest)
z = zipfile.ZipFile(io.BytesIO(Studio.packs[item('arma', '1201')['uso']]))
manifest = json.loads(z.read('jogo.json'))
check('arma: classes com o sexo, arquivo igual uma vez só, sem o rastro do golpe', set(manifest['arquivos']['classes']) == {'기사_남', '기사_여'} and len(z.namelist()) == 3 and manifest['desenho']['generico'] is True, (manifest, z.namelist()))
manifest = json.loads(zipfile.ZipFile(io.BytesIO(Studio.packs[item('capa', '2589')['uso']])).read('jogo.json'))
check('capa: classe sem .spr usa o da pasta', manifest['arquivos']['classes']['기사_남']['spr'] == manifest['arquivos']['classes']['기사_여']['spr'], manifest)

# ---- nada mudou
job, log = run(url, BANK)
check('segunda conferência sem mudança: só pergunta e avisa', log == [('GET', ''), ('POST', 'conferido')], log)
job, log = run(url)
check('com o jogo desligado vale a última leitura', log == [('GET', ''), ('POST', 'conferido')] and job.state['fase'] == 'ok', log)

# ---- criar uma versão, reverter, voltar ao original
at = lambda n: f'2026-12-27 10:0{n}:00'
one = {**BANK, 'marca': 'b1', 'mob': [['1002', f's={CHIFRES}']], 'mob_hist': [['1002', '', f's={CHIFRES}', at(1)]]}
job, log = run(url, one)
check('versão nova: uma lista e um pacote', log == [('GET', ''), ('PUT', 'lista'), ('PUT', 'pacote')] and job.state['seus'] == {'total': 1, 'falta': 0}, (log, job.state))
poring = item('monstro', '1002')
check('versão nova em uso, a original por último', names(poring) == [(CHIFRES, False), ('poring', True)] and poring['uso'] == poring['versoes'][0]['h'] and poring['versoes'][0]['em'] == '2026-12-27T10:01:00Z', poring)
two = {**one, 'marca': 'b2', 'mob': [['1002', f's={MAIOR}']], 'mob_hist': one['mob_hist'] + [['1002', f's={CHIFRES}', f's={MAIOR}', at(2)]]}
job, log = run(url, two)
check('segunda versão: só ela é enviada', sent(log) == 1 and [n for n, _ in names(item('monstro', '1002'))] == [MAIOR, CHIFRES, 'poring'])
three = {**two, 'marca': 'b3', 'mob': [['1002', f's={CHIFRES}']], 'mob_hist': two['mob_hist'] + [['1002', f's={MAIOR}', f's={CHIFRES}', at(3)]]}
job, log = run(url, three)
poring = item('monstro', '1002')
check('reverter: só a marca de uso muda, nada é enviado', log == [('GET', ''), ('PUT', 'lista')] and poring['uso'] == next(v['h'] for v in poring['versoes'] if v['nome'] == CHIFRES) and len(poring['versoes']) == 3, (log, poring))
four = {**three, 'marca': 'b4', 'mob': [], 'mob_hist': three['mob_hist'] + [['1002', f's={CHIFRES}', '', at(4)]]}
job, log = run(url, four)
check('voltar ao original: nada é enviado', log == [('GET', ''), ('PUT', 'lista')] and item('monstro', '1002')['uso'] == item('monstro', '1002')['versoes'][-1]['h'])
job, log = run(url, {**BANK, 'marca': 'b5'})
check('histórico limpo: as versões saem da lista', names(item('monstro', '1002')) == [('poring', True)] and not sent(log))

# ---- NPCs do usuário
npc = lambda s, a='': ['17', 'n=Mestre%20Ferreiro', f';s={s}', f';a={a}' if a else 'NULL', at(1)]
sprites = [['19123', 'ro_n_cccccccc', 'Meu%20NPC', at(1)], ['19124', 'ro_n_dddddddd', 'Outro', at(1)]]
job, log = run(url, {**BANK, 'marca': 'b6', 'npc': [npc(19123)], 'npc_sprite': sprites, 'npc_hist': [['17', ';s=72', 'NULL', ';s=19123', 'NULL', at(2)]]})
check('NPC dele: n<número>, com o desenho do jogo que usou antes', item('npc', 'n17')['nome'] == 'Mestre Ferreiro' and names(item('npc', 'n17')) == [('ro_n_cccccccc', False), ('1_f_maria', False)], item('npc', 'n17'))
check('desenho dele sem NPC: d<número>', item('npc', 'd19124')['nome'] == 'Outro' and item('npc', 'd19123') is None and sent(log) == 2, log)
manifest = envio.check_envio(Studio.packs[item('npc', 'n17')['uso']])[0]
check('NPC dele leva o alvo', manifest['alvo'] == 17 and manifest['chave'] == 'jogo:npc:17')
job, log = run(url, {**BANK, 'marca': 'b7', 'npc': [npc(4021, '0.12')], 'npc_sprite': sprites, 'npc_hist': [['17', ';s=19123', 'NULL', ';s=4021', ';a=0.12', at(3)]]})
check('NPC com aparência de personagem sai; o desenho dele continua', item('npc', 'n17') is None and item('npc', 'd19123') is not None and not sent(log))

# ---- itens
fresh = {**BANK, 'marca': 'b8', 'item': [['2208', '', '%EB%82%98', '', '', at(1)]], 'item_hist': [['2208', '', '', '', at(1)]]}
job, log = run(url, fresh)
check('trocar só o ícone não vira versão', names(item('cabeca', '2208')) == [('리본', True)], item('cabeca', '2208'))

# ---- monstro criado
made = {**BANK, 'marca': 'b9', 'mob_novo': [['31234', '3', '1113', at(1)], ['31235', '1', '0', at(1)]], 'mob': [['31234', 'n=Meu%20Drops;z=150']]}
job, log = run(url, made)
x = item('monstro', '31234')
check('monstro criado sem desenho próprio usa o da base', x['nome'] == 'Meu Drops' and x['criado'] and x['rascunho'] and x['uso'] == item('monstro', '1113')['uso'] and item('monstro', '31235')['uso'] == item('monstro', '1002')['uso'] and not sent(log), x)

# ---- limites, fila longa, mudança no meio, código errado, Studio antigo
Studio.packs.clear(), Studio.listas.clear(), Studio.refuse.clear()
Studio.ask = 2
job, log = run(url, BANK)
check('lista que vem aos pedaços (restam)', job.state['fase'] == 'ok' and all(not Studio.missing(t) for t in Studio.listas))
Studio.ask = 3000
Studio.packs.clear(), Studio.listas.clear()
Studio.limites = {**Studio.limites, 'arquivos': 4}
job, log = run(url, BANK)
skipped = [v for v in item('cabeca', '2208')['versoes'] if 'pulado' in v]
check('acima do limite: marcado como pulado, com o motivo, e sem insistir', job.state['fase'] == 'ok' and len(skipped) == 1 and 'arquivos' in skipped[0]['pulado'] and skipped[0]['h'] not in Studio.packs, (job.state, skipped))
job, log = run(url, BANK)
check('...e a conferência seguinte não manda nada', log == [('GET', ''), ('POST', 'conferido')], log)
Studio.limites = {**Studio.limites, 'arquivos': 800}
job, log = run(url, BANK)
check('o limite subiu: agora vai', skipped[0]['h'] in Studio.packs)

Studio.packs.clear(), Studio.listas.clear()
state = {'bank': {**BANK}}


def change(h):
    if len(Studio.packs) == 2:   # o usuário salva um desenho no meio da primeira carga
        state['bank'] = one
        (home / 'pedido').write_text('x')


Studio.after = change
Studio.log.clear()
job = acervo.Trabalho(home, data, project, url, CODE, lambda: json.loads(json.dumps(state['bank'])), None, sleep=lambda s: None)
job.run()
Studio.after = None
order = [p.rsplit('/', 1)[1] for m, p in Studio.log if '/pacote/' in p]
check('desenho salvo no meio da carga vai antes do resto', job.state['fase'] == 'ok' and order[2] == item('monstro', '1002')['uso'], order[:4])

job, log = run(url, BANK, 'codigo-errado-1234')
check('código recusado: diz isso', job.state['fase'] == 'codigo', job.state)
Studio.fail = [404]
job, log = run(url, BANK)
check('Studio de antes: não insiste', job.state['fase'] == 'antigo' and len(log) == 1, log)
Studio.fail = [409]
Studio.packs.clear(), Studio.listas.clear()

# ---- uma ligação só, e o que acontece quando ela cai (#1467)
def load(cut=(), sleep=None) -> tuple[acervo.Trabalho, list, list]:
    """Uma carga inteira num Studio vazio: (trabalho, esperas que ele fez, pacotes mandados)."""
    Studio.packs.clear(), Studio.listas.clear(), Studio.refuse.clear(), Studio.fail.clear(), Studio.log.clear(), Studio.links.clear()
    Studio.cut[:] = cut
    waits = []

    def rest(seconds):
        if seconds != acervo.PAUSE:
            waits.append(seconds)
            if sleep:
                sleep()
    job = acervo.Trabalho(home, data, project, url, CODE, lambda: json.loads(json.dumps(BANK)), None, sleep=rest)
    job.run()
    return job, waits, [p.rsplit('/', 1)[1] for _, p in Studio.log if '/pacote/' in p]


whole = lambda job: job.state['fase'] == 'ok' and len(Studio.listas) == 6 and all(not Studio.missing(t) for t in Studio.listas)
job, waits, packs = load()
check('a carga inteira vai por uma ligação só', whole(job) and len(Studio.links) == 1 and not waits, (job.state, len(Studio.links)))
for cut, name in (('corpo', 'caiu no meio de um pacote'), ('resposta', 'caiu no meio da resposta'), ('depois', 'o servidor fechou a ligação calado')):
    job, waits, packs = load([cut])
    check(f'{name}: tenta de novo na hora, em outra ligação', whole(job) and not waits and len(Studio.links) == 2, (job.state, waits, len(Studio.links)))
job, waits, packs = load(['corpo'] * 4)
check('caindo várias vezes seguidas: passa a esperar, e termina', whole(job) and waits == [5, 10], (job.state, waits))


def die():   # o servidor cai de verdade: fecha a porta e todas as ligações
    global server
    server.shutdown()
    server.server_close()
    for link in Studio.links:
        try:
            link.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
    down.set()


def back():
    global server
    if down.wait(10) and server.fileno() == -1:
        server = ThreadingHTTPServer(('127.0.0.1', int(url.rsplit(':', 1)[1])), Studio)
        threading.Thread(target=server.serve_forever, daemon=True).start()


down, Studio.die = threading.Event(), staticmethod(die)
job, waits, packs = load(['', '', 'morre'], back)
check('servidor reiniciado no meio da carga: segue de onde parou', whole(job) and waits == [5] and len(packs) == len(set(packs)), (job.state, waits, packs))

real, tries = acervo.http.client.HTTPConnection.connect, []


def deaf(self):   # a resposta da ligação não chega ao PC
    tries.append(self.timeout)
    if len(tries) <= lost:
        raise TimeoutError('timed out')
    real(self)


acervo.http.client.HTTPConnection.connect, lost = deaf, 1
job, waits, packs = load()
check('ligação sem resposta: desiste em 5 s e tenta de novo na hora', whole(job) and not waits and tries == [acervo.CONNECT] * 2 and acervo.CONNECT <= 5, (waits, tries))
tries.clear()
lost = 99
job, waits, packs = load()
check('sem rede de verdade: as esperas longas, e sai dizendo por quê', job.state['fase'] == 'erro' and waits == list(acervo.RETRY) and len(tries) == acervo.FAST + 1 + len(acervo.RETRY), (job.state, waits, len(tries)))
acervo.http.client.HTTPConnection.connect = real
link = acervo.Ligacao(url)
Studio.fail[:] = [302, 503]
check('redirecionamento não é seguido; recusa não derruba a ligação', [link.ask('GET', '/api/entrada/acervo?v=1', None, {'Authorization': 'Bearer ' + CODE})[0] for _ in range(3)] == [302, 503, 200] and link.opened == 1, link.opened)
check('o limite curto é só para ligar', link.conn.sock.gettimeout() == acervo.TIMEOUT)
link.used -= acervo.IDLE + 1
link.ask('GET', '/api/entrada/acervo?v=1', None, {'Authorization': 'Bearer ' + CODE})
check('ligação parada há muito tempo: abre outra', link.opened == 2)
link.close()
check('https confere o certificado e o nome', (lambda c: c.verify_mode == 2 and c.check_hostname)(acervo.Ligacao('https://exemplo.invalid').make()._context))

# ---- quem chama o trabalho
class Proc:
    def __init__(self, fase):
        acervo._write(home / 'estado.json', {'fase': fase, 'banco': 'm1', 'falhas': 1})
        self.done = False

    def poll(self):
        return 0 if self.done else None

    def terminate(self):
        self.done = True

    def wait(self, _):
        pass


clock, runs, fake = [1000.0], [], {'studio_acervo': True, 'studio_url': url, 'studio_code': CODE}
acervo.settings.load = lambda: fake
acervo.time = type('T', (), {'monotonic': staticmethod(lambda: clock[0]), 'time': staticmethod(lambda: clock[0]), 'sleep': staticmethod(lambda s: None)})
world = {'on': False, 'quiet': True, 'mark': 'm1', 'fase': 'ok'}
guard = acervo.Guarda(lambda: world['on'], lambda: world['quiet'], home, lambda: runs.append(Proc(world['fase'])) or runs[-1], lambda: world['mark'])


def wait(seconds, step=2):
    for _ in range(int(seconds // step)):
        clock[0] += step
        guard.tick()


guard.tick()
check('ao abrir, espera um pouco', not runs)
wait(30)
check('confere sozinho depois de abrir', len(runs) == 1)
runs[-1].done = True
wait(600)
check('sem mudança, não chama de novo', len(runs) == 1)
world['quiet'], world['on'] = False, True
wait(30)
check('com o jogo abrindo, espera', len(runs) == 1)
world['quiet'] = True
wait(4)
check('o servidor ligou: confere', len(runs) == 2)
runs[-1].done = True
wait(300)
check('mesmo banco: nada', len(runs) == 2)
world['mark'] = 'm2'
wait(40)
check('o banco mudou: confere em até meio minuto', len(runs) == 3)
stamp = (home / 'pedido').stat().st_mtime_ns if (home / 'pedido').exists() else 0
guard.check_now()
wait(2)
check('com o trabalho no meio, avisa em vez de abrir outro', len(runs) == 3 and (home / 'pedido').stat().st_mtime_ns >= stamp)
world['mark'], world['fase'] = 'm1', 'erro'
runs[-1].done = True
acervo._write(home / 'estado.json', {'fase': 'erro', 'falhas': 1, 'banco': 'm1'})
world['mark'] = 'm3'   # e o usuário salvou mais um desenho: nem assim passa na frente da espera
wait(40)
check('Studio fora do ar: não insiste na hora', len(runs) == 3)
world['mark'] = 'm1'
wait(60)
check('...tenta de novo em 1 minuto', len(runs) == 4)
fake['studio_acervo'] = False
wait(4)
check('desligar para o trabalho na hora', runs[-1].done)
wait(7 * 3600, 60)
check('desligado, nunca chama', len(runs) == 4 and guard.snapshot()['on'] is False)

server.shutdown()
print('\nTUDO CERTO' if not bad else f'\n{bad} FALHA(S)')
sys.exit(1 if bad else 0)
