/**
 * IconCheck — ícone que não bate com o desenho do item (Editor de itens, fase 3, #939). Só a regra, sem tela nem imports:
 * roda no client (ConferirPane) e no Node (scripts/conferir_icones.py, medição com os dados reais).
 * Plano: ro-source/docs/editor-itens/PLANO.md → "Fase 3".
 *
 * Universo: chapéus e capas com desenho no personagem (View do item_db; o ícone é um recurso do itemInfo, o desenho é o
 * nome do sprite no AccNameTable/RobeNameTable). Arma e escudo ficam de fora: o desenho deles vem do tipo, não de um nome.
 *
 * Motivos (medidos em 2026-12-22 nos 6.005 chapéus e capas do servidor; números na nota da #939):
 *   gen    ícone genérico: o recurso é usado por itens de 8 ou mais desenhos diferentes (o "chapéu", "óculos", "máscara" e
 *          "capuz" que o item_catalog.py põe quando o item não tem ícone) ou o item não tem recurso. Ex.: Costume Aegir Helm.
 *   other  ícone de outro desenho: o recurso tem o nome do sprite de OUTRO View (ex.: Family Hat com o ícone do Cake Hat).
 *   type   ícone de item de outro tipo: todo outro item com esse recurso é arma, comida, caixa... (ex.: Mohican Mask com o
 *          ícone de uma Gatling).
 *   nodraw sem desenho: o View não tem sprite nas tabelas do client (o item não aparece no personagem); item que liga
 *          efeito de chapéu (aura) sem sprite fica de fora, como no ItemVisual.spriteState.
 * Não conta: nome do recurso diferente do sprite sem outra prova (Illusion, Fafnir Mask, Booster Scarf têm ícone próprio;
 * "outro item com o mesmo View e ícone diferente" sozinho deu metade de falso positivo).
 *
 *   const r = IconCheck.scan({ ids, look, res, sprite });
 *     ids: todos os IDs; look(id) -> { part, v, fx } | null (ItemVisual.lookOf; fx = liga efeito de chapéu, sem sprite não é erro); res(id) -> recurso do ícone ('' sem);
 *     sprite('hat' | 'robe', v) -> nome do sprite ('' sem; o "_" do começo do chapéu é ignorado)
 *   r.list   [{ id, kind, why, res, spr, sug: [{ res, from, how }] }]   (ordem: gen, other, type, nodraw; dentro, por ID)
 *   r.counts { gen, other, type, nodraw }
 *   r.byId   Map id -> entrada da lista
 *   sug (na ordem de preferência): how 'mesmo' = ícone de outro item com o mesmo desenho e recurso com o nome dele;
 *     'nome' = recurso com o nome do sprite (from 0; a tela confere se o arquivo existe); 'grupo' = o ícone mais usado pelos
 *     outros itens do mesmo desenho. Nunca de um item que também é suspeito. Vazia em 'nodraw'.
 */

export const KINDS = { gen: 'Ícone genérico', other: 'Ícone de outro desenho', type: 'Ícone de item de outro tipo', nodraw: 'Sem desenho' };
export const ORDER = ['gen', 'other', 'type', 'nodraw'];
export const MIN_VIEWS = 8;

// Nomes de recurso chegam como bytes CP949 em latin-1: só ASCII é comparado sem caixa ("IRO..." = "iro..."), e espaço e "_"
// não contam ("의사_머리띠" = "의사머리띠"). Os mesmos bytes nos dois lados: a comparação é a mesma do hangul.
export const norm = s => String(s || '').replace(/[\s_]/g, '').replace(/[A-Z]/g, c => c.toLowerCase());

const push = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };

