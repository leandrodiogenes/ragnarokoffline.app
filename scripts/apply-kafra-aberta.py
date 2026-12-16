"""Kafra aberta nao trava mais o personagem (#770).

    python apply-kafra-aberta.py <checkout-do-rathena>

No rAthena, com o armazem aberto (sd->state.storage_flag) o personagem nao anda, nao ataca, nao usa item,
nao clica em NPC, nao troca nem escreve correio. Decisao do usuario (2026-12-16): tirar essas travas.
Continuam esperando a Kafra fechar so o Auto Store (pagina extra), o Auto Sell e a Reciclagem,
que checam storage_flag no proprio codigo.

- pc.hpp   pc_cant_act2 (e pc_cant_act) deixa de olhar o armazem;
- pc.cpp   pc_isUseitem aceita consumivel;
- trade/mail/clif   troca, correio e leilao abrem;
- clif     as excecoes "armazem aberto pode" saem: com elas, armazem + troca juntos pulariam a trava da TROCA
           (trocar de equipamento com o item na troca). Guardar na Kafra fica barrado com um correio
           sendo escrito, que guarda o indice do item da mochila (troca e conversa com NPC ja barravam).
Idempotente; falha alto se o trecho do rAthena mudar.
"""
from pathlib import Path
import sys

src = Path(sys.argv[1]) / 'src/map'

# arquivo: [(nome, antes, depois, quantas vezes)]
PATCHES = {
    'pc.hpp': [
        ('pc_cant_act2', "sd->state.trading || sd->state.storage_flag || sd->state.prevend",
         "sd->state.trading || sd->state.prevend /* #770: armazem aberto nao trava */", 1),
    ],
    'pc.cpp': [
        ('usar item',
         "\tif (sd->state.storage_flag && item->type != IT_CASH) {\n"
         "\t\tclif_messagecolor(sd, color_table[COLOR_RED], msg_txt(sd,388), false, SELF);\n"
         "\t\treturn false; // You cannot use this item while storage is open.\n"
         "\t}\n",
         "\t// #770: consumivel pode ser usado com o armazem aberto.\n", 1),
    ],
    'trade.cpp': [
        ('troca com companheiro',
         "sd->state.buyingstore || sd->state.storage_flag ||\n\t\t\ttarget_sd->state.vending || target_sd->state.buyingstore || target_sd->state.storage_flag) {",
         "sd->state.buyingstore || // #770\n\t\t\ttarget_sd->state.vending || target_sd->state.buyingstore) {", 1),
        ('aceitar troca',
         "sd->state.buyingstore || sd->state.storage_flag ||\n\t\ttsd->npc_id || tsd->state.vending || tsd->state.buyingstore || tsd->state.storage_flag) { // Fail",
         "sd->state.buyingstore || // #770\n\t\ttsd->npc_id || tsd->state.vending || tsd->state.buyingstore) { // Fail", 1),
    ],
    'mail.cpp': [
        ('abrir correio', "\tif( sd->state.storage_flag || sd->state.vending || sd->state.buyingstore || sd->state.trading )",
         "\tif( sd->state.vending || sd->state.buyingstore || sd->state.trading ) // #770", 1),
    ],
    'clif.cpp': [
        ('equipar/desequipar', "\t} else if (sd->state.storage_flag || sd->sc.opt1)\n",
         "\t} else if (sd->sc.opt1 && !sd->state.trading) // #770\n", 2),
        ('habilidade em si', " &&\n\t\t!(sd->state.storage_flag && (inf&INF_SELF_SKILL))) //SELF skills can be used with the storage open, issue: 8027\n",
         ") // #770: o armazem aberto nao trava habilidade\n", 1),
        ('menu do Teleport', "pc_cant_act( sd ) && !sd->state.storage_flag && p->skill_id != AL_TELEPORT",
         "pc_cant_act( sd ) /* #770 */ && p->skill_id != AL_TELEPORT", 1),
        ('escrever correio', "\tif( sd->state.storage_flag || sd->state.mail_writing || sd->state.trading ){",
         "\tif( sd->state.mail_writing || sd->state.trading ){ // #770", 1),
        ('leilao', "\tif( sd->state.storage_flag || sd->state.vending || sd->state.buyingstore || sd->state.trading )",
         "\tif( sd->state.vending || sd->state.buyingstore || sd->state.trading ) // #770", 1),
        ('guardar na Kafra', "\tif (pc_istrading(sd))\n\t\treturn;\n\n\titem_index = RFIFOW(fd,info->pos[0])-2;\n\titem_amount = RFIFOL(fd,info->pos[1]);\n",
         "\tif (pc_istrading(sd))\n\t\treturn;\n"
         "\tif (sd->state.mail_writing) { // #770: o anexo guarda o indice do item\n"
         "\t\tclif_displaymessage(fd, \"Termine ou feche o correio antes de guardar itens.\");\n"
         "\t\treturn;\n\t}\n\n"
         "\titem_index = RFIFOW(fd,info->pos[0])-2;\n\titem_amount = RFIFOL(fd,info->pos[1]);\n", 1),
    ],
}

ready = {}
for name, patches in PATCHES.items():
    path = src / name
    text = original = path.read_text(encoding='utf-8')
    for label, old, new, times in patches:
        if text.count(new) == times and text.count(old) == (new.count(old) * times):
            continue
        if text.count(old) != times:
            sys.exit(f'{name}: trecho "{label}" achado {text.count(old)}x, esperado {times}x (o rAthena mudou?)')
        text = text.replace(old, new)
    if text != original:
        ready[path] = text
for path, text in ready.items():
    path.write_text(text, encoding='utf-8', newline='\n')
print('Kafra aberta sem travas (#770): ' + (', '.join(p.name for p in ready) if ready else 'ja estava'))
