"""Gera os dados fixos da Cash Shop nova (#681, épico 49).

Saídas (commitadas; rodar de novo quando o catálogo da loja ou o item_db mudarem):
  third-party/midgard/files/src/map/midgard/cashshop_seed.hpp   abas padrão e a aba de cada item do catálogo
  patches/cashshop/CashShopConteudo.json                        o que cada caixa do catálogo dá: {id: [[item, qtd, chance%], ...]}

Fontes (só leitura):
  - patches/caixas/item_cash_mod.yml (catálogo padrão da loja, o mesmo do CAIXAS_CASH)
  - vendor/rathena/db/re/item_db_*.yml e item_group_db.yml (nome, tipo e script de cada item)
  - ro-source/docs/cashshop/dados.js: as abas que o usuário aprovou na prévia (itens à venda em 2026-12-16).
    Os outros itens do catálogo (tirados hoje, podem voltar) seguem a mesma regra (`cat`), pelo nome do item_db.

As abas no servidor ficam na tabela midgard_caixas_cashcat (o GM muda tudo pela janela); este seed só vale na 1ª vez.
Nome da aba vai codificado como no ClientData (encodeURIComponent): o pedido de chat não leva acento nem espaço.
Doc: ro-source/CAIXAS-PROJECT.md → "Cash Shop nova".
"""
import glob
import json
import re
import urllib.parse
from pathlib import Path

import yaml

APP = Path(__file__).resolve().parent.parent
SRC = APP.parent
DB = APP / 'vendor/rathena/db/re'

CATS = [  # id, chave, nome (ordem = ids estáveis no banco)
    (1, 'consumivel', 'Consumíveis'), (2, 'scroll', 'Scrolls de skill'), (3, 'refino', 'Refino'),
    (4, 'encanto', 'Encantamentos'), (5, 'caixa', 'Caixas e pacotes'), (6, 'pet', 'Pets'), (7, 'visual', 'Visual'),
    (8, 'utilidade', 'Utilidade'), (9, 'material', 'Materiais e moedas'),
]
CAT_ID = {k: i for i, k, _ in CATS}
SCROLL = {12215, 12216, 12217, 12218, 12219, 12220, 14512, 14513, 14514, 12329, 12806}
UTIL = {12887, 16418, 12622, 25793, 7776, 7622, 6046, 6959, 6606, 6188, 14545, 23144}
MATERIAL = {714, 969, 989, 7228, 6919, 25155, 25669, 25723, 1000325, 1000326, 1000327, 1000328}
REFINO = re.compile(r'Certificate|Refine|Refining|Oridecon|Elunium|Bradium|Carnium|Etherium|Etherdeocon|Blacksmith|'
                    r'Hero\'s Weapon Modification|Great Hero|Remodeling Cube|Reinforcement|Enhancer|Etel Dust')
CAIXA = re.compile(r'Care Package|OCP|Card Album|Card Pack|Sealed Seal Card|Hunting Box|Groove Pack|Balloon Scroll|Kachua')


def cat(iid: int, tab: int, name: str, typ: str) -> str:
    """Mesma regra da prévia (docs/cashshop/gerar_preview.py)."""
    if tab == 0:
        return 'visual'
    if typ == 'Petegg':
        return 'pet'
    if iid in SCROLL:
        return 'scroll'
    if iid in UTIL or 'Clear Ticket' in name:
        return 'utilidade'
    if iid in MATERIAL:
        return 'material'
    if 'Stone' in name and 'Box' in name:
        return 'encanto'
    if CAIXA.search(name):
        return 'caixa'
    if REFINO.search(name):
        return 'refino'
    if typ == 'Card':
        return 'encanto'
    return 'consumivel'


byid, byaeg = {}, {}
for f in glob.glob(str(DB / 'item_db_*.yml')):
    for i in yaml.safe_load(open(f, encoding='utf-8'))['Body']:
        byid[i['Id']] = i
        byaeg[i['AegisName']] = i
groups = {g['Group']: g for g in yaml.safe_load(open(DB / 'item_group_db.yml', encoding='utf-8'))['Body']}


def item_id(x):
    if isinstance(x, int):
        return x
    i = byaeg.get(x)
    return i['Id'] if i else None


