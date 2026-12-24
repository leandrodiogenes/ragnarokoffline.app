/**
 * UI/Components/ItemEditor/PonteRascunho.js — ponte de rascunhos (#1084): outro programa manda um item pronto ao launcher e este client
 * cria o rascunho. Contrato para quem manda: ro-source/docs/editor-itens/PONTE.md. Launcher: launcher/ponte.py (/v1/ponte/*).
 *
 * - Só no PC do launcher (127.0.0.1 ou localhost) e só com personagem GM 99 no mapa; os outros apenas dizem que o jogo está aberto.
 * - Só cria RASCUNHO, pelos comandos do editor (`novo`, `rasc`): entrar no jogo continua sendo o Criar item…, à mão.
 * - Não abre janela: avisa pelo NotifyCenter, com um botão para abrir o rascunho.
 * - O rascunho nasce com o AegisName `ponte_<pedido>` e só o perde no `rasc` que grava tudo de uma vez. Marcado = ficou pela metade:
 *   é apagado antes de criar outro, então queda no meio não deixa dois.
 * - Outro tipo de rascunho (monstro, #1090) se registra aqui; quem cria é a janela dele. O launcher só entrega os tipos registrados:
 *     Ponte.register('monstro', { create(pedido, passo, zip, pronto) → { rascunho, avisos, desenho }, open(id), next: 'o que falta fazer' })
 *   `create` joga `No` (recusa, com motivo) ou `Later` (tentar de novo depois).
 */
import Session from 'Engine/SessionStorage.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
import EnviarSprite from './EnviarSprite.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import ItemUpload, { launcherUrl } from './ItemUpload.js';

const ME = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');   // esta página
const RENEW = 15000;   // sinal de vida durante a criação (o launcher espera 120 s)
const HEAD = 0x100 | 0x200 | 0x1 | 0x400 | 0x800 | 0x1000, ROBE = 0x4 | 0x2000;
const PLACE = { costume: 0x400 };   // posição do modelo de cada tipo que pode ter desenho, quando o pedido não diz (make_item no itemedit.cpp)
const MARK = /^ponte_[0-9a-f]{16}$/;
const wait = ms => new Promise(r => setTimeout(r, ms));
const local = () => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(globalThis.location.hostname);
const ready = () => !!Session.Playing && !!Session.Entity && ItemEditLive.isGM();
const kinds = new Map();
export const register = (tipo, handler) => { kinds.set(tipo, handler); };
const ITEM = { create: (...args) => create(...args), open: id => globalThis.__itemEditor?.open(id, 'visual'), next: 'Só entra no jogo em Criar item…' };
const call = async line => JSON.parse(await ItemEditLive.call(line, 20000));

/** Não é culpa do pedido (servidor caiu, personagem saiu): volta para a fila e tenta depois. */
export class Later extends Error {}
export class No extends Error {
	constructor(text, code, draft) { super(text); this.code = code; this.draft = draft; }
}

async function api(path, body) {
	const r = await fetch(launcherUrl(path, 'ponte'), { cache: 'no-store', ...(body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } } : {}) })
		.catch(() => { throw new Later('O launcher parou de responder.'); });
	if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).erro || `Launcher recusou (${r.status}).`), { status: r.status });
	return r;
}
const tell = (id, body) => api(`pedidos/${id}/resultado`, { cliente: ME, ...body });
/** O resultado não pode se perder: o launcher reabrindo não pode fazer o pedido rodar de novo. */
async function finish(id, body) {
	for (let i = 0; ; i++) {
		try { await tell(id, body); return; } catch (error) {
			if (error.status || i >= 5) { console.warn('[ponte] resultado:', error.message); return; }
			await wait(2000 * (i + 1));
		}
	}
}

