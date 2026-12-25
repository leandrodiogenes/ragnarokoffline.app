/**
 * UI/Components/ItemEditor/StudioPack.js — "Mandar para o Sprite Studio" (#1300): o item do jogo vai ao Studio para mexer no desenho.
 * Contrato: ro-source/docs/editor-itens/PONTE-STUDIO.md. Launcher: launcher/envio.py (POST /v1/ponte/envios).
 *
 * - Só GM 99, no PC do launcher, e só item com desenho de cabeça (chapéu, e asa de costume feita como acessório; na Capa também,
 *   quando o desenho é de cabeça). Capa por classe, arma e escudo ficam de fora desta versão.
 * - Monta aqui o pacote do FORMATO-ZIP.md com <nome> = item_<id> e o manifesto `jogo.json`, com os bytes do jogo como estão
 *   (o que está SALVO: mudança ainda não salva na ficha não vai). O launcher confere, compacta e entrega ao servidor do Studio.
 * - Nada muda no jogo: é uma cópia que sai. O resultado aparece pelo NotifyCenter, com o botão "Abrir no Studio".
 *
 *   StudioPack.reason(id)            // '' = pode mandar; senão o motivo, para o `title` do botão e o `hint` do menu
 *   StudioPack.send(id, { toast })   // manda; `toast` (da janela) é opcional
 *   StudioPack.menuEntry(id)         // entrada pronta para o menu do item
 *   await StudioPack.build(id)       // { blob, manifesto }: o mesmo pacote, para quem quiser só o arquivo
 */
import DB from 'DB/DBManager.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import { zip } from './ItemPack.js';
import { launcherUrl } from './ItemUpload.js';

const M = '\ub0a8', F = '\uc5ec';   // 남 e 여
const COSTUME = 0x400 | 0x800 | 0x1000 | 0x2000;
/** As chaves de `dados` do contrato (as do pedido.json); a ficha traz também o preço do Mercado (`mk`), que não vai. */
const DATA = ['t', 'st', 'l', 'w', 'b', 's', 'a', 'm', 'd', 'r', 'sl', 'el', 'ex', 'wl', 'al', 'sx', 'rf', 'gr', 'tr', 'j0', 'j1', 'j2', 'cu'];
const local = () => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(globalThis.location.hostname);
const euckr = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
/** Nome como o client o guarda (coreano em latin-1) → legível. */
const uni = s => (euckr && [...String(s)].every(c => c.charCodeAt(0) < 256) ? euckr.decode(Uint8Array.from(String(s), c => c.charCodeAt(0))) : String(s));

/** O View de cabeça do item (0 = o item não tem desenho de cabeça). Na Capa, só quando o desenho é de cabeça. */
function headView(id) {
	const look = ItemVisual.lookOf(id), view = Number(look?.view) || 0;
	if (!view || !look.part) return 0;
	if (look.part.startsWith('accessory')) return view;
	return look.part === 'robe' && (ItemEditLive.ownView(view)?.k === 'h' || RobeLayer.isHelmRobe(view)) ? view : 0;
}
/** '' se dá para mandar; senão o motivo em uma frase. */
export function reason(id) {
	if (!id) return 'Escolha um item.';
	if (!ItemEditLive.isGM()) return 'Só GM 99 manda itens ao Sprite Studio.';
	if (!local()) return 'Só no PC do launcher.';
	if (!headView(id)) return 'O Sprite Studio abre desenho de cabeça (chapéu, e asa feita como acessório): este item não tem um.';
	return '';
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
/** A palavra do `tipo` do pedido.json: a do item criado, ou a do tipo e do lugar do item do jogo. */
function kindOf(ficha) {
	if (ficha.novo?.k) return ficha.novo.k;
	const t = Number(ficha.tipo), loc = Number(ficha.dt?.l ?? ficha.loc) || 0;
	if (t === 4) return loc & COSTUME ? 'costume' : 'armadura';
	return { 5: 'arma', 6: 'carta', 12: 'shadow', 0: 'usavel', 2: 'usavel', 11: 'usavel', 18: 'usavel' }[t] || 'etc';
}

/** Monta o pacote do item: { blob, manifesto }. Joga Error com o motivo. */
export async function build(id) {
	const view = headView(id);
	if (!view) throw new Error(reason(id) || 'Este item não tem desenho de cabeça.');
	let ficha;
	try { ficha = JSON.parse(await ItemEditLive.call(`get ${id}`, 20000)); } catch (error) { throw new Error(`Não consegui ler a ficha do item: ${error.message || error}`); }
	const it = DB.getItemInfo(id), res = it.identifiedResourceName || '', where = names(id);
	const entries = [], arquivos = { vestido: {} }, faltou = [];
	const add = (name, data) => entries.push({ name, data });
	let original = '';
	for (const [s, sex] of [['m', 1], ['f', 0]]) {
		const path = DB.getHatPath(view, sex);
		const spr = path && await ItemImage.fetchBytes(`${path}.spr`), act = spr && await ItemImage.fetchBytes(`${path}.act`);
		if (!spr || !act) { faltou.push(`vestido.${s}`); continue; }
		add(where.vestido[s].spr, spr);
		add(where.vestido[s].act, act);
		arquivos.vestido[s] = where.vestido[s];
		original ||= uni(String(path).split('/').pop()).replace(/^[\ub0a8\uc5ec]_/, '');
	}
	if (!arquivos.vestido.m && !arquivos.vestido.f) throw new Error('Não achei os arquivos do desenho deste item no jogo.');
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
		desenho: { peca: 'cabeca', view, proprio: !!ItemEditLive.ownView(view), original },
		arquivos, faltou, gerado: new Date().toISOString(),
	};
	entries.unshift({ name: 'jogo.json', data: new TextEncoder().encode(JSON.stringify(manifesto, null, 2)) });
	return { blob: zip(entries), manifesto };
}

