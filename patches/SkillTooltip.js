/**
 * UI/Components/Tooltips/SkillTooltip.js — tooltip de habilidade no padrão dos de monstro e mapa (#553, épico 38).
 *
 *   import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
 *   SkillTooltip.delegate(root, '[data-tip-skill]', el => +el.dataset.tipSkill);
 *   SkillTooltip.attach(img, 46);
 *
 * Caixa, fixar, Shift e posição: HoverCard. Conteúdo: o texto do jogo (DB.getSkillDescription, "^RRGGBB" + linhas
 * "Max Level", "Requirement", "Skill Form", "Type", "Target", "Description", "[Lv N]") vira seções; cores do script
 * passam pelo UiTheme.ink (preto/cinza do jogo vira texto do tema). Nível que você tem: janela de habilidades do jogo.
 * Compacto: nível atual e o próximo; Shift (ou "Sempre completo" no Esc → Tooltips): todos.
 * Onde aparece: árvore de habilidades (com "view skill info"), barra de atalhos, Auto Caça (ver tooltips.py).
 */
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import UIManager from 'UI/UIManager.js';
import { addCss, createTip, footer, section } from 'UI/Components/Tooltips/HoverCard.js';
import TooltipPrefs from 'UI/Components/Tooltips/TooltipPrefs.js';
import PT from 'UI/Components/Tooltips/SkillDescPT.json';   // descrições em português (termos do jogo em inglês)

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
/** Cor do script do jogo (pensada para fundo branco): no claro escurece (UiTheme.ink); no escuro clareia até ler bem. */
function ink(c) {
	const T = globalThis.__uiTheme;
	if (!T || T.tipLight?.()) return T?.ink?.(c, { tip: true }) ?? c;
	const m = /^#?([0-9a-f]{6})$/i.exec(c);
	if (!m) return c;
	let [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255);
	const lumOf = (x, y, z) => 0.299 * x + 0.587 * y + 0.114 * z;
	for (let k = 0; k < 12 && lumOf(r, g, b) < 0.62; k++) { r += (1 - r) * 0.18; g += (1 - g) * 0.18; b += (1 - b) * 0.18; }
	return '#' + [r, g, b].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

const STRIP = s => String(s).replace(/\^[0-9a-fA-F]{6}/g, '');
/** Texto do jogo (DB.getSkillDescription: "^RRGGBB" para cor, \n) → { name, fields, desc, levels }. */
function parseSkillText(raw) {
	const lines = String(raw || '').replace(/\r/g, '').split('\n');
	const out = { name: STRIP(lines[0] || '').trim(), fields: {}, desc: [], levels: [], extra: [] };
	let mode = 'head', lastField = null;
	const after = (line, key) => { const i = line.indexOf(':', line.indexOf(key)); return i < 0 ? '' : line.slice(i + 1).replace(/^\s+/, ''); };
	for (const line of lines.slice(1)) {
		const plain = STRIP(line).trim();
		if (!plain) continue;
		const lv = /^\[Lv\.?\s*(\d+)\]\s*:?/i.exec(plain);
		if (lv) { mode = 'lv'; out.levels.push({ lv: +lv[1], text: after(line, ']') }); continue; }
		if (mode === 'lv') { out.levels.at(-1).text += '\n' + line; continue; }
		const kv = /^([A-Za-z][A-Za-z .]{1,22}):\s*(.*)$/.exec(plain.replace(/^\d+(?=[A-Za-z])/, ''));
		if (kv && /^description$/i.test(kv[1])) { mode = 'desc'; const v = after(line, kv[1]); if (STRIP(v).trim()) out.desc.push(v); continue; }
		if (mode === 'head' && kv) { lastField = kv[1].trim().toLowerCase(); out.fields[lastField] = after(line, kv[1]); continue; }
		if (mode === 'head' && lastField) { out.fields[lastField] += '\n' + line; continue; }   // "Requirement: A," + "B" na linha seguinte
		(mode === 'desc' ? out.desc : out.extra).push(line);
	}
	return out;
}
const lumHex = h => { const n = parseInt(h, 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255; return [(0.299 * r + 0.587 * g + 0.114 * b) / 255, (Math.max(r, g, b) - Math.min(r, g, b)) / 255]; };
/** Trecho com ^RRGGBB → nós com cor. Preto/cinza do jogo vira texto do tema; cor de verdade passa pelo UiTheme.ink. */
function colorNodes(raw, ink) {
	const frag = document.createDocumentFragment();
	const parts = String(raw).split(/(\^[0-9a-fA-F]{6})/);
	let color = null;
	for (const p of parts) {
		const m = /^\^([0-9a-fA-F]{6})$/.exec(p);
		if (m) { color = m[1]; continue; }
		if (!p) continue;
		p.split('\n').forEach((seg, i) => {
			if (i) frag.append(document.createElement('br'));
			if (!seg) return;
			const s = document.createElement('span');
			s.textContent = seg;
			if (color) {
				const [L, C] = lumHex(color);
				if (C < 0.12) s.className = L < 0.3 ? 'tx' : 'tx2';
				else s.style.color = ink ? ink('#' + color) : '#' + color;
			}
			frag.append(s);
		});
	}
	return frag;
}
const FORM_PT = { passive: 'Passiva', active: 'Ativa', toggle: 'Alternável', quest: 'De quest' };

/** As quebras do jogo eram para a janela estreita antiga: junta a linha que continua a frase; fim de frase mantém. */
function reflow(lines) {
	let out = '';
	lines.forEach((line, i) => {
		if (!i) { out = line; return; }
		const prev = STRIP(lines[i - 1]).trim();
		out += /[.!?:)]$/.test(prev) ? '\n' + line : ' ' + line.replace(/^\s+/, '');
	});
	return out;
}

// ---------------------------------------------------------------- dados
const parsed = new Map();   // 'pt:id' / 'en:id' -> texto lido (não muda durante a sessão)
/** Descrição em português (SkillDescPT.json) quando existe e a opção pede; senão a do jogo. */
function textOf(id) {
	const pt = TooltipPrefs.prefs.skill?.lang !== 'en' && PT[id];
	const key = (pt ? 'pt:' : 'en:') + id;
	let p = parsed.get(key);
	if (!p) { p = parseSkillText(pt || DB.getSkillDescription(id)); parsed.set(key, p); }
	return p;
}
const icons = new Map();   // id -> url | null | 'loading'
function iconOf(id) {
	const hit = icons.get(id);
	if (hit !== undefined) return hit === 'loading' ? null : hit;
	const file = SkillInfo[id]?.Name;
	if (!file) { icons.set(id, null); return null; }
	icons.set(id, 'loading');
	// Arquivo já na memória: o loadFile chama o retorno na hora, ainda dentro deste render (o tooltip nem está visível,
	// então o redraw não pega). Por isso devolve o que ficou no cache e só redesenha quando o retorno chega depois.
	let sync = true;
	Client.loadFile(`${DB.INTERFACE_PATH}item/${file}.bmp`, url => {
		icons.set(id, typeof url === 'string' ? url : null);
		if (!sync) requestAnimationFrame(() => tip.redraw(id));
	}, () => icons.set(id, null));
	sync = false;
	const now = icons.get(id);
	return now === 'loading' ? null : now;
}
/** Nível que o personagem tem (0 = não aprendeu), pela janela de habilidades do jogo. */
function levelOf(id) {
	try { return UIManager.getComponent('SkillList')?.getSkillById?.(Number(id))?.level || 0; } catch { return 0; }
}
function info(id) {
	const sk = SkillInfo[id] || {};
	const p = textOf(id);
	const level = levelOf(id);
	const max = sk.MaxLv || +STRIP(p.fields['max level'] || '') || p.levels.length || 0;
	const at = Math.max(1, level || 1) - 1;
	return {
		id, p, level, max,
		name: p.name || DB.getSkillName?.(id) || sk.SkillName || `Habilidade #${id}`,
		sp: Array.isArray(sk.SpAmount) ? sk.SpAmount[at] : 0,
		range: Array.isArray(sk.AttackRange) ? sk.AttackRange[at] : 0,
		form: STRIP(p.fields['skill form'] || '').trim(),
	};
}

// ---------------------------------------------------------------- tooltip
export const CSS = `
.sk-ico{flex:none;width:44px;height:44px;border-radius:min(6px, var(--ui-r-max, 99px));background:var(--ui-slot-bg);border:1px solid var(--ui-slot-line);display:flex;align-items:center;justify-content:center}
.sk-ico img{width:32px;height:32px;image-rendering:pixelated}
.tx{color:var(--ui-tx)}.tx2{color:var(--ui-tx-2)}
.desc{font-size:calc(var(--ui-fs) - 1px);line-height:1.45;color:var(--ui-tx)}
.lvs{display:flex;flex-direction:column;gap:1px;font-size:calc(var(--ui-fs) - 1.5px)}
.lvr{display:grid;grid-template-columns:38px 1fr;gap:6px;padding:2px 5px;border-radius:min(4px, var(--ui-r-max, 99px));line-height:1.35}
.lvr>b{color:var(--ui-tx-3);font-weight:600;font-variant-numeric:tabular-nums}
.lvr.cur{background:var(--ui-sel);box-shadow:inset 2px 0 0 var(--ui-ac)}.lvr.cur>b{color:var(--ui-ac)}
.lvr.next>b{color:var(--ui-tx-2)}
.req{font-size:calc(var(--ui-fs) - 1.5px)}
.kv{display:grid;grid-template-columns:auto 1fr;gap:1px 10px;font-size:calc(var(--ui-fs) - 1.5px)}.kv b{color:var(--ui-tx-2);font-weight:600}
.chips .f-active{color:var(--ui-info)}.chips .f-passive{color:var(--ui-trait)}.chips .sp{color:var(--ui-sp)}.chips .rg{color:var(--ui-tx-2)}
`;
const tip = createTip('skill', { selector: '[data-tip-skill]', idOf: n => +n.dataset.tipSkill });

tip.addSection({ id: 'head', order: 0, label: 'Ícone, nome e nível', render(id) {
	const x = info(id);
	const h = el('div', 'h'), ico = el('div', 'sk-ico'), n = el('div', 'n');
	const url = iconOf(id);
	if (url) { const img = el('img'); img.src = url; img.alt = ''; ico.append(img); }
	n.append(el('b', '', x.name));
	n.append(el('div', 'l1', x.level ? `Nível ${x.level} / ${x.max}` : (x.max ? `Não aprendida · máximo ${x.max}` : 'Não aprendida')));
	const sub = [FORM_PT[x.form.toLowerCase()] || x.form, STRIP(x.p.fields.type || '').trim()].filter(Boolean).join(' · ');
	if (sub) n.append(el('div', 'l2', sub));
	h.append(ico, n);
	return h;
} });
tip.addSection({ id: 'chips', order: 10, label: 'Etiquetas' });
tip.addChip({ id: 'form', order: 10, label: 'Forma (ativa/passiva)', render: id => { const f = info(id).form; return f ? [[FORM_PT[f.toLowerCase()] || f, /passive/i.test(f) ? 'f-passive' : 'f-active']] : null; } });
tip.addChip({ id: 'target', order: 20, label: 'Alvo', render: id => { const t = STRIP(textOf(id).fields.target || '').trim(); return t ? [[`Alvo: ${t}`, '']] : null; } });
tip.addChip({ id: 'sp', order: 30, label: 'Custo de SP', render: id => { const sp = info(id).sp; return sp ? [[`SP ${sp}`, 'sp']] : null; } });
tip.addChip({ id: 'range', order: 40, label: 'Alcance', render: id => { const r = info(id).range; return r > 1 ? [[`Alcance ${r}`, 'rg']] : null; } });
tip.addSection({ id: 'req', order: 20, label: 'Requisito', render(id) {
	const v = textOf(id).fields.requirement;
	if (!v || !STRIP(v).trim()) return null;
	const s = section('Requisito'), d = el('div', 'req');
	d.append(colorNodes(v, ink));
	s.append(d);
	return s;
} });
const FIELD_PT = { range: 'Alcance', 'ap cost': 'Custo de AP', 'ap recovery': 'Recuperação de AP', 'cast time': 'Conjuração',
	'variable cast time': 'Conjuração variável', 'fixed cast time': 'Conjuração fixa', cooldown: 'Recarga', 'after cast delay': 'Atraso pós-uso',
	element: 'Elemento', 'sp cost': 'Custo de SP', 'hp cost': 'Custo de HP', catalyst: 'Catalisador', property: 'Propriedade' };
const OWN_FIELD = new Set(['max level', 'max lv', 'requirement', 'skill requirement', 'skill form', 'type', 'target', 'description']);
tip.addSection({ id: 'details', order: 25, label: 'Detalhes (alcance, custo de AP...)', render(id) {
	const f = textOf(id).fields;
	const keys = Object.keys(f).filter(k => !OWN_FIELD.has(k) && STRIP(f[k]).trim());
	if (!keys.length) return null;
	const s = section('Detalhes'), g = el('div', 'kv');
	for (const k of keys) { const v = el('span'); v.append(colorNodes(f[k], ink)); g.append(el('b', '', FIELD_PT[k] || k), v); }
	s.append(g);
	return s;
} });
tip.addSection({ id: 'desc', order: 30, label: 'Descrição', render(id) {
	const p = textOf(id);
	if (!p.desc.length) return null;
	const s = section('Descrição'), d = el('div', 'desc');
	d.append(colorNodes(reflow(p.desc), ink));
	s.append(d);
	return s;
} });
tip.addSection({ id: 'levels', order: 40, label: 'Por nível', render(id, ctx) {
	const x = info(id), p = x.p;
	if (!p.levels.length) return null;
	const cur = x.level || 0;
	let list = p.levels;
	if (!ctx.full) { const pick = p.levels.filter(r => r.lv === cur || r.lv === cur + 1); list = pick.length ? pick : p.levels.slice(0, 2); }
	const s = section('Por nível', ctx.full || list.length === p.levels.length ? '' : `${p.levels.length} níveis`);
	const box = el('div', 'lvs');
	for (const r of list) {
		const row = el('div', 'lvr' + (r.lv === cur ? ' cur' : r.lv === cur + 1 ? ' next' : ''));
		const t = el('span');
		t.append(colorNodes(r.text, ink));
		row.append(el('b', '', `Nv ${r.lv}`), t);
		box.append(row);
	}
	s.append(box);
	return s;
} });
tip.addSection({ id: 'extra', order: 50, label: 'Outras linhas do jogo', render(id) {
	const p = textOf(id);
	if (!p.extra.length) return null;
	const s = section('Mais'), d = el('div', 'desc');
	d.append(colorNodes(p.extra.join('\n'), ink));
	s.append(d);
	return s;
} });
tip.addSection({ id: 'foot', order: 99, label: 'Linha de atalhos', render: () => footer('skill') });

addCss(CSS);

/** Para outros tooltips que mostram o texto da habilidade (BuffBar.js). */
export { colorNodes, ink, reflow, textOf };
export default tip;
