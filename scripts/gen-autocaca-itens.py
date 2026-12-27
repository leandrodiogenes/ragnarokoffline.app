"""Gera a tabela de consumíveis do Auto Caça a partir do banco de itens do servidor.

    python gen-autocaca-itens.py <checkout-do-rathena> [saida.hpp]

Rodar de novo só quando o banco de itens do rAthena mudar. O resultado é versionado:
third-party/autocaca/files/src/map/autocaca/autocaca_itens.hpp

Só entra item de script simples (cura, status, efeito visual). Quatro usos:
  HP/SP  cura. AUTO = o modo "qualquer poção compatível" pode beber. Cura em porcentagem
         (Semente de Yggdrasil, bolos de evento) e Geleia Real só quando escolhidas a dedo.
  VEL    poção de velocidade (aba Consumíveis, "Poções de velocidade").
  BUF    os demais buffs por item (comidas, ATK/MATK, HIT/FLEE...).
  As poções de cura da Alquimia (patches/cozinha, #1347) entram também: as de um só tipo com AUTO; as que enchem HP e SP, só escolhidas.
  EXP    bônus de EXP e de drop (manuais e chicletes, qualquer que seja o nome). Ganha dos outros usos.
"""
from pathlib import Path
import re
import sys

import yaml

root = Path(sys.argv[1])
out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[1] / 'third-party/autocaca/files/src/map/autocaca/autocaca_itens.hpp'

FULL = {607}             # categoria própria: "Recuperação total"
ONLY_CHOSEN = {526}      # Geleia Real: cura status, cara demais para beber sozinho
# O que o bot já bebia sozinho antes desta tabela continua automático, mesmo sendo comida de algum pet (Maçã, Leite...).
ALWAYS_AUTO = {501, 502, 503, 504, 505, 507, 508, 509, 510, 512, 513, 514, 515, 516, 517, 518, 519, 520, 521, 522, 529, 530, 531,
    532, 533, 534, 535, 538, 539, 544, 545, 546, 547, 548, 550, 551, 569, 578}
VEL = {'SC_ASPDPOTION0', 'SC_ASPDPOTION1', 'SC_ASPDPOTION2', 'SC_ATTHASTE_CASH', 'SC_SPEEDUP1'}
EXP = {'SC_EXPBOOST', 'SC_JEXPBOOST', 'SC_ITEMBOOST'}
BUF = {f'SC_{s}FOOD' for s in 'STR AGI VIT DEX INT LUK HIT FLEE BATK WATK MATK CRI'.split()}
BUF |= {f'SC_FOOD_{s}_CASH' for s in 'STR AGI VIT DEX INT LUK'.split()}
BUF |= {'SC_' + s for s in '''ATKPOTION MATKPOTION INCCRI DEF_RATE MDEF_RATE INCHEALRATE SPCOST_RATE INCREASE_MAXHP INCREASE_MAXSP
    S_LIFEPOTION M_LIFEPOTION L_LIFEPOTION G_LIFEPOTION S_MANAPOTION LIMIT_POWER_BOOSTER INFINITY_DRINK COMBAT_PILL ALMIGHTY
    SAVAGE_STEAK COCKTAIL_WARG_BLOOD MINOR_BBQ SIROMA_ICE_TEA DROCERA_HERB_STEAMED PUTTI_TAILS_NOODLES ACARAJE ULTIMATECOOK
    BOOST500 FULL_SWING_K MANA_PLUS MUSTLE_M LIFE_FORCE_F VITATA_500 EXTRACT_SALAMINE_JUICE EXTRACT_WHITE_POTION_Z
    PROMOTE_HEALTH_RESERCH ENERGY_DRINK_RESERCH VITALIZE_POTION MENTAL_POTION MYSTICPOWDER
    SKF_MATK SKF_ATK SKF_ASPD SKF_CAST ARMOR_ELEMENT_FIRE ARMOR_ELEMENT_WATER ARMOR_ELEMENT_EARTH ARMOR_ELEMENT_WIND'''.split()}
BAD = {'SC_' + s for s in '''STUN FREEZE BLIND CURSE POISON DPOISON SILENCE CONFUSION BLEEDING SLEEP STONE HALLUCINATION SLOWDOWN
    STOMACHACHE SPARKCANDY MAGICCANDY DECREASEAGI ELEMENTALCHANGE'''.split()}
PLAIN = {'itemheal', 'percentheal', 'sc_start', 'sc_start2', 'sc_start4', 'sc_end', 'specialeffect2', 'specialeffect', 'skilleffect', 'showscript'}


pets = yaml.load((root / 'db/re/pet_db.yml').read_text(encoding='utf-8'), yaml.CSafeLoader)['Body']
PET_FOOD = {p.get('FoodItem') for p in pets} | {'Pet_Food'}


# Efeitos que se apagam um ao outro (EndOnStart do status.yml): para o bot, são o mesmo efeito.
STATS = ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK']
GROUP = {f'SC_FOOD_{s}_CASH': f'SC_{s}FOOD' for s in STATS}


