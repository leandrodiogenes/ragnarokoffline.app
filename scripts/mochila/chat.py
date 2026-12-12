"""Chat novo (épico 11, #321-#325): troca o ChatBox e o ChatBoxSettings do
roBrowser pelos de patches/chat/ e reparte as mensagens do Engine por assunto.

Guia: ro-source/CHAT-PROJECT.md. Idempotente: o build.sh volta o vendor ao
commit limpo antes de aplicar, e cada troca confere se já foi feita.
"""
import shutil

CHAT_FILES = [
    'ChatBox.js', 'ChatBox.html', 'ChatBox.css',
    'ChatChannels.js', 'ChatLogView.js', 'ChatLogView.css', 'ChatTabStore.js',
    'FloatingChatWindow.js', 'FloatingChatWindow.css',
]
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

    # EXP do abate: a linha leva os números (Base, Job e o @showexp viram uma linha só).
    _replace(engine / 'Entity.js',
             "ChatBox.addText(DB.getMessage(1613).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP);",
             "ChatBox.addText(DB.getMessage(1613).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP, null, false, { kind: 'exp', base: pkt.amount });")
    _replace(engine / 'Entity.js',
             "ChatBox.addText(DB.getMessage(1614).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP);",
             "ChatBox.addText(DB.getMessage(1614).replace('%d', pkt.amount), ChatBox.TYPE.INFO, ChatBox.FILTER.EXP, null, false, { kind: 'exp', job: pkt.amount });")

    for relative, name in FILE_FILTER.items():
        path = rb / relative
        source = path.read_text(encoding='utf-8')
        if 'ChatBox.FILTER.PUBLIC_LOG' in source:
            path.write_text(source.replace('ChatBox.FILTER.PUBLIC_LOG', f'ChatBox.FILTER.{name}'),
                            encoding='utf-8', newline='\n')

    print('chat: ChatBox novo instalado (canais, abas, linhas ricas, anti-spam)')
