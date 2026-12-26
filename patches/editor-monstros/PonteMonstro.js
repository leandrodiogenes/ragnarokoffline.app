/**
 * PonteMonstro — ponte de rascunhos (#1090): outro programa manda o desenho de um monstro ao launcher e este client cria o rascunho.
 * Contrato: ro-source/docs/editor-itens/PONTE.md → "Monstro". A espera, a fila e o aviso na tela são do PonteRascunho.js.
 *
 * - O arquivo vai ao launcher antes; o rascunho nasce inteiro num `criar` só. Queda no meio não deixa monstro pela metade: no máximo um
 *   arquivo solto, que sai em Limpar versões antigas.
 * - `alvo` no pedido (#1357, PONTE-STUDIO-TIPOS.md): o desenho volta para o monstro de onde saiu. Rascunho: troca na hora. Monstro que está no
 *   jogo: nada é gravado; o desenho vai para a aba Aparência (`__mobEditor.offer`) e espera o Salvar do GM.
 * - A resposta do `criar` se perdeu? Na volta o rascunho é achado pelo nome e pelo fim do nome do arquivo, que vem do conteúdo.
 */
import MobLook from 'DB/Monsters/MobLook.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
import Ponte, { Later, No } from 'UI/Components/ItemEditor/PonteRascunho.js';
import MobLive from './MobLive.js';
import MobArt from './MobArt.js';
import MobExtra from './MobExtra.js';
import { MUTE, readSounds, upload } from './MobVisualPane.js';

const DRAFT = 3;
const hash = s => /_([0-9a-f]{8})$/.exec(s || '')?.[1] || '';
/** Os criados e os de aparência trocada, direto do servidor. Falhou = o servidor do jogo não está respondendo. */
async function rows() {
	try {
		return (await MobLive.request('visual')).d.map(([id, n, s, , , st]) => ({ id, name: decodeURIComponent(n || ''), s, st })).filter(x => MobLook.isMade(x.id));
	} catch (error) { throw new Later(error.message); }
}
/** Servidor de antes do rascunho de monstro (#1216): `criar` poria o monstro direto no jogo, sem o desenho. */
async function hasDrafts() {
	const text = await MobLive.request('publicar 1002').then(() => '', error => error.message);
	if (/desconhecido/i.test(text)) throw new No('O servidor do jogo é de antes do rascunho de monstro: feche e abra o app.', 'antigo');
	if (!/rascunho/i.test(text)) throw new Later(text);
}
async function readPack(blob) {
	const files = await Intake.unzip(blob, 'O pacote'), pairs = Intake.pairs(files), p = pairs[0];
	if (!p) throw new No('O pacote não tem .spr nem .act.', 'desenho');
	if (pairs.length > 1) throw new No(`O pacote tem ${pairs.length} desenhos (${pairs.slice(0, 4).map(x => x.name).join(', ')}…). Envie um por pedido.`, 'desenho');
	if (!p.spr || !p.act) throw new No(`Falta o .${p.spr ? 'act' : 'spr'}: o desenho precisa dos dois.`, 'desenho');
	const [spr, act] = [await p.spr.read(), await p.act.read()], r = SpriteFile.inspect(spr, act, { actions: SpriteFile.MONSTER, anchors: false });
	if (r.errors.length) throw new No(`O desenho não serve: ${r.errors.join(' ')}`, 'desenho');
	return { art: { spr, act, sounds: await readSounds(files, act), color: null }, notes: r.warns };
}