def conteudo(script: str):
    """[[id, qtd, chance%], ...] do que o item dá ao abrir: cadeia rand/getitem, getitem direto ou getgroupitem."""
    script = script or ''
    out = []
    g = re.search(r'getgroupitem\(IG_(\w+)\)', script)
    if g and g.group(1) in groups:
        for sg in groups[g.group(1)]['SubGroups']:
            lst = [x for x in sg.get('List', []) if item_id(x['Item'])]
            tot = sum(x.get('Rate', 0) for x in lst) or 1
            for x in lst:
                ch = 100.0 if sg['SubGroup'] == 0 else 100.0 * x.get('Rate', 0) / tot
                out.append([item_id(x['Item']), x.get('Amount', 1), round(ch, 2)])
        return out
    r = re.search(r'rand\((\d+)\)', script)
    if r:
        n, prev = int(r.group(1)), 0
        for lim, i, q in re.findall(r'<\s*(\d+)\)\s*getitem\s+(\d+)\s*,\s*(\d+)', script):
            out.append([int(i), int(q), round(100.0 * (int(lim) - prev) / n, 2)])
            prev = int(lim)
        last = re.search(r'else\s+getitem\s+(\d+)\s*,\s*(\d+)\s*;\s*(//.*)?\s*$', script.strip())
        if last:
            out.append([int(last.group(1)), int(last.group(2)), round(100.0 * (n - prev) / n, 2)])
        return out
    for i, q in re.findall(r'^\s*getitem\s+(\d+)\s*,\s*(\d+)', script, re.M):
        out.append([int(i), int(q), 100.0])
    return out


def main() -> None:
    shop = yaml.safe_load(open(APP / 'patches/caixas/item_cash_mod.yml', encoding='utf-8'))['Body']
    tab_of = {}
    for t in shop:
        tab = {'New': 0, 'Hot': 1, 'Limited': 2, 'Rental': 3, 'Permanent': 4, 'Scrolls': 5, 'Consumables': 6, 'Other': 7}.get(t['Tab'], 7)
        for it in t.get('Items', []):
            i = item_id(it['Item'])
            if i is not None:
                tab_of.setdefault(i, tab)

    aprovado = {}
    dados = SRC / 'docs/cashshop/dados.js'
    if dados.exists():
        txt = dados.read_text(encoding='utf-8')
        itens = json.loads(txt.split('window.ITENS = ', 1)[1].split(';\n', 1)[0])
        aprovado = {o['id']: o['c'] for o in itens}
        nomes = {o['id']: o['n'] for o in itens}
    else:
        nomes = {}

    rows, cont = [], {}
    for i, tab in sorted(tab_of.items()):
        db = byid.get(i, {})
        c = aprovado.get(i) or cat(i, tab, db.get('Name', ''), db.get('Type', ''))
        # fora da loja hoje e sem regra que pegue (equipamento tirado, #698): "Sem aba", o GM decide se voltar
        rows.append((i, CAT_ID[c] if i in aprovado or c != 'consumivel' else 0))
        x = conteudo(db.get('Script'))
        if x:
            cont[str(i)] = x

    # ícone padrão de cada aba: o 1º item à venda (nome em ordem alfabética), como na prévia
    icon = {}
    for i, c in sorted(aprovado.items(), key=lambda kv: nomes.get(kv[0], '').lower()):
        icon.setdefault(CAT_ID[c], i)

    out = APP / 'third-party/midgard/files/src/map/midgard/cashshop_seed.hpp'
    lines = [
        '// Gerado por scripts/cashshop-gen.py (Cash Shop nova, #681). Não editar à mão.',
        '// Abas padrão da loja (id, nome codificado como encodeURIComponent, ícone) e a aba de cada item do catálogo.',
        '// Só vale na 1ª vez (tabela midgard_caixas_cashcat vazia); depois o GM muda tudo pela janela.',
        '#pragma once',
        '',
        '#include <common/cbasetypes.hpp>',
        '',
        'struct s_cashcat_seed { int32 id; const char* name; int32 icon; };',
        'inline constexpr s_cashcat_seed CASHCAT_SEED[] = {',
    ]
    for cid, _k, name in CATS:
        lines.append(f'\t{{{cid}, "{urllib.parse.quote(name, safe="")}", {icon.get(cid, 0)}}},  // {name}')
    lines += ['};', '', 'struct s_cashcat_item { int32 item, cat; };', 'inline constexpr s_cashcat_item CASHCAT_ITEMS[] = {']
    com_aba = [(i, c) for i, c in rows if c]  # sem linha = "Sem aba"
    for k in range(0, len(com_aba), 8):
        lines.append('\t' + ' '.join(f'{{{i},{c}}},' for i, c in com_aba[k:k + 8]))
    lines += ['};', '']
    out.write_text('\n'.join(lines), encoding='utf-8', newline='\n')

    js = APP / 'patches/cashshop/CashShopConteudo.json'
    js.parent.mkdir(parents=True, exist_ok=True)
    js.write_text(json.dumps(cont, separators=(',', ':')), encoding='utf-8', newline='\n')
    from collections import Counter
    print(f'cashshop-gen: {len(rows)} itens do catálogo, {len(cont)} com conteúdo;',
          dict(Counter(c for _, c in rows)), f'{len(aprovado)} da prévia aprovada')


if __name__ == '__main__':
    main()
