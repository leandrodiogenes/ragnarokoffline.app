/**
 * UI/Components/ItemEditor/ItemEditorWindow.js — editor de itens no jogo, fase 1 (épico 61, #930-#933). Só GM 99.
 * Plano: ro-source/docs/editor-itens/PLANO.md; prévia aprovada: ro-source/docs/editor-itens/preview.html.
 *
 * - Lista de todos os itens do servidor (ItemMeta.ids) com busca e filtros; ficha com abas Visual, Texto e Histórico.
 * - Salvar manda @itemedui set (módulo Midgard `itemedit`); o servidor grava, aplica o View e avisa todos os clients
 *   (`@@event itemedit`), e o ItemEditLive troca o ItemTable/ItemMeta na hora, sem reiniciar nada.
 * - Ícone e arte novos: montados aqui (ItemImage) e gravados pelo launcher (POST /v1/itens/recurso, só deste PC) com um nome
 *   versionado `ro_<id>_<hash>`; ícone, arte e sprite no chão usam o mesmo nome de recurso.
 * - Visual no personagem: o `ItemVisual` (No personagem / Só o item, Animação / Folha, Salvar imagem); "Escolher sprite…"
 *   mostra os desenhos de chapéu e capa que já existem e muda só o View (#931).
 * - Baixar pacote (.zip) do item (#932), clique direito em qualquer item (#933), atalho no HotkeyHub e cartão no Esc.
 * Instalado por scripts/mochila/editor_itens.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import HatTable from 'DB/Items/HatTable.js';
import RobeTable from 'DB/Items/RobeTable.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import ItemPack from './ItemPack.js';

const prefs = Preferences.get('ItemEditorWindow', { w: 0, h: 0, left: 300, vcol: 330, tcol: 380, tab: 'visual', chip: 'all', tipTheme: 'game', view: 'cards', limit: 300, cat: '', sort: 'id', galLimit: 300, picCat: '' }, 1.0);
const SIZE = { minW: 900, minH: 560, defW: 1180, defH: 720, minLeft: 220, minRight: 520 };
const MAX_LIST = 300;
const PORT = 3340;
const launcherUrl = path => `http://${globalThis.location.hostname}:${PORT}/v1/itens/${path}`;

// Cores da descrição nomeadas pelo uso (contadas na tradução; a contagem real é refeita no client a cada abertura)
const COLORS = [
	['009900', 'Habilidade'], ['990099', 'Item ou conjunto'], ['CC6600', 'Atributo e nível'], ['0000FF', 'Condição de refino'],
	['0000CC', 'Rótulo de dado (Type:, Weight:)'], ['CC3D3D', 'Grau'], ['FF0000', 'Alvo, raça e aviso'], ['663399', 'Efeito de status'],
	['000088', 'Observação'], ['FF6633', 'Título de seção'], ['32CD32', 'Requisito'], ['0033CC', 'Lugar'], ['777777', 'Valor'],
];

const CSS = `
:host{--ui-mod:#c58a3c}
#ItemEditorWindow{position:relative;width:${SIZE.defW}px;height:${SIZE.defH}px;max-width:calc(100vw - 10px);max-height:calc(100vh - 10px);display:flex;flex-direction:column}
.ie-title{touch-action:none}
.ie-title small{color:var(--ui-tx-3);font-weight:400;margin-left:6px}
#ItemEditorWindow .ui-win-body{flex:1;min-height:0;padding:0;gap:0;display:flex;flex-direction:row;overflow:hidden}
.side{width:var(--ie-left,${300}px);min-width:${SIZE.minLeft}px;flex:none;display:flex;flex-direction:column;min-width:0;border-right:1px solid var(--ui-line)}
.side .flt{padding:var(--ui-pad);display:flex;flex-direction:column;gap:6px}
.side .flt .ui-search{width:100%}
.chips{display:flex;flex-wrap:wrap;gap:4px}
.chips .n{color:var(--ui-tx-3);margin-left:3px;font-variant-numeric:tabular-nums}
.list{flex:1;min-height:0;overflow:auto}
.list .ui-li{gap:8px;padding:4px 8px;flex:none;content-visibility:auto;contain-intrinsic-size:auto 33px}
.list .ph{display:inline-block;width:24px;height:24px;flex:none}
.list .ui-li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.list .ui-li .id{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-variant-numeric:tabular-nums}
.list .ui-li .ed{color:var(--ui-ac)}
.vrow{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.vrow .grow{flex:1}
.list.cards .ui-li.card{contain-intrinsic-size:auto 66px;align-items:flex-start;height:66px;box-sizing:border-box;padding:6px 8px;overflow:hidden}
.card .cb{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
.card .l1{display:flex;gap:6px;align-items:baseline}
.card .l1 .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .l2{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card .l3{display:flex;gap:4px;align-items:center;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3);white-space:nowrap;overflow:hidden}
.card .l3 .ui-tag{flex:none}
.card .l3 .ds{min-width:0;overflow:hidden;text-overflow:ellipsis}
.list .more{padding:8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.side .tail{padding:var(--ui-pad);border-top:1px solid var(--ui-line);display:flex;gap:6px}
.side .tail .ui-btn{flex:1}
.vsplit{width:9px;flex:none;cursor:col-resize;touch-action:none;background:transparent;position:relative}
.vsplit::after,.isplit::after{content:'';position:absolute;left:50%;top:40%;height:20%;width:3px;margin-left:-1.5px;border-radius:2px;background:var(--ui-line-2)}
.vsplit:hover,.vsplit.drag{background:var(--ui-ac-soft)}
.vsplit:hover::after,.vsplit.drag::after,.isplit:hover::after,.isplit.drag::after{background:var(--ui-ac)}
.main{flex:1;min-width:0;display:flex;flex-direction:column}
.head{display:flex;align-items:center;gap:10px;padding:var(--ui-pad);border-bottom:1px solid var(--ui-line);min-height:58px}
.head .who{flex:1;min-width:0}
.head h3{margin:0;font-size:calc(var(--ui-fs) + 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.head .sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tabs{padding:6px var(--ui-pad) 0}
.panes{flex:1;min-height:0;position:relative}
.pane{position:absolute;inset:0;display:flex;gap:0;padding:var(--ui-pad);overflow:hidden}
.pane[hidden]{display:none}
.col{display:flex;flex-direction:column;gap:var(--ui-gap);min-width:0;min-height:0;overflow:auto}
.col.fixed{flex:none}
.col.grow{flex:1}
.isplit{width:9px;flex:none;cursor:col-resize;touch-action:none;border-radius:4px;position:relative}
.isplit:hover,.isplit.drag{background:var(--ui-ac-soft)}
.pics{display:flex;gap:14px;align-items:flex-end}
.pic{display:flex;flex-direction:column;align-items:center;gap:4px}
.pic .box{overflow:hidden;display:flex;align-items:center;justify-content:center;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-slot-bg)}
.pic .box.icon{width:48px;height:48px}
.pic .box.icon img{width:24px;height:24px;transform:scale(2);image-rendering:pixelated}
.pic .box.art,.pic .box.illu{width:75px;height:100px}
.pic .box img{max-width:100%;max-height:100%;object-fit:contain}
.pic .lbl{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.pic .box.pending{border-color:var(--ui-warn)}
.acts{display:flex;flex-direction:column;gap:6px}
.res{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);word-break:break-all;min-height:2.6em}
.row{display:flex;gap:6px;align-items:center}
.row .ui-input{flex:1;min-width:0}
.num{width:90px;flex:none}
.stage{flex:1;min-height:300px;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel);overflow:hidden}
.stage .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--ui-tx-3);padding:20px;text-align:center}
.stage .empty[hidden]{display:none}
/* prévia embutida (#984): não é diálogo, então sem Fechar e sem o fundo escurecido */
.ie-stage .sv-close{display:none}
.ie-stage .sv{background:none}
.tool{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.tool .grow{flex:1}
.ie-vopen{min-width:170px;justify-content:center}
textarea.desc{flex:1;min-height:200px;resize:none;font-family:var(--ui-mono);font-size:calc(var(--ui-fs) - 1px);line-height:1.4;white-space:pre-wrap}
/* coluna da prévia: a largura do tooltip (1 ou 2 partes, #994); o texto fica com pelo menos 320 px */
.tcol{width:min(calc(100% - 320px), var(--ie-tfit, 380px));margin-left:var(--ui-gap)}
.tiphead{display:flex;align-items:center;gap:6px}
.tiphead .ui-sec{padding:0}
.tiphead .grow{flex:1}
.ie-tipctl{flex-wrap:wrap;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.ie-tipctl label{display:flex;align-items:center;gap:4px}
.ie-pref{width:56px}
.tipwrap{flex:1;min-height:0;overflow:auto;border:1px dashed var(--ui-line);border-radius:var(--ui-r-md);padding:8px;background:var(--ui-well)}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.hist{flex:1;min-height:0}
.hist td{vertical-align:top}
.hist .nw{white-space:nowrap}
.hist .f{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.foot .st{min-width:260px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.foot .ui-btn{min-width:110px}
.resizing{user-select:none}
.ui-dialog{z-index:110}
.ui-dialog[hidden]{display:none}
.ui-dialog .box{width:min(760px,90%);max-height:85%;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.ui-dialog .box>:not(h3):not(p):not(.acts){margin:0 14px}
.ui-dialog .box>.acts{display:flex;flex-direction:row;align-items:center;flex-wrap:nowrap}
.ui-dialog .acts .grow{flex:1}
.ui-dialog .box.sm{width:min(460px,90%)}
.ui-dialog .scroll{flex:1;min-height:200px;overflow:auto}
.ui-dialog .box.wide{width:min(1100px,94%);height:85%}
.sp-wrap{flex:1;min-height:0;display:flex;gap:10px}
.sp-left{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.sp-flt{display:flex;flex-wrap:wrap;gap:6px}
.pk-bar{display:flex;gap:6px;align-items:center}
.pk-bar .ui-search{flex:1}
.cell .ph{display:inline-block;width:24px;height:24px;flex:none}
.grid .cell{content-visibility:auto;contain-intrinsic-size:auto 40px}
.sp-right{width:360px;flex:none;display:flex;flex-direction:column;gap:6px}
.sp-stage{flex:1;min-height:260px}
.sp-info{min-height:2.6em}
.cell.cur{outline:1px dashed var(--ui-ac-line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:6px}
.cell{display:flex;align-items:center;gap:6px;padding:4px 6px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);cursor:pointer;min-width:0;background:var(--ui-tile)}
.cell:hover{background:var(--ui-tile-h)}
.cell.on{border-color:var(--ui-ac);background:var(--ui-sel)}
.cell .t{min-width:0;flex:1;font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cell .t small{display:block;color:var(--ui-tx-3)}
.colors{display:grid;grid-template-columns:1fr;gap:2px}
.colors button{display:flex;align-items:center;gap:8px;text-align:left;padding:4px 6px;border:1px solid transparent;border-radius:var(--ui-r-sm);background:none;color:var(--ui-tx);cursor:pointer}
.colors button:hover{background:var(--ui-tile-h)}
.colors .sw{display:inline-flex;gap:0;border:1px solid var(--ui-line-2);border-radius:4px;overflow:hidden;flex:none}
.colors .sw span{padding:1px 6px;font-weight:600}
.colors .sw .d{background:var(--ie-dark,#1d2230)} /* tema:amostra */
.colors .sw .l{background:var(--ie-light,#ffffff)} /* tema:amostra */
.colors .c{flex:1}
.colors .k{color:var(--ui-tx-3);font-family:var(--ui-mono);font-size:calc(var(--ui-fs) - 2px)}
.colors .q{color:var(--ui-tx-3);font-variant-numeric:tabular-nums;min-width:54px;text-align:right}
.pack{display:flex;flex-direction:column;gap:6px}
.pack label{display:flex;gap:8px;align-items:center}
.imp .bar{height:8px}
`;

const win = new GUIComponent('ItemEditorWindow', CSS + ItemVisual.css);
win.render = () => `<div id="ItemEditorWindow" class="ui-win ui-scope">
<div class="ie-title ui-win-title"><span class="ui-title-text">Editor de itens<small>só GM · muda na hora, sem reiniciar</small></span>
	<button class="ui-titlebtn ie-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x ie-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="side">
		<div class="flt">
			<input class="ie-q" data-ui-search placeholder="Nome ou ID">
			<div class="chips ie-chips">
				<button class="ui-chip" data-c="all">Todos</button><button class="ui-chip" data-c="ed">Corrigidos <span class="n" data-n="ed">0</span></button>
				<button class="ui-chip" data-c="noicon" title="Sem recurso de ícone no client">Sem ícone <span class="n" data-n="noicon">0</span></button>
				<button class="ui-chip" data-c="nodesc">Sem descrição <span class="n" data-n="nodesc">0</span></button></div>
			<div class="vrow"><span class="hint ie-total">&nbsp;</span><span class="grow"></span>
				<span class="ui-select" title="Tipo do item (as abas da Mochila e da Kafra)"><select class="ie-cat"><option value="">Todos os tipos</option>
					${CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}</select></span>
				<span class="ui-select" title="Ordem da lista"><select class="ie-sort"><option value="id">Por ID</option><option value="name">Por nome</option>
					<option value="recent">Corrigidos por último</option></select></span>
				<span class="ui-select" title="Quantos itens mostrar de cada vez (Tudo: a lista inteira; o fim da lista tem Mostrar mais)"><select class="ie-limit">
					<option value="100">100</option><option value="300">300</option><option value="1000">1.000</option><option value="0">Tudo</option></select></span>
				<span class="ui-seg ie-lview"><button data-v="cards" title="Cartões com tipo, posição, View e o começo da descrição">Cartões</button><button data-v="list" title="Uma linha por item">Lista</button></span></div>
		</div>
		<div class="list ie-list ui-list"></div>
		<div class="tail"><button class="ui-btn sm ie-import" title="Traz as correções feitas no editor do launcher (overrides.json e imagens)">Importar do launcher…</button></div>
	</div>
	<div class="vsplit ie-split" title="Arraste para mudar a largura (clique duplo volta)"></div>
	<div class="main">
		<div class="head"><span class="ie-hicon"></span><div class="who"><h3 class="ie-hname">Escolha um item na lista</h3><div class="sub ie-hsub">&nbsp;</div></div>
			<button class="ui-btn ie-pack" disabled title="Sprite, act, paleta, ícone, arte e folhas num .zip">Baixar pacote…</button></div>
		<div class="tabs"><div class="ui-tabs ie-tabs"><button data-p="visual">Visual</button><button data-p="texto">Texto</button><button data-p="hist">Histórico <span class="c ie-hcount">0</span></button></div></div>
		<div class="panes">
			<div class="pane" data-p="visual">
				<div class="col fixed ie-vcol" style="width:var(--ie-vcol,330px)">
					<div class="ui-card"><h3 class="ui-sec">Ícone e arte</h3><div class="ui-card-body">
						<div class="pics">
							<div class="pic"><div class="box icon ie-icon"></div><span class="lbl">ícone 24×24</span></div>
							<div class="pic"><div class="box art ie-art"></div><span class="lbl">arte 75×100</span></div>
							<div class="acts"><button class="ui-btn sm ie-micon">Trocar o ícone ▾</button><button class="ui-btn sm ie-mart">Trocar a arte ▾</button>
								<button class="ui-btn sm ghost ie-mboth" title="Usa o ícone, a arte e o sprite no chão de outro item (sem enviar arquivo)">Usar os de outro item…</button></div>
						</div>
						<div class="res ie-res">&nbsp;</div></div></div>
					<div class="ui-card"><h3 class="ui-sec">Ilustração da carta</h3><div class="ui-card-body">
						<div class="pics">
							<div class="pic"><div class="box illu ie-illu"></div><span class="lbl">ilustração</span></div>
							<div class="acts"><button class="ui-btn sm ie-millu" title="Só para cartas">Trocar a ilustração ▾</button></div>
						</div>
						<div class="res ie-illres">&nbsp;</div></div></div>
					<div class="ui-card"><h3 class="ui-sec">Visual no personagem</h3><div class="ui-card-body">
						<div class="row"><span>View</span><input class="ui-input num ie-view" inputmode="numeric" title="Número do desenho de chapéu ou capa (o mesmo do item_db)">
							<button class="ui-btn sm ie-gal">Escolher sprite…</button></div>
						<div class="row"><span>ClassNum</span><input class="ui-input num ie-cls" inputmode="numeric" title="Desenho de chapéu do client (itemInfo); vazio = o do jogo">
							<span class="hint">só o client usa</span></div>
						<div class="hint ie-vnote">&nbsp;</div></div></div>
				</div>
				<div class="isplit" data-for="vcol" title="Arraste para mudar a largura"></div>
				<div class="col grow">
					<div class="tool"><button class="ui-btn sm pri ie-vopen" title="Veste o item no SEU personagem, só neste client, até Tirar (afaste a janela para ver)">Provar no personagem</button>
						<span class="hint">Na prévia: "Só o item", Folha de sprites e Salvar imagem.</span></div>
					<div class="stage ie-stage"><div class="empty">Escolha um item com visual (chapéu, capa, arma ou escudo): a prévia aparece aqui.</div></div>
				</div>
			</div>
			<div class="pane" data-p="texto" hidden>
				<div class="col grow">
					<label class="ui-field"><span>Nome</span><input class="ui-input ie-name" maxlength="200"></label>
					<div class="hint ie-srvname">&nbsp;</div>
					<div class="tool ie-tools">
						<button class="ui-btn sm" data-ins="separator" title="Linha separadora, como no tooltip">Separador</button>
						<button class="ui-btn sm" data-ins="refine" title="Condição de refino (Refine Level +7)">Refino</button>
						<button class="ui-btn sm" data-ins="every" title="Bônus a cada N refinos">A cada N refinos</button>
						<button class="ui-btn sm" data-ins="level" title="Bônus a cada N níveis de base">A cada N níveis</button>
						<button class="ui-btn sm" data-ins="set" title="Bônus de conjunto (When equipped with ...)">Conjunto</button>
						<button class="ui-btn sm" data-ins="grade" title="Bloco de bônus por grau">Graus</button>
						<button class="ui-btn sm" data-ins="stats" title="Bloco de atributos (Type, Defense, Required Level)">Atributos</button>
						<button class="ui-btn sm ie-color" title="Pinta o texto selecionado">Cor ▾</button><button class="ui-btn sm ie-nocolor" title="Tira as cores do trecho selecionado">Sem cor</button>
						<span class="grow"></span><span class="hint ie-dcount">0 linhas</span></div>
					<textarea class="ui-textarea desc ie-desc" spellcheck="false"></textarea>
				</div>
				<div class="col fixed tcol">
					<div class="tiphead"><span class="ui-sec">Prévia do tooltip</span><span class="grow"></span>
						<span class="ui-select" title="Tema da prévia. Como no jogo = o que está em Esc → Aparência → Tooltips e avisos"><select class="ie-tiptheme">
							<option value="game">Como no jogo</option><option value="dark">Escuro</option><option value="light">Claro</option></select></span></div>
					<div class="tiphead ie-tipctl"><label title="Refino da cópia na prévia">Refino <input class="ui-input ie-pref" type="number" min="0" max="20" value="0"></label>
						<label>Grau <span class="ui-select"><select class="ie-pgrade"><option value="0">Nenhum</option><option value="1">D</option><option value="2">C</option><option value="3">B</option><option value="4">A</option></select></span></label>
						<label class="ui-switch" title="Toda peça do conjunto conta como vestida"><input type="checkbox" class="ie-pset"><i></i>Conjunto equipado</label></div>
					<div class="tipwrap"><div class="ie-tip"></div></div>
				</div>
			</div>
			<div class="pane" data-p="hist" hidden>
				<div class="col grow">
					<div class="hint">Cada salvamento guarda a versão anterior. "Voltar a esta versão" guarda a atual no histórico antes. A versão do original do jogo não pode ser excluída.</div>
					<div class="ui-panel hist"><table class="ui-table"><thead><tr><th>Quando</th><th>Quem</th><th>O que tinha</th><th></th></tr></thead><tbody class="ie-hist"></tbody></table></div>
				</div>
			</div>
		</div>
	</div>
</div>
<div class="ui-win-foot foot"><span class="st ie-st">&nbsp;</span><span class="grow"></span>
	<button class="ui-btn ghost ie-undo" disabled title="Volta à versão anterior salva">Desfazer</button>
	<button class="ui-btn ghost danger ie-reset" disabled title="Apaga a correção: o item volta a ser o do jogo (2 cliques)">Voltar ao original</button>
	<button class="ui-btn ghost ie-discard" disabled title="Descarta o que não foi salvo">Descartar</button>
	<button class="ui-btn pri ie-save" disabled>Salvar</button></div>
<div class="ui-dialog ie-dlg" hidden><div class="box"></div></div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = id => DB.getItemInfo(id)?.identifiedDisplayName || `#${id}`;
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);

// ---------------------------------------------------------------- estado
let ids = null;          // todos os ids do servidor (+ os que o client conhece)
let counts = { ed: 0, noicon: 0, nodesc: 0 };
let sel = 0;
let ficha = null;        // resposta do servidor (get)
let draft = null;        // { n, d, i, c, w } como na tela
let saved = null;        // { n, d, i, c, w } como está agora no jogo
let files = null;        // { icon: canvas, art: canvas, originais: [] } a gravar no launcher
let busy = false;
let visual = null;
let qTimer = 0;
let shown = 0;   // 0 = o limite escolhido (prefs.limit; 0 = tudo)
const pageSize = () => Number(prefs.limit) || Infinity;

function current(id) {
	const it = DB.getItemInfo(id);
	return { n: it.identifiedDisplayName || '', d: it.identifiedDescriptionName || '', i: it.identifiedResourceName || '',
		c: it.ClassNum === undefined ? '' : String(it.ClassNum), w: String(ItemMeta.view(id) || ''), a: it.illustResourcesName || '' };
}
const FIELDS = ['n', 'd', 'i', 'a', 'c', 'w'];
const dirty = () => !!draft && !!saved && (!!files || FIELDS.some(k => draft[k] !== saved[k]));
const isCardItem = id => !!id && (catOf(id) === 'card' || !!DB.getItemInfo(id).illustResourcesName);

// ---------------------------------------------------------------- lista
function allIds() {
	if (ids) return ids;
	const set = new Set(ItemMeta.ids());
	ids = [...set].sort((a, b) => a - b);
	counts = { ed: 0, noicon: 0, nodesc: 0 };
	for (const id of ids) {
		const it = DB.getItemInfo(id);
		if (!it.identifiedResourceName) counts.noicon++;
		if (!String(it.identifiedDescriptionName || '').trim()) counts.nodesc++;
	}
	return ids;
}
const catCache = new Map();
const catOf = id => {
	let c = catCache.get(id);
	if (c === undefined) catCache.set(id, (c = categoryOf(id)));
	return c;
};
// Ordem (#988): versão da correção de cada item (sobe a cada salvamento), lida do servidor (`list`, GM)
let versions = new Map();
let versionsAt = 0;
async function loadVersions() {
	try {
		const data = JSON.parse(await ItemEditLive.call('list'));
		versions = new Map((data.d || []).map(([id, v]) => [Number(id), Number(v)]));
		versionsAt = Date.now();
		sortedFor = '';
		if (prefs.sort === 'recent') paintList();
	} catch { /* sem a lista: a ordem por correção fica por ID */ }
}
const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
let sortedFor = '', sortedPool = [];
function poolSorted(pool, chip) {
	const key = `${prefs.sort}|${chip}|${pool.length}|${versionsAt}`;
	if (key === sortedFor) return sortedPool;
	const list = pool.slice();
	if (prefs.sort === 'name') list.sort((a, b) => collator.compare(nameOf(a), nameOf(b)) || a - b);
	else if (prefs.sort === 'recent') list.sort((a, b) => (versions.get(b) || 0) - (versions.get(a) || 0) || a - b);
	else list.sort((a, b) => a - b);
	sortedFor = key;
	sortedPool = list;
	return list;
}
function matches(id, q, chip) {
	if (prefs.cat && catOf(id) !== prefs.cat) return false;
	if (chip === 'ed' && !ItemEditLive.edited(id)) return false;
	const it = DB.getItemInfo(id);
	if (chip === 'noicon' && it.identifiedResourceName) return false;
	if (chip === 'nodesc' && String(it.identifiedDescriptionName || '').trim()) return false;
	if (!q) return true;
	if (/^\d+$/.test(q)) return String(id).startsWith(q);
	return String(it.identifiedDisplayName || '').toLowerCase().includes(q);
}
function paintList() {
	const root = $('.ie-list');
	if (!root) return;
	const q = ($('.ie-q').value || '').trim().toLowerCase();
	const chip = prefs.chip;
	const pool = poolSorted(chip === 'ed' ? ItemEditLive.editedIds() : allIds(), chip);
	counts.ed = ItemEditLive.editedIds().length;
	for (const [k, v] of Object.entries(counts)) {
		const el = root.getRootNode().querySelector(`.ie-chips [data-n="${k}"]`);
		if (el) el.textContent = v.toLocaleString('pt-BR');
	}
	$$('.ie-chips .ui-chip').forEach(b => b.classList.toggle('on', b.dataset.c === chip));
	const hits = [];
	let total = 0;
	for (const id of pool) {
		if (!matches(id, q, chip)) continue;
		total++;
		if (hits.length < (shown || pageSize())) hits.push(id);
	}
	const frag = document.createDocumentFragment();
	lazy.disconnect();   // um observador só para os ícones: desliga o que observava a lista anterior
	for (const id of hits) frag.append(rowOf(id));
	if (total > hits.length) {
		const more = document.createElement('button');
		more.className = 'ui-btn sm ghost more ie-more';
		more.textContent = `Mostrar mais (${(total - hits.length).toLocaleString('pt-BR')} restantes)`;
		frag.append(more);
	} else if (!total) {
		const none = document.createElement('div');
		none.className = 'ui-empty';
		none.textContent = 'Nenhum item com esse filtro.';
		frag.append(none);
	}
	root.replaceChildren(frag);
	for (const id of hits) {   // ícone só quando a linha aparece (lista com "Tudo": ~32 mil itens)
		const ph = rowCache.get(`${prefs.view === 'list' ? 'l' : 'c'}:${id}`)?.querySelector(':scope > .ph');
		if (ph) lazy.observe(ph);
	}
	root.classList.toggle('cards', prefs.view !== 'list');
	const lim = $('.ie-limit');
	if (lim && lim.value !== String(prefs.limit ?? 300)) lim.value = String(prefs.limit ?? 300);
	$('.ie-total').textContent = `${total.toLocaleString('pt-BR')} ${total === 1 ? 'item' : 'itens'}`;
	$$('.ie-lview button').forEach(b => b.classList.toggle('on', b.dataset.v === (prefs.view === 'list' ? 'list' : 'cards')));
}
// Linhas prontas por item e visão (DESEMPENHO.md: lista grande não se recria a cada tecla). Corrigir um item tira o dele.
const rowCache = new Map();
function rowOf(id) {
	const key = `${prefs.view === 'list' ? 'l' : 'c'}:${id}`;
	let el = rowCache.get(key);
	if (!el) rowCache.set(key, (el = prefs.view === 'list' ? listRow(id) : cardRow(id)));
	el.classList.toggle('sel', id === sel);
	return el;
}
function forgetRows(ids) {
	for (const id of ids) {
		rowCache.delete(`l:${id}`);
		rowCache.delete(`c:${id}`);
	}
}
/** Lugar do ícone (24×24), trocado pelo ItemSlot quando a linha entra na tela. */
function slotPlace(id) {
	const ph = document.createElement('span');
	ph.className = 'ph';
	ph.dataset.id = id;
	return ph;
}
const lazy = new IntersectionObserver(entries => {
	for (const e of entries) {
		if (!e.isIntersecting) continue;
		lazy.unobserve(e.target);
		e.target.replaceWith(ItemSlot.create({ ITID: Number(e.target.dataset.id), IsIdentified: 1 }, { info: false }));
	}
}, { rootMargin: '300px' });

const lazyGal = new IntersectionObserver(entries => {
	for (const e of entries) {
		if (!e.isIntersecting) continue;
		lazyGal.unobserve(e.target);
		e.target.replaceWith(ItemSlot.create({ ITID: Number(e.target.dataset.id), IsIdentified: 1 }, { info: false }));
	}
}, { rootMargin: '300px' });
/** Select de quantidade das galerias (#989), guardado em prefs.galLimit (0 = tudo). */
const galLimitHtml = cls => `<span class="ui-select" title="Quantos mostrar"><select class="${cls}">${[['100', '100'], ['300', '300'], ['1000', '1.000'], ['0', 'Tudo']]
	.map(([v, t]) => `<option value="${v}"${String(prefs.galLimit ?? 300) === v ? ' selected' : ''}>${t}</option>`).join('')}</select></span>`;
const galMax = () => Number(prefs.galLimit) || Infinity;
function bindGalLimit(box, cls, paint) {
	box.querySelector(`.${cls}`).addEventListener('change', e => {
		prefs.galLimit = Number(e.target.value) || 0;
		prefs.save?.();
		paint();
	});
}

const plain = t => String(t || '').replace(/\^[0-9a-fA-F]{6}/g, '').replace(/\s+/g, ' ').trim();
function listRow(id) {
	const li = document.createElement('div');
	li.className = 'ui-li' + (id === sel ? ' sel' : '');
	li.dataset.id = id;
	li.append(slotPlace(id));
	const nm = document.createElement('span');
	nm.className = 'nm';
	nm.textContent = nameOf(id);
	const tag = document.createElement('span');
	tag.className = 'id';
	tag.innerHTML = `${ItemEditLive.edited(id) ? '<b class="ed" title="Corrigido no editor">✎</b> ' : ''}#${id}`;
	li.append(nm, tag);
	return li;
}
/** Cartão (#986): altura fixa, com tipo, onde veste, View, selos e o começo da descrição. */
function cardRow(id) {
	const it = DB.getItemInfo(id);
	const look = ItemVisual.lookOf(id);
	const li = document.createElement('div');
	li.className = 'ui-li card' + (id === sel ? ' sel' : '');
	li.dataset.id = id;
	li.append(slotPlace(id));
	const body = document.createElement('div');
	body.className = 'cb';
	const flags = [ItemEditLive.edited(id) ? '<span class="ui-tag ac" title="Corrigido no editor">✎ corrigido</span>' : '',
		!it.identifiedResourceName ? '<span class="ui-tag warn">sem ícone</span>' : '',
		!plain(it.identifiedDescriptionName) ? '<span class="ui-tag warn">sem descrição</span>' : ''].join('');
	body.innerHTML = `<div class="l1"><b class="nm">${esc(nameOf(id))}</b><span class="id">#${id}</span></div>
		<div class="l2">${esc(ItemMeta.typeText(id) || 'tipo desconhecido')}${look?.txt ? ` · ${esc(look.txt)}` : ''}${look?.view ? ` · View ${look.view}` : ''}</div>
		<div class="l3">${flags}<span class="ds">${esc(plain(it.identifiedDescriptionName).slice(0, 140))}</span></div>`;
	li.append(body);
	return li;
}

// ---------------------------------------------------------------- ficha
async function select(id, tab) {
	id = Number(id);
	if (!id) return;
	if (dirty() && id !== sel && !(await confirmDialog('Descartar o que não foi salvo?', `As mudanças em ${esc(nameOf(sel))} se perdem.`, 'Descartar'))) return;
	sel = id;
	files = null;
	ficha = null;
	saved = current(id);
	draft = { ...saved };
	if (tab) setTab(tab);
	$$('.ie-list .ui-li').forEach(li => li.classList.toggle('sel', Number(li.dataset.id) === id));
	ItemVisual.untry();   // o que estava provado era do item anterior
	paintFicha();
	showVisual();
	try {
		ficha = JSON.parse(await ItemEditLive.call(`get ${id}`));
		if (sel !== id) return;
	} catch (error) {
		if (sel === id) toast(error.message || String(error), 'bad');
	}
	paintFicha();
	if (prefs.tab === 'hist') loadHist();
}

function paintFicha() {
	const has = !!sel && !!draft;
	const it = has ? DB.getItemInfo(sel) : null;
	const icon = $('.ie-hicon');
	icon.replaceChildren(has ? ItemSlot.create({ ITID: sel, IsIdentified: 1 }, { info: false }) : '');
	$('.ie-hname').textContent = has ? draft.n || nameOf(sel) : 'Escolha um item na lista';
	const look = has ? ItemVisual.lookOf(sel) : null;
	const ed = ItemEditLive.edited(sel);
	$('.ie-hsub').textContent = !has ? ' ' : [`#${sel}`, ItemMeta.typeText(sel) || '', look?.txt ? `vestido em: ${look.txt}` : '',
		ficha ? `AegisName ${ficha.aegis}` : 'lendo o servidor…', ed ? `corrigido${ficha?.por ? ` por ${decodeSafe(ficha.por)}` : ''}${ficha?.at ? ` em ${ficha.at} UTC` : ''}` : ''].filter(Boolean).join(' · ');
	$('.ie-pack').disabled = !has;
	$('.ie-hcount').textContent = String(ficha?.h || 0);
	// Visual
	paintPics();
	$('.ie-view').value = has ? draft.w : '';
	$('.ie-cls').value = has ? draft.c : '';
	$$('.ie-view, .ie-cls, .ie-gal, .ie-micon, .ie-mart, .ie-mboth, .ie-vopen, .ie-name, .ie-desc, .ie-sep, .ie-color, .ie-nocolor').forEach(c => (c.disabled = !has));
	const orig = has ? ItemEditLive.original(sel) : null;
	$('.ie-vnote').textContent = !has ? ' ' : !look ? 'Este item não aparece no personagem.'
		: look.part === 'weapon' || look.part === 'shield' ? 'Arma e escudo: o desenho vem do tipo do item (desenho próprio entra na fase 4).'
			: `View do jogo: ${orig?.view || 0}${ficha && ficha.look0 !== ficha.look ? ` · no servidor agora: ${ficha.look}` : ''}`;
	// Texto
	if (has && $('.ie-name').value !== draft.n) $('.ie-name').value = draft.n;
	if (has && $('.ie-desc').value !== draft.d) $('.ie-desc').value = draft.d;
	if (!has) { $('.ie-name').value = ''; $('.ie-desc').value = ''; }
	$('.ie-srvname').textContent = ficha ? `Nome no servidor: ${ficha.nome}${ficha.nome === draft.n ? ' (igual)' : ''}` : ' ';
	$('.ie-dcount').textContent = has ? `${draft.d.split('\n').length} linhas` : '';
	paintTip();
	paintFoot();
}
function decodeSafe(t) {
	try { return decodeURIComponent(t); } catch { return t; }
}

/** Ícone e arte: o pendente (canvas) ou o do recurso do rascunho. */
function paintPics() {
	const icon = $('.ie-icon'), art = $('.ie-art');
	icon.classList.toggle('pending', !!files?.icon);
	art.classList.toggle('pending', !!files?.art);
	// Cada quadro mostra UMA imagem: a ficha redesenha a cada tecla, e uma resposta antiga não pode entrar ao lado da nova
	// (já aconteceu: várias cópias lado a lado vazando do cartão).
	const put = (box, canvas, path) => {
		const want = !sel ? '' : canvas ? `canvas:${ItemImage.preview(canvas).length}:${canvas.width}` : path || '';
		if (box.dataset.want === want && (want === '' || box.firstChild)) return;
		box.dataset.want = want;
		box.replaceChildren();
		if (!want) return;
		const img = document.createElement('img');
		img.alt = '';
		if (canvas) {
			img.src = ItemImage.preview(canvas);
			box.append(img);
			return;
		}
		Client.loadFile(path, url => {
			if (url && box.isConnected && box.dataset.want === want) {
				img.src = url;
				box.replaceChildren(img);
			}
		}, () => {});
	};
	const res = draft?.i || '';
	put(icon, files?.icon, res && `${DB.INTERFACE_PATH}item/${res}.bmp`);
	put(art, files?.art, res && `${DB.INTERFACE_PATH}collection/${res}.bmp`);
	// ilustração da carta (#992): o quadro fica sempre no lugar; fora de carta, vazio e com o botão desligado
	const card = isCardItem(sel);
	const illu = $('.ie-illu');
	illu.classList.toggle('pending', !!files?.card);
	put(illu, card ? files?.card : null, card && draft?.a ? `${DB.INTERFACE_PATH}cardbmp/${draft.a}.bmp` : '');
	$('.ie-millu').disabled = !card;
	$('.ie-illres').textContent = !sel ? '\u00a0' : !card ? 'Só para cartas.' : files?.card ? 'Ilustração nova: vai para o jogo ao Salvar.'
		: `Ilustração: ${draft?.a ? uni(draft.a) : '(nenhuma)'}${saved && draft?.a !== saved.a ? ' · muda ao Salvar' : ''}`;
	$('.ie-res').textContent = !sel ? ' ' : files ? 'Imagem nova: vai para o jogo ao Salvar (o launcher grava com um nome novo).'
		: `Recurso: ${res ? uni(res) : '(nenhum)'}${saved && res !== saved.i ? ' · muda ao Salvar' : ''}`;
}
const euckr = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
function uni(text) {
	const s = String(text || '');
	if (!euckr || ![...s].some(c => c.charCodeAt(0) > 127) || [...s].some(c => c.charCodeAt(0) > 255)) return s;
	return euckr.decode(Uint8Array.from(s, c => c.charCodeAt(0)));
}

/** Põe o rascunho no ItemTable só durante `fn` (prévia do tooltip real) e volta. */
function withDraft(fn) {
	const it = DB.getItemInfo(sel);
	const keep = { n: it.identifiedDisplayName, d: it.identifiedDescriptionName };
	it.identifiedDisplayName = draft.n;
	it.identifiedDescriptionName = draft.d;
	try { return fn(); } finally {
		it.identifiedDisplayName = keep.n;
		it.identifiedDescriptionName = keep.d;
	}
}
let tipTimer = 0;
function paintTip() {
	clearTimeout(tipTimer);
	tipTimer = setTimeout(() => {
		const el = $('.ie-tip');
		if (!el || prefs.tab !== 'texto') return;
		if (!sel || !draft) { ItemTooltip.previewInto(el, null); return; }
		const copy = { ITID: sel, IsIdentified: 1, RefiningLevel: Math.max(0, Math.min(20, Number($('.ie-pref')?.value) || 0)), enchantgrade: Number($('.ie-pgrade')?.value) || 0 };
		withDraft(() => ItemTooltip.previewInto(el, copy, { theme: prefs.tipTheme, set: !!$('.ie-pset')?.checked, refresh: paintTip }));
		fitTip(el);
	}, 120);
}

/** Tooltip em duas colunas (#990): a coluna da prévia alarga até caber inteiro, sem rolar (o texto à esquerda encolhe). */
function fitTip(el) {
	const col = el.closest('.col');
	const tip = el.shadowRoot?.querySelector('.tip');
	if (!col || !tip) return;
	col.style.setProperty('--ie-tfit', `${tip.offsetWidth + 26}px`);   // padding do quadro e a barra
}

function paintFoot() {
	const d = dirty();
	$('.ie-save').disabled = !d || busy;
	$('.ie-discard').disabled = !d || busy;
	$('.ie-undo').disabled = busy || !ficha?.h;
	const reset = $('.ie-reset');
	reset.disabled = busy || !ItemEditLive.edited(sel);
	if (reset.disabled) reset.classList.remove('armed');
	$('.ie-st').textContent = !sel ? ' ' : busy ? 'Gravando…' : d ? 'Mudanças não salvas' : ItemEditLive.edited(sel) ? 'Corrigido · igual ao que está no jogo' : 'Original do jogo';
}

function setTab(tab) {
	prefs.tab = tab;
	prefs.save?.();
	$$('.ie-tabs > button').forEach(b => b.classList.toggle('on', b.dataset.p === tab));
	$$('.pane').forEach(p => (p.hidden = p.dataset.p !== tab));
	if (tab === 'texto') paintTip();
	if (tab === 'visual') showVisual(50);
	if (tab === 'hist') loadHist();
}

// ---------------------------------------------------------------- salvar
function changes() {
	const orig = ItemEditLive.original(sel);
	const base = { n: orig.name, d: orig.desc, i: orig.res, a: orig.illust || '', c: orig.classNum === undefined ? '' : String(orig.classNum), w: String(orig.view || '') };
	const out = [];
	for (const k of FIELDS) {
		if (draft[k] === saved[k]) continue;
		if (draft[k] === base[k] || ((k === 'c' || k === 'w') && draft[k] === '')) out.push(`-${k}`);
		else out.push(`${k}=${k === 'c' || k === 'w' ? Number(draft[k]) : ItemEditLive.pack(k === 'i' || k === 'a' ? latin(draft[k]) : draft[k])}`);
	}
	return out;
}
/** O recurso vem do client como bytes EUC-KR lidos como latin-1: vai assim mesmo (o client volta a ler igual). */
const latin = s => s;

async function upload() {
	if (!files) return null;
	const res = draft.i || saved.i;
	// ícone e arte vão juntos (o client acha os dois pelo mesmo recurso): o que não mudou vem do recurso atual
	const iconCanvas = files.icon || (await canvasOf(`${DB.INTERFACE_PATH}item/${res}.bmp`, ItemImage.ICON, true));
	const artCanvas = files.art || (await canvasOf(`${DB.INTERFACE_PATH}collection/${res}.bmp`, ItemImage.ART, false)) || whiteArt(iconCanvas);
	if (!iconCanvas) throw new Error('Este item não tem ícone: escolha um ícone antes de trocar só a arte.');
	const act = await groundAct();
	const arquivos = {
		icone: ItemImage.b64(ItemImage.bmp24(iconCanvas, [255, 0, 255])),
		arte: ItemImage.b64(ItemImage.bmp24(artCanvas, [255, 255, 255])),
	};
	if (act) {
		arquivos.spr = ItemImage.b64(ItemImage.sprFromIcon(iconCanvas));
		arquivos.act = ItemImage.b64(act);
	}
	const body = { id: sel, arquivos, originais: files.originais || [] };
	let r;
	try {
		r = await fetch(launcherUrl('recurso'), { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar imagens.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data.recurso;
}
/** Ilustração da carta (#992): BMP em fundo branco, no tamanho dela (até 300×400; maior é reduzida sem esticar). */
function cardCanvas(img) {
	const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
	const k = Math.min(1, 300 / sw, 400 / sh);
	return ItemImage.fit(img, { w: Math.max(1, Math.round(sw * k)), h: Math.max(1, Math.round(sh * k)) });
}
async function uploadCard() {
	const body = { id: sel, arquivos: { carta: ItemImage.b64(ItemImage.bmp24(files.card, [255, 255, 255])) }, originais: (files.originais || []).filter(o => o.nome.startsWith('ilustracao-')) };
	let r;
	try {
		r = await fetch(launcherUrl('recurso'), { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar imagens.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data.recurso;
}
async function canvasOf(path, size, magenta) {
	const bytes = await ItemImage.fetchBytes(path);
	if (!bytes) return null;
	try { return ItemImage.fit(await ItemImage.loadImage(bytes), size, { magenta, smooth: false }); } catch { return null; }
}
function whiteArt(icon) {
	const c = document.createElement('canvas');
	c.width = ItemImage.ART.w;
	c.height = ItemImage.ART.h;
	const x = c.getContext('2d');
	x.imageSmoothingEnabled = false;
	if (icon) x.drawImage(icon, (c.width - 48) / 2, (c.height - 48) / 2, 48, 48);
	return c;
}
let actCache = null;
/** O .act do sprite no chão: o de um item comum (todos os itens de chão usam a mesma animação de um quadro). */
async function groundAct() {
	if (actCache) return actCache;
	for (const id of [501, 502, 909]) {
		const res = ItemEditLive.original(id).res;
		const bytes = res && (await ItemImage.fetchBytes(`${DB.getItemPath(id, true).replace(/[^/]+$/, '')}${res}.act`));
		if (bytes && bytes[0] === 0x41 && bytes[1] === 0x43) return (actCache = bytes);
	}
	return null;
}

async function save() {
	if (!dirty() || busy) return;
	busy = true;
	paintFoot();
	try {
		if (files?.card) draft.a = await uploadCard();   // ilustração da carta: arquivo próprio (#992)
		if (files?.icon || files?.art) draft.i = await upload();
		files = null;
		const list = changes();
		if (!list.length) {
			toast('Nada mudou.', 'warn');
			return;
		}
		ficha = JSON.parse(await ItemEditLive.call(`set ${sel} ${list.join(' ')}`, 15000));
		ItemEditLive.applyFicha(ficha);
		saved = current(sel);
		draft = { ...saved };
		toast('Salvo. Já vale no jogo para todos.', 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	} finally {
		busy = false;
		paintFicha();
		paintList();
		showVisual(100);
	}
}
function serverStep(verb, okText) {
	return serverStepWith(`${verb} ${sel}`, okText);
}

// ---------------------------------------------------------------- histórico
const FIELD = { n: 'nome', d: 'descrição', i: 'ícone/arte', a: 'arte', c: 'ClassNum', w: 'View' };
async function loadHist() {
	const body = $('.ie-hist');
	if (!body || !sel) { body?.replaceChildren(); return; }
	try {
		const data = JSON.parse(await ItemEditLive.call(`hist ${sel}`));
		body.innerHTML = (data.d || []).map(([hid, ver, at, por, f]) => {
			const keys = Object.keys(f);
			const what = keys.length ? keys.map(k => `${FIELD[k] || k}${k === 'n' ? `: ${esc(decodeSafe(f[k]))}` : k === 'w' || k === 'c' ? ` ${f[k]}` : ''}`).join(' · ') : 'original do jogo';
			return `<tr><td>${esc(at)} UTC<div class="f">versão ${ver}</div></td><td>${esc(decodeSafe(por)) || '-'}</td><td>${what}</td>
				<td class="r nw"><button class="ui-btn sm" data-hid="${hid}">Voltar a esta versão</button>
					<button class="ui-btn sm ghost danger" data-del="${hid}" ${keys.length ? 'title="Exclui esta versão do histórico (2 cliques)"' : 'disabled title="A versão do original do jogo fica sempre"'}>Excluir</button></td></tr>`;
		}).join('') || '<tr><td colspan="4" class="ui-muted">Nenhuma versão anterior.</td></tr>';
	} catch (error) {
		body.innerHTML = `<tr><td colspan="4" class="ui-muted">${esc(error.message || error)}</td></tr>`;
	}
}

// ---------------------------------------------------------------- diálogos
function dialog(html, cls = '') {
	const dlg = $('.ie-dlg');
	const box = dlg.querySelector('.box');
	box.className = `box ${cls}`;
	box.innerHTML = html;
	UiTheme.searchAll?.(box);
	dlg.hidden = false;
	return box;
}
function closeDialog() {
	const dlg = $('.ie-dlg');
	if (!dlg || dlg.hidden) return false;
	dlg.hidden = true;
	try { dialogLeave?.(); } catch (error) { console.warn('[itemedit]', error); }
	dialogLeave = null;
	dlg.querySelector('.box').replaceChildren();
	dialogDone?.(false);
	dialogDone = null;
	return true;
}
let dialogDone = null;
let dialogLeave = null;   // fecha o que o diálogo abriu (prévia da galeria)
function confirmDialog(title, text, ok) {
	return new Promise(resolve => {
		const box = dialog(`<h3>${title}</h3><p>${text}</p><div class="acts"><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn danger" data-a="ok">${ok}</button></div>`, 'sm');
		dialogDone = resolve;
		box.addEventListener('click', e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (!a) return;
			dialogDone = null;
			closeDialog();
			resolve(a === 'ok');
		});
	});
}

/** Escolher um item (ícone, arte ou os dois de outro item), com miniaturas. */
function pickItem(title, onPick) {
	const tabs = [{ id: '', label: 'Todos' }, ...CATEGORIES];
	const box = dialog(`<h3>${title}</h3>
		<div class="ui-tabs pk-tabs">${tabs.map(c => `<button data-c="${c.id}"${(prefs.picCat || '') === c.id ? ' class="on"' : ''}>${c.label}</button>`).join('')}</div>
		<div class="pk-bar"><input class="pk-q" data-ui-search placeholder="Nome ou ID do item">${galLimitHtml('pk-lim')}</div>
		<div class="scroll"><div class="grid pk-grid"></div></div><div class="acts"><span class="hint pk-n"></span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button></div>`, 'wide');
	const grid = box.querySelector('.pk-grid');
	const paint = () => {
		const q = (box.querySelector('.pk-q').value || '').trim().toLowerCase();
		const cat = prefs.picCat || '';
		const max = galMax();
		const out = [];
		let total = 0;
		for (const id of allIds()) {
			const it = DB.getItemInfo(id);
			if (!it.identifiedResourceName || id === sel) continue;
			if (cat && catOf(id) !== cat) continue;
			if (q && !(/^\d+$/.test(q) ? String(id).startsWith(q) : String(it.identifiedDisplayName || '').toLowerCase().includes(q))) continue;
			total++;
			if (out.length < max) out.push(id);
		}
		lazyGal.disconnect();
		grid.replaceChildren(...out.map(id => {
			const c = document.createElement('div');
			c.className = 'cell';
			c.dataset.id = id;
			const ph = slotPlace(id);
			c.append(ph);
			lazyGal.observe(ph);
			const t = document.createElement('span');
			t.className = 't';
			t.innerHTML = `${esc(nameOf(id))}<small>#${id}</small>`;
			c.append(t);
			return c;
		}));
		box.querySelector('.pk-n').textContent = total > out.length ? `Mostrando ${out.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}: busque ou mostre mais.`
			: `${total.toLocaleString('pt-BR')} itens`;
	};
	let t = 0;
	box.querySelector('.pk-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(paint, 150); });
	bindGalLimit(box, 'pk-lim', paint);
	box.querySelector('.pk-tabs').addEventListener('click', e => {
		const b = e.target.closest('button[data-c]');
		if (!b) return;
		prefs.picCat = b.dataset.c;
		prefs.save?.();
		box.querySelectorAll('.pk-tabs button').forEach(x => x.classList.toggle('on', x === b));
		paint();
	});
	dialogLeave = () => lazyGal.disconnect();
	box.addEventListener('click', e => {
		if (e.target.closest('[data-a="no"]')) { closeDialog(); return; }
		const c = e.target.closest('.cell');
		if (!c) return;
		closeDialog();
		onPick(Number(c.dataset.id));
	});
	paint();
	box.querySelector('.pk-q').focus();
}

/** Galeria de desenhos de chapéu/capa que já existem (#931, #985): clicar mostra a prévia ao lado; só "Usar este desenho" escolhe.
 *  Filtros pelos itens que usam cada desenho: Costume ou Equipamento, e a posição (Topo, Meio, Baixo; Capa nas capas). */
const POS = { Head_Top: 'top', Head_Mid: 'mid', Head_Low: 'low', Garment: 'robe' };
const POS_TXT = { top: 'Topo', mid: 'Meio', low: 'Baixo', robe: 'Capa (costas)' };
function usage(id) {
	const loc = ItemMeta.get(id)?.loc || [];
	const costume = loc.some(n => n.startsWith('Costume_'));
	const pos = new Set(loc.map(n => POS[n.replace(/^Costume_/, '')]).filter(Boolean));
	return { costume, pos };
}
async function pickSprite() {
	const look = ItemVisual.lookOf(sel);
	if (!look?.part || look.part === 'weapon' || look.part === 'shield') {
		toast('Só chapéu e capa escolhem desenho pelo View.', 'warn');
		return;
	}
	const robe = look.part === 'robe';
	const table = robe ? RobeTable : HatTable;
	const box = dialog(`<h3>Escolher um desenho que já existe <small class="ui-muted">${robe ? 'capas' : 'chapéus'}</small></h3>
		<div class="sp-wrap">
			<div class="sp-left">
				<div class="pk-bar"><input class="sp-q" data-ui-search placeholder="Nome de um item com esse desenho, ou o número do View">${galLimitHtml('sp-lim')}</div>
				<div class="sp-flt"><span class="ui-seg sp-grp"><button class="on" data-g="all">Todos</button><button data-g="cos">Costume</button><button data-g="eq">Equipamento</button></span>
					<span class="ui-seg sp-pos"><button class="on" data-p="all">Todas</button>${(robe ? ['robe'] : ['top', 'mid', 'low']).map(p => `<button data-p="${p}">${POS_TXT[p]}</button>`).join('')}</span></div>
				<div class="scroll"><div class="grid sp-grid"><div class="ui-empty">Lendo a lista de sprites…</div></div></div>
			</div>
			<div class="sp-right">
				<div class="stage sp-stage"><div class="empty">Clique num desenho para ver aqui.</div></div>
				<div class="hint sp-info">&nbsp;</div>
			</div>
		</div>
		<div class="acts"><span class="hint sp-n"></span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button>
			<button class="ui-btn pri sp-use" disabled>Usar este desenho</button></div>`, 'wide');
	// quem usa cada View (pelo View do item_db, com as correções)
	const users = new Map();
	for (const id of allIds()) {
		const L = ItemVisual.lookOf(id);
		if (!L?.view || (robe ? L.part !== 'robe' : !String(L.part).startsWith('accessory'))) continue;
		if (!users.has(L.view)) users.set(L.view, []);
		users.get(L.view).push(id);
	}
	await ItemVisual.spriteIndex();
	if (!box.isConnected) return;
	const views = Object.keys(table).map(Number).filter(Boolean).sort((a, b) => a - b);
	const grid = box.querySelector('.sp-grid');
	let grp = 'all', pos = 'all', pick = 0;
	const fits = who => (grp === 'all' && pos === 'all') || who.some(id => {
		const u = usage(id);
		return (grp === 'all' || (grp === 'cos') === u.costume) && (pos === 'all' || u.pos.has(pos));
	});
	const paint = () => {
		const q = (box.querySelector('.sp-q').value || '').trim().toLowerCase();
		const out = [];
		const max = galMax();
		let total = 0;
		for (const v of views) {
			const who = users.get(v) || [];
			if (!fits(who)) continue;
			if (q && !(/^\d+$/.test(q) ? String(v).startsWith(q) : who.some(id => nameOf(id).toLowerCase().includes(q)) || uni(table[v]).toLowerCase().includes(q))) continue;
			total++;
			if (out.length < max) out.push([v, who]);
		}
		lazyGal.disconnect();
		grid.replaceChildren(...out.map(([v, who]) => {
			const c = document.createElement('div');
			c.className = 'cell' + (v === pick ? ' on' : '') + (String(v) === draft.w ? ' cur' : '');
			c.dataset.v = v;
			if (who[0]) {
				const ph = slotPlace(who[0]);
				c.append(ph);
				lazyGal.observe(ph);
			}
			const t = document.createElement('span');
			t.className = 't';
			t.innerHTML = `${esc(who[0] ? nameOf(who[0]) : uni(table[v]))}<small>View ${v}${who.length > 1 ? ` · ${who.length} itens` : ''}${String(v) === draft.w ? ' · atual' : ''}</small>`;
			c.append(t);
			return c;
		}));
		if (!out.length) grid.innerHTML = '<div class="ui-empty">Nenhum desenho com esse filtro.</div>';
		box.querySelector('.sp-n').textContent = total > out.length ? `Mostrando ${out.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} desenhos`
			: `${total.toLocaleString('pt-BR')} desenhos`;
	};
	bindGalLimit(box, 'sp-lim', () => paint());
	// prévia ao lado: o item aberto com o View escolhido, só na prévia (nada muda até "Usar este desenho")
	const galVisual = ItemVisual.attach(() => box.querySelector('.sp-stage'), { fail: t => toast(t, 'warn'), view: () => pick || undefined });
	dialogLeave = () => { galVisual.close(); lazyGal.disconnect(); };
	const preview = v => {
		pick = v;
		box.querySelectorAll('.sp-grid .cell').forEach(c => c.classList.toggle('on', Number(c.dataset.v) === v));
		const ok = galVisual.open(sel, true);   // o `view` do visualizador devolve o escolhido: trocar classe ou sexo mantém ele
		box.querySelector('.sp-stage .empty').hidden = ok;
		const who = users.get(v) || [];
		box.querySelector('.sp-info').textContent = `View ${v} · ${who.length ? `usado por ${who.slice(0, 3).map(nameOf).join(', ')}${who.length > 3 ? ` e mais ${who.length - 3}` : ''}` : 'nenhum item usa'}`;
		box.querySelector('.sp-use').disabled = String(v) === draft.w;
	};
	let t = 0;
	box.querySelector('.sp-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(paint, 150); });
	box.addEventListener('click', e => {
		if (e.target.closest('[data-a="no"]')) { closeDialog(); return; }
		const g = e.target.closest('.sp-grp button'), p = e.target.closest('.sp-pos button');
		if (g || p) {
			if (g) grp = g.dataset.g;
			if (p) pos = p.dataset.p;
			box.querySelectorAll('.sp-grp button').forEach(b => b.classList.toggle('on', b.dataset.g === grp));
			box.querySelectorAll('.sp-pos button').forEach(b => b.classList.toggle('on', b.dataset.p === pos));
			paint();
			return;
		}
		if (e.target.closest('.sp-use')) {
			if (!pick) return;
			closeDialog();
			draft.w = String(pick);
			paintFicha();
			showVisual();
			toast(`View ${pick} no rascunho: Salve para valer.`, 'ok');
			return;
		}
		const c = e.target.closest('.cell');
		if (c) preview(Number(c.dataset.v));
	});
	paint();
}

/** Seletor de cor da descrição: por cima do conteúdo, nomeado pelo uso, com a amostra no tooltip escuro e no claro. */
let colorCount = null;
function countColors() {
	if (colorCount) return colorCount;
	colorCount = new Map();
	for (const id of allIds()) {
		const d = DB.getItemInfo(id).identifiedDescriptionName;
		if (!d) continue;
		for (const m of String(d).matchAll(/\^([0-9a-fA-F]{6})/g)) {
			const k = m[1].toUpperCase();
			if (k !== '000000') colorCount.set(k, (colorCount.get(k) || 0) + 1);
		}
	}
	return colorCount;
}
function pickColor() {
	const ta = $('.ie-desc');
	const [a, b] = [ta.selectionStart, ta.selectionEnd];
	const count = countColors();
	const named = new Set(COLORS.map(c => c[0]));
	const more = [...count.entries()].filter(([k]) => !named.has(k)).sort((x, y) => y[1] - x[1]).slice(0, 12).map(([k]) => [k, 'Outra usada no jogo']);
	const row = ([k, label]) => `<button data-k="${k}" title="^${k}"><span class="sw"><span class="d" style="color:${ItemTooltip.tipColor(k, false)}">Aa</span><span class="l" style="color:${ItemTooltip.tipColor(k, true)}">Aa</span></span>
		<span class="c">${esc(label)}</span><span class="k">^${k}</span><span class="q">${(count.get(k) || 0).toLocaleString('pt-BR')}×</span></button>`;
	const box = dialog(`<h3>Cor do trecho selecionado</h3><div class="hint">${a === b ? 'Nada selecionado: a cor entra no cursor, com a volta ao normal depois.' : 'Pinta o trecho com ^RRGGBB…^000000.'} Amostra no tooltip escuro e no claro.</div>
		<input class="cl-q" data-ui-search placeholder="Buscar pelo uso ou pelo código">
		<div class="scroll"><div class="colors cl-list">${[...COLORS, ...more].map(row).join('')}</div></div>
		<div class="acts"><input class="ui-input cl-free" placeholder="Outra cor: RRGGBB" maxlength="7" style="width:140px"><button class="ui-btn sm cl-use">Usar</button><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button></div>`, 'sm');
	const apply = k => {
		closeDialog();
		paintRange(a, b, `^${k.toUpperCase()}`);
	};
	box.querySelector('.cl-q').addEventListener('input', e => {
		const q = e.target.value.trim().toLowerCase();
		box.querySelectorAll('.cl-list button').forEach(btn => (btn.hidden = !!q && !btn.textContent.toLowerCase().includes(q)));
	});
	box.addEventListener('click', e => {
		if (e.target.closest('[data-a="no"]')) { closeDialog(); return; }
		const k = e.target.closest('[data-k]')?.dataset.k;
		if (k) apply(k);
		if (e.target.closest('.cl-use')) {
			const v = box.querySelector('.cl-free').value.replace(/^[#^]/, '');
			if (/^[0-9a-fA-F]{6}$/.test(v)) apply(v);
			else toast('Cor no formato RRGGBB, ex.: 009900.', 'warn');
		}
	});
}
function paintRange(a, b, code) {
	const ta = $('.ie-desc');
	const mid = ta.value.slice(a, b).replace(/\^[0-9a-fA-F]{6}/g, '');
	const ins = code ? `${code}${mid}^000000` : mid;
	typeInto(ta, a, b, ins);
	ta.setSelectionRange(a, a + ins.length);
}
/**
 * Escreve no texto como se fosse digitado (#987): entra no Ctrl+Z do campo e dispara o `input` (rascunho e prévia).
 * O cursor fica logo depois do que entrou.
 */
function typeInto(ta, a, b, text) {
	ta.focus();
	ta.setSelectionRange(a, b);
	let ok = false;
	try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
	if (!ok) {   // sem execCommand: troca direto (sem desfazer) e avisa a janela
		ta.setRangeText(text, a, b, 'end');
		ta.dispatchEvent(new Event('input', { bubbles: true }));
	}
}
const TEMPLATES = {
	separator: '_______________________',
	refine: '^0000FFRefine Level +7^000000:\nBonus...',
	every: '^0000FFEvery 2 refine levels^000000:\nBonus +5.',
	level: '^0000FFFor every 10 Base Levels^000000:\nBonus +1.',
	set: 'When equipped with ^990099Nome do Item^000000:\nBonus do conjunto...',
	grade: '^CC3D3D[Grade Bonus]^000000\n[Grade D]: Bonus...\n[Grade C]: Bonus...\n[Grade B]: Bonus...\n[Grade A]: Bonus...',
	stats: '^0000CCType:^000000 Armor\n^0000CCDefense:^000000 0\n^0000CCRequired Level:^000000 1',
};
/** Bloco pronto no cursor, cada um na própria linha; o cursor vai para o fim dele. */
function insertBlock(kind) {
	const ta = $('.ie-desc');
	if (!ta || ta.disabled || !TEMPLATES[kind]) return;
	const a = ta.selectionStart, b = ta.selectionEnd;
	let text = TEMPLATES[kind];
	if (a && ta.value[a - 1] !== '\n') text = '\n' + text;
	if (b >= ta.value.length || ta.value[b] !== '\n') text += '\n';
	typeInto(ta, a, b, text);
}

/** Importar as correções do editor do launcher (overrides.json + imagens), uma por uma. */
async function importLauncher() {
	let data;
	try {
		const r = await fetch(launcherUrl('importar'), { cache: 'no-store' });
		data = await r.json();
		if (!r.ok) throw new Error(data.erro || r.status);
	} catch (error) {
		toast(`O launcher não respondeu: ${error.message || error}`, 'bad');
		return;
	}
	const list = (data.itens || []).filter(x => DB.getItemInfo(x.id) !== DB.getItemInfo(-1) || x.nome);
	const box = dialog(`<h3>Importar do editor do launcher</h3><p>${list.length} itens corrigidos no launcher (nome, descrição e imagens). Cada um vira uma correção do editor do jogo,
		com histórico; o que já estiver igual fica como está.</p><div class="ui-progress imp bar" style="--v:0%"></div><div class="hint imp-st">&nbsp;</div>
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button><button class="ui-btn pri imp-go">Importar ${list.length}</button></div>`, 'sm');
	box.addEventListener('click', async e => {
		if (e.target.closest('[data-a="no"]')) { closeDialog(); return; }
		if (!e.target.closest('.imp-go')) return;
		const go = box.querySelector('.imp-go');
		go.disabled = true;
		let ok = 0, fail = 0;
		for (let k = 0; k < list.length; k++) {
			const x = list[k];
			box.querySelector('.imp-st').textContent = `${k + 1}/${list.length}: ${nameOf(x.id)}`;
			box.querySelector('.imp').style.setProperty('--v', `${Math.round(((k + 1) / list.length) * 100)}%`);
			try {
				const parts = [];
				const cur = current(x.id);
				if (x.nome && x.nome !== cur.n) parts.push(`n=${ItemEditLive.pack(x.nome)}`);
				if (x.descricao && x.descricao !== cur.d) parts.push(`d=${ItemEditLive.pack(x.descricao)}`);
				if (x.icone && x.arte) {
					const icon = ItemImage.fit(await ItemImage.loadImage(ItemImage.fromB64(x.icone)), ItemImage.ICON);
					const art = ItemImage.fit(await ItemImage.loadImage(ItemImage.fromB64(x.arte)), ItemImage.ART);
					const act = await groundAct();
					const arquivos = { icone: ItemImage.b64(ItemImage.bmp24(icon, [255, 0, 255])), arte: ItemImage.b64(ItemImage.bmp24(art)) };
					if (act) Object.assign(arquivos, { spr: ItemImage.b64(ItemImage.sprFromIcon(icon)), act: ItemImage.b64(act) });
					const r = await fetch(launcherUrl('recurso'), { method: 'POST', body: JSON.stringify({ id: x.id, arquivos, originais: [{ nome: `${x.id}.icon.png`, dados: x.icone }, { nome: `${x.id}.png`, dados: x.arte }] }), headers: { 'content-type': 'text/plain' } });
					const res = await r.json();
					if (!r.ok) throw new Error(res.erro);
					parts.push(`i=${ItemEditLive.pack(res.recurso)}`);
				}
				if (parts.length) ItemEditLive.applyFicha(JSON.parse(await ItemEditLive.call(`set ${x.id} ${parts.join(' ')}`, 15000)));
				ok++;
			} catch (error) {
				fail++;
				console.warn('[itemedit] importar', x.id, error);
			}
		}
		box.querySelector('.imp-st').textContent = `Pronto: ${ok} importados${fail ? `, ${fail} com erro (veja o console)` : ''}.`;
		toast(`Importados ${ok} itens do launcher${fail ? ` (${fail} com erro)` : ''}.`, fail ? 'warn' : 'ok');
		paintList();
		if (sel) select(sel);
	});
}

// ---------------------------------------------------------------- imagens
function chooseFile() {
	return new Promise(resolve => {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'image/png,image/bmp,image/gif,image/jpeg,image/webp';
		input.addEventListener('change', () => resolve(input.files?.[0] || null), { once: true });
		input.click();
	});
}
async function fromPc(kind) {
	const file = await chooseFile();
	if (!file) return;
	try {
		const img = await ItemImage.loadImage(file);
		if (kind === 'card') {
			files = files || { originais: [] };
			files.card = cardCanvas(img);
			files.originais.push({ nome: `ilustracao-${file.name}`, dados: ItemImage.b64(new Uint8Array(await file.arrayBuffer())) });
			toast(`Ilustração pronta (${files.card.width}×${files.card.height}); Salve para valer.`, 'ok');
			paintFicha();
			return;
		}
		const size = kind === 'icon' ? ItemImage.ICON : ItemImage.ART;
		const canvas = ItemImage.fit(img, size, { magenta: /\.bmp$/i.test(file.name) });
		files = files || { originais: [] };
		files[kind] = canvas;
		files.originais.push({ nome: `${kind === 'icon' ? 'icone' : 'arte'}-${file.name}`, dados: ItemImage.b64(new Uint8Array(await file.arrayBuffer())) });
		const big = (img.naturalWidth !== size.w || img.naturalHeight !== size.h);
		toast(big ? `Ajustada para ${size.w}×${size.h} (era ${img.naturalWidth}×${img.naturalHeight}).` : 'Imagem pronta; Salve para valer.', big ? 'warn' : 'ok');
		paintFicha();
	} catch (error) {
		toast(error.message || String(error), 'bad');
	}
}
async function fromCard(id) {
	const name = DB.getItemInfo(id).illustResourcesName;
	const bytes = name && (await ItemImage.fetchBytes(`${DB.INTERFACE_PATH}cardbmp/${name}.bmp`));
	if (!bytes) { toast(`${nameOf(id)} não tem ilustração no jogo.`, 'warn'); return; }
	files = files || { originais: [] };
	files.card = cardCanvas(await ItemImage.loadImage(bytes));
	paintFicha();
}
function illuMenu(event) {
	const r = event.target.getBoundingClientRect();
	const orig = ItemEditLive.original(sel).illust || '';
	PopupMenu.open(r.left, r.bottom, [
		{ title: 'Ilustração da carta' },
		{ label: 'Do meu PC…', icon: '📁', action: () => fromPc('card') },
		{ label: 'De outra carta…', icon: '🔎', action: () => { prefs.picCat = 'card'; pickItem('Ilustração de outra carta', id => fromCard(id)); } },
		{ label: 'Usar a de outra carta sem enviar arquivo…', icon: '🔗', action: () => { prefs.picCat = 'card'; pickItem('Usar a ilustração de outra carta', id => { draft.a = DB.getItemInfo(id).illustResourcesName || ''; if (files) delete files.card; paintFicha(); }); } },
		'-',
		{ label: 'Desfazer a troca', icon: '↶', disabled: !files?.card, action: () => { delete files.card; if (!files.icon && !files.art && !files.card) files = null; paintFicha(); } },
		{ label: 'Voltar à do jogo', icon: '⟲', disabled: !sel || (draft.a === orig && !files?.card), action: () => { if (files) delete files.card; draft.a = orig; paintFicha(); } },
	]);
}
async function fromItem(kind, id) {
	const res = DB.getItemInfo(id).identifiedResourceName;
	const canvas = await canvasOf(`${DB.INTERFACE_PATH}${kind === 'icon' ? 'item' : 'collection'}/${res}.bmp`, kind === 'icon' ? ItemImage.ICON : ItemImage.ART, kind === 'icon');
	if (!canvas) { toast(`${nameOf(id)} não tem ${kind === 'icon' ? 'ícone' : 'arte'} no jogo.`, 'warn'); return; }
	files = files || { originais: [] };
	files[kind] = canvas;
	paintFicha();
}
function picMenu(kind, event) {
	const r = event.target.getBoundingClientRect();
	PopupMenu.open(r.left, r.bottom, [
		{ title: kind === 'icon' ? 'Ícone (24×24)' : 'Arte (75×100)' },
		{ label: 'Do meu PC…', icon: '📁', action: () => fromPc(kind) },
		{ label: 'De outro item…', icon: '🔎', action: () => pickItem(`${kind === 'icon' ? 'Ícone' : 'Arte'} de outro item`, id => fromItem(kind, id)) },
		'-',
		{ label: 'Desfazer a troca', icon: '↶', disabled: !files?.[kind], action: () => { delete files[kind]; if (!files.icon && !files.art && !files.card) files = null; paintFicha(); } },
		{ label: 'Voltar ao do jogo', icon: '⟲', disabled: !sel || draft.i === ItemEditLive.original(sel).res, action: () => { files = null; draft.i = ItemEditLive.original(sel).res; paintFicha(); } },
	]);
}

// ---------------------------------------------------------------- visual
/** Põe o View do rascunho na camada do ItemMeta só durante `fn` (prévia e provar antes de salvar). */
function withDraftView(fn) {
	const keep = ItemEditLive.edited(sel)?.w;
	const hasDraft = !!draft && !!saved && draft.w !== saved.w;
	if (hasDraft) ItemMeta.setLiveView(sel, draft.w === '' ? null : Number(draft.w));
	ItemVisual.forget(sel);
	try { return fn(); } finally {
		if (hasDraft) { ItemMeta.setLiveView(sel, keep === undefined ? null : keep); ItemVisual.forget(sel); }
	}
}
/** View do rascunho (só quando difere do salvo), para a prévia. */
const draftView = id => (id === sel && draft && saved && draft.w !== saved.w && draft.w !== '' ? Number(draft.w) : undefined);
/** Prévia automática (#984): abre sozinha quando o item tem o que mostrar e a aba Visual está na frente. */
let visualTimer = 0;
function showVisual(delay = 0) {
	clearTimeout(visualTimer);
	visualTimer = setTimeout(() => {
		const empty = $('.ie-stage .empty');
		if (!sel || prefs.tab !== 'visual' || !win.__active) return;
		const look = ItemVisual.lookOf(sel);
		if (!look) {
			visual?.close();
			if (empty) { empty.hidden = false; empty.textContent = 'Este item não aparece no personagem: não há desenho para mostrar.'; }
			paintTry();
			return;
		}
		// o View do rascunho entra pelo `view` do visualizador: trocar classe ou sexo não volta ao desenho do item (#984)
		if (!visual) visual = ItemVisual.attach(() => $('.ie-stage'), { fail: t => toast(t, 'warn'), view: draftView });
		const ok = visual.open(sel, true);
		if (empty) empty.hidden = !!ok;
		paintTry();
	}, delay);
}
/** "Provar no personagem" ⇄ "Tirar do personagem" (#984): veste no personagem do jogador, só no client, com o View do rascunho. */
function paintTry() {
	const b = $('.ie-vopen');
	if (!b) return;
	const look = sel ? ItemVisual.lookOf(sel) : null;
	const on = !!look && ItemVisual.isTrying(look.fx || 0);
	b.disabled = !look || !look.part && !look.fx;
	b.textContent = on ? 'Tirar do personagem' : 'Provar no personagem';
	b.classList.toggle('danger', on);
	b.classList.toggle('pri', !on);
}
function tryOnMe() {
	const look = ItemVisual.lookOf(sel);
	if (!look) return;
	if (ItemVisual.isTrying(look.fx || 0)) ItemVisual.untry();
	else {
		const err = withDraftView(() => ItemVisual.tryItem(sel));
		if (err) toast(err, 'warn');
		else toast('Vestido no seu personagem (só neste client). Afaste a janela para ver.', 'ok');
	}
	paintTry();
}

// ---------------------------------------------------------------- tamanho e divisórias
function applySize() {
	if (resizer) resizer.apply();   // tamanho guardado (WinResize) e as divisórias
	else applySplits();
}
function applySplits() {
	const box = $('#ItemEditorWindow');
	if (!box) return;
	const total = box.offsetWidth || SIZE.defW;
	const left = Math.max(SIZE.minLeft, Math.min(total - SIZE.minRight, prefs.left || 300));
	box.style.setProperty('--ie-left', `${left}px`);
	box.style.setProperty('--ie-vcol', `${Math.max(260, Math.min(560, prefs.vcol || 330))}px`);
	box.style.setProperty('--ie-tcol', `${Math.max(300, Math.min(1200, prefs.tcol || 380))}px`);
}
function dragWith(handle, start, move) {
	handle.addEventListener('pointerdown', event => {
		if (event.button !== 0) return;
		event.preventDefault();
		event.stopPropagation();
		const scale = win._host.getBoundingClientRect().width / win._host.offsetWidth || 1, sx = event.clientX, sy = event.clientY, s0 = start();
		try { handle.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
		$('#ItemEditorWindow').classList.add('resizing');
		handle.classList.add('drag');
		const onMove = ev => { move(s0, (ev.clientX - sx) / scale, (ev.clientY - sy) / scale); applySize(); };
		const up = () => {
			handle.removeEventListener('pointermove', onMove);
			handle.removeEventListener('pointerup', up);
			handle.removeEventListener('pointercancel', up);
			$('#ItemEditorWindow').classList.remove('resizing');
			handle.classList.remove('drag');
			prefs.save?.();
		};
		handle.addEventListener('pointermove', onMove);
		handle.addEventListener('pointerup', up);
		handle.addEventListener('pointercancel', up);
	});
}
let resizer = null;
function initResize() {
	// bordas e cantos: o componente padrão do tema (#993)
	resizer = WinResize.attach(win, { box: () => $('#ItemEditorWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH }, onResize: () => applySplits() });
	const split = $('.ie-split');
	dragWith(split, () => $('.side').offsetWidth, (l0, x) => { prefs.left = Math.round(l0 + x); });
	split.addEventListener('dblclick', () => { prefs.left = 300; prefs.save?.(); applySize(); });
	$$('.isplit').forEach(h => {
		const key = h.dataset.for;
		// Visual: a coluna fixa fica à esquerda (arrastar para a direita alarga); Texto: à direita (arrastar para a esquerda alarga)
		const sign = key === 'vcol' ? 1 : -1;
		dragWith(h, () => prefs[key] || (key === 'vcol' ? 330 : 380), (v0, x) => { prefs[key] = Math.round(v0 + sign * x); });
	});
}

// ---------------------------------------------------------------- abrir, fechar, Esc
win.setTransport = fn => {
	ItemEditLive.setTransport(fn);
	ItemEditLive.sync();
};
win.serverEvent = text => ItemEditLive.serverEvent(text);
/** MapEngine, a cada mapa pronto: as correções do servidor (só a 1ª vez vai ao servidor) e a janela volta se estava aberta. */
win.mapReady = function () {
	ItemEditLive.sync();
	if (this.keepOpen && !this.__active && ItemEditLive.isGM()) {
		this.append();
		applySize();
	}
};
win.open = function (id, tab) {
	if (!ItemEditLive.isGM()) {
		NotifyCenter.aviso({ title: 'Editor de itens', text: 'Só GM 99 usa o editor de itens.' });
		return;
	}
	this.keepOpen = true;
	if (!this.__active) this.append();
	else this.focus?.();
	applySize();
	paintList();
	loadVersions();
	if (id) select(id, tab);
	else paintFicha();
};
win.close = function () {
	this.keepOpen = false;
	visual?.close();
	if (this.__active) this.remove();
};
win.toggle = function () {
	if (this.__active) this.close();
	else this.open();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (closeDialog()) return false;
	this.close();
	return false;
};
win.onAppend = function () {
	applySize();
	setTab(prefs.tab || 'visual');
	paintList();
	paintFicha();
};
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - SIZE.defW) / 2)}px`;
	this._host.style.top = '40px';
	this.draggable('.ie-title');
	const root = this.getRoot();
	$('.ie-close').addEventListener('click', () => this.close());
	$('.ie-help').addEventListener('click', () => dialog(`<h3>Editor de itens</h3>
		<p>Corrige nome, descrição, ícone, arte e o desenho no personagem (View) <b>sem reiniciar</b> o servidor nem o client. Vale para todos os
		jogadores na hora. Nenhum arquivo do jogo é editado: as correções ficam no banco do servidor e as imagens novas são gravadas pelo launcher com
		um nome novo a cada versão.</p><p>Cada salvamento guarda a versão anterior (Desfazer, Histórico). Voltar ao original apaga a correção.</p>
		<p>Clique direito em qualquer item (Mochila, Kafra, Equipamento, Carrinho, Mercado, Caixas) → "Editar no editor de itens".</p>
		<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`, 'sm').addEventListener('click', e => { if (e.target.closest('[data-a]')) closeDialog(); }));
	$('.ie-tabs').addEventListener('click', e => {
		const b = e.target.closest('button[data-p]');
		if (b) setTab(b.dataset.p);
	});
	$('.ie-cat').value = prefs.cat || '';
	$('.ie-sort').value = prefs.sort || 'id';
	$('.ie-cat').addEventListener('change', e => { prefs.cat = e.target.value; prefs.save?.(); shown = 0; paintList(); });
	$('.ie-sort').addEventListener('change', e => {
		prefs.sort = e.target.value;
		prefs.save?.();
		shown = 0;
		if (prefs.sort === 'recent') loadVersions();
		paintList();
	});
	$('.ie-limit').value = String(prefs.limit ?? 300);
	$('.ie-limit').addEventListener('change', e => {
		prefs.limit = Number(e.target.value) || 0;
		prefs.save?.();
		shown = 0;
		paintList();
	});
	$('.ie-lview').addEventListener('click', e => {
		const b = e.target.closest('button[data-v]');
		if (!b) return;
		prefs.view = b.dataset.v;
		prefs.save?.();
		paintList();
	});
	$('.ie-chips').addEventListener('click', e => {
		const b = e.target.closest('[data-c]');
		if (!b) return;
		prefs.chip = b.dataset.c;
		prefs.save?.();
		shown = 0;
		paintList();
	});
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches('.ie-q')) {
			clearTimeout(qTimer);
			qTimer = setTimeout(() => { shown = 0; paintList(); }, 150);
		} else if (t.matches('.ie-name') && draft) {
			draft.n = t.value;
			$('.ie-hname').textContent = draft.n || nameOf(sel);
			if (ficha) $('.ie-srvname').textContent = `Nome no servidor: ${ficha.nome}${ficha.nome === draft.n ? ' (igual)' : ''}`;
			paintTip();
			paintFoot();
		} else if (t.matches('.ie-desc') && draft) {
			draft.d = t.value;
			$('.ie-dcount').textContent = `${draft.d.split('\n').length} linhas`;
			paintTip();
			paintFoot();
		} else if (t.matches('.ie-view') && draft) {
			draft.w = t.value.replace(/\D/g, '').slice(0, 5);
			paintFoot();
			showVisual(400);   // a prévia acompanha o View digitado
		} else if (t.matches('.ie-cls') && draft) {
			draft.c = t.value.replace(/\D/g, '').slice(0, 5);
			paintFoot();
		}
	});
	$('.ie-list').addEventListener('click', e => {
		if (e.target.closest('.ie-more')) { shown = (shown || pageSize()) + pageSize(); paintList(); return; }
		const li = e.target.closest('.ui-li[data-id]');
		if (li) select(li.dataset.id);
	});
	$('.ie-micon').addEventListener('click', e => picMenu('icon', e));
	$('.ie-mart').addEventListener('click', e => picMenu('art', e));
	$('.ie-millu').addEventListener('click', e => illuMenu(e));
	$('.ie-mboth').addEventListener('click', () => pickItem('Usar o ícone, a arte e o sprite no chão de outro item', id => {
		files = null;
		draft.i = DB.getItemInfo(id).identifiedResourceName;
		paintFicha();
		toast(`Vai usar as imagens de ${nameOf(id)} ao Salvar.`, 'ok');
	}));
	$('.ie-gal').addEventListener('click', () => pickSprite());
	$('.ie-vopen').addEventListener('click', () => tryOnMe());
	// botões de ferramenta não tiram o foco do texto (o cursor fica onde estava, #987)
	$('.ie-tools').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
	$('.ie-tools').addEventListener('click', e => {
		const kind = e.target.closest('[data-ins]')?.dataset.ins;
		if (kind) insertBlock(kind);
	});
	$('.ie-color').addEventListener('click', () => pickColor());
	// tema da prévia do tooltip (#982): guardado na janela
	$('.ie-tiptheme').value = prefs.tipTheme || 'game';
	$('.ie-tiptheme').addEventListener('change', e => {
		prefs.tipTheme = e.target.value;
		prefs.save?.();
		paintTip();
	});
	UiTheme.on?.(() => paintTip());
	$('.ie-tipctl').addEventListener('input', () => paintTip());
	$('.ie-tipctl').addEventListener('change', () => paintTip());   // "Como no jogo" acompanha a troca de tema e da opção dos tooltips
	$('.ie-nocolor').addEventListener('click', () => {
		const ta = $('.ie-desc');
		paintRange(ta.selectionStart, ta.selectionEnd, '');
	});
	$('.ie-pack').addEventListener('click', () => ItemPack.open(win, sel, { dialog, closeDialog, toast }));
	$('.ie-import').addEventListener('click', () => importLauncher());
	$('.ie-save').addEventListener('click', () => save());
	$('.ie-discard').addEventListener('click', () => { files = null; draft = { ...saved }; paintFicha(); });
	$('.ie-undo').addEventListener('click', () => serverStep('undo', 'Voltou à versão anterior.'));
	$('.ie-reset').addEventListener('click', e => {
		const b = e.currentTarget;
		if (!b.classList.contains('armed')) {
			b.classList.add('armed');
			setTimeout(() => b.classList.remove('armed'), 3000);
			toast('Clique de novo para voltar ao original do jogo.', 'warn');
			return;
		}
		b.classList.remove('armed');
		serverStep('reset', 'O item voltou ao original do jogo.');
	});
	$('.ie-hist').addEventListener('click', e => {
		const del = e.target.closest('[data-del]');
		if (del && !del.disabled) {   // #983: excluir versão (2 cliques); a do original não tem o botão ligado
			if (!del.classList.contains('armed')) {
				del.classList.add('armed');
				setTimeout(() => del.classList.remove('armed'), 3000);
				toast('Clique de novo para excluir esta versão.', 'warn');
				return;
			}
			ItemEditLive.call(`histdel ${sel} ${del.dataset.del}`).then(body => {
				ficha = JSON.parse(body);   // o item não muda: o rascunho continua
				$('.ie-hcount').textContent = String(ficha.h || 0);
				paintFoot();
				loadHist();
				toast('Versão excluída do histórico.', 'ok');
			}).catch(error => toast(error.message || String(error), 'bad'));
			return;
		}
		const hid = e.target.closest('[data-hid]')?.dataset.hid;
		if (hid) serverStepWith(`restore ${sel} ${hid}`, 'Voltou à versão escolhida.');
	});
	$('.ie-dlg').addEventListener('click', e => { if (e.target === e.currentTarget) closeDialog(); });
	// setas e letras no campo não andam com o personagem nem disparam atalho
	root.addEventListener('keydown', e => { if (e.key !== 'Escape' && e.target.matches?.('input, textarea')) e.stopPropagation(); });
	initResize();
	applySize();
};
async function serverStepWith(line, okText) {
	if (busy || !sel) return;
	busy = true;
	paintFoot();
	try {
		ficha = JSON.parse(await ItemEditLive.call(line, 15000));
		ItemEditLive.applyFicha(ficha);
		files = null;
		saved = current(sel);
		draft = { ...saved };
		toast(okText, 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	} finally {
		busy = false;
		paintFicha();
		paintList();
		showVisual(100);
		if (prefs.tab === 'hist') loadHist();
	}
}

// Outro GM (ou o login) mudou itens: a lista e a ficha aberta acompanham (sem perder o rascunho)
ItemEditLive.onChange(changed => {
	forgetRows(changed);
	if (!win.__active) return;
	if (prefs.sort === 'recent') loadVersions();
	if (sel && changed.includes(sel) && !dirty()) {
		saved = current(sel);
		draft = { ...saved };
		paintFicha();
	}
	paintList();
});

// ---------------------------------------------------------------- clique direito em qualquer item (#933)
/** Entradas do menu de item para o GM ([] para os outros). Mochila, Kafra, Equipamento e Carrinho (ItemMenu) e toda janela com ItemSlot. */
export function menuEntries(item) {
	const id = Number(item?.ITID ?? item) || 0;
	if (!id || !ItemEditLive.isGM()) return [];
	return ['-', {
		label: 'Editar no editor de itens', icon: '✎',
		submenu: [
			{ label: 'Visual', icon: '👒', action: () => win.open(id, 'visual') },
			{ label: 'Texto', icon: '✍', action: () => win.open(id, 'texto') },
			{ label: 'Histórico', icon: '🕘', action: () => win.open(id, 'hist') },
		],
	}, { label: 'Baixar pacote…', icon: '⤓', action: () => { win.open(id); ItemPack.open(win, id, { dialog, closeDialog, toast }); } }];
}

// ---------------------------------------------------------------- atalho (HotkeyHub) e cartão no Esc (#933)
Hotkeys.register({
	id: 'itemedit.open', label: 'Abrir o Editor de itens (só GM)', module: 'Editor de itens', group: 'itens', default: null,
	when: () => ItemEditLive.isGM(),
	run: () => { win.toggle(); return true; },
});
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'itemedit', c: 'item', l: 'Editor de itens', i: 'hammer', kw: 'editor item icone arte descricao nome view sprite gm', note: 'Só GM', run: () => win.open() }
	: null));

globalThis.__itemEditor = { open: (id, tab) => win.open(id, tab), menuEntries };
export default UIManager.addComponent(win);
