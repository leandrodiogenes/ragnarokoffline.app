"""Editor de monstros no jogo (épico 66, #1046 a #1049) no client. Roda depois do editor_itens.py e antes do menu_esc.py.

- UI/Components/MobEditor/: janela (só GM 99), abas Ficha, Atributos (contas em MobMath) e Drops e a conta do prêmio de MVP, de patches/editor-monstros/.
  Aba Sons (#1224): MobSoundPane e MobArt. UI/Components/SoundKit/ (ouvir, cortar e converter um som, reutilizável) vem de patches/sound-kit/.
  O que as duas janelas de edição têm em comum (MobPicker, ItemPicker, DropRate, ItemEditLive, StudioSend) mora em UI/Components/ItemEditor/.
- DB/Monsters/MobLook.js: nome, desenho e tamanho trocados (#1049), lidos pelo EntityView (corpo, tamanho, sombra), pela aura e pelo
  JobClassification (31.000 a 31.999 = monstro criado, #1048). MobLive (todo jogador) busca a lista e ouve `@@event mobvisual`.
- MapEngine: prepara a janela e a reabre a cada mapa pronto (o teleporte desmonta tudo).
- ExtensionBridge: transporte @mobedui (ponte por pacote). O aviso de mudança é o mesmo do Editor de itens (`@@event itemedit ... drops`).
- Atalho no HotkeyHub e cartão no Esc: o próprio MobEditorWindow. Clique no monstro da aba Onde cai: globalThis.__mobEditor.open.
Servidor: módulo Midgard `mobedit` (third-party/midgard/.../mobedit.hpp). Plano: ro-source/docs/editor-monstros/PLANO.md.
"""
from pathlib import Path
import shutil

from selo import add_after


def swap(s, old, new, marker, path):
    """Troca `old` por `new` uma vez; sem efeito se `marker` já está lá."""
    if marker in s:
        return s
    if s.count(old) != 1:
        raise SystemExit(f'editor_monstros: {path}: esperava 1x {old!r}, achei {s.count(old)}')
    return s.replace(old, new)


def renew(s, old, new, marker, path):
    """Atualiza um trecho que uma versão anterior deste instalador deixou no vendor; sem ele (ou já novo), nada a fazer."""
    return s if marker and marker in s else s.replace(old, new)

