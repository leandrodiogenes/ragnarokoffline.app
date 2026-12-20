"""Céu e nuvens (épico 63, #957-#960) no client.

- Renderer/Effects/Ceu/: CeuDados (configuração do servidor, @cdata espaço ceu), CeuMapa (céu de cada mapa) e CeuCamada
  (nuvens por cima do personagem), de patches/ceu/.
- Sky.js: o Sky.init pergunta ao CeuMapa antes do MapSkyData (uma linha), o Sky.free avisa, e o Sky ganha a função que refaz
  o céu do mapa atual quando a configuração muda.
- MapRenderer.js: a CeuCamada desenha logo depois do Sky.render.
- Janela CeuWindow (patches/ceu/CeuWindow.js): Esc → "Céu e nuvens", transporte @cdata no ExtensionBridge.
Roda depois do caixas.py (usa o botão e o clique dele como âncora) e antes do menu_esc.py.
Prévia aprovada: ro-source/docs/nuvens/preview.html. Doc: ro-source/docs/midgard/GUIA.md ("Céu e nuvens").
"""
from pathlib import Path
import shutil
import sys

GUARD = 'ceu (#958)'


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    changed = False
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'ceu: âncora não é única em {path.name}: {old[:70]!r} ({s.count(old)})')
        s = s.replace(old, new, 1)
        changed = True
    if changed:
        path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    src = rb / 'src'
    fx = src / 'Renderer/Effects/Ceu'
    fx.mkdir(parents=True, exist_ok=True)
    for name in ('CeuDados.js', 'CeuMapa.js', 'CeuCamada.js'):
        shutil.copyfile(root / 'patches/ceu' / name, fx / name)
    dst = src / 'UI/Components/CeuWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/ceu/CeuWindow.js', dst / 'CeuWindow.js')

    # Sky.js: o céu de cada mapa pela configuração do servidor
    _edit(src / 'Renderer/Effects/Sky.js', [
        ("import MapSkyData from 'DB/Effects/MapSkyData.js';\n",
         "import MapSkyData from 'DB/Effects/MapSkyData.js';\n"
         f"import CeuMapa from 'Renderer/Effects/Ceu/CeuMapa.js'; // {GUARD}\n",
         'Renderer/Effects/Ceu/CeuMapa.js'),
        ("\tconst sky = MapSkyData.get(mapname);\n",
         f"\t// Céu e nuvens (épico 63, {GUARD}): o céu do servidor, o oficial, ou null para o caminho do WeatherTable (mapas nativos)\n"
         "\tconst sky = CeuMapa.skyFor(gl, mapname, fog, MapSkyData.get(mapname), WeatherTable.sky[mapname]);\n",
         'CeuMapa.skyFor('),
        ("function free() {\n",
         "function free() {\n\tCeuMapa.leave(); // " + GUARD + "\n",
         'CeuMapa.leave();'),
        ("export default {\n\tinit: init,",
         "/**\n * Céu e nuvens (" + GUARD + "): a configuração do servidor mudou o céu do mapa atual. Tira as nuvens do mapa\n"
         " * (o grupo CEFFECT 1146 do CMapSkyMgr) e o efeito de tempo, e refaz o céu com o init e o setUpCloudData.\n */\n"
         "function reapplyCeu() {\n"
         "\tconst last = CeuMapa.current();\n"
         "\tif (!last) {\n\t\treturn;\n\t}\n"
         "\tEffectManager.remove(null, 0, 1146);\n"
         "\tif (_weatherEffect && Session.Entity) {\n"
         "\t\tEffectManager.remove(null, Session.Entity.GID || Session.GID || Session.AID, _weatherEffect);\n\t}\n"
         "\tinit(last.gl, last.mapname, last.fog);\n"
         "\tsetUpCloudData();\n}\n"
         "CeuMapa.setReapply(reapplyCeu);\n\n"
         "export default {\n\tinit: init,",
         'function reapplyCeu()'),
    ])

    # MapRenderer.js: a camada por cima, logo depois do céu do mapa
    _edit(src / 'Renderer/MapRenderer.js', [
        ("import Sky from 'Renderer/Effects/Sky.js';\n",
         "import Sky from 'Renderer/Effects/Sky.js';\n"
         f"import CeuCamada from 'Renderer/Effects/Ceu/CeuCamada.js'; // ceu (#959)\n",
         'Renderer/Effects/Ceu/CeuCamada.js'),
        ("\t\tSky.render(gl, modelView, projection, fog, tick);\n",
         "\t\tSky.render(gl, modelView, projection, fog, tick);\n"
         "\t\t// Céu e nuvens (épico 63, #959): nuvens por cima do personagem, sem teste de profundidade\n"
         "\t\tCeuCamada.render(gl, modelView, projection, fog, tick);\n",
         'CeuCamada.render('),
    ])

    # Esc → "Céu e nuvens"
    ui = src / 'UI'
    esc = ui / 'Components/Escape'
    cx_btn = ('<button class="caixas-cfg" title="Chances, regras e itens das caixas (a loja de cash se administra na própria Cash Shop)">Caixas</button>'
              ' <!-- caixas (#706) -->')
    _edit(esc / 'Escape.html', [
        (cx_btn, cx_btn + '\n\t\t<button class="ceu-cfg" title="Nuvens por cima do personagem e o céu de cada mapa (do servidor)">Céu e nuvens</button>'
                          ' <!-- ceu (#960) -->', 'class="ceu-cfg"'),
    ])
    cx_click = "UIManager.getComponent('CaixasWindow').open();\n\t});"
    _edit(esc / 'Escape.js', [
        (cx_click, cx_click + "\n\troot.querySelector('.ceu-cfg').addEventListener('click', function () { // ceu (#960)\n"
                              "\t\tEscape._host.style.display = 'none';\n"
                              "\t\tUIManager.getComponent('CeuWindow').open();\n\t});",
         "UIManager.getComponent('CeuWindow').open()"),
    ])
    path = esc / 'Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.caixas-cfg, .ceu-cfg' not in s:
        s = s.replace('.expcard-cfg, .caixas-cfg, .hooked', '.expcard-cfg, .caixas-cfg, .ceu-cfg, .hooked')
        if '.caixas-cfg, .ceu-cfg' not in s:
            sys.exit('ceu: Escape.js sem a lista de botões do caixas.py')
        path.write_bytes(s.encode('utf-8'))
    css = esc / 'Escape.css'
    c = css.read_text(encoding='utf-8')
    if '.ceu-cfg' not in c:
        c = c.replace('#Escape .container .caixas-cfg {', '#Escape .container .caixas-cfg, #Escape .container .ceu-cfg {', 1)
        if '.ceu-cfg' not in c:
            sys.exit('ceu: Escape.css sem a regra do .caixas-cfg (caixas.py rodou antes?)')
        css.write_text(c, encoding='utf-8', newline='\n')

    imp = "import CaixasWindow from 'UI/Components/CaixasWindow/CaixasWindow.js'; // caixas (#706)\n"
    _edit(src / 'Engine/MapEngine.js', [
        (imp, imp + "import CeuWindow from 'UI/Components/CeuWindow/CeuWindow.js'; // ceu (#960)\n", 'UI/Components/CeuWindow/CeuWindow.js'),
        ('\t\t\tCaixasWindow.prepare();\n', '\t\t\tCaixasWindow.prepare();\n\t\t\tCeuWindow.prepare();\n', 'CeuWindow.prepare();'),
    ])
    _edit(ui / 'UIScale.js', [
        ('\tCaixasWindow: TOP_LEFT,\n', '\tCaixasWindow: TOP_LEFT,\n\tCeuWindow: TOP_LEFT,\n', 'CeuWindow: TOP_LEFT'),
    ])
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    _edit(src / 'Plugins/Ragnarok/ExtensionBridge.mjs', [
        ("    component('CaixasWindow')" + request, "    component('CaixasWindow')" + request + "\n    component('CeuWindow')" + request,
         "component('CeuWindow')?.setTransport"),
    ])
    print('ceu: Céu e nuvens (Sky + camada por cima + Esc > Céu e nuvens) (#957-#960)')
