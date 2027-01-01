#!/usr/bin/env python3
"""Gerador das caixas do épico 50 (#683): listas padrão, itens das caixas novas e o NPC que abre.

    py -3 scripts/caixas-gen.py            # gera os três arquivos abaixo
    py -3 scripts/caixas-gen.py --check    # só mostra as contagens

Fontes (todas só leitura):
  - item_db do servidor (vendor/rathena/db/re)
  - pools das Caixas ARPG T1-T6 e o sorteio de afixos de cada tier (mod arpg-equipments em state/mods)
  - ro-source/docs/reforma/proposta_caixas.json: itens sem origem + equipamento da loja de cash fora do ARPG
    (levantamento de 2026-12-15, prototipo_reach.py + cash_vs_arpg.py), dividido em arsenal, relicario,
    cos_comum, cos_raro e shadows

Gera:
  third-party/midgard/files/src/map/midgard/caixas_seed.hpp   lista padrão de cada caixa (o servidor grava no banco
                                                               na primeira vez e volta a ela em "Restaurar padrão")
                                                               e os afixos de cada tier (cópia do sorteio do ARPG)
  patches/caixas/server/db/item_db.yml                         Arsenal, Relicário, Costume, Costume Raro e Shadow

Rodar de novo quando o item_db, o ARPG ou a proposta mudarem. Doc: ro-source/CAIXAS-PROJECT.md.
"""
from __future__ import annotations

import collections
import glob
import json
import os
import re
import sys
from pathlib import Path

import yaml

APP = Path(__file__).resolve().parent.parent
SRC = APP.parent
DB = APP / 'vendor/rathena/db/re'
MODS = Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok')) / 'dados/state/mods'
ARPG = MODS / 'arpg-equipments'

# Itens das caixas novas (59920 já é usado).
BOXES = {
    59921: ('Caixa_Arsenal', 'Arsenal', 'arsenal'),
    59922: ('Caixa_Relicario', 'Relicario', 'relicario'),  # nome do servidor sem acento; o client mostra o do itemInfo
    59923: ('Caixa_Costume', 'Caixa de Costume', 'costume'),
    59924: ('Caixa_Costume_Rara', 'Caixa de Costume Rara', 'cos_raro'),
    59925: ('Caixa_Shadow', 'Caixa de Shadow', 'shadow'),
}

items: dict[str, dict] = {}
for f in glob.glob(str(DB / 'item_db_*.yml')):
    for i in yaml.safe_load(open(f, encoding='utf-8'))['Body']:
        items.setdefault(i['AegisName'], {}).update(i)  # o mesmo item em outro arquivo só completa campos (como o rAthena)
byid = {i['Id']: i for i in items.values()}


def item_id(x) -> int | None:
    if isinstance(x, int):
        return x if x in byid else None
    return items[x]['Id'] if x in items else None


def is_shadow(i: int) -> bool:
    return str(byid[i].get('Type', '')).lower() == 'shadowgear'  # o item_db escreve ShadowGear e Shadowgear; o rAthena ignora maiúscula


# ---------------------------------------------------------------- listas padrão
prop = json.load(open(SRC / 'docs/reforma/proposta_caixas.json', encoding='utf-8'))
# Pools originais das Caixas ARPG (cópia do mod, desligado desde a fase 3b) em patches/caixas.
arpg_mod = yaml.safe_load(open(APP / 'patches/caixas/arpg_item_group_db_mod.yml', encoding='utf-8'))['Body'][0]
tiers: dict[int, collections.OrderedDict] = {}
for sub in arpg_mod['SubGroups']:
    t = sub['SubGroup'] - 1
    pool = tiers.setdefault(t, collections.OrderedDict())
    for row in sub['List']:
        i = item_id(row['Item'])
        if i is not None:  # item repetido no mesmo tier soma o peso (é como o rAthena sorteia)
            pool[i] = pool.get(i, 0) + int(row.get('Rate', 1))

