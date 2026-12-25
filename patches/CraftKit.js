/**
 * UI/Components/CraftKit/CraftKit.js — o que as janelas que produzem em lote têm em comum (Alquimia e Cozinha). Sem tela.
 * Instalado por scripts/mochila/alquimia.py. O par dele no servidor é o craft.hpp do Midgard: mesma conta, e o servidor confere tudo.
 *
 *   planner({ have, mats, maker, top }) -> { plan(r, n, left?), most(r, left?) }
 *       have(id) = quanto há; mats(r, n) = [[id, qtd]]; maker(id) = receita que faz o intermediário (com i, mean ×100) ou null; top(r) = teto de usos
 *       plan -> { use, lack, steps: [[receita, usos]] }; `left` = estoque já comprometido (fila), muda no lugar
 *   stockOf(raw, kafra) -> { bag, pages, stored, have }        raw = { bag: {id: qtd}, kafra: {id: [[página, qtd]]} }
 *   runner({ request, line, label, dest, all, stops, show, long, answer, itemOf }) -> { make(r, goal, run), serverEvent(texto) }
 *       request(linha, comando?) = pedido já decodificado; line(r, faltam, senha) = o pedido "make"; label(id) = nome em HTML
 *       dest() = 'auto' | 'stop' | página; all() = guardar tudo no fim; stops = { motivo: texto }
 *       show({ head, done, goal, made, item }) = progresso; long() = o pedido vai demorar; answer(a) = cada resposta do servidor;
 *       itemOf(i) = item da receita i (para dizer qual intermediário está saindo)
 *       run = { stop, id } da janela (stop = o jogador parou). make -> { r, done, goal, made, main, from, put, why }
 */
export const MAX_USES = 30000;
const DEPTH = 4;
const sleep = ms => new Promise(done => setTimeout(done, ms));

export function stockOf(raw, kafra) {
	const bag = id => raw.bag[id] || 0, pages = id => (kafra && raw.kafra[id]) || [], stored = id => pages(id).reduce((n, [, q]) => n + q, 0);
	return { bag, pages, stored, have: id => bag(id) + stored(id) };
}

export function planner({ have, mats, maker, top }) {
	const plan = (r, n, left = {}) => {
		const use = {}, lack = {}, steps = [];
		const go = (r, n, path) => {
			for (const [id, q] of mats(r, n)) {
				left[id] ??= have(id);
				const take = Math.min(left[id], q);
				left[id] -= take;
				if (take) use[id] = (use[id] || 0) + take;
				if (take === q) continue;
				const sub = path.length <= DEPTH ? maker(id) : null;
				if (sub?.mean > 0 && !path.includes(sub.i)) go(sub, Math.ceil((q - take) * 100 / sub.mean), [...path, sub.i]);
				else lack[id] = (lack[id] || 0) + q - take;
			}
			steps.push([r, n]);
		};
		go(r, n, [r.i]);
		return { use, lack, steps };
	};
	const short = p => { for (const _ in p.lack) return true; return false; };
	const known = new Map();
	const most = (r, left = null) => {
		if (!left && known.has(r.i)) return known.get(r.i);
		let low = 0, high = Math.min(MAX_USES, top(r));
		if (short(plan(r, 1, { ...left }))) high = 0;   // a maioria da lista: não procura
		while (low < high) { const mid = (low + high + 1) >> 1; if (short(plan(r, mid, { ...left }))) high = mid - 1; else low = mid; }
		if (!left) known.set(r.i, low);
		return low;
	};
	return { plan, most };
}

export function runner({ request, line, label, dest, all, stops, show, long, answer = () => {}, itemOf = () => 0 }) {
	let waiting = null;
	/** Espera o "guardou" desta produção. */
	const stored = id => new Promise((done, fail) => {
		const late = setTimeout(() => { waiting = null; fail(Error('A Kafra não respondeu a tempo.')); }, 30000);
		waiting = { id, done: units => { clearTimeout(late); waiting = null; done(units); } };
	});
	/** Leva o que a produção fez para o depósito. Devolve [unidades, página]; 0 = nada coube. */
	async function stash(r, id) {
		let page = Number(dest()) || 0;
		if (!page) page = (await request(`onde ${r.item}`, 'kafraui')).s || 1;   // casa do Organizar, onde já tem mais, ou o principal
		for (let tries = 0; tries < 20; tries++) {
			const reply = stored(id);
			try { await request(`guardar ${id} ${page}`); } catch (error) {
				waiting?.done(null);
				await reply;
				if (!/lote anterior|Auto Store/.test(error.message) || tries === 19) throw error;
				await sleep(700);   // a Kafra está com outro lote: espera a vez
				continue;
			}
			const { units, error } = await reply;
			if (error && !units) throw Error(error);
			return [units, page];
		}
		return [0, page];
	}
	async function make(r, goal, run) {
		const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, made = {}, from = {}, put = {};
		let left = goal, k = 0, why = '', waits = 0, stuck = false, main = 0;
		run.id = id;
		const tell = head => show({ head, done: goal - left, goal, made, item: r.item });
		const keep = async () => { const [units, page] = await stash(r, id); if (units) put[page] = (put[page] || 0) + units; return units; };
		if (!run.short) tell(`Fazendo ${label(r.item)}`);
		try {
			while (left > 0 && !why) {
				if (run.stop) { why = 'você parou'; break; }
				const ask = line(r, left, `${id}.${k++}`);
				let a;
				try { a = await request(ask); } catch (error) {
					if (!/timeout|tempo|timed/i.test(error.message)) throw error;
					a = await request(ask);   // mesma senha: se já tinha feito, só devolve a resposta
				}
				left = a.left;
				for (const [i, n] of Object.entries(a.made)) made[i] = (made[i] || 0) + n;
				for (const [, , , mats] of a.a || []) for (const [, places] of mats) for (const [page, n] of places) from[page] = (from[page] || 0) + n;
				for (const s of a.a || []) if (s[0] === r.i) main += s[2];
				answer(a);
				if (a.a?.length) { stuck = false; waits = 0; if (left) tell(`Fazendo ${label(itemOf(a.a.at(-1)[0]) || r.item)}`); }   // o fim quem conta é a cena
				if (a.stop === 'done') break;
				if (a.stop === 'batch') { await sleep(250); continue; }
				if (a.stop === 'wait') { if (++waits > 40) why = 'a Kafra ficou ocupada'; else { long(run); tell('Esperando a Kafra'); await sleep(500); } continue; }
				if (a.stop === 'full') {
					if (dest() === 'stop' || stuck || !Object.keys(made).length) { why = 'a mochila encheu'; break; }
					tell('Mochila cheia: guardando na Kafra…');
					stuck = true;
					if (!await keep()) why = 'a mochila e o depósito encheram';
					continue;
				}
				why = a.stop === 'lack' ? `acabou ${label(a.why)}` : stops[a.stop] || 'o servidor parou';
			}
			if (all() && dest() !== 'stop' && Object.keys(made).length) { tell('Guardando na Kafra…'); await keep(); }
		} catch (error) { why = String(error.message).replace(/[&<>]/g, ''); }
		return { r, done: goal - left, goal, made, main, from, put, why };
	}
	/** ExtensionBridge: "@@event <módulo> guardou <produção> <página> <unidades> <erro>". */
	function serverEvent(text) {
		const m = /^guardou (\S+) (\d+) (-?\d+) ?(.*)$/.exec(String(text));
		if (m && waiting?.id === m[1]) waiting.done({ units: +m[3], error: m[4] });
	}
	return { make, serverEvent };
}
export default { MAX_USES, stockOf, planner, runner };
