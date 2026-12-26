/**
 * UI/Components/ItemEditor/EnviarSprite.js — "Enviar sprite…" e "Variar a cor…" da aba Visual (#941): chapéu, capa, arma e escudo (#1044).
 *
 * Recebe .spr + .act, .zip ou pasta de pacote (SpriteIntake), confere (SpriteFile), mostra no personagem antes de gravar (SpritePreview) e
 * deixa variar a cor (SpriteColor). Nada é gravado aqui: "Usar este desenho" põe o desenho no rascunho da ficha e o Salvar manda ao
 * launcher (POST /v1/itens/sprite) e ao servidor (`sp=<h|r>.<arquivo>.<View>`). O desenho original do jogo nunca é tocado.
 *
 * Item de capa aceita os dois desenhos: o de capa (um por classe) e o de chapéu, que fica preso à cabeça e vale para todas as classes (asas de
 * costume costumam vir assim). O contrário não: item de cabeça só aceita desenho de chapéu.
 *
 * Arma e escudo têm um desenho por classe, como a capa, mas sem o .spr compartilhado; classe sem desenho continua com o que o jogo mostra.
 *
 *   const enviar = EnviarSprite.create(ctx);
 *   enviar.open()                 // escolher ou arrastar
 *   enviar.open({ drop: dt })     // já com o que foi solto na aba Visual
 *   enviar.open({ vary: true })   // variação de cor do desenho atual (seu ou do jogo)
 *   await EnviarSprite.upload(id, set, url) → nome do arquivo   // o Salvar chama
 *   await EnviarSprite.fromView('h' | 'r', View, status)          // o desenho que o jogo tem: Map chave do SpriteIntake → { path, read }
 *   await EnviarSprite.fromGear('a' | 'e', item, status)          // o mesmo para arma e escudo: { files, name, generic }
 *   EnviarSprite.kindOf(look)                                     // a peça do item (ItemVisual.lookOf): 'h', 'r', 'a', 'e' ou ''
 *   await EnviarSprite.prepare(d, 'h' | 'r') e readPics(d)       // conferir sem a tela: a ponte de rascunhos (#1084) usa
 */
import DB from 'DB/DBManager.js';
import HatTable from 'DB/Items/HatTable.js';
import RobeTable from 'DB/Items/RobeTable.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import OwnGear from 'DB/Items/OwnGear.js';
import ShieldTable from 'DB/Items/ShieldTable.js';
import WeaponTable from 'DB/Items/WeaponTable.js';
import WeaponJobTable from 'DB/Jobs/WeaponJobTable.js';
import ItemVisual, { SEX_LOCK } from 'UI/Components/ItemVisual/ItemVisual.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import Intake, { fixName } from 'UI/Components/SpriteKit/SpriteIntake.js';
import SpriteColor from 'UI/Components/SpriteKit/SpriteColor.js';
import SpritePreview from 'UI/Components/SpriteKit/SpritePreview.js';
import ItemImage from './ItemImage.js';

const PART = { h: 'chapéu', r: 'capa', a: 'arma', e: 'escudo' };
const PIECE = { h: 'chapeu', r: 'capa', a: 'arma', e: 'escudo' };   // as palavras do launcher
export const kindOf = look => ({ robe: 'r', weapon: 'a', shield: 'e' }[look?.part] || (/^accessory/.test(look?.part || '') ? 'h' : ''));
export const isGear = kind => kind === 'a' || kind === 'e';
const SEX = { m: 'macho', f: 'fêmea' };
const MAX_LIST = 300;
const MAX_GROUND = 4 * 1024 * 1024;   // sprite no chão: vai com as imagens (MAX_FILE no itemfiles.py)
const breathe = () => new Promise(r => setTimeout(r, 0));

