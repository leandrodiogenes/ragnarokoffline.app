/**
 * UI/Components/NpcEditor/NpcEditorWindow.js — Editor de NPCs (épico 80, #1205): criar, mudar, esconder e apagar NPCs com o jogo aberto.
 * Só GM 99. Servidor: módulo Midgard `npcedit` (@npcedui, formatos no npcedit.hpp). Plano: docs/editor-npcs/PLANO.md; telas: docs/editor-npcs/tela-*.jpg.
 *
 * - Nada vale até Salvar; depois vale na hora, sem reiniciar. O rascunho é por NPC: trocar de NPC, de mapa ou teleportar não perde o que não foi salvo.
 * - Aparência: NPC do jogo, monstro (MobPicker), homúnculo ou personagem (ItemPicker para as peças). Lugar: AreasNoChao. Janela que abre: JanelaHub.
 * - Texto do NPC (o que o servidor guarda): NpcTexto. Desenho no canvas: NpcDesenho. Arte de canto (#1209): NpcArte. Conversa (#1208): NpcConversa. Desenho próprio (#1210): NpcSprite (enviar) e NpcLive (todo jogador).
 * - Modelos (loja, teleporte, curandeiro, script livre; #1211, #1212): NpcModelos. Aba Vida (gestos, andar; #1213, #1214): NpcVida; os gestos no jogo, para todo jogador: NpcPose. Pacote e ponte (#1215, #1232): NpcPacote.
 * - Sprite Studio (#1358): NpcStudio envia o desenho do NPC salvo. O que volta entra por `offer` no rascunho dele, com um número que só este client conhece
 *   (NpcLive.hold); o Salvar grava o arquivo com número novo, ou troca em todos os NPCs que usam o mesmo desenho, se o GM escolher.
 * - Um NPC pode estar em vários lugares (#1505): `slot` é qual deles a aba Lugar e a prévia mostram; 0 é o primeiro, o único que anda.
 * - Peças da conversa (épico 94): NpcPecas (catálogo), NpcConversa (a fala), NpcMapa, NpcCampos, NpcTeste, NpcResumo, NpcMarcas (marcas, missões e ações
 *   guardadas), NpcReceitas, NpcVisto (quem vê, ícone, começar sozinho), NpcMissoes (diário, todo jogador) e NpcMigra (NPC do jogo trazido para cá).
 * - Abrir de fora: globalThis.__npcEditor.open(id?), look(id) na aba Aparência. Botão direito num NPC do mapa: NpcMenu (#1513). Cartão no Esc e atalho (sem tecla de fábrica).
 * Instalado por scripts/mochila/editor_npcs.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import MobPicker, { lower } from 'UI/Components/ItemEditor/MobPicker.js';
import { HTML as ITEM_HTML, CSS as ITEM_CSS, attach as attachItems, nameOf as itemName } from 'UI/Components/ItemEditor/ItemPicker.js';
import { lookOf } from 'UI/Components/ItemVisual/ItemVisual.js';
import { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import AreasNoChao from 'UI/Components/MapaMonstros/AreasNoChao.js';
import JanelaHub from 'UI/Components/JanelaHub/JanelaHub.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { stackable } from 'UI/Components/ItemBadges/ItemBadges.js';
import { LOOK, NAME_BYTES, OFICIOS, PLACES, SHOP, TALKS, TALK_BYTES, allPlaces, autoCrafts, blankMore, bytes, clone, craftsOf, opens, placeAt, problem, read, write } from './NpcTexto.js';
import * as Arte from './NpcArte.js';
import * as Conversa from './NpcConversa.js';
import * as Sprite from './NpcSprite.js';
import NpcLive from './NpcLive.js';
import NpcMenu from './NpcMenu.js';
import NpcMissoes from './NpcMissoes.js';
import * as Marcas from './NpcMarcas.js';
import * as Migra from './NpcMigra.js';
import * as Receitas from './NpcReceitas.js';
import * as Visto from './NpcVisto.js';
import { Known, skills, writeMission } from './NpcPecas.js';
import NpcPose from './NpcPose.js';
import * as Gesto from './NpcGesto.js';
import * as Modelos from './NpcModelos.js';
import * as Vida from './NpcVida.js';
import * as Pacote from './NpcPacote.js';
import * as Anim from './NpcAnim.js';
import * as Studio from './NpcStudio.js';
import StudioSend from 'UI/Components/ItemEditor/StudioSend.js';
import { imageOf } from 'UI/Components/ItemEditor/ColarImagem.js';
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import { HAIR, clothColors, hairColors, nameOf as colorName, styles } from './NpcCabelo.js';
import { exists, homIds, npcIds, paint as paintNpc, sourceOf } from './NpcDesenho.js';

const prefs = Preferences.get('NpcEditorWindow', { w: 0, h: 0, here: false, tab: 'look', along: true }, 1.0);
const SIZE = { minW: 1060, minH: 640, defW: 1260, defH: 800 };
const FRAME = 120, STEP = 96;
const COLOR = '#ffd35c', PATH = '#5fb8ff';   // tema: dado (marcas no chão: o NPC e onde ele anda)
const SOURCES = [['npc', 'NPC do jogo'], ['mob', 'Monstro'], ['char', 'Personagem'], ['hom', 'Homúnculo'], ['own', 'Os meus']];
const KINDS = [['janela', 'Abre uma janela'], ['conversa', 'Conversa'], ['fala', 'Só fala'], ['loja', 'Loja'], ['teleporte', 'Teleporte'], ['curandeiro', 'Curandeiro'], ['placa', 'Placa'], ['enfeite', 'Enfeite'], ['script', 'Script livre']];
const SIZES = [[1, 'Pequeno'], [0, 'Normal'], [2, 'Grande']];
const DIRS = [[3, '↙', 'Sudoeste'], [4, '↓', 'Sul (de frente)'], [5, '↘', 'Sudeste'], [2, '←', 'Oeste'], [-1], [6, '→', 'Leste'], [1, '↖', 'Noroeste'], [0, '↑', 'Norte (de costas)'], [7, '↗', 'Nordeste']];
const DIR_ORDER = [1, 0, 7, 2, -1, 6, 3, 4, 5];
const DIR = new Map(DIRS.map(d => [d[0], d]));
const NPC_KINDS = [['', 'Todos'], ['f', 'Mulheres'], ['m', 'Homens'], ['o', 'Objetos e outros']];
const JOBS = [['1ª e 2ª classe', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 23, 24, 25, 4046, 4047, 4049]],
	['Transcendente', [4008, 4009, 4010, 4011, 4012, 4013, 4015, 4016, 4017, 4018, 4019, 4020, 4021]],
	['3ª classe', [4054, 4055, 4056, 4057, 4058, 4059, 4066, 4067, 4068, 4069, 4070, 4071, 4072]],
	['4ª classe', [4252, 4253, 4254, 4255, 4256, 4257, 4258, 4259, 4260, 4261, 4262, 4263, 4264, 4302, 4303, 4304, 4305, 4306, 4307, 4308]]];
const ONE_SEX = new Map([[19, 1], [4020, 1], [4068, 1], [4263, 1], [4304, 1], [20, 0], [4021, 0], [4069, 0], [4264, 0], [4305, 0]]);
const PARTS = [['accessory2', 'Cabeça, topo'], ['accessory3', 'Cabeça, meio'], ['accessory', 'Cabeça, baixo'], ['robe', 'Capa'], ['weapon', 'Arma'], ['shield', 'Escudo']];
let looksFor = '', hairSet = new Set([0]), clothMax = 0;   // cores que existem para a classe, o sexo e o cabelo de agora (NpcCabelo)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const seg = (list, k) => `<span class="ui-seg" data-seg="${k}">${list.map(([v, t]) => `<button data-v="${v}">${t}</button>`).join('')}</span>`;
const step = (k, label) => `<div class="ln"><span>${label}</span><div><button class="ui-iconbtn" data-st="${k}" data-d="-1">−</button><input class="ui-input num" data-look="${k}" inputmode="numeric" maxlength="2"><button class="ui-iconbtn" data-st="${k}" data-d="1">+</button><span class="hint" data-top="${k}"></span></div></div>`;

const CSS = `
:host{--ui-mod:#5fa8a0}
#NpcEditorWindow{position:relative;width:${SIZE.defW}px;height:${SIZE.defH}px;max-width:calc(100vw - 10px);max-height:calc(100vh - 10px);display:flex;flex-direction:column}
.ne-title{touch-action:none}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.ne-main{flex:1;min-height:0;display:grid;grid-template-columns:250px minmax(0,1fr);gap:var(--ui-pad)}
.ne-side,.ne-edit{display:flex;flex-direction:column;gap:var(--ui-gap);min-height:0;min-width:0}
.ne-list{flex:1;min-height:0;overflow:hidden scroll;position:relative}
.ne-row{display:flex;align-items:center;gap:8px;height:52px;box-sizing:border-box;padding:2px 10px 2px 6px;cursor:pointer}
.ne-row:hover{background:var(--ui-tile-h)}.ne-row.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.ne-row canvas{width:44px;height:44px;flex:none}.ne-row .t{flex:1;min-width:0}
.ne-row b,.ne-row small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ne-row b{font-weight:600}
.ne-row small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}.ne-row.off canvas,.ne-row.off b{opacity:.5}
.ne-row .dot{width:8px;height:8px;border-radius:50%;flex:none}.ne-row.dirty .dot{background:var(--ui-warn)}
.ne-none{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:var(--ui-tx-3);pointer-events:none}
.ne-side .ui-switch{flex:none}.ne-seen,.ne-life{display:flex;flex-direction:column;gap:var(--ui-gap);flex:none}.ne-seen .n{width:52px;text-align:right}.ne-side .ne-bar .ui-btn{flex:1;min-width:0;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ne-top{display:grid;grid-template-columns:190px minmax(0,1fr);gap:var(--ui-pad);flex:none}
.ne-stage{position:relative;height:190px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-well)}
.ne-stage canvas{width:100%;height:100%;display:block}
.ne-stage button{position:absolute;bottom:6px}.ne-stage .l{left:6px}.ne-stage .r{right:6px}
.ne-stage span{position:absolute;left:44px;right:44px;bottom:12px;text-align:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.ln{display:grid;grid-template-columns:92px minmax(0,1fr);gap:10px;align-items:center;min-height:34px}
.ln>span{color:var(--ui-tx-2)}.ln>div{display:flex;gap:8px;align-items:center;min-width:0}.ln .grow{flex:1;min-width:0}
.ln .num{width:52px;text-align:right}
.ne-sum{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
.ne-edit .ui-seg button{min-width:86px}
.ne-pane{flex:1;min-height:0;overflow:hidden auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.ne-top[hidden],.ne-pane[hidden],.ne-pane [hidden]{display:none}
.ne-src{flex:1;min-height:0;display:flex;flex-direction:column;gap:var(--ui-gap)}
.ne-bar{display:flex;gap:8px;align-items:center;flex:none}.ne-bar .ui-search{flex:1;min-width:0}.ne-bar .ui-chip{flex:none}
.ne-grid{flex:1;min-height:0;overflow:hidden scroll;display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));grid-auto-rows:106px;gap:6px;padding:6px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);align-content:start}
.ne-cell{display:flex;flex-direction:column;align-items:center;justify-content:space-between;border:1px solid transparent;border-radius:var(--ui-r-sm);cursor:pointer;padding:3px;min-width:0;box-sizing:border-box}
.ne-cell:hover{background:var(--ui-tile-h)}.ne-cell.on{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.ne-cell canvas{width:76px;height:76px}.ne-cell small{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 3px)}
.ne-cell.none{cursor:default;opacity:.35}
.ne-big{display:flex;flex-direction:column;gap:10px;align-items:flex-start;padding:16px}
.ne-cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 24px;align-items:start}
.ne-cols .ln{grid-template-columns:100px minmax(0,1fr)}.ne-cols .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ne-cols .islot,.ne-cols .no{width:30px;height:30px;flex:none}.ne-cols .no{box-sizing:border-box;border:1px dashed var(--ui-line-2);border-radius:min(7px, var(--ui-r-max, 99px))}.ne-cols .sl{display:flex;flex:none}
.ne-cols .ui-seg button{min-width:80px}.ne-cols .ui-select{flex:1;min-width:0}.ne-cols .ui-select select{width:100%}
.ne-look{flex-direction:row;align-items:center;gap:18px}.ne-dirs{display:grid;grid-template-columns:repeat(3,38px);gap:4px}.ne-dirs button{width:38px;height:34px;padding:0;justify-content:center}
.ne-wins{flex:1;min-height:120px;overflow:hidden scroll;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));grid-auto-rows:44px;gap:6px;align-content:start;padding:6px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.ne-win{display:flex;gap:10px;align-items:center;padding:0 10px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);cursor:pointer;min-width:0;background:var(--ui-card)}
.ne-win:hover{background:var(--ui-tile-h)}.ne-win.on{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.ne-win .ic{width:28px;height:28px;flex:none;display:flex;align-items:center;justify-content:center}.ne-win .ic :is(svg,img,canvas){width:26px;height:26px}
.ne-win b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ne-places{height:148px;overflow:hidden auto;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.ne-place{display:grid;grid-template-columns:minmax(0,1fr) 84px 30px 30px;gap:6px;align-items:center;height:36px;box-sizing:border-box;padding:0 6px 0 10px;cursor:pointer}
.ne-place:hover{background:var(--ui-tile-h)}.ne-place.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}.ne-place b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ne-place small{color:var(--ui-tx-3);font-variant-numeric:tabular-nums}.ne-place.bad b{color:var(--ui-warn)}
.ne-talk{flex:none;display:flex;flex-direction:column;gap:4px}.ne-talk.big{flex:1;min-height:0}
.ne-talk .hd{display:flex;justify-content:space-between}.ne-talk textarea{resize:none;height:76px;box-sizing:border-box;width:100%}.ne-talk.big textarea{flex:1;height:auto;min-height:80px}
.ne-conv{flex:1;min-height:0;display:flex}.ne-side2 button{min-width:80px}
.ne-owns{position:relative}.ne-owns.drop{border-color:var(--ui-ac);background:var(--ui-ac-soft)}.ne-own .hint{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ne-pick{min-width:122px}
.ne-hc{min-height:60px}.ne-hc>div{flex-wrap:wrap;gap:4px !important}.ne-cols .ne-hc button{width:19px;height:19px;min-height:0;padding:0;border-radius:50%;background:var(--c);border:1px solid var(--ui-line-2);cursor:pointer;box-sizing:border-box}
.ne-cols .ne-hc button.on{outline:2px solid var(--ui-ac);outline-offset:1px}.ne-cols .ne-hc button:disabled{opacity:.18;cursor:default}
.ne-cols .ln{border-radius:var(--ui-r-sm)}.ne-cols .ln.can{outline:2px dashed var(--ui-ac);outline-offset:-1px;background:var(--ui-ac-soft)}.ne-cols.drag .ln[data-row]:not(.can){opacity:.4}
.ne-craft .k{color:var(--ui-tx-2)}
.ne-kind{width:190px;flex:none}.ne-kind select{width:100%}.ne-mods{flex:1;min-height:0;display:flex;flex-direction:column}.ne-mods.fit{flex:none}
.ne-see{height:420px;display:flex;min-height:0}.ne-see>*{flex:1;min-width:0;min-height:0}
.ne-foot .st.warn{color:var(--ui-warn)}.ne-foot .grow{flex:1}.ne-foot .st{flex:0 1 230px;min-width:90px;text-align:right;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ne-foot .ne-save,.ne-foot .ne-discard{min-width:96px}
.ui-dialog{z-index:110}.ui-dialog[hidden]{display:none}
.ui-dialog .box{width:min(640px,96%);max-height:92%;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.ui-dialog .box.wide{height:92%}.ui-dialog .box.code{width:min(980px,96%);height:min(640px,92%)}.ui-dialog .box.wide>.acts{margin-top:auto}.ui-dialog .box textarea{box-sizing:border-box;max-width:100%}
.ui-dialog .box>:not(h3):not(p):not(.acts){margin:0 14px}
.ui-dialog .acts .grow{flex:1}
.ne-old{height:340px;overflow:hidden auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);position:relative}
.ne-old .ne-row{cursor:default}.ne-used{height:auto;max-height:240px}.ne-an .ui-chip{flex:none}
`;

const win = new GUIComponent('NpcEditorWindow', CSS + Arte.CSS + Conversa.CSS + Sprite.CSS + Gesto.CSS + Modelos.CSS + Vida.CSS + Marcas.CSS + MobPicker.CSS + ITEM_CSS);
win.render = () => `<div id="NpcEditorWindow" class="ui-win ui-scope">
<div class="ne-title ui-win-title"><span class="ui-title-text">Editor de NPCs</span>
	<button class="ui-titlebtn ne-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x ne-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body ne-main">
	<div class="ne-side">
		<div class="ne-bar"><button class="ui-btn pri ne-new" disabled>Novo NPC</button><button class="ui-btn ne-trash" title="NPCs apagados, para trazer de volta">Apagados</button></div>
			<div class="ne-bar"><button class="ui-btn ne-zip" disabled title="Um .zip feito aqui, no Explorador de GRF ou no Sprite Studio">Abrir pacote…</button><button class="ui-btn ne-marks" disabled title="O que os NPCs têm em comum: a memória deles, as missões e as suas ações em código">Marcas e missões…</button><input type="file" class="ne-zin" accept=".zip" hidden></div>
		<div class="ne-bar"><input class="ne-q" data-ui-search placeholder="Procurar NPC"></div>
		<label class="ui-switch"><input type="checkbox" class="ne-here"><i></i>Só os deste mapa</label>
		<div class="ui-panel ne-list"><div class="rows"></div><div class="ne-none">Lendo os NPCs…</div></div>
	</div>
	<div class="ne-edit">
		<div class="ui-tabs ne-tabs"><button data-tab="look">Aparência</button><button data-tab="place">Lugar</button><button data-tab="does">O que faz</button><button data-tab="art">Arte de canto</button><button data-tab="life">Vida</button></div>
		<div class="ne-top">
			<div class="ne-stage"><canvas width="380" height="380"></canvas><button class="ui-iconbtn l" title="Girar">↺</button><span></span><button class="ui-iconbtn r" title="Girar">↻</button></div>
			<div>
				<div class="ln"><span>Nome</span><div><input class="ui-input grow ne-name" maxlength="23" placeholder="Nome do NPC"></div></div>
				<div class="ln"><span>Tamanho</span><div>${seg(SIZES, 'size')}</div></div>
				<div class="ln"><span>No mapa</span><div><label class="ui-switch" title="Desligado: fica guardado aqui, mas não aparece no jogo"><input type="checkbox" class="ne-on"><i></i></label><span class="hint ne-sum ne-state"></span></div></div>
				<div class="ln"><span>Lugar</span><div><span class="ne-sum ne-where"></span></div></div>
				<div class="ln"><span>Ao clicar</span><div><span class="ne-sum ne-does"></span></div></div>
			</div>
		</div>
		<div class="ne-pane" data-pane="look">
			<div class="ne-bar">${seg(SOURCES, 'src')}</div>
			<div class="ne-src" data-src="art"><div class="ne-bar"><input class="ne-aq" data-ui-search placeholder="Nome do arquivo ou ID">${NPC_KINDS.map(([v, t]) => `<button class="ui-chip" data-ak="${v}">${t}</button>`).join('')}</div><div class="ne-bar ne-an">${Anim.HTML}<span class="hint ne-sum ne-ac"></span></div><div class="ne-grid"></div></div>
			<div class="ne-src ne-big" data-src="mob"><b class="ne-mobname"></b><button class="ui-btn pri ne-mob">Escolher monstro…</button><span class="hint">Vale qualquer monstro, inclusive os criados no Editor de monstros. Como NPC ele fica parado e ninguém consegue atacá-lo.</span></div>
			<div class="ne-src" data-src="own"><div class="ne-bar"><button class="ui-btn pri ne-ofile" title="Um par .spr e .act, um .zip, uma imagem ou várias (uma por quadro)">Enviar desenho…</button><button class="ui-btn ne-odir" title="Uma pasta com arquivos .spr e .act">Enviar pasta…</button><span class="hint">Imagem comum também serve: PNG, GIF animado, WebP.</span><input type="file" class="ne-oin" accept="${Sprite.ACCEPT}" multiple hidden></div>
				<div class="ne-grid ne-owns"></div>
				<div class="ne-bar ne-own"><span class="hint ne-oname"></span><button class="ui-btn sm ne-oswap" title="Um arquivo novo no lugar deste, em todos os NPCs que o usam">Trocar o arquivo…</button><button class="ui-btn sm danger ne-odel">Apagar desenho</button></div></div>
			<div class="ne-src" data-src="char">
				<div class="ne-bar"><button class="ui-btn pri ne-me" title="Classe, cabelo, cores e peças do personagem que você está usando">Copiar o meu visual</button><button class="ui-btn ne-item">Escolher peça…</button><span class="hint ne-dh">Ou arraste um item da Mochila ou da Kafra até aqui.</span></div>
				<div class="ne-cols"><div>
					<div class="ln"><span>Classe</span><div><span class="ui-select"><select class="ne-job"></select></span></div></div>
					<div class="ln"><span>Sexo</span><div>${seg([[0, 'Mulher'], [1, 'Homem']], 'sex')}</div></div>
					${step('head', 'Cabelo')}
					<div class="ln ne-hc"><span>Cor do cabelo</span><div>${HAIR.map(([n, t, c]) => `<button data-hair="${n}" title="${t}" style="--c:${c}"></button>`).join('')}</div></div>
					${step('bodypalette', 'Cor da roupa')}
					<div class="ln"><span>Sentado</span><div><label class="ui-switch"><input type="checkbox" class="ne-sit"><i></i></label></div></div>
				</div><div>${PARTS.map(([k, t]) => `<div class="ln" data-row="${k}"><span>${t}</span><div><span class="sl" data-slotof="${k}"><span class="no"></span></span><span class="nm" data-part="${k}"></span><button class="ui-iconbtn" data-clear="${k}" title="Tirar">×</button></div></div>`).join('')}</div></div>
			</div>
		</div>
		<div class="ne-pane" data-pane="place"><div class="ui-card"><h3 class="ui-sec">Onde ele fica</h3><div class="ui-card-body">
			<div class="ne-places"></div>
			<div class="ne-bar"><button class="ui-btn sm ne-padd" title="Mais um lugar para este mesmo NPC, no mapa e na célula em que você está agora">+ Pôr também onde estou</button><span class="hint ne-sum ne-pn"></span></div>
			<div class="ln"><span>Mapa</span><div><span class="ne-sum ne-map"></span></div></div>
			<div class="ln"><span>Posição</span><div><input class="ui-input num" data-xy="x" inputmode="numeric" maxlength="3" title="X"><input class="ui-input num" data-xy="y" inputmode="numeric" maxlength="3" title="Y"><button class="ui-btn sm ne-pick">Marcar no chão</button><button class="ui-btn sm ne-mine" title="No mapa e na célula em que você está agora">Pôr onde estou</button><button class="ui-btn sm ne-go" title="Leva seu personagem até a frente dele">Ir até ele</button></div></div>
			<div class="ln"><span>Do jogo</span><div><span class="ne-sum ne-swaps"></span><button class="ui-btn sm ne-back" title="Apaga este NPC, e o do jogo volta na hora">Voltar ao original…</button></div></div>
			<div class="ln"><span>Rota ou área</span><div><label class="ui-switch"><input type="checkbox" class="ne-along"><i></i>Vai junto quando ele muda de lugar</label><span class="hint ne-sum">Desligado: só ele muda, e os pontos ficam onde estão.</span></div></div>
			<div class="ln"><span></span><div><span class="hint ne-ph">&nbsp;</span></div></div></div></div>
			<div class="ui-card"><h3 class="ui-sec">Para onde ele olha</h3><div class="ui-card-body ne-look"><div class="ne-dirs">${DIR_ORDER.map(d => (d < 0 ? '<span></span>' : `<button class="ui-btn" data-dir="${d}" title="${DIR.get(d)[2]}">${DIR.get(d)[1]}</button>`)).join('')}</div><span class="hint">Muitos NPCs do jogo só têm desenho de frente e de costas.</span></div></div>
				<div class="ui-card"><h3 class="ui-sec">Cena</h3><div class="ui-card-body">
				<div class="ln"><span>Nome da cena</span><div><input class="ui-input grow ne-scene" maxlength="40" placeholder="Ex.: Bancada de alquimia"><button class="ui-btn sm ne-carry" title="Clique no chão: todos os NPCs da cena mudam juntos, na hora">Mudar a cena de lugar…</button></div></div>
				<div class="ln"><span></span><div><span class="hint ne-sum ne-sh">&nbsp;</span></div></div></div></div>
		</div>
		<div class="ne-pane" data-pane="does">
			<div class="ne-bar"><span class="ui-select ne-kind"><select>${KINDS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></span><span class="hint ne-sum ne-kh"></span><button class="ui-btn ne-test" title="Mostra a conversa aqui, sem dar nem cobrar nada">Testar conversa</button><button class="ui-btn ne-src-see" title="O script que este formulário gera">Ver script</button></div>
			<div class="ne-bar ne-craft"><span class="k">Ofício</span>${OFICIOS.map(o => `<button class="ui-chip" data-craft="${o.key}" title="Quem fala com ele pode ${o.faz} enquanto estiver perto">${o.nome}</button>`).join('')}<span class="hint ne-sum ne-ch"></span></div>
			<div class="ne-wins"></div>
			<div class="ne-conv" hidden>${Conversa.HTML}</div>
			<div class="ne-mods" hidden>${Modelos.HTML}</div>
			<div class="ne-talk"><div class="hd"><span class="ne-tl"></span><span class="hint ne-tn"></span></div><textarea class="ui-input ne-text"></textarea></div>
		</div>
		<div class="ne-pane" data-pane="art">
			<div class="ne-bar"><span class="ne-side2">${seg(Arte.SIDES, 'side')}</span><button class="ui-btn ne-seeart" title="Mostra a arte na tela do jogo por 5 segundos, no lugar em que o jogador vai ver">Ver na tela</button><button class="ui-btn ne-noart">Tirar a arte</button><span class="hint ne-sum ne-ah"></span></div>
			${Arte.HTML}
		</div>
		<div class="ne-pane nv" data-pane="life"><div class="ne-seen">${Visto.HTML}</div><div class="ne-life">${Vida.HTML}</div></div>
	</div>
</div>
<div class="ui-win-foot ne-foot"><button class="ui-btn ghost danger ne-del">Apagar…</button><button class="ui-btn ghost ne-copy" title="Um NPC novo igual a este">Duplicar</button><button class="ui-btn ghost ne-hist" title="Versões salvas deste NPC">Histórico</button><button class="ui-btn ghost ne-pack" title="Um .zip com o NPC, o desenho e a arte dele">Baixar pacote</button><button class="ui-btn ghost ne-studio" disabled>${StudioSend.LABEL}</button><span class="grow"></span><span class="st">&nbsp;</span>
	<button class="ui-btn ghost ne-undo" disabled title="Volta a última mudança neste NPC">Desfazer</button><button class="ui-btn ghost ne-discard" disabled>Descartar</button><button class="ui-btn pri ne-save" disabled>Salvar</button></div>
<div class="ui-dialog ne-dlg" hidden><div class="box"></div></div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);
const fail = error => toast(error.message || String(error), 'bad');
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

// ---------------------------------------------------------------- servidor
let ask = null;
async function call(line, timeout = 15000) {
	if (!ask) throw new Error('Servidor indisponível.');
	if (line.length > 30000) {   // não cabe num pedido só: o texto, que é o último, vai em pedaços
		const cut = line.lastIndexOf(' '), all = line.slice(cut + 1);
		for (let i = 0; i * 28000 < all.length; i++) await call(`parte ${i} ${all.slice(i * 28000, (i + 1) * 28000)}`, timeout);
		line = `${line.slice(0, cut)} *`;
	}
	const text = String(await ask('npcedui', line, timeout)), bar = text.indexOf('|'), body = bar < 0 ? '' : text.slice(bar + 1);
	if (text.slice(0, bar) !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return JSON.parse(body || '{}');
}

// ---------------------------------------------------------------- estado
let here = null;               // { map, x, y } do GM, na última leitura
/** Onde o GM está agora: o mapa vem do servidor (trocar de mapa lê de novo) e a célula, do personagem na tela. */
const spot = () => { const p = Session.Entity?.position; return here && p ? { map: here.map, x: Math.floor(p[0]), y: Math.floor(p[1]) } : here; };
const saved = new Map();       // id -> { id, state, rev, by, npc, more: estado de cada um dos outros lugares }
const drafts = new Map();      // id (ou 'n1', 'n2'... dos novos) -> npc que está sendo mudado
const incoming = new Map();    // id -> desenho que voltou do Studio (#1358), esperando a janela ler os NPCs
let goTo = null;               // NPC pedido de fora, para escolher quando a lista chegar
let slot = 0;                  // qual dos lugares do NPC está escolhido na aba Lugar
let sel = null, busy = false, loading = 0, source = 'npc', resizer = null, fresh = 0, raf = 0, lastFrame = 0;
const isNew = id => typeof id === 'string';
const cur = () => drafts.get(sel) || saved.get(sel)?.npc || null;
/** O lugar escolhido: { map, x, y, dir }. O primeiro é o próprio NPC. */
const at = n => placeAt(n, Math.min(slot, n.places.length));
const isDirty = id => drafts.has(id) && (isNew(id) || write(drafts.get(id)) !== write(saved.get(id).npc));
/** O NPC escolhido, pronto para mudar. */
function edit() {
	const n = cur();
	if (!n || busy) return null;
	if (!drafts.has(sel)) drafts.set(sel, clone(n));
	return drafts.get(sel);
}
const past = new Map();       // id -> versões de antes, para o Desfazer
let typed = null, typedAt = 0;
function change(fn, typing = null) {
	const n = edit();
	if (!n) return;
	if (!typing || typing !== typed || Date.now() - typedAt > 1500) {   // uma palavra digitada volta de uma vez
		if (!past.has(sel)) past.set(sel, []);
		const list = past.get(sel);
		list.push(clone(n));
		if (list.length > 80) list.shift();
	}
	typed = typing;
	typedAt = Date.now();
	fn(n);
	paintAll(typing);
}
function undo() {
	const n = past.get(sel)?.pop();
	if (!n || busy) return;
	typed = null;
	drafts.set(sel, n);
	paintAll();
}

