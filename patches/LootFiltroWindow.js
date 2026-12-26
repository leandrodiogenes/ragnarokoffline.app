/**
 * Filtro de Loot: a janela (épico 48, #882, #885). Abas Mapa (qualquer mapa), Regras, Histórico, Proteções e Configurações.
 * Prévia aprovada: ro-source/docs/lootfiltro/preview.html. Estado e servidor: LootFiltro.js (o widget). Instalado por scripts/mochila/lootfiltro.py.
 *
 * Calma de usar (pedido do usuário): linhas de altura fixa, o seletor de 4 posições com a mesma largura em toda linha (a carta
 * troca por um selo do mesmo tamanho), detalhe à direita de largura própria (a divisória muda; o tamanho da janela não), nada
 * abre por cima da lista além do que o jogador abriu (lista de mapas, autocompletar). Resultado de ação: UiTheme.winToast.
 * Proteções de afixo: a mesma lista do ItemGuard (Reciclagem e Auto Sell), com o módulo Filtro de Loot (bit 4).
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import Preferences from 'Core/Preferences.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';
import { tierOf, META } from 'UI/Components/AffixRarity/AffixRarity.js';
import { affixName } from 'UI/Components/ItemGrid/ItemGrid.js';
import { mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { searchItems } from 'Plugins/Ragnarok/PluginWindows.mjs';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import {
	S, sess, info, prefs as wprefs, esc, fmt, curMap, mapLabel, kindOf, stateOf, allowedIn, dropsOf, wantInfo, savedBy, mayAffix, neverText, modsOf, MOD_LIST, onChange,
	setRule, delRule, clearRules, hasRules, setOn, setOpt, loadRules, loadSess, req, passList as _pl, toggleOpen, visible, hkOn, hkWin, hkWidget, setSub, relayout, hasTransport,
} from './LootFiltro.js';
import * as LF from './LootFiltro.js';
import css from './LootFiltroWindow.css?raw';

// w / h = largura e altura da janela (0 = padrão do CSS, 1060 x 600; WinResize, #1016). Mesmo significado de antes: sem migração.
const prefs = Preferences.get('LootFiltroWindow', { x: 120, y: 60, w: 0, h: 0, detMap: 300, detRules: 300, tab: 'map', sortK: 'chance', sortD: -1, chip: 'all', rv: 'item', tierPick: 2 }, 1.0);
const save = () => prefs.save?.();
const TABS = ['map', 'rules', 'hist', 'prot', 'cfg'];
const TYPES = [['equip', 'Equipamentos'], ['use', 'Consumíveis'], ['etc', 'Etc'], ['card', 'Cartas']];
const TIER_NAMES = ['', 'Comum', 'Incomum', 'Raro', 'Épico'];
const ORD = { take: 3, here: 2, never: 1, hard: 0 };
const pct = rate => { const v = rate / 1000; return v > 0 && v < 0.01 ? '<0,01%' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: v >= 10 ? 1 : 2 })}%`; };
const per = n => n > 0 && n < 0.01 ? '<0,01' : n.toLocaleString('pt-BR', { maximumFractionDigits: n >= 10 ? 1 : 2 });
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const ago = ms => { const s = Math.max(0, (Date.now() - ms) / 1000); return s < 60 ? 'agora' : s < 3600 ? `há ${Math.round(s / 60)} min` : s < 86400 ? `há ${Math.round(s / 3600)} h` : s < 172800 ? 'ontem' : `há ${Math.round(s / 86400)} dias`; };
const plain = id => ({ ITID: Number(id), IsIdentified: 1 });
const passList = () => LF.passList || _pl;

const win = new GUIComponent('LootFiltroWindow', css);
win.render = () => `<div id="LootFiltroWindow" class="ui-win ui-scope">
	<div class="ui-win-title lfw-title"><span class="ui-title-text">Filtro de Loot <small>regras da conta · valem para todos os personagens e o grupo</small></span>
		<button class="ui-titlebtn ui-x" data-a="close" title="Fechar (Esc)">×</button></div>
	<div class="lfw-tabs"><div class="ui-tabs">
		<button data-tab="map">Mapa <span class="c" data-c="map"></span></button><button data-tab="rules">Regras <span class="c" data-c="rules"></span></button>
		<button data-tab="hist">Histórico</button><button data-tab="prot">Proteções</button><button data-tab="cfg">Configurações</button></div></div>
	<div class="ui-win-body lfw-body">
		<div class="lfw-pane split" data-pane="map">
			<div class="lfw-col">
				<div class="lfw-tool"><div class="lfw-cb" data-cb="map"></div><span class="lfw-here"></span><button class="ui-iconbtn lfw-reload" data-a="reload" title="Ler de novo os drops deste mapa"><i>↻</i></button><input data-ui-search data-q="map" placeholder="Buscar item ou monstro deste mapa"></div>
				<div class="lfw-chips"></div>
				<div class="ui-panel lfw-list" data-list="map"></div>
			</div>
			<div class="lfw-split" data-split="detMap" title="Arraste para mudar a largura do detalhe (duplo clique volta ao padrão)"></div>
			<div class="ui-panel lfw-det" data-det="map"></div>
		</div>
		<div class="lfw-pane split" data-pane="rules">
			<div class="lfw-col">
				<div class="lfw-add">
					<div class="lfw-ac" data-ac="item"></div>
					<span class="ui-seg lfw-scope"><button class="on" data-scope="never" title="Em todo mapa">Nunca</button><button data-scope="here">Só no mapa:</button></span>
					<div class="lfw-cb" data-cb="add"></div>
					<button class="ui-btn pri" data-a="add" disabled>Adicionar</button>
				</div>
				<div class="lfw-tool"><input data-ui-search data-q="rules" placeholder="Buscar item, #id ou mapa nas regras">
					<span class="ui-seg lfw-rv"><button data-rv="item">Por item</button><button data-rv="map">Por mapa</button></span></div>
				<div class="ui-panel lfw-list" data-list="rules"></div>
			</div>
			<div class="lfw-split" data-split="detRules" title="Arraste para mudar a largura do detalhe (duplo clique volta ao padrão)"></div>
			<div class="ui-panel lfw-det" data-det="rules"></div>
		</div>
		<div class="lfw-pane" data-pane="hist">
			<div class="lfw-tool"><span class="ui-seg lfw-hs"><button class="on" data-hs="s">Esta sessão</button><button data-hs="t">Desde o começo</button></span>
				<span class="ui-grow"></span><button class="ui-btn ghost" data-a="clearhist">Limpar histórico</button></div>
			<div class="lfw-stats"></div>
			<div class="lfw-hist">
				<div class="ui-panel lfw-list" data-list="hist"></div>
				<div class="ui-panel lfw-pass"><h3 class="ui-sec">Passaram pelas proteções <span class="grow"></span><span class="n">pegos mesmo filtrados</span></h3><div class="lfw-pl"></div></div>
			</div>
		</div>
		<div class="lfw-pane" data-pane="prot"><div class="lfw-two">
			<div>
				<div class="ui-card"><h3 class="ui-sec">Sempre passam pelo filtro</h3>
					<div class="ui-row"><div class="lab">Cartas de MVP<small>Não dá para filtrar.</small></div><span class="lfw-lock">🔒 sempre</span></div>
					<div class="ui-row"><div class="lab">Prêmio de MVP<small>O que vai direto para a mochila ao matar o MVP.</small></div><span class="lfw-lock">🔒 sempre</span></div>
					<div class="ui-row"><div class="lab">Cartas<small>Aparecem no fim da lista do mapa com a chance (já com seus bônus) e o selo "Sempre pega".</small></div><span class="lfw-lock">🔒 sempre</span></div>
					<div class="ui-row"><div class="lab">Itens fixados no Contador de Loot<small>Fixou porque está farmando? Passa enquanto estiver fixado.</small></div><label class="ui-switch"><input type="checkbox" data-opt="pin"><i></i></label></div>
				</div>
				<div class="ui-card"><h3 class="ui-sec">Equipamento com afixo</h3>
					<div class="ui-row"><div class="lab">Qualquer afixo a partir da raridade<small>Passa mesmo com o item em Nunca. Para um item só, marque "Nunca mesmo": as proteções de afixo deixam de valer para ele.</small></div>
						<span class="ui-select"><select data-a="tier">${[1, 2, 3, 4].map(t => `<option value="${t}">${TIER_NAMES[t]}</option>`).join('')}</select></span>
						<label class="ui-switch"><input type="checkbox" data-a="tieron"><i></i></label></div>
					<div class="ui-row"><div class="lab"><i class="lfw-pdot"></i> Afixo perfeito<small>Qualquer afixo no valor máximo, de qualquer raridade (a bolinha laranja no slot). Afixos de efeito fixo não contam.</small></div>
						<label class="ui-switch"><input type="checkbox" data-a="perfect"><i></i></label></div>
				</div>
			</div>
			<div>
				<div class="ui-card"><h3 class="ui-sec">Afixos específicos <span class="grow"></span><span class="n" data-afn></span></h3>
					<div class="lfw-note">Item com um destes afixos passa pelo filtro. O valor mínimo é o número do afixo, sem o sinal. Em afixos de redução (Variable Casting Time -9%, After Skill Delay -N%) o 9 vale como 9: número maior é sempre melhor. É a mesma lista das proteções da Reciclagem e do Auto Sell: cada afixo diz onde vale.</div>
					<div class="lfw-afl"></div>
					<div class="lfw-afadd"><div class="lfw-ac" data-ac="affix"></div><input class="ui-input lfw-min" data-a="afmin" type="number" min="0" placeholder="mín." disabled><button class="ui-btn" data-a="afadd" disabled>Proteger</button></div>
				</div>
			</div>
		</div></div>
		<div class="lfw-pane" data-pane="cfg"><div class="lfw-two">
			<div>
				<div class="ui-card"><h3 class="ui-sec">Widget</h3>
					<div class="ui-row"><div class="lab">Barra do widget<small>Automático: em cima na metade de cima da tela, embaixo na de baixo (troca ao arrastar).</small></div>
						<span class="ui-seg" data-seg="lado"><button data-v="auto">Automático</button><button data-v="cima">Em cima</button><button data-v="baixo">Embaixo</button></span></div>
					<div class="ui-row"><div class="lab">Esconder a barra sem o mouse em cima<small>No toque, ela acende por 4 s.</small></div><label class="ui-switch"><input type="checkbox" data-w="hide"><i></i></label></div>
					<div class="ui-row"><div class="lab">Fundo de vidro sem o mouse em cima<small>Os slots continuam opacos.</small></div><label class="ui-switch"><input type="checkbox" data-w="glass"><i></i></label></div>
					<div class="ui-row"><div class="lab">Ordem dos itens</div><span class="ui-select"><select data-w="ord"><option value="n">Mais evitados</option><option value="rec">Mais recentes</option><option value="z">Mais zeny</option><option value="nome">Nome</option></select></span></div>
					<div class="ui-row"><div class="lab">Mostrar filtrados que ainda não caíram<small>Em cinza, sem número. Desligado, só aparecem depois do primeiro drop.</small></div><label class="ui-switch"><input type="checkbox" data-w="zero"><i></i></label></div>
					<div class="ui-row"><div class="lab">Piscar o slot a cada item filtrado</div><label class="ui-switch"><input type="checkbox" data-w="flash"><i></i></label></div>
					<div class="ui-row"><div class="lab">Último slot mostra "+N" quando não cabe tudo<small>Clicar no "+N" abre a aba Mapa só com os filtrados. Aumente o widget puxando as bordas de fora.</small></div><label class="ui-switch"><input type="checkbox" data-w="more"><i></i></label></div>
				</div>
				<div class="ui-card"><h3 class="ui-sec">Teclas <span class="grow"></span><span class="n">também em Esc → Atalhos de teclado</span></h3>
					<div class="ui-row"><div class="lab">Ligar/desligar o filtro</div><span class="lfw-hk"><button class="ui-btn sm" data-hk="on"></button><button class="ui-btn sm ghost" data-hkc="on">×</button></span></div>
					<div class="ui-row"><div class="lab">Abrir a janela</div><span class="lfw-hk"><button class="ui-btn sm" data-hk="win"></button><button class="ui-btn sm ghost" data-hkc="win">×</button></span></div>
					<div class="ui-row"><div class="lab">Mostrar/esconder o widget</div><span class="lfw-hk"><button class="ui-btn sm" data-hk="widget"></button><button class="ui-btn sm ghost" data-hkc="widget">×</button></span></div>
				</div>
			</div>
			<div>
				<div class="ui-card"><h3 class="ui-sec">Aviso ao entrar num mapa com filtro</h3>
					<div class="ui-row"><div class="lab">Quando avisar</div><span class="ui-seg" data-seg="aviso"><button data-v="sempre">Toda vez</button><button data-v="sessao">1ª vez na sessão</button><button data-v="nunca">Nunca</button></span></div>
					<div class="ui-row"><div class="lab">Com o widget visível, só piscar o widget<small>A linha na Central de notificações só aparece com o widget escondido.</small></div><label class="ui-switch"><input type="checkbox" data-w="avisoWidget"><i></i></label></div>
				</div>
				<div class="ui-card"><h3 class="ui-sec">Item filtrado</h3>
					<div class="ui-row"><div class="lab">Vende na hora pelo preço do NPC<small>Com o Overcharge, como a loja. Sem preço de venda no NPC: descartado. Nunca cai no chão.</small></div><span class="lfw-lock">fixo</span></div>
					<div class="ui-row"><div class="lab">Linha no chat (canal Loot) a cada item filtrado<small>Desligado, o resumo fica só no widget e no Histórico.</small></div><label class="ui-switch"><input type="checkbox" data-opt="chat"><i></i></label></div>
				</div>
				<div class="ui-card"><h3 class="ui-sec">Histórico</h3>
					<div class="ui-row"><div class="lab">Guardar o histórico por</div><span class="ui-select"><select data-a="days"><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="0">Sempre</option></select></span></div>
				</div>
			</div>
		</div></div>
	</div>
	<div class="ui-win-foot">
		<label class="ui-switch lfw-on"><input type="checkbox" data-a="on"><i></i>Filtro ligado</label>
		<span class="lfw-meta"></span><span class="ui-grow"></span>
		<label class="ui-switch"><input type="checkbox" data-a="widget"><i></i>Widget</label>
	</div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const root = () => win.getRoot();
const $ = s => root()?.querySelector(s);
const $$ = s => [...(root()?.querySelectorAll(s) || [])];
const h = (tag, cls = '', text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ui = { tab: TABS.includes(prefs.tab) ? prefs.tab : 'map', view: '', sel: 0, selMap: '', only: false, hs: 's', hist: null, addItem: 0, addScope: 'never', addMap: '', afPick: 0 };
export function toast(text, tone = 'ok') { UiTheme.winToast(win, text, tone); }
async function run(job, ok) {
	try { await job(); if (ok) toast(typeof ok === 'function' ? ok() : ok, 'ok'); return true; } catch (e) { toast(String(e?.message || e || 'Sem resposta do servidor.'), 'bad'); return false; }
}

// ---------------------------------------------------------------- combo de mapa com busca dentro
function mapCombo(host, get, set) {
	host.innerHTML = '<button type="button" class="lfw-cbb"><b></b><small></small><span class="car">▾</span></button><div class="lfw-cbd" hidden><div class="ls"></div><div class="foot"></div></div>';
	const btn = host.querySelector('button'), dd = host.querySelector('.lfw-cbd'), ls = dd.querySelector('.ls'), q = h('input');
	q.placeholder = 'Buscar mapa: nome ou código (ex.: payon, prt_fild)';
	dd.prepend(UiTheme.search(q));
	let hl = 0, opts = [];
	const paint = () => { const m = get(); btn.querySelector('b').textContent = m ? mapLabel(m) : '—'; btn.querySelector('small').textContent = m || ''; };
	const nf = m => LF.filteredCount(m);   // nunca pede a ficha: são 1.208 mapas, e pedir todos travava o servidor por 1 min (#1328)
	const row = m => `<div class="op${m === curMap() ? ' cur' : ''}" data-m="${esc(m)}"><b>${esc(mapLabel(m))}</b><small>${esc(m)}</small><span class="nf" title="regras ou drops filtrados">${nf(m) || ''}</span></div>`;
	const mark = () => opts.forEach((o, i) => o.classList.toggle('hl', i === hl));
	const fill = () => {
		const t = fold(q.value.trim()), cat = WorldData.cat();
		const all = cat ? cat.maps.map(m => m.id) : [...new Set([curMap(), ...S.maps.keys()])].filter(Boolean);
		let html = '';
		if (!t) {
			const cur = curMap(), recent = (WorldData.acct()?.recent || []).slice().sort((a, b) => a[1] - b[1]).map(r => r[0]).filter((m, i, a) => m !== cur && a.indexOf(m) === i).slice(0, 6);
			const ruled = [...S.maps.keys()].filter(m => m !== cur && !recent.includes(m)).sort();
			if (cur) html += `<div class="gh">Você está aqui</div>${row(cur)}`;
			if (recent.length) html += `<div class="gh">Recentes</div>${recent.map(row).join('')}`;
			if (ruled.length) html += `<div class="gh">Com regra própria</div>${ruled.map(row).join('')}`;
			html += `<div class="gh">Todos os mapas</div>${all.map(row).join('')}`;
		} else {
			const L = all.filter(m => fold(mapLabel(m)).includes(t) || m.includes(t));
			html = L.length ? L.map(row).join('') : '<div class="none">Nenhum mapa com esse nome.</div>';
		}
		ls.innerHTML = html;
		opts = [...ls.querySelectorAll('.op')]; hl = 0; mark();
		dd.querySelector('.foot').textContent = cat ? `${all.length} mapas · ↑↓ e Enter escolhem` : 'Lendo a lista de mapas do Atlas…';
	};
	const close = () => { dd.hidden = true; };
	btn.addEventListener('click', () => { if (btn.disabled) return; dd.hidden = !dd.hidden; if (!dd.hidden) { q.value = ''; fill(); q.focus(); } });
	q.addEventListener('input', fill);
	q.addEventListener('keydown', e => {
		e.stopPropagation();
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(0, Math.min(opts.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1))); mark(); opts[hl]?.scrollIntoView({ block: 'nearest' }); }
		else if (e.key === 'Enter' && opts[hl]) { set(opts[hl].dataset.m); close(); paint(); }
		else if (e.key === 'Escape') close();
	});
	ls.addEventListener('click', e => { const o = e.target.closest('.op'); if (o) { set(o.dataset.m); close(); paint(); } });
	WorldData.onChange(what => { if (what === 'cat' && !dd.hidden) fill(); });
	paint();
	return { paint, btn, dd, close, fill };
}

// ---------------------------------------------------------------- autocompletar (item e afixo)
function autocomplete(host, placeholder, source, onPick) {
	const input = h('input'), list = h('div', 'lfw-acd'), chip = h('span', 'lfw-chip');
	input.placeholder = placeholder; input.autocomplete = 'off';
	list.hidden = true;
	host.append(UiTheme.search(input), chip, list);
	let hl = 0, opts = [];
	const close = () => { list.hidden = true; };
	const fill = () => {
		const t = fold(input.value.trim().replace(/^#/, ''));
		if (!t) { close(); return; }
		const L = source(t).slice(0, 12);
		list.innerHTML = L.length ? L.map(o => o.html).join('') : '<div class="none">Nada encontrado.</div>';
		opts = [...list.querySelectorAll('.op')]; hl = 0; opts.forEach((o, i) => o.classList.toggle('hl', i === hl));
		list.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(s.dataset.slot), { count: 0, badges: false, tooltip: false, info: false }));
		list.hidden = false;
	};
	const pick = v => { close(); host.classList.add('has'); chip.innerHTML = opts.find(o => o.dataset.v === v)?.dataset.label || esc(v); input.blur(); onPick(v); };
	input.addEventListener('input', () => { host.classList.remove('has'); onPick(0); fill(); });
	input.addEventListener('focus', () => { if (host.classList.contains('has')) { host.classList.remove('has'); input.select(); onPick(0); } });
	input.addEventListener('keydown', e => {
		e.stopPropagation();
		if (list.hidden) return;
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hl = Math.max(0, Math.min(opts.length - 1, hl + (e.key === 'ArrowDown' ? 1 : -1))); opts.forEach((o, i) => o.classList.toggle('hl', i === hl)); }
		else if (e.key === 'Enter' && opts[hl]) { e.preventDefault(); pick(opts[hl].dataset.v); }
		else if (e.key === 'Escape') close();
	});
	list.addEventListener('mousedown', e => e.preventDefault());
	list.addEventListener('click', e => { const o = e.target.closest('.op'); if (o) pick(o.dataset.v); });
	return { reset() { input.value = ''; host.classList.remove('has'); close(); onPick(0); }, close, list };
}
const hlTxt = (s, t) => { const i = fold(s).indexOf(t); return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + t.length)) + '</mark>' + esc(s.slice(i + t.length)); };

// ---------------------------------------------------------------- seletor de 4 posições
/** Como o stateOf, separando o "Nunca mesmo" (nem com afixo, #1325): take | here | never | hard. */
const state4 = (id, map) => { const s = stateOf(id, map); return s === 'never' && S.hard.has(Number(id)) ? 'hard' : s; };
const ST4 = [['take', 'Pegar', 'Pega normalmente'], ['here', 'Não aqui', 'Não pega neste mapa'], ['never', 'Nunca', 'Não pega em nenhum mapa; as proteções de afixo ainda valem'], ['hard', 'Nunca mesmo', 'Não pega em nenhum mapa, nem com afixo']];
function st3(id, map, card, type) {
	if (card) return '<span class="lfw-lockb">🔒 Sempre pega</span>';
	const s = state4(id, map), no = !mayAffix(id, type) ? 'Só equipamento vem com afixo: use Nunca' : !S.canHard ? 'Precisa reiniciar o servidor para usar' : '';
	return `<span class="lfw-st3" data-id="${id}" data-map="${esc(map)}">${ST4.map(([k, n, tip]) => `<button data-s="${k}" class="${s === k ? 'on' : ''}" title="${k === 'hard' && no ? no : tip}" ${k === 'hard' && no ? 'disabled' : ''}>${n}</button>`).join('')}</span>`;
}
function why(id, map, card) {
	if (card) return '';
	const k = S.maps.get(map)?.get(Number(id));
	if (k === 3) return `<span class="why exc">liberado aqui · nos outros mapas: nunca <button class="lfw-x" data-unallow="${id}" data-umap="${esc(map)}" title="Tirar a exceção: volta a valer o Nunca aqui">×</button></span>`;
	if (k === 2) return '<span class="why">só neste mapa</span>';
	if (S.never.has(Number(id))) { const n = allowedIn(id).length; return `<span class="why">em todo mapa${S.hard.has(Number(id)) ? ', mesmo com afixo' : ''}${n ? ` · liberado em ${n} mapa${n > 1 ? 's' : ''}` : ''}</span>`; }
	return '';
}
async function setState(id, map, to) {
	ui.sel = Number(id);
	const name = itemName(id), nm = mapLabel(map);
	if (to === 'take' && S.never.has(Number(id))) {   // pedido do usuário: Pegar num "Nunca" tira a regra (liberar só um mapa fica no detalhe)
		await run(() => clearRules(id), `${name}: regra tirada, volta a ser pego em todo mapa.`);
		return;
	}
	if (to === 'never' || to === 'hard') {   // o "never" tira a exceção deste mapa; depois liga ou desliga o "mesmo"
		await run(async () => {
			if (stateOf(id, map) !== 'never') await setRule(id, map, 'never');
			if (S.hard.has(Number(id)) !== (to === 'hard')) await setRule(id, map, to === 'hard' ? 'hard' : 'soft');
		}, () => `${name}: ${neverText(id)}`);
		return;
	}
	await run(() => setRule(id, map, to), to === 'take' ? `${name}: volta a ser pego em ${nm}.` : `${name}: não é mais pego em ${nm}.`);
}

