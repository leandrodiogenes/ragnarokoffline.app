"""Portal comum leva tambem quem esta escondido (#1922).

    python apply-portal-escondido.py <checkout-do-rathena>

No rAthena, o portal `warp` ignora, sem avisar, quem esta em Hiding, Cloaking, Cloaking Exceed,
Chase Walk ou Camouflage; so o `warp2` (trigger_on_hidden) aceita. O jogador pisava no portal e
nada acontecia, e o Auto Caca com "andar escondido" perdia o portal por 60 s.
Decisao do usuario (2027-01-02): o portal comum leva quem esta escondido. Morto continua sem
passar, e o NPC de script que dispara ao pisar (OnTouch_, npc_event) fica como no rAthena.

Um trecho so, em npc.cpp (npc_touch_areanpc). Idempotente; falha alto se o rAthena mudar.
"""
from pathlib import Path
import sys

path = Path(sys.argv[1]) / 'src/map/npc.cpp'
text = path.read_text(encoding='utf-8')
OLD = ("\t\tif ((!nd->trigger_on_hidden && (pc_ishiding(sd) || sd->sc.getSCE(SC_CAMOUFLAGE))) || pc_isdead(sd))\n"
       "\t\t\tbreak; // hidden or dead chars cannot use warps\n")
NEW = ("\t\tif (pc_isdead(sd)) // #1922: escondido tambem passa (no rAthena, so no warp2)\n"
       "\t\t\tbreak; // dead chars cannot use warps\n")

feito = NEW not in text
if feito:
    if text.count(OLD) != 1:
        sys.exit('npc.cpp: regra do portal para escondido nao encontrada (o rAthena mudou?)')
    path.write_text(text.replace(OLD, NEW, 1), encoding='utf-8', newline='\n')
print(f'Portal leva quem esta escondido (#1922): {"aplicado" if feito else "ja estava"}')
