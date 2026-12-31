"""Tema global e kit de componentes (épico 33, #443/#444).

Copia patches/theme/ (UiTheme.js, UiTokens.css, UiKit.css) para src/UI/Components/UiTheme/ e liga:
- UI/GUIComponent.js: importa o UiTheme (que põe os tokens no <head> e o tema no <html> ao carregar) e põe o kit em todo
  shadow root como <style>, logo depois do CommonCSS e antes da CSS da janela (a janela vence o kit; o kit vence o CommonCSS).
- UI/GUIComponent.js (épico 38): depois de montar a janela chama UiTheme.classic(this), que dá a pele do tema às
  janelas clássicas do jogo (ClassicSkin.js/.css + classic/*.css, copiados junto).
- UI/Scrollbar.js: marca o elemento que recebeu a barra em imagem do jogo (data-ro-scroll) e guarda o padding original
  (--ro-pr), para a opção "Barra de rolagem: Do tema" trocar a barra só nas janelas do kit, por CSS e ao vivo.
- UI/GUIComponent.js (#627): ThemeScroll.watch(container) em toda janela. A barra nativa (que mostra o cursor do Windows e
  trava a seta do jogo no arrasto) fica transparente e ganha por cima a barra do tema em JS (ThemeScroll.js).
Roda primeiro no apply.py. Idempotente.
"""
from pathlib import Path
import shutil
from selo import add_after, add_before

# #581: o cursor do jogo vira "mão" também no que a CSS da janela marca com cursor: pointer. Entra dentro do
# _setupShadowCursorEvents do GUIComponent (antes de "let _hovering"); cache de 2 s das regras do shadow root.
CURSOR_PTR = r"""		const _ptrRoot = container.getRootNode();
		let _ptrSel = '', _ptrAt = 0;
		const pointerSelector = () => {
			const now = Date.now();
			if (now - _ptrAt < 2000) return _ptrSel;
			_ptrAt = now;
			const out = [];
			const ok = sel => { try { container.matches(sel); return true; } catch { return false; } };
			const walk = rules => {
				for (const r of rules) {
					if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
					if (!r.selectorText || r.style?.getPropertyValue('cursor') !== 'pointer') continue;
					if (!r.selectorText.includes('::') && !r.selectorText.includes(':host') && ok(r.selectorText)) { out.push(r.selectorText); continue; }
					for (const part of r.selectorText.split(',')) {
						// pele clássica: ":host([data-classic]) #ShortCut .x" vale como "#ShortCut .x" (o host já está com a pele)
						const p = part.replace(/:host(\([^()]*(\([^()]*\))?[^()]*\))?/g, '').trim();
						if (p && !p.includes('::') && !/^[>+~]/.test(p) && ok(p)) out.push(p);
					}
				}
			};
			for (const sheet of [...(_ptrRoot.styleSheets || []), ...(_ptrRoot.adoptedStyleSheets || [])]) {
				try { walk(sheet.cssRules); } catch { /* folha de outra origem */ }
			}
			_ptrSel = out.join(',');
			return _ptrSel;
		};
		const clickableTarget = target => {
			if (!target || !target.closest) return null;
			const hit = target.closest(CLICKABLE_SELECTOR);
			if (hit) return hit;
			const sel = pointerSelector();
			if (!sel) return null;
			try { return target.closest(sel); } catch { return null; }
		};
"""

# Épico 38: função que nomeia as abas da árvore de habilidades (posta antes do Component.addSkill).
SKILL_TABS_FN = (
    "\t/** Épico 38: a aba N ganha o nome da classe mais alta da corrente que mora nela (Archer, Hunter...). */\n"
    "\tfunction labelSkillTabs(root, jobId) {\n"
    "\t\ttry {\n"
    "\t\t\tconst names = {};\n"
    "\t\t\tfor (let j = jobId, n = 0; j !== null && j !== undefined && j in SkillTreeView && n < 16; j = SkillTreeView[j].beforeJob, n++) {\n"
    "\t\t\t\tconst l = SkillTreeView[j].list;\n"
    "\t\t\t\tif (!(l in names) && MonsterTable[j]) names[l] = MonsterTable[j];\n"
    "\t\t\t}\n"
    "\t\t\troot.querySelectorAll('.tab-label, .tab-label-mini').forEach(lab => {\n"
    "\t\t\t\tconst m = /tab-(\\d)/.exec(lab.getAttribute('for') || '');\n"
    "\t\t\t\tconst nm = m && names[m[1]];\n"
    "\t\t\t\tif (nm) lab.setAttribute('data-cs-job', nm); else lab.removeAttribute('data-cs-job');\n"
    "\t\t\t});\n"
    "\t\t} catch (_e) { /* sem nome: fica 1st/2nd */ }\n"
    "\t}\n\n"
)

