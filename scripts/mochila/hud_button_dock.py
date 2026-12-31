"""Install the shared HUD shortcut layout and the Escape settings entry."""
import shutil


def _insert(path, anchor, addition, marker):
    source = path.read_text(encoding='utf-8')
    if marker in source:
        return
    if source.count(anchor) != 1:
        raise RuntimeError(f'hud_button_dock: missing or ambiguous anchor in {path}: {anchor!r}')
    path.write_text(source.replace(anchor, anchor + addition, 1), encoding='utf-8', newline='\n')


def apply(root, rb):
    dst = rb / 'src/UI/Components/HudButtonDock'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/HudButtonDock.js', dst / 'HudButtonDock.js')
    shutil.copyfile(root / 'patches/HudRadial.js', dst / 'HudRadial.js')   # radial inteiro e edição (épico 42)
    shutil.copyfile(root / 'patches/HudUso.js', dst / 'HudUso.js')   # quantas vezes cada janela foi aberta (#1812)
    shutil.copyfile(root / 'patches/HudLista.js', dst / 'HudLista.js')   # a conta e os formatos da Sempre aberta (#1784)

    map_path = rb / 'src/Engine/MapEngine.js'
    _insert(map_path,
            "import WarehouseManager, { WarehouseManagerIcon } from 'UI/Components/WarehouseManager/WarehouseManager.js';",
            "\nimport HudButtonDock, { settings as HudButtonSettings } from 'UI/Components/HudButtonDock/HudButtonDock.js';",
            "import HudButtonDock, { settings as HudButtonSettings }")
    _insert(map_path, 'WarehouseManagerIcon.prepare();',
            '\n\t\t\tHudButtonSettings.prepare();\n'
            "\t\t\tHudButtonDock.register({ icon: botIcon, label: 'Auto Caça', rank: 1 });\n"
            "\t\t\tHudButtonDock.register({ icon: seloWindowIcon, label: 'Selos', rank: 2 });\n"
            "\t\t\tHudButtonDock.register({ icon: mercadoIcon, label: 'Mercado Central', rank: 3 });\n"
            "\t\t\tHudButtonDock.register({ icon: affixWorkshopIcon, label: 'Oficina de afixos', rank: 4 });\n"
            "\t\t\tHudButtonDock.register({ icon: cacadasIcon, label: 'Caçadas', rank: 5 });\n"
            "\t\t\tHudButtonDock.register({ icon: bountyIcon, label: 'Bounty', rank: 6 });\n"
            "\t\t\tHudButtonDock.register({ icon: sellIcon, label: 'Auto Sell', rank: 7 });\n"
            "\t\t\tHudButtonDock.register({ icon: storeIcon, label: 'Auto Store', rank: 8 });\n"
            "\t\t\tHudButtonDock.register({ icon: WarehouseManagerIcon, label: 'Warehouse Manager · Kafra', rank: 9 });",
            'HudButtonDock.register({ icon: WarehouseManagerIcon')

    _insert(rb / 'src/UI/UIScale.js', '\tWarehouseManager: TOP_LEFT,',
            '\n\tHudButtonSettings: TOP_LEFT,', 'HudButtonSettings: TOP_LEFT')

    escape = rb / 'src/UI/Components/Escape'
    _insert(escape / 'Escape.html',
            '<button class="hotkey" data-background="esc_08a.bmp" data-hover="esc_08b.bmp" data-down="esc_08c.bmp"></button>',
            '\n\t\t<button class="hud-layout" title="Configurar posição e ordem dos atalhos">Atalhos da HUD</button>',
            'class="hud-layout"')
    css_path = escape / 'Escape.css'
    css = css_path.read_text(encoding='utf-8')
    if '#Escape .container .hud-layout' not in css:
        css += '\n#Escape .container .hud-layout { border: 1px solid #8f7748; border-radius: 4px; background: linear-gradient(#59482b,#2e2a24); color: #fff0c8; font: bold 12px Arial; cursor: pointer; }\n'
        css_path.write_text(css, encoding='utf-8', newline='\n')
    _insert(escape / 'Escape.js',
            "\troot.querySelector('.hotkey').addEventListener('click', onToggleShortcutUI);",
            "\n\troot.querySelector('.hud-layout').addEventListener('click', function () {\n"
            "\t\tEscape._host.style.display = 'none';\n"
            "\t\tUIManager.getComponent('HudButtonSettings').open();\n\t});",
            "UIManager.getComponent('HudButtonSettings').open()")
    path = escape / 'Escape.js'
    source = path.read_text(encoding='utf-8')
    source = source.replace('.graphics, .sound, .hotkey, .hooked',
                            '.graphics, .sound, .hotkey, .hud-layout, .hooked')
    path.write_text(source, encoding='utf-8', newline='\n')
    print('installed HudButtonDock and ESC settings')
