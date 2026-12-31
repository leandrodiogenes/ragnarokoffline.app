"""Chat novo (épico 11, #321-#325): troca o ChatBox e o ChatBoxSettings do
roBrowser pelos de patches/chat/ e reparte as mensagens do Engine por assunto.

Guia: ro-source/CHAT-PROJECT.md. Idempotente: o build.sh volta o vendor ao
commit limpo antes de aplicar, e cada troca confere se já foi feita.
"""
import json
import re
import shutil

CHAT_FILES = [
    'ChatBox.js', 'ChatBox.html', 'ChatBox.css',
    'ChatChannels.js', 'BalaoFala.js', 'ChatLogView.js', 'ChatLogView.css', 'ChatTabStore.js',
    'FloatingChatWindow.js', 'FloatingChatWindow.css', 'ChatCompleter.js',
]

# Autocompletar @comandos (#328). Fora da lista: protocolo das janelas (nome terminado em
# "ui", dados do client) e o que o catálogo marca como uso interno/técnico.
INTERNAL_COMMANDS = {'cdata', 'mercadodbg', 'wmget', 'wmset', 'wmstatus'}
# Descrição dos nossos comandos (o comentário do ACMD_DEF é curto demais para o jogador).
CUSTOM_TEXT = {
    'caixa': 'Abre a Caixa de Itens',
    'bot': 'Liga, desliga e configura o Auto Caça',
    'autoid': 'Identifica sozinho os itens que você pega (Auto-ID)',
    'kafraslots': 'Mostra ou muda quantos slots cada página da Kafra tem',
    'midgard': 'Núcleo do Midgard: estado, recarregar e ligar módulos (GM)',
}
CATALOG_ROW = re.compile(r'^\| `@([a-z0-9_]+)`(?: \(também ([^)]*)\))? \| ([^|]*)\|(?: ([^|]*)\|)?')


def _internal(name, text=''):
    return (name in INTERNAL_COMMANDS or (name.endswith('ui') and len(name) > 4)
            or 'uso interno' in text or 'uso técnico' in text)


def build_commands(app_root):
    """Lista de @comandos para o Tab do chat: COMMANDS-CATALOG.md (nome, apelidos, descrição,
    acesso) mais os registrados pelos nossos scripts de servidor (ACMD_DEF com comentário)."""
    commands, skipped = {}, set()
    catalog = app_root.parent / 'COMMANDS-CATALOG.md'
    if catalog.exists():
        for line in catalog.read_text(encoding='utf-8').splitlines():
            match = CATALOG_ROW.match(line)
            if not match:
                continue
            name, aliases, col2, col3 = match.groups()
            # Tabela dos nativos: | comando | descrição | acesso |; dos mods: | comando | módulo | descrição |
            native = (col3 or '').strip() in ('Jogador', 'Opcional', 'Elevado')
            text = (col2 if native else (col3 or col2)).strip()
            if _internal(name, text):
                skipped.add(name)
                continue
            access = (col3 or '').strip()
            commands[name] = {
                'n': name,
                'a': re.findall(r'`@([a-z0-9_]+)`', aliases or ''),
                'd': text.rstrip('.'),
                'k': 'player' if access in ('Jogador', 'Opcional') else 'gm' if access == 'Elevado' else 'mod',
            }
    for script in sorted((app_root / 'scripts').glob('apply-*.py')):
        for name, note in re.findall(r'ACMD_DEF\((\w+)\),? *// *([^\'"\n]*)', script.read_text(encoding='utf-8')):
            if name in commands or name in skipped or _internal(name):
                continue
            text = CUSTOM_TEXT.get(name) or note.strip().split(': ', 1)[-1]
            commands[name] = {'n': name, 'a': [], 'd': text, 'k': 'mod'}
    return sorted(commands.values(), key=lambda c: c['n'])
SETTINGS_FILES = ['ChatBoxSettings.js', 'ChatBoxSettings.css']