// ---------------------------------------------------------------- aba Mapa
let mapCb = null;
function drawMap() {
	const view = ui.view || curMap();
	mapCb?.paint();
	const here = $('.lfw-here');
	here.innerHTML = view === curMap() ? '● você está aqui' : `<a href="#" data-a="gocur">voltar para ${esc(mapLabel(curMap()))}</a>`;
	const list = $('[data-list="map"]'), drops = dropsOf(view);
	const rl = $('.lfw-reload'), busy = WorldData.mapLoading(view);
	rl.disabled = busy; rl.classList.toggle('spin', busy);
	if (!drops) { list.innerHTML = `<div class="lfw-hdr cols"></div>${'<div class="lfw-r cols sk"><span class="ui-sk"></span><span class="ui-sk"></span></div>'.repeat(8)}`; $('.lfw-chips').innerHTML = ''; drawDetail('map'); return; }
	wantInfo(drops.map(x => x.it));
	const q = fold($('[data-q="map"]').value.trim()), chip = ui.only ? 'f' : (['all', 'equip', 'use', 'etc', 'card'].includes(prefs.chip) ? prefs.chip : 'all');
	const cnt = k => drops.filter(x => kindOf(x.type) === k).length;
	const nf = drops.filter(x => x.type !== 6 && stateOf(x.it, view) !== 'take').length;
	$('.lfw-chips').innerHTML = [['all', 'Todos', drops.length], ...TYPES.map(([k, n]) => [k, n, cnt(k)])].map(([k, n, c]) => `<button class="ui-chip${chip === k ? ' on' : ''}" data-chip="${k}">${n} <span class="n">${c}</span></button>`).join('')
		+ `<span class="ui-grow"></span><button class="ui-chip${chip === 'f' ? ' on' : ''}" data-chip="f">Só filtrados <span class="n">${nf}</span></button>`;
	let L = drops.filter(x => chip === 'all' || (chip === 'f' ? x.type !== 6 && stateOf(x.it, view) !== 'take' : kindOf(x.type) === chip));
	if (q) L = L.filter(x => fold(itemName(x.it)).includes(q) || String(x.it).startsWith(q) || x.from.some(([m]) => fold(m ? mobName(m) : 'mapa').includes(q)));
	const best = x => Math.max(0, ...x.from.map(f => f[1]));
	const key = { name: x => itemName(x.it), chance: best, npc: x => info.get(x.it)?.npc ?? -1, st: x => ORD[state4(x.it, view)] }[prefs.sortK] || best;
	L.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'string' ? x.localeCompare(y) : x - y) * prefs.sortD; });
	const normal = L.filter(x => x.type !== 6), cards = L.filter(x => x.type === 6);   // cartas sempre no fim, ordenadas entre si
	const H = (k, t, cls = '') => `<span class="${cls}${prefs.sortK === k ? ' on' : ''}" data-sort="${k}" title="Ordenar">${t}<i>${prefs.sortK === k ? (prefs.sortD > 0 ? '▲' : '▼') : ''}</i></span>`;
	const row = x => {
		const card = x.type === 6, p = info.get(x.it), from = x.from.map(([m, r]) => `${m ? mobName(m) : 'Mapa'} ${pct(r)}`).join(' · ');
		return `<div class="lfw-r cols${x.it === ui.sel ? ' sel' : ''}" data-id="${x.it}" data-map="${esc(view)}" data-card="${card ? 1 : 0}">
			<span class="islot${card ? ' card' : ''}" data-slot="${x.it}"></span>
			<div class="nm"><div class="l1"><b>${esc(itemName(x.it))}</b>${why(x.it, view, card)}</div><small title="${esc(from)}">${esc(from)}</small></div>
			<div class="num">${pct(best(x))}<small>${per(x.per)}/100</small></div>
			<div class="num"><span class="${p ? (p.npc ? 'ui-zeny' : 'lfw-bad') : 'ui-muted'}">${p ? (p.npc ? `${fmt(p.npc)} z` : '—') : '…'}</span></div>
			<div>${st3(x.it, view, card, x.type)}</div></div>`;
	};
	const top = list.scrollTop;
	list.innerHTML = `<div class="lfw-hdr cols"><span></span>${H('name', 'Item · cai de (chance com seus bônus)')}${H('chance', 'Chance', 'num')}${H('npc', 'NPC', 'num')}${H('st', 'Neste mapa')}</div>`
		+ (L.length ? normal.map(row).join('') + (cards.length ? `<div class="lfw-cards">🃏 Cartas <span>· sempre pegas; só para você ver a chance (com seus bônus)</span></div>${cards.map(row).join('')}` : '')
			: '<div class="ui-empty">Nada com esse filtro.</div>');
	list.scrollTop = top;
	list.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(s.dataset.slot), { count: 0, menu: () => rowMenu(+s.dataset.slot, view, s.classList.contains('card')) }));
	if (!ui.sel || !drops.some(x => x.it === ui.sel)) ui.sel = (normal[0] || cards[0])?.it || 0;
	list.querySelector(`.lfw-r[data-id="${ui.sel}"]`)?.classList.add('sel');
	drawDetail('map');
}
function rowMenu(id, map, card) {
	return [{ title: itemName(id) }, ...LF.menu(id, map, card), { label: 'Informações do item', icon: 'ℹ', action: () => ItemSlot.showInfo(plain(id)) }];
}

