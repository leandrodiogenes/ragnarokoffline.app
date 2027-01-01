"""Medir peça, carta ou encantamento com um personagem de verdade, sem tocar no jogo (#1825).

    py -3 scripts/midgard/ficha.py monta <variantes.tsv> <saida.sql>      lê o banco do jogo (só SELECT) e grava a ficha dos personagens citados
    MGT_FICHA=saida.sql MGT_LAB=ficha MGT_RAPIDO=1 MGT_SUFIXO=x bash scripts/midgard/test-schema.sh > x.log      (servidor descartável; até 3 em paralelo, com MGT_SUFIXO diferentes)
    py -3 scripts/midgard/ficha.py le <x.log>...

variantes.tsv, uma por linha: char_id <tab> monstro <tab> segundos <tab> nome <tab> mudança. A mudança, separada por espaço: "EQI:posição:item" (posição 0 a 3; EQI do pc.hpp: 2 botas, 3 capa, 6 topo, 7 armadura, 9 arma)
ou "EQI:r:refino:grade"; "bando:N" põe mais N monstros em volta (o dano é a soma), "perto:N" nasce o monstro a N células, "carro:P" enche o carrinho (#1850). Nome com "sugere": o log mostra o que o Sugerir montaria. Comece cada arquivo com uma ou duas linhas de nome "base" e mudança vazia: tudo é comparado com elas.
- Use 280 segundos: com os 20 de aquecimento dá o ciclo inteiro das recargas de 5 min (Unlimited). Até 10 variantes por arquivo; depois de uns 30 min simulados o bot pode parar.
- "golpe" vem do ensaio (30 golpes de cada habilidade por segundo de luta) e é o número confiável, com uns 5% de margem. "luta" é o dano que entrou, com a velocidade junto, e para no teto de 2.147.483.647 por golpe.
- O .sql tem dados da conta: fica fora do Git. A conta entra inteira (Álbum, Legado, Bestiário, configuração do Auto Caça); o resto do grupo, não."""
import collections
import os
import re
import statistics as st
import subprocess
import sys

RAIZ = os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok')


def sql(q):
    r = subprocess.run([f'{RAIZ}/app/resources/payload/bin/ragnarok-stack.exe', 'sql', q], capture_output=True, timeout=60, env={**os.environ, 'RAGNAROK_OFFLINE_HOME': f'{RAIZ}/dados'})
    return [x.rstrip('\r') for x in r.stdout.decode('utf-8', 'replace').split('\n')[1:] if x.strip()]


def monta(variantes, saida):
    v = [x.rstrip('\n').split('\t') for x in open(variantes, encoding='utf-8') if x.strip()]
    ch = '(' + ','.join(sorted({str(int(x[0])) for x in v})) + ')'
    de = {t: f'char_id IN {ch}' for t in ('char', 'skill', 'sc_data', 'bonus_script', 'char_reg_num', 'char_reg_str', 'midgard_dps_measure')}
    de.update({'inventory': f'char_id IN {ch} AND equip>0', 'mod_store': f"mod_name='autocaca' AND owner IN {ch}", 'midgard_config': "module IN ('album','legacy','bestiary','mvp','arsenal','forge','powers','board','dungeon','efeitos')"})
    de.update({t: '1' for t in ('midgard_album', 'midgard_album_combo', 'midgard_album_combo_def', 'midgard_legacy', 'midgard_arsenal', 'midgard_bestiary', 'midgard_mvp')})
    cols = collections.defaultdict(list)
    for x in sql("SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='ragnarok' AND table_name IN (" + ','.join(f"'{t}'" for t in de) + ') ORDER BY table_name,ordinal_position'):
        t, c = x.split('\t')
        cols[t].append(c)
    desfaz = lambda s: s.replace('\\\\', '\0').replace('\\n', '\n').replace('\\t', '\t').replace('\0', '\\')
    o = ['SET FOREIGN_KEY_CHECKS=0;']
    for t, onde in de.items():
        c = cols[t]
        rows = [desfaz(x) for x in sql("SELECT CONCAT_WS(','," + ','.join(f'QUOTE(`{x}`)' for x in c) + f') FROM `{t}` WHERE {onde}')]
        o.append(f"DELETE FROM `{t}` WHERE {onde if t != 'inventory' else 'char_id IN ' + ch};")
        for k in range(0, len(rows), 200):
            o.append(f'INSERT INTO `{t}` (' + ','.join(f'`{x}`' for x in c) + ') VALUES (' + '),\n('.join(rows[k:k + 200]) + ');')
    asp = lambda s: "'" + s.replace('\\', '\\\\').replace("'", "''") + "'"
    o.append('DROP TABLE IF EXISTS lab_var; CREATE TABLE lab_var (ord INT, char_id INT, mob INT, seg INT, nome VARCHAR(160), spec VARCHAR(900)) DEFAULT CHARSET=utf8mb4;')
    o.append('INSERT INTO lab_var VALUES ' + ',\n'.join(f"({i},{int(x[0])},{int(x[1])},{int(x[2])},{asp(x[3])},{asp(x[4] if len(x) > 4 else '')})" for i, x in enumerate(v)) + ';')
    open(saida, 'w', encoding='utf-8', newline='\n').write('\n'.join(o) + '\n')
    print(len(v), 'variantes em', saida)


def le(*logs):
    R, ant = [], {}
    for n in logs:
        ant.clear()
        for x in open(n, encoding='utf-8', errors='replace'):
            if 'MGT ficha linha|' not in x:
                continue
            p = x.split('MGT ficha linha|')[1].rstrip().split('|')
            usos = {int(a): int(b) for a, b in re.findall(r'(\d+):(\d+)\(', p[8])}   # o diagnóstico do bot é acumulado
            R.append((p[0], p[1], float(p[2]), {int(a): int(b) for a, b in re.findall(r'(\d+):(-?\d+)', p[7])}, {k: q - ant.get((p[0], k), 0) for k, q in usos.items()}, p[6]))
            ant.update({(p[0], k): q for k, q in usos.items()})
    for quem in dict.fromkeys(r[0] for r in R):
        b = [r for r in R if r[0] == quem and r[1] == 'base']
        if not b:
            print(quem, 'sem linha base')
            continue
        ks = {k for r in b for k in r[3]}
        m, u, d = {k: st.mean(r[3].get(k, 0) for r in b) for k in ks}, {k: st.mean(r[4].get(k, 0) for r in b) for k in ks}, st.mean(r[2] for r in b)
        tot = sum(m[k] * u[k] for k in ks) or 1
        print(f'{quem}: base {d:.0f} milhões por segundo, peso das habilidades', {k: round(m[k] * u[k] / tot, 2) for k in ks if m[k] * u[k] / tot > .01})
        for r in R:
            if r[0] == quem and r[1] != 'base':
                print(f"  {r[1][:60]:60} golpe x{sum(u[k] * r[3].get(k, 0) for k in ks) / tot:.2f}  luta x{r[2] / d:.2f} {'' if r[5] == 'erro' else 'RECUSADO:' + r[5][4:]}")


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    {'monta': monta, 'le': le}.get(sys.argv[1] if len(sys.argv) > 1 else '', lambda *_: print(__doc__))(*sys.argv[2:])
