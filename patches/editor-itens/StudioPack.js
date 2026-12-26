/**
 * UI/Components/ItemEditor/StudioPack.js — "Enviar para o Studio" (#1300): o item do jogo vai ao Sprite Studio para mexer no desenho.
 * Contratos: ro-source/docs/editor-itens/PONTE-STUDIO.md (cabeça) e PONTE-STUDIO-TIPOS.md (capa, arma e escudo). A entrega e os avisos são do StudioSend.js, igual para monstro e NPC.
 *
 * - Só GM 99, no PC do launcher, e só item com desenho de cabeça (chapéu, e asa de costume feita como acessório; na Capa também,
 *   quando o desenho é de cabeça) ou de capa, arma e escudo, um por classe (#1359, #1360).
 * - Arma e escudo: vai o que o jogo mostra para o item. Se for o genérico do tipo, o jogo.json diz (`generico`), e a volta vale só para este item.
 * - Capa: perto de 700 arquivos, metade deles iguais. `byClass` guarda cada arquivo diferente uma vez só, enquanto lê: a maior tem 424 MB com os
 *   repetidos e 29 MB sem.
 * - Monta aqui o pacote do FORMATO-ZIP.md com <nome> = item_<id> e o manifesto `jogo.json`, com os bytes do jogo como estão
 *   (o que está SALVO: mudança ainda não salva na ficha não vai).
 *
 *   StudioPack.reason(id)            // '' = pode enviar; senão o motivo, para o `title` do botão e o `hint` do menu
 *   StudioPack.send(id, { toast })   // envia; `toast` (da janela) é opcional
 *   StudioPack.menuEntry(id)         // entrada pronta para o menu do item
 *   await StudioPack.build(id)       // { blob, manifesto }: o mesmo pacote, para quem quiser só o arquivo
 */
import DB from 'DB/DBManager.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import EnviarSprite from './EnviarSprite.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import StudioSend, { uni } from './StudioSend.js';

const M = '\ub0a8', F = '\uc5ec';   // 남 e 여
const COSTUME = 0x400 | 0x800 | 0x1000 | 0x2000;
/** As chaves de `dados` do contrato (as do pedido.json); a ficha traz também o preço do Mercado (`mk`), que não vai. */
const DATA = ['t', 'st', 'l', 'w', 'b', 's', 'a', 'm', 'd', 'r', 'sl', 'el', 'ex', 'wl', 'al', 'sx', 'rf', 'gr', 'tr', 'j0', 'j1', 'j2', 'cu'];

/** O View de cabeça do item (0 = o item não tem desenho de cabeça). Na Capa, só quando o desenho é de cabeça. */
function headView(id) {
	const look = ItemVisual.lookOf(id), view = Number(look?.view) || 0;
	if (!view || !look.part) return 0;
	if (look.part.startsWith('accessory')) return view;
	return look.part === 'robe' && (ItemEditLive.ownView(view)?.k === 'h' || RobeLayer.isHelmRobe(view)) ? view : 0;
}
/** O que vai deste item: { peca, view, key } ou null. `key`: de quem é o desenho, para lembrar que ele não serve. */
function artOf(id) {
	const head = headView(id);
	if (head) return { peca: 'cabeca', view: head, key: '' };
	const look = ItemVisual.lookOf(id), view = Number(look?.view) || 0;
	if (look?.part === 'robe' && view) return { peca: 'capa', view, key: `capa:${view}` };
	const kind = EnviarSprite.kindOf(look);
	if (!EnviarSprite.isGear(kind)) return null;
	const own = ItemEditLive.ownView(view)?.k === kind;
	return { peca: kind === 'a' ? 'arma' : 'escudo', kind, view: own || kind === 'e' ? view : Number(DB.getItemInfo(id)?.ClassNum) || 0, key: `item:${id}:${own ? view : 0}` };
}
const unfit = new Map();   // key → por que o desenho não serve, achado num envio
const NO_ART = 'Esta capa não tem arquivo de desenho neste PC.', NO_GEAR = 'Não achei os arquivos do desenho deste item no jogo.';
const REAL = 'Este desenho só tem quadros em cor real, que o Studio não edita em arma e escudo.';
/** '' se dá para mandar; senão o motivo em uma frase. */
export function reason(id) {
	if (!id) return 'Escolha um item.';
	const why = StudioSend.blocked();
	if (why) return why;
	const art = artOf(id);
	if (!art) return 'Este item não aparece no personagem: não tem desenho para enviar.';
	return unfit.get(art.key) || (art.peca === 'capa' && ItemVisual.spriteState(id) === 'no' ? NO_ART : '');
}

