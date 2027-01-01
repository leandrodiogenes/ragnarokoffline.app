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
 * - Desenho próprio de chapéu e capa (#941): `EnviarSprite` (escolher, conferir, prévia, variar a cor); o rascunho guarda o desenho em
 *   `files.sprite` e o Salvar manda ao launcher e ao servidor (`sp=`), que dá o View (a partir de 9123).
 * - Caixas (#943): `CaixasPane`, em que caixas o item está, pelas mesmas listas do Esc → Caixas (vale na hora, fora do rascunho).
 * - Onde cai (#942): `OndeCaiPane`, os drops de monstro ao vivo; o rascunho guarda as edições em `draft.dr`.
 * - Ponte de rascunhos (#1084): `PonteRascunho` cria aqui o rascunho que outro programa mandou ao launcher; começa no primeiro mapa.
 * - Sprite Studio (#1300, #1301): `StudioPack` envia o item ao Studio (botão da ficha e menu do item); o desenho que volta para um item
 *   que já existe entra por `offer` no rascunho da ficha, como o "Usar este desenho", e só vale depois do Salvar.
 * - Montar carta (#1697): `CartaMonta` põe moldura, nome e selo do elemento numa arte colada; entra no rascunho como ilustração.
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
import { frontmostComponent } from 'Plugins/Ragnarok/EscapeRouter.mjs';
import NovoItem from './NovoItem.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import ItemPack from './ItemPack.js';
import ItemUpload, { cardCanvas, groundAct, launcherUrl, whiteArt } from './ItemUpload.js';
import EnviarSprite from './EnviarSprite.js';
import DescModels from './DescModels.js';
import BonusPane from './BonusPane.js';
import DadosPane from './DadosPane.js';
import EfeitosPane from './EfeitosPane.js';
import ComboPane from './ComboPane.js';
import OndeCaiPane from './OndeCaiPane.js';
import CaixasPane from './CaixasPane.js';
import ColarImagem from './ColarImagem.js';
import CartaMonta from './CartaMonta.js';
import DropRate from './DropRate.js';
import ConferirPane from './ConferirPane.js';
import PonteRascunho from './PonteRascunho.js';
import StudioPack from './StudioPack.js';
import SpritePreview from 'UI/Components/SpriteKit/SpritePreview.js';
import FxRecipes from './FxRecipes.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import SkillTreeView from 'DB/Skills/SkillTreeView.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import TOKENS from 'UI/Components/UiTheme/UiTokens.css?raw';
import TextFind from 'UI/Components/UiTheme/TextFind.js';
import DocTabs from 'UI/Components/UiTheme/DocTabs.js';
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';

const prefs = Preferences.get('ItemEditorWindow', { w: 0, h: 0, left: 300, vcol: 330, tcol: 380, tab: 'visual', chip: 'all', tipTheme: 'game', view: 'cards', limit: 300, cat: '', sort: 'id', galLimit: 300, picCat: '' }, 1.0);
const SIZE = { minW: 900, minH: 560, defW: 1180, defH: 720, minLeft: 220, minRight: 520 };
const MAX_LIST = 300;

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
.chips .n[data-n="sus"],.chips .n[data-n="lint"]{display:inline-block;min-width:3.2ch;text-align:left}
.list{flex:1;min-height:0;overflow:auto}
.list .ie-sent{padding:8px;text-align:center;flex:none}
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
/* abas dos itens abertos (#1012): DocTabs do kit (.ui-doctabs) */
/* Ctrl+F na descrição (#1013): TextFind do kit; aqui só a altura mínima do campo */
.dwrap{min-height:200px}
.head{display:flex;align-items:center;gap:10px;padding:var(--ui-pad);border-bottom:1px solid var(--ui-line);min-height:58px}
.head .who{flex:1;min-width:0}
.head h3{margin:0;font-size:calc(var(--ui-fs) + 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.head .sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tabs{padding:6px var(--ui-pad) 0;container-type:inline-size}
/* janela estreita: as oito abas continuam todas à vista (a faixa do kit corta o que passa) */
@container (max-width:690px){.ie-tabs>button{padding-left:5px;padding-right:5px;gap:3px}.ie-tabs>button .c{padding:0 3px}}
.panes{flex:1;min-height:0;position:relative}
.pane{position:absolute;inset:0;display:flex;gap:0;padding:var(--ui-pad);overflow:hidden}
.pane[hidden]{display:none}
.col{display:flex;flex-direction:column;gap:var(--ui-gap);min-width:0;min-height:0;overflow:auto}
.col.fixed{flex:none}
.col.grow{flex:1}
.isplit{width:9px;flex:none;cursor:col-resize;touch-action:none;border-radius:min(4px, var(--ui-r-max, 99px));position:relative}
.isplit:hover,.isplit.drag{background:var(--ui-ac-soft)}
.pics{display:flex;gap:14px;align-items:flex-end}
.pics.two{justify-content:center;gap:28px;padding:10px 0}
.pic{display:flex;flex-direction:column;align-items:center;gap:4px}
.pic .box{overflow:hidden;display:flex;align-items:center;justify-content:center;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-slot-bg)}
.pic .box.icon{width:48px;height:48px}
.pic .box.icon img{width:24px;height:24px;transform:scale(2);image-rendering:pixelated}
.pic .box.art,.pic .box.illu{width:75px;height:100px}
.pic .box img{max-width:100%;max-height:100%;object-fit:contain}
.pic .lbl{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.pic .box.pending{border-color:var(--ui-warn)}
.pic .box.drop{border-color:var(--ui-ac);box-shadow:0 0 0 2px var(--ui-ac-soft)}
.acts{display:flex;flex-direction:column;gap:6px}
.res{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);word-break:break-all;min-height:2.8em}
.row{display:flex;gap:6px;align-items:center}
.row .ui-input{flex:1;min-width:0}
.ie-cillu[hidden],.ie-cvis[hidden]{display:none}
.ie-vnote{min-height:2.8em}
.ie-cvis .row .ui-select{flex:1;min-width:0}
.ie-cnote{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ie-cnote.w{color:var(--ui-warn)}
.num{width:90px;flex:none}
.stage{flex:1;min-height:300px;position:relative;isolation:isolate;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel);overflow:hidden}
.stage .empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--ui-tx-3);padding:20px;text-align:center}
.stage .empty[hidden]{display:none}
/* prévia embutida (#984): não é diálogo, então sem Fechar e sem o fundo escurecido */
.ie-stage .sv-close{display:none}
.ie-stage .sv{background:none}
.tool{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.tool .grow{flex:1}
.tool .vsep{width:1px;height:18px;background:var(--ui-line-2);margin:0 2px}
.tool .ie-fam.on{background:var(--ui-ac-soft);border-color:var(--ui-ac-line);color:var(--ui-ac)}
/* diálogo do modelo da descrição (#1003) */
.md-f{display:flex;flex-direction:column;gap:6px}
.md-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.md-row>label{min-width:110px;color:var(--ui-tx-2)}
.md-row input[type=number]{width:80px}
.md-row input.md-txt{flex:1;min-width:180px}
.ui-seg.md-stats{display:grid;grid-template-columns:repeat(6,auto)}
.md-chips{display:flex;flex-wrap:wrap;gap:4px;align-items:center;min-height:26px}
.md-chips .ph{color:var(--ui-tx-3)}
.md-chips .ui-chip .x{cursor:pointer;margin-left:4px;color:var(--ui-tx-3)}
/* escolhedor de peças da descrição (#1004) */
.pp-wrap{flex:1;min-height:0;display:grid;grid-template-columns:170px 1fr;gap:8px}
.pp-wrap .ui-tabs.vert{overflow:auto}
.pp-side{min-height:0;display:flex;flex-direction:column;gap:6px}
.pp-side .pp-sq{flex:none;width:100%;box-sizing:border-box}
.pp-side .ui-tabs.vert{flex:1;min-height:0}
.pp-tabs [hidden]{display:none}
.pp-list{overflow:auto;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.pp-row{display:flex;align-items:center;gap:8px;padding:3px 8px;cursor:pointer;min-height:30px}
.pp-row:hover{background:var(--ui-tile-h)}
.pp-row.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.pp-row .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pp-row .tg{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap}
.pp-row .wr{color:var(--ui-warn);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap}
.pp-row .id{color:var(--ui-tx-3);font-variant-numeric:tabular-nums;font-size:calc(var(--ui-fs) - 2px);min-width:56px;text-align:right}
.pp-row .ph{width:24px;height:24px;flex:none}
.pp-row img.sk{width:24px;height:24px;flex:none;image-rendering:pixelated}
.pp-row.pp-h{cursor:default;min-height:24px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-weight:600;background:none;box-shadow:none;border-top:1px solid var(--ui-line)}
.pp-row.pp-h:first-child{border-top:0}
.pp-tabs .grp{padding:8px 8px 2px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-weight:600}
.pp-sel{display:flex;gap:8px;align-items:center;min-height:30px}
.pp-sel>label{color:var(--ui-tx-2);flex:none}
.md-snip{margin:0;padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 2px)/1.5 var(--ui-mono);white-space:pre-wrap;word-break:break-word;min-height:58px;max-height:120px;overflow:auto}
.md-rend{padding:6px 8px;border-radius:var(--ui-r-sm);background:var(--ui-menu-bg);color:var(--ui-info);border:1px solid var(--ui-line-2);line-height:1.45;min-height:44px;max-height:140px;overflow:auto;white-space:pre-wrap}
.ie-vopen{min-width:170px;justify-content:center}
textarea.desc{flex:1;min-height:200px;resize:none;font-family:var(--ui-mono);font-size:calc(var(--ui-fs) - 1px);line-height:1.4;white-space:pre-wrap}
/* coluna da prévia: a largura do tooltip (1 ou 2 partes, #994); o texto fica com pelo menos 320 px */
.tcol{width:min(calc(100% - 320px), var(--ie-tfit, 380px));margin-left:var(--ui-gap)}
/* abas da coluna da direita (#1007, #1008): as três do mesmo tamanho, trocar não mexe em nada */
.ie-rtabs .c{display:inline-block;min-width:2ch;text-align:center;font-variant-numeric:tabular-nums}
.ie-rtabs .c.bad{color:var(--ui-warn)}
.ie-rp{flex:1;min-height:0;display:flex;flex-direction:column;gap:var(--ui-gap)}
.ie-rp[hidden]{display:none}
.ex-wrap{flex:1;min-height:0;display:grid;grid-template-columns:104px 1fr;gap:8px}
.ex-wrap .ui-tabs.vert{overflow:auto}
.ex-list,.ie-lint{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px}
.mdl{border:1px solid var(--ui-line);border-radius:var(--ui-r-md);padding:8px;display:flex;flex-direction:column;gap:6px;background:var(--ui-tile)}
.mdl .mh{display:flex;align-items:baseline;gap:8px}.mdl .mh b{flex:1}
.mdl .mh small,.mdl .why{color:var(--ui-tx-3)}
.exi{border-radius:var(--ui-r-sm);background:var(--ui-menu-bg);color:var(--ui-info);border:1px solid var(--ui-line-2);padding:6px 8px;line-height:1.4;white-space:pre-wrap;word-break:break-word}
.exi .eh{display:flex;gap:6px;align-items:center;margin-bottom:3px;color:var(--ui-tx-3);white-space:normal}
.exi .eh b{color:var(--ui-gold);font-weight:600}.exi .eh .xid{white-space:nowrap;font-variant-numeric:tabular-nums}
.exi .eh .grow,.mdl .acts .grow{flex:1}
.mdl .acts{display:flex;gap:6px}
.lint .li{border-radius:var(--ui-r-sm);border:1px solid var(--ui-line);border-left:3px solid var(--ui-warn);padding:6px 8px;background:var(--ui-tile);display:grid;grid-template-columns:1fr auto;gap:2px 8px}
.lint .li.info{border-left-color:var(--ui-info)}
.lint .li code{grid-column:1/3;font:calc(var(--ui-fs) - 2px) var(--ui-mono);color:var(--ui-tx-3);white-space:pre-wrap;word-break:break-all}
.lint .li .b{grid-row:1;grid-column:2;display:flex;gap:4px;align-items:flex-start}
.lint .okmsg{color:var(--ui-ok);padding:20px 0;text-align:center}
.tiphead{display:flex;align-items:center;gap:6px}
.tiphead .ui-sec{padding:0}
.tiphead .grow{flex:1}
.ie-tipctl{flex-wrap:wrap;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.ie-tipctl label{display:flex;align-items:center;gap:4px}
.ie-pref{width:56px}
.tipwrap{flex:1;min-height:0;overflow:auto;border:1px dashed var(--ui-line);border-radius:var(--ui-r-md);padding:8px;background:var(--ui-well)}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.ie-hhint{flex:1;min-width:0}
.ie-clean{flex:none}
.stage.drop{box-shadow:inset 0 0 0 2px var(--ui-ac)}
.hist{flex:1;min-height:0}
.hist td{vertical-align:top}
.hist .nw{white-space:nowrap}
.ie-hsel .ie-hn,.ie-hsel .ie-hd{display:inline-block;min-width:2ch;color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.hist .f{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.foot .st{flex:1;min-width:120px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.foot .ui-btn{min-width:100px}
.foot .ie-life{min-width:170px}
.foot .ie-reset{min-width:150px}
.foot .ie-save{min-width:130px}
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
.colors .sw{display:inline-flex;gap:0;border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));overflow:hidden;flex:none}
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

// blocos de tema dos tokens aqui dentro: o trecho com o tema do tooltip (tipLook, #1008) põe data-ui-theme num elemento da janela,
// e o seletor do <head> não entra no shadow root
const THEMES = String(TOKENS).slice(Math.max(0, String(TOKENS).indexOf('[data-ui-theme="dark"]')));
const win = new GUIComponent('ItemEditorWindow', CSS + BonusPane.CSS + DadosPane.CSS + EfeitosPane.CSS + ComboPane.CSS + OndeCaiPane.CSS + CaixasPane.CSS + ColarImagem.CSS + CartaMonta.CSS + ConferirPane.CSS + FxRecipes.CSS + NovoItem.CSS + EnviarSprite.CSS + ItemVisual.css + THEMES);
win.render = () => `<div id="ItemEditorWindow" class="ui-win ui-scope">
<div class="ie-title ui-win-title"><span class="ui-title-text">Editor de itens<small>só GM · muda na hora, sem reiniciar</small></span>
	<span class="ui-seg ie-mode" title="Itens: a ficha de cada item. Combos: os conjuntos de itens. Conferir: ícones que não batem com o desenho, em lote"><button data-m="itens">Itens</button><button data-m="combos">Combos</button><button data-m="conferir">Conferir</button></span>
	<button class="ui-titlebtn ie-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x ie-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="side">
		<div class="flt">
			<input class="ie-q" data-ui-search placeholder="Nome ou ID">
			<div class="chips ie-chips">
				<button class="ui-chip" data-c="all">Todos</button><button class="ui-chip" data-c="ed">Corrigidos <span class="n" data-n="ed">0</span></button>
				<button class="ui-chip" data-c="novo" title="Itens criados no editor e rascunhos (#940)">Criados <span class="n" data-n="novo">0</span></button>
				<button class="ui-chip" data-c="noicon" title="Sem recurso de ícone no client">Sem ícone <span class="n" data-n="noicon">0</span></button>
				<button class="ui-chip" data-c="nodesc">Sem descrição <span class="n" data-n="nodesc">0</span></button>
				<button class="ui-chip" data-c="sus" title="Chapéu ou capa com ícone que não bate com o desenho (modo Conferir, #939)">Ícone suspeito <span class="n" data-n="sus">…</span></button>
				<button class="ui-chip" data-c="lint" title="Descrição com aviso da conferência de padrão (#1007)">Fora do padrão <span class="n" data-n="lint">…</span></button></div>
			<div class="vrow"><span class="hint ie-total">&nbsp;</span><span class="grow"></span>
				<span class="ui-select" title="Tipo do item (as abas da Mochila e da Kafra)"><select class="ie-cat"><option value="">Todos os tipos</option>
					${CATEGORIES.map(c => `<option value="${c.id}">${c.label}</option>`).join('')}</select></span>
				<span class="ui-select" title="Ordem da lista"><select class="ie-sort"><option value="id">Por ID</option><option value="name">Por nome</option>
					<option value="recent">Corrigidos por último</option></select></span>
				<span class="ui-select" title="Quantos itens mostrar de cada vez (Tudo: a lista inteira, que vai chegando ao rolar)"><select class="ie-limit">
					<option value="100">100</option><option value="300">300</option><option value="1000">1.000</option><option value="0">Tudo</option></select></span>
				<span class="ui-seg ie-lview"><button data-v="cards" title="Cartões com tipo, posição, View e o começo da descrição">Cartões</button><button data-v="list" title="Uma linha por item">Lista</button></span></div>
		</div>
		<div class="list ie-list ui-list"></div>
		<div class="tail"><button class="ui-btn sm pri ie-new" title="Cria um item: copiando um que existe ou do zero. Começa como rascunho; nada vai para o jogo até Criar item…">+ Novo item…</button><button class="ui-btn sm ie-import" title="Traz as correções feitas no editor do launcher (overrides.json e imagens)">Importar do launcher…</button></div>
	</div>
	<div class="vsplit ie-split" title="Arraste para mudar a largura (clique duplo volta)"></div>
	<div class="main">
		<div class="ie-open" title="Itens abertos: clique troca; botão do meio ou Ctrl+W fecha; Ctrl+Tab passa; arraste ou role a roda para ver as outras"></div>
		<div class="head"><span class="ie-hicon"></span><div class="who"><h3 class="ie-hname">Escolha um item na lista</h3><div class="sub ie-hsub">&nbsp;</div></div>
			<button class="ui-btn ie-give" disabled title="Põe um deste item na sua mochila">Pegar um</button>
			<button class="ui-btn ie-pack" disabled title="Sprite, act, paleta, ícone, arte e folhas num .zip">Baixar pacote…</button>
			<button class="ui-btn ie-studio" disabled title="Escolha um item.">Enviar para o Studio</button></div>
		<div class="tabs"><div class="ui-tabs ie-tabs"><button data-p="dados">Dados</button><button data-p="visual">Visual</button><button data-p="texto">Texto</button><button data-p="bonus">Bônus</button><button data-p="efeitos">Efeitos <span class="c ie-fxn">0</span></button><button data-p="combos">Combos <span class="c ie-cbn">0</span></button><button data-p="drops">Onde cai <span class="c ie-drn">0</span></button><button data-p="caixas">Caixas</button><button data-p="hist">Histórico <span class="c ie-hcount">0</span></button></div></div>
		<div class="panes">
			${DadosPane.HTML}
			<div class="pane" data-p="visual">
				<div class="col fixed ie-vcol" style="width:var(--ie-vcol,330px)">
					<div class="ui-card"><h3 class="ui-sec">Ícone e arte</h3><div class="ui-card-body">
						<div class="pics">
							<div class="pic"><div class="box icon ie-icon"></div><span class="lbl">ícone 24×24</span></div>
							<div class="pic"><div class="box art ie-art"></div><span class="lbl">arte 75×100</span></div>
							<div class="acts"><button class="ui-btn sm ie-micon">Trocar o ícone ▾</button><button class="ui-btn sm ie-mart">Trocar a arte ▾</button>
								<button class="ui-btn sm ghost ie-mboth" title="Usa o ícone, a arte e o sprite no chão de outro item (sem enviar arquivo)">Usar os de outro item…</button>
								<button class="ui-btn sm ghost ie-paste" title="Imagem copiada no navegador (botão direito → Copiar imagem). Nesta aba, Ctrl+V faz o mesmo">Colar imagem…</button></div>
						</div>
						<div class="res ie-res">&nbsp;</div></div></div>
					<div class="ui-card ie-cillu" hidden><h3 class="ui-sec">Ilustração da carta</h3><div class="ui-card-body">
						<div class="pics">
							<div class="pic"><div class="box illu ie-illu"></div><span class="lbl">ilustração</span></div>
							<div class="acts"><button class="ui-btn sm ie-mcard" title="Moldura, nome e selo do elemento numa arte sua, sem Photoshop">Montar carta…</button><button class="ui-btn sm ie-millu" title="Só para cartas">Trocar a ilustração ▾</button></div>
						</div>
						<div class="res ie-illres">&nbsp;</div></div></div>
					<div class="ui-card ie-cvis"><h3 class="ui-sec">Visual no personagem</h3><div class="ui-card-body">
						<div class="row"><span>View</span><input class="ui-input num ie-view" inputmode="numeric" title="Número do desenho de chapéu ou capa (o mesmo do item_db)">
							<button class="ui-btn sm ie-gal" title="Desenhos de chapéu e capa que já existem (do jogo e seus)">Escolher sprite…</button></div>
						<div class="row"><button class="ui-btn sm ie-send" title="Um desenho seu: .spr e .act, .zip ou pasta de pacote (também arrastando até a prévia). O do jogo não é tocado">Enviar sprite…</button>
							<button class="ui-btn sm ie-vary" title="Muda matiz, saturação e brilho do desenho atual e salva como desenho novo">Variar a cor…</button></div>
						<div class="row"><span>Camada</span><span class="ui-select"><select class="ie-cam" disabled><option value="a">Automática (como as capas do jogo)</option><option value="f">Sempre na frente do personagem</option><option value="t">Sempre atrás do personagem</option></select></span></div>
						<div class="row"><span>ClassNum</span><input class="ui-input num ie-cls" inputmode="numeric" title="Cópia do View que fica no client; a prévia do jogo usa quando o servidor não informa o desenho. Vazio: segue o View (item criado ou com View trocado) ou fica o do jogo">
							<button class="ui-btn sm ie-csame" title="Põe no ClassNum o mesmo número do View" disabled>Igualar ao View</button></div>
						<div class="hint ie-cnote">&nbsp;</div>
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
						<button class="ui-btn sm ie-color" title="Pinta o texto selecionado">Cor ▾</button><button class="ui-btn sm ie-nocolor" title="Tira as cores do trecho selecionado">Sem cor</button>
						<span class="vsep"></span>
						${DescModels.FAMILIES.map(f => `<button class="ui-btn sm ie-fam" data-fam="${f}" title="Modelos de ${f.toLowerCase()} que o tooltip reconhece (o texto selecionado vira o corpo)">${f} ▾</button>`).join('')}
						<span class="grow"></span><span class="hint ie-dcount">0 linhas</span></div>
					<div class="ui-tfind-wrap dwrap"><textarea class="ui-textarea desc ie-desc" spellcheck="false"></textarea></div>
				</div>
				<div class="col fixed tcol">
					<div class="ui-tabs ie-rtabs"><button class="on" data-r="prev">Prévia</button><button data-r="ex">Exemplos</button>
						<button data-r="chk" title="Conferir o padrão da descrição">Conferir <span class="c ie-nchk">0</span></button></div>
					<div class="ie-rp" data-r="prev">
					<div class="tiphead"><span class="ui-sec">Prévia do tooltip</span><span class="grow"></span>
						<span class="ui-select" title="Tema da prévia. Como no jogo = o que está em Esc → Aparência → Tooltips e avisos"><select class="ie-tiptheme">
							<option value="game">Como no jogo</option><option value="dark">Escuro</option><option value="light">Claro</option></select></span></div>
					<div class="tiphead ie-tipctl"><label title="Refino da cópia na prévia">Refino <input class="ui-input ie-pref" type="number" min="0" max="20" value="0"></label>
						<label>Grau <span class="ui-select"><select class="ie-pgrade"><option value="0">Nenhum</option><option value="1">D</option><option value="2">C</option><option value="3">B</option><option value="4">A</option></select></span></label>
						<label class="ui-switch" title="Toda peça do conjunto conta como vestida"><input type="checkbox" class="ie-pset"><i></i>Conjunto equipado</label></div>
					<div class="tipwrap"><div class="ie-tip"></div></div>
					</div>
					<div class="ie-rp" data-r="ex" hidden><div class="ex-wrap"><div class="ui-tabs vert ex-fams"></div><div class="ex-list"></div></div></div>
					<div class="ie-rp" data-r="chk" hidden><div class="lint ie-lint"></div></div>
				</div>
			</div>
			${BonusPane.HTML}
			${EfeitosPane.HTML}
			<div class="pane cpane" data-p="combos" hidden><div class="col grow">
				<div class="hint">Conjuntos em que este item entra. O bônus liga quando todas as peças de uma das linhas estão vestidas.</div>
				<div class="col ie-csets"></div>
				<div><button class="ui-btn sm pri ie-cnew" title="Abre o editor de combos com este item na primeira linha">Novo combo com este item…</button></div>
			</div></div>
			${OndeCaiPane.HTML}
			${CaixasPane.HTML}
			<div class="pane" data-p="hist" hidden>
				<div class="col grow">
					<div class="row"><div class="hint ie-hhint">Cada salvamento guarda a versão anterior. "Voltar a esta versão" guarda a atual no histórico antes. A versão do original do jogo não pode ser excluída.</div>
						<button class="ui-btn sm ie-clean" title="Apaga do PC as imagens e os desenhos enviados para este item que nenhuma versão usa mais">Limpar versões antigas…</button></div>
					<div class="row"><span class="ui-seg ie-hsel"><button data-h="item">Ficha do item <span class="ie-hn">0</span></button><button data-h="drops">Onde cai <span class="ie-hd">0</span></button></span></div>
					<div class="ui-panel hist"><table class="ui-table"><thead><tr><th>Quando</th><th>Quem</th><th class="ie-hwhat">O que tinha</th><th></th></tr></thead><tbody class="ie-hist"></tbody></table></div>
				</div>
			</div>
		</div>
	</div>
</div>
<div class="ui-win-foot foot"><span class="st ie-st">&nbsp;</span>
	<button class="ui-btn ie-life" disabled>Novo a partir deste…</button>
	<button class="ui-btn ghost ie-undo" disabled title="Volta à versão anterior salva">Desfazer</button>
	<button class="ui-btn ghost danger ie-reset" disabled title="Apaga a correção e as mudanças de Onde cai: o item volta a ser o do jogo (2 cliques)">Voltar ao original</button>
	<button class="ui-btn ghost ie-discard" disabled title="Descarta o que não foi salvo">Descartar</button>
	<button class="ui-btn pri ie-save" disabled>Salvar</button></div>
${ComboPane.HTML}
${ConferirPane.HTML}
<div class="ui-dialog ie-dlg" hidden><div class="box"></div></div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = id => DB.getItemInfo(id)?.identifiedDisplayName || `#${id}`;
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);
/** Mostra `el` rolando só `box` (vertical ou horizontal). Nunca scrollIntoView: ele rola também a página do jogo (tela sobe, faixa
 *  preta embaixo e o clique fica desalinhado até recarregar; já aconteceu no MercadoAdmin e no escolhedor de skill, #1005). */
function scrollInside(box, el, { x = false, center = false } = {}) {
	if (!box || !el) return;
	const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
	if (x) {
		if (r.left < b.left) box.scrollLeft += r.left - b.left - 8;
		else if (r.right > b.right) box.scrollLeft += r.right - b.right + 8;
		return;
	}
	if (center) box.scrollTop += (r.top + r.height / 2) - (b.top + b.height / 2);
	else if (r.top < b.top) box.scrollTop += r.top - b.top;
	else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
}

// ---------------------------------------------------------------- estado
let ids = null;          // todos os ids do servidor (+ os que o client conhece)
let counts = { ed: 0, noicon: 0, nodesc: 0 };
let sel = 0;
let ficha = null;        // resposta do servidor (get)
let draft = null;        // { n, d, i, c, w } como na tela
let saved = null;        // { n, d, i, c, w } como está agora no jogo
let files = null;        // { icon: canvas, art: canvas, card: canvas, ground: { spr, act }, sprite: { set, prev, replace }, originais: [] } a gravar no launcher
let busy = false;
let visual = null;
let qTimer = 0;
let shown = 0;   // 0 = o limite escolhido (prefs.limit; 0 = tudo)
const pageSize = () => Number(prefs.limit) || Infinity;

function current(id) {
	const made = ItemEditLive.stateOf(id) !== null ? ItemEditLive.edited(id) : null;
	if (!made && NovoItem.inRange(id)) return { n: '', d: '', i: '', c: '', w: '', a: '', m: 'a' };   // rascunho que o client ainda não leu
	const it = DB.getItemInfo(id);
	return { n: made ? made.n || '' : it.identifiedDisplayName || '', d: it.identifiedDescriptionName || '', i: it.identifiedResourceName || '',
		c: it.ClassNum === undefined || ItemEditLive.followsView(id) ? '' : String(it.ClassNum), w: String(ItemMeta.view(id) || ''), a: it.illustResourcesName || '', m: ItemEditLive.ownView(ItemMeta.view(id))?.c || 'a' };
}
const FIELDS = ['n', 'd', 'i', 'a', 'c', 'w', ...BonusPane.KEYS, 'x'];
const DRAFT = [...FIELDS, 'm', 'dr'];   // `dr` = drops editados (#942, OndeCaiPane); `m` = camada do desenho próprio na Capa: é do View, vai no pedido junto dele (sp=)
/** O que só a ficha do servidor traz: os três scripts (#934; o editado, se houver, senão o do jogo) e os Dados editados (#936, `x`). */
function scriptsOf(f) {
	const o = {};
	for (const k of BonusPane.KEYS) o[k] = ItemEditLive.unpack(f.ed && k in f.ed ? f.ed[k] : f.src?.[k] || '');
	o.x = f.ed?.x ? ItemEditLive.unpack(f.ed.x) : '';
	o.dr = f.dr || '';
	return o;
}
const withScripts = (obj, f) => (f?.src ? Object.assign(obj, scriptsOf(f)) : obj);
/** Um item salvo por fora da aba dele (#1041): o client já vê, e a aba aberta sem mudanças passa a mostrar o novo. */
function itemSaved(id, f) {
	ItemEditLive.applyFicha(f);
	for (const t of openTabs) {
		if (t.id !== id || tabDirty(t)) continue;
		t.saved = withScripts({ ...t.saved }, f);
		t.draft = { ...t.saved };
		t.ficha = f;
		if (t === act) ({ saved, draft, ficha } = t);
	}
	if (id === sel) paintFicha();
}
let bonus = null;   // aba Bônus (BonusPane, #934)
let dados = null;   // aba Dados (DadosPane, #936)
let efeitos = null;   // aba Efeitos (EfeitosPane, #937)
let combos = null;   // modo Combos (ComboPane, #938)
let carta = null;   // montar a carta (CartaMonta, #1697)
let colar = null;   // colar imagem da área de transferência (ColarImagem, #1169)
let caixas = null;   // aba Caixas (CaixasPane, #943)
let onde = null;   // aba Onde cai (OndeCaiPane, #942)
let novo = null;   // criar, rascunho, desativar e excluir (NovoItem, #940)
let conferir = null;   // modo Conferir (ConferirPane, #939)
const cbDetail = new Map();   // gid -> ficha do conjunto (aba Combos do item)
/** Tira do rascunho o que ainda não foi gravado: `keys` (ou tudo). O desenho próprio solta a prévia dele. */
function dropFiles(f, ...keys) {
	if (!f) return null;
	for (const k of keys.length ? keys : ['icon', 'art', 'card', 'ground', 'sprite']) {
		if (k === 'sprite') f.sprite?.prev.release();
		if (k === 'icon') delete f.ground;   // o sprite no chão do pacote acompanha o ícone
		delete f[k];
	}
	return f.icon || f.art || f.card || f.sprite || f.ground ? f : null;
}
const dirty = () => !!draft && !!saved && (!!files || DRAFT.some(k => draft[k] !== saved[k]));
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
	const key = `${prefs.sort}|${chip}|${pool.length}|${versionsAt}|${novo?.stamp() || 0}`;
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
	const it = DB.getItemInfo(id);
	if (chip === 'noicon' && it.identifiedResourceName) return false;
	if (chip === 'nodesc' && String(it.identifiedDescriptionName || '').trim()) return false;
	if (chip === 'lint' && !lintIds?.has(id)) return false;
	if (chip === 'sus' && !conferir?.suspect(id)) return false;
	if (!q) return true;
	if (/^\d+$/.test(q)) return String(id).startsWith(q);
	return String(it.identifiedDisplayName || '').toLowerCase().includes(q);
}
/** Item do jogo mudado aqui: na ficha ou só em Onde cai (#942). */
const isFixed = id => !!ItemEditLive.edited(id) || ItemEditLive.dropIds().has(id);
const fixedIds = () => [...new Set([...ItemEditLive.editedIds(), ...[...ItemEditLive.dropIds()].filter(id => ItemEditLive.stateOf(id) === null)])];
function paintList() {
	const root = $('.ie-list');
	if (!root) return;
	const q = ($('.ie-q').value || '').trim().toLowerCase();
	const chip = prefs.chip;
	if (chip === 'lint' && !lintIds) scanLint();
	const pool = poolSorted(chip === 'ed' ? fixedIds() : chip === 'novo' ? novo.ids() : allIds(), chip);
	counts.ed = fixedIds().length;
	counts.novo = novo?.ids().length || 0;
	if (lintIds) counts.lint = lintIds.size;
	if (chip === 'sus' && conferir) counts.sus = conferir.count();
	for (const [k, v] of Object.entries(counts)) {
		const el = root.getRootNode().querySelector(`.ie-chips [data-n="${k}"]`);
		if (el) el.textContent = v.toLocaleString('pt-BR');
	}
	$$('.ie-chips .ui-chip').forEach(b => b.classList.toggle('on', b.dataset.c === chip));
	// "Tudo" (#1012): não monta os ~31 mil de uma vez (travava o PC). Mostra 300 e acrescenta 500 quando o fim da lista aparece,
	// sem redesenhar o que já está lá; a mesma ordem e o mesmo filtro (listAll).
	const auto = !Number.isFinite(pageSize());
	const cap = shown || (auto ? AUTO_STEP : pageSize());
	const hits = [];
	listAll = [];
	for (const id of pool) {
		if (!matches(id, q, chip)) continue;
		listAll.push(id);
		if (hits.length < cap) hits.push(id);
	}
	const total = listAll.length;
	const frag = document.createDocumentFragment();
	lazy.disconnect();   // um observador só para os ícones: desliga o que observava a lista anterior
	autoMore.disconnect();
	for (const id of hits) frag.append(rowOf(id));
	if (total > hits.length && auto) {
		const sent = document.createElement('div');
		sent.className = 'hint ie-sent';
		sent.textContent = `Mais ${(total - hits.length).toLocaleString('pt-BR')} ao rolar…`;
		frag.append(sent);
	} else if (total > hits.length) {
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
	listShown = hits.length;
	const sent = root.querySelector('.ie-sent');
	if (sent) autoMore.observe(sent);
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
const AUTO_STEP = 300;
let listAll = [], listShown = 0;
/** Fim da lista com "Tudo" à vista: acrescenta o próximo lote antes do marcador (nada do que já está muda de lugar). */
const autoMore = new IntersectionObserver(entries => {
	if (!entries.some(e => e.isIntersecting)) return;
	const sent = $('.ie-sent');
	if (!sent) return;
	const next = listAll.slice(listShown, listShown + 500);
	const frag = document.createDocumentFragment();
	for (const id of next) frag.append(rowOf(id));
	sent.before(frag);
	for (const id of next) {
		const ph = rowCache.get(`${prefs.view === 'list' ? 'l' : 'c'}:${id}`)?.querySelector(':scope > .ph');
		if (ph) lazy.observe(ph);
	}
	listShown += next.length;
	shown = listShown;   // um redesenho (outro GM salvou, filtro igual) mantém o que já foi aberto
	if (listShown >= listAll.length) { autoMore.disconnect(); sent.remove(); return; }
	sent.textContent = `Mais ${(listAll.length - listShown).toLocaleString('pt-BR')} ao rolar…`;
	autoMore.unobserve(sent);   // observa de novo: se o marcador continua à vista, vem o próximo lote
	autoMore.observe(sent);
}, { rootMargin: '400px' });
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
		catCache.delete(id);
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
	tag.innerHTML = `${NovoItem.tag(id) || (isFixed(id) ? '<b class="ed" title="Corrigido no editor">✎</b> ' : '')}#${id}`;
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
	const flags = [NovoItem.tag(id) || (isFixed(id) ? '<span class="ui-tag ac" title="Corrigido no editor">✎ corrigido</span>' : ''),
		!it.identifiedResourceName ? '<span class="ui-tag warn">sem ícone</span>' : '',
		!plain(it.identifiedDescriptionName) && ItemEditLive.stateOf(id) !== 0 ? '<span class="ui-tag warn">sem descrição</span>' : '',
		prefs.chip === 'sus' && conferir?.suspect(id) ? `<span class="ui-tag warn" title="${esc(conferir.suspect(id).why)}">ícone suspeito</span>` : ''].join('');
	body.innerHTML = `<div class="l1"><b class="nm">${esc(nameOf(id))}</b><span class="id">#${id}</span></div>
		<div class="l2">${esc(ItemMeta.typeText(id) || 'tipo desconhecido')}${look?.txt ? ` · ${esc(look.txt)}` : ''}${look?.view ? ` · View ${look.view}` : ''}</div>
		<div class="l3">${flags}<span class="ds">${esc(plain(it.identifiedDescriptionName).slice(0, 140))}</span></div>`;
	li.append(body);
	return li;
}

// ---------------------------------------------------------------- abas dos itens abertos (#1012)
// Cada aba guarda o próprio rascunho e a navegação (Visual/Texto/Histórico, Prévia/Exemplos/Conferir, rolagem e seleção do texto).
// A aba aberta pela lista é provisória (nome em itálico): a próxima escolha na lista entra no lugar dela, até ela ganhar uma mudança
// ou um clique duplo. "Abrir no editor" dos Exemplos e o clique duplo na lista abrem uma aba fixa.
let openTabs = [];
let act = null;
const tabDirty = t => (t === act ? dirty() : !!t.files || DRAFT.some(k => t.draft[k] !== t.saved[k]));
function stash() {
	if (!act) return;
	Object.assign(act, { draft, saved, ficha, files, tab: prefs.tab, rtab });
	const ta = $('.ie-desc');
	if (ta && sel === act.id) act.dsc = { top: ta.scrollTop, a: ta.selectionStart, b: ta.selectionEnd };
}
function saveOpen() {
	prefs.open = openTabs.map(t => t.id);
	prefs.openAct = act?.id || 0;
	prefs.save?.();
}
async function select(id, tab, how = 'temp') {
	id = Number(id);
	if (!id) return;
	let t = openTabs.find(x => x.id === id);
	stash();
	if (!t) {
		const base = current(id);
		t = { id, saved: base, draft: { ...base }, ficha: null, files: null, tab: tab || prefs.tab || 'visual',
			// aba provisória (só olhando, ex.: item a item do "Fora do padrão" na aba Conferir): segue a Prévia/Exemplos/Conferir do último
			rtab: how === 'temp' ? rtab : 'prev', temp: how === 'temp', dsc: null };
		const reuse = how === 'temp' ? openTabs.findIndex(x => x.temp && !tabDirty(x)) : -1;
		if (reuse >= 0) openTabs[reuse] = t;
		else openTabs.splice(act ? openTabs.indexOf(act) + 1 : openTabs.length, 0, t);
	} else if (how !== 'temp') t.temp = false;
	if (tab) t.tab = tab;
	await activate(t);
}
async function activate(t) {
	if (act && act !== t) stash();
	if (act !== t) { bonus?.reset(); efeitos?.reset(); }
	act = t;
	sel = t.id;
	({ draft, saved, ficha, files } = t);
	ItemVisual.untry();   // o que estava provado era do item anterior
	setTab(t.tab || 'visual');
	setRtab(t.rtab || 'prev');
	$$('.ie-list .ui-li').forEach(li => li.classList.toggle('sel', Number(li.dataset.id) === t.id));
	paintFicha();
	const ta = $('.ie-desc');
	if (ta && t.dsc) { ta.setSelectionRange(t.dsc.a, t.dsc.b); ta.scrollTop = t.dsc.top; }
	showVisual();
	paintTabs();
	saveOpen();
	try {
		const f = JSON.parse(await ItemEditLive.call(`get ${t.id}`));
		t.ficha = f;
		if (f.novo?.st === 0) {   // rascunho (#940): só a ficha traz os campos; o que não foi salvo fica
			const clean = !tabDirty(t);
			ItemEditLive.applyFicha(f, true);
			t.saved = withScripts(current(t.id), f);
			if (clean) t.draft = { ...t.saved };
			if (act === t) ({ draft, saved } = t);
		}
		if (t.saved.s === undefined && f.src) {   // scripts: só a ficha traz (#934); o rascunho de texto não se perde
			const sc = scriptsOf(f);
			Object.assign(t.saved, sc);
			for (const k of Object.keys(sc)) if (t.draft[k] === undefined) t.draft[k] = sc[k];
		}
		if (act !== t) return;
		ficha = f;
		paintTabs();
	} catch (error) {
		if (act === t) toast(error.message || String(error), 'bad');
		if (act !== t) return;
	}
	paintFicha();
	if (prefs.tab === 'hist') loadHist();
	takeIncoming();
}
async function closeTab(t) {
	if (!t) return;
	if (tabDirty(t) && !(await confirmDialog('Fechar sem salvar?', `As mudanças em ${esc((t === act ? draft : t.draft)?.n || nameOf(t.id))} se perdem.`, 'Fechar'))) return;
	const i = openTabs.indexOf(t);
	if (i < 0) return;
	dropFiles(t === act ? files : t.files);
	openTabs.splice(i, 1);
	if (t !== act) { paintTabs(); saveOpen(); return; }
	act = null;
	const next = openTabs[i] || openTabs[i - 1];
	if (next) { activate(next); return; }
	sel = 0; draft = saved = ficha = files = null;
	ItemVisual.untry();
	$$('.ie-list .ui-li.sel').forEach(li => li.classList.remove('sel'));
	paintFicha();
	showVisual();
	paintTabs();
	saveOpen();
}
function cycleTab(dir) {
	const k = act && docTabs?.next(act.id, dir);
	if (k) select(Number(k), null, 'keep');
}
let docTabs = null;
function paintTabs() {
	docTabs?.set(openTabs.map(t => {
		const d = t === act ? draft : t.draft;
		return {
			key: t.id, label: d?.n || nameOf(t.id), sub: `#${t.id}`, dirty: tabDirty(t), temp: t.temp,
			// ícone pelo cache do ItemSlot: o mesmo .bmp é pedido ao mesmo tempo pela ficha e pela aba, e a resposta da 2ª se perdia
			icon: ItemSlot.img({ ITID: t.id, IsIdentified: 1 }, 'ic'),
			title: `${d?.n || nameOf(t.id)} #${t.id}${t.temp ? String.fromCharCode(10) + 'Aba provisória: a próxima escolha na lista entra no lugar dela (clique duplo fixa)' : ''}`,
		};
	}), act?.id);
}
/** Só a marca "*" e o nome da aba ativa (a cada tecla, sem redesenhar a faixa). */
function paintTabMark() {
	if (!act) return;
	if (act.temp && dirty()) act.temp = false;
	docTabs?.mark(act.id, { dirty: dirty(), label: draft?.n || nameOf(sel), temp: act.temp });
}
function bindTabs() {
	const byKey = k => openTabs.find(x => x.id === Number(k));
	docTabs = DocTabs.attach($('.ie-open'), {
		empty: 'Nenhum item aberto: escolha um na lista.',
		onSelect: k => select(Number(k), null, 'keep'),
		onClose: k => closeTab(byKey(k)),
		onPin: k => { const t = byKey(k); if (t?.temp) { t.temp = false; paintTabs(); } },
	});
}

// ---------------------------------------------------------------- buscar na descrição (Ctrl+F, #1013): componente TextFind do kit
let finder = null;
/** Ctrl+F: só com o foco na descrição (abre o TextFind dela). Num campo de script (CodeArea) a tecla segue para a busca do próprio
 *  campo; fora dos dois, não faz nada (antes abria a busca da descrição de qualquer lugar da janela). */
function findKey() {
	const a = win.getRoot()?.activeElement;
	if (CodeArea.hasFocus(win.getRoot())) return false;
	if (!a || !a.matches?.('.ie-desc')) return false;
	findOpen();
	return true;
}
function findOpen() {
	if (!sel || !draft) return;
	if (prefs.tab !== 'texto') setTab('texto');
	finder?.open();
}
const findClose = () => !!finder?.close();
function bindFind() {
	finder = TextFind.attach($('.ie-desc'), { replace: true });
}

/** Linha embaixo do nome: número, tipo, lugar no corpo (os do rascunho), AegisName e estado. */
function subText(look) {
	const ed = ItemEditLive.edited(sel), st = ItemEditLive.stateOf(sel);
	return [`#${sel}`, withDraftLook(() => ItemMeta.typeText(sel)) || '', look?.txt ? `vestido em: ${look.txt}` : '',
		ficha ? (ficha.aegis ? `AegisName ${ficha.aegis}` : 'AegisName sai do nome') : 'lendo o servidor…', st !== null ? NovoItem.STATE[st] : ed ? `corrigido${ficha?.por ? ` por ${decodeSafe(ficha.por)}` : ''}${ficha?.at ? ` em ${ficha.at} UTC` : ''}` : ''].filter(Boolean).join(' · ');
}
function paintFicha() {
	const has = !!sel && !!draft;
	const it = has ? DB.getItemInfo(sel) : null;
	const icon = $('.ie-hicon');
	icon.replaceChildren(has ? ItemSlot.create({ ITID: sel, IsIdentified: 1 }, { info: false }) : '');
	$('.ie-hname').textContent = has ? draft.n || nameOf(sel) : 'Escolha um item na lista';
	const look = has ? lookNow() : null;
	$('.ie-hsub').textContent = has ? subText(look) : ' ';
	$('.ie-pack').disabled = !has;
	const studio = has ? StudioPack.reason(sel) : 'Escolha um item.';
	$('.ie-studio').disabled = !!studio;
	$('.ie-studio').title = studio || 'Envia uma cópia do desenho, do ícone e da arte ao Sprite Studio, para editar lá (vai o que está salvo). O desenho volta para este mesmo item.';
	const isDraft = has && ItemEditLive.stateOf(sel) === 0;
	$('.ie-give').disabled = !has || isDraft;
	$('.ie-give').title = isDraft ? 'Rascunho ainda não existe no jogo: clique em Criar item… antes' : 'Põe um deste item na sua mochila (como está salvo)';
	$('.ie-hcount').textContent = String((ficha?.h || 0) + (ficha?.dh || 0));
	$('.ie-drn').textContent = String(onde?.count() || 0);
	// Visual
	paintPics();
	$('.ie-view').value = has ? draft.w : '';
	const cape = has && capeOnHead(look);
	partSeen = has ? { id: sel, part: look?.part || '', cape, sub: subText(look) } : null;
	const gear = EnviarSprite.isGear(partKind(look)), wears = !!look?.part, mineGear = gear && (ownOf(Number(draft.w)) || null);
	$('.ie-send').disabled = !wears;
	$('.ie-vary').disabled = !wears || cape || !(Number(draft.w) || files?.sprite || gear);
	$$('.ie-view, .ie-cls, .ie-gal, .ie-micon, .ie-mart, .ie-mboth, .ie-paste, .ie-vopen, .ie-name, .ie-desc, .ie-fam, .ie-color, .ie-nocolor').forEach(c => (c.disabled = !has));
	const orig = has ? ItemEditLive.original(sel) : null;
	$('.ie-vnote').textContent = !has ? ' ' : !look ? (withDraftLook(() => ItemMeta.get(sel))?.type === 'Shadowgear' ? 'Sombra: o jogo não desenha este equipamento no personagem.' : 'Este item não aparece no personagem.')
		: gear && !files?.sprite ? (mineGear ? `Desenho seu (View próprio)${mineGear.n > 1 ? ` · ${mineGear.n} itens usam` : ''}. Classe sem desenho mostra o do jogo.` : 'Desenho do jogo. Enviar sprite… dá a este item um desenho só dele.')
			: cape ? (files?.sprite || ItemEditLive.ownView(draft.w) ? `Desenho de capa não aparece na cabeça: ${capeFix()}.`
				: `O View ${draft.w} é de capa; na cabeça esse número é outro desenho. Escolha ou envie um de chapéu.`)
			: files?.sprite ? `Desenho novo no rascunho${files.sprite.replace ? ` (troca o do View ${files.sprite.replace})` : ' (ganha um View próprio)'}: vai para o jogo ao Salvar.`
			: ownOf(Number(draft.w)) ? `Desenho seu (View próprio)${ownOf(Number(draft.w)).n > 1 ? ` · ${ownOf(Number(draft.w)).n} itens usam` : ''} · View do jogo: ${orig?.view || 0}`
			: `View do jogo: ${orig?.view || 0}${ficha && ficha.look0 !== ficha.look ? ` · no servidor agora: ${ficha.look}` : ''}`;
	// Texto
	if (has && $('.ie-name').value !== draft.n) $('.ie-name').value = draft.n;
	if (has && $('.ie-desc').value !== draft.d) $('.ie-desc').value = draft.d;
	if (!has) { $('.ie-name').value = ''; $('.ie-desc').value = ''; }
	$('.ie-srvname').textContent = ficha?.novo ? ' ' : ficha ? `Nome no servidor: ${ficha.nome}${ficha.nome === draft.n ? ' (igual)' : ''}` : ' ';
	$('.ie-dcount').textContent = has ? `${draft.d.split('\n').length} linhas` : '';
	paintClass();
	paintLayer();
	paintTip();
	paintFoot();
	bonus?.paint();
	dados?.paint();
	efeitos?.paint();
	onde?.paint();
	caixas?.paint();
	const fxn = has && draft.s !== undefined ? (String(draft.s).match(/hateffect\s*\(?\s*\w+\s*,\s*(?:true|1)/g) || []).length : 0;
	$('.ie-fxn').textContent = String(fxn);
	$('.ie-cbn').textContent = String(has && ficha?.id === sel && Array.isArray(ficha.cb) ? ficha.cb.length : 0);
	if (prefs.tab === 'combos') paintItemCombos();
}
/** O ClassNum do rascunho segue o View? Chapéu ou capa criado aqui, ou com o View diferente do original. */
const classFollows = () => wearsNow() && (ItemEditLive.stateOf(sel) !== null || !!files?.sprite || Number(draft.w) !== Number(ItemEditLive.original(sel).view || 0));
/** Linha do ClassNum: diz se bate com o View e liga o "Igualar ao View". Sempre no mesmo lugar. */
function paintClass() {
	const has = !!sel && !!draft, input = $('.ie-cls'), note = $('.ie-cnote');
	if (has ? input.value !== draft.c : input.value) input.value = has ? draft.c : '';
	const wears = has && wearsNow(), view = has ? Number(draft.w) || 0 : 0, fresh = !!files?.sprite && !files.sprite.replace;
	const auto = has && draft.c === '' && classFollows(), num = Number(draft?.c) || 0;
	const differs = wears && num > 0 && (fresh || num !== view);
	input.placeholder = auto ? (fresh ? 'segue o View' : String(view || '')) : '';
	const text = !has ? '' : !wears ? 'Só o client usa.' : auto ? 'Segue o View sozinho.' : !num ? 'Sem número: o jogo usa só o View.'
		: differs ? `Diferente do View${fresh ? ' novo' : ` (${view})`}.` : 'Igual ao View.';
	note.textContent = text || '\u00a0';
	note.title = differs ? `${text} O personagem usa o View; só a prévia do jogo pode mostrar o desenho do ClassNum.` : text;
	note.classList.toggle('w', differs);
	$('.ie-csame').disabled = !wears || auto || !(fresh || (view && num !== view));
}
/** Camada (#941): só para desenho próprio num item de Capa; o resto segue a ordem do jogo. */
function paintLayer() {
	const has = !!sel && !!draft, own = has ? ItemEditLive.ownView(draft.w) : null, box = $('.ie-cam');
	// outro item (ou outro GM) mudou a camada do mesmo desenho: sem mudança aqui, a tela acompanha
	if (own && draft.m === saved.m && draft.w === saved.w && !files?.sprite) draft.m = saved.m = own.c;
	const cape = has && lookNow()?.part === 'robe', mine = !!files?.sprite || !!own;
	box.value = has ? draft.m || 'a' : 'a';
	box.disabled = !cape || !mine;
	box.title = !cape ? 'Só para item de Capa: na cabeça o desenho fica sempre na frente' : !mine ? 'Só para desenho seu (Enviar sprite… ou Variar a cor…): os do jogo têm a própria ordem'
		: 'Automática: atrás do personagem de frente, na frente dele de costas. Vale para todo item que usa este desenho';
}
/** O View do rascunho mudou: o ClassNum volta a acompanhar (ou ao salvo, se o View voltou). Um número digitado depois vale. */
function viewChanged() {
	draft.m = files?.sprite ? 'a' : ItemEditLive.ownView(draft.w)?.c || 'a';
	draft.vk = partKind(lookNow());
	if (wearsNow()) draft.c = draft.w === saved.w && !files?.sprite ? saved.c : '';
}
/** Aba Combos da ficha (#938): os conjuntos do item, com as peças, o script e "Abrir no editor de combos". */
function paintItemCombos() {
	const box = $('.ie-csets');
	if (!box) return;
	$('.ie-cnew').disabled = !sel || ItemEditLive.stateOf(sel) === 0;   // peça de conjunto tem de existir no servidor
	const list = sel && ficha?.id === sel && Array.isArray(ficha.cb) ? ficha.cb : null;
	if (!sel) { box.innerHTML = ''; return; }
	if (!list) { box.innerHTML = '<div class="hint">Lendo o servidor…</div>'; return; }
	if (!list.length) { box.innerHTML = '<div class="hint">Este item não entra em nenhum conjunto.</div>'; return; }
	if (!box._tips) box._tips = ItemTooltip.delegate(box);   // tooltip de qualquer peça (data-tip-item)
	box.innerHTML = list.map(([gid, flags, p]) => {
		const d = cbDetail.get(gid);
		const lines = combos.parseP(p);
		const tag = flags & 2 ? 'criado' : flags & 1 ? 'editado' : 'nativo';
		const { common, variants } = combos.summarize(lines);
		return `<div class="cset" data-g="${gid}"><div class="cset-h"><b>${esc(d?.n || combos.title(lines))}</b><span class="ui-tag">${tag}${flags & 4 ? ' · desligado' : ''}</span>
			<span class="grow"></span><button class="ui-btn sm" data-g="${gid}">Abrir no editor de combos</button></div>
			${combos.piecesHtml(common, variants, sel)}
			<pre class="cscr">${d ? esc(d.s || '(sem script)') : 'lendo o script…'}</pre></div>`;
	}).join('');
	fillIcons(box);
	for (const [gid] of list) {
		if (cbDetail.has(gid)) continue;
		cbDetail.set(gid, null);
		combos.fetch(gid).then(d => { cbDetail.set(gid, d); if (prefs.tab === 'combos') paintItemCombos(); }).catch(() => cbDetail.delete(gid));
	}
}
/** Ícones dos itens nos marcadores <span class="ic" data-id> (o ItemSlot.img carrega depois; não dá para pôr como texto). */
function fillIcons(el) {
	for (const s of el.querySelectorAll('.ic[data-id]')) s.replaceWith(ItemSlot.img({ ITID: Number(s.dataset.id), IsIdentified: 1 }, 'ic'));
}
/** Seletor Itens | Combos (#938) no título. */
function setMode(m) {
	prefs.mode = m === 'combos' || m === 'conferir' ? m : 'itens';
	prefs.save?.();
	$$('.ie-mode > button').forEach(b => b.classList.toggle('on', b.dataset.m === prefs.mode));
	if (prefs.mode === 'conferir') { combos?.hide(); conferir?.show(); return; }
	conferir?.hide();
	if (prefs.mode === 'combos') { combos?.show(); return; }
	combos?.hide();
	// um conjunto pode ter mudado no modo Combos: a aba Combos do item lê de novo
	cbDetail.clear();
	const id = sel;
	if (id) ItemEditLive.call(`get ${id}`).then(body => { if (sel !== id) return; ficha = JSON.parse(body); if (act) act.ficha = ficha; paintFicha(); }).catch(() => {});
}
function openCombo(gid) {
	setMode('combos');
	combos?.show(gid);
}
function decodeSafe(t) {
	try { return decodeURIComponent(t); } catch { return t; }
}

/** Ícone e arte: o pendente (canvas) ou o do recurso do rascunho. */
/** O segundo cartão da aba Visual depende do tipo: equipamento, visual e sombra mostram o Visual no personagem; carta, a Ilustração;
 *  o resto (consumível, munição, diversos...) não tem nenhum dos dois. O tipo mudado na aba Dados já conta. */
const EQUIP_TYPES = { Armor: 4, Weapon: 5, Shadowgear: 12 };
function paintCards() {
	const has = !!sel && !!draft, x = has ? ItemEditLive.dataOf(draft.x || '').t : undefined, type = has ? ItemMeta.get(sel)?.type : '';
	const equip = !has || (x === undefined ? type in EQUIP_TYPES : Object.values(EQUIP_TYPES).includes(x));
	const card = !equip && (x === undefined ? isCardItem(sel) : x === 6);
	$('.ie-cvis').hidden = !equip;
	$('.ie-cillu').hidden = !card;
}
function paintPics() {
	paintCards();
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
	$('.ie-millu').disabled = $('.ie-mcard').disabled = !card;
	$('.ie-illres').textContent = !sel ? '\u00a0' : !card ? 'Só para cartas.' : files?.card ? 'Ilustração nova: vai para o jogo ao Salvar.'
		: `Ilustração: ${draft?.a ? uni(draft.a) : '(nenhuma)'}${saved && draft?.a !== saved.a ? ' · muda ao Salvar' : ''}`;
	$('.ie-res').textContent = !sel ? ' ' : files?.icon || files?.art || files?.ground ? 'Imagem nova: vai para o jogo ao Salvar (o launcher grava com um nome novo).'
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
		const copy = { ITID: sel, IsIdentified: 1, RefiningLevel: Math.max(0, Math.min(20, Number($('.ie-pref')?.value) || 0)), enchantgrade: Number($('.ie-pgrade')?.value) || 0,
				slot: { card1: 0, card2: 0, card3: 0, card4: 0 } };   // vagas vazias: "When compounded/enchanted with" fica apagado, não neutro
		withDraft(() => ItemTooltip.previewInto(el, copy, { theme: prefs.tipTheme, set: !!$('.ie-pset')?.checked, refresh: paintTip }));
		fitTip(el);
		paintLint();
		if (rtab === 'ex') paintExamples();
	}, 120);
}

/** Tooltip em duas colunas (#990): a coluna da prévia alarga até caber inteiro, sem rolar (o texto à esquerda encolhe). */
function fitTip(el) {
	const col = el.closest('.col');
	const tip = el.shadowRoot?.querySelector('.tip');
	// prévia escondida (aba Exemplos/Conferir): largura 0 encolhia a coluna até 26 px; fica a última medida
	if (!col || !tip || !tip.offsetWidth) return;
	col.style.setProperty('--ie-tfit', `${tip.offsetWidth + 26}px`);   // padding do quadro e a barra
}

function paintFoot() {
	const d = dirty();
	paintTabMark();
	$('.ie-save').disabled = !d || busy;
	$('.ie-discard').disabled = !d || busy;
	$('.ie-undo').disabled = busy || !(ficha?.h || ficha?.dh);
	const st = sel ? ItemEditLive.stateOf(sel) : null;   // item criado no editor (#940): os mesmos dois botões mudam de papel
	const reset = $('.ie-reset');
	const label = NovoItem.RESET[st] || ['Voltar ao original', 'Apaga a correção e as mudanças de Onde cai: o item volta a ser o do jogo (2 cliques)'];
	[reset.textContent, reset.title] = label;
	reset.disabled = busy || !sel || (st === null && !ItemEditLive.edited(sel) && !ficha?.dr);
	if (reset.disabled) reset.classList.remove('armed');
	const life = $('.ie-life');
	[life.textContent, life.title] = NovoItem.LIFE[st] || NovoItem.LIFE.game;
	life.disabled = busy || !sel || !ficha;
	life.classList.toggle('pri', st === 0 && !d);
	$('.ie-save').textContent = st === 0 ? 'Salvar rascunho' : 'Salvar';
	const key = Hotkeys.label(saveKey.key());
	$('.ie-save').title = (st === 0 ? 'Guarda o rascunho no servidor (ainda não vai para o jogo)' : 'Salva o item aberto') + (key ? ` (${key})` : '');
	$('.ie-st').textContent = !sel ? ' ' : busy ? 'Gravando…' : d ? 'Mudanças não salvas' : st === 0 ? 'Rascunho salvo · falta Criar item… para existir no jogo'
		: st === 1 ? 'Item criado · igual ao que está no jogo' : st === 2 ? 'Item desativado' : ItemEditLive.edited(sel) || ficha?.dr ? 'Corrigido · igual ao que está no jogo' : 'Original do jogo';
}

function setTab(tab) {
	prefs.tab = tab;
	prefs.save?.();
	$$('.ie-tabs > button').forEach(b => b.classList.toggle('on', b.dataset.p === tab));
	$$('.pane').forEach(p => (p.hidden = p.dataset.p !== tab));
	if (tab === 'texto') paintTip();
	if (tab === 'visual') showVisual(50);
	if (tab === 'hist') loadHist();
	if (tab === 'bonus') bonus?.onShow();
	if (tab === 'efeitos') efeitos?.onShow();
	if (tab === 'combos') paintItemCombos();
	if (tab === 'drops') onde?.onShow();
	if (tab === 'caixas') caixas?.onShow();
	if (tab === 'dados') dados?.paint();   // a sugestão do Mercado só é pedida com a aba à vista (#1072)
}

// ---------------------------------------------------------------- salvar
function changes() {
	const orig = ItemEditLive.original(sel);
	const base = { n: orig.name, d: orig.desc, i: orig.res, a: orig.illust || '', c: orig.classNum === undefined ? '' : String(orig.classNum), w: String(orig.view || '') };
	if (ficha?.src && ficha.id === sel) Object.assign(base, Object.fromEntries(BonusPane.KEYS.map(k => [k, ItemEditLive.unpack(ficha.src[k] || '')])));
	const st = ItemEditLive.stateOf(sel);
	base.x = '';   // Dados: o rascunho já guarda só o que difere do item_db
	const out = [];
	for (const k of FIELDS) {
		if (draft[k] === saved[k] || draft[k] === undefined || (k === 'w' && files?.sprite)) continue;   // desenho próprio: o servidor dá o View
		if (st !== null && k === 'w') { out.push(`w=${Number(draft.w) || 0}`); continue; }   // #940: sem o campo valeria o View da base
		if (draft[k] === base[k] || ((k === 'c' || k === 'w') && draft[k] === '')) out.push(`-${k}`);
		else out.push(`${k}=${k === 'c' || k === 'w' ? Number(draft[k]) : ItemEditLive.pack(k === 'i' || k === 'a' ? latin(draft[k]) : draft[k])}`);
	}
	if (draft.dr !== undefined && draft.dr !== saved.dr) out.push(`dr=${draft.dr}`);   // #942: a lista inteira de drops editados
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
	if (!iconCanvas && !files.art) return res;   // só veio o sprite no chão e o item não tem ícone: fica como está
	if (!iconCanvas) throw new Error('Este item não tem ícone: escolha um ícone antes de trocar só a arte.');
	return ItemUpload.pics(sel, { icon: iconCanvas, art: artCanvas, ground: files.ground, originais: files.originais });
}
const uploadCard = () => ItemUpload.card(sel, files.card, (files.originais || []).filter(o => o.nome.startsWith('ilustracao-')));
async function canvasOf(path, size, magenta) {
	const bytes = await ItemImage.fetchBytes(path);
	if (!bytes) return null;
	try { return ItemImage.fit(await ItemImage.loadImage(bytes), size, { magenta, smooth: false }); } catch { return null; }
}
/** Ícone, arte e sprite no chão que o item tem agora, contando o rascunho: { icon, art: canvas, ground: { spr, act } }, null no que falta. */
async function currentPics() {
	const res = draft?.i || '', f = files, floor = res && DB.getItemPath(sel, true).replace(/[^/]+$/, '') + res;
	const [icon, art, spr, act] = await Promise.all([
		f?.icon || (res ? canvasOf(`${DB.INTERFACE_PATH}item/${res}.bmp`, ItemImage.ICON, true) : null),
		f?.art || (res ? canvasOf(`${DB.INTERFACE_PATH}collection/${res}.bmp`, ItemImage.ART, false) : null),
		f?.ground?.spr || (f?.icon ? ItemImage.sprFromIcon(f.icon) : floor ? ItemImage.fetchBytes(`${floor}.spr`) : null),
		f?.ground?.act || (f?.icon ? groundAct() : floor ? ItemImage.fetchBytes(`${floor}.act`) : null),
	]);
	return { icon, art, ground: spr && act ? { spr, act } : null };
}

async function save() {
	if (!dirty() || busy) return false;
	const isDraft = ItemEditLive.stateOf(sel) === 0;
	let ok = false;
	busy = true;
	paintFoot();
	try {
		if (files?.card) draft.a = await uploadCard();   // ilustração da carta: arquivo próprio (#992)
		if (files?.icon || files?.art || files?.ground) draft.i = await upload();
		files = dropFiles(files, 'icon', 'art', 'card', 'ground');   // já gravados, com nome novo no rascunho
		const list = changes(), sprite = files?.sprite;
		if (sprite) {   // desenho próprio (#941): o arquivo antes, o View quem dá é o servidor
			const file = await EnviarSprite.upload(sel, sprite.set, launcherUrl('sprite'), t => ($('.ie-st').textContent = t));
			list.push(`sp=${sprite.set.kind}.${file}.${sprite.replace}.${draft.m}`);
		}
		const own = ItemEditLive.ownView(draft.w);
		if (!sprite && own && draft.m !== own.c) list.push(`sp=${own.k}.${own.f}.${Number(draft.w)}.${draft.m}`);   // só a camada mudou
		if (!list.length) {
			toast('Nada mudou.', 'warn');
			return false;
		}
		const line = `${isDraft ? 'rasc' : 'set'} ${sel} ${list.join(' ')}`;
		if (line.length > 30000) throw new Error(`Grande demais para um salvamento (${Math.round(line.length / 1024)} KB; o teto é ~30 KB). Salve em partes: texto primeiro, scripts depois.`);
		ficha = JSON.parse(await ItemEditLive.call(line, 15000));
		ItemEditLive.applyFicha(ficha);
		if (sprite && ItemVisual.isTrying(ItemVisual.lookOf(sel)?.fx || 0)) ItemVisual.untry();   // estava provando a prévia, que sai agora
		files = dropFiles(files);
		saved = withScripts(current(sel), ficha);
		draft = { ...saved };
		if (act) Object.assign(act, { saved, draft, ficha, files });
		bonus?.reset();
		novo.note(ficha);
		ok = true;
		toast(isDraft ? 'Rascunho salvo. Ele ainda não existe no jogo: falta clicar em Criar item…' : list.some(x => /^-?[seux]\b/.test(x)) ? 'Salvo. Já vale no jogo; quem está com o item foi recalculado.' : list.every(x => x.startsWith('dr=')) ? 'Salvo. Os monstros já dropam assim, sem reiniciar.' : 'Salvo. Já vale no jogo para todos.', isDraft ? 'warn' : 'ok');
	} catch (error) {
		const msg = error.message || String(error);
		bonus?.showError(msg);
		toast(msg, 'bad');
	} finally {
		busy = false;
		paintFicha();
		paintList();
		showVisual(100);
	}
	return ok;
}
function serverStep(verb, okText) {
	return serverStepWith(`${verb} ${sel}`, okText);
}

// ---------------------------------------------------------------- histórico
const FIELD = { n: 'nome', d: 'descrição', i: 'ícone/arte', a: 'arte', c: 'ClassNum', w: 'View', f: 'desenho próprio', fc: 'camada', s: 'Script', e: 'EquipScript', u: 'UnEquipScript', x: 'dados' };
async function loadHist() {
	const body = $('.ie-hist'), drops = prefs.histOf === 'drops';
	$$('.ie-hsel button').forEach(b => b.classList.toggle('on', b.dataset.h === (drops ? 'drops' : 'item')));
	$('.ie-hwhat').textContent = drops ? 'O que mudou' : 'O que tinha';
	$('.ie-hn').textContent = String(ficha?.h || 0);
	$('.ie-hd').textContent = String(ficha?.dh || 0);
	if (!body || !sel) { body?.replaceChildren(); return; }
	try {
		const id = sel, data = JSON.parse(await ItemEditLive.call(`hist ${sel}`));
		if (drops) await OndeCaiPane.loadNames((line, ms) => ItemEditLive.call(line, ms)).catch(() => {});
		if (id !== sel || drops !== (prefs.histOf === 'drops')) return;
		if (drops) {   // #942: cada linha é um salvamento da aba Onde cai
			body.innerHTML = (data.dr || []).map(([op, at, por, list]) => `<tr><td>${esc(at)} UTC</td><td>${esc(decodeSafe(por)) || '-'}</td>
				<td>${list.slice(0, 8).map(x => esc(OndeCaiPane.opText(x))).join('<br>')}${list.length > 8 ? `<div class="f">e mais ${list.length - 8}</div>` : ''}</td>
				<td class="r nw"><button class="ui-btn sm" data-op="${op}" title="Os drops voltam ao que eram antes deste salvamento">Voltar a antes disto</button></td></tr>`).join('')
				|| '<tr><td colspan="4" class="ui-muted">Nenhuma mudança em Onde cai.</td></tr>';
			return;
		}
		body.innerHTML = (data.d || []).map(([hid, ver, at, por, f]) => {
			const keys = Object.keys(f);
			const what = keys.length ? keys.map(k => `${FIELD[k] || k}${k === 'n' ? `: ${esc(decodeSafe(f[k]))}` : k === 'w' || k === 'c' ? ` ${f[k]}` : k === 'fc' ? ` ${f[k] === 'f' ? 'na frente' : 'atrás'}` : ''}`).join(' · ') : 'original do jogo';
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
	// caixa nova a cada diálogo: a antiga levava junto os ouvintes de clique dos diálogos anteriores (ex.: o da cor pintava ao clicar em [data-k])
	const prev = dlg.querySelector('.box');
	const box = prev.cloneNode(false);
	prev.replaceWith(box);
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
function pickItem(title, onPick, any = false) {   // any: vale também o item aberto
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
			if (!it.identifiedResourceName || (id === sel && !any) || ItemEditLive.stateOf(id) === 0) continue;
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

// ---------------------------------------------------------------- desenho próprio (#941)
/** O View é um desenho próprio que este item já usa no servidor? { n: quantos itens usam, k: 'h' chapéu | 'r' capa | 'a' arma | 'e' escudo }. */
function ownOf(view) {
	const v = ficha?.id === sel ? ficha.vw : null;
	return view && v?.[0] === view ? { n: v[3], k: v[1] } : null;
}
const partKind = look => EnviarSprite.kindOf(look);
/** O desenho do rascunho é de chapéu ('h') ou de capa ('r')? O número do View não diz: cada lugar tem a sua tabela. Vale o lugar que o item
 *  tinha quando o desenho foi escolhido (`draft.vk`, posto pelo viewChanged) ou, sem escolha nova, o que está salvo. */
const drawKind = () => files?.sprite?.set.kind || ItemEditLive.ownView(draft.w)?.k || (!Number(draft.w) ? '' : draft.w !== saved.w && draft.vk || partKind(ItemVisual.lookOf(sel)));
/** Desenho de capa num item de cabeça: o client não tem como mostrar (o contrário funciona, preso à cabeça). */
const capeOnHead = look => partKind(look) === 'h' && drawKind() === 'r';
/** Marcado na cabeça e na Capa ao mesmo tempo: o jogo usa a cabeça. */
const bothPlaces = () => partKind(lookNow()) === 'h' && withDraftLook(() => ItemMeta.get(sel).loc.some(n => /Garment$/.test(n)));
const capeFix = () => (bothPlaces() ? 'na aba Dados, deixe só a Capa marcada, ou envie um de chapéu' : 'envie um de chapéu ou volte a posição para Capa');
let partSeen = null;   // { id, part, cape, sub } da última pintura da ficha
/** A aba Dados mudou: se o tipo ou o lugar do item no corpo mudou, tudo que depende deles acompanha antes de salvar (#1071). */
function dataChanged() {
	const was = partSeen, look = lookNow();
	if (was?.id === sel && was.sub === subText(look)) { paintFoot(); paintCards(); return; }
	if (was?.part !== (look?.part || '')) ItemVisual.untry();   // o que estava provado era do lugar antigo
	paintFicha();
	showVisual();
	if (partSeen?.cape && !was?.cape) toast(`O desenho deste item é de capa e não serve na cabeça. Ele continua no rascunho: ${capeFix()}.`, 'warn');
}
let enviar = null;
/** Desenho que a ponte trouxe para um item que já existe (#1301): espera a ficha do item abrir. id → { set, pics }; sem `set`, só as imagens (#1838). */
const incoming = new Map();
/** A ponte entrega: nada é gravado; o desenho entra no rascunho da ficha quando ela estiver aberta. */
function offer(id, pack) {
	incoming.set(Number(id), pack);
	if (win.__active) takeIncoming();
}
/** A ficha aberta tem um desenho esperando? Entra no rascunho como o "Usar este desenho": só vale depois do Salvar. */
function takeIncoming() {
	const p = act && ficha?.id === sel ? incoming.get(sel) : null;
	if (!p) return;
	incoming.delete(sel);
	if (!p.set) {   // só o ícone e a arte (#1838)
		files = files || { originais: [] };
		files.originais ||= [];
		putPics(p.pics);
		paintFicha();
		setTab('visual');
		toast('Ícone e arte novos no rascunho: confira e Salve para valer.', 'ok');
		return;
	}
	const view = Number(draft.w) || 0, own = ownOf(view);
	const prev = SpritePreview.mount({ kind: p.set.kind, read: k => p.set.read(k) });
	// só este item usa o View próprio: troca o arquivo dele; senão ganha um View novo (o desenho do jogo nunca é tocado)
	useSprite({ set: p.set, prev, replace: own && own.n <= 1 && own.k === p.set.kind ? view : 0, pics: p.pics });
	setTab('visual');
	toast('Desenho novo do Sprite Studio no rascunho: confira a prévia e Salve para valer.', 'ok');
}
/** Ícone, arte e sprite no chão enviados entram no rascunho, com os originais. */
function putPics(pics) {
	for (const k of ['icon', 'art', 'ground']) if (pics[k]) files[k] = pics[k];
	files.originais.push(...pics.originais);
}
/** "Usar este desenho": entra no rascunho; nada vai para o jogo até Salvar. */
function useSprite({ set, prev, replace, pics }) {
	ItemVisual.untry();
	files = dropFiles(files, 'sprite') || { originais: [] };
	files.originais ||= [];
	files.sprite = { set, prev, replace };
	if (!replace) viewChanged();   // trocar o arquivo mantém o View
	if (pics) putPics(pics);
	if (act) act.temp = false;
	paintFicha();
	showVisual();
	toast('Desenho no rascunho: Salve para valer.', 'ok');
}
/** Apaga do PC as versões que ninguém usa. A lista do que está em uso vem do servidor (histórico de todos os itens, rascunhos, Views). */
async function cleanOld() {
	const id = sel;
	if (!id || busy) return;
	if (!(await confirmDialog('Limpar versões antigas?', 'Apaga deste PC as imagens e os desenhos enviados para este item que nenhuma versão do Histórico nem outro item usa. Não dá para desfazer; o que está em uso fica.', 'Limpar'))) return;
	try {
		const { m } = JSON.parse(await ItemEditLive.call(`usados ${id}`));
		let r;
		try {
			r = await fetch(launcherUrl('limpar'), { method: 'POST', cache: 'no-store', body: JSON.stringify({ id, manter: m }), headers: { 'content-type': 'text/plain' } });
		} catch {
			throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC.');
		}
		const data = await r.json().catch(() => ({}));
		if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
		const n = (data.apagados || 0) + (data.desenhos || 0);
		toast(n ? `${n} versão(ões) antiga(s) apagada(s).` : 'Nada para apagar: tudo está em uso.', 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	}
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
	const look = lookNow();
	if (!look?.part || look.part === 'weapon' || look.part === 'shield') {
		toast('Só chapéu e capa escolhem desenho pelo View.', 'warn');
		return;
	}
	const robe = look.part === 'robe';
	const nameOfView = v => ItemEditLive.spriteName(robe, v);
	const box = dialog(`<h3>Escolher um desenho que já existe <small class="ui-muted">${robe ? 'capas' : 'chapéus'}</small></h3>
		<div class="sp-wrap">
			<div class="sp-left">
				<div class="pk-bar"><input class="sp-q" data-ui-search placeholder="Nome de um item com esse desenho, ou o número do View">${galLimitHtml('sp-lim')}</div>
				<div class="sp-flt"><span class="ui-seg sp-grp"><button class="on" data-g="all">Todos</button><button data-g="cos">Costume</button><button data-g="eq">Equipamento</button><button data-g="own" title="Os desenhos que você enviou">Seus</button></span>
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
	// capa também aceita os desenhos de chapéu que você enviou (ficam presos à cabeça)
	const views = [...Object.keys(robe ? RobeTable : HatTable), ...(robe ? Object.keys(HatTable).filter(v => ItemEditLive.ownView(v)) : [])].map(Number).filter(Boolean).sort((a, b) => a - b);
	const grid = box.querySelector('.sp-grid');
	let grp = 'all', pos = 'all', pick = 0;
	const fits = (who, v) => {
		if (grp === 'own' && !ItemEditLive.ownView(v)) return false;
		const all = grp === 'all' || grp === 'own';
		return (all && pos === 'all') || who.some(id => {
			const u = usage(id);
			return (all || (grp === 'cos') === u.costume) && (pos === 'all' || u.pos.has(pos));
		});
	};
	const paint = () => {
		const q = (box.querySelector('.sp-q').value || '').trim().toLowerCase();
		const out = [];
		const max = galMax();
		let total = 0;
		for (const v of views) {
			const who = users.get(v) || [];
			if (!fits(who, v)) continue;
			if (q && !(/^\d+$/.test(q) ? String(v).startsWith(q) : who.some(id => nameOf(id).toLowerCase().includes(q)) || uni(nameOfView(v)).toLowerCase().includes(q))) continue;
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
			t.innerHTML = `${esc(who[0] ? nameOf(who[0]) : ItemEditLive.ownView(v) ? 'Desenho seu' : uni(nameOfView(v)))}<small>View ${v}${who.length > 1 ? ` · ${who.length} itens` : ''}${String(v) === draft.w ? ' · atual' : ''}</small>`;
			c.append(t);
			return c;
		}));
		if (!out.length) grid.innerHTML = '<div class="ui-empty">Nenhum desenho com esse filtro.</div>';
		box.querySelector('.sp-n').textContent = total > out.length ? `Mostrando ${out.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')} desenhos`
			: `${total.toLocaleString('pt-BR')} desenhos`;
	};
	bindGalLimit(box, 'sp-lim', () => paint());
	// prévia ao lado: o item aberto com o View escolhido, só na prévia (nada muda até "Usar este desenho")
	const galVisual = ItemVisual.attach(() => box.querySelector('.sp-stage'), { fail: t => toast(t, 'warn'), view: () => pick || undefined, scope: withDraftLook });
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
			files = dropFiles(files, 'sprite');
			draft.w = String(pick);
			viewChanged();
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
// ---------------------------------------------------------------- modelos da descrição (#1003, plano #1000)
// A barra tem um menu por família (DescModels.FAMILIES); cada modelo escreve a forma que o tooltip reconhece. Modelo com campo abre um
// diálogo com o trecho em código e já pintado. O texto selecionado ao abrir o menu vira o corpo do bloco. Tudo entra pelo typeInto (Ctrl+Z).
let descSel = { a: 0, b: 0 };
function famMenu(btn) {
	const ta = $('.ie-desc');
	if (!ta || ta.disabled) return;
	descSel = { a: ta.selectionStart, b: ta.selectionEnd };
	const fam = btn.dataset.fam;
	const ms = DescModels.MODELS.filter(m => m.fam === fam);
	const r = btn.getBoundingClientRect();
	btn.classList.add('on');
	PopupMenu.open(r.left, r.bottom + 2, [
		{ title: ms.some(m => m.body) && descSel.a !== descSel.b ? `${fam}: o texto selecionado vira o corpo` : fam },
		...ms.map(m => ({ label: m.name, detail: DescModels.sample(m), note: m.count ? `${m.count.toLocaleString('pt-BR')} itens` : '', hint: m.why, action: () => openModel(m) })),
	], { wide: true, onClose: () => btn.classList.remove('on') });
}
const descBody = () => $('.ie-desc').value.slice(descSel.a, descSel.b).replace(/\n+$/, '') || 'Bonus...';
/** Põe o modelo no lugar da seleção guardada: bloco na própria linha; teto (inline) no meio da linha. */
function insertModel(m, f) {
	const ta = $('.ie-desc');
	const { a, b } = descSel;
	let text = m.make(f, descBody());
	if (m.inline) { typeInto(ta, a, b, (a && !/\s$/.test(ta.value.slice(0, a)) ? ' ' : '') + text); return; }
	if (a && ta.value[a - 1] !== '\n') text = '\n' + text;
	if (b >= ta.value.length || ta.value[b] !== '\n') text += '\n';
	typeInto(ta, a, b, text);
}
/** Texto com ^RRGGBB pintado com as cores do tooltip (tema atual). */
/** Tema do tooltip da prévia (Como no jogo / escuro / claro) num elemento: trecho colorido legível como no tooltip. */
function tipLook(el) {
	const t = prefs.tipTheme;
	if (!el) return el;
	if (t === 'dark' || t === 'light') { el.removeAttribute('data-ui-surface'); el.setAttribute('data-ui-theme', t); el.setAttribute('data-ui-skin', globalThis.__uiTheme?.skin?.() || 'padrao'); }
	else globalThis.__uiTheme?.surface?.(el);
	return el;
}
const tipLight = () => (prefs.tipTheme === 'light' ? true : prefs.tipTheme === 'dark' ? false : undefined);
function colorHtml(text, light = tipLight()) {
	let out = '', open = false;
	for (const part of String(text).split(/(\^[0-9a-fA-F]{6})/)) {
		const m = /^\^([0-9a-fA-F]{6})$/.exec(part);
		if (!m) { out += esc(part); continue; }
		if (open) out += '</span>';
		open = m[1] !== '000000';
		if (open) out += `<span style="color:${ItemTooltip.tipColor(m[1], light)}">`;
	}
	return out + (open ? '</span>' : '');
}
// ---------------------------------------------------------------- escolhedor de peças (#1004)
// Peça do conjunto, outra peça, carta ou encantamento: busca por nome ou ID, filtro por encaixe, várias marcadas (na ordem em que
// foram marcadas: "A and B"), encaixe genérico ("equipped Weapon") para a peça. O nome entra como no jogo, sem o "[1]" dos slots.
const PIECE_TABS = [['', 'Todos'], ['arma', 'Arma'], ['elmo', 'Elmo'], ['armadura', 'Armadura'], ['escudo', 'Escudo'], ['capa', 'Capa'],
	['sapato', 'Sapato'], ['acessorio', 'Acessório'], ['sombra', 'Sombra'], ['visual', 'Visual']];
const pieceName = id => nameOf(id).replace(/\s*\[\d\]$/, '');
const slotCache = new Map();
/** Encaixe do item para o filtro: carta, encanto, sombra, visual, elmo, armadura, arma, escudo, capa, sapato, acessorio ou ''. */
function slotOf(id) {
	let v = slotCache.get(id);
	if (v !== undefined) return v;
	const m = ItemMeta.get(id);
	const loc = m?.loc || [];
	v = '';
	if (m?.type === 'Card' || catOf(id) === 'card') v = /\bcard$/i.test(pieceName(id)) ? 'carta' : 'encanto';
	else if (loc.some(n => n.startsWith('Shadow_'))) v = 'sombra';
	else if (loc.some(n => n.startsWith('Costume_'))) v = 'visual';
	else if (loc.some(n => n.startsWith('Head_'))) v = 'elmo';
	else if (loc.includes('Armor')) v = 'armadura';
	else if (loc.includes('Right_Hand') || loc.includes('Both_Hand')) v = 'arma';
	else if (loc.includes('Left_Hand')) v = 'escudo';
	else if (loc.includes('Garment')) v = 'capa';
	else if (loc.includes('Shoes')) v = 'sapato';
	else if (loc.some(n => n.endsWith('Accessory'))) v = 'acessorio';
	slotCache.set(id, v);
	return v;
}
let nameCount = null;   // nome (minúsculo) → quantos itens têm esse nome
function sameName(n) {
	if (!nameCount) {
		nameCount = new Map();
		for (const id of allIds()) { const k = pieceName(id).toLowerCase(); nameCount.set(k, (nameCount.get(k) || 0) + 1); }
	}
	return nameCount.get(n.toLowerCase()) || 0;
}
/** t: items | piece | card | ench. `cur` = nomes já escolhidos; `done(lista)` ao Usar, `back()` ao Voltar. */
function pickPieces(t, cur, done, back) {
	const multi = t === 'items' || t === 'piece';
	let chosen = [...cur];
	let tab = t === 'card' ? 'carta' : t === 'ench' ? 'encanto' : (prefs.pieceTab || '');
	const tabs = t === 'card' ? [['carta', 'Cartas']] : t === 'ench' ? [['encanto', 'Encantamentos']]
		: [...PIECE_TABS, ...(t === 'piece' ? [['slot', 'Encaixe genérico']] : [])];
	const title = { items: 'Peças do conjunto', piece: 'Peça ou encaixe', card: 'Carta', ench: 'Encantamento' }[t];
	const box = dialog(`<h3>${title}</h3>
		<div class="pk-bar"><input class="pp-q" data-ui-search placeholder="Nome ou ID do item">${galLimitHtml('pp-lim')}</div>
		<div class="pp-wrap"><div class="ui-tabs vert pp-tabs">${tabs.map(([k, l]) => `<button data-c="${k}"${k === tab ? ' class="on"' : ''}>${l}</button>`).join('')}</div>
			<div class="pp-list"></div></div>
		<div class="pp-sel"><label>${multi ? 'Escolhidas' : 'Escolhida'}</label><span class="md-chips pp-chips"></span></div>
		<div class="hint">${t === 'items' ? 'Marque na ordem em que devem aparecer ("A and B"). O nome entra exatamente como no jogo.'
		: t === 'piece' ? 'Um item pelo nome ou um encaixe genérico: o tooltip usa a peça vestida ali.' : 'O nome entra exatamente como no jogo.'}</div>
		<div class="acts"><span class="hint pp-n"></span><span class="grow"></span><button class="ui-btn ghost" data-a="back">Voltar</button><button class="ui-btn pri" data-a="use">Usar</button></div>`, 'wide');
	const list = box.querySelector('.pp-list');
	const paintSel = () => {
		box.querySelector('.pp-chips').innerHTML = chosen.length ? chosen.map((n, i) => `<span class="ui-chip on">${esc(n)}<span class="x" data-x="${i}" title="Tirar">✕</span></span>`).join('')
			: '<span class="ph">nada escolhido</span>';
		box.querySelector('[data-a="use"]').disabled = !chosen.length;
		list.querySelectorAll('.pp-row').forEach(rw => rw.classList.toggle('on', chosen.includes(rw.dataset.n)));
	};
	const row = (n, html) => {
		const rw = document.createElement('div');
		rw.className = 'pp-row' + (chosen.includes(n) ? ' on' : '');
		rw.dataset.n = n;
		rw.innerHTML = html;
		return rw;
	};
	const paint = () => {
		const q = (box.querySelector('.pp-q').value || '').trim().toLowerCase();
		lazyGal.disconnect();
		if (tab === 'slot') {
			list.replaceChildren(...DescModels.SLOTS.filter(v => !q || v.toLowerCase().includes(q))
				.map(v => row(v, `<span class="nm">${esc(v)}</span><span class="tg">a peça vestida ali</span>`)));
			box.querySelector('.pp-n').textContent = '';
			return;
		}
		const max = galMax();
		const out = [];
		let total = 0;
		for (const id of allIds()) {
			const sl = slotOf(id);
			if (!sl || (tab && sl !== tab) || (!tab && (sl === 'carta' || sl === 'encanto'))) continue;
			if (q && !(/^\d+$/.test(q) ? String(id).startsWith(q) : nameOf(id).toLowerCase().includes(q))) continue;
			total++;
			if (out.length < max) out.push(id);
		}
		const lbl = Object.fromEntries(PIECE_TABS);
		list.replaceChildren(...out.map(id => {
			const n = pieceName(id);
			const dup = sameName(n);
			const rw = row(n, `<span class="nm"></span>${/ and /i.test(n) ? '<span class="wr" title="O tooltip separa as peças por &quot;and&quot;: confira na prévia">tem "and" no nome</span>' : ''}${dup > 1 ? `<span class="wr" title="Vários itens com o mesmo nome: o tooltip acende com qualquer um deles">${dup} com esse nome</span>` : ''}<span class="tg">${lbl[slotOf(id)] || ''}</span><span class="id">#${id}</span>`);
			rw.querySelector('.nm').textContent = n;
			const ph = slotPlace(id);
			rw.prepend(ph);
			lazyGal.observe(ph);
			return rw;
		}));
		box.querySelector('.pp-n').textContent = total > out.length ? `Mostrando ${out.length.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}: busque ou mostre mais.`
			: `${total.toLocaleString('pt-BR')} ${total === 1 ? 'item' : 'itens'}`;
	};
	let tm = 0;
	box.querySelector('.pp-q').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(paint, 150); });
	bindGalLimit(box, 'pp-lim', paint);
	dialogLeave = () => lazyGal.disconnect();
	box.addEventListener('click', e => {
		const tb = e.target.closest('.pp-tabs button');
		if (tb) {
			tab = tb.dataset.c;
			if (multi && tab !== 'slot') { prefs.pieceTab = tab; prefs.save?.(); }
			box.querySelectorAll('.pp-tabs button').forEach(x => x.classList.toggle('on', x === tb));
			paint();
			return;
		}
		const x = e.target.closest('[data-x]');
		if (x) { chosen.splice(Number(x.dataset.x), 1); paintSel(); return; }
		const rw = e.target.closest('.pp-row');
		if (rw) {
			const n = rw.dataset.n;
			chosen = multi ? (chosen.includes(n) ? chosen.filter(v => v !== n) : [...chosen, n]) : [n];
			paintSel();
			return;
		}
		if (e.target.closest('[data-a="back"]')) { closeDialog(); back(); }
		if (e.target.closest('[data-a="use"]') && chosen.length) { closeDialog(); done(chosen); }
	});
	box.addEventListener('dblclick', e => { const rw = e.target.closest('.pp-row'); if (rw && !multi) { closeDialog(); done([rw.dataset.n]); } });
	paint();
	paintSel();
	box.querySelector('.pp-q').focus();
}

// ---------------------------------------------------------------- escolhedores de skill e de classe (#1005, #1006)
/**
 * Base dos dois: lista de grupos à esquerda (com títulos), busca, lista de linhas, marcados embaixo, Voltar/Usar.
 * o = { title, side: [{ title } | { k, label }], key (aba inicial), rows(key, q) → [{ k, html } | { head }], multi, cur, hint,
 *       place (texto da busca), onTab(key), done(lista), back() }
 */
function pickFrom(o) {
	let key = o.key;
	let chosen = [...o.cur];
	const box = dialog(`<h3>${esc(o.title)}</h3>
		<div class="pk-bar"><input class="pp-q" data-ui-search placeholder="${esc(o.place)}"></div>
		<div class="pp-wrap"><div class="pp-side">${o.sideFind ? `<input class="ui-input pp-sq" data-ui-search placeholder="${esc(o.sideFind)}">` : ''}<div class="ui-tabs vert pp-tabs">${o.side.map(x => (x.title ? `<div class="grp">${esc(x.title)}</div>`
			: `<button data-c="${esc(x.k)}"${x.k === key ? ' class="on"' : ''}>${esc(x.label)}</button>`)).join('')}</div></div><div class="pp-list"></div></div>
		<div class="pp-sel"><label>${o.multi ? 'Escolhidas' : 'Escolhida'}</label><span class="md-chips pp-chips"></span></div>
		<div class="hint">${o.hint}</div>
		<div class="acts"><span class="hint pp-n"></span><span class="grow"></span><button class="ui-btn ghost" data-a="back">Voltar</button><button class="ui-btn pri" data-a="use">Usar</button></div>`, 'wide');
	const list = box.querySelector('.pp-list');
	const paintSel = () => {
		box.querySelector('.pp-chips').innerHTML = chosen.length ? chosen.map((n, i) => `<span class="ui-chip on">${esc(n)}<span class="x" data-x="${i}" title="Tirar">✕</span></span>`).join('')
			: '<span class="ph">nada escolhido</span>';
		box.querySelector('[data-a="use"]').disabled = !chosen.length;
		list.querySelectorAll('.pp-row[data-n]').forEach(rw => rw.classList.toggle('on', chosen.includes(rw.dataset.n)));
	};
	const paint = () => {
		const q = (box.querySelector('.pp-q').value || '').trim().toLowerCase();
		const rows = o.rows(key, q);
		let n = 0;
		list.replaceChildren(...rows.map(x => {
			const rw = document.createElement('div');
			if (x.head) { rw.className = 'pp-row pp-h'; rw.textContent = x.head; return rw; }
			n++;
			rw.className = 'pp-row' + (chosen.includes(x.k) ? ' on' : '');
			rw.dataset.n = x.k;
			rw.innerHTML = x.html;
			x.after?.(rw);
			return rw;
		}));
		box.querySelector('.pp-n').textContent = `${n.toLocaleString('pt-BR')} ${q ? 'achados' : ''}`.trim();
	};
	let tm = 0;
	box.querySelector('.pp-q').addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(paint, 150); });
	// filtro da lista da esquerda (classes): esconde as que não batem e o título do grupo que ficou vazio
	box.querySelector('.pp-sq')?.addEventListener('input', e => {
		const q = e.target.value.trim().toLowerCase();
		let grp = null, any = false;
		const close = () => { if (grp) grp.hidden = !any; };
		for (const n of box.querySelectorAll('.pp-tabs > *')) {
			if (n.classList.contains('grp')) { close(); grp = n; any = false; continue; }
			n.hidden = !!q && !n.textContent.toLowerCase().includes(q);
			if (!n.hidden) any = true;
		}
		close();
	});
	box.addEventListener('click', e => {
		const tb = e.target.closest('.pp-tabs button');
		if (tb) {
			key = tb.dataset.c;
			o.onTab?.(key);
			box.querySelectorAll('.pp-tabs button').forEach(x => x.classList.toggle('on', x === tb));
			box.querySelector('.pp-q').value = '';
			paint();
			return;
		}
		const x = e.target.closest('[data-x]');
		if (x) { chosen.splice(Number(x.dataset.x), 1); paintSel(); return; }
		const rw = e.target.closest('.pp-row[data-n]');
		if (rw) {
			const n = rw.dataset.n;
			chosen = o.multi ? (chosen.includes(n) ? chosen.filter(v => v !== n) : [...chosen, n]) : [n];
			paintSel();
			return;
		}
		if (e.target.closest('[data-a="back"]')) { closeDialog(); o.back(); }
		if (e.target.closest('[data-a="use"]') && chosen.length) { closeDialog(); o.done(chosen); }
	});
	box.addEventListener('dblclick', e => { const rw = e.target.closest('.pp-row[data-n]'); if (rw && !o.multi) { closeDialog(); o.done([rw.dataset.n]); } });
	paint();
	paintSel();
	o.onBox?.(box);
	scrollInside(box.querySelector('.pp-tabs'), box.querySelector('.pp-tabs button.on'), { center: true });
	box.querySelector('.pp-q').focus();
}

const skillName = id => String(SkillInfo[id]?.SkillName || '');
const jobName = id => (ItemVisual.allJobs?.() || []).find(j => j[1] === id)?.[0] || `Classe ${id}`;
/** Skills da árvore da classe (só as dela, sem as herdadas), na ordem da janela de skills. */
function skillsOf(job) {
	const t = SkillTreeView[job];
	if (!t) return [];
	return Object.keys(t).filter(k => /^\d+$/.test(k)).map(Number).sort((a, b) => t[a] - t[b]).filter(id => skillName(id));
}
/** Ícone da skill (mesmo arquivo da janela de skills). */
function skillImg(rw, id) {
	const file = SkillInfo[id]?.Name;
	const img = document.createElement('img');
	img.className = 'sk';
	img.alt = '';
	rw.prepend(img);
	if (file) Client.loadFile(`${DB.INTERFACE_PATH}item/${file}.bmp`, url => { if (typeof url === 'string') img.src = url; });
}
/** #1005: skill pela árvore da classe (a da classe, depois as herdadas), ou busca em todas. Entra o nome exato do SkillInfo. */
function pickSkill(cur, done, back) {
	const side = [];
	for (const g of ItemVisual.jobGroups?.() || []) {
		// a 3ª classe vem duas vezes (normal e transcendental, mesmo nome): fica a transcendental, que herda mais (Lord Knight...)
		const byName = new Map();
		for (const j of g.list) if (SkillTreeView[j[1]]) byName.set(j[0], j);
		const list = [...byName.values()].sort((a, b) => a[0].localeCompare(b[0]));   // A-Z dentro do nível
		if (!list.length) continue;
		side.push({ title: g.group }, ...list.map(([n, id]) => ({ k: String(id), label: n })));
	}
	const row = (id, extra = '') => ({ k: skillName(id), html: `<span class="nm">${esc(skillName(id))}</span>${extra}<span class="tg">Nv máx ${Number(SkillInfo[id]?.MaxLv) || '?'}</span>`,
		after: rw => { skillImg(rw, id); rw.dataset.tipSkill = String(id); } });
	pickFrom({
		title: 'Skill', side, sideFind: 'Filtrar classes',
		onBox: b => SkillTooltip.delegate(b, '[data-tip-skill]', n => +n.dataset.tipSkill),   // tooltip da skill no hover (#1005)
		key: String(prefs.skillJob || 4252), multi: false, cur: cur ? [cur] : [], place: 'Buscar skill em todas as classes',
		hint: 'Escolha a classe à esquerda: primeiro as skills dela, depois as que ela herda. O nome entra exatamente como no jogo.',
		onTab: k => { prefs.skillJob = Number(k); prefs.save?.(); },
		rows: (k, q) => {
			if (q) {
				const out = [];
				const seen = new Set();
				for (const id of Object.keys(SkillInfo).map(Number)) {
					const n = skillName(id);
					if (!n || seen.has(n) || !n.toLowerCase().includes(q)) continue;
					seen.add(n);
					out.push(row(id, `<span class="id">#${id}</span>`));
					if (out.length >= 200) break;
				}
				return out;
			}
			const out = [];
			const seen = new Set();
			for (let j = Number(k), guard = 0; j !== null && j !== undefined && SkillTreeView[j] && guard < 16; j = SkillTreeView[j].beforeJob, guard++) {
				const ids = skillsOf(j).filter(id => !seen.has(skillName(id)));
				if (!ids.length) continue;
				out.push({ head: guard ? `Herdadas de ${jobName(j)}` : `Skills de ${jobName(j)}` });
				for (const id of ids) { seen.add(skillName(id)); out.push(row(id)); }
			}
			return out;
		},
		done: list => done(list[0]), back,
	});
}

/** #1006: famílias ("Swordman classes" = a família inteira, pelo mapid do tooltip) e classes avulsas, várias de uma vez. */
const FAMILY_SKIP = /^(NOVICE_HIGH|BABY.*|.*_HIGH|.*_T|GANGSI|WEDDING|XMAS|SUMMER2?|HANBOK|OKTOBERFEST|DEATH_KNIGHT|DARK_COLLECTOR|DRUID|KARNOS|ALITEA)$/;
const FAMILY_NAME = { BARDDANCER: 'Bard', MINSTRELWANDERER: 'Minstrel', CLOWNGYPSY: 'Clown', KAGEROUOBORO: 'Kagerou', SHINKIROSHIRANUI: 'Shinkiro' };
let familyCache = null;
function families() {
	if (familyCache) return familyCache;
	const out = { base: [], second: [] };
	for (const k of ['NOVICE', 'SWORDMAN', 'MAGE', 'ARCHER', 'ACOLYTE', 'MERCHANT', 'THIEF', 'TAEKWON', 'GUNSLINGER', 'NINJA', 'SUMMONER', 'SUPER_NOVICE',
		'KNIGHT', 'WIZARD', 'HUNTER', 'PRIEST', 'BLACKSMITH', 'ASSASSIN', 'CRUSADER', 'SAGE', 'BARDDANCER', 'MONK', 'ALCHEMIST', 'ROGUE',
		'STAR_GLADIATOR', 'SOUL_LINKER', 'REBELLION', 'KAGEROUOBORO', 'SPIRIT_HANDLER']) {
		const m = ItemMeta.mapidOf(k);
		if (m === undefined || FAMILY_SKIP.test(k)) continue;
		const name = FAMILY_NAME[k] || k.toLowerCase().replace(/(^|_)(\w)/g, (x, a, b) => (a ? ' ' : '') + b.toUpperCase());
		(m < 256 ? out.base : out.second).push(`${name} classes`);
	}
	return (familyCache = out);
}
function pickClasses(cur, done, back) {
	const fam = families();
	const groups = ItemVisual.jobGroups?.() || [];
	const side = [{ title: 'Famílias' }, { k: 'f1', label: 'Classes de base' }, { k: 'f2', label: 'A partir da 2ª' }, { title: 'Classes avulsas' },
		...groups.map(g => ({ k: `g:${g.group}`, label: g.group }))];
	const lock = id => (id in (ItemVisual.SEX_LOCK || {}) ? `<span class="tg">${ItemVisual.SEX_LOCK[id] ? 'só masculino' : 'só feminino'}</span>` : '');
	pickFrom({
		title: 'Classes', side, key: prefs.classTab || 'f1', multi: true, cur, place: 'Buscar classe',
		hint: '"Swordman classes" vale para a família inteira (Swordman, Knight, Crusader e as evoluções). Marque na ordem do texto ("A and B").',
		onTab: k => { prefs.classTab = k; prefs.save?.(); },
		rows: (k, q) => {
			const famRow = n => ({ k: n, html: `<span class="nm">${esc(n)}</span><span class="tg">a família inteira</span>` });
			const oneRow = ([n, id]) => ({ k: n, html: `<span class="nm">${esc(n)}</span>${lock(id)}<span class="id">#${id}</span>` });
			if (q) {
				return [...[...fam.base, ...fam.second].filter(n => n.toLowerCase().includes(q)).map(famRow),
					...groups.flatMap(g => g.list).filter(([n]) => n.toLowerCase().includes(q)).map(oneRow)];
			}
			if (k === 'f1') return fam.base.map(famRow);
			if (k === 'f2') return fam.second.map(famRow);
			return (groups.find(g => `g:${g.group}` === k)?.list || []).map(oneRow);
		},
		done, back,
	});
}

// ---------------------------------------------------------------- conferir o padrão da descrição (#1007)
// Avisos da descrição em edição: condição que o tooltip não reconhece, nome de peça/carta que não existe, skill desconhecida, cor
// aberta, separador fora do padrão, ficha no meio. "Ir" seleciona a linha; "Corrigir" troca pelo texto certo (entra no Ctrl+Z).
// A mesma regra roda em todos os itens para o filtro "Fora do padrão" da lista (em lotes, sem travar).
const SEP = '_______________________';
const COND = /^(?:for each|for every|every|per)\b|refine level|base level|job level|\bgrade\b|upgrade level|^(?:when|if)\s+(?:equipped|compounded|enchanted|worn)\b/i;
const NAME_CTX = /^(?:when equipped|when compounded|when enchanted|(?:if\s+)?(?:the\s+)?refine levels? of|if the|for each.*refine levels? of)/i;
const GENERIC = /^(?:weapon|armor|headgear|shield|garment|shoes|footgear|accessory|equipment|equipped \w+|enchanted \w+)$/i;
let itemNames = null, skillNames = null;
function nameSets() {
	if (!itemNames) {
		itemNames = new Set();
		for (const id of allIds()) itemNames.add(pieceName(id).toLowerCase());
		skillNames = new Set(Object.values(SkillInfo).map(v => String(v?.SkillName || '').toLowerCase()).filter(Boolean));
	}
	return itemNames;
}
function lev(x, y) {
	const d = Array.from({ length: y.length + 1 }, (_, i) => i);
	for (let i = 1; i <= x.length; i++) {
		let p = d[0];
		d[0] = i;
		for (let j = 1; j <= y.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (x[i - 1] === y[j - 1] ? 0 : 1)); p = t; }
	}
	return d[y.length];
}
/** Item de nome mais parecido (só para sugerir): menor distância entre os que começam igual. */
function nearestItem(n) {
	const l = n.toLowerCase(), pre = l.slice(0, 3);
	let best = null, bd = 1e9;
	for (const id of allIds()) {
		const k = pieceName(id).toLowerCase();
		if (!k.startsWith(pre) || Math.abs(k.length - l.length) > 6) continue;
		const d = lev(l, k);
		if (d < bd) { bd = d; best = pieceName(id); }
	}
	return bd <= Math.max(3, l.length / 4) ? best : null;
}
/** Avisos da descrição: [{ i, at, len, raw, msg, sev ('warn'|'info'), fix?, all? }]. `quick` = só sim/não (lista): sem sugestão de nome. */
function lintDesc(text, quick = false) {
	const out = [];
	const names = nameSets();
	const lines = String(text || '').split('\n');
	let off = 0;
	lines.forEach((raw, i) => {
		const t = raw.replace(/\^[0-9a-fA-F]{6}/g, '').trim();
		const L = { i, at: off, len: raw.length, raw };
		off += raw.length + 1;
		if (/\s+$/.test(raw) && raw.trim()) out.push({ ...L, sev: 'info', msg: 'Espaço no fim da linha.', fix: raw.replace(/\s+$/, '') });
		const lastOpen = raw.search(/\^(?!000000)[0-9a-fA-F]{6}(?:(?!\^000000).)*$/);
		if (lastOpen >= 0) out.push({ ...L, sev: 'info', msg: 'Cor aberta sem ^000000: pinta o resto da linha.', fix: `${raw}^000000` });
		if (/\^(?![0-9a-fA-F]{6})/.test(raw)) out.push({ ...L, sev: 'warn', msg: 'Código de cor inválido (são 6 dígitos hexadecimais depois do ^).' });
		if (/^_{5,}$/.test(t) && t !== SEP) out.push({ ...L, sev: 'info', sep: 1, msg: `Separador com ${t.length} traços (o padrão tem 23).`, fix: SEP });
		if (/upgrade level/i.test(t)) out.push({ ...L, sev: 'warn', msg: '"Upgrade level" é refino: o tooltip só entende "Refine Level".', fix: raw.replace(/upgrade level/gi, 'Refine Level') });
		if (/^when equipped (?:together )?with\s+.+[^:]$/i.test(t) && !/,\s+(?:will|this|it)\b|\.$/.test(t)) {
			out.push({ ...L, sev: 'warn', msg: 'Conjunto sem ":" no fim: o tooltip não acende o bloco.', fix: raw.replace(/\s*$/, ':') });
		}
		const kind = t && ItemTooltip.headKind(t);
		if (t && /:\s*$/.test(t) && COND.test(t) && (!kind || kind === 'neutral')) {
			out.push({ ...L, sev: 'warn', msg: kind === 'neutral' ? 'Refino de outra peça escrito de um jeito que o tooltip não entende.' : 'Parece uma condição, mas o tooltip não reconhece essa escrita. Use um modelo da barra.' });
		}
		if (NAME_CTX.test(t)) {
			for (const m of raw.matchAll(/\^990099([^^]+)\^000000/g)) {
				const n = m[1].replace(/\s*\[\d\]$/, '').trim();
				if (!n || GENERIC.test(n) || names.has(n.toLowerCase())) continue;
				const near = quick ? null : nearestItem(n);
				out.push({ ...L, sev: 'warn', msg: `"${n}" não existe no jogo${near ? `. Parecido: ${near}` : ''}.`, fix: near ? raw.replace(m[0], `^990099${near}^000000`) : undefined });
			}
		}
		for (const m of raw.matchAll(/\^009900([^^]+)\^000000/g)) {
			const n = m[1].trim(), l = n.toLowerCase();
			if (skillNames.has(l)) continue;
			if (names.has(l)) out.push({ ...L, sev: 'info', msg: `"${n}" é um item, mas está com a cor de skill (^009900); item vai em ^990099.`, fix: raw.replace(m[0], `^990099${m[1]}^000000`) });
			else out.push({ ...L, sev: 'info', msg: `Skill "${n}" não encontrada no jogo (confira a escrita).` });
		}
	});
	const blocks = String(text || '').split(/\n_{5,}\n/);
	if (blocks.slice(0, -2).some(b => /\^0000CCType:/i.test(b))) out.push({ i: -1, sev: 'info', msg: 'A ficha (Type, Weight…) está no meio; no padrão ela fica no fim.' });
	const seps = out.filter(x => x.sep);
	if (seps.length > 1) {
		const all = lines.map(l => (/^_{5,}$/.test(l.replace(/\^[0-9a-fA-F]{6}/g, '').trim()) ? SEP : l)).join('\n');
		return [...out.filter(x => !x.sep), { ...seps[0], msg: `${seps.length} separadores com tamanho diferente do padrão (23 traços).`, all, fix: SEP }];
	}
	return out;
}
let lintNow = [];
function paintLint() {
	const ta = $('.ie-desc');
	lintNow = sel && draft ? lintDesc(ta?.value ?? draft.d) : [];
	const n = lintNow.length;
	const c = $('.ie-nchk');
	if (c) { c.textContent = n; c.classList.toggle('bad', lintNow.some(x => x.sev === 'warn')); }
	if (rtab !== 'chk') return;
	const box = $('.ie-lint');
	box.innerHTML = !sel ? '<div class="ui-empty">Escolha um item na lista.</div>' : n ? lintNow.map((x, k) => `<div class="li ${x.sev === 'info' ? 'info' : ''}">
		<span>${x.i >= 0 ? `<b>Linha ${x.i + 1}:</b> ` : ''}${esc(x.msg)}</span>
		<span class="b">${x.i >= 0 ? `<button class="ui-btn sm" data-go="${k}">Ir</button>` : ''}${x.fix !== undefined ? `<button class="ui-btn sm pri" data-fix="${k}">${x.all ? 'Corrigir todos' : 'Corrigir'}</button>` : ''}</span>
		${x.raw !== undefined ? `<code>${esc(x.raw)}</code>` : ''}</div>`).join('')
		: '<div class="okmsg">✓ Tudo no padrão: cada condição é reconhecida pelo tooltip.</div>';
}
function lintClick(e) {
	const g = e.target.closest('[data-go]'), f = e.target.closest('[data-fix]');
	const x = lintNow[Number((g || f)?.dataset.go ?? (g || f)?.dataset.fix)];
	if (!x) return;
	const ta = $('.ie-desc');
	if (g) {
		ta.focus();
		ta.setSelectionRange(x.at, x.at + x.len);
		const lh = parseFloat(getComputedStyle(ta).lineHeight) || 16;
		ta.scrollTop = Math.max(0, x.i * lh - ta.clientHeight / 3);
	}
	if (f) { if (x.all) typeInto(ta, 0, ta.value.length, x.all); else typeInto(ta, x.at, x.at + x.len, x.fix); }
}
// filtro "Fora do padrão" da lista: todos os itens, em lotes de 300 por quadro
let lintIds = null, lintRunning = false;
function scanLint() {
	if (lintRunning) return;
	lintRunning = true;
	const list = allIds();
	const found = new Set();
	let k = 0;
	const step = () => {
		const end = Math.min(list.length, k + 300);
		for (; k < end; k++) {
			const d = DB.getItemInfo(list[k]).identifiedDescriptionName;
			if (d && lintDesc(d, true).some(x => x.sev === 'warn')) found.add(list[k]);
		}
		const n = $('.ie-chips [data-n="lint"]');
		if (n) n.textContent = `${Math.round((k / list.length) * 100)}%`;
		if (k < list.length) { setTimeout(step, 0); return; }
		lintIds = found;
		lintRunning = false;
		sortedFor = '';
		paintList();
	};
	setTimeout(step, 0);
}

// ---------------------------------------------------------------- exemplos (#1008)
// Modelos por família com itens do jogo que escrevem assim: primeiro os conferidos (DescModels.ex), depois os que o mesmo `rx` acha
// nas descrições (uma varredura por família, guardada). "Abrir no editor" abre o item; "Usar este modelo" abre o diálogo do modelo.
let exFam = 'Refino';
const exFound = new Map();   // modelo → [{ id, at }]
function examplesOf(fam) {
	const ms = DescModels.MODELS.filter(m => m.fam === fam && !exFound.has(m.id));
	if (!ms.length) return;
	const got = new Map(ms.map(m => [m.id, []]));
	const linesOf = id => String(DB.getItemInfo(id).identifiedDescriptionName || '').split('\n');
	const hit = (m, id) => { const ls = linesOf(id); const at = ls.findIndex(l => m.rx.test(l.replace(/\^[0-9a-fA-F]{6}/g, '').trim())); return at; };
	for (const m of ms) for (const id of m.ex) { const at = hit(m, id); if (at >= 0) got.get(m.id).push({ id, at }); }
	const names = new Set();
	for (const id of allIds()) {
		if (ms.every(m => got.get(m.id).length >= 3)) break;
		const d = DB.getItemInfo(id).identifiedDescriptionName;
		if (!d) continue;
		const ls = String(d).split('\n');
		for (const m of ms) {
			const g = got.get(m.id);
			if (g.length >= 3 || g.some(x => x.id === id)) continue;
			const nm = nameOf(id);
			if (names.has(`${m.id}:${nm}`)) continue;
			const at = ls.findIndex(l => m.rx.test(l.replace(/\^[0-9a-fA-F]{6}/g, '').trim()));
			if (at >= 0) { g.push({ id, at }); names.add(`${m.id}:${nm}`); }
		}
	}
	for (const [k, v] of got) exFound.set(k, v);
}
function exBlock(id, at) {
	const ls = String(DB.getItemInfo(id).identifiedDescriptionName || '').split('\n');
	let b = at + 1;
	while (b < ls.length && b - at < 6 && !/^_{5,}$/.test(ls[b].replace(/\^[0-9a-fA-F]{6}/g, '').trim())) b++;
	return ls.slice(at, b).join('\n');
}
function paintExamples() {
	const fams = $('.ex-fams'), list = $('.ex-list');
	if (!fams || !list) return;
	fams.innerHTML = DescModels.FAMILIES.map(f => `<button data-f="${esc(f)}"${f === exFam ? ' class="on"' : ''}>${esc(f)}</button>`).join('');
	examplesOf(exFam);
	list.innerHTML = DescModels.MODELS.filter(m => m.fam === exFam).map(m => `<div class="mdl"><div class="mh"><b>${esc(m.name)}</b><small>${m.count.toLocaleString('pt-BR')} itens</small></div>
		<div class="why">${esc(m.why)}</div>
		${(exFound.get(m.id) || []).map(x => `<div class="exi"><div class="eh"><b>${esc(nameOf(x.id))}</b><span class="xid">#${x.id}</span><span class="grow"></span><button class="ui-btn sm" data-open="${x.id}">Abrir no editor</button></div>${colorHtml(exBlock(x.id, x.at))}</div>`).join('')
		|| '<div class="why">Nenhum item do jogo escreve assim.</div>'}
		<div class="acts"><span class="grow"></span><button class="ui-btn sm pri" data-use="${m.id}">Usar este modelo</button></div></div>`).join('');
	list.querySelectorAll('.exi').forEach(tipLook);   // trechos com o tema do tooltip da prévia
}
function exClick(e) {
	const fb = e.target.closest('.ex-fams button');
	if (fb) { exFam = fb.dataset.f; paintExamples(); $('.ex-list').scrollTop = 0; return; }
	const o = e.target.closest('[data-open]');
	if (o) { select(Number(o.dataset.open), 'texto', 'keep'); return; }   // aba nova (#1012): o item de agora fica como estava
	const u = e.target.closest('[data-use]');
	if (u && sel && draft) {
		const ta = $('.ie-desc');
		descSel = { a: ta.selectionStart, b: ta.selectionEnd };
		openModel(DescModels.byId[u.dataset.use]);
	}
}
let rtab = 'prev';
function setRtab(r) {
	rtab = r;
	$$('.ie-rtabs > button').forEach(b => b.classList.toggle('on', b.dataset.r === r));
	$$('.ie-rp').forEach(p => (p.hidden = p.dataset.r !== r));
	if (r === 'ex') paintExamples();
	if (r === 'chk') paintLint();
	if (r === 'prev') paintTip();
}

/** Diálogo do modelo: campos, trecho em código e pintado; Inserir (ou Enter) escreve no texto. `f` volta preenchido do escolhedor. */
function openModel(m, f = DescModels.defaults(m)) {
	if (!m.fields.length) { insertModel(m, f); return; }
	const seg = (x, list, cls = '') => `<span class="ui-seg ${cls}" data-k="${x.k}">${list.map(v => `<button class="${v === f[x.k] ? 'on' : ''}" data-v="${v}">${v}</button>`).join('')}</span>`;
	const field = x => {
		switch (x.t) {
			case 'num': return `<input class="ui-input" type="number" data-k="${x.k}" value="${esc(f[x.k])}">`;
			case 'text': return `<input class="ui-input md-txt" data-k="${x.k}" value="${esc(f[x.k])}">`;
			case 'stat': return seg(x, DescModels.STATS, 'md-stats');
			case 'grade': return seg(x, DescModels.GRADES);
			case 'sel': return seg(x, x.o);
			case 'skill': return `<span class="md-chips" data-k="${x.k}"></span><button class="ui-btn sm" data-pick="${x.k}" data-t="skill">Escolher skill…</button>`;
			case 'classes': return `<span class="md-chips" data-k="${x.k}"></span><button class="ui-btn sm" data-pick="${x.k}" data-t="classes">Escolher classes…</button>`;
			default: return `<span class="md-chips" data-k="${x.k}"></span><button class="ui-btn sm" data-pick="${x.k}" data-t="${x.t}">${{ card: 'Escolher carta…', ench: 'Escolher encantamento…', piece: 'Escolher peça ou encaixe…' }[x.t] || 'Escolher peças…'}</button>`;
		}
	};
	const box = dialog(`<h3>${esc(m.fam)}: ${esc(m.name)}</h3>
		<div class="hint">${esc(m.why)}${m.body ? (descSel.a !== descSel.b ? ' As linhas selecionadas viram o corpo.' : ' Sem seleção: o corpo entra como "Bonus..." para você trocar.') : ''}</div>
		<div class="md-f">${m.fields.map(x => `<div class="md-row"><label>${esc(x.l)}</label>${field(x)}</div>`).join('')}</div>
		<div class="hint">Vai entrar assim:</div><pre class="md-snip"></pre><div class="md-rend"></div>
		<div class="hint md-miss">&nbsp;</div>
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok">Inserir</button></div>`, 'sm');
	const need = m.fields.filter(x => DescModels.PICKED.has(x.t));
	const missing = () => need.filter(x => !(Array.isArray(f[x.k]) ? f[x.k].length : String(f[x.k] || '').trim()));
	const paint = () => {
		for (const x of need) {
			const c = box.querySelector(`.md-chips[data-k="${x.k}"]`);
			const vals = Array.isArray(f[x.k]) ? f[x.k] : (f[x.k] ? [f[x.k]] : []);
			if (c) c.innerHTML = vals.length ? vals.map((n, i) => `<span class="ui-chip on">${esc(n)}<span class="x" data-x="${x.k}:${i}" title="Tirar">✕</span></span>`).join('') : '<span class="ph">nada escolhido</span>';
		}
		const miss = missing();
		const shown = { ...f };
		for (const x of miss) shown[x.k] = x.t === 'skill' ? `<${x.l.toLowerCase()}>` : [`<${x.l.toLowerCase()}>`];
		const txt = m.make(shown, descBody());
		box.querySelector('.md-snip').textContent = txt;
		tipLook(box.querySelector('.md-rend')).innerHTML = colorHtml(txt);
		box.querySelector('[data-a="ok"]').disabled = miss.length > 0;
		box.querySelector('.md-miss').textContent = miss.length ? `Falta: ${miss.map(x => x.l).join(', ')}.` : '\u00a0';
	};
	const ok = () => { if (missing().length) return; closeDialog(); insertModel(m, f); };
	box.addEventListener('input', e => {
		const k = e.target.dataset.k;
		if (!k) return;
		f[k] = e.target.type === 'number' ? Number(e.target.value) : e.target.dataset.list ? e.target.value.split(',').map(v => v.trim()).filter(Boolean) : e.target.value;
		paint();
	});
	box.addEventListener('click', e => {
		const sb = e.target.closest('.ui-seg button');
		if (sb) { const sg = sb.parentElement; sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sb)); f[sg.dataset.k] = sb.dataset.v; paint(); return; }
		const x = e.target.closest('[data-x]');
		if (x) { const [k, i] = x.dataset.x.split(':'); if (Array.isArray(f[k])) f[k].splice(Number(i), 1); else f[k] = ''; paint(); return; }
		const pk = e.target.closest('[data-pick]');
		if (pk) {
			const k = pk.dataset.pick;
			const t = pk.dataset.t;
			if (t === 'skill') pickSkill(f[k], v => openModel(m, { ...f, [k]: v }), () => openModel(m, f));
			else if (t === 'classes') pickClasses(f[k], list => openModel(m, { ...f, [k]: list }), () => openModel(m, f));
			else pickPieces(t, f[k], list => openModel(m, { ...f, [k]: list }), () => openModel(m, f));
			return;
		}
		if (e.target.closest('[data-a="no"]')) closeDialog();
		if (e.target.closest('[data-a="ok"]')) ok();
	});
	box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ok(); } });
	paint();
	box.querySelector('input, .ui-seg button.on, [data-pick]')?.focus();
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
		if (sel && act) { files = null; saved = current(sel); draft = { ...saved }; activate(act); }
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
/** Imagem do PC (#926): pelo menu ("Do meu PC…") ou arrastada até o quadro. Qualquer tamanho: corta a borda vazia e encaixa. */
async function fromPc(kind, given) {
	const file = given || await chooseFile();
	if (!file) return;
	if (!/^image\//.test(file.type) && !/\.(bmp|png|jpe?g|gif|webp)$/i.test(file.name)) { toast('Isso não é uma imagem (PNG, BMP, JPG, GIF ou WEBP).', 'bad'); return; }
	try {
		const img = await ItemImage.loadImage(file);
		if (kind === 'card') {
			files = files || { originais: [] };
			files.originais ||= [];
			files.card = cardCanvas(img);
			files.originais.push({ nome: `ilustracao-${file.name}`, dados: ItemImage.b64(new Uint8Array(await file.arrayBuffer())) });
			toast(`Ilustração pronta (${files.card.width}×${files.card.height}); Salve para valer.`, 'ok');
			paintFicha();
			return;
		}
		const size = kind === 'icon' ? ItemImage.ICON : ItemImage.ART;
		const canvas = ItemImage.fit(img, size, { magenta: /\.bmp$/i.test(file.name) || ItemImage.magentaBack(img), trim: true });
		files = files || { originais: [] };
		files[kind] = canvas;
		files.originais.push({ nome: `${kind === 'icon' ? 'icone' : 'arte'}-${file.name}`, dados: ItemImage.b64(new Uint8Array(await file.arrayBuffer())) });
		const big = (img.naturalWidth !== size.w || img.naturalHeight !== size.h);
		toast(big ? `Ajustada para ${size.w}×${size.h} (era ${img.naturalWidth}×${img.naturalHeight}); Salve para valer.` : 'Imagem pronta; Salve para valer.', 'ok');
		paintFicha();
	} catch (error) {
		toast(error.message || String(error), 'bad');
	}
}
/** A carta montada (#1697) entra no rascunho; a arte e a carta grande vão com os originais. */
function useCard(canvas, originais) {
	files = files || { originais: [] };
	files.card = cardCanvas(canvas);
	files.originais = [...(files.originais || []).filter(o => !o.nome.startsWith('ilustracao-')), ...originais];
	paintFicha();
	toast('Carta montada; Salve para valer.', 'ok');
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
		{ label: 'Colar imagem copiada…', icon: '📋', action: () => colar.open('card') },
		{ label: 'De outra carta…', icon: '🔎', action: () => { prefs.picCat = 'card'; pickItem('Ilustração de outra carta', id => fromCard(id)); } },
		{ label: 'Usar a de outra carta sem enviar arquivo…', icon: '🔗', action: () => { prefs.picCat = 'card'; pickItem('Usar a ilustração de outra carta', id => { draft.a = DB.getItemInfo(id).illustResourcesName || ''; if (files) delete files.card; paintFicha(); }); } },
		'-',
		{ label: 'Desfazer a troca', icon: '↶', disabled: !files?.card, action: () => { files = dropFiles(files, 'card'); paintFicha(); } },
		{ label: 'Voltar à do jogo', icon: '⟲', disabled: !sel || (draft.a === orig && !files?.card), action: () => { if (files) delete files.card; draft.a = orig; paintFicha(); } },
	]);
}
/** Ícone (24×24) ou arte (75×100) que outro item tem no jogo; null se não tem. */
const picOf = (kind, id) => canvasOf(`${DB.INTERFACE_PATH}${kind === 'icon' ? 'item' : 'collection'}/${DB.getItemInfo(id).identifiedResourceName}.bmp`, kind === 'icon' ? ItemImage.ICON : ItemImage.ART, kind === 'icon');
/** Pega o ícone (ou a arte) de outro item e pergunta se quer o outro também (#1164). */
async function fromItem(kind, id) {
	const target = sel, other = kind === 'icon' ? 'art' : 'icon';
	const [canvas, second] = await Promise.all([picOf(kind, id), picOf(other, id)]);
	if (sel !== target) return;
	if (!canvas) { toast(`${nameOf(id)} não tem ${kind === 'icon' ? 'ícone' : 'arte'} no jogo.`, 'warn'); return; }
	files = files || { originais: [] };
	files[kind] = canvas;
	paintFicha();
	if (!second) return;
	const now = (await currentPics())[other];
	if (sel !== target || (now && ItemImage.preview(now) === ItemImage.preview(second))) return;   // já é igual: não há o que perguntar
	const [what, got] = other === 'art' ? ['a arte', 'o ícone'] : ['o ícone', 'a arte'];
	const pic = (c, label) => `<div class="pic"><div class="box ${other}">${c ? `<img alt="" src="${ItemImage.preview(c)}">` : ''}</div><span class="lbl">${label}</span></div>`;
	const box = dialog(`<h3>Pegar ${what} também?</h3><p>Você pegou ${got} de <b>${esc(nameOf(id))}</b>. Quer ${what} dele também?</p>
		<div class="pics two">${pic(now, 'Como está')}${pic(second, 'Como fica')}</div><div class="hint">Nada vale no jogo até Salvar.</div>
		<div class="acts"><button class="ui-btn ghost" data-a="no">Só ${got}</button><button class="ui-btn pri" data-a="ok">Pegar ${what} também</button></div>`, 'sm');
	box.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a;
		if (!a) return;
		closeDialog();
		if (a !== 'ok' || sel !== target) return;
		files = files || { originais: [] };
		files[other] = second;
		paintFicha();
	});
}
function picMenu(kind, event) {
	const r = event.target.getBoundingClientRect();
	PopupMenu.open(r.left, r.bottom, [
		{ title: kind === 'icon' ? 'Ícone (24×24)' : 'Arte (75×100)' },
		{ label: 'Do meu PC…', icon: '📁', action: () => fromPc(kind) },
		{ label: 'Colar imagem copiada…', icon: '📋', action: () => colar.open(kind) },
		{ label: 'De outro item…', icon: '🔎', action: () => pickItem(`${kind === 'icon' ? 'Ícone' : 'Arte'} de outro item`, id => fromItem(kind, id)) },
		'-',
		{ label: 'Desfazer a troca', icon: '↶', disabled: !files?.[kind], action: () => { files = dropFiles(files, kind); paintFicha(); } },
		{ label: 'Voltar ao do jogo', icon: '⟲', disabled: !sel || draft.i === ItemEditLive.original(sel).res, action: () => { files = dropFiles(files, 'icon', 'art'); draft.i = ItemEditLive.original(sel).res; paintFicha(); } },
	]);
}

// ---------------------------------------------------------------- visual
/** Tipo e posição do rascunho (aba Dados), ou null quando são os que já valem no jogo (#1071). */
function draftData() {
	if (!draft || !saved || (draft.x || '') === (saved.x || '') || ficha?.id !== sel || !ficha.dt0) return null;
	const { t, st, l } = { ...ficha.dt0, ...ItemEditLive.dataOf(draft.x || '') };
	return { t, st, l };
}
/** Roda `fn` com o tipo, a posição e o View do rascunho valendo (ficha, prévia e provar antes de salvar); ao sair o jogo volta ao salvo. */
function withDraftLook(fn) {
	const data = draftData(), hasView = !!draft && !!saved && (draft.w !== saved.w || !!files?.sprite);
	if (!data && !hasView) return fn();
	const view = !hasView ? undefined : files?.sprite ? files.sprite.prev.view : draft.w === '' ? null : Number(draft.w);
	ItemVisual.forget(sel);   // o "tem sprite?" guardado é do que está salvo
	try { return ItemMeta.withDraft(sel, { data, view }, fn); } finally { ItemVisual.forget(sel); }
}
/** Onde o item aberto aparece no personagem, contando o rascunho. */
const lookNow = () => (sel ? withDraftLook(() => ItemVisual.lookOf(sel)) : null);
const wearsNow = () => withDraftLook(() => ItemEditLive.wearsView(sel));
/** View do rascunho (só quando difere do salvo), para a prévia. */
const draftView = id => (id === sel && files?.sprite ? files.sprite.prev.view : id === sel && draft && saved && draft.w !== saved.w && draft.w !== '' ? Number(draft.w) : undefined);
/** Prévia automática (#984): abre sozinha quando o item tem o que mostrar e a aba Visual está na frente. */
let visualTimer = 0;
function showVisual(delay = 0) {
	clearTimeout(visualTimer);
	visualTimer = setTimeout(() => {
		const empty = $('.ie-stage .empty');
		if (!sel || prefs.tab !== 'visual' || !win.__active) return;
		const look = lookNow();
		if (!look) {
			visual?.close();
			if (empty) { empty.hidden = false; empty.textContent = 'Este item não aparece no personagem: não há desenho para mostrar.'; }
			paintTry();
			return;
		}
		// o View do rascunho entra pelo `view` do visualizador: trocar classe ou sexo não volta ao desenho do item (#984)
		if (!visual) visual = ItemVisual.attach(() => $('.ie-stage'), { fail: t => toast(t, 'warn'), view: draftView, layer: () => draft?.m, scope: withDraftLook });
		const ok = visual.open(sel, true);
		if (empty) empty.hidden = !!ok;
		paintTry();
	}, delay);
}
/** "Provar no personagem" ⇄ "Tirar do personagem" (#984): veste no personagem do jogador, só no client, com o View do rascunho. */
function paintTry() {
	const b = $('.ie-vopen');
	if (!b) return;
	const look = lookNow();
	const on = !!look && ItemVisual.isTrying(look.fx || 0);
	b.disabled = !look || !look.part && !look.fx;
	b.textContent = on ? 'Tirar do personagem' : 'Provar no personagem';
	b.classList.toggle('danger', on);
	b.classList.toggle('pri', !on);
}
function tryOnMe() {
	const look = lookNow();
	if (!look) return;
	if (ItemVisual.isTrying(look.fx || 0)) ItemVisual.untry();
	else {
		const err = withDraftLook(() => ItemVisual.tryItem(sel, () => draft?.m));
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
	box.style.setProperty('--ie-bcol', `${Math.max(260, Math.min(760, prefs.bcol || 380))}px`);
	box.style.setProperty('--ie-title-h', `${box.querySelector('.ie-title')?.offsetHeight || 36}px`);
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
	PonteRascunho.start();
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
	novo.load();
	if (id && tab === 'combos') { setMode('itens'); select(id, 'combos'); }
	else if (id) { setMode('itens'); select(id, tab); }
	else paintFicha();
};
win.close = function () {
	this.keepOpen = false;
	visual?.close();
	// provas das receitas e da aba Efeitos saem do personagem com a janela
	bonus?.fxReset?.();
	combos?.fxReset?.();
	efeitos?.reset();
	ItemVisual.untry();
	if (this.__active) this.remove();
};
win.toggle = function () {
	if (this.__active) this.close();
	else this.open();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (closeDialog()) return false;
	if (findClose()) return false;
	this.close();
	return false;
};
win.onAppend = function () {
	applySize();
	setTab(prefs.tab || 'visual');
	setMode(prefs.mode);
	paintList();
	paintFicha();
	paintTabs();
	// abas da última vez (#1012): só os itens, sem rascunho
	if (!openTabs.length && Array.isArray(prefs.open) && prefs.open.length) {
		for (const id of prefs.open) if (Number(id)) { const b = current(Number(id)); openTabs.push({ id: Number(id), saved: b, draft: { ...b }, ficha: null, files: null, tab: prefs.tab || 'visual', rtab: 'prev', temp: false, dsc: null }); }
		const t = openTabs.find(x => x.id === Number(prefs.openAct)) || openTabs[0];
		if (t) activate(t);
	}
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
		<p><b>+ Novo item…</b> cria um item (IDs a partir de 2912345) copiando outro ou do zero. Ele começa como rascunho e só entra no jogo em
		<b>Criar item…</b>. Excluir vale só para itens criados aqui; se alguém tem cópias, o item é desativado e o nome ganha [DISABLED] no fim.</p>
		<p><b>Enviar sprite…</b> (aba Visual) põe um desenho seu num chapéu ou numa capa: .spr e .act, .zip ou a pasta do pacote, com prévia no personagem e
		variação de cor. O desenho ganha um View próprio (a partir de 9123); o do jogo não é tocado. Desenho feito para a cabeça também
		serve numa capa (asas costumam vir assim); desenho de capa não serve na cabeça. Na capa, <b>Camada</b> escolhe se ele fica na frente ou atrás. <b>Limpar versões antigas…</b> (Histórico) apaga do
		PC o que nenhuma versão usa mais.</p>
		<p><b>Onde cai</b> mostra os monstros que dropam o item. Dá para pôr monstros novos, mudar a chance ou tirar um drop do jogo; vale na hora ao
		Salvar. A chance digitada é a que vale no jogo e não muda com as taxas do servidor. Item desativado para de cair.</p>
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
			if (ficha && !ficha.novo) $('.ie-srvname').textContent = `Nome no servidor: ${ficha.nome}${ficha.nome === draft.n ? ' (igual)' : ''}`;
			paintTip();
			paintFoot();
		} else if (t.matches('.ie-desc') && draft) {
			draft.d = t.value;
			$('.ie-dcount').textContent = `${draft.d.split('\n').length} linhas`;
			paintTip();
			paintFoot();
		} else if (t.matches('.ie-view') && draft) {
			draft.w = t.value.replace(/\D/g, '').slice(0, 5);
			const sent = !!files?.sprite;
			if (sent) files = dropFiles(files, 'sprite');   // View digitado no lugar do desenho enviado
			viewChanged();
			if (sent) paintFicha();
			else { paintClass(); paintLayer(); }
			paintFoot();
			showVisual(400);   // a prévia acompanha o View digitado
		} else if (t.matches('.ie-cls') && draft) {
			draft.c = t.value.replace(/\D/g, '').slice(0, 5);
			paintClass();
			paintFoot();
		}
	});
	$('.ie-list').addEventListener('click', e => {
		if (e.target.closest('.ie-more')) { shown = (shown || pageSize()) + pageSize(); paintList(); return; }
		const li = e.target.closest('.ui-li[data-id]');
		if (li) select(li.dataset.id);
	});
	$('.ie-list').addEventListener('dblclick', e => {
		const li = e.target.closest('.ui-li[data-id]');
		if (li) select(li.dataset.id, null, 'keep');
	});
	$('.ie-micon').addEventListener('click', e => picMenu('icon', e));
	colar = ColarImagem.create({ dialog, closeDialog, toast, isCard: () => !$('.ie-cillu').hidden, use: (kind, file) => fromPc(kind, file) });
	$('.ie-paste').addEventListener('click', () => colar.open());
	$('.ie-mart').addEventListener('click', e => picMenu('art', e));
	$('.ie-millu').addEventListener('click', e => illuMenu(e));
	carta = CartaMonta.create({ dialog, closeDialog, toast, esc, prefs, call: (line, timeout) => ItemEditLive.call(line, timeout), id: () => sel, name: () => draft?.n || nameOf(sel),
		type: () => ItemEditLive.dataOf(draft?.x || '').ct ?? ficha?.dt0?.ct ?? 0, use: useCard });
	$('.ie-mcard').addEventListener('click', () => carta.open());
	// arrastar uma imagem do PC até o quadro (#926): o mesmo caminho do "Do meu PC…"; o jogo e o navegador não recebem o arquivo
	for (const [cls, kind] of [['.ie-icon', 'icon'], ['.ie-art', 'art'], ['.ie-illu', 'card']]) {
		const box = $(cls);
		const can = () => !!sel && !!draft && !busy && (kind !== 'card' || isCardItem(sel));
		box.title = kind === 'card' ? 'Arraste uma imagem aqui (só cartas)' : 'Arraste uma imagem aqui (qualquer tamanho: corta a borda e encaixa)';
		box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = can() ? 'copy' : 'none'; box.classList.toggle('drop', can()); });
		box.addEventListener('dragleave', () => box.classList.remove('drop'));
		box.addEventListener('drop', e => {
			e.preventDefault();
			e.stopPropagation();
			box.classList.remove('drop');
			const file = e.dataTransfer?.files?.[0];
			if (file && can()) fromPc(kind, file);
		});
	}
	$('.ie-mboth').addEventListener('click', () => pickItem('Usar o ícone, a arte e o sprite no chão de outro item', id => {
		files = dropFiles(files, 'icon', 'art');
		draft.i = DB.getItemInfo(id).identifiedResourceName;
		paintFicha();
		toast(`Vai usar as imagens de ${nameOf(id)} ao Salvar.`, 'ok');
	}));
	$('.ie-gal').addEventListener('click', () => pickSprite());
	enviar = EnviarSprite.create({
		dialog, closeDialog, toast, esc, id: () => sel, name: () => draft?.n || nameOf(sel), look: lookNow, scope: withDraftLook, bothPlaces,
		view: () => Number(draft?.w) || 0, own: ownOf, pending: () => files?.sprite || null, pics: currentPics, use: useSprite, onLeave: fn => (dialogLeave = fn),
	});
	$('.ie-send').addEventListener('click', () => enviar.open());
	$('.ie-cam').addEventListener('change', e => { draft.m = e.target.value; paintFoot(); });   // a prévia lê a camada a cada quadro
	$('.ie-csame').addEventListener('click', () => { draft.c = classFollows() ? '' : String(Number(draft.w)); paintClass(); paintFoot(); });
	$('.ie-vary').addEventListener('click', () => enviar.open({ vary: true }));
	$('.ie-clean').addEventListener('click', () => cleanOld());
	// soltar .spr/.act, .zip ou a pasta em cima da prévia (#941)
	const stage = $('.ie-stage'), canSend = () => !!sel && !!draft && !busy && !$('.ie-send').disabled;
	stage.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = canSend() ? 'copy' : 'none'; stage.classList.toggle('drop', canSend()); });
	stage.addEventListener('dragleave', e => { if (!stage.contains(e.relatedTarget)) stage.classList.remove('drop'); });
	stage.addEventListener('drop', e => {
		e.preventDefault();
		e.stopPropagation();
		stage.classList.remove('drop');
		if (canSend()) enviar.open({ drop: e.dataTransfer });
	});
	$('.ie-vopen').addEventListener('click', () => tryOnMe());
	// botões de ferramenta não tiram o foco do texto (o cursor fica onde estava, #987)
	$('.ie-tools').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
	$('.ie-tools').addEventListener('click', e => {
		const fam = e.target.closest('.ie-fam');
		if (fam) famMenu(fam);
	});
	$('.ie-color').addEventListener('click', () => pickColor());
	$('.ie-rtabs').addEventListener('click', e => { const b = e.target.closest('[data-r]'); if (b) setRtab(b.dataset.r); });
	$('.ie-lint').addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });   // o texto não perde o cursor
	$('.ie-lint').addEventListener('click', lintClick);
	$('.ex-wrap').addEventListener('click', exClick);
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
	$('.ie-give').addEventListener('click', () => giveOne());
	$('.ie-pack').addEventListener('click', () => ItemPack.open(win, sel, { dialog, closeDialog, toast }));
	$('.ie-studio').addEventListener('click', () => StudioPack.send(sel, { toast }));
	$('.ie-import').addEventListener('click', () => importLauncher());
	$('.ie-save').addEventListener('click', () => save());
	$('.ie-discard').addEventListener('click', () => { files = dropFiles(files); draft = { ...saved }; paintFicha(); showVisual(); });
	$('.ie-undo').addEventListener('click', () => serverStep('undo', 'Voltou à versão anterior.'));
	$('.ie-new').addEventListener('click', () => novo.start());
	$('.ie-life').addEventListener('click', () => novo.life());
	$('.ie-reset').addEventListener('click', e => {
		const b = e.currentTarget;
		if (!b.classList.contains('armed')) {
			b.classList.add('armed');
			setTimeout(() => b.classList.remove('armed'), 3000);
			toast(NovoItem.ARM[ItemEditLive.stateOf(sel)] || 'Clique de novo para voltar ao original do jogo.', 'warn');
			return;
		}
		b.classList.remove('armed');
		if (ItemEditLive.stateOf(sel) !== null) { novo.remove(); return; }
		serverStep('reset', 'O item voltou ao original do jogo.');
	});
	$('.ie-hsel').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b) { prefs.histOf = b.dataset.h; prefs.save?.(); loadHist(); } });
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
				$('.ie-hcount').textContent = String((ficha.h || 0) + (ficha.dh || 0));
				paintFoot();
				loadHist();
				toast('Versão excluída do histórico.', 'ok');
			}).catch(error => toast(error.message || String(error), 'bad'));
			return;
		}
		const op = e.target.closest('[data-op]')?.dataset.op;
		if (op) { serverStepWith(`drestore ${sel} ${op}`, 'Os drops voltaram ao que eram antes daquele salvamento.'); return; }
		const hid = e.target.closest('[data-hid]')?.dataset.hid;
		if (hid) serverStepWith(`restore ${sel} ${hid}`, 'Voltou à versão escolhida.');
	});
	$('.ie-dlg').addEventListener('click', e => { if (e.target === e.currentTarget) closeDialog(); });
	// setas e letras no campo não andam com o personagem nem disparam atalho
	root.addEventListener('keydown', e => { if (e.key !== 'Escape' && e.target.matches?.('input, textarea')) e.stopPropagation(); });
	initResize();
	combos = ComboPane.create({
		$, $$, prefs, toast, esc, nameOf, root: () => win.getRoot(), sel: () => sel,
		call: (line, timeout) => ItemEditLive.call(line, timeout), pack: ItemEditLive.pack, unpack: ItemEditLive.unpack,
		pickItem, closeDialog, confirmDialog, fillIcons, icon: id => `<span class="ic" data-id="${id}"></span>`, catOf, DocTabs, CATEGORIES,
		iconEl: id => ItemSlot.img({ ITID: id, IsIdentified: 1 }, 'ic'), typeOf: id => ItemMeta.get(id)?.type || '',
		tips: el => ItemTooltip.delegate(el), searchAll: el => UiTheme.searchAll?.(el),
		tryOn: id => ItemVisual.tryOn(id), untry: id => ItemVisual.untry(id), isOn: id => ItemVisual.isOn(id), playOnce: id => ItemVisual.playOnce(id),
		openItem: (id, tab) => { setMode('itens'); select(id, tab, 'keep'); },
		// #1041: gravar o desligar nas peças (o UnEquipScript atual, aba aberta com mudanças fica de fora, aba aberta atualiza)
		scriptsOf, itemBusy: id => openTabs.some(t => t.id === id && tabDirty(t)), itemSaved,
	});
	novo = NovoItem.create({
		dialog, closeDialog, toast, esc, nameOf, pickItem, fillIcons, current, save, sel: () => sel, dirty, draft: () => draft, ficha: () => ficha,
		busy: () => busy, step: (line, text) => serverStepWith(line, text), open: (id, tab) => { setMode('itens'); return select(id, tab, 'keep'); },
		changed: list => { ids = null; forgetRows(list); if (win.__active) { paintList(); paintTabs(); paintFoot(); } },
		// rascunho descartado ou item excluído: a aba fecha sem perguntar
		drop: id => { const t = openTabs.find(x => x.id === id); if (!t) return; dropFiles(t === act ? files : t.files); t.files = null; t.draft = { ...t.saved }; if (t === act) { files = null; draft = t.draft; saved = t.saved; } closeTab(t); },
		openIds: () => openTabs.map(t => t.id),
	});
	conferir = ConferirPane.create({
		$, $$, prefs, toast, nameOf, fillIcons, tips: el => ItemTooltip.delegate(el),
		call: (line, timeout) => ItemEditLive.call(line, timeout), pack: ItemEditLive.pack,
		openItem: (id, tab) => { setMode('itens'); select(id, tab, 'keep'); },
		itemBusy: id => openTabs.some(t => t.id === id && tabDirty(t)), itemSaved,
	});
	$('.ie-mode').addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
	$('.ie-csets').addEventListener('click', e => { const b = e.target.closest('button[data-g]'); if (b) openCombo(Number(b.dataset.g)); });
	$('.ie-cnew').addEventListener('click', () => { if (sel) { setMode('combos'); combos.newWith(sel); } });
	efeitos = EfeitosPane.create({
		$, $$, toast, esc, nameOf, prefs, root: () => win.getRoot(), sel: () => sel, draft: () => draft, saved: () => saved,
		changed: () => paintFicha(), visible: () => prefs.tab === 'efeitos' && !!win.__active && !combos?.visible() && !conferir?.visible(), openItem: id => select(id, 'efeitos', 'keep'),
	});
	caixas = CaixasPane.create({
		$, toast, esc, nameOf, sel: () => sel, ficha: () => ficha, visible: () => prefs.tab === 'caixas' && !!win.__active, newBox: () => novo.box(),
	});
	onde = OndeCaiPane.create({
		$, $$, prefs, toast, esc, nameOf, dialog, closeDialog, pickItem, call: (line, timeout) => ItemEditLive.call(line, timeout), root: () => win.getRoot(),
		sel: () => sel, draft: () => draft, ficha: () => ficha, busy: () => busy, visible: () => prefs.tab === 'drops' && !!win.__active,
		changed: () => { paintFoot(); $('.ie-drn').textContent = String(onde.count()); },
	});
	dados = DadosPane.create({
		$, $$, toast, root: () => win.getRoot(), sel: () => sel, draft: () => draft, ficha: () => ficha,
		changed: () => dataChanged(), focused: () => win.getRoot()?.activeElement,
		call: (line, timeout) => ItemEditLive.call(line, timeout), visible: () => prefs.tab === 'dados' && !!win.__active,
	});
	bonus = BonusPane.create({
		$, $$, prefs, toast, esc, nameOf, dialog, closeDialog, setTab, allIds,
		call: (line, timeout) => ItemEditLive.call(line, timeout), pack: ItemEditLive.pack, unpack: ItemEditLive.unpack,
		root: () => win.getRoot(), sel: () => sel, draft: () => draft, saved: () => saved, ficha: () => ficha,
		typeText: () => ItemMeta.typeText(sel), skillName: aegisSkill, putInDesc, openCombo, searchAll: el => UiTheme.searchAll?.(el),
		changed: () => paintFoot(), openItem: id => select(id, 'bonus', 'keep'),
	});
	applySize();
	bindTabs();
	bindFind();
};
/** Nome da skill pelo AegisName ("MO_EXTREMITYFIST" → "Asura Strike"), para o Gerar descrição (#934). */
let aegisMap = null;
function aegisSkill(name) {
	if (!aegisMap) {
		aegisMap = new Map();
		for (const id of Object.keys(SkillInfo)) if (SkillInfo[id]?.Name) aegisMap.set(String(SkillInfo[id].Name).toUpperCase(), SkillInfo[id].SkillName);
	}
	return aegisMap.get(String(name).toUpperCase()) || '';
}
/** Gerar descrição (#934): entra antes do primeiro separador (onde ficam os bônus) ou no fim. */
function putInDesc(text) {
	if (!draft) return;
	const d = draft.d || '', add = String(text).replace(/\s+$/, '');
	if (!add) return;
	const m = /^_{5,}[ \t]*$/m.exec(d);
	if (m) {
		const head = d.slice(0, m.index);
		draft.d = `${head}${head && !head.endsWith('\n') ? '\n' : ''}${add}\n${d.slice(m.index)}`;
	} else draft.d = `${d}${d && !d.endsWith('\n') ? '\n' : ''}${add}`;
	setTab('texto');
	paintFicha();
	toast('Posto na descrição (ainda não salvo).', 'ok');
}
/** Pegar um: o servidor põe uma cópia na mochila deste personagem. Um pedido por vez (clique duplo não dá dois). */
let giving = false;
async function giveOne() {
	if (!sel || giving) return;
	giving = true;
	const id = sel, name = nameOf(id);
	try {
		await ItemEditLive.call(`dar ${id}`);
		toast(`${name} foi para a sua mochila.`, 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	} finally {
		giving = false;
	}
}
async function serverStepWith(line, okText) {
	if (busy || !sel) return null;
	let done = null;
	busy = true;
	paintFoot();
	try {
		ficha = JSON.parse(await ItemEditLive.call(line, 15000));
		ItemEditLive.applyFicha(ficha);
		files = null;
		saved = withScripts(current(sel), ficha);
		draft = { ...saved };
		if (act) Object.assign(act, { saved, draft, ficha });
		bonus?.reset();
		novo.note(ficha);
		done = ficha;
		if (okText) toast(okText, 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	} finally {
		busy = false;
		paintFicha();
		paintList();
		showVisual(100);
		if (prefs.tab === 'hist') loadHist();
	}
	return done;
}

// Outro GM (ou o login) mudou itens: a lista e a ficha aberta acompanham (sem perder o rascunho)
ItemEditLive.onChange(changed => {
	forgetRows(changed);
	if (changed.some(NovoItem.inRange)) novo?.sync(changed);
	if (!win.__active) return;
	if (prefs.sort === 'recent') loadVersions();
	if (sel && changed.includes(sel) && !dirty()) {
		const id = sel;
		saved = current(sel);
		draft = { ...saved };
		paintFicha();
		// os scripts só vêm na ficha: pede de novo (outro GM pode ter mudado o bônus)
		ItemEditLive.call(`get ${id}`).then(body => {
			if (sel !== id || dirty()) return;
			ficha = JSON.parse(body);
			saved = withScripts(current(id), ficha);
			draft = { ...saved };
			if (act) Object.assign(act, { saved, draft, ficha });
			paintFicha();
		}).catch(() => {});
	}
	for (const t of openTabs) if (t !== act && changed.includes(t.id) && !tabDirty(t)) { t.saved = current(t.id); t.draft = { ...t.saved }; t.ficha = null; }
	paintTabs();
	paintList();
});

// Drops mudados (#942), por esta janela, por outro GM ou pelo Editor de monstros: as abas abertas releem a ficha. Com mudanças em Onde cai
// ainda não salvas, elas ficam por cima do que está no jogo agora (rebase): salvar aqui não desfaz o que o outro editor acabou de gravar.
window.addEventListener('ro-drops', e => {
	const ids = e.detail?.ids;
	if (!win.__active || busy) return;
	for (const { id } of openTabs.filter(t => t.ficha && (!ids || ids.includes(t.id))))
		ItemEditLive.call(`get ${id}`).then(body => {
			const f = JSON.parse(body), t = openTabs.find(x => x.id === id);
			if (!t || busy || t.saved.dr === undefined || (f.dr === t.saved.dr && f.dh === t.ficha?.dh)) return;
			if (!tabDirty(t)) { itemSaved(id, f); return; }
			t.draft.dr = DropRate.rebase(t.saved.dr, t.draft.dr, f.dr);
			t.saved.dr = f.dr;
			t.ficha = f;
			if (t === act) { ficha = f; paintFicha(); }
		}).catch(() => {});
});
ItemEditLive.onDrops(ids => { forgetRows(ids); if (win.__active) paintList(); });

// ---------------------------------------------------------------- clique direito em qualquer item (#933)
/** Entradas do menu de item para o GM ([] para os outros). Mochila, Kafra, Equipamento e Carrinho (ItemMenu) e toda janela com ItemSlot. */
export function menuEntries(item) {
	const id = Number(item?.ITID ?? item) || 0;
	if (!id || !ItemEditLive.isGM()) return [];
	return ['-', {
		label: 'Editar no editor de itens', icon: '✎',
		submenu: [
			{ label: 'Dados', icon: '⚙', action: () => win.open(id, 'dados') },
			{ label: 'Visual', icon: '👒', action: () => win.open(id, 'visual') },
			{ label: 'Texto', icon: '✍', action: () => win.open(id, 'texto') },
			{ label: 'Bônus', icon: '✦', action: () => win.open(id, 'bonus') },
			{ label: 'Efeitos', icon: '✧', action: () => win.open(id, 'efeitos') },
			{ label: 'Combos', icon: '⛓', action: () => win.open(id, 'combos') },
			{ label: 'Onde cai', icon: '☠', action: () => win.open(id, 'drops') },
			{ label: 'Caixas', icon: '🎁', action: () => win.open(id, 'caixas') },
			{ label: 'Histórico', icon: '🕘', action: () => win.open(id, 'hist') },
		],
	}, { label: 'Novo item a partir deste…', icon: '＋', action: () => { win.open(); novo.copy(id); } },
	{ label: 'Baixar pacote…', icon: '⤓', action: () => { win.open(id); ItemPack.open(win, id, { dialog, closeDialog, toast }); } },
	StudioPack.menuEntry(id)];
}

// ---------------------------------------------------------------- atalho (HotkeyHub) e cartão no Esc (#933)
// Atalhos da janela (#1012, #1013): só com o editor na frente, valem digitando e sempre consomem a tecla (nada vaza para o jogo
// nem para o navegador). Com um diálogo aberto não fazem nada.
const dlgOpen = () => !!$('.ie-dlg') && !$('.ie-dlg').hidden;
for (const [id, label, key, run] of [
	['itemedit.tabclose', 'Editor de itens: fechar a aba do item', { code: 'KeyW', ctrl: true }, () => (conferir?.visible() ? null : combos?.visible() ? combos.closeActive() : closeTab(act))],
	['itemedit.tabnext', 'Editor de itens: próxima aba', { code: 'Tab', ctrl: true }, () => (conferir?.visible() ? null : combos?.visible() ? combos.cycle(1) : cycleTab(1))],
	['itemedit.tabprev', 'Editor de itens: aba anterior', { code: 'Tab', ctrl: true, shift: true }, () => (conferir?.visible() ? null : combos?.visible() ? combos.cycle(-1) : cycleTab(-1))],
	['itemedit.find', 'Editor de itens: buscar no campo de texto com o foco', { code: 'KeyF', ctrl: true }, () => findKey()],
]) {
	Hotkeys.register({
		id, label, module: 'Editor de itens', group: 'itens', default: key, scope: 'window:ItemEditorWindow', typing: true, priority: 10,
		run: () => (dlgOpen() ? true : run() !== false),   // false: a tecla segue (ex.: Ctrl+F num campo de script vai para a busca dele)
	});
}
// Ctrl+V na aba Visual com uma imagem copiada (#1169). É o evento de colar, não a tecla: colar texto num campo continua como sempre.
window.addEventListener('paste', event => {
	if (!win.__active || !sel || !draft || busy || dlgOpen() || prefs.tab !== 'visual' || combos?.visible() || conferir?.visible()) return;
	const inside = event.composedPath().includes(win._host);
	if (!inside && !(event.target === document.body && frontmostComponent() === win)) return;
	const file = ColarImagem.imageOf(event.clipboardData);
	if (!file) return;
	event.preventDefault();
	event.stopPropagation();
	colar.open('', file);
}, true);
// Ctrl+S (#1168): só com o editor na frente e no modo Itens. Em Combos e Conferir a tecla não salva nada, e avisa.
const saveKey = Hotkeys.register({
	id: 'itemedit.save', label: 'Editor de itens: salvar o item aberto', module: 'Editor de itens', group: 'itens', default: { code: 'KeyS', ctrl: true },
	scope: 'window:ItemEditorWindow', typing: true, priority: 10,
	run: () => {
		if (dlgOpen() || busy) return true;
		if (combos?.visible() || conferir?.visible()) { toast('Este atalho salva só no modo Itens.', 'warn'); return true; }
		const back = UiTheme.commitField(win.getRoot());
		if (!sel || !dirty()) toast(sel ? 'Nada mudou neste item.' : 'Abra um item primeiro.', 'warn');
		else save().finally(back);
		return true;
	},
});
Hotkeys.register({
	id: 'itemedit.open', label: 'Abrir o Editor de itens (só GM)', module: 'Editor de itens', group: 'itens', default: null,
	when: () => ItemEditLive.isGM(),
	run: () => { win.toggle(); return true; },
});
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'itemedit', c: 'item', l: 'Editor de itens', i: 'hammer', kw: 'editor item icone arte descricao nome view sprite gm', note: 'Só GM', run: () => win.open() }
	: null));

globalThis.__itemEditor = { open: (id, tab) => win.open(id, tab), newBox: () => { win.open(); novo.box(); }, menuEntries, offer };
export default UIManager.addComponent(win);
