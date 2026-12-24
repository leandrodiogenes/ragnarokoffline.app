#!/usr/bin/env node
// Roda o ScriptDesc (patches/editor-itens/ScriptDesc.js, o mesmo do Editor de itens no jogo) fora do client, em lote (#920).
// Entrada (stdin, JSON): { skills: {AEGIS: "Nome"}, items: {"id ou Aegis": "Nome"}, mobs: {id: "Nome"},
//                          jobs: [{ id, script, self: [EQI...], slots: {EQI: nome}, setSlots, combo: [nomes] }] }
// Saída (stdout, JSON): [{ id, lines, skipped }]. Com `combo`, sai o bloco "When equipped with ...".
// Uso: node scripts/script_desc.mjs < pedido.json      (quem chama é o scripts/item_catalog.py)
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const code = readFileSync(join(here, '../patches/editor-itens/ScriptDesc.js'), 'utf8');
const mod = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const req = JSON.parse(readFileSync(0, 'utf8'));
const pick = table => key => (table && (table[key] ?? table[String(key).toUpperCase()])) || '';
const base = { skillNames: pick(req.skills), itemNames: pick(req.items), mobNames: pick(req.mobs) };
const out = req.jobs.map(j => {
	const opts = { ...base, self: j.self, slots: j.slots, setSlots: j.setSlots };
	const r = j.combo ? mod.comboBlock(j.script, j.combo, opts) : mod.generate(j.script, opts);
	return { id: j.id, lines: r.lines, skipped: r.skipped };
});
process.stdout.write(JSON.stringify(out));
