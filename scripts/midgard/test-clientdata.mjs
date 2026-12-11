// Sincronia dos dados do client (#279, #280): node scripts/midgard/test-clientdata.mjs [localstorage.json]
import fs from 'node:fs';
const { reconcile, diffLines, pack, unpack } = await import('../../patches/client/ClientData.mjs');
let bad = 0;
const ck = (name, ok) => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', name); };
const eq = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
ck('1ª vez: junta, servidor ganha', eq(reconcile({ base: null, now: { a: '1', b: '1' }, server: { b: '2', c: '3' } }), { a: '1', b: '2', c: '3' }));
ck('client vazio não apaga o servidor', eq(reconcile({ base: null, now: {}, server: { a: '1' } }), { a: '1' }));
ck('depois: vale o servidor', eq(reconcile({ base: { a: '1' }, now: { a: '1' }, server: { b: '2' } }), { b: '2' }));
ck('mudança que não tinha subido fica', eq(reconcile({ base: { a: '1' }, now: { z: '9' }, server: { a: '1', b: '2' } }), { b: '2', z: '9' }));
const VALID = /^[A-Za-z0-9._\-:/%~!*(),#@]+$/;
/** Simula o servidor: aplica as linhas e devolve o estado. */
function serve(server, lines) {
	const s = { ...server };
	for (const { line } of lines) {
		if (`@cdata 9999999 ${line}`.length > 250) bad++, console.log('FALHA linha grande', line.length);
		const [verb, , ...rest] = line.split(' ');
		if (!rest.every(t => VALID.test(t))) bad++, console.log('FALHA caractere', line);
		if (verb === 'set') for (let i = 0; i < rest.length; i += 2) s[rest[i]] = rest[i + 1]; else for (const k of rest) delete s[k];
	}
	return s;
}
ck('nada a fazer', diffLines('marks', { a: '1' }, { a: '1' }).length === 0);
ck('troca, cria e apaga', eq(serve({ a: '1', b: '2' }, diffLines('marks', { a: '1', b: '2' }, { a: '5', c: '3' })), { a: '5', c: '3' }));
ck('acentos', unpack(pack("T1 – 1'30 ção/:")) === "T1 – 1'30 ção/:" && VALID.test(pack("T1 – 1'30 ção/:")));
if (process.argv[2]) {
	const dump = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
	const marks = JSON.parse(dump.ItemMarks_150001), now = {};
	for (const [kind, l] of [['lock', 'l'], ['trash', 't']]) for (const sig of Object.keys(marks[kind])) now[`${l}:${pack(sig).replace(/%3A/g, ':').replace(/%2F/g, '/')}`] = String(marks[kind][sig]);
	const lines = diffLines('marks', {}, now);
	ck(`travas de verdade: ${Object.keys(now).length} em ${lines.length} pedidos`, eq(serve({}, lines), now));
	ck('assinatura volta igual', Object.keys(now).every(k => (marks[k[0] === 'l' ? 'lock' : 'trash'])[unpack(k.slice(2))] !== undefined));
	const pages = JSON.parse(dump.StoragePages), flat = { list: pages.list.join(',') };
	for (const id of Object.keys(pages.meta)) for (const f of ['name', 'icon', 'color', 'tab']) if (pages.meta[id][f] !== undefined) flat[`p${id}.${f}`] = pack(pages.meta[id][f]);
	ck('páginas de verdade', eq(serve({}, diffLines('pages', {}, flat)), flat));
}
console.log(bad ? `${bad} FALHA(S)` : 'tudo certo');
process.exit(bad ? 1 : 0);