/** Os nomes dos arquivos dentro do pacote: os do FORMATO-ZIP.md, com <nome> = item_<id> (os mesmos de launcher/envio.py). */
function names(id) {
	const n = `item_${id}`;
	return {
		vestido: {
			m: { spr: `sprite/\uc545\uc138\uc0ac\ub9ac/${M}/${M}_${n}.spr`, act: `sprite/\uc545\uc138\uc0ac\ub9ac/${M}/${M}_${n}.act` },
			f: { spr: `sprite/\uc545\uc138\uc0ac\ub9ac/${F}/${F}_${n}.spr`, act: `sprite/\uc545\uc138\uc0ac\ub9ac/${F}/${F}_${n}.act` },
		},
		chao: { spr: `sprite/item/${n}.spr`, act: `sprite/item/${n}.act` },
		icone: `texture/item/${n}.bmp`,
		arte: `texture/collection/${n}.bmp`,
	};
}
/** O ícone, a arte e o chão nos pacotes que não são de cabeça: lá o nome do arquivo não quer dizer nada. */
const LOOSE = { chao: { spr: 'imagem/chao.spr', act: 'imagem/chao.act' }, icone: 'imagem/icone.bmp', arte: 'imagem/arte.bmp' };
/** A palavra do `tipo` do pedido.json: a do item criado, ou a do tipo e do lugar do item do jogo. */
function kindOf(ficha) {
	if (ficha.novo?.k) return ficha.novo.k;
	const t = Number(ficha.tipo), loc = Number(ficha.dt?.l ?? ficha.loc) || 0;
	if (t === 4) return loc & COSTUME ? 'costume' : 'armadura';
	return { 5: 'arma', 6: 'carta', 12: 'shadow', 0: 'usavel', 2: 'usavel', 11: 'usavel', 18: 'usavel' }[t] || 'etc';
}

const DORAM = /doram|summoner|spirit_handler/i;
/** Os pares de cada classe para o jogo.json, com cada arquivo diferente uma vez só. `pairs` = Map '<classe>_<sexo>' → { spr, act }, cada um { path, read }. */
async function byClass(pairs) {
	const names = new Map(), seen = new Map(), entries = [], todo = [...pairs], classes = {};   // names: conteúdo → nome no pacote; seen: caminho → Promise do nome
	const put = f => {
		if (!seen.has(f.path)) seen.set(f.path, (async () => {
			const data = await f.read();
			if (!data) return null;
			const ext = f.path.slice(-3).toLowerCase(), sum = `${ext}${[...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].join()}`;
			if (!names.has(sum)) { names.set(sum, `desenho/${names.size + 1}.${ext}`); entries.push({ name: names.get(sum), data }); }
			return names.get(sum);
		})());
		return seen.get(f.path);
	};
	let next = 0;
	await Promise.all(Array.from({ length: 6 }, async () => {
		while (next < todo.length) {
			const [job, f] = todo[next++], spr = await put(f.spr), act = await put(f.act);
			if (spr && act) classes[job] = { spr, act };
		}
	}));
	return { classes: Object.fromEntries([...pairs.keys()].filter(k => classes[k]).map(k => [k, classes[k]])), entries };
}
/** A capa: classe sem .spr próprio usa o da pasta, como o jogo faz. */
async function robeOf(view) {
	const files = await EnviarSprite.fromView('r', view), pairs = new Map();
	for (const [key, act] of files) {
		if (!key.includes('/') || !key.endsWith('.act')) continue;
		const stem = key.slice(2, -4), base = files.get('base.spr'), doram = files.get('base_doram.spr');
		const spr = files.get(`${key.slice(0, -4)}.spr`) || (DORAM.test(stem) ? doram || base : base || doram);
		if (spr) pairs.set(`${stem}_${key[0] === 'm' ? M : F}`, { spr, act });
	}
	const out = await byClass(pairs);
	if (!Object.keys(out.classes).length) { unfit.set(`capa:${view}`, NO_ART); throw new Error(NO_ART); }
	return { ...out, original: uni(String(DB.getRobePath(view, 0, 1)).split('/').at(-3)) };
}
/** Arma e escudo: o par de cada classe, como o jogo os mostra para este item. */
async function gearOf(kind, id, key) {
	const g = await EnviarSprite.fromGear(kind, id), pairs = new Map();
	for (const [k, act] of g.files) {
		const spr = k.endsWith('.act') && g.files.get(k.replace(/act$/, 'spr'));
		if (spr) pairs.set(`${k.slice(2, -4)}_${k[0] === 'm' ? M : F}`, { spr, act });
	}
	const out = await byClass(pairs), no = why => { unfit.set(key, why); throw new Error(why); };
	if (!Object.keys(out.classes).length) no(NO_GEAR);
	if (out.entries.filter(e => e.name.endsWith('.spr')).every(e => !SpriteFile.spr(e.data).indexed)) no(REAL);
	return { ...out, original: g.name, generico: g.generic };
}