// ---------------------------------------------------------------- detalhe (abas Mapa e Regras)
function drawDetail(pane) {
	const box = $(`[data-det="${pane}"]`);
	if (!box) return;
	const id = ui.sel, map = pane === 'map' ? (ui.view || curMap()) : (ui.selMap && ui.selMap !== '*' ? ui.selMap : curMap());
	if (!id) { box.innerHTML = '<div class="ui-empty">Escolha um item na lista.</div>'; return; }
	const drop = (dropsOf(map, false) || []).find(x => x.it === id), p = info.get(id);
	const card = drop ? drop.type === 6 : p?.type === 6;
	wantInfo([id]);
	const st = card ? 'take' : stateOf(id, map), nm = mapLabel(map);
	const affix = mayAffix(id, drop?.type), hard = st === 'never' && S.hard.has(id), saved = affix && !hard && savedBy();
	const pass = passList().filter(x => x.id === id).length;
	const say = card ? 'Carta: sempre pega. A chance já conta seus bônus de drop.'
		: st === 'take' ? (S.never.has(id) ? `Liberado em ${nm}. Nos outros mapas, nunca.` : 'Pegando normalmente.')
		: `${st === 'never' ? 'Filtrado em todo mapa.' : 'Filtrado só neste mapa.'} ${p ? `${p.npc ? `Cada drop vira ${fmt(p.npc)} z na hora` : 'Sem preço no NPC: cada drop é descartado'}${saved ? `, menos com ${saved}` : hard ? ', com afixo ou não' : ''}.` : ''}`;
	const c = sess.get(`${map}|${id}`);
	const m = card ? null : modsOf(id);
	const mods = card ? '' : MOD_LIST.map(x => `<div class="mr"><span>${x.n}</span><span class="st${m?.[x.k] ? ' has' : ''}" title="${esc(m?.[x.k] || '')}">${m ? (m[x.k] ? `✓ ${esc(m[x.k])}` : 'sem regra') : '<span class="ui-sk"></span>'}</span>
		<button class="ui-btn ghost sm" data-mod="${x.k}" ${x.has() ? '' : 'disabled'}>${m?.[x.k] ? 'Editar' : 'Criar regra'}</button></div>`).join('');
	const anyMod = m && MOD_LIST.some(x => m[x.k]);
	box.innerHTML = `<div class="top"><span class="islot lg${card ? ' card' : ''}" data-slot="${id}"></span><div><b>${esc(itemName(id))}</b><small>#${id} · ${p ? (p.npc ? `vende por ${fmt(p.npc)} z` : 'sem preço no NPC') : '…'}</small></div></div>
		<div class="blk"><h4>Em ${esc(nm)}</h4>${st3(id, map, card, drop?.type)}<div class="say">${esc(say)}</div>
			${card ? '' : `<div class="acts"><button class="ui-btn sm" data-allow="${id}" data-amap="${esc(map)}" title="Continua Nunca nos outros mapas" ${st === 'never' ? '' : 'disabled'}>Liberar só neste mapa</button>
			<button class="ui-btn sm ghost" data-clear="${id}" title="Tira o Nunca, as exceções e os Não aqui de todos os mapas" ${hasRules(id) ? '' : 'disabled'}>Tirar todas as regras deste item</button></div>`}</div>
		<div class="blk"><h4>Cai de <em>· chance com seus bônus</em></h4><div class="mobs">${drop ? drop.from.map(([mb, r]) => `<div><span>${esc(mb ? mobName(mb) : 'Drop do mapa')}</span><span>${pct(r)}</span></div>`).join('') : '<div><span class="ui-muted">Não cai neste mapa.</span></div>'}</div></div>
		<div class="blk"><h4>Nesta sessão</h4>${c?.n ? `${fmt(c.n)} evitado${c.n > 1 ? 's' : ''}${c.z ? ` · <span class="ui-zeny">+${fmt(c.z)} z</span>` : ' · descartados'}` : '<span class="ui-muted">Nenhum filtrado ainda.</span>'}
			${card ? '' : `<div class="ps" title="Entre os 50 últimos itens da conta que passaram pelas proteções. A lista completa está na aba Histórico.">Pegos por proteção: ${pass || 'nenhum'} <span class="ui-muted">(nos 50 últimos)</span></div>`}</div>
		${card ? '' : `<div class="blk mods"><h4>Outros módulos</h4>${mods}${st !== 'take' && anyMod ? `<div class="ui-note warn">Enquanto estiver filtrado, este item ${saved ? 'só chega à mochila com afixo' : 'não chega à mochila'}: as regras acima valem para o que você já tem${saved ? ' e para os que passarem' : ''}.</div>` : ''}</div>`}`;
	box.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(id), { count: 0 }));
}

