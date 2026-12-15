"""Gera os dados dos Cartões de EXP nativos (épico 47, #649).

    py -3 scripts/expcard-gen.py [<pasta db/re do rAthena>]

Lê as faixas (`setarray .lv[1]`) do NPC patches/expcard/server/npc/expcard.txt, calcula a mediana 1x do
BaseExp e do JobExp dos monstros normais de cada faixa (db/re/mob_db*.yml, sem MVP nem chefe), regrava as
linhas `setarray .b[1]` e `setarray .j[1]` do NPC, grava em `.tot$` a exp base para atravessar cada faixa
(job_exp.yml: 3ª classe trans até o 199, 4ª classe do 200 ao 275; a tela usa para "cartões até sair da faixa") e escreve patches/expcard/server/db/item_db.yml
(38 itens: Lv1-10 com os IDs do antigo mod exp-card, Lv11-19 em 50101-50119).
Rode de novo se a tabela de monstros ou as faixas mudarem; depois, bake da imagem (apply-expcard-server.py).
"""
from pathlib import Path
import glob
import re
import statistics
import sys

import yaml

ROOT = Path(__file__).resolve().parent.parent
NPC = ROOT / 'patches/expcard/server/npc/expcard.txt'
ITEMS = ROOT / 'patches/expcard/server/db/item_db.yml'
DB = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'vendor/rathena/db/re'


def item_id(tier, job):
    return (50050 if tier <= 10 else 50090) + tier + (10 if job else 0)


def exp_table(job):
    for group in (yaml.safe_load(open(DB / 'job_exp.yml', encoding='utf-8')) or {}).get('Body') or []:
        if group.get('Jobs', {}).get(job) and group.get('BaseExp'):
            return {e['Level']: e['Exp'] for e in group['BaseExp']}, group.get('MaxBaseLevel', 99)
    sys.exit(f'expcard-gen: {job} sem tabela de exp base no job_exp.yml')


def tier_totals(lv):
    third, _ = exp_table('Rune_Knight_T')
    fourth, top = exp_table('Dragon_Knight')
    need = lambda level: (fourth if level >= 200 else third).get(level, 0)
    out = []
    for i, low in enumerate(lv):
        high = lv[i + 1] if i + 1 < len(lv) else top
        out.append(sum(need(level) for level in range(low, high)))
    return out


def main():
    npc = NPC.read_text(encoding='utf-8')
    lv = [int(x) for x in re.search(r'setarray \.lv\[1\], ([\d, ]+);', npc).group(1).split(',')]
    mobs = {}
    for f in sorted(glob.glob(str(DB / 'mob_db*.yml'))):
        for m in (yaml.safe_load(open(f, encoding='utf-8')) or {}).get('Body') or []:
            mobs[m['Id']] = m
    base, job = [], []
    for i, low in enumerate(lv):
        high = lv[i + 1] - 1 if i + 1 < len(lv) else 10 ** 6
        group = [m for m in mobs.values() if low <= m.get('Level', 1) <= high and m.get('BaseExp', 0) > 0
                 and not m.get('MvpExp') and m.get('Class', 'Normal') == 'Normal']
        if not group:
            sys.exit(f'expcard-gen: nenhum monstro normal entre {low} e {high}')
        base.append(int(statistics.median(m['BaseExp'] for m in group)))
        job.append(int(statistics.median(m.get('JobExp', 0) for m in group)))
        print(f'Lv{i + 1:2}  monstros {low:3}-{"" if high > 999 else high:<3}  {len(group):3} na faixa  base {base[-1]:>10,}  classe {job[-1]:>10,}')
    npc = re.sub(r'setarray \.b\[1\], [\d, ]+;', 'setarray .b[1], ' + ', '.join(map(str, base)) + ';', npc)
    npc = re.sub(r'setarray \.j\[1\], [\d, ]+;', 'setarray .j[1], ' + ', '.join(map(str, job)) + ';', npc)
    totals = tier_totals(lv)
    if not re.search(r'\.tot\$ = "[\d,]*";', npc):
        sys.exit('expcard-gen: linha .tot$ não encontrada no NPC')
    npc = re.sub(r'\.tot\$ = "[\d,]*";', '.tot$ = "' + ','.join(map(str, totals)) + '";', npc)
    NPC.write_text(npc, encoding='utf-8', newline='\n')

    out = ['# Cartões de EXP nativos (épico 47, #649). GERADO por scripts/expcard-gen.py: não edite à mão.',
           '# Instalado no db/re e db/pre-re base por scripts/apply-expcard-server.py. O script de cada item chama',
           '# F_ExpCard (patches/expcard/server/npc/expcard.txt), que calcula a exp na hora (abates x mediana x rate).',
           '# Lv1-10 mantêm os IDs e AegisNames do antigo mod exp-card; Lv11-19 ficam em 50101-50119.',
           '# Não negociável (só a Kafra pessoal e venda ao NPC: 100z por nível).',
           'Header:', '  Type: ITEM_DB', '  Version: 3', '', 'Body:']
    for job_flag, family, label in ((0, 'Base', 'Base'), (1, 'Job', 'Job')):
        for t in range(1, len(lv) + 1):
            out += [f'  - Id: {item_id(t, job_flag)}',
                    f'    AegisName: {family}_Exp_Card_{t}',
                    f'    Name: {label} Exp Card Lv{t}',
                    '    Type: Usable',
                    f'    Buy: {200 * t}',
                    '    Weight: 1',
                    '    Trade:',
                    '      NoDrop: true',
                    '      NoTrade: true',
                    '      NoCart: true',
                    '      NoGuildStorage: true',
                    '      NoMail: true',
                    '      NoAuction: true',
                    f'    EquipLevelMin: {lv[t - 1]}',
                    '    Script: |',
                    f'      callfunc "F_ExpCard", {t}, {job_flag}, {item_id(t, job_flag)};']
    ITEMS.parent.mkdir(parents=True, exist_ok=True)
    ITEMS.write_text('\n'.join(out) + '\n', encoding='utf-8', newline='\n')
    print(f'expcard-gen: {NPC.name} e {ITEMS.name} atualizados ({2 * len(lv)} itens)')


if __name__ == '__main__':
    main()