# Arquivos do Engine que só falam de um assunto: PUBLIC_LOG ("Sistema" genérico)
# vira o filtro do assunto, que o ChatChannels transforma em canal.
FILE_FILTER = {
    'src/Engine/MapEngine/Store.js': 'MARKET',
    'src/Engine/MapEngine/Trade.js': 'MARKET',
    'src/Engine/MapEngine/Rodex.js': 'MAIL',
    'src/Engine/MapEngine/Mail.js': 'MAIL',
    'src/Engine/MapEngine/Friends.js': 'SOCIAL',
    'src/Engine/MapEngine/Guild.js': 'SOCIAL',
    'src/Engine/MapEngine/Bank.js': 'ZENY',
}


def _replace(path, old, new, marker=None, count=1):
    source = path.read_text(encoding='utf-8')
    if (marker or new) in source:
        return
    found = source.count(old)
    if found != count:
        raise RuntimeError(f'chat: esperava {count} trecho(s) em {path}, achei {found}: {old!r}')
    path.write_text(source.replace(old, new), encoding='utf-8', newline='\n')


def apply(root, rb):
    src = root / 'patches/chat'
    chat_dir = rb / 'src/UI/Components/ChatBox'
    settings_dir = rb / 'src/UI/Components/ChatBoxSettings'
    for name in CHAT_FILES:
        shutil.copyfile(src / name, chat_dir / name)
    for name in SETTINGS_FILES:
        shutil.copyfile(src / name, settings_dir / name)
    (chat_dir / 'ChatCommands.json').write_text(
        json.dumps(build_commands(root), ensure_ascii=False, separators=(',', ':')),
        encoding='utf-8', newline='\n')

    # Os comandos "/" do client também entram no Tab: o ProcessCommand passa a listar os seus.
    _replace(rb / 'src/Controls/ProcessCommand.js',
             "\tisEnabled: name => name in CommandStore,",
             "\tisEnabled: name => name in CommandStore,\n"
             "\tlist: () => Object.entries(CommandStore).map(([name, c]) => ({ name, description: c.description || '', aliases: c.aliases || [] })),",
             marker='list: () => Object.entries(CommandStore)')

    engine = rb / 'src/Engine/MapEngine'

    # Item recebido: a linha leva o item inteiro (ícone, raridade, tooltip, soma do loot).
    _replace(engine / 'Item.js',
             "\t\tDB.getMessage(153).replace('%s', getTextItem).replace('%d', pkt.count),\n"
             "\t\tChatBox.TYPE.BLUE,\n\t\tChatBox.FILTER.ITEM\n\t);",
             "\t\tDB.getMessage(153).replace('%s', getTextItem).replace('%d', pkt.count),\n"
             "\t\tChatBox.TYPE.BLUE,\n\t\tChatBox.FILTER.ITEM,\n\t\tnull,\n\t\tfalse,\n"
             "\t\t{ channel: 'loot', kind: 'pickup', item: pkt, count: pkt.count }\n\t);",
             marker="kind: 'pickup'")
    # Equipar / tirar: canal Equipamento (antes iam junto com o loot).
    for message_id in (170, 171):
        source = (engine / 'Item.js').read_text(encoding='utf-8')
        anchor = f"DB.getMessage({message_id}),"
        start = source.find(anchor)
        if start < 0:
            raise RuntimeError(f'chat: Item.js sem a mensagem {message_id}')
        end = source.find(');', start)
        block = source[start:end]
        if 'ChatBox.FILTER.ITEM' in block:
            source = source[:start] + block.replace('ChatBox.FILTER.ITEM', 'ChatBox.FILTER.EQUIP') + source[end:]
            (engine / 'Item.js').write_text(source, encoding='utf-8', newline='\n')

    # Zeny recebido e avisos de chefe.
    _replace(engine / 'Entity.js',
             "ChatBox.addText('You got ' + pkt.level + ' zeny.', ChatBox.TYPE.BLUE, ChatBox.FILTER.ITEM);",
             "ChatBox.addText('You got ' + pkt.level + ' zeny.', ChatBox.TYPE.BLUE, ChatBox.FILTER.ZENY);")
    _replace(engine / 'Entity.js',
             "' is already spawned at ('+pkt.xPos+','+pkt.yPos+')', null, ChatBox.FILTER.PUBLIC_LOG,",
             "' is already spawned at ('+pkt.xPos+','+pkt.yPos+')', null, ChatBox.FILTER.HUNT,")
    _replace(engine / 'Entity.js',
             "ChatBox.addText('Boss monster not found.', ChatBox.TYPE.ERROR, ChatBox.FILTER.PUBLIC_LOG);",
             "ChatBox.addText('Boss monster not found.', ChatBox.TYPE.ERROR, ChatBox.FILTER.HUNT);")

    # Prêmio de MVP: o jogo mandava "Congratulations! The MVP item is" e, noutra linha, só o
    # nome do item (sem ícone, parecia uma coleta repetida). Vira uma linha com o item.
    _replace(engine / 'Entity.js',
             "\tChatBox.addText(DB.getMessage(143), ChatBox.TYPE.BLUE, ChatBox.FILTER.ITEM);\n"
             "\tChatBox.addText(item.identifiedDisplayName, ChatBox.TYPE.BLUE, ChatBox.FILTER.ITEM);",
             "\tChatBox.addText(DB.getMessage(143) + ' ' + (item?.identifiedDisplayName || pkt.ITID), ChatBox.TYPE.BLUE, ChatBox.FILTER.ITEM, null, false,\n"
             "\t\t{ channel: 'loot', kind: 'mvpitem', item: { ITID: pkt.ITID, IsIdentified: 1 } });",
             marker="kind: 'mvpitem'")

    # EXP do abate: a linha leva os números (Base, Job e o @showexp viram uma linha só).
    _replace(engine / 'Entity.js',
             "ChatBox.addText(DB.getMessage(1613).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP);",
             "ChatBox.addText(DB.getMessage(1613).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP, null, false, { kind: 'exp', base: pkt.amount });")
    _replace(engine / 'Entity.js',
             "ChatBox.addText(DB.getMessage(1614).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP);",
             "ChatBox.addText(DB.getMessage(1614).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP, null, false, { kind: 'exp', job: pkt.amount });")

    # Balão em cima do seu personagem: só o que você falou; aviso do servidor fica no chat (#1754, BalaoFala.js).
    importa = "import minhaFala from 'UI/Components/ChatBox/BalaoFala.js';\n"
    for name in ('Main.js', 'Entity.js'):
        _replace(engine / name, "import Session from 'Engine/SessionStorage.js';\n", "import Session from 'Engine/SessionStorage.js';\n" + importa, marker=importa)
    _replace(engine / 'Main.js',
             "ChatBox.FILTER.PUBLIC_CHAT, null, false);\n\n\tif (Session.Entity) {\n\t\tpkt.msg = pkt.msg.replace(",
             "ChatBox.FILTER.PUBLIC_CHAT, null, false);\n\n\tif (Session.Entity && minhaFala(pkt.msg)) {\n\t\tpkt.msg = pkt.msg.replace(")
    _replace(engine / 'Entity.js',
             "\tconst entity = EntityManager.get(pkt.accountID);\n\tif (entity) {\n\t\tentity.dialog.set(pkt.msg);\n\t}\n\tChatBox.addText(pkt.msg, ChatBox.TYPE.PUBLIC,",
             "\tconst entity = EntityManager.get(pkt.accountID);\n\tif (entity && (entity !== Session.Entity || minhaFala(pkt.msg))) {\n\t\tentity.dialog.set(pkt.msg);\n\t}\n\tChatBox.addText(pkt.msg, ChatBox.TYPE.PUBLIC,")

    # Toque no chat é toque de interface, não no chão (#333): o host das janelas do chat leva
    # [data-ui-touch], que o touch.py acrescenta ao seletor do Core/Mobile.js.

    for relative, name in FILE_FILTER.items():
        path = rb / relative
        source = path.read_text(encoding='utf-8')
        if 'ChatBox.FILTER.PUBLIC_LOG' in source:
            path.write_text(source.replace('ChatBox.FILTER.PUBLIC_LOG', f'ChatBox.FILTER.{name}'),
                            encoding='utf-8', newline='\n')

    print('chat: ChatBox novo instalado (canais, abas, linhas ricas, anti-spam)')
