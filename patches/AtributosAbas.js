/**
 * Abas Presets e Buffs e o cartão de tempos da janela Atributos (#108 a #110).
 * Protocolo em attributes_edit.hpp. Cada aba só é refeita quando algo dela muda: refazer sempre perderia o texto digitado e as marcas.
 * ctx: { request(linha), values(), missing(valores), apply(valores, nome), redraw(), say(texto, tom), skillName, prefs, open() }
 */
import Renderer from 'Renderer/Renderer.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { BASE, TRAITS, encodeName, parsePreset, timesOf } from './AtributosConta.js';

const MAX = 20;
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };

export function createPanels(ctx) {
	let presets = null, buffs = null, casts = null, busy = false, poll = 0, keep = 0, retry = 0;
	let name = '', editing = null, deleting = -1;   // nome digitado; { slot, text } renomeando; vaga com exclusão a confirmar
	const marked = new Set();
	const box = { Presets: el('div', 'at-panel'), Buffs: el('div', 'at-panel') }, looks = {};
	const btn = (text, click, cls = '', off = false) => { const b = el('button', cls, text); b.disabled = off; b.addEventListener('click', click); return b; };

	async function act(line, take) {
		if (busy) return;
		busy = true;
		try { take(await ctx.request(line)); } catch (error) { ctx.say(error.message, 'error'); }
		busy = false;
		ctx.redraw();
	}
	const takePresets = list => { presets = list.map(parsePreset); };
	const takeBuffs = got => {
		buffs = got;
		for (const type of marked) if (!got.on.some(b => b[0] === type)) marked.delete(type);
		clearInterval(keep); keep = 0;
		// O servidor esquece o impedimento 30 s depois do último aviso: fechar o jogo ou a janela libera sozinho.
		if (got.off.length) keep = setInterval(() => { if (ctx.open()) ctx.request('keep').catch(() => {}); }, 8000);
	};

	// ------------------------------------------------------------ presets
	const valuesText = list => [BASE, TRAITS].map((group, k) => group.map((s, i) => `${s.name} ${list[k * 6 + i]}`).join(' · '));
	function rename(slot) {
		const row = presets.find(p => p.slot === slot), text = editing.text.trim();
		editing = null;
		if (row && text && text !== row.name) act(`psave ${slot} ${encodeName(text)} ${row.values.join(',')}`, takePresets); else ctx.redraw();
	}
	function presetRow(p, now) {
		const card = el('div', 'at-preset'), info = el('div', 'at-text'), lack = ctx.missing(p.values), used = p.values.join() === now;
		if (editing?.slot === p.slot) {
			const input = el('input', 'at-input');
			input.type = 'text'; input.maxLength = 24; input.value = editing.text;
			input.addEventListener('input', () => { editing.text = input.value; });
			input.addEventListener('keydown', event => { if (event.key === 'Enter') rename(p.slot); });
			info.append(input);
			requestAnimationFrame(() => input.focus());
		} else info.append(el('b', '', p.name));
		info.append(...valuesText(p.values).map(t => el('small', '', t)));
		card.append(info, el('span', lack ? 'at-no' : 'at-ok', lack || (used ? 'Igual aos atributos atuais' : 'Pontos suficientes')),
			btn(used ? 'Em uso' : 'Usar', () => ctx.apply(p.values, p.name), used || lack ? '' : 'at-go', used || Boolean(lack)),
			editing?.slot === p.slot ? btn('Salvar nome', () => rename(p.slot)) : btn('Renomear', () => { editing = { slot: p.slot, text: p.name }; ctx.redraw(); }),
			btn(deleting === p.slot ? 'Confirmar?' : 'Excluir', () => {
				if (deleting === p.slot) { deleting = -1; act(`pdel ${p.slot}`, takePresets); return; }
				deleting = p.slot; ctx.redraw();
				setTimeout(() => { if (deleting === p.slot) { deleting = -1; ctx.redraw(); } }, 3000);
			}, deleting === p.slot ? 'at-danger' : ''));
		return card;
	}
	function drawPresets() {
		const top = el('div', 'at-bar'), input = el('input', 'at-input'), now = ctx.values().join();
		const save = () => { const text = name.trim(); if (!text) { ctx.say('Dê um nome ao preset.', 'error'); return; } act(`psave -1 ${encodeName(text)} ${ctx.values().join(',')}`, list => { takePresets(list); name = ''; ctx.say(`Preset "${text}" salvo.`, 'good'); }); };
		input.type = 'text'; input.maxLength = 24; input.placeholder = 'Nome do preset'; input.value = name;
		input.addEventListener('input', () => { name = input.value; });
		input.addEventListener('keydown', event => { if (event.key === 'Enter') save(); });
		top.append(input, btn('Salvar atributos atuais', save, 'at-go', presets.length >= MAX), el('span', 'at-right-text', `${presets.length} de ${MAX} presets`));
		return [top, ...(presets.length ? presets.map(p => presetRow(p, now)) : [el('div', 'at-empty', 'Nenhum preset salvo. Dê um nome e salve os atributos atuais.')])];
	}

	// ------------------------------------------------------------ buffs
	/** Só o que aparece como ícone com tempo no canto da tela. */
	const shownBuffs = () => (buffs?.on || []).map(([type, icon, skill, item]) => ({ type, icon, skill, item, look: StatusIcons.look?.(icon) })).filter(b => b.look && b.look.end !== Infinity);
	const lines = icon => (StatusTable[icon]?.descript || []).map(l => String(l[0] || '')).filter(t => t && !t.includes('%s'));
	const buffName = (icon, skill) => (skill && ctx.skillName(skill)) || lines(icon)[0] || `Buff #${icon}`;
	function drawBuffs() {
		const list = shownBuffs(), top = el('div', 'at-bar'), grid = el('div', 'at-buffs'), hold = el('label', 'at-right-text'), check = el('input');
		check.type = 'checkbox'; check.checked = ctx.prefs.holdBuffs !== false;
		check.addEventListener('change', () => { ctx.prefs.holdBuffs = check.checked; ctx.prefs.save?.(); });
		hold.append(check, ' Não deixar voltar enquanto esta janela estiver aberta');
		top.append(btn('Marcar todos', () => { for (const b of list) if (!b.item) marked.add(b.type); ctx.redraw(); }), btn('Desmarcar', () => { marked.clear(); ctx.redraw(); }),
			btn(`Remover marcados (${marked.size})`, () => act(`bdrop ${ctx.prefs.holdBuffs === false ? 0 : 1} ${[...marked].slice(0, 35).join(',')}`, takeBuffs), 'at-go', !marked.size), hold);
		for (const b of list) {
			const card = el('label', 'at-buff'), tick = el('input'), pic = el('canvas'), text = el('div', 'at-text'), time = el('span', 'at-time', clock(b.look.end - Renderer.tick));
			tick.type = 'checkbox'; tick.checked = marked.has(b.type);
			tick.addEventListener('change', () => { if (tick.checked) marked.add(b.type); else marked.delete(b.type); ctx.redraw(); });
			pic.width = pic.height = 32;
			if (b.look.img) pic.getContext('2d').drawImage(b.look.img, 0, 0);
			time.dataset.icon = b.icon;
			text.append(el('b', '', buffName(b.icon, b.skill)), el('small', b.item ? 'at-no' : '', b.item ? 'Pode ser de item: se remover, você perde' : lines(b.icon).slice(1).join(' ')));
			card.append(tick, pic, text, time);
			grid.append(card);
		}
		const out = [top, list.length ? grid : el('div', 'at-empty', 'Nenhum buff com tempo agora.')];
		if (buffs.off.length) {
			const off = el('div', 'at-bar at-off');
			off.append(el('span', 'at-text', `Impedidos de voltar: ${buffs.off.map(([, icon, skill]) => buffName(icon, skill)).join(', ')}`), btn('Deixar voltar', () => act('bfree', takeBuffs)));
			out.splice(1, 0, off);
		}
		return out;
	}

	// ------------------------------------------------------------ tempos
	/** Cartão "Tempo da habilidade" da aba Magia. */
	function castCard() {
		const card = el('div', 'at-card'), pick = el('select', 'at-input');
		card.append(el('h3', '', 'Tempo da habilidade'));
		if (!casts?.length) { card.append(el('div', 'at-empty', casts ? 'Nenhuma habilidade com tempo.' : 'Lendo…')); return card; }
		const list = casts.map(c => [c, ctx.skillName(c[0])]).sort((a, b) => a[1].localeCompare(b[1])), now = list.find(([c]) => c[0] === ctx.prefs.skill) || list[0];
		for (const [c, text] of list) { const o = el('option', '', `${text} nv ${c[1]}`); o.value = c[0]; pick.append(o); }
		pick.value = now[0][0];
		pick.addEventListener('change', () => { ctx.prefs.skill = Number(pick.value); ctx.prefs.save?.(); pick.blur(); ctx.redraw(); });
		pick.addEventListener('blur', () => ctx.redraw());
		card.append(pick, ...timesOf(now[0]).map(([label, value, strong]) => { const row = el('div', 'at-row'); row.append(el('span', '', label), el('b', strong ? 'new' : '', value)); return row; }));
		return card;
	}

	return {
		has: tab => tab in box,
		castCard,
		/** Os dados da aba aberta. Chamado ao abrir a aba e a cada atualização da janela. */
		load(tab) {
			if (busy) { clearTimeout(retry); retry = setTimeout(() => { if (ctx.open(tab)) this.load(tab); }, 150); return; }
			if (tab === 'Presets' && !presets) act('presets', takePresets);
			if (tab === 'Buffs') act('buffs', takeBuffs);
			if (tab === 'Magia') act('casts', list => { casts = list; });
			clearInterval(poll); poll = 0;
			// Buff que não muda atributo não gera aviso do servidor.
			if (tab === 'Buffs') poll = setInterval(() => { if (!ctx.open('Buffs')) { clearInterval(poll); poll = 0; } else act('buffs', takeBuffs); }, 2000);
		},
		draw(tab) {
			const ready = tab === 'Presets' ? presets : buffs, look = !ready ? '' : tab === 'Presets' ? JSON.stringify([presets, ctx.values(), presets.map(p => ctx.missing(p.values)), editing?.slot, deleting])
				: JSON.stringify([shownBuffs().map(b => [b.type, Boolean(b.look.img)]), buffs.off, [...marked]]);
			if (looks[tab] !== look) {
				looks[tab] = look;
				box[tab].replaceChildren(...(ready ? tab === 'Presets' ? drawPresets() : drawBuffs() : [el('div', 'at-empty', 'Lendo…')]));
			}
			if (tab === 'Buffs') box[tab].querySelectorAll('.at-time').forEach(t => { const end = StatusIcons.look?.(t.dataset.icon)?.end; if (end) t.textContent = clock(end - Renderer.tick); });
			return box[tab];
		},
		/** Janela fechada pelo jogador: os buffs impedidos podem voltar. */
		close() {
			clearInterval(poll); clearInterval(keep); poll = keep = 0;
			if (buffs?.off.length) ctx.request('bfree').catch(() => {});
			buffs = null; marked.clear(); editing = null; delete looks.Buffs;
		},
		/** Outro personagem. */
		reset() { clearInterval(poll); clearInterval(keep); poll = keep = 0; presets = buffs = casts = editing = null; name = ''; marked.clear(); }
	};
}
