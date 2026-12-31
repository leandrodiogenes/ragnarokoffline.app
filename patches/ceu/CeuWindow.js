/**
 * UI/Components/CeuWindow/CeuWindow.js — Esc → "Céu e nuvens" (épico 63, #960). Prévia aprovada: ro-source/docs/nuvens/preview.html.
 *
 * Três abas, tudo do SERVIDOR (vale para todos; só GM 99 grava, os outros veem os ajustes):
 * - Por cima: a camada entre o personagem e a câmera (CeuCamada);
 * - Céu do mapa: fundo, névoa, estrelas e nuvens embaixo de cada mapa (CeuMapa, pelo Sky.init);
 * - Mapas: onde a camada por cima fica desligada e de onde vem o céu de cada mapa.
 * O efeito aparece na hora (previewUp/previewSky) e é gravado meio segundo depois do último ajuste.
 * Dados e protocolo: Renderer/Effects/Ceu/CeuDados.js (@cdata, espaço ceu). Instalado por scripts/mochila/ceu.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import DB from 'DB/DBManager.js';
import MapSkyData from 'DB/Effects/MapSkyData.js';
import { MapTable } from 'DB/Map/MapDatabase.js';
import CeuDados from 'Renderer/Effects/Ceu/CeuDados.js';
import CeuMapa from 'Renderer/Effects/Ceu/CeuMapa.js';

const WIDTH = 410;
const MAX_ROWS = 200;
const CSS = `
:host{width:${WIDTH}px;--ui-mod:#7fb4e6}
#CeuWindow{position:relative;width:${WIDTH}px;height:660px;max-height:calc(100vh - 40px);display:flex;flex-direction:column}
.cw-title{touch-action:none}
#CeuWindow .ui-win-body{padding:0;gap:0;overflow:hidden}
.cw-who{margin:var(--ui-pad) var(--ui-pad) 0}
.page{flex:1;min-height:0;overflow:auto;padding:var(--ui-pad);display:flex;flex-direction:column;gap:var(--ui-gap)}
.page[hidden]{display:none}
.ui-row .ui-range{width:170px;flex:none}
.ui-row .ui-range output{min-width:52px}
.seg-wide{display:flex;padding:0 12px 12px}
.seg-wide .ui-seg{flex:1;display:flex}
.seg-wide .ui-seg button{flex:1;padding:0 4px}
.presets{display:flex;flex-wrap:wrap;gap:6px;padding:0 12px 12px}
.colors{display:flex;gap:6px;align-items:center;padding:0 12px 12px;flex-wrap:wrap}
.sw{width:30px;height:30px;min-height:0;border-radius:min(8px, var(--ui-r-max, 99px));border:2px solid var(--ui-line-2);cursor:pointer;padding:0}
.sw.on{border-color:var(--ui-ac);box-shadow:0 0 0 2px var(--ui-ac-soft)}
.sw:disabled{cursor:default}
.sw[data-c="white"],.sw[data-l="ffffff"]{background:#ffffff} /* tema:amostra */
.sw[data-c="gray"]{background:#8d939c} /* tema:amostra */
.sw[data-c="dusk"]{background:linear-gradient(135deg,#ffcf9e,#e98a7a)} /* tema:amostra */
.sw[data-c="sky"]{background:linear-gradient(135deg,#bfe0ff,#7fa9e0)} /* tema:amostra */
.sw[data-b="000000"]{background:#000000} /* tema:amostra */
.sw[data-b="9cceff"]{background:#9cceff} /* tema:amostra */
.sw[data-b="f0a77c"]{background:#f0a77c} /* tema:amostra */
.sw[data-b="141c3a"]{background:#141c3a} /* tema:amostra */
.sw[data-l="ffd6e4"]{background:#ffd6e4} /* tema:amostra */
.sw[data-l="969ca6"]{background:#969ca6} /* tema:amostra */
.sw[data-l="ffc4a0"]{background:#ffc4a0} /* tema:amostra */
.colors .lbl{width:100%;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);min-height:1.3em}
.colors input[type=color]{width:46px;height:30px;padding:0;border:1px solid var(--ui-line-2);border-radius:min(8px, var(--ui-r-max, 99px));background:none;cursor:pointer}
.dir{display:inline-grid;grid-template-columns:repeat(3,26px);gap:3px}
.dir button{width:26px;height:26px;min-height:0;padding:0;border-radius:min(6px, var(--ui-r-max, 99px));border:1px solid var(--ui-line);background:var(--ui-field);color:var(--ui-tx-2);cursor:pointer}
.dir button.on{background:var(--ui-ac);color:var(--ui-ac-tx, #fff);border-color:var(--ui-ac)}
.dir button.mid{visibility:hidden}
.soon{opacity:.55}
.dis{opacity:.45;pointer-events:none}
.pickmap,.copy{display:flex;gap:8px;align-items:center;padding:10px 12px}
.copy{padding-top:0}
.pickmap .ui-select,.copy .ui-select{flex:1;min-width:0}
.pickmap select,.copy select,.style select{width:100%}
.origin{display:flex;align-items:center;gap:8px;padding:0 12px 10px;min-height:32px}
.origin .grow{flex:1}
.origin .ui-btn{min-width:150px}
.style{padding:0 12px 10px}
.style .ui-select{display:flex}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);padding:0 12px 10px;min-height:2.6em;margin:0}
.here{display:flex;align-items:center;gap:10px;padding:10px 12px}
.here .nm{flex:1;min-width:0}
.here .nm b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.here .nm small{color:var(--ui-tx-3)}
.cw-here{min-width:160px}
.filt{display:flex;gap:6px;align-items:center}
.filt .ui-search{flex:1}
.maplist{flex:1;min-height:0}
.maplist td:first-child{width:100%}
.maplist td:nth-child(2){white-space:nowrap}
.maplist .id{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);margin-left:6px}
.maplist tr.off td:first-child b{color:var(--ui-tx-3);text-decoration:line-through}
.maplist tr{cursor:default}
.maplist .ui-switch{gap:0}
.foot-note{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
`;

const win = new GUIComponent('CeuWindow', CSS);
win.render = () => `<div id="CeuWindow" class="ui-win ui-scope">
<div class="cw-title ui-win-title"><span class="ui-title-text">Céu e nuvens</span>
	<button class="cw-close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="ui-tabs cw-tabs"><button class="on" data-tab="up">Por cima</button><button data-tab="sky">Céu do mapa</button><button data-tab="maps">Mapas <span class="c cw-noff">0</span></button></div>
<div class="ui-win-body">
	<div class="ui-note cw-who">Carregando a configuração do servidor…</div>
	<div class="page" data-page="up">
		<div class="ui-card"><h3 class="ui-sec">Onde aparecem</h3>
			<div class="seg-wide"><span class="ui-seg cw-where"><button data-v="off">Desligado</button><button data-v="sky" title="Só onde o mapa tem céu: fundo ou nuvens embaixo">Mapas com céu</button><button data-v="open" title="Todo mapa aberto (dungeon e mapa fechado, nunca)">Todo mapa aberto</button></span></div></div>
		<div class="ui-card"><h3 class="ui-sec">Prontos<span class="grow"></span><button class="ui-btn sm ghost cw-reset" title="Volta a camada por cima ao padrão (Leve)">Voltar ao padrão</button></h3>
			<div class="presets cw-presets">
				<button class="ui-chip" data-p="leve">Leve</button><button class="ui-chip" data-p="nublado">Nublado</button>
				<button class="ui-chip" data-p="tempestade">Tempestade</button><button class="ui-chip" data-p="entardecer">Entardecer</button>
				<button class="ui-chip" data-p="sonho">Sonho</button><button class="ui-chip" data-p="custom" disabled>Personalizado</button></div></div>
		<div class="ui-card"><h3 class="ui-sec">Camada</h3>
			${range('height', 'Altura', 'acima do personagem', 60, 1000)}
			${range('thick', 'Espessura', 'todas juntas ou espalhadas', 0, 160)}
			${range('alpha', 'Intensidade', 'o quanto cobrem', 5, 100)}
			${range('count', 'Quantidade', '', 5, 150)}
			${range('size', 'Tamanho', '', 40, 220)}</div>
		<div class="ui-card"><h3 class="ui-sec">Vento</h3>
			${range('wind', 'Velocidade', '', 0, 100)}
			<div class="ui-row"><div class="lab">Direção<small class="cw-dirname"></small></div>
				<div class="dir cw-dir">
					<button data-d="315" title="Noroeste">↖</button><button data-d="0" title="Norte">↑</button><button data-d="45" title="Nordeste">↗</button>
					<button data-d="270" title="Oeste">←</button><button class="mid" tabindex="-1"></button><button data-d="90" title="Leste">→</button>
					<button data-d="225" title="Sudoeste">↙</button><button data-d="180" title="Sul">↓</button><button data-d="135" title="Sudeste">↘</button></div></div></div>
		<div class="ui-card"><h3 class="ui-sec">Cor</h3>
			<div class="colors cw-colors">
				<button class="sw" data-c="white" title="Branco"></button><button class="sw" data-c="gray" title="Cinza de chuva"></button>
				<button class="sw" data-c="dusk" title="Entardecer"></button><button class="sw" data-c="sky" title="Cor do céu do mapa"></button>
				<input type="color" class="cw-pick" title="Escolher uma cor"><span class="lbl cw-colorname"></span></div></div>
		<div class="ui-card"><h3 class="ui-sec">Personagem e câmera</h3>
			${range('hole', 'Buraco em volta', 'o personagem nunca fica coberto', 0, 320)}
			${range('soft', 'Borda do buraco', 'dura ou suave', 0, 240)}
			${range('gap', 'Some com zoom perto', 'distância mínima da câmera à camada', 20, 300)}
			<div class="ui-row soon"><div class="lab">Sombras no chão<small>manchas que passam com o vento</small></div>
				<span class="ui-tag">fase 2</span><label class="ui-switch"><input type="checkbox" disabled><i></i></label></div></div>
	</div>
	<div class="page" data-page="sky" hidden>
		<div class="ui-card">
			<div class="pickmap"><span class="ui-select"><select class="cw-skymap"></select></span></div>
			<div class="origin"><span class="ui-tag cw-origin"></span><span class="grow"></span>
				<button class="ui-btn sm ghost cw-skyreset">Voltar ao padrão</button></div>
			<div class="copy"><span class="ui-select"><select class="cw-copyfrom"></select></span><button class="ui-btn sm cw-copy">Copiar</button></div></div>
		<div class="ui-card"><h3 class="ui-sec">Fundo<span class="grow"></span><small class="ui-muted">onde o chão acaba</small></h3>
			<div class="colors cw-bg">
				<button class="sw" data-b="000000" title="Preto (abismo)"></button><button class="sw" data-b="9cceff" title="Azul do céu"></button>
				<button class="sw" data-b="f0a77c" title="Entardecer"></button><button class="sw" data-b="141c3a" title="Noite"></button>
				<input type="color" class="cw-bgpick" title="Escolher uma cor"><span class="lbl cw-bgname"></span></div>
			<div class="ui-row"><div class="lab">Névoa no fundo<small>mistura o fundo com a névoa do mapa</small></div>
				<label class="ui-switch"><input type="checkbox" data-s="fog"><i></i></label></div>
			<div class="ui-row"><div class="lab">Estrelas<small>com estrelas, o estilo oficial de nuvens não aparece</small></div>
				<label class="ui-switch"><input type="checkbox" data-s="stars"><i></i></label></div></div>
		<div class="ui-card"><h3 class="ui-sec">Nuvens embaixo</h3>
			<div class="style"><span class="ui-select"><select class="cw-style"></select></span></div>
			<p class="hint cw-stylehint"></p>
			<div class="cw-layers">
				${range('count', 'Quantidade', '', 20, 600, 'l')}
				${range('size', 'Tamanho', '', 5, 120, 'l')}
				${range('depth', 'Profundidade', 'quanto abaixo da ilha', 10, 400, 'l')}
				<div class="colors cw-low" style="padding-top:8px">
					<button class="sw" data-l="ffffff" title="Branco"></button><button class="sw" data-l="ffd6e4" title="Rosado"></button>
					<button class="sw" data-l="969ca6" title="Cinza"></button><button class="sw" data-l="ffc4a0" title="Entardecer"></button></div></div></div>
	</div>
	<div class="page" data-page="maps" hidden>
		<div class="ui-card"><div class="here"><div class="nm"><small>Você está em</small><b class="cw-herename"></b></div>
			<button class="ui-btn sm cw-here">Desativar neste mapa</button></div></div>
		<div class="filt"><input class="cw-q" data-ui-search placeholder="Buscar mapa">
			<span class="ui-seg cw-mf"><button class="on" data-f="all">Todos</button><button data-f="off">Desativados</button><button data-f="sky">Com céu</button></span></div>
		<div class="ui-panel maplist"><table class="ui-table"><thead><tr><th>Mapa</th><th>Céu</th><th class="r">Por cima</th></tr></thead><tbody class="cw-tb"></tbody></table></div>
	</div>
</div>
<div class="ui-win-foot"><span class="grow"></span><span class="foot-note">Salvo no servidor · vale para todos</span></div>
</div>`;
win.needFocus = true;

function range(key, label, small, min, max, kind = 'k') {
	return `<div class="ui-row"><div class="lab">${label}${small ? `<small>${small}</small>` : ''}</div>
		<label class="ui-range"><input type="range" data-${kind}="${key}" min="${min}" max="${max}"><output></output></label></div>`;
}

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const rsw = name => `${CeuDados.mapKey(name)}.rsw`;
const nameOf = map => DB.getMapName(rsw(map), '') || CeuDados.mapKey(map);
const DIRS = { 0: 'para o norte', 45: 'para o nordeste', 90: 'para o leste', 135: 'para o sudeste', 180: 'para o sul', 225: 'para o sudoeste', 270: 'para o oeste', 315: 'para o noroeste' };
const UP_NAME = { white: 'Branco', gray: 'Cinza de chuva', dusk: 'Entardecer', sky: 'Cor do céu do mapa', custom: 'Cor escolhida' };
const BG_NAME = { '000000': 'Preto (abismo)', '9cceff': 'Azul do céu', f0a77c: 'Entardecer', '141c3a': 'Noite' };
const FMT = {
	height: v => v, thick: v => (v ? `±${v}` : 'juntas'), alpha: v => `${v}%`, count: v => v, size: v => `${v}%`, wind: v => (v ? `${v}%` : 'parado'),
	hole: v => v || 'nenhum', soft: v => v || 'dura', gap: v => v, depth: v => v
};

let skyMap = '';
let mf = 'all';
let upTimer = 0;
let skyTimer = 0;

const here = () => CeuDados.mapKey(CeuMapa.current()?.mapname || '');
const gm = () => CeuDados.get().gm;

function toast(text, kind = 'ok') {
	UiTheme.winToast(win, text, kind);
}
async function guard(job, okText) {
	try {
		await job();
		if (okText) toast(okText, 'ok');
	} catch (error) {
		toast(error.message || String(error), 'bad');
	}
}

/* ---------------- Por cima ---------------- */
function paintUp() {
	const up = CeuDados.get().up;
	$$('.cw-where button').forEach(b => b.classList.toggle('on', b.dataset.v === up.where));
	$$('.cw-presets .ui-chip').forEach(b => b.classList.toggle('on', b.dataset.p === up.preset));
	$$('input[data-k]').forEach(i => {
		i.value = up[i.dataset.k];
		i.nextElementSibling.value = FMT[i.dataset.k](up[i.dataset.k]);
	});
	$$('.cw-dir button[data-d]').forEach(b => b.classList.toggle('on', +b.dataset.d === up.dir));
	$('.cw-dirname').textContent = DIRS[up.dir] || '';
	$$('.cw-colors .sw').forEach(b => b.classList.toggle('on', b.dataset.c === up.color));
	$('.cw-pick').value = `#${up.custom}`;
	$('.cw-colorname').textContent = UP_NAME[up.color] || '';
}
/** Muda na tela já; grava meio segundo depois do último ajuste */
function changeUp(patch, custom = true) {
	if (!gm()) return;
	CeuDados.previewUp(custom ? { ...patch, preset: 'custom' } : patch);
	paintUp();
	clearTimeout(upTimer);
	upTimer = setTimeout(() => guard(() => CeuDados.saveUp({}), 'Salvo no servidor.'), 500);
}

/* ---------------- Céu do mapa ---------------- */
function skyOptions() {
	const own = Object.keys(CeuDados.get().skies);
	const official = MapSkyData.names().map(k => CeuDados.mapKey(k));
	const list = [...new Set([here(), skyMap, ...own, 'arpg_hub', ...official].filter(Boolean))];
	$('.cw-skymap').innerHTML = list
		.map(k => `<option value="${k}">${k === here() ? '● ' : ''}${nameOf(k)} (${k})</option>`)
		.join('');
	$('.cw-copyfrom').innerHTML = `<option value="">Copiar o céu de um mapa oficial…</option>${official
		.filter(k => MapSkyData.get(rsw(k))?.exists)
		.map(k => `<option value="${k}">${nameOf(k)} (${k})</option>`)
		.join('')}`;
	const style = [[-1, 'Sem nuvens embaixo'], ...CeuDados.STYLES, [CeuDados.MODE_LAYERS, 'Camadas próprias']];
	$('.cw-style').innerHTML = style.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
}
/** O céu do mapa como a janela mostra: o nosso, ou o oficial lido, ou nenhum */
function skyOf(map) {
	return CeuDados.ownSky(map) || CeuDados.fromEntry(MapSkyData.get(rsw(map)));
}
function paintSky() {
	if (!skyMap) skyMap = here() || 'arpg_hub';
	const sel = $('.cw-skymap');
	if (![...sel.options].some(o => o.value === skyMap)) skyOptions();
	sel.value = skyMap;
	const s = skyOf(skyMap);
	const origin = CeuDados.skyOrigin(skyMap);
	const officialHas = MapSkyData.get(rsw(skyMap))?.exists;
	const tag = $('.cw-origin');
	tag.textContent = origin === 'server' ? 'Ajustado no servidor' : origin === 'ours' ? 'Céu pronto do jogo' : officialHas ? 'Céu oficial do client' : 'Sem céu (abismo preto)';
	tag.className = `ui-tag cw-origin ${origin === 'server' ? 'warn' : origin === 'ours' ? 'ok' : officialHas ? 'info' : ''}`;
	$('.cw-skyreset').disabled = !gm() || origin !== 'server';
	const bg = CeuDados.hex(s.bg);
	$$('.cw-bg .sw').forEach(b => b.classList.toggle('on', b.dataset.b === bg));
	$('.cw-bgpick').value = `#${bg}`;
	$('.cw-bgname').textContent = BG_NAME[bg] || `Cor escolhida (#${bg})`;
	$('[data-s="fog"]').checked = s.fog;
	$('[data-s="stars"]').checked = s.stars;
	$('.cw-style').value = String(s.mode);
	const layers = s.mode === CeuDados.MODE_LAYERS;
	$('.cw-layers').classList.toggle('dis', !layers);
	$('.cw-stylehint').textContent =
		s.mode < 0 ? 'Nenhuma nuvem embaixo do mapa.'
			: layers ? 'Nuvens do client oficial, nas camadas que você ajusta aqui embaixo.'
				: 'O efeito de nuvens que o client oficial usa nesses mapas, sem ajustes.';
	$$('input[data-l]').forEach(i => {
		i.value = s[i.dataset.l];
		i.nextElementSibling.value = FMT[i.dataset.l](s[i.dataset.l]);
	});
	const low = CeuDados.hex(s.low);
	$$('.cw-low .sw').forEach(b => b.classList.toggle('on', b.dataset.l === low));
}
function changeSky(mutate) {
	if (!gm() || !skyMap) return;
	const s = skyOf(skyMap);
	mutate(s);
	CeuDados.previewSky(skyMap, s);
	paintSky();
	paintMaps();
	const map = skyMap;
	clearTimeout(skyTimer);
	skyTimer = setTimeout(() => guard(() => CeuDados.saveSky(map, s), `Céu de ${nameOf(map)} salvo no servidor.`), 500);
}

/* ---------------- Mapas ---------------- */
function allMaps() {
	const keys = new Set(Object.keys(MapTable).map(k => CeuDados.mapKey(k)));
	for (const k of MapSkyData.names()) keys.add(CeuDados.mapKey(k));
	for (const k of Object.keys(CeuDados.get().skies)) keys.add(k);
	for (const k of CeuDados.get().off) keys.add(k);
	keys.add('arpg_hub');
	if (here()) keys.add(here());
	return [...keys].filter(Boolean).sort();
}
function skyTag(k) {
	if (DB.isIndoor(rsw(k))) return '<span class="ui-muted">fechado</span>';
	const origin = CeuDados.skyOrigin(k);
	if (origin === 'server') return '<span class="ui-tag warn">ajustado</span>';
	if (origin === 'ours') return '<span class="ui-tag ok">nosso</span>';
	if (MapSkyData.get(rsw(k))?.exists) return '<span class="ui-tag info">oficial</span>';
	return '<span class="ui-muted">—</span>';
}
let mapsTimer = 0;
function paintMaps() {
	const state = CeuDados.get();
	$('.cw-noff').textContent = state.off.size;
	const cur = here();
	$('.cw-herename').textContent = cur ? `${nameOf(cur)}  (${cur})` : '—';
	const hb = $('.cw-here');
	const indoor = cur && DB.isIndoor(rsw(cur));
	hb.disabled = !gm() || !cur || indoor;
	hb.textContent = state.off.has(cur) ? 'Ativar neste mapa' : 'Desativar neste mapa';
	hb.title = indoor ? 'Mapa fechado: a camada por cima nunca aparece' : 'Liga ou desliga a camada por cima neste mapa';
	const q = ($('.cw-q')?.value || '').trim().toLowerCase();
	const rows = [];
	let total = 0;
	for (const k of allMaps()) {
		if (mf === 'off' && !state.off.has(k)) continue;
		if (mf === 'sky' && !(CeuDados.skyOrigin(k) || MapSkyData.get(rsw(k))?.exists)) continue;
		if (q && !`${k} ${nameOf(k)}`.toLowerCase().includes(q)) continue;
		total++;
		if (rows.length < MAX_ROWS) rows.push(k);
	}
	const dis = gm() ? '' : ' disabled';
	$('.cw-tb').innerHTML =
		rows.map(k => `<tr class="${state.off.has(k) ? 'off' : ''}${k === cur ? ' sel' : ''}" data-id="${k}" title="Clique duplo: céu deste mapa">
			<td><b>${nameOf(k)}</b><span class="id">${k}</span></td><td>${skyTag(k)}</td>
			<td class="r">${DB.isIndoor(rsw(k)) ? '<span class="ui-muted">nunca</span>' : `<label class="ui-switch"><input type="checkbox"${state.off.has(k) ? '' : ' checked'}${dis}><i></i></label>`}</td></tr>`).join('') +
		(total > rows.length ? `<tr><td colspan="3" class="ui-muted">Mostrando ${rows.length} de ${total}. Busque pelo nome para achar outro.</td></tr>` : '') +
		(total ? '' : '<tr><td colspan="3" class="ui-muted">Nenhum mapa com esse nome.</td></tr>');
}

function paintWho() {
	const el = $('.cw-who');
	const state = CeuDados.get();
	el.style.cursor = !state.loaded && state.error ? 'pointer' : '';
	el.onclick = !state.loaded && state.error ? () => { state.error = ''; paintWho(); CeuDados.load(true).then(paintAll); } : null;
	el.textContent = !state.loaded ? (state.error ? 'Não consegui ler a configuração do servidor. Clique aqui para tentar de novo ↻' : 'Carregando a configuração do servidor…')
		: state.gm ? 'Você é GM: o que mudar aqui vale para todos os jogadores.'
			: 'Só GM muda esta configuração. Você vê os ajustes atuais.';
	el.className = `ui-note cw-who${state.loaded && !state.gm ? ' warn' : ''}`;
	$$('.page input, .page select, .page button').forEach(c => {
		if (c.closest('.soon')) return;
		if (c.matches('.cw-q, .cw-mf button, .cw-skymap')) return; // procurar e escolher o mapa vale para todos
		c.disabled = !state.gm;
	});
}
function paintAll() {
	if (!win.__active) return;
	paintWho();
	paintUp();
	skyOptions();
	paintSky();
	paintMaps();
	paintWho();
}

win.setTransport = fn => CeuDados.setTransport(fn);
win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
	skyMap = here() || skyMap;
	paintAll();
	CeuDados.load(true).then(paintAll);
};
win.close = function () {
	this.remove();
};
win.toggle = function () {
	if (this.__active) this.close();
	else this.open();
};
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - WIDTH) / 2)}px`;
	this._host.style.top = '70px';
	this.draggable('.cw-title');
	const root = this.getRoot();
	$('.cw-close').addEventListener('click', () => this.close());
	$('.cw-tabs').addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b) return;
		$$('.cw-tabs > button').forEach(x => x.classList.toggle('on', x === b));
		$$('.page').forEach(p => (p.hidden = p.dataset.page !== b.dataset.tab));
	});
	// Por cima
	$('.cw-where').addEventListener('click', e => {
		const b = e.target.closest('button');
		if (b) changeUp({ where: b.dataset.v }, false);
	});
	$('.cw-presets').addEventListener('click', e => {
		const b = e.target.closest('button');
		if (b && !b.disabled && b.dataset.p !== 'custom') changeUp({ ...CeuDados.PRESETS[b.dataset.p], preset: b.dataset.p }, false);
	});
	$('.cw-reset').addEventListener('click', () => {
		if (!gm()) return;
		CeuDados.previewUp({ ...CeuDados.UP_DEFAULT });
		paintUp();
		guard(() => CeuDados.saveUp({}), 'Camada por cima voltou ao padrão (Leve).');
	});
	$('.cw-dir').addEventListener('click', e => {
		const b = e.target.closest('button[data-d]');
		if (b) changeUp({ dir: +b.dataset.d });
	});
	$('.cw-colors').addEventListener('click', e => {
		const b = e.target.closest('.sw');
		if (b) changeUp({ color: b.dataset.c });
	});
	$('.cw-pick').addEventListener('input', e => changeUp({ color: 'custom', custom: e.target.value.slice(1) }));
	// Céu do mapa
	$('.cw-skymap').addEventListener('change', e => {
		skyMap = e.target.value;
		paintSky();
	});
	$('.cw-skyreset').addEventListener('click', () => {
		if (!gm()) return;
		const map = skyMap;
		guard(() => CeuDados.saveSky(map, null), `Céu de ${nameOf(map)} voltou ao padrão.`).then(() => {
			paintSky();
			paintMaps();
		});
	});
	$('.cw-copy').addEventListener('click', () => {
		const from = $('.cw-copyfrom').value;
		if (!from || from === skyMap) return;
		const s = CeuDados.fromEntry(MapSkyData.get(rsw(from)));
		changeSky(t => Object.assign(t, s));
		toast(`Céu de ${nameOf(from)} copiado para ${nameOf(skyMap)}.`, 'ok');
	});
	$('.cw-bg').addEventListener('click', e => {
		const b = e.target.closest('.sw');
		if (b) changeSky(s => (s.bg = CeuDados.rgbOf(b.dataset.b)));
	});
	$('.cw-bgpick').addEventListener('input', e => changeSky(s => (s.bg = CeuDados.rgbOf(e.target.value.slice(1)) || s.bg)));
	$$('[data-s]').forEach(i => i.addEventListener('change', () => changeSky(s => (s[i.dataset.s] = i.checked))));
	$('.cw-style').addEventListener('change', e => changeSky(s => (s.mode = +e.target.value)));
	$('.cw-low').addEventListener('click', e => {
		const b = e.target.closest('.sw');
		if (b) changeSky(s => (s.low = CeuDados.rgbOf(b.dataset.l)));
	});
	// Por cima e camadas: o valor aparece ao arrastar; o efeito e a gravação seguem o mesmo atraso
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches('input[data-k]')) changeUp({ [t.dataset.k]: +t.value });
		else if (t.matches('input[data-l]')) changeSky(s => (s[t.dataset.l] = +t.value));
	});
	// Mapas
	$('.cw-here').addEventListener('click', () => {
		const cur = here();
		if (!cur || !gm()) return;
		const on = CeuDados.get().off.has(cur);
		guard(() => CeuDados.setMapOn(cur, on), `Nuvens por cima ${on ? 'ativadas' : 'desativadas'} em ${nameOf(cur)}.`).then(paintMaps);
		paintMaps();
	});
	$('.cw-tb').addEventListener('change', e => {
		const tr = e.target.closest('tr[data-id]');
		if (!tr || !gm()) return;
		const k = tr.dataset.id;
		const on = e.target.checked;
		guard(() => CeuDados.setMapOn(k, on), `Nuvens por cima ${on ? 'ativadas' : 'desativadas'} em ${nameOf(k)}.`);
		paintMaps();
	});
	$('.cw-tb').addEventListener('dblclick', e => {
		const tr = e.target.closest('tr[data-id]');
		if (!tr) return;
		skyMap = tr.dataset.id;
		root.querySelector('.cw-tabs button[data-tab="sky"]').click();
		paintSky();
	});
	$('.cw-mf').addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b) return;
		mf = b.dataset.f;
		$$('.cw-mf button').forEach(x => x.classList.toggle('on', x === b));
		paintMaps();
	});
	root.addEventListener('input', e => {
		if (!e.target.matches('.cw-q')) return;
		clearTimeout(mapsTimer);
		mapsTimer = setTimeout(paintMaps, 150);
	});
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};

// Outro GM gravou, ou chegou a resposta do servidor: a janela aberta acompanha
CeuDados.onChange(what => {
	if (what === 'load') paintAll();
});

export default UIManager.addComponent(win);