// ---------------------------------------------------------------- o pacote
const CARD = /(^|[\\/])cardbmp[\\/][^\\/]+\.(bmp|png)$/i;
/** O que o pacote traz: { set: desenho pronto ou null, pics, card, notes }. Recusa com o motivo. */
async function readPack(blob, order) {
	const files = await Intake.unzip(blob, 'O pacote'), notes = [], list = Intake.group(files);
	if (list.length > 1) throw new No(`O pacote tem ${list.length} desenhos (${list.slice(0, 4).map(d => d.name || 'sem nome').join(', ')}…). Envie um por pedido.`, 'desenho');
	const loc = order.dados.l ?? PLACE[order.tipo] ?? 0, kind = loc & ROBE ? 'r' : loc & HEAD ? 'h' : '';
	let d = list[0], set = null;
	if (d && !kind) {
		notes.push('O desenho do pacote ficou de fora: desenho próprio só vale para item de cabeça ou de capa.');
	} else if (d) {
		if (d.kind === 'r' && (kind !== 'r' || loc & HEAD)) throw new No('O desenho é de capa (um por classe), e a posição do item não é só Capa. Em dados.l, use 8192 (visual) ou 4 (equipamento).', 'desenho');
		const r = await EnviarSprite.prepare(d, kind);
		if (r.errors.length) throw new No(`O desenho não serve: ${r.errors.join(' ')}`, 'desenho');
		set = r.set;
		notes.push(...r.warns);
	}
	if (!d) {   // sem desenho vestido: ícone, arte e chão direto das pastas
		d = { loose: [] };
		const floor = {};
		for (const f of files) {
			const c = Intake.classify(f.path);
			if (c.role === 'icon' || c.role === 'art') d[c.role] ||= f;
			else if (c.role === 'ground') floor[c.ext] ||= f;
			else if (c.role === 'img') d.loose.push(f);
		}
		if (floor.spr && floor.act) d.ground = floor;
	}
	const pics = await EnviarSprite.readPics(d), cardFile = files.find(f => CARD.test(f.path));
	if (pics && !pics.icon) notes.push('O pacote veio sem ícone: o rascunho ficou sem as imagens. Escolha um ícone na aba Visual.');
	let card = null;
	if (cardFile) {
		try { card = { canvas: ItemUpload.cardCanvas(await ItemImage.loadImage(await cardFile.read())), file: cardFile }; } catch { notes.push('Não consegui ler a ilustração da carta.'); }
	}
	return { set, pics: pics?.icon ? pics : null, card, notes };
}

// ---------------------------------------------------------------- criar
/** Rascunhos e criados: { id, st, aegis, name, icon }. Falhou = o servidor do jogo não está respondendo. */
async function drafts() {
	try {
		return ((await call('novos')).d || []).map(([id, st, , , aegis, n, i]) => ({ id, st, aegis, name: ItemEditLive.unpack(n || ''), icon: ItemEditLive.unpack(i || '') }));
	} catch (error) {
		throw new Later(error.message);
	}
}
/** O rascunho anterior desta chave ainda é o mesmo? O servidor pode dar o número de um descartado a outro: confere nome, ícone ou desenho. */
async function same(row, was) {
	if (row.name === was.nome || (was.icone && row.icon === was.icone)) return true;
	if (!was.desenho) return false;
	try { return (await call(`get ${row.id}`)).vw?.[2] === was.desenho; } catch { return false; }
}

async function create(order, step) {
	const rows = await drafts(), was = order.anterior;
	// pedido que voltou para a fila: o rascunho sem a marca já estava completo, só faltou dizer
	const done = order.rascunho && rows.find(x => x.id === order.rascunho && x.st === 0 && !MARK.test(x.aegis) && x.name === order.nome);
	if (done) return { rascunho: done.id, avisos: [], icone: done.icon };
	for (const x of rows) if (x.st === 0 && MARK.test(x.aegis)) { await call(`rascdel ${x.id}`); ItemEditLive.forget(x.id); }
	const old = was && rows.find(x => x.id === was.rascunho && x.st !== 3);
	const again = old && await same(old, was);
	if (again && old.st === 0) throw new No(`Este item já tem um rascunho aberto: #${old.id} (${old.name}). Descarte o antigo para criar de novo.`, 'repetido', old.id);

	await step('Conferindo o pacote');
	const pack = await readPack(await (await api(`pedidos/${order.id}/zip`)).blob(), order);
	if (again) pack.notes.push(`Este item já tinha sido criado antes, como #${old.id}.`);

	await step('Criando o rascunho');
	const mark = `ponte_${order.id}`, text = ItemEditLive.pack, x = ItemEditLive.dataText(order.dados);
	let id;
	try {
		id = (await call([`novo ${order.tipo} 0 ae=${mark} n=${text(order.nome)}`, order.descricao && `d=${text(order.descricao)}`, x && `x=${x}`].filter(Boolean).join(' '))).id;
	} catch (error) {   // recusou, ou a resposta se perdeu com o rascunho já criado (a próxima tentativa apaga o marcado)?
		if ((await drafts()).some(y => y.aegis === mark)) throw new Later(error.message);
		throw error;
	}
	try {
		await step('Gravando as imagens', id);
		const list = [];
		let icone = '', desenho = '';
		if (pack.pics) list.push(`i=${text(icone = await ItemUpload.pics(id, pack.pics))}`);
		if (pack.card) list.push(`a=${text(await ItemUpload.card(id, pack.card.canvas, [{ nome: `ilustracao-${pack.card.file.path.split(/[\\/]/).pop()}`, dados: ItemImage.b64(await pack.card.file.read()) }]))}`);
		if (pack.set) {
			await step('Gravando o desenho', id);
			desenho = await EnviarSprite.upload(id, pack.set, launcherUrl('sprite'));
			list.push(`sp=${pack.set.kind}.${desenho}.0.a`);
		}
		const ficha = await call(`rasc ${id} ae= ${list.join(' ')}`.trim());   // tudo de uma vez: daqui em diante está completo
		ItemEditLive.applyFicha(ficha);
		return { rascunho: id, avisos: pack.notes, icone, desenho };
	} catch (error) {
		try { await call(`rascdel ${id}`); ItemEditLive.forget(id); } catch (e) { throw new Later(`${error.message} (e não consegui apagar o rascunho #${id}: ${e.message})`); }
		throw error;
	}
}