function take(p) {
	here = { map: p.map, x: p.x, y: p.y };
	saved.clear();
	for (const [id, state, rev, by, text, more = ''] of p.rows) saved.set(id, { id, state, rev, by, npc: read(text), more: [...more].map(Number) });
	for (const id of [...drafts.keys()]) if (!isNew(id) && !saved.has(id)) drafts.delete(id);
	if (sel != null && !saved.has(sel) && !drafts.has(sel)) sel = null;
}
/** O desenho que voltou do Studio entra no rascunho do NPC dele, por cima só da aparência. */
function takeIncoming() {
	if (busy || !here) return;
	for (const [id, art] of incoming) {
		const s = saved.get(id);
		incoming.delete(id);
		if (!s) continue;
		if (!drafts.has(id)) drafts.set(id, clone(s.npc));
		Object.assign(drafts.get(id), { sprite: NpcLive.hold(art), look: null });
		if (id === sel) source = 'own';
		toast(`Desenho novo do Studio para ${s.npc.name}: confira a prévia e Salve para valer.`);
	}
}
async function load() {
	const turn = ++loading;
	stopPick();
	try {
		const p = await call('lista'), arts = await call('artes').catch(() => null);   // servidor de antes: sem nomes
		if (turn !== loading) return;
		await Known.load(call).catch(() => {});   // servidor de antes: sem marcas
		if (turn !== loading) return;
		if (arts) Arte.setNames(arts.a);
		take(p);
		takeIncoming();
		if (goTo != null && saved.has(goTo)) goNow(); else if (goTo = null, sel == null) choose([...saved.values()].find(s => inMap(s.npc, here.map))?.id ?? saved.keys().next().value ?? null);
		else paintAll();
		if (arrived) openArrived();
	} catch (error) {
		if (turn !== loading) return;
		here = null;
		paintAll();
		setText($('.ne-none'), error.message || String(error));
	}
}