/** Monta o pacote do item: { blob, manifesto }. Joga Error com o motivo. */
export async function build(id) {
	const { peca, view, kind, key } = artOf(id) || {};
	if (!peca) throw new Error(reason(id) || 'Este item não tem um desenho para enviar.');
	let ficha;
	try { ficha = JSON.parse(await ItemEditLive.call(`get ${id}`, 20000)); } catch (error) { throw new Error(`Não consegui ler a ficha do item: ${error.message || error}`); }
	const it = DB.getItemInfo(id), res = it.identifiedResourceName || '', head = peca === 'cabeca', where = head ? names(id) : LOOSE;
	const entries = [], arquivos = head ? { vestido: {} } : {}, faltou = [];
	const add = (name, data) => entries.push({ name, data });
	let original = '', generico;
	if (!head) {
		const art = kind ? await gearOf(kind, id, key) : await robeOf(view);
		arquivos.classes = art.classes;
		entries.push(...art.entries);
		({ original, generico } = art);
	} else for (const [s, sex] of [['m', 1], ['f', 0]]) {
		const path = DB.getHatPath(view, sex);
		const spr = path && await ItemImage.fetchBytes(`${path}.spr`), act = spr && await ItemImage.fetchBytes(`${path}.act`);
		if (!spr || !act) { faltou.push(`vestido.${s}`); continue; }
		add(where.vestido[s].spr, spr);
		add(where.vestido[s].act, act);
		arquivos.vestido[s] = where.vestido[s];
		original ||= uni(String(path).split('/').pop()).replace(/^[\ub0a8\uc5ec]_/, '');
	}
	if (head && !arquivos.vestido.m && !arquivos.vestido.f) throw new Error('Não achei os arquivos do desenho deste item no jogo.');
	if (res) {
		const dir = DB.getItemPath(id, true).replace(/[^/]+$/, '');
		const spr = await ItemImage.fetchBytes(`${dir}${res}.spr`), act = spr && await ItemImage.fetchBytes(`${dir}${res}.act`);
		if (spr && act) { add(where.chao.spr, spr); add(where.chao.act, act); arquivos.chao = where.chao; }
		for (const [key, folder] of [['icone', 'item'], ['arte', 'collection']]) {
			const bytes = await ItemImage.fetchBytes(`${DB.INTERFACE_PATH}${folder}/${res}.bmp`);
			if (bytes) { add(where[key], bytes); arquivos[key] = where[key]; }
		}
	}
	for (const k of ['chao', 'icone', 'arte']) if (!arquivos[k]) faltou.push(k);
	const desc = it.identifiedDescriptionName;
	const manifesto = {
		v: 1, origem: 'ragnarok-offline', chave: `jogo:item:${id}`, tipo: kindOf(ficha), item: id, rascunho: ficha.novo?.st === 0,
		nome: String(it.identifiedDisplayName || ficha.nome || `Item ${id}`).slice(0, 100),
		descricao: String(Array.isArray(desc) ? desc.join('\n') : desc || '').slice(0, 20000),
		dados: Object.fromEntries(DATA.filter(k => Number.isFinite(ficha.dt?.[k])).map(k => [k, Math.trunc(ficha.dt[k])])),
		desenho: { peca, view, proprio: !!ItemEditLive.ownView(view), original, ...(kind ? { generico } : {}) },
		arquivos, faltou, gerado: new Date().toISOString(),
	};
	return { blob: StudioSend.pack(manifesto, entries), manifesto };
}

/** Envia o item ao Studio. `ui.toast` (da janela aberta) repete o resultado no alto dela. */
export async function send(id, ui = {}) {
	id = Number(id);
	const why = reason(id);
	if (why) { if (ui.toast) ui.toast(why, 'warn'); else NotifyCenter.aviso({ icon: '⚠', title: 'Sprite Studio', text: why, secs: 12 }); return; }
	const { peca } = artOf(id);
	await StudioSend.send({
		key: `item:${id}`, name: DB.getItemInfo(id).identifiedDisplayName || `#${id}`, peca, toast: ui.toast,
		...(peca !== 'cabeca' ? { wait: 'Juntando o desenho de todas as classes: leva alguns segundos.' } : {}),
		build: async () => (await build(id)).blob, kept: 'O item do jogo não mudou.',
	});
}

/** Entrada do menu de item (clique direito). */
export function menuEntry(id) {
	const why = reason(id);
	return { label: StudioSend.LABEL, icon: '⇪', disabled: !!why, hint: why, action: () => send(id) };
}

export default { reason, build, send, menuEntry };
