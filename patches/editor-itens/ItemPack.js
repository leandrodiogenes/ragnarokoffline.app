/**
 * UI/Components/ItemEditor/ItemPack.js — "Baixar pacote…" do editor de itens (#932).
 *
 * Monta um .zip no próprio client com os arquivos do item como estão no jogo (bytes originais do servidor de arquivos
 * :3338; nada passa pelo launcher) e salva como download:
 *   desenho/   .spr e .act do desenho no personagem (chapéu: macho e fêmea; capa, escudo e arma: sua classe ou as 4ª classes)
 *   paleta/    a paleta de cada .spr (.pal de 256 cores, o formato dos editores de RO) e em PNG 16×16
 *   icone.bmp, icone.png, arte.bmp, arte.png, chao.spr, chao.act (sprite no chão), ilustracao.bmp (carta)
 *   info.txt   ID, nome, View, recursos, caminhos de origem e o que faltou
 * Arquivo que não existe fica de fora e o info.txt diz qual.
 */
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemVisual, { SEX_LOCK } from 'UI/Components/ItemVisual/ItemVisual.js';
import ItemImage from './ItemImage.js';

const FOURTH = [[4252, 'Dragon Knight'], [4253, 'Meister'], [4254, 'Shadow Cross'], [4255, 'Arch Mage'], [4256, 'Cardinal'], [4257, 'Windhawk'],
	[4258, 'Imperial Guard'], [4259, 'Biolo'], [4260, 'Abyss Chaser'], [4261, 'Elemental Master'], [4262, 'Inquisitor'], [4263, 'Troubadour'],
	[4264, 'Trouvere'], [4302, 'Sky Emperor'], [4303, 'Soul Ascetic'], [4304, 'Shinkiro'], [4305, 'Shiranui'], [4306, 'Night Watch'],
	[4307, 'Hyper Novice'], [4308, 'Spirit Handler']];
const SEX = [[1, 'macho'], [0, 'femea']];

// ---------------------------------------------------------------- zip (sem compressão)
const CRC = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();
function crc32(bytes) {
	let c = 0xffffffff;
	for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}
