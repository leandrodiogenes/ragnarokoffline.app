/**
 * DB/Items/OwnGear.js — desenho próprio de arma e escudo (Editor de itens, #1044). Sem dependências: as tabelas do client o consultam.
 *
 * O servidor sempre manda o número do ITEM na arma e no escudo. Item com View próprio (9123 a 9999, peça 'a' arma ou 'e' escudo) é desenhado
 * pelo arquivo `<classe>_<sexo>_<arquivo>`; golpe, som e rastro continuam os do tipo dele. Classe sem o arquivo volta ao que o jogo já
 * mostrava para o item: `miss` guarda o caminho que falhou e quem pediu tenta de novo.
 *
 *   setView(view, 'a' | 'e', arquivo)   dropView(view)   get(view) → { k, f, type, alt } ou null
 *   setBase(view, { type, alt })        type = tipo da arma (WeaponType); alt = o que desenhar na falta: ClassNum da arma, número do escudo
 *   bind(fn)                            fn(item) → View do item (ItemMeta.view)
 *   viewFor(item, 'a' | 'e')            View próprio daquela peça (o próprio número, se já é um View), ou 0
 *   path(view, classe, sexo, doram)     caminho sem extensão, ou '' (não é próprio, ou esta classe não tem o arquivo)
 *   miss(caminho)                       o arquivo não existe: true se era um desenho próprio (vale tentar de novo)
 */
const art = new Map(), missing = new Set();
let viewOf = () => 0;
export const bind = fn => { viewOf = fn; };
export const get = view => art.get(Number(view)) || null;
export function setView(view, k, f) { art.set(Number(view), { type: 0, alt: 0, ...art.get(Number(view)), k, f }); }
export function setBase(view, base) { const a = get(view); if (a) Object.assign(a, base); }
export const dropView = view => art.delete(Number(view));
export function viewFor(item, k) {
	if (get(item)?.k === k) return Number(item);
	const view = Number(item) > 500 ? Number(viewOf(Number(item))) || 0 : 0;   // até 500 já é um tipo ou um visual do jogo
	return get(view)?.k === k ? view : 0;
}
// 도람족, 인간족 e 방패, como o client escreve os caminhos (CP949 em latin-1)
const DORAM = '\xb5\xb5\xb6\xf7\xc1\xb7', HUMAN = '\xc0\xce\xb0\xa3\xc1\xb7', SHIELD = '\xb9\xe6\xc6\xd0';
export function path(view, base, gender, doram = false) {
	const a = get(view);
	if (!a) return '';
	const p = `data/sprite/${a.k === 'e' ? SHIELD : doram ? DORAM : HUMAN}/${base}/${base}_${gender}_${a.f}`;
	return missing.has(p) ? '' : p;
}
export function miss(p) {
	if (!/_ro_(previa_)?\d+(_[0-9a-f]{8})?$/.test(p) || missing.has(p)) return false;
	missing.add(p);
	return true;
}
/** Os arquivos daquele nome mudaram (prévia): o que faltava pode existir agora. */
export function retry(f) { for (const p of missing) if (p.endsWith(`_${f}`)) missing.delete(p); }
export default { bind, get, setView, setBase, dropView, viewFor, path, miss, retry };