// ---------------------------------------------------------------- aba Regras
let addCb = null, itemAc = null;
function drawRules() {
	const q = fold($('[data-q="rules"]').value.trim()), out = [];
	const ok = (id, mp) => !q || fold(itemName(id)).includes(q) || String(id).startsWith(q.replace(/^#/, '')) || (mp && (fold(mapLabel(mp)).includes(q) || mp.includes(q)));
	const row = (id, mp, txt) => { const p = info.get(id); return `<div class="lfw-rr${id === ui.sel && mp === ui.selMap ? ' sel' : ''}" data-id="${id}" data-map="${esc(mp)}"><span class="islot" data-slot="${id}"></span>
		<div><b>${esc(itemName(id))}</b> <small>#${id}</small><br><small>${esc(txt)}</small></div>
		<small class="${p ? (p.npc ? 'ui-zeny' : 'lfw-bad') : 'ui-muted'}">${p ? (p.npc ? `vende ${fmt(p.npc)} z` : 'descarta') : '…'}</small>
		<button class="ui-btn ghost sm" data-del="${id}" data-dmap="${esc(mp)}">Tirar regra</button></div>`; };
	const neverRow = id => `${S.hard.has(id) ? 'nunca mesmo (nem com afixo)' : 'nunca'}${allowedIn(id).length ? ` · liberado em ${allowedIn(id).map(mapLabel).join(', ')}` : ''}`;
	const here = [];
	for (const [mp, r] of S.maps) for (const [id, k] of r) if (k === 2) here.push([id, mp]);
	const never = [...S.never].sort((a, b) => itemName(a).localeCompare(itemName(b)));
	wantInfo([...never, ...here.map(x => x[0])]);
	if (prefs.rv === 'map') {
		const byMap = new Map();
		for (const [id, mp] of here) if (ok(id, mp)) (byMap.get(mp) || byMap.set(mp, []).get(mp)).push(id);
		for (const mp of [...byMap.keys()].sort((a, b) => mapLabel(a).localeCompare(mapLabel(b)))) {
			out.push(`<div class="lfw-grp">${esc(mapLabel(mp))} <span class="n">${mp}${mp === curMap() ? ' · você está aqui' : ''} · ${byMap.get(mp).length}</span></div>`);
			for (const id of byMap.get(mp)) out.push(row(id, mp, 'só neste mapa'));
		}
		const g = never.filter(id => ok(id));
		out.push(`<div class="lfw-grp">Em todo mapa <span class="n">${g.length} · valem em qualquer mapa</span></div>`);
		for (const id of g) out.push(row(id, '*', neverRow(id)));
	} else {
		const g = never.filter(id => ok(id));
		out.push(`<div class="lfw-grp">Em todo mapa <span class="n">${g.length}</span></div>`);
		for (const id of g) out.push(row(id, '*', neverRow(id)));
		const L = here.filter(([id, mp]) => ok(id, mp)).sort((a, b) => itemName(a[0]).localeCompare(itemName(b[0])));
		out.push(`<div class="lfw-grp">Só em alguns mapas <span class="n">${L.length}</span></div>`);
		for (const [id, mp] of L) out.push(row(id, mp, `não pegar em ${mapLabel(mp)}`));
	}
	const list = $('[data-list="rules"]'), top = list.scrollTop;
	list.innerHTML = S.loaded ? out.join('') : ui.loadErr ? `<div class="ui-empty" data-retry style="cursor:pointer">${RETRY_TEXT}</div>` : '<div class="ui-empty">Lendo as regras…</div>';
	list.onclick = e => { if (e.target?.closest?.('[data-retry]')) loadAll(); };   // #947: saída do "Lendo as regras…"
	list.scrollTop = top;
	list.querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(s.dataset.slot), { count: 0, menu: () => rowMenu(+s.dataset.slot, s.closest('.lfw-rr').dataset.map === '*' ? curMap() : s.closest('.lfw-rr').dataset.map, false) }));
	list.querySelector('.lfw-rr.new')?.scrollIntoView({ block: 'nearest' });
	$$('[data-rv]').forEach(b => b.classList.toggle('on', b.dataset.rv === prefs.rv));
	drawDetail('rules');
}
function syncAdd() {
	addCb.btn.disabled = ui.addScope !== 'here';
	$('[data-a="add"]').disabled = !ui.addItem;
	$$('[data-scope]').forEach(b => b.classList.toggle('on', b.dataset.scope === ui.addScope));
}
async function addRule() {
	const id = ui.addItem, map = ui.addScope === 'here' ? (ui.addMap || curMap()) : (curMap() || ui.addMap);
	if (!id || !map) return;
	const ok = await run(() => setRule(id, map, ui.addScope), ui.addScope === 'never' ? `${itemName(id)}: nunca pegar, em todo mapa.` : `${itemName(id)}: não pegar em ${mapLabel(map)}.`);
	if (!ok) return;
	ui.sel = id; ui.selMap = ui.addScope === 'never' ? '*' : map;
	itemAc.reset();
	drawRules();
}

