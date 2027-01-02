#!/usr/bin/env node
// Roda o DescPadrao (patches/editor-itens/DescPadrao.js) em lote: descrições do estilo do client iRO → nosso padrão (#1892).
// Entrada (stdin, JSON): { skills: [nomes], items: { id: { name, iro, card, locs } }, names: { chave: [ids] },
//                          jobs: [{ id, lines, self: [nomes], card, slots, locs, gear: pinta as skills?, only: 'linhas' = só conserta as condições mal escritas, near: [ids das peças de conjunto] }] }
// Saída (stdout, JSON): [{ id, lines, raw }]. raw = linhas com cara de condição que ficaram como estavam.
// Uso: node scripts/desc_padrao.mjs < pedido.json      (quem chama é o scripts/item_catalog.py)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, '../patches/editor-itens/DescPadrao.js'), 'utf8');
const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const req = JSON.parse(readFileSync(0, 'utf8'));
const skills = new Set(req.skills);
// peça que a descrição do iRO chama por um nome que nenhum item tem
const ALIAS = { 'Astraea Cloak-LT': 'Astraea Cape-LT' };
const keyOf = s => s.toLowerCase().replace(/\s*\[\d+\]\s*$/, '').replace(/[^a-z0-9]/g, '');
function lev(a, b) {
	let row = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const next = [i];
		for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
		row = next;
	}
	return row[b.length];
}
const out = req.jobs.map(j => {
	if (j.only === 'linhas') return { id: j.id, lines: mod.consertar(j.lines), raw: [] };   // já está no nosso formato
	const near = new Set(j.near);
	// o nome citado pode ser de mais de um item: vale primeiro a peça que faz conjunto com este
	const piece = said => {
		const name = ALIAS[said] || said.replace(/ Card Card$/, ' Card');
		let ids = req.names[keyOf(name)] || [];
		// nome com erro de escrita ("TThanatos Fighter Helmet-LT"): só serve o de uma peça que faz conjunto com este item
		if (!ids.length) {
			const k = keyOf(name);
			const best = j.near.flatMap(i => [req.items[i].name, req.items[i].iro].filter(Boolean).map(n => [lev(k, keyOf(n)), i])).sort((a, b) => a[0] - b[0])[0];
			if (best && best[0] <= Math.min(4, k.length / 5)) ids = [best[1]];
		}
		const id = ids.find(i => near.has(i)) ?? ids[0];
		return id === undefined ? null : req.items[id];
	};
	const r = mod.padronizar(j.lines, { self: j.self, card: j.card, slots: j.slots, locs: j.locs, piece, skills: j.gear ? skills : null });
	return { id: j.id, lines: r.lines, raw: r.raw };
});
process.stdout.write(JSON.stringify(out));