// ---------------------------------------------------------------- mandar
const busy = new Set();

async function post(path, body) {
	let r;
	try {
		r = await fetch(launcherUrl(path, 'ponte'), { method: 'POST', cache: 'no-store', body, headers: { 'content-type': 'text/plain' } });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para mandar ao Studio.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(r.status === 404 ? 'O launcher aberto é de uma versão que ainda não manda itens ao Studio: atualize o launcher.' : data.erro || `O launcher recusou (${r.status}).`);
	return data;
}
function arrived(name, done) {
	const extra = done.avisos?.length ? ` ${done.avisos.join(' ')}` : '';
	const open = () => post(`envios/${done.envio}/abrir`, '').catch(error => NotifyCenter.aviso({ icon: '⚠', title: 'Não abri o Sprite Studio', text: error.message, secs: 15 }));
	NotifyCenter.aviso({
		icon: '⇪', cls: 'rank', secs: 25, title: `${name} chegou ao Sprite Studio`, text: `Uma cópia do desenho foi para lá; o item do jogo não mudou.${extra}`,
		...(done.abrir ? { button: 'Abrir no Studio', action: open } : {}),
	});
}

/** Manda o item ao Sprite Studio. `ui.toast` (da janela aberta) repete o resultado no alto dela. */
export async function send(id, ui = {}) {
	id = Number(id);
	const why = reason(id), say = (text, kind) => ui.toast?.(text, kind);
	if (why) { say(why, 'warn'); if (!ui.toast) NotifyCenter.aviso({ icon: '⚠', title: 'Sprite Studio', text: why, secs: 12 }); return; }
	if (busy.has(id)) return;
	busy.add(id);
	const name = DB.getItemInfo(id).identifiedDisplayName || `#${id}`;
	say(`Mandando ${name} ao Sprite Studio…`, 'ok');
	if (!ui.toast) NotifyCenter.aviso({ icon: '⇪', title: `Mandando ${name} ao Sprite Studio…`, text: 'Montando o pacote com o desenho, o ícone e a arte.', secs: 6 });
	try {
		const { blob } = await build(id);
		const done = await post('envios', blob);
		say(`${name} chegou ao Sprite Studio.`, 'ok');
		arrived(name, done);
	} catch (error) {
		const text = String(error.message || error);
		say(text, 'bad');
		NotifyCenter.aviso({ icon: '⚠', title: `${name} não foi para o Sprite Studio`, text, secs: 20 });
	} finally {
		busy.delete(id);
	}
}

/** Entrada do menu de item (clique direito). */
export function menuEntry(id) {
	const why = reason(id);
	return { label: 'Mandar para o Sprite Studio', icon: '⇪', disabled: !!why, hint: why, action: () => send(id) };
}

export default { reason, build, send, menuEntry };