// ---------------------------------------------------------------- aba Histórico
async function drawHist(reload) {
	$$('[data-hs]').forEach(b => b.classList.toggle('on', b.dataset.hs === ui.hs));
	let rows;
	if (ui.hs === 's') rows = [...sess.values()].filter(e => e.n > 0).map(e => ({ map: e.map, id: e.id, n: e.n, z: e.z, at: e.at }));
	else {
		if (!ui.hist || reload) {
			$('[data-list="hist"]').innerHTML = '<div class="ui-empty"><span class="ui-spinner"></span> Lendo o histórico…</div>';
			try { const d = await req('hist', 15000); const now = Date.now(); ui.hist = (d.d || []).map(([map, id, n, z, a]) => ({ map, id: Number(id), n: Number(n), z: Number(z), at: now - Number(a) * 1000 })); }
			catch (e) { toast(String(e?.message || e), 'bad'); ui.hist = []; }
		}
		rows = ui.hist;
	}
	rows = rows.slice().sort((a, b) => b.n - a.n);
	wantInfo(rows.map(r => r.id));
	const n = rows.reduce((t, r) => t + r.n, 0), z = rows.reduce((t, r) => t + r.z, 0), d = rows.filter(r => !r.z).reduce((t, r) => t + r.n, 0);
	$('.lfw-stats').innerHTML = [['Itens evitados', fmt(n), ''], ['Zeny das vendas na hora', `+${fmt(z)} z`, 'ui-zeny'], ['Descartados (sem preço)', fmt(d), ''], ['Passaram pelas proteções', fmt(passList().length), '']]
		.map(([a, b, c]) => `<div class="ui-stat"><small>${a}</small><b class="${c}">${b}</b></div>`).join('');
	$('[data-list="hist"]').innerHTML = rows.length ? `<table class="ui-table"><thead><tr><th></th><th>Item</th><th>Mapa</th><th class="r">Vezes</th><th class="r">Resultado</th><th>Último</th></tr></thead><tbody>
		${rows.slice(0, 1500).map(r => `<tr data-id="${r.id}"><td class="ic"><span class="islot sm" data-slot="${r.id}"></span></td><td>${esc(itemName(r.id))}</td><td title="${esc(r.map)}">${esc(mapLabel(r.map))}</td>
			<td class="r">${fmt(r.n)}</td><td class="r">${r.z ? `<span class="ui-zeny">+${fmt(r.z)} z</span>` : '<span class="lfw-bad">descartado</span>'}</td><td class="ui-muted">${ago(r.at)}</td></tr>`).join('')}</tbody></table>`
		: `<div class="ui-empty">${ui.hs === 's' ? 'Nada filtrado nesta sessão ainda.' : 'Nada no histórico.'}</div>`;
	$('[data-list="hist"]').querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(s.dataset.slot), { count: 0 }));
	const WHY = { tier: 'afixo', affix: 'afixo protegido', perfect: 'afixo perfeito', pin: 'fixado no Contador de Loot' };
	const pl = passList();
	$('.lfw-pl').innerHTML = pl.length ? pl.map(x => `<div class="pi"><span class="islot sm" data-slot="${x.id}"></span><div><b>${esc(itemName(x.id))}</b>
		<small>${esc(WHY[x.why] || x.why)}${x.opt ? `: <span style="color:var(--affix-t${tierOf(x.opt)})">${esc(affixName(x.opt).replace(/\bN\b/, String(x.val)))}</span>` : ''} · ${esc(mapLabel(x.map))} · ${ago(x.at)}</small></div></div>`).join('')
		: '<div class="ui-empty">Nenhum ainda.</div>';
	$('.lfw-pl').querySelectorAll('[data-slot]').forEach(s => ItemSlot.fill(s, plain(s.dataset.slot), { count: 0 }));
}
let clearArmed = 0;
async function clearHist(b) {
	if (!clearArmed) { b.classList.add('armed'); b.textContent = 'Confirmar: apagar tudo?'; clearArmed = setTimeout(() => { clearArmed = 0; b.classList.remove('armed'); b.textContent = 'Limpar histórico'; }, 3000); return; }
	clearTimeout(clearArmed); clearArmed = 0; b.classList.remove('armed'); b.textContent = 'Limpar histórico';
	if (await run(() => req('clearhist'), 'Histórico apagado.')) { ui.hist = []; sess.clear(); LF.passList.length = 0; drawHist(); }
}