arpg_shadows = [i for t in sorted(tiers) for i in tiers[t] if is_shadow(i)]
seed = collections.OrderedDict()
for t in sorted(tiers):
    seed[f't{t}'] = list(tiers[t].items())
RULE = -1  # peso pela regra de nível do Arsenal/Relicário
def unique(ids):  # id repetido derrubaria o INSERT da lista (chave primária)
    seen = set()
    return [i for i in ids if i in byid and not (i in seen or seen.add(i))]


seed['arsenal'] = [(i, RULE) for i in unique(prop['arsenal'])]
seed['relicario'] = [(i, RULE) for i in unique(prop['relicario'])]
seed['cos_comum'] = [(i, 1000) for i in unique(prop['cos_comum'])]
seed['cos_raro'] = [(i, 1000) for i in unique(prop['cos_raro'])]
seen = set()
seed['shadow'] = [(i, 1000) for i in arpg_shadows + prop['shadows'] if i in byid and not (i in seen or seen.add(i))]

# ---------------------------------------------------------------- loja de cash (fase 4, #698)
# Catálogo do mod cash-shop-extended guardado em patches/caixas/item_cash_mod.yml (o mod foi desligado). Cada item ganha o
# motivo de sair da loja: 'nova' (vai para uma caixa nova), 'arpg' (já vem no ARPG), 'pacote' (traz equipamento/costume), 'encanta' (encantamento, #1827) ou ''.
TABS = {'New': 0, 'Hot': 1, 'Limited': 2, 'Rental': 3, 'Permanent': 4, 'Scrolls': 5, 'Consumables': 6, 'Other': 7}
groups = {}
for g in yaml.safe_load(open(DB / 'item_group_db.yml', encoding='utf-8'))['Body']:
    groups[g['Group'].upper()] = [row['Item'] for sub in g.get('SubGroups', []) for row in sub.get('List', []) if row.get('Item')]
box_items = {i for b in ('arsenal', 'relicario', 'cos_comum', 'cos_raro', 'shadow') for i, _ in seed[b]}
arpg_items = {i for t in tiers for i in tiers[t]}
EQUIP_T = {'weapon', 'armor', 'shadowgear'}
# Saem com a chegada do Encantador: pedra de encantamento, os Shards que as fazem, as caixas de pedra de classe e o cupom de slot (só o Universal Enchanter usava). Efeito e pegada (aba New) ficam.
CAIXA_PEDRA = {100465, 100495, 100496, 100497, 100498, 100499, 100500, 100501, 102333}
cash = []
for tab in yaml.safe_load(open(APP / 'patches/caixas/item_cash_mod.yml', encoding='utf-8'))['Body']:
    for row in tab['Items']:
        i = item_id(row['Item'])
        if i is None:
            continue
        t = str(byid[i].get('Type', '')).lower()
        why = ''
        if t in EQUIP_T:  # todo equipamento sai: fora do ARPG e de caixa nova, entra no Arsenal/Relicário/Shadow (abaixo)
            why = 'arpg' if i in arpg_items else 'nova'
            if i not in arpg_items and i not in box_items:
                box = 'shadow' if t == 'shadowgear' else 'arsenal' if t == 'weapon' else 'relicario'
                seed[box].append((i, 1000 if box == 'shadow' else RULE))
                box_items.add(i)
                print(f'  equipamento da loja sem caixa: {i} {byid[i]["Name"]} -> {box}')
        else:
            script = byid[i].get('Script') or ''
            inside = set()
            for gname in re.findall(r'IG_([A-Za-z0-9_]+)', script):
                inside |= {item_id(x) for x in groups.get(gname.upper(), [])}
            inside |= {item_id(d) for d in re.findall(r'getitem\w*\s*"?([A-Za-z0-9_]+)"?', script)}
            if any(x in byid and str(byid[x].get('Type', '')).lower() in EQUIP_T for x in inside if x):
                why = 'pacote'
            if i in CAIXA_PEDRA or i == 6188 or 27421 <= i <= 27426 or (tab['Tab'] == 'Other' and byid[i].get('SubType') == 'Enchant'):
                why = 'encanta'
        cash.append((TABS[tab['Tab']], i, int(row['Price']), why))

