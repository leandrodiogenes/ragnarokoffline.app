/**
 * Gaveta de presets, comparação, aba Buffs e cartão de tempos da janela Atributos (#108 a #114).
 * Protocolo em attributes_edit.hpp. Cada aba só é refeita quando algo dela muda: refazer sempre perderia o texto digitado e as marcas.
 * ctx: { request(linha), values(), missing(valores), apply(preset), redraw(), say(texto, tom), skillName, prefs, open(aba), build(v, data), dialog() }
 */
import Renderer from 'Renderer/Renderer.js';
import Session from 'Engine/SessionStorage.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import StatusTable from 'DB/Status/StatusInfo.js';
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { hotkeyLabel, mountHotkeyControl, normalizeHotkey, sameHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { BASE, TRAITS, compareTabs, encodeName, parsePreset, timesOf } from './AtributosConta.js';

const MAX = 20;
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; };

export function createPanels(ctx) {
	let presets = null, buffs = null, casts = null, busy = false, poll = 0, keep = 0, retry = 0;
	let name = '', editing = null, last = -1;   // nome digitado; { slot, text } renomeando; vaga do preset em uso
	let compare = null;   // { a, b, all, result }: diálogo aberto. a e b: vaga, ou -1 = atributos atuais
	let over = -1, keying = -1, keyControl = null;   // vaga com "Salvar por cima" a confirmar; vaga com o editor de atalho aberto
	const marked = new Set();
	const box = { Presets: el('div', 'at-drawer-in'), Buffs: el('div', 'at-panel') }, looks = {};
	const btn = (text, click, cls = '', off = false) => { const b = el('button', cls, text); b.disabled = off; b.addEventListener('click', click); return b; };

	async function act(line, take) {
		while (busy) await new Promise(done => setTimeout(done, 30));   // um pedido por vez, sem perder clique
		busy = true;
		try { take(await ctx.request(line)); } catch (error) { ctx.say(error.message, 'error'); }
		busy = false;
		ctx.redraw();
	}
	const takePresets = got => { presets = got.list.map(parsePreset); last = got.last; };
	const write = (p, use = 0) => `psave ${p.slot} ${encodeName(p.name)} ${p.values.join(',')} ${p.auto ? 1 : 0} ${use}`;
	// Atalhos: neste computador, por personagem e vaga.
	const keys = () => { ctx.prefs.keys = ctx.prefs.keys || {}; return ctx.prefs.keys[Session.GID] = ctx.prefs.keys[Session.GID] || {}; };
	/** Uma tecla serve a um preset só: gravar em outro tira do primeiro. */
	function setKey(slot, key) {
		const all = keys();
		for (const other of Object.keys(all)) if (Number(other) === slot || (key && sameHotkey(normalizeHotkey(all[other]), key))) delete all[other];
		if (key) all[slot] = key;
		ctx.prefs.save?.();
		ctx.redraw();
	}
	const stopKeys = () => { keyControl?.cancel(); keyControl = null; keying = -1; };
	/** Tecla de um preset: troca para ele. A lista é lida do servidor na primeira vez. */
	function usePreset(slot) {
		const go = () => {
			const p = presets?.find(x => x.slot === slot);
			if (!p) return;
			const lack = ctx.missing(p.values);
			if (lack) ctx.say(`${p.name}: ${lack}.`, 'error');
			else if (p.slot === last && p.values.join() === ctx.values().join()) ctx.say(`Preset "${p.name}" já está em uso.`);
			else ctx.apply(p);
		};
		if (presets) go(); else act('presets', takePresets).then(go);
	}
	// Hub de atalhos (#572): uma vaga = um registro fixo; a tecla é a do personagem atual (prefs.keys[GID][vaga]), lida na hora.
	// Vaga sem preset e sem tecla fica escondida na tela Atalhos.
	for (let slot = 0; slot < MAX; slot++) {
		const named = () => presets?.find(x => x.slot === slot);
		Hotkeys.register({
			id: `atributos.preset.${slot}`, replace: true, module: 'Atributos · por personagem', group: 'personagem',
			label: () => (named() ? `Preset "${named().name}"` : `Preset da vaga ${slot + 1}`),
			hidden: () => !named() && !keys()[slot],
			store: { get: () => normalizeHotkey(keys()[slot]), set: value => setKey(slot, normalizeHotkey(value)) },
			when: () => ctx.active(),
			run: () => usePreset(slot),
		});
	}
	const takeBuffs = got => {
		buffs = got;
		for (const type of marked) if (!got.on.some(b => b[0] === type)) marked.delete(type);
		clearInterval(keep); keep = 0;
		// O servidor esquece o impedimento 30 s depois do último aviso: fechar o jogo ou a janela libera sozinho.
		if (got.off.length) keep = setInterval(() => { if (ctx.open()) ctx.request('keep').catch(() => {}); }, 8000);
	};

	// ------------------------------------------------------------ presets
	function valuesGrid(list, names) {
		const grid = el('div', 'at-six');
		names.forEach((s, i) => { const c = el('span', '', s.name); c.append(el('b', '', String(list[i]))); grid.append(c); });
		return grid;
	}
	function rename(slot) {
		const row = presets.find(p => p.slot === slot), text = editing.text.trim();
		editing = null;
		if (row && text && text !== row.name) act(write({ ...row, name: text }), takePresets); else ctx.redraw();
	}
	function presetCard(p, now) {
		const used = p.slot === last, same = p.values.join() === now, lack = same ? '' : ctx.missing(p.values), key = normalizeHotkey(keys()[p.slot]), card = el('div', `at-preset${used ? ' on' : ''}`), head = el('div', 'at-preset-head'), foot = el('div', 'at-foot'), extra = [];
		if (editing?.slot === p.slot) {
			const input = el('input', 'at-input');
			input.type = 'text'; input.maxLength = 24; input.value = editing.text;
			input.addEventListener('input', () => { editing.text = input.value; });
			input.addEventListener('keydown', event => { if (event.key === 'Enter') rename(p.slot); });
			head.append(input, btn('Salvar', () => rename(p.slot), 'at-go'));
			requestAnimationFrame(() => input.focus());
		} else {
			const more = btn('⋯', event => globalThis.__popupMenu?.open(event.clientX, event.clientY, [{ title: p.name },
				{ label: 'Salvar sozinho', checked: p.auto, hint: 'Enquanto este preset estiver em uso, cada + e − já grava nele', action: () => act(write({ ...p, auto: !p.auto }), takePresets) },
				{ label: key ? `Atalho: ${hotkeyLabel(key)}` : 'Definir atalho', action: () => { stopKeys(); keying = p.slot; ctx.redraw(); } },
				{ label: 'Renomear', action: () => { editing = { slot: p.slot, text: p.name }; ctx.redraw(); } }, '-',
				{ label: 'Excluir', danger: true, submenu: [{ label: 'Confirmar exclusão', danger: true, action: () => act(`pdel ${p.slot}`, got => { takePresets(got); setKey(p.slot, null); }) }] }]), 'at-more');
			more.title = 'Salvar sozinho, atalho, renomear e excluir';
			head.append(el('b', 'at-text', p.name), ...(used ? [el('em', '', same ? 'Em uso' : 'Em uso, alterado')] : []), more);
		}
		// Um clique pede a confirmação; outro, em até 4 s, grava.
		const save = over === p.slot ? btn('Confirmar?', () => { over = -1; act(write({ ...p, values: ctx.values() }, 1), got => { takePresets(got); ctx.say(`Preset "${p.name}" atualizado.`, 'good'); }); }, 'at-danger')
			: btn('Salvar por cima', () => { over = p.slot; ctx.redraw(); setTimeout(() => { if (over === p.slot) { over = -1; ctx.redraw(); } }, 4000); }, used && !same ? 'at-go' : '', same && used);
		save.title = 'Troca os valores deste preset pelos seus atributos atuais';
		foot.append(btn(used ? same ? 'Em uso' : 'Voltar ao salvo' : 'Usar', () => ctx.apply(p), used || lack ? '' : 'at-go', (used && same) || Boolean(lack)), save);
		if (keying === p.slot) {
			const line = el('div', 'at-keys'), record = el('button'), clear = el('button', '', 'Limpar');
			line.append(record, clear, btn('Pronto', () => { stopKeys(); ctx.redraw(); }));
			keyControl = mountHotkeyControl({ root: ctx.dialog().getRootNode(), record, clear, theme: 'dark', emptyLabel: 'Clique e aperte a tecla', get: () => normalizeHotkey(keys()[p.slot]), set: value => setKey(p.slot, value) });
			extra.push(line);
		} else if (p.auto || key) {
			const line = el('div', 'at-auto');
			line.append(el('span', '', p.auto ? 'Salva sozinho' : ''), ...(key ? [el('b', '', hotkeyLabel(key))] : []));
			extra.push(line);
		}
		card.append(head, valuesGrid(p.values.slice(0, 6), BASE), ...(Session.isRenewal ? [valuesGrid(p.values.slice(6), TRAITS)] : []), ...(lack ? [el('small', 'at-no', lack)] : []), foot, ...extra);
		return card;
	}
	function drawPresets() {
		const top = el('div', 'at-bar'), title = el('h3', '', 'Presets'), input = el('input', 'at-input'), now = ctx.values().join();
		const create = () => { const text = name.trim(); if (!text) { ctx.say('Dê um nome ao preset.', 'error'); return; } act(write({ slot: -1, name: text, values: ctx.values() }, 1), got => { takePresets(got); name = ''; ctx.say(`Preset "${text}" salvo.`, 'good'); }); };
		input.type = 'text'; input.maxLength = 24; input.placeholder = 'Nome do preset'; input.value = name;
		input.addEventListener('input', () => { name = input.value; });
		input.addEventListener('keydown', event => { if (event.key === 'Enter') create(); });
		title.append(el('small', '', `${presets.length} de ${MAX}`));
		const make = btn('Criar', create, 'at-go', presets.length >= MAX);
		make.title = 'Salva os atributos atuais num preset novo';
		top.append(input, make);
		const list = el('div', 'at-preset-list');
		list.append(...(presets.length ? presets.map(p => presetCard(p, now)) : [el('div', 'at-empty', 'Nenhum preset. Dê um nome e clique em Criar para guardar os atributos atuais.')]));
		return [title, top, list, btn('Comparar presets', openCompare, '', !presets.length)];
	}

	// ------------------------------------------------------------ comparação
	const valuesOf = slot => slot < 0 ? ctx.values() : presets.find(p => p.slot === slot)?.values, nameOf = slot => slot < 0 ? 'Atributos atuais' : presets.find(p => p.slot === slot)?.name || '';
	function openCompare() {
		const other = presets.find(p => p.slot !== last);
		compare = last >= 0 && other ? { a: last, b: other.slot } : { a: -1, b: presets[0].slot };
		runCompare();
	}
	/** O servidor aplica cada um, lê e devolve os atributos de antes: são valores de verdade, com os itens e buffs de agora. */
	function runCompare() {
		const mine = compare, a = valuesOf(mine.a), b = valuesOf(mine.b);
		mine.result = null; mine.error = '';
		drawCompare();
		ctx.request(`compare ${a} ${b}`).then(([x, y]) => { mine.result = compareTabs(ctx.build(x.v, x.data), ctx.build(y.v, y.data)); }).catch(error => { mine.error = error.message; }).then(() => { if (compare === mine) drawCompare(); });
	}
	function closeCompare() { compare = null; ctx.dialog().replaceChildren(); }
	function table(title, rows) {
		const card = el('div', 'at-card'), t = el('table'), head = el('tr');
		card.append(el('h3', '', `${title} (${rows.length})`));
		if (!rows.length) { card.append(el('p', '', 'Nada.')); return card; }
		head.append(...['', nameOf(compare.a), nameOf(compare.b), ''].map(x => el('th', '', x)));
		t.append(head, ...rows.map(r => { const line = el('tr'); line.append(el('td', '', r.label), el('td', '', r.a), el('td', '', r.b), el('td', r.good ? 'at-ok' : 'at-no', r.delta)); return line; }));
		card.append(t);
		return card;
	}
	function drawCompare() {
		const back = el('div', 'at-back'), win = el('div', 'at-dialog'), title = el('div', 'at-title'), bar = el('div', 'at-bar'), body = el('div', 'at-compare'), foot = el('div', 'at-bar at-end'), r = compare.result;
		const pick = key => {
			const list = el('select', 'at-input');
			for (const slot of [-1, ...presets.map(p => p.slot)]) { const o = el('option', '', nameOf(slot)); o.value = slot; list.append(o); }
			list.value = compare[key];
			list.addEventListener('change', () => { compare = { ...compare, [key]: Number(list.value) }; runCompare(); });
			return list;
		};
		title.append(el('b', '', 'Comparar presets'), btn('×', closeCompare, 'at-close'));
		bar.append(pick('a'), 'com', pick('b'), el('span', 'at-right-text', 'Com os itens e buffs de agora'));
		if (r) {
			const left = el('div'), right = el('div'), to = nameOf(compare.b);
			left.append(table(`Melhora com ${to}`, r.better), table('Entrou', r.added)); right.append(table(`Piora com ${to}`, r.worse), table('Saiu', r.removed));
			body.append(left, right);
		} else body.append(el('div', 'at-empty', compare.error || 'Comparando…'));
		for (const slot of [compare.a, compare.b]) { const p = presets.find(x => x.slot === slot); if (p) foot.append(btn(`Usar ${p.name}`, () => { closeCompare(); ctx.apply(p); }, 'at-go', Boolean(ctx.missing(p.values)))); }
		win.append(title, bar, body, foot);
		back.append(win);
		back.addEventListener('click', event => { if (event.target === back) closeCompare(); });
		ctx.dialog().replaceChildren(back);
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
		has: tab => tab === 'Buffs',
		stopKeys,
		/** Esc: fecha o diálogo antes da janela. */
		escape() { if (!compare) return false; closeCompare(); return true; },
		/** Mudança à mão aceita pelo servidor: ele já gravou no preset em uso, se tem Salvar sozinho. */
		changed(values, slot) { if (slot >= 0) last = slot; else { const p = presets?.find(x => x.slot === last); if (p?.auto) p.values = values; } },
		castCard,
		/** Os dados da aba aberta. Chamado ao abrir a aba e a cada atualização da janela. */
		load(tab) {
			if (busy) { clearTimeout(retry); retry = setTimeout(() => { if (ctx.open(tab)) this.load(tab); }, 150); return; }
			if (ctx.prefs.drawer && !presets) { act('presets', takePresets).then(() => { if (presets) this.load(tab); }); return; }
			if (tab === 'Buffs') act('buffs', takeBuffs);
			if (tab === 'Magia') act('casts', list => { casts = list; });
			clearInterval(poll); poll = 0;
			// Buff que não muda atributo não gera aviso do servidor.
			if (tab === 'Buffs') poll = setInterval(() => { if (!ctx.open('Buffs')) { clearInterval(poll); poll = 0; } else act('buffs', takeBuffs); }, 2000);
		},
		draw(tab) {
			const ready = tab === 'Presets' ? presets : buffs, look = !ready ? '' : tab === 'Presets' ? JSON.stringify([presets, ctx.values(), presets.map(p => ctx.missing(p.values)), editing?.slot, last, over, keying, keys()])
				: JSON.stringify([shownBuffs().map(b => [b.type, Boolean(b.look.img)]), buffs.off, [...marked]]);
			if (looks[tab] !== look) {
				looks[tab] = look;
				const top = box[tab].querySelector('.at-preset-list')?.scrollTop || 0;
				box[tab].replaceChildren(...(ready ? tab === 'Presets' ? drawPresets() : drawBuffs() : [el('div', 'at-empty', 'Lendo…')]));
				if (top) box[tab].querySelector('.at-preset-list')?.scrollTo(0, top);
			}
			if (tab === 'Buffs') box[tab].querySelectorAll('.at-time').forEach(t => { const end = StatusIcons.look?.(t.dataset.icon)?.end; if (end) t.textContent = clock(end - Renderer.tick); });
			return box[tab];
		},
		/** Janela fechada pelo jogador: os buffs impedidos podem voltar. */
		close() {
			clearInterval(poll); clearInterval(keep); poll = keep = 0;
			if (buffs?.off.length) ctx.request('bfree').catch(() => {});
			buffs = null; marked.clear(); editing = null; stopKeys(); delete looks.Buffs;
			if (compare) closeCompare();
		},
		/** Outro personagem. */
		reset() { clearInterval(poll); clearInterval(keep); poll = keep = 0; presets = buffs = casts = editing = null; last = over = -1; name = ''; stopKeys(); marked.clear(); if (compare) closeCompare(); }
	};
}
