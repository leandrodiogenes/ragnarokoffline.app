/**
 * UI/Components/ItemEditor/ItemUpload.js — manda as imagens do item ao launcher (POST /v1/itens/recurso, porta 3340, só deste PC).
 * Quem usa: o Salvar da janela (#930) e a ponte de rascunhos (#1084).
 *
 *   await ItemUpload.pics(id, { icon, art, ground, originais })   → recurso; icon e art = canvas; sem art, o ícone num fundo branco;
 *                                                                   ground = { spr, act }, sem ele o sprite no chão sai do ícone
 *   await ItemUpload.card(id, canvas, originais)                  → recurso da ilustração da carta
 *   cardCanvas(img), whiteArt(icon), groundAct(), launcherUrl('recurso')
 */
import DB from 'DB/DBManager.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';

export const PORT = 3340;
export const launcherUrl = (path, area = 'itens') => `http://${globalThis.location.hostname}:${PORT}/v1/${area}/${path}`;

async function post(body) {
	let r;
	try {
		r = await fetch(launcherUrl('recurso'), { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar imagens.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data.recurso;
}

export async function pics(id, { icon, art, ground, originais }) {
	const act = ground?.act || await groundAct();
	const arquivos = {
		icone: ItemImage.b64(ItemImage.bmp24(icon, [255, 0, 255])),
		arte: ItemImage.b64(ItemImage.bmp24(art || whiteArt(icon), [255, 255, 255])),
	};
	if (act) {
		arquivos.spr = ItemImage.b64(ground?.spr || ItemImage.sprFromIcon(icon));
		arquivos.act = ItemImage.b64(act);
	}
	return post({ id, arquivos, originais: originais || [] });
}
export const card = (id, canvas, originais = []) => post({ id, arquivos: { carta: ItemImage.b64(ItemImage.bmp24(canvas, [255, 255, 255])) }, originais });

/** Ilustração da carta (#992): BMP em fundo branco, no tamanho dela (até 300×400; maior é reduzida sem esticar). */
export function cardCanvas(img) {
	const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
	const k = Math.min(1, 300 / sw, 400 / sh);
	return ItemImage.fit(img, { w: Math.max(1, Math.round(sw * k)), h: Math.max(1, Math.round(sh * k)) });
}
export function whiteArt(icon) {
	const c = document.createElement('canvas');
	c.width = ItemImage.ART.w;
	c.height = ItemImage.ART.h;
	const x = c.getContext('2d');
	x.imageSmoothingEnabled = false;
	if (icon) x.drawImage(icon, (c.width - 48) / 2, (c.height - 48) / 2, 48, 48);
	return c;
}
let actCache = null;
/** O .act do sprite no chão: o de um item comum (todos os itens de chão usam a mesma animação de um quadro). */
export async function groundAct() {
	if (actCache) return actCache;
	for (const id of [501, 502, 909]) {
		const res = ItemEditLive.original(id).res;
		const bytes = res && (await ItemImage.fetchBytes(`${DB.getItemPath(id, true).replace(/[^/]+$/, '')}${res}.act`));
		if (bytes && bytes[0] === 0x41 && bytes[1] === 0x43) return (actCache = bytes);
	}
	return null;
}

export default { pics, card, cardCanvas, whiteArt, groundAct, launcherUrl };
