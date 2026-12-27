/**
 * NpcPacote — NPC que vem de fora ou vai para fora num .zip (#1215, #1232). O mesmo pacote serve para os dois caminhos:
 * - ponte (outro programa manda ao launcher; contrato em ro-source/docs/editor-itens/PONTE.md → "NPC"): o desenho entra em "Os meus" e um aviso
 *   abre o NPC novo com ele. Nada aparece no mapa antes de Salvar.
 * - Com `alvo` no pedido (#1358, PONTE-STUDIO-TIPOS.md), o desenho volta para o NPC que foi ao Studio: nada é gravado; ele espera o Salvar do GM na
 *   aba Aparência (`__npcEditor.offer`). putSprite(spr, act, nome) grava e devolve { id, file, old }: a janela chama ao salvar.
 * - save(npc, falar) baixa o NPC escolhido;  open(arquivo, call) -> npc pronto para virar rascunho no editor.
 *   received(id)      // o que veio pela ponte com o desenho `id`: { name, art, text } ou null
 * Dentro do .zip: pedido.json (v, origem, chave, tipo "npc", nome e, se for um NPC pronto, `npc` = o texto dele, npcedit.hpp), um .spr e um .act,
 * e uma imagem opcional (.png ou .bmp), que é a arte de canto.
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
import Ponte, { Later, No } from 'UI/Components/ItemEditor/PonteRascunho.js';
import { zip } from 'UI/Components/ItemEditor/ItemPack.js';
import { mobOfBytes } from 'UI/Components/BestiarioWindow/MobSprite.js';
import * as Arte from './NpcArte.js';
import NpcLive from './NpcLive.js';
import { moves, store } from './NpcSprite.js';
import { read, write } from './NpcTexto.js';

const KEY = 'NpcEditor.recebidos', IMAGE = /\.(png|bmp)$/i;
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
export const received = id => load()[id] || null;
function keep(id, data) { const all = { ...load(), [id]: data }, keys = Object.keys(all); for (const k of keys.slice(0, -100)) delete all[k]; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sem espaço: o desenho continua em Os meus */ } }

let ask = null;
export function setTransport(fn) { ask = fn; }
async function call(line) {
	const text = String(await ask('npcedui', line, 20000)), at = text.indexOf('|');
	if (text.slice(0, at) !== 'ok') throw new Error(text.slice(at + 1) || 'Resposta inesperada do servidor.');
	return JSON.parse(text.slice(at + 1));
}

/** { spr, act, art } de um pacote; sem par, spr e act vêm nulos. */
async function readFiles(files, name) {
	const pairs = Intake.pairs(files), p = pairs[0], images = files.filter(f => IMAGE.test(f.path));
	if (pairs.length > 1) throw new No(`O pacote tem ${pairs.length} desenhos. Envie um por vez.`, 'desenho');
	if (p && (!p.spr || !p.act)) throw new No(`Falta o .${p.spr ? 'act' : 'spr'}: o desenho precisa dos dois.`, 'desenho');
	const out = { spr: null, act: null, art: '', notes: [] };
	if (p) {
		out.spr = await p.spr.read();
		out.act = await p.act.read();
		const r = SpriteFile.inspect(out.spr, out.act, { actions: ['Parado'], anchors: false });
		if (r.errors.length) throw new No(`O desenho não serve: ${r.errors.join(' ')}`, 'desenho');
		out.notes.push(...r.warns);
	}
	if (images.length) {
		try {
			out.art = await Arte.storeFile(new Blob([await images[0].read()]));
			Arte.setNames((await call(`arte ${out.art} ${encodeURIComponent(name.slice(0, 40))}`)).a);
		} catch (error) { out.notes.push(`A arte de canto ficou de fora: ${error.message}`); }
	}
	return out;
}
/** Põe o desenho em "Os meus" e devolve o número. O mesmo arquivo de novo devolve o que já existe. */
export async function putSprite(spr, act, name) {
	const file = await store(spr, act), have = NpcLive.list().find(s => s.file === file);
	if (have) return { id: have.id, file, old: true };
	const got = await call(`desenho 0 ${file} ${encodeURIComponent(name.slice(0, 40))} ${moves(mobOfBytes(spr, act)).walks ? 1 : 0}`);
	NpcLive.set(got.d);
	return { id: got.id, file, old: false };
}