/** Pedido com `alvo`: o desenho volta para o monstro que foi ao Studio. */
async function swap(order, step, zip) {
	const id = Number(order.alvo), gone = text => new No(`${text} Mande como monstro novo para criar outro rascunho.`, 'alvo');
	let f;
	try { f = await MobLive.request(`get ${id}`); } catch (error) {
		if (/não existe/i.test(error.message || '')) throw gone(`O monstro #${id} não existe mais no jogo.`);
		throw new Later(error.message);
	}
	const x = MobExtra.parse(f.ex), draft = f.nv === DRAFT, was = order.anterior;
	// o número de um rascunho descartado passa a outro: ainda é o que foi ao Studio?
	if (draft && was?.rascunho === id && x.n !== was.nome && x.s !== was.desenho) throw gone(`O rascunho #${id} não é mais ${was.nome}.`);

	await step('Conferindo o pacote', id);
	const { art, notes } = await readPack(await zip());
	if (!draft) {
		if (!globalThis.__mobEditor?.offer) throw new Later('O Editor de monstros ainda não carregou.');
		const about = [...notes.map(w => ['w', w]), ['k', 'Desenho novo do Studio. Só vale no jogo depois do Salvar.']];
		globalThis.__mobEditor.offer(id, { key: `studio|${Date.now()}`, name: 'Desenho do Studio', spr: art.spr, act0: art.act, act: art.act, sounds: art.sounds, color: { ...MobArt.NEUTRAL }, notes: about });
		return {
			rascunho: id, aplicado: false, avisos: [...notes, 'O desenho novo está na aba Aparência do Editor de monstros: só vale no jogo depois do Salvar.'],
			titulo: `Desenho novo para ${order.nome}`, texto: `#${id}, enviado por ${order.origem}. Nada mudou ainda: confira a prévia e salve.`, botao: 'Ver e salvar',
		};
	}
	await step('Gravando o desenho', id);
	const file = await upload(id, art);
	if (art.mute) notes.push(MUTE);
	await MobLive.request(`set ${id} ex=${MobExtra.text({ ...x, s: file })}`);
	await MobLive.sync(true).catch(() => {});
	globalThis.__mobEditor?.changed?.(id);
	return { rascunho: id, aplicado: true, avisos: notes, desenho: file, titulo: `Desenho trocado: ${x.n || order.nome}`, texto: `Rascunho #${id}, enviado por ${order.origem}.` };
}

async function create(order, step, zip, ready) {
	if (order.alvo) return swap(order, step, zip);
	let list = await rows();
	const was = order.anterior, old = was && list.find(x => x.id === was.rascunho), again = old && (old.name === was.nome || (was.desenho && old.s === was.desenho));
	if (again && old.st === DRAFT) throw new No(`Este monstro já tem um rascunho aberto: #${old.id} (${old.name}). Descarte o antigo para criar de novo.`, 'repetido', old.id);
	await hasDrafts();

	await step('Conferindo o pacote');
	const { art, notes } = await readPack(await zip());
	if (again) notes.push(`Este monstro já tinha sido criado antes, como #${old.id}.`);

	await step('Gravando o desenho');
	const file = await upload(Math.min(31999, Math.max(31233, ...list.map(x => x.id)) + 1), art);   // o número é só parte do nome do arquivo
	if (art.mute) notes.push(MUTE);
	list = await rows();
	const done = list.find(x => x.st === DRAFT && x.name === order.nome && hash(x.s) === hash(file));
	if (done) return { rascunho: done.id, avisos: notes, desenho: done.s };

	await step('Criando o rascunho');
	let f;
	try {
		const { base = 0, tamanho = 100 } = order.dados;
		f = await MobLive.request(`criar ${base} ${MobExtra.text({ n: order.nome }).slice(2)} s=${file};z=${tamanho}`);   // o tamanho sempre: o da base não vale para este desenho
	} catch (error) {   // recusou, ou a resposta se perdeu com o rascunho já criado (a próxima tentativa o acha)?
		if (!ready() || (await rows()).some(x => !list.some(y => y.id === x.id))) throw new Later(error.message);
		throw error;
	}
	await MobLive.sync(true).catch(() => {});
	globalThis.__mobEditor?.created?.(f, order.nome);
	return { rascunho: f.id, avisos: notes, desenho: file };
}

Ponte.register('monstro', { create, swaps: true, open: id => globalThis.__mobEditor?.open(id, 'visual'), next: 'Só entra no jogo em Criar monstro…' });
export default { create };