// ---------------------------------------------------------------- aviso na tela
const CSS = `.pr-box{display:flex;align-items:center;gap:14px}
.pr-box button{flex:none;padding:5px 12px;border:1px solid var(--ui-line-2);border-radius:7px;background:var(--ui-ac);color:var(--ui-on-ac);font:bold var(--ui-fs) var(--ui-font);cursor:pointer}`;
function show(title, text, draft, cls, open) {
	NotifyCenter.addStyle(CSS);
	const box = document.createElement('div'), words = document.createElement('div');
	box.className = 'pr-box';
	for (const [tag, t] of [['b', title], ['small', text]]) words.append(Object.assign(document.createElement(tag), { textContent: t }));
	box.append(words);
	if (draft) {
		const b = Object.assign(document.createElement('button'), { textContent: 'Abrir rascunho' });
		b.addEventListener('click', () => open(draft));   // o clique segue e fecha o aviso
		box.append(b);
	}
	NotifyCenter.aviso({ icon: draft ? '✎' : '⚠', body: box, cls, secs: draft ? 25 : 15 });
}

async function serve(order) {
	const kind = kinds.get(order.tipo) || ITEM;
	let passo = '', draft = 0;
	try { await tell(order.id, { estado: 'criando' }); } catch { await wait(1000); return; }   // outro client pegou, ou foi cancelado
	const beat = setInterval(() => tell(order.id, { estado: 'criando', passo, rascunho: draft }).catch(() => {}), RENEW);
	const step = (text, id = 0) => { passo = text; draft = id; return tell(order.id, { estado: 'criando', passo, rascunho: draft }); };
	try {
		const r = await kind.create(order, step, async () => (await api(`pedidos/${order.id}/zip`)).blob(), ready);
		clearInterval(beat);
		await finish(order.id, { estado: 'pronto', ...r });
		show(`Rascunho criado: ${order.nome}`, `#${r.rascunho}, enviado por ${order.origem}. ${r.avisos.length ? `${r.avisos.length} aviso(s): ${r.avisos[0]}` : kind.next}`, r.rascunho, 'rank', kind.open);
	} catch (error) {
		clearInterval(beat);
		console.warn('[ponte]', error);
		if (error instanceof Later || !ready()) {
			await finish(order.id, { estado: 'na_fila', motivo: String(error.message).slice(0, 280) });
			return;
		}
		const text = String(error.message || error).slice(0, 480);
		await finish(order.id, { estado: 'recusado', motivo: text, codigo: error.code || 'falha', rascunho: error.draft || 0 });
		show(error.code === 'repetido' ? `${order.nome} já tem rascunho` : `Não criei o rascunho de ${order.nome}`, text, error.draft, error.code === 'repetido' ? 'fav' : '', kind.open);
	}
}

let on = false;
/** Começa a esperar pedidos (uma vez por página). Sem o launcher, ou com um antigo, tenta de novo de tempos em tempos, em silêncio. */
export async function start() {
	if (on || !local()) return;
	on = true;
	for (;;) {
		const gm = ready();
		try {
			const quit = new AbortController(), look = setInterval(() => { if (ready() !== gm) quit.abort(); }, 1000);   // virou (ou deixou de ser) GM: pergunta de novo
			let order;
			try {
				order = (await (await fetch(launcherUrl(`espera?cliente=${ME}&gm=${gm ? 1 : 0}&tipos=${[...kinds.keys()].join(',')}`, 'ponte'), { cache: 'no-store', signal: quit.signal }).then(r => { if (!r.ok) throw new Error(r.status); return r; })).json()).pedido;
			} finally { clearInterval(look); }
			if (order && ready()) await serve(order);
			else if (order) await wait(1000);
		} catch (error) {
			if (error.name !== 'AbortError') await wait(30000);
		}
	}
}

export default { start, register };