// ---------------------------------------------------------------- lista
const mapName = m => (m ? mapDisplay(m) : '');
const inMap = (n, map) => allPlaces(n).some(p => p.map === map);
/** "Morroc Town 160, 100 e mais 27 lugares". Com "Só os deste mapa", o deste mapa vem primeiro. */
function placesText(n, first = n) {
	const more = n.places.length;
	return n.map ? `${mapName(first.map)} ${first.x}, ${first.y}${more ? ` e mais ${more} ${more === 1 ? 'lugar' : 'lugares'}` : ''}` : 'Sem lugar';
}
const doesText = n => (n.kind === 'janela' ? (n.window ? `Abre ${JanelaHub.labelOf(n.window) || `“${n.window}” (não existe neste client)`}` : 'Falta escolher a janela') : n.kind === 'fala' ? 'Fala' : n.kind === 'conversa' ? (n.pages[0]?.opts.length ? `Conversa com ${n.pages[0].opts.length} ${n.pages[0].opts.length === 1 ? 'opção' : 'opções'}` : 'Conversa') : n.kind === 'loja' ? `Loja com ${n.shop.items.length} ${n.shop.items.length === 1 ? 'item' : 'itens'}` : n.kind === 'teleporte' ? `Leva para ${n.goes.length} ${n.goes.length === 1 ? 'lugar' : 'lugares'}` : n.kind === 'curandeiro' ? 'Cura e abençoa' : n.kind === 'placa' ? 'Placa' : n.kind === 'script' ? 'Script livre' : 'Nada: é só enfeite');
const STATE = { 0: 'Guardado, fora do jogo', 1: 'Está no jogo', 2: 'O mapa dele não existe mais', 3: 'O desenho dele não existe mais', 4: 'O mapa já tem NPCs demais' };
const lines = new Map();       // id -> linha
function rowHtml(name, small) { return `<canvas width="88" height="88"></canvas><div class="t"><b>${esc(name)}</b><small>${esc(small)}</small></div><span class="dot"></span>`; }
function paintList() {
	const q = lower($('.ne-q').value.trim()), only = prefs.here && here, all = [...[...drafts.keys()].filter(isNew).reverse(), ...saved.keys()];
	const shown = all.filter(id => { const n = drafts.get(id) || saved.get(id).npc; return id === sel || ((!only || inMap(n, here.map)) && (!q || lower(`${n.name} ${allPlaces(n).map(p => `${mapName(p.map)} ${p.map}`).join(' ')}`).includes(q))); });
	const box = $('.ne-list .rows');
	for (const [id, el] of lines) if (!shown.includes(id)) { el.remove(); lines.delete(id); }
	shown.forEach((id, i) => {
		const n = drafts.get(id) || saved.get(id).npc;
		let el = lines.get(id);
		if (!el) {
			el = document.createElement('div');
			el.innerHTML = rowHtml('', '');
			el.dataset.id = id;
			lines.set(id, el);
		}
		if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
		const state = saved.get(id)?.state ?? 0, lost = (saved.get(id)?.more || []).filter(x => x > 1).length;
		el.className = `ne-row${id === sel ? ' on' : ''}${isDirty(id) ? ' dirty' : ''}${n.on && state < 2 ? '' : ' off'}`;
		el.title = isNew(id) ? 'Novo, ainda não salvo' : isDirty(id) ? 'Tem mudanças não salvas' : `${STATE[state]}${lost ? `. ${lost} ${lost === 1 ? 'lugar está' : 'lugares estão'} com problema: veja a aba Lugar` : ''}`;
		setText(el.querySelector('b'), n.name || 'Sem nome');
		setText(el.querySelector('small'), placesText(n, only ? allPlaces(n).find(p => p.map === here.map) || n : n));
		const key = `${n.sprite}${JSON.stringify(n.look)}`;
		if (el.dataset.art !== key) { el.dataset.art = key; paintNpc(el.querySelector('canvas'), { ...n, dir: 4 }, { still: true, max: 2 }); }
	});
	setText($('.ne-none'), !here || shown.length ? '' : all.length ? 'Nenhum NPC com esse filtro.' : 'Nenhum NPC ainda. Clique em Novo NPC.');
}

// ---------------------------------------------------------------- aparência
let art = [], artOut = 0, artKind = '', artFor = '', worn = null, anim = { idle: false, walk: false }, animTurn = 0;
const seen = new IntersectionObserver(entries => {
	for (const e of entries) {
		if (!e.isIntersecting) continue;
		seen.unobserve(e.target);
		const cell = e.target, id = Number(cell.dataset.art);
		exists(id).then(ok => { if (ok) paintNpc(cell.firstChild, { sprite: id, look: null, dir: 4 }, { still: true, max: 2 }); else { cell.classList.add('none'); cell.title = 'Este client não tem o arquivo'; } });
	}
}, { rootMargin: '150px' });
function drawArt() {
	const grid = $('[data-src=art] .ne-grid'), n = cur();
	for (const [id, name] of art.slice(artOut, artOut + STEP)) {
		const cell = document.createElement('div');
		cell.className = `ne-cell${n && !n.look && n.sprite === id ? ' on' : ''}`;
		cell.dataset.art = id;
		cell.title = `${name} (${id})`;
		cell.innerHTML = `<canvas width="152" height="152"></canvas><small>${esc(name)}</small>`;
		grid.append(cell);
		seen.observe(cell);
	}
	artOut += STEP;
}
function findArt(force = false) {
	const key = `${source}|${artKind}|${anim.idle}${anim.walk}|${lower($('.ne-aq').value.trim())}`;
	if (!force && key === artFor) { for (const c of $$('[data-src=art] .ne-cell')) c.classList.toggle('on', !cur()?.look && Number(c.dataset.art) === cur()?.sprite); return; }
	artFor = key;
	const q = lower($('.ne-aq').value.trim()), sex = name => (/^\d+_F_/i.test(name) ? 'f' : /^\d+_M_/i.test(name) ? 'm' : 'o');
	art = (source === 'hom' ? homIds() : npcIds()).filter(([id, name]) => (!q || lower(name).includes(q) || String(id).startsWith(q)) && (source === 'hom' || !artKind || sex(name) === artKind));
	const turn = ++animTurn, moving = anim.idle || anim.walk;
	setText($('.ne-ac'), '');
	if (moving) {   // o resultado fica guardado: só a primeira vez demora
		const grid = $('[data-src=art] .ne-grid'), wait = `<div class="ne-none">Lendo as animações…</div>`;
		seen.disconnect();
		grid.innerHTML = wait;
		Anim.scan(art.map(a => a[0]), (n, all) => { if (turn === animTurn) setText($('.ne-ac'), `Lendo ${n} de ${all}`); }).then(() => {
			if (turn !== animTurn || !win.__active) return;
			art = art.filter(([id]) => Anim.has(id, anim));
			setText($('.ne-ac'), `${art.length} ${art.length === 1 ? 'desenho' : 'desenhos'}`);
			showArt();
		});
		return;
	}
	showArt();
}
function showArt() {
	const now = art.findIndex(([id]) => id === cur()?.sprite);
	if (now > 0 && !cur().look) art.unshift(...art.splice(now, 1));   // o que ele usa agora vem primeiro
	artOut = 0;
	seen.disconnect();
	$('[data-src=art] .ne-grid').replaceChildren();
	$('[data-src=art] .ne-grid').scrollTop = 0;
	drawArt();
}
/** O visual do personagem em uso, com os nomes do CharSprite. */
function myLook() {
	const e = Session.Entity;
	if (!e) return null;
	const v = k => Math.max(0, Number(e[k]) || 0);
	return { sprite: v('job'), look: Object.fromEntries(LOOK.map(k => [k, k === 'sit' ? 0 : k === 'sex' ? Math.min(1, v(k)) : v(k)])) };
}
/** Peça e desenho -> item, para mostrar o nome. */
function itemOf(part, view) {
	if (!worn) {
		worn = new Map();
		for (const id of ItemMeta.ids()) { const l = lookOf(id); if (l?.part && l.v && !worn.has(`${l.part}:${l.v}`)) worn.set(`${l.part}:${l.v}`, id); }
	}
	return worn.get(`${part}:${view}`);
}
const jobName = id => String(MonsterTable[id] || `Classe ${id}`);
function paintLook(typing) {
	const n = cur();
	for (const b of $$('[data-seg=src] button')) { b.classList.toggle('on', b.dataset.v === source); b.disabled = !n || busy; }
	for (const box of $$('[data-src]')) box.hidden = box.dataset.src !== (source === 'npc' || source === 'hom' ? 'art' : source);
	if (source === 'npc' || source === 'hom') {
		for (const c of $$('[data-ak]')) { c.classList.toggle('on', c.dataset.ak === artKind); c.disabled = source === 'hom'; }
		if (win.__active && prefs.tab === 'look') findArt();
	} else if (source === 'own') paintOwn();
	else if (source === 'mob') setText($('.ne-mobname'), n && !n.look && sourceOf(n) === 'mob' && n.sprite ? `${MobPicker.nameOf(n.sprite)} (${n.sprite})` : 'Nenhum monstro escolhido');
	else {
		const l = n?.look, job = $('.ne-job');
		if (l && !job.querySelector(`option[value="${n.sprite}"]`)) job.insertAdjacentHTML('beforeend', `<option value="${n.sprite}">${esc(jobName(n.sprite))}</option>`);
		job.value = l ? String(n.sprite) : '';
		for (const b of $$('[data-seg=sex] button')) { b.classList.toggle('on', !!l && Number(b.dataset.v) === l.sex); b.disabled = !l || busy || ONE_SEX.has(n.sprite); }
		for (const i of $$('[data-look]')) { i.disabled = !l || busy; if (i !== typing) i.value = l ? l[i.dataset.look] : ''; }
		const top = { head: styles(n?.sprite || 0), bodypalette: clothMax };
		for (const b of $$('[data-st]')) { const k = b.dataset.st; b.disabled = !l || busy || (Number(b.dataset.d) < 0 ? l[k] <= (k === 'head' ? 1 : 0) : l[k] >= top[k]); }
		for (const t of $$('[data-top]')) setText(t, !l ? '' : t.dataset.top === 'bodypalette' && l.bodypalette > 8 ? colorName(l.bodypalette) : top[t.dataset.top] ? `até ${top[t.dataset.top]}` : 'só a original');
		for (const b of $$('[data-hair]')) { const c = Number(b.dataset.hair); b.classList.toggle('on', !!l && (l.headpalette === 8 ? 0 : l.headpalette) === c); b.disabled = !l || busy || !hairSet.has(c); }   // a 8 do jogo é igual à 0
		if (l) readColors(n);
		$('.ne-sit').checked = !!l?.sit;
		for (const [k] of PARTS) {
			const el = $(`[data-part=${k}]`), v = l?.[k] || 0, id = v ? itemOf(k, v) : 0;
			setText(el, v ? (id ? itemName(id) : `Desenho ${v}`) : 'Nada');
			el.title = el.textContent;
			$(`[data-clear=${k}]`).disabled = !v || busy;
			const box = $(`[data-slotof=${k}]`);
			if (box.dataset.id !== String(id || '')) { box.dataset.id = id || ''; box.replaceChildren(id ? ItemSlot.create({ ITID: id, IsIdentified: 1 }) : Object.assign(document.createElement('span'), { className: 'no' })); }
		}
	}
}
/** Lê que cores existem para este visual e tira a que não existe: com ela o desenho inteiro some. */
function readColors(n) {
	const { sprite: job, look } = n, key = `${job}|${look.sex}|${look.head}`, id = sel;
	if (key === looksFor) return;
	looksFor = key;
	Promise.all([hairColors({ job, sex: look.sex, head: look.head }), clothColors({ job, sex: look.sex })]).then(([hair, cloth]) => {
		if (key !== looksFor) return;
		hairSet = hair;
		clothMax = cloth;
		const l = cur()?.look, badHair = l && l.headpalette !== 8 && !hair.has(l.headpalette), badCloth = l && l.bodypalette > cloth;
		if (sel === id && drafts.has(id) && (badHair || badCloth)) change(d => { if (badHair) d.look.headpalette = 0; if (badCloth) d.look.bodypalette = 0; });
		else if (win.__active) paintLook();
	});
}
let ownFor = '';
function paintOwn() {
	const grid = $('.ne-owns'), n = cur(), all = NpcLive.list(), wait = n && !n.look && NpcLive.held(n.sprite), key = all.map(s => `${s.id}${s.file}${s.name}`).join(), now = n && !n.look ? NpcLive.get(n.sprite) : null;
	if (key !== ownFor || (!all.length && !grid.childElementCount)) {
		ownFor = key;
		grid.innerHTML = all.map(s => `<div class="ne-cell" data-art="${s.id}" title="${esc(s.name)} (${s.id})${s.walks ? ', tem animação de andar' : ''}"><canvas width="152" height="152"></canvas><small>${esc(s.name)}</small></div>`).join('') || '<div class="ne-none">Nenhum desenho seu ainda. Clique em Enviar desenho… ou solte os arquivos aqui.</div>';
		for (const c of grid.querySelectorAll('.ne-cell')) seen.observe(c);
	}
	for (const c of grid.querySelectorAll('.ne-cell')) c.classList.toggle('on', !!now && Number(c.dataset.art) === now.id);
	setText($('.ne-oname'), wait ? 'Desenho novo do Studio: entra em Os meus quando você salvar.' : now ? `${now.name}: ${now.walks ? 'tem animação de andar' : 'sem animação de andar'}` : all.length ? 'Clique num desenho para usar.' : '');
	$('.ne-oswap').disabled = $('.ne-odel').disabled = !now || busy;
	for (const b of $$('.ne-ofile,.ne-odir')) b.disabled = !n || busy;
}
function setSource(v) {
	source = v;
	if (v === 'char' && !cur()?.look) change(n => { const me = myLook(); Object.assign(n, me ? { sprite: me.sprite, look: me.look } : { sprite: 0, look: Object.fromEntries(LOOK.map(k => [k, k === 'head' ? 1 : 0])) }); });
	else paintAll();
}

