"""Devotion nao copia mais o Defender (#622).

    python apply-devotion-defender.py <checkout-do-rathena>

No rAthena, quem recebe Devotion de um Crusader/Paladino/Royal Guard ganha uma copia dos buffs
de defesa dele (Auto Guard, Defender, Reflect Shield, Endure). A copia do Defender trava a
velocidade de andar em 200 ms por celula (status_calc_speed: speed = max(speed, 200)) e corta
a ASPD: com um companheiro tanque usando Devotion + Defender, o personagem andava 3x mais
devagar ate a Devotion cair. Decisao do usuario (2026-12-14, opcao B): so o Defender deixa de
ser copiado; Auto Guard, Reflect Shield e Endure continuam. Quem lanca o Defender segue com ele.

Os dois caminhos da copia, ambos em status.cpp (status_change_start):
- SC_DEVOTION ao comecar: herda os buffs que o devoto ja tem;
- SC_DEFENDER ao comecar no devoto: repassa para quem ja esta sob a Devotion dele.
Idempotente; falha alto se o trecho do rAthena mudar.
"""
from pathlib import Path
import sys

server = Path(sys.argv[1])
path = server / 'src/map/status.cpp'
text = path.read_text(encoding='utf-8')
MARK = '#622'

PATCHES = [
    (
        'Devotion herda os buffs do devoto',
        "\t\t\t\t\tif( d_sc->getSCE(type2) )\n"
        "\t\t\t\t\t\tstatus_change_start(d_bl, bl, type2, 10000, d_sc->getSCE(type2)->val1,",
        "\t\t\t\t\tif( type2 != SC_DEFENDER && d_sc->getSCE(type2) ) // #622: o Defender herdado deixava o alvo lento\n"
        "\t\t\t\t\t\tstatus_change_start(d_bl, bl, type2, 10000, d_sc->getSCE(type2)->val1,",
    ),
    (
        'Defender repassado aos devotados',
        "\t\t\t\tif (sd) {\n"
        "\t\t\t\t\tmap_session_data *tsd;\n"
        "\t\t\t\t\tint32 i;\n"
        "\t\t\t\t\tfor (i = 0; i < MAX_DEVOTION; i++) { // See if there are devoted characters, and pass the status to them. [Skotlex]\n"
        "\t\t\t\t\t\tif (sd->devotion[i] && (tsd = map_id2sd(sd->devotion[i])))\n"
        "\t\t\t\t\t\t\tstatus_change_start(src,tsd,type,10000,val1,val2,val3,val4,tick,SCSTART_NOAVOID);\n"
        "\t\t\t\t\t}\n"
        "\t\t\t\t}\n",
        "\t\t\t\t// #622: nao repassa o Defender a quem esta sob a Devotion (a copia travava a velocidade em 200).\n",
    ),
]

done = 0
for name, old, new in PATCHES:
    if new in text:
        continue
    if text.count(old) != 1:
        sys.exit(f'status.cpp: trecho "{name}" nao encontrado (o rAthena mudou?)')
    text = text.replace(old, new, 1)
    done += 1
if done:
    path.write_text(text, encoding='utf-8', newline='\n')
print(f'Devotion sem copiar o Defender ({MARK}): {"aplicado" if done else "ja estava"}')