// ---------------------------------------------------------------- aba Proteções
let afAc = null;
const affixes = () => Object.keys(META || {}).map(Number).filter(n => n > 0).map(opt => ({ opt, name: affixName(opt), tier: tierOf(opt) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
function drawProt() {
	$('[data-opt="pin"]').checked = S.pin;
	$('[data-a="tieron"]').checked = S.tier > 0;
	const sel = $('[data-a="tier"]');
	sel.value = String(S.tier || prefs.tierPick || 2);
	sel.disabled = !S.tier;
	$('[data-a="perfect"]').checked = !!(ItemGuard.perfectBits() & ItemGuard.LOOT);
	const rules = ItemGuard.affixRules().filter(r => r.mods & ItemGuard.LOOT).sort((a, b) => affixName(a.opt).localeCompare(affixName(b.opt), 'pt-BR'));
	$('[data-afn]').textContent = `${rules.length} protegido${rules.length === 1 ? '' : 's'}`;
	$('.lfw-afl').innerHTML = rules.length ? rules.map(r => {
		const range = ItemGuard.rangeOf(r.opt), fixed = !!range && range.lo === range.hi;
		const where = [r.mods & ItemGuard.RECYCLE && 'Reciclagem', r.mods & ItemGuard.SELL && 'Auto Sell'].filter(Boolean);
		return `<div class="lfw-afr" data-opt="${r.opt}"><i class="dot" style="background:var(--affix-t${tierOf(r.opt)})"></i>
			<div>${esc(affixName(r.opt))}<small>${fixed ? 'Efeito fixo' : r.min > 0 ? `A partir de ${r.min}` : 'Qualquer valor'}${where.length ? ` · também na ${where.join(' e no ')}` : ''}</small></div>
			${fixed ? '<span></span>' : `<input class="ui-input lfw-min" type="number" min="0" value="${r.min || ''}" placeholder="qualquer" title="${range ? `Valor mínimo (faixa ${range.lo} a ${range.hi})` : 'Valor mínimo'}">`}
			<button class="ui-btn ghost sm" data-afrm="${r.opt}">Remover</button></div>`;
	}).join('') : '<div class="ui-empty">Nenhum afixo protegido no Filtro de Loot.</div>';
}

// ---------------------------------------------------------------- aba Configurações
const hk = { on: hkOn, win: hkWin, widget: hkWidget };
const hkControls = [];
function drawCfg() {
	$$('[data-seg="lado"] button').forEach(b => b.classList.toggle('on', b.dataset.v === wprefs.lado));
	$$('[data-seg="aviso"] button').forEach(b => b.classList.toggle('on', b.dataset.v === wprefs.aviso));
	$$('[data-w]').forEach(i => { if (i.type === 'checkbox') i.checked = !!wprefs[i.dataset.w]; else i.value = wprefs[i.dataset.w]; });
	$('[data-opt="chat"]').checked = S.chat;
	$('[data-a="days"]').value = String([7, 30, 90, 0].includes(S.days) ? S.days : 30);
}

// ---------------------------------------------------------------- desenho geral
function drawFoot() {
	$('[data-a="on"]').checked = S.on;
	$('[data-a="widget"]').checked = visible();
	let n = S.never.size; for (const r of S.maps.values()) for (const k of r.values()) if (k === 2) n++;
	const view = curMap(), f = LF.filteredOn(view);
	$('.lfw-meta').textContent = S.loaded ? `${fmt(n)} regra${n === 1 ? '' : 's'}${f ? ` · ${f.length} drop${f.length === 1 ? '' : 's'} filtrado${f.length === 1 ? '' : 's'} em ${mapLabel(view)}` : ''}${S.on ? '' : ' · desligado: pegando tudo'}` : 'Lendo…';
	$('[data-c="rules"]').textContent = n;
	const d = dropsOf(view, false);
	$('[data-c="map"]').textContent = f && d ? `${f.length}/${d.length}` : '';
}
function setTab(t) {
	ui.tab = prefs.tab = t; save();
	$$('.lfw-tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
	$$('.lfw-pane').forEach(p => p.classList.toggle('on', p.dataset.pane === t));
	mapCb?.close(); addCb?.close();
	draw();
}
let drawQueued = 0;
function draw() {
	if (!win.__active) return;
	drawFoot();
	if (ui.tab === 'map') drawMap();
	else if (ui.tab === 'rules') drawRules();
	else if (ui.tab === 'hist') drawHist();
	else if (ui.tab === 'prot') drawProt();
	else drawCfg();
}
function soon() { if (drawQueued) return; drawQueued = requestAnimationFrame(() => { drawQueued = 0; draw(); }); }

// ---------------------------------------------------------------- tamanho da janela e divisória
const MIN_W = 980, MIN_H = 440, DET = [300, 560];
let resizer = null;
/** Largura das colunas de detalhe (divisórias). O tamanho da janela é do WinResize. */
function applyDet() {
	const box = $('#LootFiltroWindow');
	box.style.setProperty('--det-map', `${Math.max(DET[0], prefs.detMap)}px`);
	box.style.setProperty('--det-rules', `${Math.max(DET[0], prefs.detRules)}px`);
}
function initResize() {
	const box = $('#LootFiltroWindow');
	const scale = () => win._host.getBoundingClientRect().width / (win._host.offsetWidth || 1) || 1;
	resizer = WinResize.attach(win, { box, prefs, min: { w: MIN_W, h: MIN_H } });
	box.querySelectorAll('.lfw-split').forEach(bar => {
		const key = bar.dataset.split;
		bar.addEventListener('pointerdown', ev => {
			if (ev.button !== 0) return;
			ev.preventDefault(); ev.stopPropagation();
			const k = scale(), sx = ev.clientX, w0 = prefs[key];
			try { bar.setPointerCapture(ev.pointerId); } catch { /* ponteiro sintético */ }
			bar.classList.add('drag');
			const move = e => { prefs[key] = Math.round(Math.max(DET[0], Math.min(DET[1], w0 - (e.clientX - sx) / k))); applyDet(); };
			const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); bar.classList.remove('drag'); save(); };
			bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
		});
		bar.addEventListener('dblclick', () => { prefs[key] = 300; save(); applyDet(); });
	});
	applyDet();
}

// ---------------------------------------------------------------- montagem
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.lfw-title');
	initResize();
	mapCb = mapCombo($('[data-cb="map"]'), () => ui.view || curMap(), m => { ui.view = m; ui.only = false; ui.sel = 0; draw(); });
	addCb = mapCombo($('[data-cb="add"]'), () => ui.addMap || curMap(), m => { ui.addMap = m; });
	itemAc = autocomplete($('[data-ac="item"]'), 'Nova regra: item pelo nome ou #id', t => {
		const L = /^\d+$/.test(t) ? searchItems(t, 12) : searchItems(t, 24);
		return L.map(it => {
			const g = S.never.has(it.id), mm = [...S.maps.values()].filter(x => x.get(it.id) === 2).length;
			return { html: `<div class="op" data-v="${it.id}" data-label="${esc(it.name)} #${it.id}"><span class="islot sm" data-slot="${it.id}"></span><span>${hlTxt(it.name, t)}</span><small>#${it.id}</small><span class="tg">${g ? 'já: nunca' : mm ? `já: ${mm} mapa${mm > 1 ? 's' : ''}` : ''}</span></div>` };
		});
	}, v => { ui.addItem = Number(v) || 0; syncAdd(); });
	afAc = autocomplete($('[data-ac="affix"]'), 'Buscar afixo', t => affixes().filter(a => fold(a.name).includes(t)).map(a => {
		const range = ItemGuard.rangeOf(a.opt), had = ItemGuard.affixRules().find(x => x.opt === a.opt);
		return { html: `<div class="op af" data-v="${a.opt}" data-label="${esc(a.name)}"><i class="dot" style="background:var(--affix-t${a.tier})"></i><span>${hlTxt(a.name, t)}</span><small>${range ? (range.lo === range.hi ? 'fixo' : `${range.lo}–${range.hi}`) : ''}</small><span class="tg">${had && had.mods & ItemGuard.LOOT ? 'já protegido' : ''}</span></div>` };
	}), v => {
		ui.afPick = Number(v) || 0;
		const range = ItemGuard.rangeOf(ui.afPick), mi = $('[data-a="afmin"]');
		mi.disabled = !ui.afPick || (!!range && range.lo === range.hi);
		mi.placeholder = range && range.lo !== range.hi ? `mín. ${range.lo}–${range.hi}` : 'mín.';
		$('[data-a="afadd"]').disabled = !ui.afPick;
	});
	UiTheme.searchAll?.(r);
	r.addEventListener('click', async e => {
		const t = e.target;
		const b3 = t.closest('.lfw-st3 button');
		if (b3) { const g = b3.parentElement; await setState(+g.dataset.id, g.dataset.map, b3.dataset.s); return; }
		const tab = t.closest('[data-tab]');
		if (tab) { setTab(tab.dataset.tab); return; }
		const a = t.closest('[data-a]')?.dataset.a;
		if (a === 'close') { this.close(); return; }
		if (a === 'reload') { WorldData.refreshMap(ui.view || curMap()); draw(); return; }
		if (a === 'gocur') { e.preventDefault(); ui.view = curMap(); ui.sel = 0; draw(); return; }
		if (a === 'add') { addRule(); return; }
		if (a === 'clearhist') { clearHist(t.closest('[data-a]')); return; }
		if (a === 'afadd') {
			const opt = ui.afPick, had = ItemGuard.affixRules().find(x => x.opt === opt), min = Number($('[data-a="afmin"]').value) || 0;
			if (opt && await run(() => ItemGuard.setAffix(opt, $('[data-a="afmin"]').disabled ? 0 : min, (had?.mods || 0) | ItemGuard.LOOT), `${affixName(opt)}: protegido no Filtro de Loot.`)) { $('[data-a="afmin"]').value = ''; afAc.reset(); }
			return;
		}
		const chip = t.closest('[data-chip]');
		if (chip && !chip.closest(".lfw-acd")) { if (chip.dataset.chip === 'f') ui.only = !ui.only; else { ui.only = false; prefs.chip = chip.dataset.chip; save(); } drawMap(); return; }
		const sort = t.closest('[data-sort]');
		if (sort) { const k = sort.dataset.sort; if (prefs.sortK === k) prefs.sortD = -prefs.sortD; else { prefs.sortK = k; prefs.sortD = k === 'name' ? 1 : -1; } save(); drawMap(); return; }
		const sc = t.closest('[data-scope]');
		if (sc) { ui.addScope = sc.dataset.scope; syncAdd(); return; }
		const rv = t.closest('[data-rv]');
		if (rv) { prefs.rv = rv.dataset.rv; save(); drawRules(); return; }
		const hs = t.closest('[data-hs]');
		if (hs) { ui.hs = hs.dataset.hs; drawHist(ui.hs === 't'); return; }
		const un = t.closest('[data-unallow]');
		if (un) { const id = +un.dataset.unallow, mp = un.dataset.umap; await run(() => delRule(id, mp), `${itemName(id)}: volta a ser filtrado em ${mapLabel(mp)}.`); return; }
		const al = t.closest('[data-allow]');
		if (al) { const id = +al.dataset.allow, mp = al.dataset.amap; ui.sel = id; await run(() => setRule(id, mp, 'take'), `${itemName(id)}: liberado só em ${mapLabel(mp)}.`); return; }
		const cl = t.closest('[data-clear]');
		if (cl) { const id = +cl.dataset.clear; await run(() => clearRules(id), `${itemName(id)}: regras tiradas, volta a ser pego em todo mapa.`); return; }
		const del = t.closest('[data-del]');
		if (del) { const id = +del.dataset.del, mp = del.dataset.dmap; await run(() => delRule(id, mp), `${itemName(id)}: regra tirada.${mp === '*' ? ' Volta a ser pego em todo mapa.' : ` Volta a ser pego em ${mapLabel(mp)}.`}`); return; }
		const mod = t.closest('[data-mod]');
		if (mod) { MOD_LIST.find(x => x.k === mod.dataset.mod)?.open(ui.sel); return; }
		const rm = t.closest('[data-afrm]');
		if (rm) { const opt = +rm.dataset.afrm, had = ItemGuard.affixRules().find(x => x.opt === opt); await run(() => ItemGuard.setAffix(opt, had?.min || 0, (had?.mods || 0) & ~ItemGuard.LOOT), `${affixName(opt)}: não protege mais no Filtro de Loot.`); return; }
		const seg = t.closest('[data-seg] button');
		if (seg) {
			const k = seg.parentElement.dataset.seg;
			wprefs[k] = seg.dataset.v; wprefs.save();
			if (k === 'lado') relayout();
			drawCfg(); return;
		}
		const row = t.closest('.lfw-r[data-id], .lfw-rr[data-id]');
		if (row && !t.closest('button')) { ui.sel = +row.dataset.id; ui.selMap = row.dataset.map || ''; $$(`.lfw-r.sel, .lfw-rr.sel`).forEach(x => x.classList.remove('sel')); row.classList.add('sel'); drawDetail(ui.tab === 'rules' ? 'rules' : 'map'); }
	});
	r.addEventListener('change', async e => {
		const t = e.target;
		if (t.dataset.a === 'on') { await run(() => setOn(t.checked), t.checked ? 'Filtro de Loot ligado.' : 'Filtro de Loot desligado: pegando tudo.'); drawFoot(); }
		else if (t.dataset.a === 'widget') { toggleOpen(t.checked); }
		else if (t.dataset.opt) await run(() => setOpt(t.dataset.opt, t.checked ? 1 : 0), 'Ajuste salvo.');
		else if (t.dataset.a === 'tieron') { await run(() => setOpt('tier', t.checked ? (prefs.tierPick || 2) : 0), 'Ajuste salvo.'); drawProt(); }
		else if (t.dataset.a === 'tier') { prefs.tierPick = Number(t.value); save(); await run(() => setOpt('tier', prefs.tierPick), 'Ajuste salvo.'); }
		else if (t.dataset.a === 'perfect') { const bits = ItemGuard.perfectBits(); await run(() => ItemGuard.setPerfect(t.checked ? bits | ItemGuard.LOOT : bits & ~ItemGuard.LOOT), 'Ajuste salvo.'); }
		else if (t.dataset.a === 'days') await run(() => setOpt('days', Number(t.value)), 'Ajuste salvo.');
		else if (t.dataset.w) { wprefs[t.dataset.w] = t.type === 'checkbox' ? t.checked : t.value; wprefs.save(); relayout(); }
		else if (t.classList.contains('lfw-min') && t.closest('.lfw-afr')) {
			const opt = +t.closest('.lfw-afr').dataset.opt, had = ItemGuard.affixRules().find(x => x.opt === opt);
			if (had) await run(() => ItemGuard.setAffix(opt, Number(t.value) || 0, had.mods), 'Valor mínimo salvo.');
		}
	});
	let typing = 0;
	r.addEventListener('input', e => { const q = e.target.dataset?.q; if (!q) return; clearTimeout(typing); typing = setTimeout(() => (q === 'map' ? drawMap() : drawRules()), 150); });
	// o jogo não lê as teclas digitadas nos campos
	r.addEventListener('keydown', e => { if (e.target.matches?.('input, select') && e.key !== 'Escape') e.stopPropagation(); });
	// fora da lista de mapas ou do autocompletar: fecha
	r.addEventListener('pointerdown', e => {
		for (const c of [mapCb, addCb]) if (c && !c.dd.hidden && !c.dd.parentElement.contains(e.target)) c.close();
		for (const a of [itemAc, afAc]) if (a && !a.list.hidden && !a.list.parentElement.contains(e.target)) a.close();
	});
	for (const [k, x] of Object.entries(hk)) hkControls.push(mountHotkeyControl({ root: r, record: $(`[data-hk="${k}"]`), clear: $(`[data-hkc="${k}"]`), theme: 'dark', get: x.key, set: x.set }));
	onChange((what, key) => {
		if (!this.__active) return;
		if (what === 'mods' && key === ui.sel) drawDetail(ui.tab === 'rules' ? 'rules' : 'map');
		else if (what === 'sess' && ui.tab === 'hist' && ui.hs === 's') drawHist();
		else if (what === 'widget') drawFoot();
		else if (what !== 'mods') soon();
	});
	WorldData.onChange((what, key) => { if (this.__active && ((what === 'map' && (key === (ui.view || curMap()) || key === curMap())) || what === 'cat')) soon(); });
	ItemGuard.onChange(() => { if (this.__active && ui.tab === 'prot') drawProt(); });
	syncAdd();
};
win.onAppend = function () {
	resizer?.apply();
	applyDet();
	if (!ui.view) ui.view = curMap();
	setTab(ui.tab);
	setSub();
	if (hasTransport()) {
		loadAll();
		ItemGuard.load?.().catch(() => {});
	}
};
/** Regras e sessão. Falhou sem as regras: a lista diz e deixa tentar de novo, em vez de ficar em "Lendo as regras…" (#947). */
function loadAll() {
	if (ui.loadErr) { ui.loadErr = false; draw(); }
	Promise.all([!S.loaded && loadRules(), loadSess()].filter(Boolean)).catch(() => { ui.loadErr = !S.loaded; }).finally(() => { if (win.__active) draw(); });
}
win.onRemove = function () {
	mapCb?.close(); addCb?.close(); itemAc?.close(); afAc?.close();
	for (const c of hkControls) c?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; save();
	setSub();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const open = [mapCb, addCb].find(c => c && !c.dd.hidden) || [itemAc, afAc].find(a => a && !a.list.hidden);
	if (open) open.close();
	else this.close();
	return false;
};
/** Abre a janela numa aba: `opts.map` = mapa da aba Mapa, `opts.id` = item escolhido, `opts.only` = só os filtrados. */
win.show = function (tab, opts = {}) {
	this.keepOpen = true;
	if (opts.map) ui.view = opts.map;
	if (opts.id) { ui.sel = Number(opts.id); ui.selMap = opts.map || ''; }
	if (opts.only != null) ui.only = !!opts.only;
	if (!this.__active) this.append(); else this.focus?.();
	if (tab) setTab(tab); else draw();
};
win.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.show(); };
win.toast = toast;
globalThis.__lootFiltroWindow = win;
export default UIManager.addComponent(win);
