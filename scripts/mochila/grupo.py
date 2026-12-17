"""Grupo de personagens da conta, F0 (épico 55, #786). Estudo: ro-source/docs/grupo-personagens/ESTUDO.md.

Copia patches/GrupoTroca.js para src/UI/Components/GrupoTroca/ e liga:
- MapEngine: importa o componente (registra no UIManager).
- ExtensionBridge: `@@event grupo ...` vai para GrupoTroca.serverEvent (troca do "eu" depois do `@grupo trocar`).
Roda depois de troca.py (âncora do import). Idempotente.
"""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/GrupoTroca'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches' / 'GrupoTroca.js', dst / 'GrupoTroca.js')
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import TrocaPersonagem from 'UI/Components/TrocaPersonagem/TrocaPersonagem.js';",
             "\nimport 'UI/Components/GrupoTroca/GrupoTroca.js'; // grupo de personagens (#786): registra o componente",
             "UI/Components/GrupoTroca/GrupoTroca.js"),
            ("\t\tTrocaPersonagem.onMapReady(); // fim de uma troca rápida (#435)",
             "\n\t\tUIManager.getComponent('GrupoTroca')?.onMapReady?.(); // direção de antes da troca do grupo (#786)",
             "getComponent('GrupoTroca')?.onMapReady"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("        if (command === 'bountyui') component('BountyWindow')?.serverEvent?.(text);",
             "\n        if (command === 'grupo') component('GrupoTroca')?.serverEvent?.(text); // troca de personagem do grupo (#786)",
             "component('GrupoTroca')?.serverEvent"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('grupo: troca do "eu" do grupo de personagens (F0) installed')