FILES = ('UiTheme.js', 'UiToast.js', 'WinConfirm.js', 'UiTokens.css', 'UiKit.css', 'ClassicSkin.js', 'ClassicSkin.css', 'ThemeScroll.js', 'WinResize.js', 'WinMax.js', 'WinGuide.js', 'TextFind.js', 'LoadRetry.js', 'DocTabs.js', 'ScrollTop.js', 'SplitStack.js', 'CodeArea.js', 'StageFx.js', 'VirtualList.js', 'CardGrid.js', 'DragPan.js', 'DragSort.js', 'DragLote.js', 'AreaSelect.js', 'SteadyList.js', 'NameSort.js')


def apply(root: Path, rb: Path):
    src = root / 'patches/theme'
    dst = rb / 'src/UI/Components/UiTheme'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(src / name, dst / name)
    # bibliotecas de terceiros do kit (#1034: CodeMirror do CodeArea), vendor/README.md
    (dst / 'vendor').mkdir(exist_ok=True)
    shutil.copyfile(src / 'vendor/codemirror.js', dst / 'vendor/codemirror.js')
    # pele das janelas clássicas (épico 38): um CSS sob medida por janela em classic/
    (dst / 'classic').mkdir(exist_ok=True)
    for css in (src / 'classic').glob('*.css'):
        shutil.copyfile(css, dst / 'classic' / css.name)

    path = rb / 'src/UI/GUIComponent.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "import CommonCSS from 'UI/Common.css?raw';",
                  "\nimport UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // tema global + kit ui-* (épico 33)",
                  "UI/Components/UiTheme/UiTheme.js", path)
    # o kit entre o Common.css e a CSS da janela: como folha adotada (caminho normal) ou como <style> (navegador sem
    # adoptedStyleSheets). A janela vence o kit e o kit vence o Common.css (cabecalho do UiKit.css).
    s = add_after(s, "\t\t\tcommonStyle.textContent = CommonCSS;\n\t\t\tthis._shadow.appendChild(commonStyle);\n",
                  "\t\t\tthis._shadow.appendChild(UiTheme.kitStyle()); // kit ui-*: depois do Common.css, antes da CSS da janela (ela vence)\n",
                  "UiTheme.kitStyle()", path)
    old_adopt = "this._shadow.adoptedStyleSheets = compSheet ? [commonSheet, compSheet] : [commonSheet];"
    if "UiTheme.kitSheet()" not in s:
        if s.count(old_adopt) != 1:
            raise SystemExit('theme: adoptedStyleSheets do GUIComponent mudou')
        s = s.replace(old_adopt, "this._shadow.adoptedStyleSheets = compSheet ? [commonSheet, UiTheme.kitSheet(), compSheet] : [commonSheet, UiTheme.kitSheet()]; // kit ui-* (epico 33)")
    s = add_after(s, "\t\tthis._processAllDataAttrs(true);\n",
                  "\t\tUiTheme.classic(this); // janela clássica do jogo ganha a pele do tema (épico 38; opção \"Janelas clássicas\")\n",
                  "UiTheme.classic(this)", path)
    s = add_after(s, "\nimport UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // tema global + kit ui-* (épico 33)",
                  "\nimport ThemeScroll from 'UI/Components/UiTheme/ThemeScroll.js'; // barra de rolagem do tema em JS (#627)",
                  "UiTheme/ThemeScroll.js", path)
    s = add_after(s, "\t\tUiTheme.classic(this); // janela clássica do jogo ganha a pele do tema (épico 38; opção \"Janelas clássicas\")\n",
                  "\t\tThemeScroll.watch(this._container); // #627: barra nativa vira a do tema (cursor do jogo, mão, arrasto)\n",
                  "ThemeScroll.watch(this._container)", path)
    path.write_bytes(s.encode('utf-8'))

    # As dependencias do GUIComponent (Client...) moram no UI/GUI/GUIDeps.js desde o merge de 2026-12.
    path = rb / 'src/UI/GUI/GUIDeps.js'
    s = path.read_text(encoding='utf-8')
    s = add_before(s, "let _Cursor = null;\n",
                   "import UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // epico 38: watchClient\n\n",
                   "UI/Components/UiTheme/UiTheme.js", path)
    s = add_after(s, "\t_Client = Client.default;\n",
                  "\tUiTheme.watchClient(_Client); // épico 38: nome do arquivo de cada imagem do jogo (estado de caixinha, barra...)\n",
                  "UiTheme.watchClient(_Client)", path)
    path.write_bytes(s.encode('utf-8'))

    # Cursor "mão" (#581): além das tags clicáveis, vale o que a CSS da janela marca com cursor: pointer (linha de lista,
    # cartão, slot de item). O jogo força cursor:none em tudo, então o cursor calculado não serve: lemos as regras.
    # Mora no UI/GUI/MouseMode.js (setupShadowCursorEvents) desde o merge de 2026-12.
    path = rb / 'src/UI/GUI/MouseMode.js'
    s = path.read_text(encoding='utf-8')
    s = add_before(s, "\tlet _hovering = false;\n\tlet _savedType = getCursor()?.ACTION?.DEFAULT ?? 0;\n", CURSOR_PTR,
                   "const clickableTarget = ", path)
    if "clickableTarget(target)" not in s:
        for old, new in (("target.closest && target.closest(CLICKABLE_SELECTOR)", "clickableTarget(target)"),
                         ("related && related.closest && related.closest(CLICKABLE_SELECTOR)", "related && clickableTarget(related)")):
            if old not in s:
                raise SystemExit(f'theme: cursor "mão" não achou {old!r} no MouseMode.js')
            s = s.replace(old, new)
    # A mão some ao entrar direto num botão (#1786): o navegador manda mouseover (vira a mão) e depois mouseenter, que nas janelas STOP devolve a seta.
    # Quem tinha um desenho que pega o mouse recuperava a mão ao passar por ele; os outros ficavam com a seta.
    if '__aindaMao' not in s:
        for old, new in (("\t\t\t\t\tgetCursor()?.setType(getCursor()?.ACTION?.DEFAULT ?? 0);\n\t\t\t\t\tgetEntityManager()?.setOverEntity(null);\n",
                          "\t\t\t\t\tgetCursor()?.setType(getCursor()?.ACTION?.DEFAULT ?? 0);\n\t\t\t\t\tcomponent.__aindaMao?.(); // entrou direto num clicável (#1786)\n\t\t\t\t\tgetEntityManager()?.setOverEntity(null);\n"),
                         ("\tcontainer.addEventListener('mouseover', e => {\n\t\tconst target = e.target;\n\t\tif (clickableTarget(target)) {\n",
                          "\tlet _sobre = null;\n\tcomponent.__aindaMao = () => { if (_hovering && _sobre) getCursor()?.setType(cursorFor(_sobre)); };\n\tcontainer.addEventListener('mouseover', e => {\n\t\tconst target = e.target;\n\t\tif (clickableTarget(target)) {\n\t\t\t_sobre = target;\n")):
            if s.count(old) != 1:
                raise SystemExit(f'theme: mão ao entrar (#1786) não achou {old!r} no MouseMode.js')
            s = s.replace(old, new)
    path.write_bytes(s.encode('utf-8'))

    # Habilidades (épico 38): cada aba da árvore guarda o nome da classe dela (data-cs-job), seguindo a corrente
    # beforeJob do SkillTreeView; a pele mostra o nome no lugar de "1st/2nd" (sem a pele, nada muda).
    path = rb / 'src/UI/Components/SkillList/SkillListCommon.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "import SkillTreeView from 'DB/Skills/SkillTreeView.js';",
                  "\nimport MonsterTable from 'DB/Monsters/MonsterTable.js'; // nome da classe nas abas (épico 38)",
                  "nome da classe nas abas (épico 38)", path)
    s = add_after(s, "\t\tskillPosition = getSkillPosition(skillJobId);\n",
                  "\t\tlabelSkillTabs(root, skillJobId); // épico 38: nome da classe em cada aba (data-cs-job)\n",
                  "labelSkillTabs(root, skillJobId)", path)
    s = add_before(s, "\tComponent.addSkill = function addSkill(skill) {\n", SKILL_TABS_FN, "function labelSkillTabs(", path)
    path.write_bytes(s.encode('utf-8'))

    # Basic Information (épico 38): a barra de EXP guarda o número atual e o total (data-cur/data-max) para a pele
    # mostrar o percentual ao lado do nível e a dica "atual / total - falta" no hover.
    path = rb / 'src/UI/Components/BasicInfo/BasicInfoCommon.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "\t\t\t\t\texpEl.title = `${((val1 / val2) * 100).toFixed(1)}%`;\n",
                  "\t\t\t\t\texpEl.dataset.cur = val1; // épico 38: números para o percentual e a dica da pele\n"
                  "\t\t\t\t\texpEl.dataset.max = val2;\n",
                  "épico 38: números para o percentual", path)
    path.write_bytes(s.encode('utf-8'))

    # Menu do NPC (épico 38): tecla 1-9 (fileira de cima ou teclado numérico) escolhe a opção daquele número,
    # como Enter nela. A pele numera as opções.
    path = rb / 'src/UI/Components/NpcMenu/NpcMenu.js'
    s = path.read_text(encoding='utf-8')
    s = add_before(s, "\t\tdefault:\n\t\t\treturn true;\n\t}\n\n\tevent.stopImmediatePropagation();",
                   "\t\t// épico 38: 1-9 escolhe a opção daquele número\n"
                   "\t\tcase 49: case 50: case 51: case 52: case 53: case 54: case 55: case 56: case 57:\n"
                   "\t\tcase 97: case 98: case 99: case 100: case 101: case 102: case 103: case 104: case 105: {\n"
                   "\t\t\tconst n = event.which >= 97 ? event.which - 96 : event.which - 48;\n"
                   "\t\t\tif (n > content.querySelectorAll('div[data-index]').length) return true;\n"
                   "\t\t\t_index = n - 1;\n"
                   "\t\t\tvalidate();\n"
                   "\t\t\tbreak;\n"
                   "\t\t}\n",
                   "épico 38: 1-9 escolhe", path)
    path.write_bytes(s.encode('utf-8'))

    path = rb / 'src/UI/Scrollbar.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "\t\telement.style.overflowY = 'hidden';\n\t\telement.style.boxSizing = 'border-box';\n",
                  "\t\t// Tema global (épico 33): a opção \"Barra de rolagem: Do tema\" troca esta barra por CSS nas janelas do kit.\n"
                  "\t\telement.setAttribute('data-ro-scroll', '');\n"
                  "\t\telement.style.setProperty('--ro-pr', `${element._roOriginalPaddingRight}px`);\n",
                  "data-ro-scroll", path)
    path.write_bytes(s.encode('utf-8'))
    # Presença diária (#654): cada dia ganha o tooltip padrão do item (hover) e o detalhe nativo no clique direito,
    # como as outras janelas com item. A lista é refeita a cada updateUI, então cada passada liga elementos novos.
    path = rb / 'src/UI/Components/CheckAttendance/CheckAttendance.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "\t\t\tdaysList.querySelectorAll(dataAttrSelector).forEach(node => {\n"
                     "\t\t\t\tGUIComponent.processDataAttrs(node);\n\t\t\t});\n",
                  "\t\t\t// #654: tooltip padrão do item em cada dia e detalhe nativo no clique direito\n"
                  "\t\t\tdaysList.querySelectorAll('.attendance-item').forEach((li, i) => {\n"
                  "\t\t\t\tconst reward = _CheckAttendanceInfo.Rewards[i];\n"
                  "\t\t\t\tconst el = li.querySelector('.item');\n"
                  "\t\t\t\tif (!reward || !el) return;\n"
                  "\t\t\t\t// a caixinha nativa do nome (.name, no :hover do CSS do jogo) aparecia junto com o tooltip\n"
                  "\t\t\t\tif (globalThis.__itemTooltip) li.querySelector('.name')?.remove();\n"
                  "\t\t\t\tconst it = { ITID: reward.item_id, IsIdentified: 1, count: reward.quantity };\n"
                  "\t\t\t\tglobalThis.__itemTooltip?.attach(el, it, { note: () => `Dia ${i + 1} · Quantidade: ${reward.quantity}` });\n"
                  "\t\t\t\tel.addEventListener('contextmenu', ev => { ev.preventDefault(); ev.stopPropagation(); globalThis.__itemSlot?.showInfo(it); });\n"
                  "\t\t\t});\n",
                  "#654: tooltip padrão do item", path)
    path.write_bytes(s.encode('utf-8'))
    print('theme: UiTheme (tokens + kit) installed')
