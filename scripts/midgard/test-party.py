"""Falso map-server e falso client para o teste da party no char-server (ver test-party.sh).

    python test-party.py <porta>
"""
import socket, struct, sys, time

port = int(sys.argv[1])
LIDER, MEMBRO, PRINCIPAL, LIGADA = 150001, 150006, 2000000, 2000005
fails = 0


def check(what, ok, extra=''):
    global fails
    fails += not ok
    print(('ok    ' if ok else 'FALHA ') + what, extra, flush=True)


def liga():
    s = socket.create_connection(('127.0.0.1', port), 10)
    s.settimeout(.5)
    return s


def le(s, espera=.5):
    """Tudo o que chegar até ficar meio segundo quieto."""
    out = b''
    s.settimeout(espera)
    try:
        while True:
            d = s.recv(1 << 20)
            if not d:
                break
            out += d
    except socket.timeout:
        pass
    return out


def membro(aid, cid, nome, lv, lider=0):   # struct party_member, 56 bytes
    return struct.pack('<II24sH16sHI', aid, cid, nome.encode(), 4060, b'prontera', lv, (lider & 1) | 2)


assert len(membro(1, 2, 'x', 3)) == 56
mapa = liga()
mapa.sendall(struct.pack('<H24s24sIIH', 0x2af8, b's1', b'p1', 0, 0, 5121))
r = le(mapa)
assert r[:3] == b'\xf9\x2a\x00', r[:8]
mapa.sendall(struct.pack('<HH16s', 0x2afa, 20, b'prontera'))
le(mapa, 1)


def pede(dados):
    mapa.sendall(dados)
    return le(mapa)


def cria(nome, m):
    r = pede(struct.pack('<HH24sBB', 0x3020, 30 + len(m), nome.encode(), 0, 0) + m)
    at = r.find(struct.pack('<HII', 0x3820, *struct.unpack_from('<II', m)))
    return (r[at + 10], struct.unpack_from('<I', r, at + 11)[0]) if at >= 0 else (None, 0)


def divide(pid, liga_exp):
    """(recusou, exp) da resposta 0x3823."""
    r = pede(struct.pack('<HIIHH', 0x3023, pid, PRINCIPAL, liga_exp, 0))
    at = r.find(struct.pack('<HI', 0x3823, pid))
    return (r[at + 14], struct.unpack_from('<H', r, at + 10)[0]) if at >= 0 else None


def membros(pid):
    r = pede(struct.pack('<HII', 0x3021, pid, LIDER))
    at = r.find(struct.pack('<HHII', 0x3821, 8 + 704, LIDER, pid))
    return {} if at < 0 else {c: a for a, c in (struct.unpack_from('<II', r, at + 8 + 32 + 56 * i) for i in range(12)) if a}


# party vazia com o nome preso (#1741)
falha, pid = cria('Grupo Lider', membro(PRINCIPAL, LIDER, 'Lider', 275, 1))
check('nome de party vazia fica livre', falha == 0 and pid > 0, f'falha={falha} party={pid}')
falha2, _ = cria('Com gente', membro(2000031, 150021, 'Novo', 1, 1))
check('nome de party com gente continua recusado', falha2 == 1, f'falha={falha2}')
if falha != 0:
    falha, pid = cria('Outro nome', membro(PRINCIPAL, LIDER, 'Lider', 275, 1))
r = pede(struct.pack('<HHI', 0x3022, 64, pid) + membro(LIGADA, MEMBRO, 'Membro', 257))
check('segundo membro entra', membros(pid) == {LIDER: PRINCIPAL, MEMBRO: LIGADA}, str(membros(pid)))

# limite de nível da EXP dividida (#1737): 18 níveis de diferença
check('com o limite padrao de 15, dividir e recusado', divide(pid, 1) == (1, 0))
pede(struct.pack('<HI', 0x302a, 25))
check('com o limite em 25, dividir liga', divide(pid, 1) == (0, 1))
r = pede(struct.pack('<HI', 0x302a, 10))
at = r.find(struct.pack('<HI', 0x3823, pid))
check('baixar o limite desliga a divisao e avisa', at >= 0 and struct.unpack_from('<H', r, at + 10)[0] == 0)
pede(struct.pack('<HI', 0x302a, 1000))
check('sem limite (1000), dividir liga', divide(pid, 1) == (0, 1))

# troca de líder na seleção (#1741): os dois trocam de conta e continuam na party
pede(struct.pack('<HIIII', 0x2b02, PRINCIPAL, 11, 22, 0))
c = liga()
c.sendall(struct.pack('<HIIIHB', 0x65, PRINCIPAL, 11, 22, 0, 1))
lista = le(c, 1.5)
check('a selecao mostra os dois', b'Lider' in lista and b'Membro' in lista, f'{len(lista)} bytes')
c.sendall(struct.pack('<HB', 0x66, 1))
le(c, 1)
agora = membros(pid)
check('troca de lider: a party acompanha a conta nova', agora == {LIDER: LIGADA, MEMBRO: PRINCIPAL}, str(agora))
# party própria da missão com moradores do lounge (#1738, missao.cpp): nome, EXP dividida, passar a liderança e sair
def sai(pid, aid, cid, nome):
    pede(struct.pack('<HIII24sB', 0x3024, pid, aid, cid, nome.encode(), 0))


A, B, C = (2000041, 150041), (2000042, 150042), (2000043, 150043)
falha, eq = cria('Equipe em missao 12', membro(*A, 'Ana', 200, 1))
check('missao: o nome da party da equipe e aceito', falha == 0 and eq > 0, f'falha={falha}')
for x, nome, lv in ((B, 'Bia', 190), (C, 'Caio', 185)):
    pede(struct.pack('<HHI', 0x3022, 64, eq) + membro(*x, nome, lv))
check('missao: a equipe entra', membros(eq) == {A[1]: A[0], B[1]: B[0], C[1]: C[0]}, str(membros(eq)))
pede(struct.pack('<HI', 0x302a, 25))
check('missao: a EXP divide igual dentro do limite', divide(eq, 1) == (0, 1))
pede(struct.pack('<HIII', 0x3029, eq, *B))
sai(eq, *A, 'Ana')
check('missao: quem passou a lideranca sai e a party continua', membros(eq) == {B[1]: B[0], C[1]: C[0]}, str(membros(eq)))
sai(eq, *B, 'Bia')
check('missao: no fim, o lider sai e a party acaba', membros(eq) == {}, str(membros(eq)))
falha, eq2 = cria('Equipe em missao 12', membro(*C, 'Caio', 185, 1))
check('missao: o mesmo nome pode ser usado de novo', falha == 0 and eq2 > 0, f'falha={falha}')
print('RESULTADO:', 'tudo certo' if not fails else f'{fails} falha(s)')
sys.exit(fails)
