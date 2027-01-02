"""Instala o Ambiente (épico 108, #1907 a #1912, patches/ambiente): grama, vento, chuva, neve, hora do dia e vida no mapa, pelos ganchos do client
(Renderer/MapHooks.js), e a janela dele. Aplicado depois de descanso.py. Prévias e números: ro-source/docs/ambiente/. Teste: scripts/ambiente-harness/."""
from pathlib import Path
import shutil

from descanso import troca
from selo import add_after

MOTOR = ('Ambiente.js', 'Grama.js', 'GL.js', 'Balanco.js', 'Sons.js', 'Passos.js', 'gramas.js')
TELA = ('AmbienteWindow.js', 'AmbienteWindow.css')


def apply(root: Path, rb: Path):
    src = rb / 'src'
    for pasta, nomes in (('Renderer/Ambiente', MOTOR), ('UI/Components/Ambiente', TELA)):
        (src / pasta).mkdir(parents=True, exist_ok=True)
        for n in nomes:
            shutil.copyfile(root / 'patches/ambiente' / n, src / pasta / n)
    shutil.copytree(root / 'patches/ambiente/sons', src / 'Renderer/Ambiente/sons', dirs_exist_ok=True)   # scripts/ambiente-sons.py
    # as árvores balançam: o vértice passa pelo Balanco, e cada lote diz se é planta
    troca(src / 'Renderer/Effects/Shaders/GLSL/Models.vs', [
        ('uniform mat4 uProjectionMat;\n', 'uniform mat4 uProjectionMat;\n//BALANCO (#1907)\n', 1),
        ('uModelViewMat * vec4( aPosition, 1.0);', 'uModelViewMat * vec4( balanca(aPosition), 1.0);', 1),
    ])
    troca(src / 'Renderer/Map/Models.js', [
        ("import WebGL from 'Utils/WebGL.js';\n", "import WebGL from 'Utils/WebGL.js';\nimport Balanco, { GLSL as _balanco, ehPlanta } from 'Renderer/Ambiente/Balanco.js'; // ambiente (#1907)\n", 1),
        ('WebGL.createShaderProgram(gl, _vertexShader, OccluderFade', "WebGL.createShaderProgram(gl, _vertexShader.replace('//BALANCO (#1907)', _balanco), OccluderFade", 1),
        ('\t\t_objects[i].alphaTexture = isAlphaTexture(data.infos[i].filename);\n', '\t\t_objects[i].alphaTexture = isAlphaTexture(data.infos[i].filename);\n\t\t_objects[i].folha = ehPlanta(data.infos[i].filename); // ambiente (#1907)\n', 1),
        ('\t\t\t\talphaTexture: _objects[i].alphaTexture,\n', '\t\t\t\talphaTexture: _objects[i].alphaTexture,\n\t\t\t\tfolha: _objects[i].folha,\n', 1),
        ('\t\t\tgl.drawArrays(gl.TRIANGLES, _batches[i].vertOffset, _batches[i].vertCount);\n', '\t\t\tBalanco.lote(gl, _batches[i].folha);\n\t\t\tgl.drawArrays(gl.TRIANGLES, _batches[i].vertOffset, _batches[i].vertCount);\n', 1),
        ('\t\t\t\tgl.drawArrays(gl.TRIANGLES, _objects[i].vertOffset, _objects[i].vertCount);\n', '\t\t\t\tBalanco.lote(gl, _objects[i].folha);\n\t\t\t\tgl.drawArrays(gl.TRIANGLES, _objects[i].vertOffset, _objects[i].vertCount);\n', 1),
        ('\tgl.uniform1i(uniform.uDiffuse, 0);\n}\n', '\tgl.uniform1i(uniform.uDiffuse, 0);\n\tBalanco.bind(gl, uniform); // ambiente (#1907)\n}\n', 1),
        ('function unbind(gl) {\n', 'function unbind(gl) {\n\tBalanco.solta();\n', 1),
    ])
    # a hora do dia escurece quem anda no mapa, e as casas pelo `env` (o chão já lê os dois)
    troca(src / 'Renderer/Map/Ground.js', [
        ("import WebGL from 'Utils/WebGL.js';\n", "import WebGL from 'Utils/WebGL.js';\nimport Balanco from 'Renderer/Ambiente/Balanco.js'; // ambiente (#1911)\n", 1),
        ('function getLighting(x, y, out) {\n', 'function getLighting(x, y, out) {\n\tluzDoMapa(x, y, out);\n\tconst b = Balanco.boneco; // ambiente (#1911)\n\tif (b) for (let i = 0; i < 3; i++) out[i] *= b[i];\n\treturn out;\n}\nfunction luzDoMapa(x, y, out) {\n', 1),
    ])
    troca(src / 'Renderer/MapHooks.js', [
        ("\tif (_litFor !== mapLight) {\n", "\tif (rgb(over.env)) _lit.env.set(over.env); // ambiente (#1911): só a cor do tempo, sem mexer no sol do mapa\n\tif (_litFor !== mapLight) {\n", 1),
        ("\t\tconst over", "\t\tconst over", 0),
    ][:1])
    # pássaro não canta na chuva nem à noite no arpg_hub (Passos.js)
    troca(src / 'Renderer/Map/Sounds.js', [
        ('if (sound.tick < tick && dist <= sound.range) {', 'if (sound.tick < tick && dist <= sound.range && !(globalThis.__semPassaros && /bird/i.test(sound.file))) {', 1),
    ])
    # O Soul Link (Master Buffer, 30 min) e os parentes dele deixavam o mapa azul-escuro, como no client oficial, e a cor não voltava nem com o fim do
    # buff. O brilho em volta do personagem continua.
    troca(src / 'Renderer/ScreenEffectManager.js', [
        ('\t\tif (!night) {\n', '\t\tconst escurece = false; // ambiente (#1911): o Soul Link não muda a luz do mapa\n\t\tif (!night || !escurece) {\n', 1),
    ])
    # e o brilho do personagem com Soul Link estourava em branco nos visuais claros: um terço da força do client oficial
    troca(src / 'Renderer/Entity/EntityRender.js', [
        ('\tcolor[3] = Math.min(Math.max(age, 0), 200) / 255;\n', '\tcolor[3] = Math.min(Math.max(age, 0), 70) / 255; // ambiente: era 200\n', 1),
    ])
    for file, edits in {
        'Engine/MapEngine.js': [
            ("import DescansoResumo from 'UI/Components/Descanso/DescansoResumo.js';", "\nimport AmbienteWindow, { ambienteIcon } from 'UI/Components/Ambiente/AmbienteWindow.js';", 'UI/Components/Ambiente/AmbienteWindow.js'),
            ('\t\t\tDescansoResumo.prepare();', '\n\t\t\tAmbienteWindow.prepare();\n\t\t\tambienteIcon.prepare();', 'AmbienteWindow.prepare();'),
            ('\t\tdescansoIcon.append();', '\n\t\tambienteIcon.append();', 'ambienteIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: descansoIcon, label: 'Modo descanso', rank: 30 });", "\n\t\t\tHudButtonDock.register({ icon: ambienteIcon, label: 'Ambiente', rank: 31 });", 'HudButtonDock.register({ icon: ambienteIcon'),
        ],
        'UI/UIScale.js': [('\tDescansoResumo: TOP_LEFT,', '\n\tAmbienteIcon: TOP_RIGHT,\n\tAmbienteWindow: TOP_LEFT,', 'AmbienteWindow: TOP_LEFT')],
    }.items():
        path = src / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Ambiente (grama, vento, clima, hora e janela)')
