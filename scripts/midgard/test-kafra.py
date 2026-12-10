"""Cliente falso de map-server: grava e relê depósitos grandes no char-server de teste (ver test-kafra.sh).

    python test-kafra.py <porta> <usuário> <senha> <MAX_STORAGE> <MAX_INVENTORY> <MAX_CART>
Mesmo protocolo de src/common/storage_stage.hpp (pacote em partes + pacote original só com cabeçalho).
"""
import os, socket, struct, sys, time

port, user, pw, MAX = int(sys.argv[1]), sys.argv[2], sys.argv[3], int(sys.argv[4])
ITEM, HEAD, AID = 77, int(sys.argv[5]), 2000000
s = socket.create_connection(('127.0.0.1', port), 10); s.settimeout(60)
buf = b''


def need(n):
    global buf
    while len(buf) < n:
        d = s.recv(1 << 20)
        if not d:
            sys.exit('FALHA: char-server fechou a conexão')
        buf += d


def take(n):
    global buf
    need(n); out, buf = buf[:n], buf[n:]
    return out


def packet():
    while True:
        need(4); cmd, ln = struct.unpack_from('<HH', buf)
        if cmd == 0x388b: return cmd, take(9)
        if cmd in (0x388a, 0x388d): return cmd, take(ln)
        # pacotes que não interessam: todos os do boot do map são de tamanho variável ou vêm antes do teste
        if 0x2af8 <= cmd < 0x4000 and 4 <= ln <= len(buf): take(ln)
        else: sys.exit(f'FALHA: pacote inesperado {cmd:#x} ({len(buf)} bytes)')


def item(k):
    # id, nameid, amount, equip, identify, refine, attribute, card[4], option[5], expire, fav, bound, uid, equipSwitch, grade
    return (struct.pack('<iIhIbbb4I', 0, 501 + k, 1 + k % 30000, 0, 1, k % 20, 0, k, 0, k + 7, k * 3)
            + b''.join(struct.pack('<hhb', j + 1, k % 30000, j) for j in range(5))
            + struct.pack('<IbbQIB', 0, 0, 0, 10_000_000 + k, 0, k % 5))


assert len(item(1)) == ITEM


def storage(n, stor_id):
    h = bytearray(HEAD)
    struct.pack_into('<H', h, 2, n)
    h[STOR_OFF] = stor_id
    return bytes(h) + b''.join(item(k) for k in range(n))


def save(stor_id, body, cut=0):
    data = body[:len(body) - cut]
    for at in range(0, len(data), 32000):
        c = data[at:at + 32000]
        s.sendall(struct.pack('<HHII', 0x308d, 12 + len(c), at, len(body)) + c)
    s.sendall(struct.pack('<HHBII', 0x308b, 13, 3, AID, 150000))
    while True:
        cmd, p = packet()
        if cmd == 0x388b:
            return p[6]


def load(stor_id):
    s.sendall(struct.pack('<HBIIBB', 0x308a, 3, AID, 150000, stor_id, 3))
    got, parts = b'', 0
    while True:
        cmd, p = packet()
        if cmd == 0x388d:
            at, total = struct.unpack_from('<II', p, 4)
            assert at == len(got), (at, len(got))
            got += p[12:]; parts += 1
        elif cmd == 0x388a:
            return p[9], got, parts


STOR_OFF = int(sys.argv[6])
s.sendall(struct.pack('<H24s24sIIH', 0x2af8, user.encode(), pw.encode(), 0, 0, 5121))
r = take(3)
assert r[:2] == b'\xf9\x2a' and r[2] == 0, r
time.sleep(1); s.settimeout(1)
try:
    while True: buf += s.recv(1 << 20)
except socket.timeout: pass
buf = b''; s.settimeout(60)
fails = 0


def check(what, ok, extra=''):
    global fails
    fails += not ok
    print(('ok    ' if ok else 'FALHA ') + what, extra, flush=True)


for n in (0, 1, 392, 600, 850, 851, 2000, MAX, 3777, 0, MAX):
    t = time.time(); ok = save(1, storage(n, 1)); t1 = time.time() - t
    t = time.time(); res, got, parts = load(1); t2 = time.time() - t
    want = storage(n, 1)[HEAD:]
    items = [got[HEAD + i * ITEM:HEAD + (i + 1) * ITEM] for i in range((len(got) - HEAD) // ITEM)]
    # o banco devolve o id da linha; o resto tem de ser idêntico
    same = sorted(b[4:] for b in items) == sorted(want[i:i + ITEM][4:] for i in range(0, len(want), ITEM))
    check(f'{n} itens gravados e relidos', ok == 1 and res == 1 and same, f'{parts} parte(s), salvar {t1:.2f}s, ler {t2:.2f}s')
# mudança pequena num depósito cheio
t = time.time(); body = bytearray(storage(MAX, 1)); struct.pack_into('<h', body, HEAD + 100 * ITEM + 8, 777)
check('mudança de 1 item no depósito cheio', save(1, bytes(body)) == 1, f'{time.time() - t:.2f}s')
# parte faltando: não pode gravar nada
check('depósito incompleto é recusado', save(1, storage(MAX, 1), cut=5000) == 0)
res, got, _ = load(1)
check('e o banco continua intacto', res == 1 and (len(got) - HEAD) // ITEM == MAX)
# outro depósito não se mistura
check('depósito principal separado', save(0, storage(5, 0)) == 1 and (len(load(0)[1]) - HEAD) // ITEM == 5 and (len(load(1)[1]) - HEAD) // ITEM == MAX)
if len(sys.argv) > 7:  # o script põe uma linha a mais no banco
    open(sys.argv[7], 'w').close()
    while os.path.exists(sys.argv[7]): time.sleep(.3)
    check('depósito acima do teto não abre (nada é apagado)', load(1)[0] == 0)
print('RESULTADO:', 'tudo certo' if not fails else f'{fails} falha(s)')
sys.exit(fails)