// ---------------------------------------------------------------- arrastar item da Mochila, da Kafra ou do Equipamento
/** O item que está sendo arrastado e a peça em que ele aparece: { part, v } ou null. */
function dragged(event) {
	let drag = window._OBJ_DRAG_;
	if (!drag && event?.dataTransfer) try { drag = JSON.parse(event.dataTransfer.getData('Text')); } catch { drag = null; }
	const id = drag?.type === 'item' ? Number(drag.data?.ITID) : 0;
	return id > 0 ? { id, look: lookOf(id) } : null;
}
function markDrop(on) {
	const d = on ? dragged() : null, dress = d && prefs.tab === 'look' && source === 'char' && cur()?.look, part = dress ? d.look?.part : '', cols = $('.ne-cols');
	if (!cols) return;
	cols.classList.toggle('drag', !!dress);
	for (const row of $$('.ne-cols [data-row]')) row.classList.toggle('can', !!part && row.dataset.row === part);
	setText($('.ne-dh'), !dress ? 'Ou arraste um item da Mochila ou da Kafra até aqui.' : part ? `Solte para vestir em ${PARTS.find(p => p[0] === part)[1]}.` : 'Este item não aparece no personagem.');
}
function initDrop() {
	const box = $('#NpcEditorWindow'), stop = () => markDrop(false);
	document.addEventListener('dragstart', () => setTimeout(() => { if (win.__active) markDrop(true); }), true);   // o item preenche o _OBJ_DRAG_ depois deste aviso
	document.addEventListener('dragend', stop, true);
	document.addEventListener('drop', () => setTimeout(stop), true);
	box.addEventListener('dragover', event => {
		if (!dragged()) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	});
	box.addEventListener('drop', event => {
		const d = dragged(event);
		if (!d) return;
		event.preventDefault();
		event.stopImmediatePropagation();   // senão o jogo soltaria o item no chão
		delete window._OBJ_DRAG_;
		stop();
		if (!cur()?.look || prefs.tab !== 'look' || source !== 'char') toast('Para vestir o NPC, abra Aparência e escolha Personagem.', 'warn');
		else if (!d.look?.part) toast(`${itemName(d.id)} não aparece no personagem.`, 'warn');
		else change(n => { n.look[d.look.part] = d.look.v; });
	});
}

// ---------------------------------------------------------------- lugar e o que faz
const picking = () => AreasNoChao.picking();
function stopPick() { if (!picking()) return false; AreasNoChao.cancel(); carrying = false; paintPlace(); vida?.paint(); return true; }
/** Muda de lugar e leva junto a área ou a rota; em outro mapa, os pontos não valem mais. */
/** `along`: os pontos vão junto. Em outro mapa eles não existem, e somem. */
function moveTo(n, map, x, y, along = true) {
	const l = n.life;
	if (map === n.map) { if (along) l.points = l.points.map(([a, b, ...own]) => [Math.max(1, a + x - n.x), Math.max(1, b + y - n.y), ...own]); }
	else if (l.walk) Object.assign(l, { walk: '', points: [] });
	Object.assign(n, { map, x, y });
}
/** Muda o lugar escolhido. Só o primeiro tem rota ou área. */
function moveSlot(n, map, x, y, along = true) { if (at(n) === n) moveTo(n, map, x, y, along); else Object.assign(at(n), { map, x, y }); }
function addPlace() {
	const h = spot(), n = cur();
	if (!h || !n) return;
	if (n.places.length >= PLACES) { toast(`Cabem até ${PLACES + 1} lugares.`, 'warn'); return; }
	slot = n.places.length + 1;
	change(d => { d.places.push({ ...h, dir: 4 }); });
	const box = $('.ne-places');
	box.scrollTop = box.scrollHeight;
}
/** Tirar o primeiro: o segundo assume, e a rota só fica se for no mesmo mapa. */
function cutPlace(i) {
	if (slot > i || slot === cur().places.length) slot = Math.max(0, slot - 1);
	change(n => {
		if (i > 0) { n.places.splice(i - 1, 1); return; }
		const next = n.places.shift();
		moveTo(n, next.map, next.x, next.y, false);
		n.dir = next.dir;
	});
}
let carrying = false;
const mates = n => (n?.scene.trim() ? [...saved.values()].filter(s => s.npc.scene === n.scene.trim()) : []);
function carry() {
	const s = saved.get(sel);
	if (!s || !here) return;
	carrying = true;
	AreasNoChao.pick({ rx: 0, ry: 0, color: COLOR, label: `${s.npc.scene}: ${s.npc.name} vem para cá`, done: async (x, y) => {
		carrying = false;
		busy = true;
		paintAll();
		try { const p = await call(`levar ${s.id} ${s.rev} ${here.map} ${x} ${y}`, 30000); take(p); toast('A cena mudou de lugar.'); } catch (error) { fail(error); }
		busy = false;
		paintAll();
	} });
	paintPlace();
}
function startPick() {
	const n = edit();
	if (!n || !here) return;
	AreasNoChao.pick({ rx: 0, ry: 0, color: COLOR, label: `${n.name || 'NPC'}: clique para marcar`, done: (x, y) => { change(d => moveSlot(d, here.map, x, y, prefs.along)); } });
	paintPlace();
}
let placesFor = '';
function paintPlaces(n) {
	const box = $('.ne-places'), list = n ? allPlaces(n) : [], bad = saved.get(sel)?.more || [], clean = n && !isDirty(sel);
	const key = JSON.stringify([sel, busy, clean, bad, list.map(p => [p.map, p.x, p.y])]);
	if (n) slot = Math.min(slot, n.places.length);
	$('.ne-padd').disabled = !n || !here || busy;
	setText($('.ne-pn'), !n ? '\u00a0' : list.length > 1 ? `${list.length} lugares. O que você muda no NPC vale em todos.` : 'O mesmo NPC pode ficar em vários lugares.');
	if (key !== placesFor || !box.childElementCount) {
		placesFor = key;
		const lost = i => (clean && i > 0 && bad[i - 1] > 1 ? STATE[bad[i - 1]] : '');
		box.innerHTML = list.map((p, i) => `<div class="ne-place${lost(i) ? ' bad' : ''}" data-slot="${i}" title="${esc(lost(i) || p.map)}"><b>${esc(mapName(p.map) || 'Sem lugar')}</b><small>${p.x}, ${p.y}</small><button class="ui-iconbtn" data-visit="${i}" title="Ir até ele"${isNew(sel) || busy || !clean ? ' disabled' : ''}>➜</button><button class="ui-iconbtn" data-cutplace="${i}" title="Tirar deste lugar"${list.length < 2 || busy ? ' disabled' : ''}>×</button></div>`).join('');
	}
	for (const r of box.children) r.classList.toggle('on', Number(r.dataset.slot) === slot);
}
function paintPlace(typing = null) {
	const n = cur(), p = n && at(n), away = n && here && p.map !== here.map, pick = $('.ne-pick');
	paintPlaces(n);
	setText($('.ne-map'), p?.map ? `${mapName(p.map)}${mapName(p.map) === p.map ? '' : ` (${p.map})`}` : '–');
	for (const i of $$('[data-xy]')) { i.disabled = !n || busy; if (i !== typing) i.value = p ? p[i.dataset.xy] : ''; }
	pick.disabled = !n || !here || busy;
	$('.ne-along').disabled = !n?.life.points.length || p !== n || busy;
	pick.textContent = picking() && !carrying ? 'Cancelar' : 'Marcar no chão';
	pick.classList.toggle('on', picking() && !carrying);
	const scene = $('.ne-scene'), all = mates(n), loose = isNew(sel) || all.some(s => isDirty(s.id));
	scene.disabled = !n || busy;
	if (scene !== typing) scene.value = n?.scene || '';
	$('.ne-carry').disabled = !here || busy || !all.length || loose || isDirty(sel);
	setText($('.ne-carry'), carrying ? 'Cancelar' : 'Mudar a cena de lugar…');
	setText($('.ne-sh'), carrying ? 'Clique no chão: é onde este NPC fica, e os outros vão junto. Esc cancela.' : !n?.scene.trim() ? 'NPCs com o mesmo nome de cena mudam de lugar juntos.' : loose || isDirty(sel) ? 'Salve os NPCs da cena para poder mudá-la de lugar.' : `Nesta cena: ${all.map(s => s.npc.name).join(', ')}.`);
	$('.ne-mine').disabled = !n || !here || busy;
	setText($('.ne-swaps'), !n?.swaps.length ? 'Não substitui nenhum NPC do jogo.' : `Fica no lugar de ${n.swaps.length === 1 ? 'um NPC' : `${n.swaps.length} NPCs`} do jogo${n.on ? '' : ', que também está escondido'}. Desligar “No mapa” tira os dois.`);
	$('.ne-back').disabled = !n?.swaps.length || isNew(sel) || busy;
	$('.ne-go').disabled = !n || isNew(sel) || busy;
	setText($('.ne-ph'), picking() && !carrying ? 'Clique no chão, no lugar dele. Esc cancela.' : n?.places.length && n.life.walk ? 'Só o do primeiro lugar anda. Nos outros, ele fica parado.' : away ? 'Este lugar é em outro mapa. Marcar no chão o traz para o mapa em que você está.' : '\u00a0');
	for (const b of $$('[data-dir]')) { b.classList.toggle('on', !!n && Number(b.dataset.dir) === p.dir); b.disabled = !n || busy; }
}
let winsFor = '';
const KIND_HINT = { janela: 'Clicar nele abre a janela escolhida.', conversa: 'Ele fala e o jogador escolhe o que fazer.', fala: 'Clicar nele mostra a fala.', loja: 'Vende os itens que você escolher, pelo seu preço.', teleporte: 'O jogador escolhe para onde ir.', curandeiro: 'Cura e dá bênçãos, de graça ou por um preço.',
	placa: 'Mostra um texto, sem nome de quem fala.', enfeite: 'Clicar nele não faz nada.', script: 'Para o que os outros tipos não cobrem.' };