def many(item):
    """Item que dá três efeitos ou mais (banquetes, Almighty...): todos, já agrupados. O bot só o usa com todos livres."""
    script = re.sub(r'/\*.*?\*/|//[^\n]*', '', item.get('Script') or '', flags=re.S)
    found = []
    for sc in re.findall(r'sc_start\d?\s+(SC_\w+)', script):
        for one in ([f'SC_{s}FOOD' for s in STATS] + ['SC_ALMIGHTY']) if sc == 'SC_ULTIMATECOOK' else [GROUP.get(sc, sc)]:
            if one in BUF and one not in found:
                found.append(one)
    return found if len(found) >= 3 else []


def split_args(text):
    """Separa por vírgula fora de parênteses: "rand(45,65),0" -> ["rand(45,65)", "0"]."""
    parts, depth, cur = [], 0, ''
    for c in text:
        depth += (c == '(') - (c == ')')
        if c == ',' and depth == 0:
            parts.append(cur.strip())
            cur = ''
        else:
            cur += c
    return parts + [cur.strip()]


def classify(item):
    script = re.sub(r'/\*.*?\*/|//[^\n]*', '', item.get('Script') or '', flags=re.S)
    flags, status, harm, percent = set(), '', False, False
    for line in script.split(';'):
        line = ' '.join(line.split())
        if not line:
            continue
        m = re.match(r'(\w+)\s*(.*)$', line)
        if not m or m[1] not in PLAIN:
            return None
        args = split_args(m[2])
        if m[1] in ('itemheal', 'percentheal'):
            if any(a.startswith('-') for a in args):
                return None
            percent |= m[1] == 'percentheal'
            flags |= {k for k, a in zip(('HP', 'SP'), args) if a != '0'}
        elif m[1].startswith('sc_start'):
            harm |= args[0] in BAD
            if args[0] in EXP and status not in EXP:
                status = args[0]
            elif not status and args[0] in VEL | BUF:
                status = args[0]
            elif args[0] not in VEL | BUF | EXP:
                flags.add('OTHER')
    if harm:
        return None
    if status:
        return {'EXP' if status in EXP else 'VEL' if status in VEL else 'BUF'}, status
    if item.get('Type') != 'Healing' or not flags & {'HP', 'SP'} or 'OTHER' in flags:
        return None
    if item['Id'] in ALWAYS_AUTO or not (percent or item['Id'] in ONLY_CHOSEN or item['AegisName'] in PET_FOOD):
        flags.add('AUTO')
    return flags, ''


consts = (root / 'src/map/status.hpp').read_text(encoding='utf-8')
rows, multi = {}, {}
for name in ('item_db_regional.yml', 'item_db_usable.yml', 'item_db_etc.yml'):
    for item in yaml.load((root / 'db/re' / name).read_text(encoding='utf-8'), yaml.CSafeLoader).get('Body') or []:
        if item['Id'] in FULL or item.get('Type') not in ('Healing', 'Usable', 'DelayConsume', 'Cash'):
            continue
        got = classify(item)
        if got:
            if got[1] and not re.search(rf'\b{got[1]}\b', consts):
                sys.exit(f'status desconhecido: {got[1]}')
            rows[item['Id']] = (*got, item['AegisName'])
            if 'BUF' in got[0] and (all_sc := many(item)):
                multi[item['Id']] = (all_sc, item['AegisName'])

own = Path(__file__).parents[1] / 'patches/cozinha/server/db/item_db.yml'
for item in yaml.load(own.read_text(encoding='utf-8'), yaml.CSafeLoader)['Body']:
    if item['Type'] == 'Healing':
        flags = {k for k, n in zip(('HP', 'SP'), re.fullmatch(r'percentheal (\d+),(\d+);\s*', item['Script']).groups()) if n != '0'}
        rows[item['Id']] = (flags | ({'AUTO'} if len(flags) == 1 else set()), '', item['AegisName'])

text = ['// Gerado por scripts/gen-autocaca-itens.py a partir do item_db do rAthena. Não edite à mão.', '#pragma once', '',
        '#include "../status.hpp"', '', 'namespace autocaca_itens {', '',
        'enum : uint8 { HP = 1, SP = 2, AUTO = 4, VEL = 8, BUF = 16, EXP = 32 };',
        'struct Row { int32 id; uint8 flags; sc_type sc; };', '', '// Em ordem de id (busca binária).', 'inline const Row ROWS[] = {']
for i, (flags, status, name) in sorted(rows.items()):
    f = ' | '.join(k for k in ('HP', 'SP', 'AUTO', 'VEL', 'BUF', 'EXP') if k in flags)
    text.append(f'\t{{ {i}, {f}, {status or "SC_NONE"} }}, // {name}')
size = max(len(v[0]) for v in multi.values())
text += ['};', '', '// Itens de três efeitos ou mais: o bot só usa com todos livres, para não apagar outro prato (#1252). SC_NONE fecha a lista.',
         f'struct Multi {{ int32 id; sc_type sc[{size + 1}]; }};', 'inline const Multi MULTI[] = {']
for i, (all_sc, name) in sorted(multi.items()):
    text.append(f'\t{{ {i}, {{ {", ".join(all_sc)}, SC_NONE }} }}, // {name}')
text += ['};', '', '} // namespace autocaca_itens', '']
out.write_text('\n'.join(text), encoding='utf-8', newline='\n')
for k in ('HP', 'SP', 'AUTO', 'VEL', 'BUF', 'EXP'):
    print(k, sum(k in r[0] for r in rows.values()))