// ---------------------------------------------------------------- ponte
/** Pedido com `alvo`: o desenho volta para o NPC de onde saiu. */
async function swap(order, step, getZip) {
	const id = Number(order.alvo);
	await step('Conferindo o pacote', id);
	let rows;
	try { rows = (await call('lista')).rows; } catch (error) { throw new Later(error.message); }
	if (!rows.some(r => r[0] === id)) throw new No(`O NPC #${id} não existe mais no jogo. Mande como NPC novo para o desenho entrar em Os meus.`, 'alvo');
	const files = await Intake.unzip(await getZip(), 'O pacote'), images = files.some(f => IMAGE.test(f.path));
	const pack = await readFiles(files.filter(f => !IMAGE.test(f.path)), order.nome);   // a arte de canto não muda por aqui
	if (!pack.spr) throw new No('O pacote não tem .spr nem .act.', 'desenho');
	if (images) pack.notes.push('A arte de canto do pacote ficou de fora: aqui só o desenho é trocado.');
	if (!globalThis.__npcEditor?.offer) throw new Later('O Editor de NPCs ainda não carregou.');
	globalThis.__npcEditor.offer(id, { spr: pack.spr, act: pack.act, name: order.nome.slice(0, 40), walks: moves(mobOfBytes(pack.spr, pack.act)).walks });
	return {
		rascunho: id, aplicado: false, avisos: [...pack.notes, 'O desenho novo está na aba Aparência do Editor de NPCs: só vale no jogo depois do Salvar.'],
		titulo: `Desenho novo para ${order.nome}`, texto: `Enviado por ${order.origem}. Nada mudou ainda: confira a prévia e salve.`, botao: 'Ver e salvar', abrir: () => globalThis.__npcEditor?.look(id),
	};
}
async function create(order, step, getZip, ready) {
	if (order.alvo) return swap(order, step, getZip);
	await step('Conferindo o pacote');
	let list;
	try { list = (await call('desenhos')).d; } catch (error) { throw new Later(error.message); }
	NpcLive.set(list);
	const pack = await readFiles(await Intake.unzip(await getZip(), 'O pacote'), order.nome);
	if (!pack.spr) throw new No('O pacote não tem .spr nem .act.', 'desenho');
	await step('Gravando o desenho');
	let r;
	try { r = await putSprite(pack.spr, pack.act, order.nome); } catch (error) { if (!ready()) throw new Later(error.message); throw error; }
	if (r.old) pack.notes.push('Este desenho já estava em Os meus: não criei outro.');
	keep(r.id, { name: order.nome, art: pack.art, text: order.npc || '' });
	return { rascunho: r.id, avisos: pack.notes, desenho: r.file };
}
Ponte.register('npc', { create, swaps: true, open: id => globalThis.__npcEditor?.received(id), next: 'O desenho está em Os meus. O NPC só aparece no jogo depois de Salvar.' });

// ---------------------------------------------------------------- baixar e abrir um .zip
const bytes = path => new Promise(resolve => { try { Client.getRawFile(path, data => resolve(data ? new Uint8Array(data) : null), () => resolve(null)); } catch { resolve(null); } });
export async function save(n) {
	const entries = [], own = n.look ? null : NpcLive.get(n.sprite), wait = n.look ? null : NpcLive.held(n.sprite), body = n.look ? '' : DB.getBodyPath(n.sprite, 0);
	if (own) {   // só o desenho próprio vai junto: o do jogo todo client tem
		const [spr, act] = [await bytes(`${body}.spr`), await bytes(`${body}.act`)];
		if (!spr || !act) throw new Error('Não consegui ler o desenho dele.');
		entries.push({ name: 'desenho/npc.spr', data: spr }, { name: 'desenho/npc.act', data: act });
	}
	if (wait) entries.push({ name: 'desenho/npc.spr', data: wait.spr }, { name: 'desenho/npc.act', data: wait.act });   // do Studio, ainda não salvo
	if (n.art && Arte.isMine(n.art.file)) { const data = await bytes(`${DB.INTERFACE_PATH}illust/${n.art.file}`); if (data) entries.push({ name: 'arte.png', data }); }
	const order = { v: 1, origem: 'editor-de-npcs', chave: `npc:${n.name.trim() || 'sem-nome'}`, tipo: 'npc', nome: n.name.trim() || 'NPC', npc: write({ ...n, places: [] }) };
	entries.unshift({ name: 'pedido.json', data: new TextEncoder().encode(JSON.stringify(order, null, 2)) });
	const a = document.createElement('a');
	a.href = URL.createObjectURL(zip(entries));
	a.download = `npc_${(n.name.trim() || 'sem-nome').normalize('NFD').replace(/[^\w-]+/g, '_')}.zip`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 60000);
	return a.download;
}
/** NPC de um .zip baixado: o desenho e a arte entram, e o cadastro volta com o número novo. O lugar é o de quem abre. */
export async function open(file) {
	const files = await Intake.unzip(file, file.name, /\.json$/i), json = files.find(f => /(^|\/)pedido\.json$/i.test(f.path));
	let order = {};
	if (json) try { order = JSON.parse(new TextDecoder().decode(await json.read())); } catch { throw new Error('O pedido.json do pacote está estragado.'); }
	if (order.tipo && order.tipo !== 'npc') throw new Error('Este pacote não é de NPC.');
	const name = String(order.nome || file.name.replace(/\.zip$/i, '')), pack = await readFiles(files.filter(f => f !== json), name);
	if (!pack.spr && !order.npc) throw new Error('Não achei um NPC nem um desenho nesse pacote.');
	return build({ name, art: pack.art, text: String(order.npc || '') }, pack.spr ? (await putSprite(pack.spr, pack.act, name)).id : 0);
}
/** O NPC que o pacote descreve, com o desenho `sprite`. Sem cadastro pronto: null nos campos que o editor preenche. */
export function build({ name, art, text }, sprite) {
	const n = text ? read(text) : null;
	if (n && sprite) { n.sprite = sprite; n.look = null; }
	if (n?.art && art) n.art.file = art;
	return { npc: n, name, sprite, art };
}