export const CSS = SpriteColor.CSS + `
/* a prévia fica com o espaço; o visualizador perde o que o diálogo já diz (título, Fechar, linha do item, dica do mouse) */
.es .sp-left{flex:0 0 386px}
.es .sp-right{flex:1;width:auto;min-width:0}
.es .sv{--ui-h:25px;padding:0}
.es .sv-box{padding:8px 10px;width:100%}
.es .sv h3,.es .sv .iv-info,.es .sv-turn>span:not(:has(select)){display:none}
.es .sv-extra{margin-bottom:4px}
.es .sc{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px}
.es-drop{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px;border:1px dashed var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-well);color:var(--ui-tx-3)}
.es-drop .grow{flex:1 0 100%}
.es-drop .ui-btn{flex:1}
.es-drop.drop{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.es-list{flex:1;min-height:90px}
.es-list .ui-li{gap:8px}
.es-list .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.es-check{height:132px;flex:none;padding:8px 10px;display:flex;flex-direction:column;gap:4px;font-size:calc(var(--ui-fs) - 1px)}
.es-check .e{color:var(--ui-bad)}.es-check .w{color:var(--ui-warn)}.es-check .k{color:var(--ui-ok)}
.es-pics{flex:none;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.es-pic{display:grid;grid-template-columns:1fr 1fr;gap:4px;justify-items:center;padding:0 6px 5px;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-panel);overflow:hidden}
.es-pic .ui-check{grid-column:1/-1;justify-self:stretch;margin:0 -6px 3px;padding:5px 7px;background:var(--ui-well);border-bottom:1px solid var(--ui-line);font-size:calc(var(--ui-fs) - 1px)}
.es-pic .pb{width:50px;height:62px;padding:0;display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-slot-bg);color:var(--ui-tx-3);opacity:.45;cursor:pointer}
.es-pic .pb.on{opacity:1;border-color:var(--ui-ac)}
.es-pic .pb:disabled{cursor:default}
/* ícone e chão no tamanho do jogo (24×24), sem ampliar; só a arte (75×100) encolhe para caber */
.es-pic .pb img{max-width:100%;max-height:100%;object-fit:contain;image-rendering:pixelated}
.es-pic small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.es-st{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

/** O que o pacote pode trazer além do desenho vestido: atual e novo lado a lado, cada um com a sua caixinha. */
const PICS = [['icon', 'Ícone', 'na mochila'], ['art', 'Arte', 'na descrição do item'], ['ground', 'Chão', 'caído no mapa']];
/** Como fica no jogo, para mostrar: a arte com o fundo branco do BMP, o sprite no chão pelo primeiro quadro. */
function picUrl(kind, v) {
	if (!v) return '';
	if (kind === 'art') return `data:image/bmp;base64,${ItemImage.b64(ItemImage.bmp24(v, [255, 255, 255]))}`;
	const c = kind === 'ground' ? SpritePreview.still(v.spr) : v;
	return c ? ItemImage.preview(c) : '';
}

// ---------------------------------------------------------------- o desenho escolhido
/** Um desenho completo: chave final → arquivo, com a cor por cima. O arquivo original fica na memória enquanto o desenho existir. */
function makeSet(kind, name, keys) {
	const base = new Map();   // arquivo → bytes
	const set = {
		kind, name, keys, color: { h: 0, s: 0, l: 0 },
		async raw(key) {
			const f = keys.get(key);
			if (!f) return null;
			if (!base.has(f)) base.set(f, f.read());
			return base.get(f);
		},
		async read(key) {
			const bytes = await set.raw(key);
			return bytes && key.endsWith('.spr') && !SpriteFile.isNeutral(set.color) ? SpriteFile.recolor(bytes, set.color) : bytes;
		},
	};
	return set;
}
/** Chapéu: os quatro arquivos sempre; o que faltou num sexo vem do outro. */
function fillHat(files, notes, errors) {
	const keys = new Map(), whole = s => files.has(`${s}.spr`) || files.has(`${s}.act`);
	for (const ext of ['spr', 'act']) if (![...files.keys()].some(k => k.endsWith(ext))) errors.push(`Falta o .${ext}: o desenho precisa do .spr e do .act.`);
	if (errors.length) return keys;
	for (const s of ['m', 'f']) {
		const o = s === 'm' ? 'f' : 'm';
		for (const ext of ['spr', 'act']) {
			const own = files.get(`${s}.${ext}`) || files.get(`x.${ext}`);
			keys.set(`${s}.${ext}`, own || files.get(`${o}.${ext}`));
			if (!own && whole(s)) notes.push(`Falta o .${ext} de ${SEX[s]}: vai o de ${SEX[o]}.`);
		}
		if (!whole(s) && whole(o)) notes.push(`Só veio o desenho de ${SEX[o]}: vale para os dois sexos.`);
	}
	if (!whole('m') && !whole('f')) notes.push('O nome não diz o sexo: o mesmo desenho vale para os dois.');
	return keys;
}
/** Nome de arquivo de cada classe jogável (como o client pede): [{ name, keys: ['m/<classe>', ...] }]. */
let jobNames = null;
function robeJobs() {
	if (jobNames) return jobNames;
	const probe = Number(Object.keys(RobeTable)[0]);
	jobNames = ItemVisual.allJobs().map(([name, id]) => ({
		name, keys: (id in SEX_LOCK ? [SEX_LOCK[id]] : [1, 0]).map(sex => `${sex ? 'm' : 'f'}/${fixName(String(DB.getRobePath(probe, id, sex)).split('/').pop()).replace(/_[남여]$/, '')}`),
	}));
	return jobNames;
}
/** Capa: um par por classe; classe sem os dois arquivos fica de fora. */
function fillRobe(files, notes, errors) {
	const keys = new Map(), base = files.get('base.spr');
	for (const k of ['base.spr', 'base_doram.spr']) if (files.has(k)) keys.set(k, files.get(k));
	let half = 0;
	for (const [k, f] of files) {
		if (!k.includes('/') || !k.endsWith('.act')) continue;
		const s = files.get(k.replace(/act$/, 'spr'));
		if (!s && !base) { half++; continue; }
		keys.set(k, f);
		if (s) keys.set(k.replace(/act$/, 'spr'), s);
	}
	half += [...files.keys()].filter(k => k.includes('/') && k.endsWith('.spr') && !files.has(k.replace(/spr$/, 'act'))).length;
	const has = s => [...keys.keys()].some(k => k.startsWith(`${s}/`));
	if (!has('m') && !has('f')) {
		errors.push('Capa tem um desenho por classe: envie a pasta (ou .zip) com um par <classe>_남 / <classe>_여 para cada uma. Um par só serve como desenho de cabeça: o nome precisa ser 남_<nome> / 여_<nome>.');
		return keys;
	}
	for (const [s, o] of [['m', 'f'], ['f', 'm']]) {
		if (has(s)) continue;
		for (const [k, f] of [...keys]) if (k.startsWith(`${o}/`)) keys.set(s + k.slice(1), f);
		notes.push(`Só veio o desenho de ${SEX[o]}: vale para os dois sexos.`);
	}
	if (half) notes.push(`${half} arquivo(s) sem o par (.spr e .act da mesma classe) ficaram de fora.`);
	const low = new Set([...keys.keys()].filter(k => k.endsWith('.act')).map(k => k.slice(0, -4).toLowerCase()));
	const miss = robeJobs().filter(j => j.keys.some(k => !low.has(k.toLowerCase()))).map(j => j.name), all = robeJobs().length;
	if (miss.length) notes.push(`Faltam ${miss.length} de ${all} classes (nelas a capa não aparece): ${miss.slice(0, 12).join(', ')}${miss.length > 12 ? ` e mais ${miss.length - 12}` : ''}.`);
	return keys;
}
/** Arma e escudo: um par por classe. O jogo tem perto de 60 desenhos de classe; as evoluções usam o da classe de origem. */
function fillGear(files, notes, errors) {
	const keys = new Map(), has = s => [...keys.keys()].some(k => k.startsWith(`${s}/`));
	let half = 0;
	for (const [k, f] of files) {
		const pair = k.endsWith('.act') ? k.replace(/act$/, 'spr') : k.replace(/spr$/, 'act');
		if (files.has(pair)) keys.set(k, f); else half++;
	}
	if (!keys.size) { errors.push('Não achei nenhuma classe com .spr e .act. Envie a pasta (ou .zip) com um par <classe>_남_<nome> / <classe>_여_<nome> para cada uma.'); return keys; }
	for (const [s, o] of [['m', 'f'], ['f', 'm']]) {
		if (has(s)) continue;
		for (const [k, f] of [...keys]) if (k.startsWith(`${o}/`)) keys.set(s + k.slice(1), f);
		notes.push(`Só veio o desenho de ${SEX[o]}: vale para os dois sexos.`);
	}
	if (half) notes.push(`${half} arquivo(s) sem o par (.spr e .act da mesma classe) ficaram de fora.`);
	const got = new Set([...keys.keys()].map(k => k.slice(2, -4).toLowerCase())), jobs = ItemVisual.allJobs();
	const miss = jobs.filter(([, id]) => !got.has(fixName(WeaponJobTable[id] || WeaponJobTable[0]).toLowerCase())).map(([name]) => name);
	const names = [...new Set(miss)];   // normal, trans e bebê têm o mesmo nome
	if (miss.length) notes.push(`Sem desenho para ${miss.length} de ${jobs.length} classes: nelas continua o que o jogo já mostra. ${names.slice(0, 12).join(', ')}${names.length > 12 ? ` e mais ${names.length - 12}` : ''}.`);
	return keys;
}
/** Confere os arquivos do desenho. Capa: todos os pares, com o aviso contado uma vez. */
async function check(set, status) {
	const errors = [], warns = new Map(), seen = new Set();
	let info = '', n = 0;
	const acts = [...set.keys.keys()].filter(k => k.endsWith('.act'));
	const same = set.kind === 'h' && set.keys.get('m.spr') === set.keys.get('f.spr') && set.keys.get('m.act') === set.keys.get('f.act');   // um desenho só para os dois sexos
	const mark = t => (t ? ` (${t})` : '');
	for (const key of acts) {
		const sprKey = set.keys.has(key.replace(/act$/, 'spr')) ? key.replace(/act$/, 'spr') : 'base.spr';
		const pair = [set.keys.get(sprKey), set.keys.get(key)];
		n++;
		if (seen.has(pair[0]) && seen.has(pair[1])) continue;
		pair.forEach(f => seen.add(f));
		if (n % 10 === 0) { status(`Conferindo ${n} de ${acts.length}…`); await breathe(); }
		const r = SpriteFile.inspect(await set.raw(sprKey), await set.raw(key), { anchors: set.kind === 'h', ...(isGear(set.kind) ? { actions: [] } : {}) });   // arma só tem desenho em guarda e atacando: pose vazia é normal
		info = info || r.info;
		const who = set.kind !== 'h' ? `${key.slice(2, -4)}, ${SEX[key[0]]}` : same ? '' : SEX[key[0]];
		for (const e of r.errors) if (errors.length < 6) errors.push(e + mark(who));
		for (const w of r.warns) warns.set(w, [...(warns.get(w) || []), who]);
	}
	if (set.kind !== 'h' && !errors.length) {   // capa pesa: o tamanho aparece antes de gravar
		let total = 0;
		for (const key of set.keys.keys()) total += (await set.raw(key))?.length || 0;
		info = `${set.keys.size} arquivos, ${SpriteFile.size(total)} por versão · ${info}`;
	}
	return { errors, warns: [...warns].map(([w, l]) => (set.kind === 'h' ? (l.length > 1 ? w : w + mark(l[0])) : l.length > 3 ? `${w} (${l.length} classes)` : `${w} (${l.join('; ')})`)), info };
}
/** O desenho que já existe (do jogo ou seu) como arquivos, para variar a cor. */
export async function fromView(kind, view, status = () => {}) {
	const game = path => ({ path, size: 0, read: () => ItemImage.fetchBytes(path) });
	const files = new Map();
	if (kind === 'h') {
		for (const [s, sex] of [['m', 1], ['f', 0]]) {
			const path = DB.getHatPath(view, sex);
			if (!path) continue;
			for (const ext of ['spr', 'act']) {
				const f = game(`${path}.${ext}`), bytes = await f.read();
				if (bytes) files.set(`${s}.${ext}`, { ...f, read: async () => bytes });
			}
		}
		return files;
	}
	const name = fixName(RobeTable[view] || '');
	if (!name) return files;
	status('Procurando os arquivos da capa…');
	const list = (await ItemVisual.searchFiles(`로브.${name.replace(/[^A-Za-z0-9_\uac00-\ud7a3]/g, '.')}.*(spr|act)$`)).map(l => l.trim()).filter(Boolean);
	for (const line of list) {
		const segs = line.split(/[\\/]/), at = segs.findIndex(s => fixName(s).toLowerCase() === name.toLowerCase());
		if (at < 0 || segs.length - at > 3) continue;   // algumas capas do jogo trazem uma cópia da pasta dentro dela
		const c = Intake.classify(line);
		// caminho como o client pede (coreano em latin-1): o RobeTable e o DB.getRobePath já vêm assim
		if (c.role === 'r' && !files.has(c.key)) files.set(c.key, game(gamePath(view, c.key)));
	}
	return files;
}
/** A arma ou o escudo como o jogo os mostra para este item: o desenho próprio, o que o jogo tem para ele ou o genérico do tipo (`generic`). */
export async function fromGear(kind, id, status = () => {}) {
	const latin = s => fixName(String(s || '')).replace(/^_/, ''), own = OwnGear.get(OwnGear.viewFor(id, kind))?.f || '';
	const view = kind === 'a' ? Number(DB.getItemInfo(id)?.ClassNum) || 0 : 0, type = kind === 'a' ? DB.getWeaponType(id, true) : DB.getShieldViewID(id);
	const tries = [[own, false], kind === 'a' ? [view !== type && latin(WeaponTable[view]), false] : [`${id}_방패`, false], [latin(kind === 'a' ? WeaponTable[type] : ShieldTable[type]), true]];
	status('Procurando os arquivos do desenho…');
	for (const [name, generic] of tries) {
		if (!name) continue;
		const files = new Map(), tail = `_${name}.`.toLowerCase();
		const lines = await ItemVisual.searchFiles(`${kind === 'a' ? '(인간족|도람족)' : '방패'}.*_${name}\\.(spr|act)$`);
		for (const line of lines.map(l => l.trim().replace(/\\/g, '/')).filter(Boolean)) {
			const file = fixName(line.split('/').pop()), m = /^(.+?)_(남|여)_(.+)\.(spr|act)$/i.exec(file);
			if (!m || `_${m[3]}.`.toLowerCase() !== tail) continue;   // "_검" também casaria com "_검_검"
			const key = `${m[2] === '남' ? 'm' : 'f'}/${m[1]}.${m[4].toLowerCase()}`;
			if (!files.has(key)) files.set(key, { path: line, size: 0, read: () => ItemImage.fetchBytes(line) });
		}
		if (files.size) return { files, name, generic };
	}
	return { files: new Map(), name: '', generic: false };
}
const KO = { 남: '\xb3\xb2', 여: '\xbf\xa9' };
let latinOf = null;   // nome da classe legível → como o client o escreve
function gamePath(view, key) {
	const dir = String(DB.getRobePath(view, 0, 1)).split('/').slice(0, -2).join('/');
	const ext = key.slice(-4), stem = key.slice(0, -4);
	if (stem.startsWith('base')) return `${dir}/${RobeTable[view]}${stem.slice(4)}${ext}`;
	const sex = stem[0] === 'm' ? KO.남 : KO.여;
	return `${dir}/${sex}/${toLatin(stem.slice(2))}_${sex}${ext}`;
}
/** Coreano → bytes CP949 lidos como latin-1. O navegador só decodifica: a tabela inversa é montada uma vez. */
function toLatin(text) {
	if (!latinOf) {
		latinOf = new Map();
		const dec = new TextDecoder('euc-kr');
		for (let a = 0x81; a <= 0xc8; a++) for (let b = 0x41; b <= 0xfe; b++) {
			const c = dec.decode(Uint8Array.of(a, b));
			if (c.length === 1 && c >= '\uac00' && c <= '\ud7a3') latinOf.set(c, String.fromCharCode(a, b));
		}
	}
	return [...text].map(c => latinOf.get(c) || c).join('');
}

/** Do desenho achado no pacote ao desenho pronto para gravar: { set, errors, warns, info } (set = null se tem erro). Usado também pela ponte (#1084). */
export async function prepare(d, itemKind, status = () => {}) {
	const notes = [], errors = [], set = makeSet(d.kind, d.name, (isGear(d.kind) ? fillGear : d.kind === 'r' ? fillRobe : fillHat)(d.files, notes, errors));
	if (itemKind && d.kind !== itemKind && !(itemKind === 'r' && d.kind === 'h')) errors.push(`O desenho é de ${PART[d.kind]}, e este item é ${PART[itemKind]}.`);
	if (itemKind === 'r' && d.kind === 'h' && !errors.length) notes.unshift('Desenho feito para a cabeça: na capa ele fica preso à cabeça e vale para todas as classes.');
	const r = errors.length ? { errors, warns: [], info: '' } : await check(set, status);
	return { ...r, set: r.errors.length ? null : set, warns: [...notes, ...r.warns] };
}
/** Ícone, arte e sprite no chão do pacote; imagem solta é reconhecida pelo tamanho (24×24 e 75×100). */
export async function readPics(d) {
	const image = async f => { try { return f && (await ItemImage.loadImage(await f.read())); } catch { return null; } };
	let icon = await image(d.icon), art = await image(d.art);
	let iconFile = d.icon, artFile = d.art;
	for (const f of (d.loose || []).slice(0, 6)) {
		const img = await image(f);
		if (!img) continue;
		if (!icon && img.naturalWidth <= 32 && img.naturalHeight <= 32) { icon = img; iconFile = f; }
		else if (!art && img.naturalWidth > 32) { art = img; artFile = f; }
	}
	const ground = d.ground ? { spr: await d.ground.spr.read(), act: await d.ground.act.read() } : null;
	const okGround = ground && !SpriteFile.inspect(ground.spr, ground.act, { actions: [], anchors: false, max: MAX_GROUND }).errors.length ? ground : null;
	if (!icon && !art && !okGround) return null;
	const originais = [];
	for (const [n, f] of [['icone', icon && iconFile], ['arte', art && artFile]]) if (f) originais.push({ nome: `${n}-${f.path.split(/[\\/]/).pop()}`, dados: ItemImage.b64(await f.read()) });
	return {
		icon: icon && ItemImage.fit(icon, ItemImage.ICON, { magenta: true, smooth: icon.naturalWidth > 24 }),
		art: art && ItemImage.fit(art, ItemImage.ART, { magenta: true, smooth: art.naturalWidth > 75 }),
		ground: okGround, originais,
	};
}

/** Manda o desenho ao launcher; devolve o nome do arquivo (ro_<id>_<hash>). Arquivo repetido vai uma vez só. */
export async function upload(id, set, url, status = () => {}) {
	const blobs = [], arquivos = {}, known = new Map(), sent = new Map();
	let n = 0;
	for (const key of set.keys.keys()) {
		const src = set.keys.get(key);
		if (++n % 20 === 0) { status(`Preparando ${n} de ${set.keys.size} arquivos…`); await breathe(); }
		if (sent.has(src)) { arquivos[key] = sent.get(src); continue; }
		const bytes = await set.read(key);
		if (!bytes) throw new Error(`Não consegui ler ${key}.`);
		const text = ItemImage.b64(bytes);
		if (!known.has(text)) { known.set(text, blobs.length); blobs.push(text); }
		sent.set(src, known.get(text));
		arquivos[key] = known.get(text);
	}
	status('Gravando os arquivos…');
	let r;
	try {
		if (isGear(set.kind) && !(await (await fetch(url.replace(/sprite$/, 'estado'), { cache: 'no-store' })).json()).arma) throw new Error('antigo');
		r = await fetch(url, { method: 'POST', cache: 'no-store', body: JSON.stringify({ id, peca: PIECE[set.kind], blobs, arquivos }), headers: { 'content-type': 'text/plain' } });
	} catch (error) {
		if (error.message === 'antigo') throw new Error('O launcher aberto é de uma versão sem desenho de arma e escudo: atualize o launcher.');
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar o desenho.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(/desconhecido/i.test(data.erro || '') ? 'O launcher aberto é de uma versão sem envio de sprite: atualize o launcher.' : data.erro || `Launcher recusou (${r.status}).`);
	return data.arquivo;
}

// ---------------------------------------------------------------- diálogo
export function create(ctx) {
	const { toast, esc } = ctx;

	async function open({ drop = null, vary = false } = {}) {
		const look = ctx.look();
		if (!look?.part) {
			toast('Este item não aparece no personagem.', 'warn');
			return;
		}
		const kind = kindOf(look), view = ctx.view(), own = ctx.own(view), pending = ctx.pending();
		const now = own?.k || (kind === 'r' && RobeLayer.isHelmRobe(view) ? 'h' : kind);   // o que o item usa agora: capa pode estar com desenho de cabeça
		const dropped = drop ? Intake.fromDrop(drop) : null;   // antes de qualquer await: o navegador esvazia o que foi solto
		dropped?.catch(() => {});
		const box = ctx.dialog(`<h3>${vary ? 'Variar a cor' : 'Enviar sprite'} <small class="ui-muted">${PART[kind]} · ${esc(ctx.name())}</small></h3>
			<div class="sp-wrap es">
				<div class="sp-left">
					<div class="es-drop"><span class="grow">Arraste aqui .spr e .act, .zip ou a pasta do pacote</span>
						<button class="ui-btn sm" data-a="files">Arquivos ou .zip…</button><button class="ui-btn sm" data-a="folder">Pasta…</button>
						<button class="ui-btn sm" data-a="cur" title="Pega o desenho que o item usa agora, para mudar a cor"${view || pending || isGear(kind) ? '' : ' disabled'}>O atual</button></div>
					<div class="pk-bar"><input class="es-q" data-ui-search placeholder="Desenho dentro do pacote"></div>
					<div class="ui-panel ui-list es-list"><div class="ui-empty">Os desenhos encontrados aparecem aqui.</div></div>
					<div class="ui-panel es-check"><span class="hint">A conferência do desenho escolhido aparece aqui.</span></div>
					<div class="es-pics">${PICS.map(([k, n, where]) => `<div class="es-pic" data-k="${k}">
						<label class="ui-check" title="Usar também: ${n.toLowerCase()} (${where}) que veio no pacote"><input type="checkbox" disabled><i></i>${n}</label>
						<button class="pb on" data-v="now" title="Manter como está (${where})">…</button><button class="pb" data-v="new" title="O que veio no pacote (${where})" disabled>—</button>
						<small>atual</small><small>novo</small></div>`).join('')}</div>
				</div>
				<div class="sp-right">
					<div class="stage sp-stage"><div class="empty">A prévia aparece aqui.</div></div>
					<div class="es-color"></div>
				</div>
			</div>
			<div class="acts"><span class="hint es-st">&nbsp;</span>
				<span class="ui-select" title="View novo: só este item muda. Trocar: o número fica e muda em todo item que usa este View"><select class="es-to">
					<option value="0">Desenho novo (View próprio)</option>
					${own ? `<option value="${view}">Trocar o do View ${view} (${own.n === 1 ? '1 item usa' : `${own.n} itens usam`})</option>` : ''}</select></span>
				<button class="ui-btn ghost" data-a="no">Fechar</button><button class="ui-btn pri es-use" disabled>Usar este desenho</button></div>`, 'wide');
		const q = s => box.querySelector(s);
		const status = t => { q('.es-st').textContent = t || '\u00a0'; q('.es-st').title = t || ''; };
		let list = [], cur = null, set = null, prev = null, turn = 0, handed = false, pics = null, had = null;
		const visual = ItemVisual.attach(() => q('.sp-stage'), { fail: t => toast(t, 'warn'), view: () => prev?.view, scope: ctx.scope });
		const color = SpriteColor.attach(q('.es-color'), { onChange: v => { if (set) { set.color = v; prev?.repaint(); } } });
		const alive = t => box.isConnected && t === turn;
		ctx.onLeave(() => { turn++; visual.close(); if (!handed) prev?.release(); });
		// só este item usa o View próprio: enviar de novo troca o arquivo dele; variação de cor sempre começa como desenho novo
		if (own && own.n <= 1 && !vary) q('.es-to').value = String(view);
		/** Trocar o arquivo do View só com desenho do mesmo tipo (chapéu ou capa). */
		const fitTo = k => {
			const o = q(`.es-to option[value="${view}"]`);
			if (!own || !o) return;
			o.disabled = own.k !== k;
			if (o.disabled) q('.es-to').value = '0';
		};

		// ícone, arte e chão: o quadro fica sempre no lugar; muda só a imagem, a caixinha e qual dos dois está aceso
		const picOf = k => q(`.es-pic[data-k="${k}"]`), wants = k => picOf(k).querySelector('input').checked;
		const setPic = (k, on) => {
			const p = picOf(k), can = !!pics?.[k];
			p.querySelector('input').disabled = !can;
			p.querySelector('input').checked = can && on;
			p.querySelector('[data-v=new]').disabled = !can;
			p.querySelector('[data-v=new]').classList.toggle('on', can && on);
			p.querySelector('[data-v=now]').classList.toggle('on', !(can && on));
		};
		const fillPic = (k, v, val) => {
			const b = picOf(k).querySelector(`[data-v=${v}]`), url = picUrl(k, val);
			if (!url) { b.textContent = '—'; return; }
			const img = new Image();
			img.alt = '';
			img.src = url;
			b.replaceChildren(img);
		};
		const drawPics = () => PICS.forEach(([k]) => { fillPic(k, 'new', pics?.[k]); setPic(k, true); });
		const ready = ctx.pics().then(r => { had = r; if (box.isConnected) PICS.forEach(([k]) => fillPic(k, 'now', r[k])); }, () => PICS.forEach(([k]) => fillPic(k, 'now', null)));
		/** Só o que ficou marcado. O sprite no chão não marcado continua o atual: sem isso, um ícone novo refaria o do chão. */
		const chosen = () => {
			const on = PICS.map(([k]) => k).filter(k => pics?.[k] && wants(k));
			if (!on.length) return null;
			const out = Object.fromEntries(on.map(k => [k, pics[k]]));
			if (!out.ground && had?.ground) out.ground = had.ground;
			out.originais = pics.originais.filter(o => on.includes(o.nome.startsWith('icone-') ? 'icon' : 'art'));
			return out;
		};

		const drawList = () => {
			const text = (q('.es-q').value || '').trim().toLowerCase(), hit = list.filter(d => !text || d.name.toLowerCase().includes(text));
			q('.es-list').innerHTML = hit.length ? hit.slice(0, MAX_LIST).map(d => {
				const one = d.kind === 'h' && !(d.files.has('m.spr') && d.files.has('f.spr'));
				return `<div class="ui-li${d === cur ? ' sel' : ''}" data-i="${list.indexOf(d)}"><span class="nm" title="${esc(d.name)}">${esc(d.name || '(sem nome)')}</span>
					${kind === 'r' && d.kind === 'h' ? '<span class="ui-tag" title="Desenho feito para a cabeça: na capa, fica preso à cabeça e vale para todas as classes">de cabeça</span>' : ''}${one ? '<span class="ui-tag">um sexo</span>' : ''}${d.icon ? '<span class="ui-tag ok">ícone</span>' : ''}${d.art ? '<span class="ui-tag ok">arte</span>' : ''}</div>`;
			}).join('') + (hit.length > MAX_LIST ? `<div class="hint">Mostrando ${MAX_LIST} de ${hit.length.toLocaleString('pt-BR')}: busque pelo nome.</div>` : '')
				: `<div class="ui-empty">${list.length ? 'Nenhum desenho com esse nome.' : 'Os desenhos encontrados aparecem aqui.'}</div>`;
		};
		const drawCheck = r => {
			const row = (c, t) => `<div class="${c}">${esc(t)}</div>`;
			q('.es-check').innerHTML = r.errors.map(t => row('e', t)).join('') + r.warns.map(t => row('w', t)).join('')
				+ (!r.errors.length && !r.warns.length ? row('k', 'Tudo certo com o desenho.') : '') + (r.info ? row('hint', r.info) : '');
			q('.es-check').scrollTop = 0;
		};
		const clear = () => {
			visual.close();
			prev?.release();
			prev = set = pics = null;
			color.reset();
			color.source(null);
			q('.es-check').innerHTML = '<span class="hint">A conferência do desenho escolhido aparece aqui.</span>';
			q('.es-use').disabled = true;
			drawPics();
			q('.sp-stage .empty').hidden = false;
		};
		/** Confere e mostra um desenho. */
		async function take(d) {
			const t = ++turn;
			clear();
			cur = d;
			drawList();
			status('Lendo…');
			try {
				const r = await prepare(d, kind, status), keys = r.set?.keys;
				if (!alive(t)) return;
				drawCheck(r);
				status(r.errors.length ? 'Este desenho não pode ser usado.' : '');
				if (r.errors.length) return;
				if (d.color) r.set.color = { ...d.color };
				set = r.set;
				fitTo(set.kind);
				const first = [...keys.keys()].find(k => k.endsWith('.spr'));
				color.source(await set.raw(first));
				if (!alive(t)) return;
				prev = SpritePreview.mount({ kind: set.kind, read: k => set.read(k) });
				q('.sp-stage .empty').hidden = visual.open(ctx.id(), true);
				q('.es-use').disabled = false;
				const found = await readPics(d);
				await ready;   // o sprite no chão atual já foi lido quando a escolha vale
				if (!alive(t)) return;
				pics = found;
				drawPics();
			} catch (error) {
				if (!alive(t)) return;
				clear();
				status('');
				drawCheck({ errors: [error.message || String(error)], warns: [], info: '' });
			}
		}
		async function load(promise) {
			const t = ++turn;
			clear();
			status('Lendo os arquivos…');
			try {
				const files = await promise;
				if (!alive(t)) return;
				if (!files.length) throw new Error('Não achei .spr nem .act aí.');
				const all = Intake.group(files);
				list = all.filter(d => d.kind === kind || (kind === 'r' && d.kind === 'h'));
				cur = null;
				if (!list.length) throw new Error(all.length ? ctx.bothPlaces() ? 'Só achei desenho de capa, e este item também está marcado na cabeça. Na aba Dados, deixe só a Capa marcada.' : `Só achei desenho de ${PART[all[0].kind]}, e este item é ${PART[kind]}.` : 'Não achei nenhum desenho de personagem (só sprite de chão ou imagens).');
				drawList();
				status(list.length === 1 ? '' : `${list.length.toLocaleString('pt-BR')} desenhos: escolha um na lista.`);
				if (list.length === 1) await take(list[0]);
			} catch (error) {
				if (!alive(t)) return;
				list = [];
				drawList();
				status('');
				toast(error.message || String(error), 'bad');
			}
		}
		async function takeCurrent() {
			const t = ++turn;
			clear();
			status('Lendo o desenho atual…');
			let files, tint = null, name = `Desenho atual (View ${view})`;
			const mine = ctx.pending();
			if (mine) { files = mine.set.keys; tint = mine.set.color; name = mine.set.name; }   // ainda não salvo: continua de onde parou
			else if (isGear(kind)) { const g = await fromGear(kind, ctx.id(), status).catch(() => null); files = g?.files || new Map(); name = g?.generic ? 'Desenho atual (o genérico do tipo)' : 'Desenho atual'; }
			else files = await fromView(now, view, status).catch(() => new Map());
			if (!alive(t)) return;
			if (!files.size) { status(''); toast('Não achei os arquivos do desenho atual no jogo.', 'bad'); return; }
			if (kind === 'h' && (mine ? mine.set.kind : now) === 'r') { status(''); toast('O desenho atual é de capa e não serve na cabeça: envie um de chapéu.', 'warn'); return; }
			list = [{ name, kind: mine ? mine.set.kind : now, files, color: tint, loose: [] }];
			await take(list[0]);
			if (tint && set) color.reset(tint);
		}
		/** Só mexe no que está na tela depois de escolher: desistir da janela do Windows não perde o desenho atual. */
		const choose = folder => Intake.choose({ folder }).then(files => { if (files && box.isConnected) load(files); }, error => toast(error.message || String(error), 'bad'));
		box.addEventListener('click', e => {
			const a = e.target.closest('[data-a]')?.dataset.a, li = e.target.closest('.ui-li[data-i]'), pb = e.target.closest('.pb');
			if (pb) setPic(pb.parentElement.dataset.k, pb.dataset.v === 'new');
			else if (a === 'no') ctx.closeDialog();
			else if (a === 'files') choose(false);
			else if (a === 'folder') choose(true);
			else if (a === 'cur') takeCurrent();
			else if (li) take(list[Number(li.dataset.i)]);
			else if (e.target.closest('.es-use') && set) {
				handed = true;   // a prévia segue viva com o rascunho
				const payload = { set, prev, replace: Number(q('.es-to').value) || 0, pics: chosen() };
				ctx.closeDialog();
				ctx.use(payload);
			}
		});
		box.addEventListener('change', e => { const p = e.target.closest('.es-pic'); if (p) setPic(p.dataset.k, e.target.checked); });
		let wait = 0;
		q('.es-q').addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(drawList, 120); });
		const zone = q('.es-drop');
		box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; zone.classList.add('drop'); });
		box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) zone.classList.remove('drop'); });
		box.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('drop'); load(Intake.fromDrop(e.dataTransfer)); });
		if (dropped) load(dropped);
		else if (vary) takeCurrent();
	}
	return { open };
}

export default { create, prepare, kindOf, isGear, fromView, fromGear, readPics, upload, CSS };