export function scan({ ids, look, res, sprite, minViews = MIN_VIEWS }) {
	const U = new Map();          // id -> { id, r, kind, v, spr, key }
	const owners = new Map();     // recurso -> ids (todos os itens)
	for (const id of ids) {
		const r = res(id) || '';
		if (r) push(owners, r, id);
		const L = look(id);
		if (!L?.v || !(L.part === 'robe' || String(L.part).startsWith('accessory'))) continue;
		const kind = L.part === 'robe' ? 'robe' : 'hat';
		const spr = String(sprite(kind, L.v) || '').replace(/^_/, '');
		U.set(id, { id, r, kind, v: L.v, spr, fx: !!L.fx, key: `${kind}:${L.v}` });
	}
	// genéricos: recurso em itens de muitos desenhos
	const viewsOf = new Map();
	for (const u of U.values()) if (u.r) { let s = viewsOf.get(u.r); if (!s) viewsOf.set(u.r, (s = new Set())); s.add(u.key); }
	const generic = new Set([...viewsOf].filter(([, s]) => s.size >= minViews).map(([r]) => r));
	// "casa" de cada nome: os desenhos cujo sprite tem esse nome, e um item que mora lá (para dizer de quem é o ícone)
	const home = new Map(), homeItem = new Map(), group = new Map();
	for (const u of U.values()) {
		push(group, u.key, u);
		if (!u.spr) continue;
		const n = norm(u.spr);
		let s = home.get(n);
		if (!s) home.set(n, (s = new Set()));
		s.add(u.key);
		if (norm(u.r) === n && !homeItem.has(n)) homeItem.set(n, u.id);
	}
	const sugOf = u => {
		const out = [], seen = new Set([u.r]);
		const add = (r, from, how) => { if (r && !seen.has(r) && !generic.has(r)) { seen.add(r); out.push({ res: r, from, how }); } };
		const mates = (group.get(u.key) || []).filter(o => o.id !== u.id && !flagged.has(o.id));   // vizinho suspeito não sugere
		for (const o of mates) if (norm(o.r) === norm(u.spr)) add(o.r, o.id, 'mesmo');
		add(u.spr, 0, 'nome');
		const freq = new Map();
		for (const o of mates) if (o.r && !generic.has(o.r)) freq.set(o.r, (freq.get(o.r) || []).concat(o.id));
		for (const [r, list] of [...freq].sort((a, b) => b[1].length - a[1].length || a[1][0] - b[1][0])) add(r, list[0], 'grupo');
		return out;
	};
	const list = [], flagged = new Set();
	for (const u of U.values()) {
		let kind = '', why = '', other = 0;
		if (!u.spr) { if (!u.fx) { kind = 'nodraw'; why = `View ${u.v} sem sprite no client: o item não aparece no personagem`; } }
		else if (!u.r) { kind = 'gen'; why = 'sem ícone'; }
		else if (norm(u.r) === norm(u.spr)) { /* o ícone tem o nome do próprio desenho (inclusive o dono do "chapéu" genérico) */ }
		else if (generic.has(u.r)) { kind = 'gen'; why = `ícone genérico (usado por ${viewsOf.get(u.r).size} desenhos)`; }
		else {
			const h = home.get(norm(u.r));
			if (h && !h.has(u.key)) {
				kind = 'other';
				other = homeItem.get(norm(u.r)) || [...U.values()].find(o => o.key === [...h][0])?.id || 0;
				why = 'ícone de outro desenho (ou o View do item está errado)';
			} else {
				const os = (owners.get(u.r) || []).filter(j => j !== u.id);
				if (os.length && os.every(j => !U.has(j))) { kind = 'type'; other = os[0]; why = 'ícone de um item de outro tipo'; }
			}
		}
		if (!kind) continue;
		flagged.add(u.id);
		list.push({ id: u.id, kind, why, other, res: u.r, spr: u.spr, view: u.v, part: u.kind, sug: [], u });
	}
	for (const e of list) { if (e.kind !== 'nodraw') e.sug = sugOf(e.u); delete e.u; }
	list.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.id - b.id);
	const counts = { gen: 0, other: 0, type: 0, nodraw: 0 };
	for (const e of list) counts[e.kind]++;
	return { list, counts, byId: new Map(list.map(e => [e.id, e])), generic, universe: U.size };
}

export default { scan, norm, KINDS, ORDER, MIN_VIEWS };