/** [{ name, data: Uint8Array }] → Blob .zip (nomes em UTF-8). */
export function zip(entries) {
	const enc = new TextEncoder();
	const parts = [], central = [];
	let offset = 0;
	const now = new Date();
	const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
	const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
	for (const { name, data } of entries) {
		const nm = enc.encode(name), crc = crc32(data);
		const head = new DataView(new ArrayBuffer(30));
		head.setUint32(0, 0x04034b50, true);
		head.setUint16(4, 20, true);
		head.setUint16(6, 0x0800, true);   // nome em UTF-8
		head.setUint16(10, time, true);
		head.setUint16(12, date, true);
		head.setUint32(14, crc, true);
		head.setUint32(18, data.length, true);
		head.setUint32(22, data.length, true);
		head.setUint16(26, nm.length, true);
		parts.push(new Uint8Array(head.buffer), nm, data);
		const cen = new DataView(new ArrayBuffer(46));
		cen.setUint32(0, 0x02014b50, true);
		cen.setUint16(4, 20, true);
		cen.setUint16(6, 20, true);
		cen.setUint16(8, 0x0800, true);
		cen.setUint16(12, time, true);
		cen.setUint16(14, date, true);
		cen.setUint32(16, crc, true);
		cen.setUint32(20, data.length, true);
		cen.setUint32(24, data.length, true);
		cen.setUint16(28, nm.length, true);
		cen.setUint32(42, offset, true);
		central.push(new Uint8Array(cen.buffer), nm);
		offset += 30 + nm.length + data.length;
	}
	const size = central.reduce((n, p) => n + p.length, 0);
	const end = new DataView(new ArrayBuffer(22));
	end.setUint32(0, 0x06054b50, true);
	end.setUint16(8, entries.length, true);
	end.setUint16(10, entries.length, true);
	end.setUint32(12, size, true);
	end.setUint32(16, offset, true);
	return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

// ---------------------------------------------------------------- paleta
/** Paleta de dentro de um .spr (1024 bytes no fim, versão 1.1 ou mais nova), ou null. */
export function paletteOf(spr) {
	if (!spr || spr.length < 1030 || spr[0] !== 0x53 || spr[1] !== 0x50) return null;
	const ver = spr[3] + spr[2] / 10;
	return ver >= 1.1 ? spr.slice(spr.length - 1024) : null;
}
async function palettePng(pal) {
	const c = document.createElement('canvas');
	c.width = c.height = 16;
	const ctx = c.getContext('2d');
	const img = ctx.createImageData(16, 16);
	for (let i = 0; i < 256; i++) img.data.set([pal[i * 4], pal[i * 4 + 1], pal[i * 4 + 2], 255], i * 4);
	ctx.putImageData(img, 0, 0);
	return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
}
async function bmpToPng(bytes, magenta) {
	try {
		const img = await ItemImage.loadImage(bytes);
		const c = ItemImage.fit(img, { w: img.naturalWidth, h: img.naturalHeight }, { magenta, smooth: false });
		return new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
	} catch {
		return null;
	}
}

const euckr = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
const uni = s => (euckr && [...String(s)].every(c => c.charCodeAt(0) < 256) ? euckr.decode(Uint8Array.from(String(s), c => c.charCodeAt(0))) : String(s));
const base = path => uni(String(path).split('/').pop());

/** Caminhos (sem extensão) do desenho no personagem: [{ path, label }]. */
function drawPaths(id, look, classes) {
	const out = [];
	if (!look?.part) return out;
	if (look.part.startsWith('accessory')) {
		for (const [sex, s] of SEX) {
			const p = look.view && DB.getHatPath(look.view, sex);
			if (p) out.push({ path: p, dir: `desenho/${s}` });
		}
		return out;
	}
	for (const [job, jn] of classes) {
		for (const [sex, s] of SEX) {
			if (job in SEX_LOCK && SEX_LOCK[job] !== sex) continue;   // classe de um sexo só (Trouvere, Oboro...)
			let p = null;
			try {
				if (look.part === 'robe') p = look.view && DB.getRobePath(look.view, job, sex);
				else if (look.part === 'shield') p = DB.getShieldPath(id, job, sex);
				else if (look.part === 'weapon') p = DB.getWeaponPath(DB.getWeaponViewID(id) || id, job, sex);   // o visual do item, como no mapa (#1361)
			} catch { p = null; }
			if (p) out.push({ path: p, dir: `desenho/${jn}/${s}` });
		}
	}
	return out;
}

/** Diálogo "Baixar pacote" do item `id`. `ui` = { dialog, closeDialog, toast } da janela. */
export function open(win, id, ui) {
	if (!id) return;
	const look = ItemVisual.lookOf(id);
	const it = DB.getItemInfo(id);
	const perClass = look && ['robe', 'shield', 'weapon'].includes(look.part);
	const card = !!it.illustResourcesName;
	const box = ui.dialog(`<h3>Baixar o pacote de ${esc(it.identifiedDisplayName || `#${id}`)} (#${id})</h3>
		<div class="pack">
			<label class="ui-check"><input type="checkbox" data-k="draw" ${look?.part ? 'checked' : 'disabled'}><i></i>Desenho no personagem (.spr e .act, como estão no jogo)</label>
			<label class="ui-check"><input type="checkbox" data-k="pal" ${look?.part ? 'checked' : 'disabled'}><i></i>Paleta (.pal de 256 cores e PNG 16×16)</label>
			<label class="ui-check" title="Todas as animações, fundo transparente: uma só com o item e outra com o personagem vestido (classe e sexo do seu personagem; com 4ª classes, uma por classe)"><input type="checkbox" data-k="sheet" ${look?.part ? 'checked' : 'disabled'}><i></i>Folhas de sprites em PNG (só o item e com o personagem)</label>
			<label class="ui-check"><input type="checkbox" data-k="img" checked><i></i>Ícone e arte (.bmp do jogo e cópia em .png)</label>
			<label class="ui-check"><input type="checkbox" data-k="drop" checked><i></i>Sprite no chão</label>
			<label class="ui-check"><input type="checkbox" data-k="card" ${card ? 'checked' : 'disabled'}><i></i>Ilustração da carta</label>
			${perClass ? `<div class="row"><span>Classes</span><span class="ui-seg pk-cls"><button class="on" data-v="mine">A sua</button><button data-v="fourth">4ª classes</button><button data-v="all" title="Todas as classes do jogo (demora mais)">Todas</button></span></div>` : ''}
		</div>
		<div class="acts"><span class="hint pk-st">&nbsp;</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button><button class="ui-btn pri pk-go">Baixar .zip</button></div>`, 'sm');
	let cls = 'mine';
	box.addEventListener('click', async e => {
		if (e.target.closest('[data-a="no"]')) { ui.closeDialog(); return; }
		const seg = e.target.closest('.pk-cls button');
		if (seg) {
			cls = seg.dataset.v;
			box.querySelectorAll('.pk-cls button').forEach(b => b.classList.toggle('on', b === seg));
			return;
		}
		if (!e.target.closest('.pk-go')) return;
		const go = box.querySelector('.pk-go');
		go.disabled = true;
		const want = k => box.querySelector(`[data-k="${k}"]`)?.checked;
		const st = t => (box.querySelector('.pk-st').textContent = t);
		try {
			const blob = await build(id, look, { draw: want('draw'), pal: want('pal'), sheet: want('sheet'), img: want('img'), drop: want('drop'), card: want('card'), cls }, st);
			const a = document.createElement('a');
			a.href = URL.createObjectURL(blob);
			a.download = `item_${id}.zip`;
			document.body.append(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(a.href), 30000);
			ui.closeDialog();
			ui.toast(`Pacote de #${id} baixado (item_${id}.zip).`, 'ok');
		} catch (error) {
			go.disabled = false;
			st(error.message || String(error));
			ui.toast(error.message || String(error), 'bad');
		}
	});
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function build(id, look, want, status) {
	const it = DB.getItemInfo(id);
	const entries = [], missing = [], sources = [];
	const fromOf = {};   // arquivo do .zip → caminho no jogo (info.json)
	const add = (name, data, from) => { entries.push({ name, data }); if (from) { sources.push(`${name} <- ${uni(from)}`); fromOf[name] = uni(from); } };
	const res = it.identifiedResourceName || '';
	if (want.img && res) {
		status('ícone e arte…');
		for (const [kind, name, magenta] of [['item', 'icone', true], ['collection', 'arte', false]]) {
			const path = `${DB.INTERFACE_PATH}${kind}/${res}.bmp`;
			const bytes = await ItemImage.fetchBytes(path);
			if (!bytes) { missing.push(`${name}.bmp (${uni(path)})`); continue; }
			add(`${name}.bmp`, bytes, path);
			const png = await bmpToPng(bytes, magenta);
			if (png) add(`${name}.png`, png);
		}
	}
	if (want.drop && res) {
		status('sprite no chão…');
		const dir = DB.getItemPath(id, true).replace(/[^/]+$/, '');
		for (const ext of ['spr', 'act']) {
			const bytes = await ItemImage.fetchBytes(`${dir}${res}.${ext}`);
			if (bytes) add(`chao.${ext}`, bytes, `${dir}${res}.${ext}`);
			else missing.push(`chao.${ext}`);
		}
	}
	if (want.card && it.illustResourcesName) {
		const path = `${DB.INTERFACE_PATH}cardbmp/${it.illustResourcesName}.bmp`;
		const bytes = await ItemImage.fetchBytes(path);
		if (bytes) add('ilustracao.bmp', bytes, path);
		else missing.push('ilustracao.bmp');
	}
	if ((want.draw || want.pal) && look?.part) {
		const mine = Number(Session.Entity?.job) || 0;
		const safe = n => String(n).replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'classe';
		const classes = want.cls === 'all' ? ItemVisual.allJobs().map(([n, j]) => [j, safe(n)]) : want.cls === 'fourth' ? FOURTH : [[mine, `classe_${mine}`]];
		const paths = drawPaths(id, look, classes);
		let k = 0;
		for (const { path, dir } of paths) {
			status(`desenho ${++k}/${paths.length}…`);
			const spr = await ItemImage.fetchBytes(`${path}.spr`);
			const act = await ItemImage.fetchBytes(`${path}.act`);
			const name = base(path);
			if (!spr) { missing.push(`${dir}/${name}.spr`); continue; }
			if (want.draw) {
				add(`${dir}/${name}.spr`, spr, `${path}.spr`);
				if (act) add(`${dir}/${name}.act`, act, `${path}.act`);
				else missing.push(`${dir}/${name}.act`);
			}
			const pal = want.pal ? paletteOf(spr) : null;
			if (pal) {
				const pdir = dir.replace(/^desenho/, 'paleta');
				add(`${pdir}/${name}.pal`, pal);
				add(`${pdir}/${name}.png`, await palettePng(pal));
			}
		}
		if (!paths.length) missing.push('desenho: o item não tem View/desenho no client');
	}
	// folhas de sprites em PNG (#980): fora da tela, pelo mesmo desenho do "Ver no personagem"; com "Todas", só a sua classe
	// (uma folha por classe do jogo seria lenta e enorme)
	if (want.sheet && look?.part) {
		const mine = Number(Session.Entity?.job) || 0, sex = Number(Session.Entity?.sex) || 0;
		const safe = n => String(n).replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '_') || 'classe';
		const mineName = safe(ItemVisual.allJobs().find(j => j[1] === mine)?.[0] || `classe_${mine}`);
		const list = want.cls === 'fourth' ? FOURTH.map(([j, n]) => [j, safe(n)]) : [[mine, mineName]];
		let k = 0;
		for (const [job, name] of list) {
			for (const only of [true, false]) {
				status(`folha de sprites ${++k}/${list.length * 2}…`);
				const png = await ItemVisual.sheetPng(id, { job, sex, only }).catch(() => null);
				const file = `folha/${name}_${(job in SEX_LOCK ? SEX_LOCK[job] : sex) ? 'masc' : 'fem'}_${only ? 'so-item' : 'com-personagem'}.png`;
				if (png) add(file, png);
				else missing.push(file);
			}
		}
	}
	const info = [
		`Item #${id}: ${it.identifiedDisplayName || ''}`,
		`Tipo: ${ItemMeta.typeText(id) || '?'}`,
		`Visual: ${look?.part ? `${look.txt} · View ${look.view || 0}` : 'não aparece no personagem'}`,
		`Recurso (ícone, arte e chão): ${uni(res) || '(nenhum)'}`,
		it.illustResourcesName ? `Ilustração: ${uni(it.illustResourcesName)}` : '',
		`Gerado em ${new Date().toLocaleString('pt-BR')} pelo editor de itens do jogo.`,
		'',
		'De onde veio cada arquivo:',
		...sources,
		'',
		missing.length ? 'Faltou (não existe no jogo):' : 'Nada faltou.',
		...missing,
		'',
		'Descrição:',
		String(it.identifiedDescriptionName || ''),
	].filter(l => l !== undefined).join('\r\n');
	add('info.txt', new TextEncoder().encode(info));
	// o mesmo em JSON, para script ou ferramenta ler sem interpretar texto
	const json = {
		id,
		nome: it.identifiedDisplayName || '',
		tipo: ItemMeta.typeText(id) || '',
		visual: look?.part ? { parte: look.part, onde: look.txt, view: look.view || 0 } : null,
		recurso: uni(res) || '',
		ilustracao: it.illustResourcesName ? uni(it.illustResourcesName) : '',
		classNum: it.ClassNum ?? null,
		slots: Number(it.slotCount) || 0,
		descricao: String(it.identifiedDescriptionName || ''),
		arquivos: entries.filter(e => e.name !== 'info.txt').map(e => ({ nome: e.name, bytes: e.data.length, origem: fromOf[e.name] || null })),
		faltou: missing,
		opcoes: { ...want },
		gerado: new Date().toISOString(),
	};
	add('info.json', new TextEncoder().encode(JSON.stringify(json, null, 2)));
	status('montando o .zip…');
	return zip(entries);
}

export default { open, zip, paletteOf };