# ---------------------------------------------------------------- afixos por tier (cópia do sorteio do ARPG)
# Scripts originais das Caixas ARPG (o mod agora chama caixas_abrir; apply-arpg-caixas.py): cópia em patches/caixas.
arpg_items = {i['Id']: i for i in yaml.safe_load(open(APP / 'patches/caixas/arpg_item_db_mod.yml', encoding='utf-8'))['Body']}
GROUPS = [  # (nome, ids das opções que usam o mesmo intervalo)
    ('stat', (3, 4, 5, 6, 7, 8)), ('atk', (17, 19)), ('atkp', (13, 14, 166)), ('hp', (1, 2)), ('hpp', (9, 10)),
    ('flee', (22,)), ('def', (20, 21)), ('hit', (18,)), ('aspd', (15,)), ('aspdp', (16, 170, 171)), ('crit', (24,)), ('cflee', (23,)),
]
SLOTS = []  # cada slot: (quantas opções, chance de cada uma, ids)
affix = {}
for t in range(1, 7):
    script = arpg_items[54999 + t]['Script']
    slots = [tuple(int(x) for x in m.split(',')) for m in re.findall(r'setarray \.@args\[0\], ([\d, ]+);', script)]
    if not SLOTS:
        SLOTS = [(s[0], s[1], s[2:]) for s in slots]
    elif [(s[0], s[1], s[2:]) for s in slots] != SLOTS:
        sys.exit(f'caixas-gen: os slots de afixo da T{t} mudaram no ARPG; revise o gerador')
    ranges = {}
    for cases, lo, hi in re.findall(r'((?:case \d+:\s*)+)\s*\.@OptVal\[\.@i\] = rand\((\d+), (\d+)\)', script):
        for c in re.findall(r'case (\d+):', cases):
            ranges[int(c)] = (int(lo), int(hi))
    lvl = re.search(r'\.@OptID\[3\] = 500;\s*\.@OptVal\[3\] = rand\((\d+), (\d+)\)', script)
    affix[t] = dict(ranges=[ranges[g[1][0]] for g in GROUPS], lv=(int(lvl.group(1)), int(lvl.group(2))), sp505='505' in script)
    for name, ids in GROUPS:
        if any(ranges.get(i) != ranges[ids[0]] for i in ids):
            sys.exit(f'caixas-gen: intervalos diferentes dentro do grupo {name} na T{t}')


def counts() -> str:
    return ', '.join(f'{k} {len(v)}' for k, v in seed.items())


if '--check' in sys.argv:
    print(counts())
    print('shadows do ARPG', len(arpg_shadows))
    sys.exit(0)

# ---------------------------------------------------------------- caixas_seed.hpp
hpp = [
    '// Gerado por scripts/caixas-gen.py (#683). Não editar à mão: rode o gerador de novo.',
    '// Lista padrão de cada caixa do módulo `caixas` (caixas.hpp). Peso -1 = regra de nível (Arsenal/Relicário).',
    f'// {counts()}',
    '#ifndef MIDGARD_CAIXAS_SEED_HPP',
    '#define MIDGARD_CAIXAS_SEED_HPP',
    '',
    '#include <common/cbasetypes.hpp>',
    '',
    'namespace midgard {',
    '',
    'struct s_caixas_seed_row {',
    '\tconst char* box;',
    '\tint32 item;',
    '\tint32 weight;',
    '};',
    '',
    'inline constexpr s_caixas_seed_row CAIXAS_SEED[] = {',
]
for box, rows in seed.items():
    for k in range(0, len(rows), 6):
        hpp.append('\t' + ' '.join(f'{{"{box}",{i},{w}}},' for i, w in rows[k:k + 6]))