const TALK_LABEL = { janela: 'Fala antes de abrir (opcional)', fala: 'Fala', placa: 'Texto da placa', loja: 'Fala antes de abrir a loja (opcional)', teleporte: 'O que ele pergunta (opcional)', curandeiro: 'O que ele diz (opcional)' };
const TALK_HINT = { janela: 'Vazio: a janela abre direto, sem conversa.', loja: 'Vazio: a loja abre direto.', teleporte: 'Vazio: “Para onde você quer ir?”', curandeiro: 'Vazio: ele só pergunta se você aceita o preço; de graça, atende calado.', placa: 'O que está escrito. Cada linha é uma linha da caixa.' };
let models = null, vida = null, seen_ = null, commons = null;
/** Ofício (#1437): por si, o das janelas que ele abre; o clique marca ou tira à mão. */
const both = list => list.join(' e '), wins = list => `${list.length > 1 ? 'as janelas' : 'a janela'} ${both(list.map(o => JanelaHub.labelOf(o.janela) || o.janela))}`;
function craftHint(n) {
	const has = craftsOf(n), mine = OFICIOS.filter(o => has.includes(o.key)), shut = OFICIOS.filter(o => !has.includes(o.key) && opens(n, o.janela)), dumb = mine.filter(o => !opens(n, o.janela));
	if (shut.length) return `Abre ${wins(shut)}, mas não deixa ${both(shut.map(o => o.faz))}.`;
	if (!mine.length) return 'Nenhum: ele não libera alquimia nem cozinha.';
	return `Quem fala com ele pode ${both(mine.map(o => o.faz))} por perto.${dumb.length ? ` Não abre ${wins(dumb)}.` : ''}`;
}
function paintCrafts(n) {
	const has = n ? craftsOf(n) : [], text = n ? craftHint(n) : '\u00a0';
	for (const b of $$('[data-craft]')) { b.classList.toggle('on', has.includes(b.dataset.craft)); b.disabled = !n || busy; }
	setText($('.ne-ch'), text);
	$('.ne-ch').title = text;
}
function toggleCraft(key) {
	change(n => {
		const has = craftsOf(n), list = OFICIOS.map(o => o.key).filter(k => (k === key) !== has.includes(k)), o = OFICIOS.find(x => x.key === key);
		if (list.includes(key) && n.kind === 'janela' && !n.window) n.window = o.janela;
		n.crafts = list.join() === autoCrafts(n).join() ? null : list;
	});
}
function paintDoes(typing) {
	const n = cur(), kind = n?.kind || 'janela', wins = $('.ne-wins'), talk = $('.ne-text');
	const pickKind = $('.ne-kind select'), modeled = ['loja', 'teleporte', 'curandeiro', 'script'].includes(kind);
	pickKind.value = kind;
	pickKind.disabled = $('.ne-src-see').disabled = !n || busy;
	$('.ne-src-see').style.visibility = kind === 'script' ? 'hidden' : '';
	$('.ne-mods').hidden = !modeled;
	$('.ne-mods').classList.toggle('fit', kind === 'curandeiro');
	setText($('.ne-kh'), KIND_HINT[kind]);
	paintCrafts(n);
	wins.hidden = kind !== 'janela';
	$('.ne-talk').hidden = !TALKS.has(kind);
	$('.ne-conv').hidden = kind !== 'conversa';
	$('.ne-top').hidden = prefs.tab === 'does' && kind === 'conversa';   // o mapa da conversa precisa do lugar; as abas ficam onde estão
	$('.ne-test').style.visibility = kind === 'conversa' ? '' : 'hidden';
	$('.ne-talk').classList.toggle('big', kind === 'fala' || kind === 'placa');
	models.paint(typing);
	if (kind === 'janela') {
		const list = JanelaHub.list(), key = list.map(w => w.id).join();
		if (key !== winsFor) { winsFor = key; wins.innerHTML = list.map(w => `<div class="ne-win" data-win="${esc(w.id)}" title="${esc(w.label)}"><span class="ic">${w.art}</span><b>${esc(w.label)}</b></div>`).join(''); }
		for (const w of wins.children) w.classList.toggle('on', !!n && w.dataset.win === n.window);
	}
	setText($('.ne-tl'), TALK_LABEL[kind] || 'Fala');
	setText($('.ne-tn'), n ? `${bytes(n.talk)} de ${TALK_BYTES}` : '');
	talk.disabled = !n || busy;
	talk.placeholder = TALK_HINT[kind] || 'O que ele diz. Cada linha é uma linha da caixa de conversa.';
	if (talk !== typing) talk.value = n?.talk || '';
}

// ---------------------------------------------------------------- arte de canto e conversa
let gallery = null, talks = null;
/** Não mostra fala nenhuma: a arte de canto não teria quando aparecer. */
const silent = n => n.kind === 'enfeite' || n.kind === 'script' || (['janela', 'loja', 'curandeiro'].includes(n.kind) && !n.talk.trim() && !(n.kind === 'curandeiro' && n.heal.fee));
function paintArt() {
	const n = cur(), a = n?.art, dumb = n && silent(n);
	for (const b of $$('[data-seg=side] button')) { b.classList.toggle('on', !!a && Number(b.dataset.v) === a.side); b.disabled = !a || busy; }
	$('.ne-seeart').disabled = !a;
	$('.ne-noart').disabled = !a || busy;
	setText($('.ne-ah'), dumb ? 'Só aparece com uma fala, e ele não fala.' : a ? 'Aparece com a fala, no lado escolhido.' : 'Clique numa arte para usar.');
	if (win.__active && prefs.tab === 'art') gallery.paint();
}
let artPaste = null;   // Ctrl+V no diálogo de arte de uma fala
async function nameArt(file, name) { try { Arte.setNames((await call(`arte ${file} ${encodeURIComponent(name)}`)).a); } catch (error) { fail(error); } }
/** Em que NPCs a arte está, salvos ou no rascunho aberto: [{ name, where }]. */
function artUsers(file) {
	const out = [];
	for (const id of new Set([...saved.keys(), ...drafts.keys()])) {
		const both = [saved.get(id)?.npc, drafts.get(id)].filter(Boolean), main = both.some(n => n.art?.file === file), talksWith = Math.max(...both.map(n => n.pages.filter(p => p.art?.file === file).length));
		if (main || talksWith) out.push({ name: both.at(-1).name || 'Sem nome', where: [main && 'arte do NPC', talksWith && `${talksWith} ${talksWith === 1 ? 'fala' : 'falas'}`].filter(Boolean).join(' e ') });
	}
	return out;
}
/** Depois de trocar (`to`) ou apagar uma arte no servidor: rascunhos e lista acompanham. */
async function artGone(file, to = '') {
	const turn = a => (a?.file === file ? (to ? { ...a, file: to } : null) : a);
	for (const n of drafts.values()) { n.art = turn(n.art); for (const p of n.pages) p.art = turn(p.art); }
	take(await call('lista'));
	paintAll();
	gallery.refresh();
}
function editArt(file) {
	const users = artUsers(file), box = dialog(`<h3>Editar arte</h3><div class="na-up"><div class="pv"><img alt="" style="max-width:100%;max-height:100%"></div><div class="op"><div>Nome da arte</div><input class="ui-input na-title" maxlength="40"><button class="ui-btn ne-aswap">Trocar a imagem…</button><input type="file" accept="image/*" hidden><span class="hint">${users.length ? `A imagem nova entra no lugar desta em: ${esc(users.map(u => u.name).join(', '))}.` : 'Nenhum NPC usa esta arte.'}</span></div></div>${acts('&nbsp;', 'Salvar nome')}`);
	const label = box.querySelector('.na-title'), ok = box.querySelector('[data-a=ok]'), input = box.querySelector('input[type=file]');
	Arte.show(box.querySelector('img'), file);
	label.value = Arte.nameOf(file) === 'Sem nome' ? '' : Arte.nameOf(file);
	label.addEventListener('input', () => { ok.disabled = !label.value.trim(); });
	ok.disabled = !label.value;
	label.focus({ preventScroll: true });
	const swap = f => Arte.askUpload({ dialog, close: closeDialog, fail }, f, async (to, name) => {
		try {
			if (to !== file) { const r = await call(`trocararte ${file} ${to}`, 30000); await nameArt(to, name); await artGone(file, to); toast(r.n ? `Trocada em ${r.n} ${r.n === 1 ? 'NPC' : 'NPCs'}, já no jogo.` : 'Imagem trocada.'); } else await nameArt(to, name);
			gallery.refresh();
		} catch (error) { fail(error); }
	}, { title: 'Trocar a imagem', name: label.value });
	artPaste = swap;
	box.querySelector('.ne-aswap').addEventListener('click', () => input.click());
	input.addEventListener('change', () => { if (input.files[0]) swap(input.files[0]); });
	buttons(box, () => { nameArt(file, label.value.trim()).then(() => { gallery.refresh(); paintAll(); }); }, () => { artPaste = null; });
}
function dropArt(file) {
	const users = artUsers(file);
	const box = dialog(`<h3>Apagar a arte ${esc(Arte.nameOf(file))}?</h3>${users.length ? `<p>Ela está em uso em ${users.length} ${users.length === 1 ? 'NPC' : 'NPCs'} e vai sair ${users.length === 1 ? 'dele' : 'deles'} agora, no jogo também:</p><div class="ne-old ne-used">${users.map(u => `<div class="ne-row"><div class="t"><b>${esc(u.name)}</b><small>${esc(u.where)}</small></div></div>`).join('')}</div>` : '<p>Nenhum NPC usa esta arte.</p>'}<div class="acts"><span class="hint">Quem voltar pelo Histórico ainda a mostra.</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn danger" data-a="ok">${users.length ? 'Apagar e tirar dos NPCs' : 'Apagar'}</button></div>`);
	buttons(box, () => { call(`tirararte ${file}`, 30000).then(async p => { Arte.setNames(p.a); await artGone(file); toast(p.n ? `Arte apagada e tirada de ${p.n} ${p.n === 1 ? 'NPC' : 'NPCs'}.` : 'Arte apagada.'); }).catch(fail); });
}
/** Escolher a arte de uma página da conversa. */
function pickArt({ file, side, done, back = () => {} }) {
	let now = file, where = side;
	const box = dialog(`<h3>Arte de canto desta fala</h3><div class="ne-bar"><span class="ne-side2">${seg(Arte.SIDES, 'pside')}</span></div>${Arte.HTML}${acts('Vale só para esta fala.', 'Usar esta')}`, 'wide'), ok = box.querySelector('[data-a=ok]');
	const paintSide = () => { for (const b of box.querySelectorAll('[data-seg=pside] button')) b.classList.toggle('on', Number(b.dataset.v) === where); ok.disabled = !now; };
	for (const b of box.querySelectorAll('[data-seg=pside] button')) b.addEventListener('click', () => { where = Number(b.dataset.v); paintSide(); });
	const list = Arte.attach(box, { get: () => now, pick: f => { now = f; paintSide(); }, fail, upload: (f, got) => Arte.askUpload({ dialog, close: closeDialog, fail }, f, async (name, text) => { await nameArt(name, text); got(name); pickArt({ file: name, side: where, done, back }); }) });
	artPaste = list.send;
	paintSide();
	list.paint();
	buttons(box, a => { artPaste = null; list.stop(); if (a === 'ok') done({ side: where, file: now }); }, () => { artPaste = null; back(); });
}
function pickAny({ title, stack = false, taken = () => '', done, back = () => {} }) {
	const box = dialog(`<h3>${esc(title)}</h3>${ITEM_HTML}${acts(stack ? 'Só item que empilha: assim ninguém perde um equipamento com refino ou carta.' : '&nbsp;', 'Escolher')}`, 'wide');
	const pick = attachItems(box, { one: true, taken: id => taken(id) || (stack && !stackable({ ITID: id, IsIdentified: 1 }) ? 'não empilha' : ''), changed: c => { box.querySelector('[data-a=ok]').disabled = !c.size; } });
	pick.focus?.();
	buttons(box, () => { done([...pick.chosen][0]); }, back);
}

