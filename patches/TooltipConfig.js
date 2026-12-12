/**
 * UI/Components/Tooltips/TooltipConfig.js — janela Esc → Tooltips (#371, #375).
 *
 * Um módulo de configuração para todos os tooltips de hover: item (com o "Equipado"), monstro e mapa.
 * Grava em TooltipPrefs (localStorage "Tooltips"); os tooltips redesenham na hora.
 * As seções de monstro e de mapa vêm das registradas (addSection/addChip), inclusive as de outros módulos.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import TooltipPrefs from 'UI/Components/Tooltips/TooltipPrefs.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';

const CSS = `
#TooltipConfig{width:860px;max-width:calc(100vw - 20px);background:#151922;color:#e6e9ef;border:1px solid #5d6a86;border-radius:8px;box-shadow:0 14px 40px #000c;font:12px Arial,sans-serif;overflow:hidden}
#TooltipConfig *{box-sizing:border-box}
.tc-title{display:flex;align-items:center;gap:8px;height:30px;padding:0 6px 0 12px;background:linear-gradient(#2b3348,#1d2333);border-bottom:1px solid #3d4a66;cursor:move;touch-action:none}
.tc-title b{flex:1;font:bold 14px Georgia,serif;color:#f3ead2}.tc-title small{font:11px Arial;color:#8b93a3;font-weight:normal;margin-left:8px}
.tc-title button{width:22px;height:22px;padding:0;border:1px solid #4d5a78;border-radius:4px;background:#2f3950;color:#dfe6f5;font:bold 13px Arial;cursor:pointer}
.tc-body{display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr;gap:14px;padding:10px 12px;max-height:calc(100vh - 120px);overflow:auto}
h3{margin:0 0 6px;font:bold 12px Arial;color:#e3c171}
label{display:flex;gap:6px;align-items:flex-start;padding:2px 0;cursor:pointer;line-height:1.35}label small{color:#8b93a3}
label input{margin:2px 0 0;flex:none}
.key{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:2px 0 4px}
select{background:#0d1016;color:#e6e9ef;border:1px solid #4a5265;border-radius:4px;font:11px Arial;padding:1px 2px}
details{margin-top:4px}summary{cursor:pointer;color:#9ad1ff;padding:2px 0}details label{padding-left:8px}
details .grp{margin:4px 0 1px 8px;color:#8b93a3;font-size:10.5px;text-transform:uppercase;letter-spacing:.3px}
.rule{margin-top:6px;padding:6px 8px;background:#10131a;border-left:2px solid #c9a24f;color:#cfd6e3;line-height:1.5;font-size:11.5px}
kbd{font:11px Arial;padding:0 5px;border:1px solid #4a5265;border-bottom-width:2px;border-radius:4px;background:#1e2330}
.tc-foot{display:flex;justify-content:space-between;align-items:center;padding:7px 12px;border-top:1px solid #343c4d;color:#8b93a3;font-size:11px}
.tc-foot button{height:24px;padding:0 10px;border:1px solid #5d6a86;border-radius:4px;background:linear-gradient(#34405e,#1a2030);color:#e8eefc;font:11px Arial;cursor:pointer}
`;

const win = new GUIComponent('TooltipConfig', CSS);
win.render = () => `<div id="TooltipConfig">
<div class="tc-title"><b>Tooltips<small>item, monstro e mapa</small></b><button class="tc-close" title="Fechar (Esc)">×</button></div>
<div class="tc-body">
	<div><h3>Geral</h3>
		<div>Atalho para fixar</div>
		<div class="key"><button class="tc-key"></button><button class="tc-key-clear">Limpar</button></div>
		<label><small>Vazio = sem atalho. Não vale digitando no chat.</small></label>
		<label><input type="checkbox" data-pref="pinMiddle"> Clique do meio (rodinha) também fixa</label>
		<label><input type="checkbox" data-pref="closeOutside"> Clicar fora fecha o fixado</label>
		<label><input type="checkbox" data-pref="hint"> Linha de atalhos no rodapé</label>
		<div class="rule">Só um fixado por vez. Dentro dele, o que você aponta abre um tooltip comum por cima (não fixa sozinho).
		Fixar lá dentro troca o fixado e guarda o anterior no <b>← Voltar</b>. Fecha com <kbd>Esc</kbd>, ×, clique fora ou o atalho sem nada embaixo do mouse.
		No toque: segure o dedo para fixar.</div>
	</div>
	<div data-kind="mob"><h3>Monstro</h3>
		<label><input type="radio" name="mode-mob" value="compact"> Compacto, <kbd>Shift</kbd> mostra o completo</label>
		<label><input type="radio" name="mode-mob" value="full"> Sempre completo</label>
		<label><input type="checkbox" data-follow="mob"> Seguir o cursor <small>(desligado: ao lado do elemento)</small></label>
		<details><summary>Seções</summary><div class="tc-sections"></div></details>
	</div>
	<div data-kind="map"><h3>Mapa</h3>
		<label><input type="radio" name="mode-map" value="compact"> Compacto, <kbd>Shift</kbd> mostra o completo</label>
		<label><input type="radio" name="mode-map" value="full"> Sempre completo</label>
		<label><input type="checkbox" data-follow="map"> Seguir o cursor <small>(desligado: ao lado do elemento)</small></label>
		<details><summary>Seções</summary><div class="tc-sections"></div></details>
	</div>
	<div><h3>Item</h3>
		<label>Comparar com o equipado <select class="tc-compare"><option value="always">sempre</option><option value="shift">só com Shift</option><option value="never">nunca</option></select></label>
		<label><input type="checkbox" checked disabled> Ao lado do ícone <small>(fixo)</small></label>
		<details><summary>Seções</summary>
			<label><input type="checkbox" data-off="item.market"> Informação do Mercado</label>
			<label><input type="checkbox" data-off="item.bank"> Selos do banco de afixos nas runas</label>
			<label><input type="checkbox" data-off="item.grade"> Grade (Forja)</label>
			<label><input type="checkbox" data-off="item.album"> Álbum de Cartas</label>
			<label><input type="checkbox" data-off="item.atlas"> Onde cai (Atlas)</label>
			<label><input type="checkbox" data-off="item.wide"> Descrição em 2 colunas quando alta</label>
		</details>
	</div>
</div>
<div class="tc-foot"><span>Vale na hora, neste computador.</span><button class="tc-reset">Restaurar o padrão</button></div>
</div>`;
win.needFocus = true;

const $ = sel => win.getRoot().querySelector(sel);
let keyControl = null;

/** Seções e etiquetas registradas (inclusive de outros módulos) como caixas de marcar. */
function fillSections(kind, tip) {
	const box = win.getRoot().querySelector(`[data-kind="${kind}"] .tc-sections`);
	const rows = [];
	for (const s of tip.sections) {
		if (s.id === 'head') continue;
		if (s.id === 'chips') {
			rows.push(`<div class="grp">Etiquetas</div>`);
			for (const c of tip.chips) rows.push(`<label><input type="checkbox" data-off="${kind}.chip.${c.id}"> ${c.label} <small>${c.provider || ''}</small></label>`);
			rows.push(`<div class="grp">Seções</div>`);
			continue;
		}
		rows.push(`<label><input type="checkbox" data-off="${kind}.${s.id}"> ${s.label} <small>${s.provider || ''}</small></label>`);
	}
	box.innerHTML = rows.join('');
}
/** Mostra o que está gravado. As caixas "data-off" ficam marcadas quando a seção aparece. */
function sync() {
	const p = TooltipPrefs.prefs, r = win.getRoot();
	for (const kind of ['mob', 'map']) {
		for (const radio of r.querySelectorAll(`input[name="mode-${kind}"]`)) radio.checked = radio.value === p[kind].mode;
		r.querySelector(`[data-follow="${kind}"]`).checked = !!p[kind].follow;
	}
	for (const box of r.querySelectorAll('[data-pref]')) box.checked = !!p[box.dataset.pref];
	for (const box of r.querySelectorAll('[data-off]')) box.checked = !TooltipPrefs.isOff(box.dataset.off);
	$('.tc-compare').value = p.item.compare;
	keyControl?.refresh?.();
}