FILES = ('MobEditorWindow.js', 'MobFichaPane.js', 'MobAttrPane.js', 'MobMath.js', 'MobDropsPane.js', 'PrizeOdds.js', 'MobExtra.js',
         'MobVisualPane.js', 'MobWherePane.js', 'NovoMonstro.js', 'MobLive.js', 'MobLuta.js', 'MobSkillPane.js', 'MobBossPane.js', 'MobFx.js', 'PonteMonstro.js', 'MobArt.js',
         'MobSoundPane.js', 'MobStudio.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/MobEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-monstros' / name, dst / name)
    kit = rb / 'src/UI/Components/SoundKit'
    kit.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/sound-kit/SoundKit.js', kit / 'SoundKit.js')
    shutil.copyfile(root / 'patches/editor-monstros/MobLook.js', rb / 'src/DB/Monsters/MobLook.js')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import ItemEditorWindow from 'UI/Components/ItemEditor/ItemEditorWindow.js'; // editor de itens (#930)",
             "\nimport MobEditorWindow from 'UI/Components/MobEditor/MobEditorWindow.js'; // editor de monstros (#1046)", 'MobEditor/MobEditorWindow.js'),
            (add_after, '\t\t\tItemEditorWindow.prepare();', '\n\t\t\tMobEditorWindow.prepare();', 'MobEditorWindow.prepare();'),
            (add_after, '\t\tItemEditorWindow.mapReady?.(); // editor de itens (#929)', '\n\t\tMobEditorWindow.mapReady?.(); // editor de monstros (#1046)', 'MobEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "        if (command === 'itemedit') component('ItemEditorWindow')?.serverEvent?.(text);",
             "\n        if (command === 'mobvisual') component('MobEditorWindow')?.serverEvent?.(text);", "command === 'mobvisual'"),
            (add_after, "        if (command === 'mobvisual') component('MobEditorWindow')?.serverEvent?.(text);",
             "\n        if (command === 'mobfase') component('MobEditorWindow')?.phaseEvent?.(text);", "command === 'mobfase'"),
            (add_after, "    component('ItemEditorWindow')" + request, "\n    component('MobEditorWindow')" + request, "component('MobEditorWindow')?.setTransport"),
        ],
        'src/DB/Jobs/JobClassification.js': [
            (swap, "(jobid > 22313 && jobid < 22322)\n", "(jobid > 22313 && jobid < 22322) ||\n\t\t(jobid >= 31000 && jobid <= 31999) // criados no Editor de monstros (#1048)\n", '31999'),
        ],
        'src/Renderer/Entity/EntityView.js': [
            (add_after, "import MonsterSizeEffect from 'DB/Monsters/MonsterSizeEffect.js';", "\nimport MobLook from 'DB/Monsters/MobLook.js'; // Editor de monstros (#1049)", 'MobLook.js'),
            (renew, 'MonsterSizeEffect.getSize(MobLook.art(job)) || 1);', 'MonsterSizeEffect.getSize(MobLook.art(job)) || 1, this.GID);', 'this.GID);'),
            (swap, 'this._championSize = MonsterSizeEffect.getSize(job) || 1;', 'this._championSize = MobLook.size(job, MonsterSizeEffect.getSize(MobLook.art(job)) || 1, this.GID);', 'MobLook.size('),
            (swap, 'ShadowFactor.get(job));', 'ShadowFactor.get(MobLook.art(job)));', 'ShadowFactor.get(MobLook'),
        ],
        'src/Engine/MapEngine/Entity.js': [
            # os efeitos agora se resolvem no MonsterSizeEffect; desfaz a 1ª versão num vendor que já a recebeu
            (renew, "\nimport MobLook from 'DB/Monsters/MobLook.js'; // Editor de monstros (#1049)", '', None),
            (renew, 'Effects(MobLook.art(pkt.job),', 'Effects(pkt.job,', None),
            (renew, 'Effects(MobLook.art(entity._effectiveJob || entity._job),', 'Effects(entity._effectiveJob || entity._job,', None),
        ],
        'src/DB/Monsters/MonsterSizeEffect.js': [
            (add_after, "import ParsedTableCache from 'DB/Loaders/ParsedTableCache.js';", "\nimport MobLook from 'DB/Monsters/MobLook.js'; // Editor de monstros (#1049, #1051)", 'MobLook.js'),
            (swap, "/**\n * CChampionMonsterMgr::ApplyEffects: start", "/** Editor de monstros: efeitos da fase, os trocados do monstro ou os do jogo (do dono do desenho). */\nexport const effectsOf = (job, gid) => MobLook.effects(job, gid) || getEffects(MobLook.art(job));\n\n/**\n * CChampionMonsterMgr::ApplyEffects: start", 'export const effectsOf'),
            (swap, '	const effects = getEffects(job);\n	if (!entity ||', '	const effects = effectsOf(job, entity?.GID);\n	if (!entity ||', 'effectsOf(job, entity?.GID)'),
            (swap, 'for (const effectId of getEffects(job)) {', 'for (const effectId of effectsOf(job, gid)) {', 'of effectsOf(job, gid)'),
            (swap, 'export default {\n	FILES,', 'export default {\n	effectsOf,\n	FILES,', '	effectsOf,\n'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tItemEditorWindow: TOP_LEFT,', '\n\tMobEditorWindow: TOP_LEFT,', 'MobEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Editor de monstros (janela, ficha, atributos, aparência, drops, mapas) (#1046 a #1049)')