hpp += ['};', '',
        '// Loja de cash padrão (catálogo do mod cash-shop-extended): aba, item, preço e motivo de sair da loja',
        '// ("nova" = vai para caixa nova, "arpg" = já vem no ARPG, "pacote" = traz equipamento/costume, "" = fica).',
        'struct s_caixas_cash_row { int32 tab, item, price; const char* why; };',
        'inline constexpr s_caixas_cash_row CAIXAS_CASH[] = {']
for k in range(0, len(cash), 5):
    hpp.append('	' + ' '.join(f'{{{t},{i},{pr},"{w}"}},' for t, i, pr, w in cash[k:k + 5]))
hpp += ['};', '',
        '// Afixos do ARPG: 4 slots (quantas opções, chance de cada uma em 1/10000, ids) e, por tier 1-6, o intervalo',
        '// de valor de cada grupo de opção, a faixa da redução de nível (opção 500) e se o especial 505 existe.',
        'struct s_caixas_slot { int32 n, chance; int32 ids[10]; };',
        'inline constexpr s_caixas_slot CAIXAS_SLOTS[] = {']
for n, chance, ids in SLOTS:
    hpp.append(f'	{{{n},{chance},{{{",".join(str(i) for i in ids)}}}}},')
hpp += ['};', '/// grupo de intervalo de cada opção (id da opção -> índice em CAIXAS_TIER[t].lo/hi)',
        'inline int32 caixas_group(int32 opt) {', '	switch (opt) {']
for g, (name, ids) in enumerate(GROUPS):
    hpp.append('		' + ' '.join(f'case {i}:' for i in ids) + f' return {g};  // {name}')
hpp += ['		default: return -1;', '	}', '}',
        f'struct s_caixas_tier {{ int32 lo[{len(GROUPS)}], hi[{len(GROUPS)}]; int32 lvlo, lvhi; bool sp505; }};',
        'inline constexpr s_caixas_tier CAIXAS_TIER[7] = {', '	{},']
for t in range(1, 7):
    a = affix[t]
    hpp.append(f'	{{{{{",".join(str(r[0]) for r in a["ranges"])}}}, {{{",".join(str(r[1]) for r in a["ranges"])}}}, '
               f'{a["lv"][0]}, {a["lv"][1]}, {"true" if a["sp505"] else "false"}}},  // T{t}')
hpp += ['};', '', '}  // namespace midgard', '', '#endif  // MIDGARD_CAIXAS_SEED_HPP', '']
(APP / 'third-party/midgard/files/src/map/midgard/caixas_seed.hpp').write_text('\n'.join(hpp), encoding='utf-8')

# ---------------------------------------------------------------- item_db.yml
out = APP / 'patches/caixas/server'
(out / 'db').mkdir(parents=True, exist_ok=True)
yml = ['Header:', '  Type: ITEM_DB', '  Version: 3', 'Body:',
       '  # Caixas novas do épico 50 (scripts/caixas-gen.py). O que sai é sorteado pelo servidor (módulo `caixas`,',
       '  # caixas.hpp) a partir das listas editáveis no Esc → Caixas e Loja, já com os afixos do tier.',
       '  # Sem item para a classe/nível de quem abre: a caixa volta para a mochila.']
for i, (aegis, name, box) in BOXES.items():
    yml += [f'  - Id: {i}', f'    AegisName: {aegis}', f'    Name: {name}', '    Type: Usable', '    Buy: 20', '    Weight: 10',
            '    Script: |', f'      caixas_abrir "{box}", {i};']
yml += ['']  # sem Footer: o apply-caixas-server.py insere os blocos antes do Footer do item_db do rAthena
(out / 'db/item_db.yml').write_text('\n'.join(yml), encoding='utf-8')

print(counts(), '| loja', len(cash), 'itens,', sum(1 for c in cash if c[3]), 'saem')
print('shadows do ARPG', len(arpg_shadows), '| afixos T6', affix[6])