// ---------------------------------------------------------------- desenho
function paintTop(typing) {
	const n = cur(), name = $('.ne-name'), state = saved.get(sel)?.state;
	name.disabled = !n || busy;
	if (name !== typing) name.value = n?.name || '';
	for (const b of $$('[data-seg=size] button')) { b.classList.toggle('on', !!n && Number(b.dataset.v) === n.size); b.disabled = !n || busy; }
	$('.ne-on').checked = !!n?.on;
	$('.ne-on').disabled = !n || busy;
	setText($('.ne-state'), !n ? '\u00a0' : isNew(sel) ? 'Aparece no jogo quando você salvar' : isDirty(sel) ? (!n.on && saved.get(sel)?.npc.on ? `Sai do jogo quando você salvar${n.swaps.length ? ', e o original continua escondido' : ''}` : 'O jogo ainda mostra a versão salva') : !n.on && n.swaps.length ? 'Fora do jogo, ele e o original' : STATE[state]);
	setText($('.ne-where'), n?.map ? placesText(n, at(n)) : '\u00a0');
	setText($('.ne-does'), n ? [doesText(n), ...OFICIOS.filter(o => craftsOf(n).includes(o.key)).map(o => o.nome)].join(' · ') : '\u00a0');
	setText($('.ne-stage span'), n ? DIR.get(at(n).dir)[2] : '');
	for (const b of $$('.ne-stage button')) b.disabled = !n || busy;
	for (const b of $$('.ne-tabs button')) b.classList.toggle('on', b.dataset.tab === prefs.tab);
	for (const p of $$('.ne-pane')) p.hidden = p.dataset.pane !== prefs.tab;
}
function paintFoot() {
	const n = cur(), d = n && isDirty(sel), why = d ? problem(n)?.why : '', key = Hotkeys.label(saveKey.key());
	setText($('.ne-foot .st'), busy ? 'Salvando…' : !n ? '\u00a0' : why || (d ? 'Não salvo' : 'Tudo salvo'));
	$('.ne-foot .st').classList.toggle('warn', !!why && !busy);
	$('.ne-foot .st').title = why || '';
	$('.ne-save').disabled = !d || busy;   // com algo faltando ele continua ligado: o clique diz o que é e leva até lá
	$('.ne-save').title = `Vale na hora para todos, sem reiniciar${key ? ` (${key})` : ''}`;
	$('.ne-discard').disabled = !d || busy;
	$('.ne-undo').disabled = !past.get(sel)?.length || busy;
	$('.ne-marks').disabled = !here || busy;
	$('.ne-del').disabled = !n || isNew(sel) || busy;
	$('.ne-copy').disabled = !n || busy;
	$('.ne-hist').disabled = !n || isNew(sel) || busy;
	$('.ne-new').disabled = $('.ne-zip').disabled = !here || busy;
	$('.ne-pack').disabled = !n || busy;
	const studio = n ? Studio.reason(saved.get(sel)) : 'Escolha um NPC na lista.';
	$('.ne-studio').disabled = !!studio || busy;
	$('.ne-studio').title = studio || 'Envia uma cópia do desenho ao Sprite Studio, para editar lá (vai o que está salvo). Ele volta para este mesmo NPC.';
}
function paintGround() {
	const n = win.__active && here ? cur() : null;
	AreasNoChao.show(n ? [...(n.map === here.map ? vida.ground().map(a => ({ ...a, color: PATH })) : []), ...allPlaces(n).filter(p => p.map === here.map).map(p => ({ x: p.x, y: p.y, rx: 0, ry: 0, color: COLOR, label: n.name || 'NPC', strong: p === at(n) }))] : []);
}
/** `typing`: o campo com o cursor não é reescrito. */
function paintAll(typing = null) {
	if (!$('.ne-list')) return;
	takeIncoming();
	paintTop(typing);
	paintList();
	paintLook(typing);
	paintPlace(typing);
	paintDoes(typing);
	talks.paint(typing);
	vida.paint(typing);
	seen_.paint(typing);
	paintArt();
	paintFoot();
	paintGround();
}
/** Mostra um gesto na prévia; o balão e o emote só aparecem no jogo. */
let demo = null;
const showGesture = g => { if (g.pose < 0) { if (g.emote >= 0 || g.text.trim()) toast('Sem animação: o balão e o emote aparecem no jogo.', 'warn'); return; } demo = { pose: g.pose, until: Date.now() + (g.secs ? Math.min(g.secs, 4) * 1000 : 1500) }; };
function animate() {
	raf = 0;
	if (!win.__active) return;
	const now = Date.now(), n = cur();
	if (now - lastFrame >= FRAME) {
		lastFrame = now;
		if (demo && now > demo.until) demo = null;
		paintNpc($('.ne-stage canvas'), n ? { ...n, dir: at(n).dir } : { sprite: 0, look: null, dir: 4 }, { max: 3, ...(demo ? { pose: demo.pose } : {}) });
	}
	raf = requestAnimationFrame(animate);
}

// ---------------------------------------------------------------- ações
function choose(id) {
	stopPick();
	demo = null;
	const other = sel !== id;
	sel = id;
	const n = cur();
	if (other) slot = n && here ? Math.max(0, allPlaces(n).findIndex(p => p.map === here.map)) : 0;   // o lugar dele neste mapa, se houver
	if (n) source = n.sprite || n.look ? sourceOf(n) : 'npc';
	artFor = '';
	talks.start();
	paintAll();
}
function create(npc) {
	const id = `n${++fresh}`;
	drafts.set(id, npc);
	$('.ne-q').value = '';
	choose(id);
	$('.ne-list').scrollTop = 0;
}
const blank = () => ({ on: true, name: '', ...spot(), dir: 4, size: 0, sprite: 0, look: null, kind: 'janela', window: '', talk: '', art: null, pages: [], ...blankMore() });
/** Leva até o que falta para salvar. */
function showProblem({ why, tab, u, opt }) {
	toast(why, 'warn');
	if (tab === 'name') { $('.ne-name').focus({ preventScroll: true }); return; }
	prefs.tab = tab;
	paintAll();
	if (u) talks.reveal(u, opt);
}
/** Outros NPCs salvos com o mesmo desenho seu que o NPC `id` usa agora. */
function sharing(id) {
	const at = saved.get(id)?.npc, now = at && !at.look ? NpcLive.get(at.sprite) : null;
	return { now, others: now ? [...saved.values()].filter(s => s.id !== id && !s.npc.look && s.npc.sprite === now.id) : [] };
}
/** Desenho do Studio num NPC que divide o desenho com outros: só neste ou em todos? */
function askShared(others) {
	const box = dialog(`<h3>Outros NPCs usam o mesmo desenho</h3><p>Se mudar em todos, o desenho novo aparece na hora também em:</p><div class="ne-old ne-used">${others.map(s => `<div class="ne-row"><div class="t"><b>${esc(s.npc.name)}</b><small>${esc(s.npc.map ? `${mapName(s.npc.map)} ${s.npc.x}, ${s.npc.y}` : 'Sem lugar')}</small></div></div>`).join('')}</div>
		<div class="acts"><span class="hint">“Em todos” não se desfaz pelo Histórico.</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn" data-a="all">Em todos</button><button class="ui-btn pri" data-a="one">Só neste</button></div>`);
	buttons(box, a => { closeDialog(); save(a); return false; });
}
async function save(where = '') {
	const id = sel, n = cur();
	if (busy || !n || !isDirty(id)) return;
	const bad = problem(n);
	if (bad) { showProblem(bad); return; }
	const art = n.look ? null : NpcLive.held(n.sprite), { now, others } = art ? sharing(id) : { now: null, others: [] };
	if (others.length && !where) { askShared(others); return; }
	stopPick();
	busy = true;
	paintAll();
	try {
		if (art && where === 'all') {   // o mesmo número com o arquivo novo: muda em todo NPC que o usa
			NpcLive.set((await call(`desenho ${now.id} ${await Sprite.store(art.spr, art.act)} ${encodeURIComponent(now.name)} ${art.walks ? 1 : 0}`)).d);
			n.sprite = now.id;
			if (!isDirty(id)) {   // não havia mais nada para gravar neste NPC
				drafts.delete(id);
				busy = false;
				toast(`Desenho trocado em ${others.length + 1} NPCs.`);
				paintAll();
				return;
			}
		} else if (art) n.sprite = (await Pacote.putSprite(art.spr, art.act, now?.name || n.name.trim())).id;   // número novo: o Histórico do NPC desfaz
		const p = await call(`salvar ${isNew(id) ? 0 : id} ${isNew(id) ? 0 : saved.get(id).rev} ${write(n)}`, 30000);
		drafts.delete(id);
		if (isNew(id)) past.delete(id);
		if (sel === id) sel = p.id;
		take(p);
		if (p.warn) toast(decodeURIComponent(p.warn), 'warn');
		else toast(n.on ? 'Salvo, já está no jogo.' : 'Salvo. Ele está guardado, fora do jogo.');
	} catch (error) { fail(error); if (n.kind === 'script') models.scriptError(error.message); }
	busy = false;
	paintAll();
}