win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
};
win.close = function () { this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - 860) / 2)}px`;
	this._host.style.top = '90px';
	this.draggable('.tc-title');
	const r = this.getRoot();
	r.querySelector('.tc-close').addEventListener('click', () => this.close());
	r.querySelector('.tc-reset').addEventListener('click', () => { TooltipPrefs.reset(); sync(); });
	r.addEventListener('change', e => {
		const t = e.target;
		if (t.dataset.pref) TooltipPrefs.set({ [t.dataset.pref]: t.checked });
		else if (t.dataset.follow) TooltipPrefs.setKind(t.dataset.follow, { follow: t.checked });
		else if (t.dataset.off) TooltipPrefs.setOff(t.dataset.off, !t.checked);
		else if (t.name?.startsWith('mode-')) TooltipPrefs.setKind(t.name.slice(5), { mode: t.value });
		else if (t.classList.contains('tc-compare')) TooltipPrefs.setKind('item', { compare: t.value });
	});
	keyControl = mountHotkeyControl({
		root: r, record: r.querySelector('.tc-key'), clear: r.querySelector('.tc-key-clear'), theme: 'dark', emptyLabel: 'nenhum',
		get: () => TooltipPrefs.prefs.pinKey, set: value => TooltipPrefs.set({ pinKey: value }),
	});
};
win.onAppend = function () {
	fillSections('mob', MobTooltip);
	fillSections('map', MapTooltip);
	sync();
};
win.onRemove = function () { keyControl?.cancel?.(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};

export default UIManager.addComponent(win);
