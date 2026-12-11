"""Fila de eventos do personagem maior (#143).

    python apply-eventqueue.py <checkout-do-rathena>

Com um dialogo de NPC aberto (sd->npc_id), todo evento do jogador (addtimer, OnPCKillEvent,
OnNPCKillEvent...) entra em sd->eventqueue, que no rAthena tem so 2 vagas. O terceiro e
descartado ("player's event queue is full"): cadeias de addtimer que so se rearmam ao disparar
(Caçadas, Bounty, o antigo Auto-ID) paravam ate relogar, e abates do Halloween se perdiam.
16 vagas custam ~800 bytes por jogador (so memoria; nada e salvo nem vai para o char-server).
Idempotente; falha alto se a definicao mudar.
"""
from pathlib import Path
import sys

SIZE = 16
server = Path(sys.argv[1])
path = server / 'src/map/map.hpp'
text = path.read_text(encoding='utf-8')
new = f'#define MAX_EVENTQUEUE {SIZE} // #143: eram 2 (eventos descartados com dialogo aberto)\n'
if new not in text:
    old = '#define MAX_EVENTQUEUE 2\n'
    if text.count(old) != 1:
        sys.exit('map.hpp: "#define MAX_EVENTQUEUE 2" nao encontrado')
    path.write_text(text.replace(old, new, 1), encoding='utf-8', newline='\n')
print(f'fila de eventos do personagem: {SIZE} vagas')