// ---------------------------------------------------------------- diálogos
function dialog(html, cls = '') {
	const dlg = $('.ne-dlg'), prev = dlg.querySelector('.box'), box = prev.cloneNode(false);
	prev.replaceWith(box);
	box.className = `box ${cls}`;
	box.innerHTML = html;
	UiTheme.searchAll?.(box);
	dlg.hidden = false;
	return box;
}
function closeDialog() {
	const dlg = $('.ne-dlg');
	if (!dlg || dlg.hidden) return false;
	dlg.hidden = true;
	artPaste = null;
	const box = dlg.querySelector('.box'), coded = box.classList.contains('code');
	box.replaceChildren();
	if (coded) paintAll();   // enquanto se escreve no campo grande, o painel de trás espera
	return true;
}
/** Botões do diálogo: `run` devolve false para não fechar. */
const buttons = (box, run, back = null) => box.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a && (a === 'no' || run(a) !== false)) { closeDialog(); back?.(); } });
const acts = (hint, ok) => `<div class="acts"><span class="hint">${hint}</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>${ok}</button></div>`;
async function pickMob() {
	if (!edit()) return;
	try { await MobPicker.load((line, ms) => ItemEditLive.call(line, ms)); } catch (error) { fail(error); return; }
	const box = dialog(`<h3>Escolher monstro</h3><div class="ne-bar ne-an">${Anim.HTML}<span class="hint ne-sum ne-mc"></span></div>${MobPicker.HTML}${acts('Só o desenho dele é usado.', 'Usar este')}`, 'wide'), note = box.querySelector('.ne-mc');
	const every = (await MobPicker.load()).mobs;
	let ready = false;
	const moving = Anim.attach(box, async f => {
		if ((f.idle || f.walk) && !ready) { await Anim.scan([...every.keys()], (n, all) => setText(note, `Lendo ${n} de ${all}`)); ready = true; }
		if (!box.isConnected) return;
		setText(note, '');
		pick.refresh();
	});
	const pick = MobPicker.attach(box, { prefs, one: true, only: id => !ready || (!moving.idle && !moving.walk) || Anim.has(id, moving), changed: c => { box.querySelector('[data-a=ok]').disabled = !c.size; } });
	pick.focus();
	buttons(box, () => { const id = [...pick.chosen][0]; change(n => { n.sprite = id; n.look = null; if (!n.name) n.name = nameFit(MobPicker.nameOf(id)); }); });
}
/** Escolher um monstro para uma ação ou missão. */
async function pickMonster({ done, back = () => {} }) {
	try { await MobPicker.load((line, ms) => ItemEditLive.call(line, ms)); } catch (error) { fail(error); return; }
	const box = dialog(`<h3>Que monstro?</h3>${MobPicker.HTML}${acts('&nbsp;', 'Escolher')}`, 'wide'), pick = MobPicker.attach(box, { prefs, one: true, changed: c => { box.querySelector('[data-a=ok]').disabled = !c.size; } });
	pick.focus();
	buttons(box, () => { done([...pick.chosen][0]); }, back);
}
let skillList = null;
function pickSkill({ done, back = () => {} }) {
	skillList ||= skills().sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'));
	const box = dialog(`<h3>Que skill?</h3><input class="ui-input" data-ui-search placeholder="Nome ou ID"><div class="nzl"></div>${acts('&nbsp;', 'Escolher')}`, 'wide'), q = box.querySelector('input'), list = box.querySelector('.nzl');
	const draw = () => { id = 0; ok.disabled = true; const f = lower(q.value.trim()); list.innerHTML = skillList.filter(([id, name]) => !f || lower(name).includes(f) || String(id).startsWith(f)).slice(0, 300).map(([id, name]) => `<div class="ne-place" data-sk="${id}"><b>${esc(name)}</b><small>${id}</small></div>`).join('') || '<div class="ne-none">Nenhuma com esse nome.</div>'; };
	q.addEventListener('input', draw);
	const ok = box.querySelector('[data-a=ok]');
	let id = 0;
	ok.disabled = true;
	list.addEventListener('click', e => { const row = e.target.closest('[data-sk]'); if (!row) return; id = Number(row.dataset.sk); ok.disabled = false; for (const x of list.querySelectorAll('.on')) x.classList.remove('on'); row.classList.add('on'); });
	list.addEventListener('dblclick', e => { if (e.target.closest('[data-sk]')) ok.click(); });
	buttons(box, () => { done(id); }, back);
	draw();
	q.focus({ preventScroll: true });
}
/** Em que NPCs, salvos ou no rascunho, uma marca, missão ou ação guardada é usada. */
function usedBy(kind, id) {
	const keys = { marca: ['marca', 'semmarca', 'conta', 'tira', 'soma', 'pede', 'ondas'], missao: ['missao', 'entrega'], meu: ['meu'] }[kind], hit = l => l.some(p => keys.includes(p.k) && Number(p.v[0]) === id);
	const all = [...[...saved.values()].filter(s => !drafts.has(s.id)).map(s => s.npc), ...drafts.values()];
	return all.filter(n => hit(n.see) || hit(n.icon?.conds || []) || n.pages.some(p => hit(p.acts) || [...p.opts, ...p.detours].some(o => hit(o.conds)))).map(n => n.name || 'Sem nome');
}
/** NPC do jogo -> rascunho aqui (#1514). O original só some quando este for salvo. */
async function bringGame(gid) {
	win.open();
	for (let i = 0; i < 100 && !(here && $('.ne-list')); i++) await new Promise(r => setTimeout(r, 100));
	if (!here) return;
	let r;
	try { r = await call(`origem ${gid}`, 20000); } catch (error) { fail(error); return; }
	if (r.k === 'outro') { toast('Este tipo de NPC não dá para trazer: só os que conversam e as lojas.', 'warn'); return; }
	const go = all => {
		const { npc, how, why, codes } = Migra.bring(r, all);
		create(npc);
		prefs.tab = 'does';
		paintAll();
		toast(how === 'script' ? `Veio como Script livre: ${why}. Faz tudo o que fazia.` : how === 'loja' ? 'A loja veio inteira. Confira e salve para ela ficar no lugar da do jogo.' : `A conversa veio em formulário${codes ? `, com ${codes} ${codes === 1 ? 'trecho' : 'trechos'} em código` : ''}. Confira, teste e salve.`, how === 'script' ? 'warn' : 'ok');
	};
	if (!r.i.length) { go(false); return; }
	const more = r.i.length + 1, box = dialog(`<h3>Este NPC está em ${more} lugares</h3><p>Trazer todos faz dele um NPC só, com ${more} lugares: mudou, muda em todos. Os do jogo ficam escondidos enquanto o seu estiver no mapa.</p><div class="acts"><button class="ui-btn ghost" data-a="no">Cancelar</button><span class="grow"></span><button class="ui-btn" data-a="one">Só este</button><button class="ui-btn pri" data-a="all"${more > PLACES + 1 ? ' disabled title="Cabem até 61 lugares"' : ''}>Todos os lugares</button></div>`);
	buttons(box, a => { closeDialog(); go(a === 'all'); return false; });
}
function nameFit(s) { let n = s.replace(/[#:"\\]/g, ''); while (bytes(n) > NAME_BYTES) n = n.slice(0, -1); return n.trim(); }
function pickItem() {
	if (!cur()?.look) return;
	const box = dialog(`<h3>Escolher peça</h3>${ITEM_HTML}${acts('Só o desenho do item é usado; ninguém perde o item.', 'Vestir')}`, 'wide');
	const pick = attachItems(box, { one: true, taken: id => (lookOf(id)?.part ? '' : 'não aparece no personagem'), filters: [['v', 'Só o que aparece', id => !!lookOf(id)?.part]], filter: 'v', changed: c => { box.querySelector('[data-a=ok]').disabled = !c.size; } });
	pick.ready?.();
	pick.focus?.();
	buttons(box, () => { const l = lookOf([...pick.chosen][0]); if (l?.part) change(n => { n.look[l.part] = l.v; }); });
}
function remove() {
	const s = saved.get(sel);
	if (!s || busy) return;
	const box = dialog(`<h3>Apagar ${esc(s.npc.name)}?</h3><p>Ele sai do jogo agora${s.npc.places.length ? `, dos ${s.npc.places.length + 1} lugares` : ''}. ${s.npc.swaps.length ? `O original do jogo volta na hora.` : ''} Dá para trazer de volta em <b>Apagados</b>.</p><div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn danger" data-a="ok">Apagar</button></div>`);
	buttons(box, async () => {
		busy = true;
		paintFoot();
		try {
			const p = await call(`apagar ${s.id} ${s.rev}`);
			drafts.delete(s.id);
			sel = null;
			take(p);
			toast(`${s.npc.name} foi apagado.`);
		} catch (error) { fail(error); }
		busy = false;
		choose(sel ?? saved.keys().next().value ?? null);
	});
}
/** Histórico de um NPC (`id`) ou a lista de apagados (`id` nulo). O escolhido vira rascunho; só vale depois de Salvar. */
async function openOld(id) {
	const box = dialog(`<h3>${id ? `Histórico de ${esc(cur().name)}` : 'NPCs apagados'}</h3><div class="ne-old"><div class="ne-none">Lendo…</div></div><div class="acts"><span class="hint">${id ? 'A versão escolhida entra no editor; só vale depois de Salvar.' : 'Ele volta para o editor; só aparece no jogo depois de Salvar.'}</span><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`), list = box.querySelector('.ne-old');
	let rows = [];
	buttons(box, () => false);
	list.addEventListener('click', e => {
		const i = e.target.closest('[data-i]')?.dataset.i;
		if (i == null) return;
		const n = read(rows[i][3]);
		closeDialog();
		if (id) { choose(id); change(d => Object.assign(d, n)); source = sourceOf(n); artFor = ''; paintAll(); } else create(n);
	});
	try { rows = (await call(id ? `hist ${id}` : 'apagados')).rows; } catch (error) { setText(list.firstChild, error.message || String(error)); return; }
	if (!list.isConnected) return;
	if (!rows.length) { setText(list.firstChild, id ? 'Nenhuma versão guardada.' : 'Nenhum NPC apagado.'); return; }
	list.innerHTML = rows.map(([, at, by, text], i) => {
		const n = read(text), when = new Date(`${at.replace(' ', 'T')}Z`).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
		return `<div class="ne-row">${rowHtml(n.name, `${when}, por ${decodeURIComponent(by)} · ${placesText(n)} · ${doesText(n)}`)}<button class="ui-btn sm" data-i="${i}">${id ? 'Usar esta' : 'Trazer de volta'}</button></div>`;
	}).join('');
	list.querySelectorAll('canvas').forEach((c, i) => paintNpc(c, { ...read(rows[i][3]), dir: 4 }, { still: true, max: 2 }));
}
/** O script que o formulário gera. "Virar script livre" troca o tipo; a volta é pelo Histórico. */
async function seeScript() {
	const n = cur(), bad = n && problem(n);
	if (!n) return;
	if (bad) { showProblem(bad); return; }
	const shop = n.kind === 'loja';
	const box = dialog(`<h3>Script de ${esc(n.name)}</h3><div class="ne-see"></div>${acts(shop ? 'A loja não vira script livre: a lista de itens dela fica fora do script.' : 'Script livre não volta ao formulário; dá para desfazer pelo Histórico.', 'Virar script livre')}`, 'wide');
	const code = CodeArea.attach(box.querySelector('.ne-see'), { value: 'Lendo…', lang: 'rathena' });
	code.setDisabled(true);
	let text = null;
	buttons(box, () => { change(d => { d.kind = 'script'; d.script = text; }); });
	try {
		text = decodeURIComponent((await call(`script ${isNew(sel) ? 0 : sel} ${write(NpcLive.held(n.sprite) ? { ...n, sprite: saved.get(sel)?.npc.sprite || 46, look: null } : n)}`)).s).replace(/^\t/gm, '').trim();
		code.set(text);
		box.querySelector('[data-a=ok]').disabled = shop;
	} catch (error) { code.set(''); fail(error); }
}
/** NPC que veio num pacote: vira um rascunho aqui, onde o GM está. */
function fromPack({ npc, name, sprite, art: file }) {
	const n = npc ? { ...npc, on: true, places: [] } : { ...blank(), kind: 'enfeite', name: nameFit(name), sprite, art: file ? { side: 2, file } : null };
	const h = spot();
	moveTo(n, h.map, h.x, h.y);
	create(n);
}
let arrived = 0;   // desenho que chegou pela ponte, esperando a janela abrir
function openArrived() {
	const got = Pacote.received(arrived);
	if (got) fromPack(Pacote.build(got, arrived)); else if (NpcLive.get(arrived)) create({ ...blank(), sprite: arrived, kind: 'enfeite' });
	arrived = 0;
}
const help = () => buttons(dialog(`<h3>Editor de NPCs</h3>
	<p><b>Novo NPC</b> nasce onde você está. Escolha a aparência, o lugar e o que ele faz, e clique em Salvar. Ele aparece na hora, para todos, sem reiniciar.</p>
	<p><b>Aparência:</b> qualquer NPC ou monstro do jogo, um homúnculo, ou um personagem montado por você. “Copiar o meu visual” parte do seu. Em Os meus ficam os desenhos que você envia: um par .spr e .act, ou uma imagem comum, parada ou animada.</p>
	<p><b>Lugar:</b> clique em Marcar no chão e depois na célula. As setas dizem para onde ele olha. O mesmo NPC pode ficar em vários lugares: “Pôr também onde estou” soma mais um, e o que você muda nele vale em todos. Com “Vai junto” desligado, a rota fica no lugar e só ele muda.</p>
	<p><b>O que faz:</b> abrir uma janela, conversar, falar ou só enfeitar. Na Conversa, o mapa mostra as falas; clique numa para mudar. Cada fala aceita <b>ações</b> (cobrar, dar, sortear, abençoar, dar missão, rodar um código seu…), cada opção aceita <b>condições</b>, e um <b>desvio</b> leva a outra fala quem já fez algo. “Testar conversa” finge ser outro jogador.</p>
	<p><b>Ofício:</b> marque Alquimista, Cozinheiro ou os dois. Quem fala com ele pode fabricar enquanto estiver perto. Um NPC que abre a janela Alquimia ou Cozinha já vem marcado. A exigência se liga e desliga no Configurar de cada janela.</p>
	<p>Loja, Teleporte, Curandeiro e Placa são formulários curtos. Script livre é para quem conhece os scripts do rAthena; “Ver script” mostra o que qualquer formulário gera.</p>
	<p><b>Vida:</b> gestos ao clicar, ao se despedir e quando alguém chega perto, falas de tempos em tempos, andar numa área ou rota, e quais sons do desenho ele não faz. Depois do gesto, ele volta ao normal.</p>
	<p><b>Arte de canto:</b> a ilustração ao lado da fala. Use uma do jogo ou envie a sua; o PNG com fundo transparente fica melhor.</p>
	<p><b>No mapa</b> desligado guarda o NPC sem mostrá-lo. Tudo o que você salva fica no Histórico, e o que você apaga, em Apagados.</p>
	<p><b>Marcas e missões:</b> a marca é a memória do NPC (“já ajudou o ferreiro”); um põe, qualquer outro pergunta. A missão entra no diário do jogador, e o jogo conta os abates.</p>
	<p><b>Botão direito</b> num NPC seu abre um menu para editar, mudar de lugar ou apagar. Num NPC do jogo, <b>Trazer para o Editor</b> copia o que ele faz; o original some. Desligar <b>No mapa</b> tira os dois do jogo; o original só volta se você apagar o seu (<b>Voltar ao original</b>, na aba Lugar).</p>
	<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`), () => {});

// ---------------------------------------------------------------- abrir, fechar, Esc
win.setTransport = fn => { ask = fn; NpcLive.setTransport(fn); NpcPose.setTransport(fn); Pacote.setTransport(fn); NpcMenu.setTransport(fn); NpcMissoes.setTransport(fn); };
/** ExtensionBridge: "@@event npcpose ...", para todo jogador. */
win.poseEvent = text => NpcPose.event(text);
/** ExtensionBridge: "@@event npcvisual", para todo jogador. */
win.serverEvent = () => NpcLive.sync(true);
/** ExtensionBridge: "@@event npcmissao", para todo jogador. */
win.missionEvent = () => NpcMissoes.sync(true);
window.addEventListener('paste', event => {   // Ctrl+V com uma imagem copiada: vira arte de canto
	const dlg = win.__active && $('.ne-dlg'), field = event.composedPath?.()[0];
	if (!dlg || (dlg.hidden ? prefs.tab !== 'art' || !cur() : !artPaste)) return;
	const file = imageOf(event.clipboardData);
	if (!file || (!dlg.hidden && !artPaste) || (field?.matches?.('textarea'))) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	(dlg.hidden ? gallery.send : artPaste)(file);
}, true);
window.addEventListener('ro-npcvisual', () => { if (win.__active && here) paintAll(); });
/** MapEngine, a cada mapa pronto: o teleporte desmonta tudo; a janela volta, com os rascunhos. */
win.mapReady = function () {
	NpcLive.sync();
	NpcPose.mapReady();
	NpcMissoes.sync();
	if (!this.keepOpen || !ItemEditLive.isGM()) return;
	if (!this.__active) this.append(); else load();
};
/** Vai para o NPC pedido de fora: { id, slot, tab, then }. */
function goNow() {
	const w = wish || {};
	choose(goTo);
	goTo = wish = null;
	slot = Math.min(w.slot || 0, cur().places.length);
	if (w.tab) { prefs.tab = w.tab; prefs.save?.(); }
	paintAll();
	w.then?.();
}
let wish = null;
/** `want` (#1513): { slot: qual dos lugares, tab: aba, then: o que fazer depois }. */
win.open = function (id = null, want = null) {
	if (!ItemEditLive.isGM()) { NotifyCenter.aviso({ title: 'Editor de NPCs', text: 'Só GM 99 cria NPCs.' }); return; }
	this.keepOpen = true;
	if (id != null) { goTo = Number(id); wish = want; }
	if (!this.__active) this.append(); else { this.focus?.(); if (goTo != null && here) { if (saved.has(goTo)) goNow(); else load(); } }
};
win.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!stopPick() && !closeDialog()) this.close();
	return false;
};
win.onRemove = function () { ++loading; here = null; closeDialog(); AreasNoChao.cancel(); AreasNoChao.show([]); Arte.hide(); vida?.stop(); cancelAnimationFrame(raf); raf = 0; };
win.onAppend = function () {
	resizer?.apply();
	paintAll();
	setText($('.ne-none'), 'Lendo os NPCs…');
	if (!raf) raf = requestAnimationFrame(animate);
	load();
};
win.init = function () {
	this._host.style.left = `${Math.max(0, Math.round((window.innerWidth - SIZE.defW) / 2))}px`;
	this._host.style.top = '60px';
	this.draggable('.ne-title');
	resizer = WinResize.attach(this, { box: () => $('#NpcEditorWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH } });
	const on = (sel_, ev, fn) => $(sel_).addEventListener(ev, fn);
	if (!['look', 'place', 'does', 'art', 'life'].includes(prefs.tab)) prefs.tab = 'look';
	$('.ne-job').innerHTML = JOBS.map(([t, ids]) => `<optgroup label="${t}">${ids.map(id => `<option value="${id}">${esc(jobName(id))}</option>`).join('')}</optgroup>`).join('');
	$('.ne-here').checked = !!prefs.here;
	$('.ne-along').checked = prefs.along !== false;
	gallery = Arte.attach($('[data-pane=art]'), { get: () => cur()?.art?.file || '', pick: file => { change(n => { n.art = { side: n.art?.side ?? 2, file }; }); const n = cur(); if (n && silent(n)) toast('A arte só aparece quando o NPC fala. Em O que faz, use Conversa ou escreva uma fala.', 'warn'); }, fail, upload: (f, got) => { if (cur()) Arte.askUpload({ dialog, close: closeDialog, fail }, f, async (name, text) => { await nameArt(name, text); got(name); }); }, edit: editArt, drop: dropArt });
	commons = Marcas.create({ call, dialog, close: closeDialog, toast, fail, pickItem: pickAny, pickMob: pickMonster, uses: usedBy, changed: () => paintAll() });
	const shared = { npc: cur, change, busy: () => busy, dialog, close: closeDialog, toast, fail, pickItem: pickAny, pickMob: pickMonster, pickSkill, pickArt, windows: () => JanelaHub.list(), jobs: JOBS,
		here: spot, poses: () => vida.poses(), newMark: commons.newMark, newMission: commons.newMission, saveOwn: commons.saveOwn };
	talks = Conversa.create({ box: $('.ne-conv'), ...shared });
	seen_ = Visto.create({ box: $('.ne-seen'), ...shared, campos: talks.campos });
	models = Modelos.create({ box: $('.ne-mods'), npc: cur, change, busy: () => busy, here: spot, pickItems: ({ title, taken, done }) => {
		const box = dialog(`<h3>${esc(title)}</h3>${ITEM_HTML}${acts(`Até ${SHOP} itens. O preço vem com o normal do jogo e dá para mudar.`, 'Adicionar')}`, 'wide'), pick = attachItems(box, { taken, changed: c => { box.querySelector('[data-a=ok]').disabled = !c.size; } });
		pick.focus?.();
		buttons(box, () => { done([...pick.chosen]); });
	} });
	vida = Vida.create({ box: $('.ne-life'), npc: cur, change, busy: () => busy, here: spot, toast, show: showGesture, picking, stopPick, repaint: () => { if (win.__active) vida.paint(); },
		pick: ({ label, done }) => AreasNoChao.pick({ rx: 0, ry: 0, color: PATH, label, done }) });
	on('.ne-kind select', 'change', e => change(n => { n.kind = e.target.value; if (n.kind === 'conversa' && !n.pages.length) n.pages = Conversa.starter(n, JanelaHub.labelOf); }));
	on('.ne-src-see', 'click', seeScript);
	on('.ne-scene', 'input', e => change(n => { n.scene = e.target.value; }, e.target));
	on('.ne-carry', 'click', () => { if (!stopPick()) carry(); });
	on('.ne-zip', 'click', () => $('.ne-zin').click());
	on('.ne-zin', 'change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { fromPack(await Pacote.open(f)); toast('Pacote aberto. Confira e salve para ele aparecer no jogo.'); } catch (error) { fail(error); } });
	on('.ne-pack', 'click', async () => { const n = cur(); if (n) try { toast(`Baixado: ${await Pacote.save(n)}`); } catch (error) { fail(error); } });
	on('.ne-studio', 'click', () => { const s = saved.get(sel); if (s) Studio.send(s, { toast }).then(paintFoot); });
	on('.ne-test', 'click', () => talks.test());
	initDrop();
	on('.ne-noart', 'click', () => change(n => { n.art = null; }));
	on('.ne-seeart', 'click', () => { const a = cur()?.art; if (a) Arte.onScreen(a).catch(fail); });
	on('.ne-close', 'click', () => this.close());
	on('.ne-help', 'click', help);
	on('.ne-new', 'click', () => Receitas.open({ dialog, close: closeDialog, fail, windows: () => JanelaHub.list(), saveMission: async m => Known.setMissions(await call(`missao 0 ${writeMission(m)}`)), make: part => { create({ ...blank(), ...part }); if (part.kind) source = 'npc'; } }));
	on('.ne-marks', 'click', () => commons.open());
	on('.ne-undo', 'click', undo);
	on('.ne-back', 'click', remove);
	on('.ne-trash', 'click', () => openOld(null));
	on('.ne-hist', 'click', () => openOld(sel));
	on('.ne-copy', 'click', () => { const n = cur(); if (n) { const c = clone(n); c.places = []; moveTo(c, c.map, c.x + 1, c.y); create(c); } });
	on('.ne-del', 'click', remove);
	on('.ne-q', 'input', paintList);
	on('.ne-here', 'change', e => { prefs.here = e.target.checked; prefs.save?.(); paintList(); });
	on('.ne-along', 'change', e => { prefs.along = e.target.checked; prefs.save?.(); });
	on('.ne-list', 'click', e => { const row = e.target.closest('.ne-row'); if (row && !busy) choose(isNaN(row.dataset.id) ? row.dataset.id : Number(row.dataset.id)); });
	on('.ne-tabs', 'click', e => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (!t) return; stopPick(); prefs.tab = t; prefs.save?.(); paintAll(); });
	on('.ne-name', 'input', e => change(n => { n.name = e.target.value; }, e.target));
	on('.ne-on', 'change', e => change(n => { n.on = e.target.checked; }));
	on('.ne-stage .l', 'click', () => change(n => { const p = at(n); p.dir = (p.dir + 1) % 8; }));
	on('.ne-stage .r', 'click', () => change(n => { const p = at(n); p.dir = (p.dir + 7) % 8; }));
	for (const b of $$('[data-seg] button')) b.addEventListener('click', () => {
		const k = b.parentElement.dataset.seg, v = b.dataset.v;
		if (k === 'src') setSource(v);
		else if (k === 'size') change(n => { n.size = Number(v); });
		else if (k === 'sex') change(n => { if (n.look) n.look.sex = Number(v); });
		else if (k === 'side') change(n => { if (n.art) n.art.side = Number(v); });
	});
	let timer = 0;
	on('.ne-aq', 'input', () => { clearTimeout(timer); timer = setTimeout(() => findArt(), 150); });
	for (const c of $$('[data-ak]')) c.addEventListener('click', () => { artKind = c.dataset.ak; paintLook(); });
	anim = Anim.attach($('.ne-an'), () => findArt());
	on('[data-src=art] .ne-grid', 'scroll', e => { if (artOut < art.length && e.target.scrollTop + e.target.clientHeight > e.target.scrollHeight - 400) drawArt(); });
	for (const g of $$('.ne-grid')) g.addEventListener('click', e => { const c = e.target.closest('.ne-cell'); if (c && !c.classList.contains('none')) change(n => { n.sprite = Number(c.dataset.art); n.look = null; }); });
	const owns = $('.ne-owns'), sprites = { dialog, close: closeDialog, fail, call };
	let swap = null;
	const sendOwn = from => { const to = swap; swap = null; Sprite.send(sprites, { ...from, swap: to, done: p => { NpcLive.set(p.d); toast(to ? 'Trocado em todos os NPCs que o usam.' : 'Desenho guardado. Salve o NPC para valer no jogo.'); if (to) paintAll(); else change(n => { n.sprite = p.id; n.look = null; }); } }); };
	on('.ne-ofile', 'click', () => { swap = null; $('.ne-oin').click(); });
	on('.ne-oswap', 'click', () => { swap = NpcLive.get(cur()?.sprite); if (swap) $('.ne-oin').click(); });
	on('.ne-odir', 'click', () => { swap = null; sendOwn({ folder: true }); });
	on('.ne-oin', 'change', e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) sendOwn({ files }); });
	owns.addEventListener('dragover', e => { e.preventDefault(); owns.classList.add('drop'); });
	owns.addEventListener('dragleave', () => owns.classList.remove('drop'));
	owns.addEventListener('drop', e => { e.preventDefault(); owns.classList.remove('drop'); swap = null; sendOwn({ drop: e.dataTransfer }); });
	on('.ne-odel', 'click', () => {
		const s = NpcLive.get(cur()?.sprite);
		if (!s) return;
		buttons(dialog(`<h3>Apagar o desenho ${esc(s.name)}?</h3><p>Só dá para apagar se nenhum NPC salvo o usa. O arquivo continua guardado neste PC.</p><div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn danger" data-a="ok">Apagar</button></div>`),
			() => { call(`tirardesenho ${s.id}`).then(p => { NpcLive.set(p.d); toast(`${s.name} foi apagado.`); if (cur()?.sprite === s.id) change(n => { n.sprite = 0; }); else paintAll(); }).catch(fail); });
	});
	on('.ne-mob', 'click', pickMob);
	on('.ne-item', 'click', pickItem);
	on('.ne-me', 'click', () => { const me = myLook(); if (me) change(n => { n.sprite = me.sprite; n.look = me.look; }); });
	on('.ne-job', 'change', e => change(n => { if (!n.look) return; n.sprite = Number(e.target.value); n.look.body = 0; n.look.head = Math.min(n.look.head || 1, styles(n.sprite)); if (ONE_SEX.has(n.sprite)) n.look.sex = ONE_SEX.get(n.sprite); }));
	on('.ne-sit', 'change', e => change(n => { if (n.look) n.look.sit = e.target.checked ? 1 : 0; }));
	for (const i of $$('[data-look]')) i.addEventListener('input', () => { const v = Number(i.value); const head = i.dataset.look === 'head'; if (i.value !== '' && Number.isInteger(v) && v >= (head ? 1 : 0) && v <= (head ? styles(cur().sprite) : clothMax)) change(n => { n.look[i.dataset.look] = v; }, i); });
	for (const i of $$('[data-look]')) i.addEventListener('change', () => paintLook());
	for (const b of $$('[data-hair]')) b.addEventListener('click', () => change(n => { if (n.look) n.look.headpalette = Number(b.dataset.hair); }));
	for (const b of $$('[data-st]')) b.addEventListener('click', () => change(n => { const k = b.dataset.st; const low = k === 'head' ? 1 : 0; n.look[k] = Math.max(low, Math.min(k === 'head' ? styles(n.sprite) : clothMax, n.look[k] + Number(b.dataset.d))); }));
	for (const b of $$('[data-clear]')) b.addEventListener('click', () => change(n => { n.look[b.dataset.clear] = 0; }));
	let from = null;   // digitando "161", ele passa por 1 e 16: a conta parte sempre de onde ele estava, senão a rota entortaria na beira do mapa
	for (const i of $$('[data-xy]')) { i.addEventListener('focus', () => { const n = cur(), p = n && at(n); from = n && { x: p.x, y: p.y, points: structuredClone(n.life.points) }; });
		i.addEventListener('input', () => { const v = Number(i.value); if (i.value !== '' && Number.isInteger(v) && v > 0) change(n => { const p = at(n), was = from || { x: p.x, y: p.y, points: n.life.points }; Object.assign(p, { x: was.x, y: was.y }); n.life.points = structuredClone(was.points); const to = { x: p.x, y: p.y, [i.dataset.xy]: v }; moveSlot(n, p.map, to.x, to.y, prefs.along); }, i); }); i.addEventListener('change', () => paintPlace()); }
	on('.ne-pick', 'click', () => { if (!stopPick()) startPick(); });
	on('.ne-mine', 'click', async () => { stopPick(); try { const p = await call('lista'); here = { map: p.map, x: p.x, y: p.y }; change(n => moveSlot(n, here.map, here.x, here.y, prefs.along)); } catch (error) { fail(error); } });
	const visit = async i => { try { await call(`ir ${sel} ${i}`); } catch (error) { fail(error); } };
	on('.ne-go', 'click', () => visit(slot));
	on('.ne-padd', 'click', () => { stopPick(); addPlace(); });
	on('.ne-places', 'click', e => {
		const d = e.target.closest('button')?.dataset, row = e.target.closest('[data-slot]');
		if (!row || busy) return;
		stopPick();
		if (d?.cutplace) cutPlace(Number(d.cutplace));
		else if (d?.visit) visit(Number(d.visit));
		else { slot = Number(row.dataset.slot); paintAll(); }
	});
	for (const b of $$('[data-dir]')) b.addEventListener('click', () => change(n => { at(n).dir = Number(b.dataset.dir); }));
	on('.ne-wins', 'click', e => { const w = e.target.closest('.ne-win'); if (w) change(n => { n.window = w.dataset.win; }); });
	on('.ne-craft', 'click', e => { const b = e.target.closest('[data-craft]'); if (b && !b.disabled) toggleCraft(b.dataset.craft); });
	on('.ne-text', 'input', e => change(n => { n.talk = e.target.value; }, e.target));
	on('.ne-discard', 'click', () => { stopPick(); drafts.delete(sel); past.delete(sel); choose(saved.has(sel) ? sel : saved.keys().next().value ?? null); });
	on('.ne-save', 'click', () => save());
};

const saveKey = Hotkeys.register({
	id: 'npceditor.save', label: 'Editor de NPCs: salvar', module: 'Editor de NPCs', group: 'itens', default: { code: 'KeyS', ctrl: true },
	scope: 'window:NpcEditorWindow', typing: true, priority: 10,
	run: () => {
		if (busy || ($('.ne-dlg') && !$('.ne-dlg').hidden)) return true;
		const back = UiTheme.commitField(win.getRoot());
		if (!isDirty(sel)) toast('Nada mudou neste NPC.', 'warn');
		else save().finally(back);
		return true;
	},
});
Hotkeys.register({ id: 'npceditor.open', label: 'Abrir o Editor de NPCs (só GM)', module: 'Editor de NPCs', group: 'itens', default: null, when: () => ItemEditLive.isGM(), run: () => { win.toggle(); return true; } });
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'npceditor', c: 'hunt', l: 'Editor de NPCs', i: 'user', kw: 'npc criar personagem bancada mestre janela conversa fala sprite aparencia gm editor', note: 'Só GM', run: () => win.open() }
	: null));

NpcMenu.register(({ gid, id, place }) => {
	if (!id) return [{ label: 'Trazer para o Editor de NPCs…', icon: '📥', action: () => bringGame(gid) }];
	const go = (tab, then = null) => () => win.open(id, { slot: place, tab, then });
	return [{ label: 'Editar', icon: '✏️', action: go('') }, { label: 'O que ele faz', icon: '💬', action: go('does') }, { label: 'Aparência', icon: '🎨', action: go('look') },
		{ label: 'Mudar de lugar', icon: '📍', action: go('place', () => { stopPick(); startPick(); }) }, '-', { label: 'Histórico', icon: '🕘', action: go('', () => openOld(id)) }, { label: 'Apagar…', icon: '🗑️', danger: true, action: go('', remove) }];
});

globalThis.__npcEditor = { open: id => win.open(id), look: id => { prefs.tab = 'look'; win.open(id); },
	/** A ponte entrega um desenho para um NPC que já existe: nada é gravado antes do Salvar. */
	offer: (id, art) => { incoming.set(Number(id), art); if (win.__active && here) paintAll(); },
	received: id => { arrived = id; if (win.__active && here) { win.focus?.(); openArrived(); } else win.open(); } };
export default UIManager.addComponent(win);
