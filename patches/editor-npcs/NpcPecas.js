/**
 * NpcPecas — as peças da conversa de um NPC (épico 94): condições ("só aparece se") e ações ("e nesta hora ele"). Formato e contas: npcpecas.hpp.
 * Aqui mora o catálogo que o GM vê: nome, frase em português, campos e o que cada peça faz no teste. Peça nova: uma linha aqui e uma no SPECS do servidor.
 *   peça: { k: chave, v: [valores, na ordem do servidor] }
 *   COND, ACT: chave -> { cat, name, hint, f: [campo], say(v) -> frase, ok(v, jogador) | run(v, jogador, diz), gives, ends }
 *     campo: [tipo, valor inicial, rótulo?, ...]; tipos: n (mín, máx), z zeny, item, mark, mission, own, mob, job, skill, place (ocupa 3 valores), win, buff, text, code, days, pick (lista)
 *     rows: { head: quantos campos vêm antes, unit: [campos], add: rótulo } — a peça tem uma lista (sorteio, ondas)
 *   readList(texto, act), writeList(lista, act), make(T, chave), sentence(T, peça), missing(T, peça) -> '' | o que falta
 *   Known: nomes que só o servidor tem (marcas, ações guardadas, missões): Known.load(call), Known.marks, Known.own, Known.missions
 */
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import MobPicker from 'UI/Components/ItemEditor/MobPicker.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import JanelaHub from 'UI/Components/JanelaHub/JanelaHub.js';

const encode = s => encodeURIComponent(s).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = s => { try { return decodeURIComponent(s); } catch { return ''; } };
const num = n => Number(n || 0).toLocaleString('pt-BR');
export const jobName = id => String(MonsterTable[id] || `Classe ${id}`);
export const skillName = id => DB.getSkillName?.(id) || SkillInfo[id]?.SkillName || `Skill ${id}`;
export const skills = () => Object.keys(SkillInfo).map(Number).filter(id => id > 0 && id < 8000 && SkillInfo[id]?.SkillName).map(id => [id, skillName(id)]);

// ---------------------------------------------------------------- o que só o servidor sabe
export const TERMS = ['para sempre', 'até o fim do dia', 'até domingo'];
export const REPEAT = ['uma vez', 'uma vez por dia', 'uma vez por semana'];
const pairs = s => (s ? s.split(',').map(x => x.split('.').map(Number)) : []);
export function readMission(id, text) {
	const f = Object.fromEntries(String(text).split(';').map(p => [p[0], p.slice(2)]));
	return { id, name: decode(f.n || ''), about: decode(f.d || ''), kills: pairs(f.k), items: pairs(f.i), repeat: Number(f.r) || 0, hours: Number(f.h) || 0 };
}
export const writeMission = m => `n=${encode(m.name.trim())};d=${encode(m.about.trim())};k=${m.kills.map(x => x.join('.')).join(',')};i=${m.items.map(x => x.join('.')).join(',')};r=${m.repeat};h=${m.hours}`;
export const Known = {
	marks: new Map(), own: new Map(), missions: new Map(),
	setMarks(p) { this.marks = new Map(p.m.map(([id, name, account, term]) => [id, { id, name: decode(name), account: !!account, term }])); return p.id; },
	setOwn(p) { this.own = new Map(p.p.map(([id, name, code]) => [id, { id, name: decode(name), code: decode(code) }])); return p.id; },
	setMissions(p) { this.missions = new Map(p.q.map(([id, text]) => [id, readMission(id, text)])); return p.id; },
	async load(call) { this.setMarks(await call('marcas')); this.setOwn(await call('pecas')); this.setMissions(await call('missoes')); },
};
const mark = id => Known.marks.get(Number(id))?.name || 'marca apagada', mission = id => Known.missions.get(Number(id))?.name || 'missão apagada';
const place = v => (v[0] === '-' ? 'onde ele está' : `${mapDisplay(v[0]) || v[0]} ${v[1]}, ${v[2]}`);
export const missionAsks = m => [...m.kills.map(([id, n]) => `matar ${num(n)} ${MobPicker.nameOf(id)}`), ...m.items.map(([id, n]) => `trazer ${num(n)} ${nameOf(id)}`)].join(', ');

// ---------------------------------------------------------------- catálogo
export const BUFFS = [['bless', 'Blessing', 10], ['agi', 'Increase AGI', 10], ['kyrie', 'Kyrie Eleison', 10], ['magni', 'Magnificat', 5], ['gloria', 'Gloria', 5], ['impo', 'Impositio Manus', 5], ['angelus', 'Angelus', 10], ['assum', 'Assumptio', 5], ['suffra', 'Suffragium', 3], ['provi', 'Providence', 5],
	['wp', 'Weapon Perfection', 10], ['ot', 'Overthrust', 5], ['renov', 'Renovatio', 4], ['expia', 'Expiatio', 5], ['secra', 'Sacrament', 5], ['kaupe', 'Kaupe', 3], ['kaizel', 'Kaizel', 7], ['aspd', 'Awakening Potion', 1]];
const buff = k => BUFFS.find(b => b[0] === k)?.[1] || k;
const GRADES = [[1, 'transclasse'], [2, '3ª classe'], [3, '4ª classe']], RESET = [[1, 'as skills'], [2, 'os status'], [3, 'skills e status']], STATE = [[0, 'pode pegar'], [1, 'está em andamento'], [2, 'está pronta para entregar'], [3, 'já foi feita']];
const EFFECTS = [[42, 'Brilho de bênção'], [7, 'Cura'], [154, 'Refino que deu certo'], [155, 'Refino que falhou'], [371, 'Subiu de nível'], [338, 'Subiu de classe'], [16, 'Luz do teleporte'], [97, 'Explosão de luz'], [30, 'Raio'], [49, 'Coluna de fogo']];
const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const days = s => { const on = DAYS.filter((_, i) => s[i] === '1'); return on.length === 7 ? 'qualquer dia' : s === '1000001' ? 'fim de semana' : s === '0111110' ? 'segunda a sexta' : on.join(', '); };
const line = s => { const all = s.trim().split('\n').filter(l => l.trim()), one = (all[0] || '').trim(); return one ? `“${one.length > 60 ? `${one.slice(0, 60)}…` : one}”${all.length > 1 ? ` e mais ${all.length - 1}` : ''}` : 'o seu código'; };
const label = (list, v) => list.find(x => String(x[0]) === String(v))?.[1] || v;
const has = (p, id) => p.items.get(Number(id)) || 0, count = (p, id) => p.marks.get(Number(id)) || 0, bag = (p, id, n) => p.items.set(Number(id), has(p, id) + n);

export const COND = {
	nivel: { cat: 'Jogador', name: 'Nível', hint: 'Nível de base, a partir de um número', f: [['n', 50, 'a partir de', 1, 999]], say: v => `é nível ${v[0]} ou mais`, ok: (v, p) => p.lv >= v[0] },
	joblv: { cat: 'Jogador', name: 'Nível de classe', hint: 'A partir de um número', f: [['n', 50, 'a partir de', 1, 999]], say: v => `é nível de classe ${v[0]} ou mais`, ok: (v, p) => p.job >= v[0] },
	classe: { cat: 'Jogador', name: 'Classe', hint: 'Uma classe e as evoluções dela', f: [['job', 17]], say: v => `é ${jobName(v[0])}` },
	grau: { cat: 'Jogador', name: 'Grau da classe', hint: 'Transclasse, 3ª ou 4ª classe', f: [['pick', 2, '', GRADES]], say: v => `já é ${label(GRADES, v[0])}` },
	sexo: { cat: 'Jogador', name: 'Sexo', hint: 'Só mulheres ou só homens', f: [['pick', 0, '', [[0, 'Mulher'], [1, 'Homem']]]], say: v => (v[0] == 0 ? 'é mulher' : 'é homem') },
	skill: { cat: 'Jogador', name: 'Sabe uma skill', hint: 'Com um nível mínimo', f: [['skill', 28], ['n', 1, 'nível', 1, 20]], say: v => `sabe ${skillName(v[0])} ${v[1]}` },
	grupo: { cat: 'Jogador', name: 'Está em grupo', hint: 'Com tantos membros ligados', f: [['n', 2, 'membros', 2, 12]], say: v => `está num grupo de ${v[0]} ou mais` },
	cla: { cat: 'Jogador', name: 'Tem clã', hint: 'Qualquer clã', f: [], say: () => 'tem clã' },
	zeny: { cat: 'Bolso', name: 'Tem zeny', hint: 'Só quem pode pagar', f: [['z', 5000]], say: v => `tem ${num(v[0])} zeny`, ok: (v, p) => p.zeny >= v[0] },
	item: { cat: 'Bolso', name: 'Tem um item', hint: 'Na Mochila, sem contar o que está vestido', f: [['item', 0], ['n', 1, 'quantos', 1, 30000]], say: v => `tem ${num(v[1])} ${nameOf(v[0])}`, ok: (v, p) => has(p, v[0]) >= v[1] },
	vestido: { cat: 'Bolso', name: 'Está vestindo', hint: 'Um item no corpo, com refino mínimo', f: [['item', 0], ['n', 0, 'refino', 0, 20]], say: v => `veste ${nameOf(v[0])}${v[1] > 0 ? ` +${v[1]}` : ''}` },
	vaga: { cat: 'Bolso', name: 'Tem espaço na Mochila', hint: 'Tantos espaços livres', f: [['n', 5, 'livres', 1, 600]], say: v => `tem ${v[0]} espaços livres` },
	marca: { cat: 'Memória', name: 'Tem a marca', hint: 'O NPC lembra: ele já fez isto', f: [['mark', 0]], say: v => `tem a marca “${mark(v[0])}”`, ok: (v, p) => count(p, v[0]) > 0 },
	semmarca: { cat: 'Memória', name: 'Não tem a marca', hint: 'Ainda não fez isto', f: [['mark', 0]], say: v => `não tem a marca “${mark(v[0])}”`, ok: (v, p) => count(p, v[0]) <= 0 },
	conta: { cat: 'Memória', name: 'Marca com contagem', hint: 'Fez isto tantas vezes', f: [['mark', 0], ['n', 3, 'no mínimo', 1, 2000000000]], say: v => `tem “${mark(v[0])}” ${num(v[1])} vezes ou mais`, ok: (v, p) => count(p, v[0]) >= v[1] },
	missao: { cat: 'Memória', name: 'Como está a missão', hint: 'Pode pegar, em andamento, pronta ou já feita', f: [['mission', 0], ['pick', 0, '', STATE]], say: v => [m => `pode pegar a missão ${m}`, m => `está com a missão ${m} em andamento`, m => `tem a missão ${m} pronta para entregar`, m => `já fez a missão ${m}`][Number(v[1]) || 0](`“${mission(v[0])}”`), ok: (v, p) => (p.quests.get(Number(v[0])) || 0) == v[1] },
	dia: { cat: 'Momento', name: 'Dia da semana', hint: 'Só em certos dias', f: [['days', '1000001']], say: v => `é ${days(v[0])}` },
	hora: { cat: 'Momento', name: 'Hora do dia', hint: 'No relógio do servidor; pode passar da meia-noite', f: [['n', 18, 'das', 0, 23], ['n', 24, 'até', 1, 24]], say: v => `é entre ${v[0]}h e ${v[1]}h` },
	sorte: { cat: 'Momento', name: 'Por sorte', hint: 'Aparece só de vez em quando', f: [['n', 20, '% das vezes', 1, 100]], say: v => `dá sorte (${v[0]}%)` },
	codigo: { cat: 'Avançado', name: 'Código', hint: 'Uma conta do rAthena: dando verdadeiro, vale', f: [['code', 'BaseLevel >= 50 && Weight < MaxWeight / 2', 'cond']], say: v => `cumpre “${v[0].trim().slice(0, 40)}”` },
};
export const ACT = {
	cobra: { cat: 'Trocas', name: 'Cobrar item', hint: 'Confere antes: sem ele, nada acontece', f: [['item', 0, '', 'stack'], ['n', 1, 'quantos', 1, 30000]], say: v => `cobra ${num(v[1])} ${nameOf(v[0])}`, pays: 1, need: (v, p) => (has(p, v[0]) < v[1] ? `${num(v[1])} ${nameOf(v[0])}` : ''), run: (v, p) => bag(p, v[0], -v[1]) },
	cobraz: { cat: 'Trocas', name: 'Cobrar zeny', hint: 'Confere antes de cobrar', f: [['z', 5000]], say: v => `cobra ${num(v[0])} zeny`, pays: 1, need: (v, p) => (p.zeny < v[0] ? `${num(v[0])} zeny` : ''), run: (v, p) => { p.zeny -= Number(v[0]); } },
	da: { cat: 'Trocas', name: 'Dar item', hint: 'Confere se cabe na Mochila', f: [['item', 0], ['n', 1, 'quantos', 1, 30000]], say: v => `dá ${num(v[1])} ${nameOf(v[0])}`, gives: 1, run: (v, p) => bag(p, v[0], Number(v[1])) },
	daz: { cat: 'Trocas', name: 'Dar zeny', hint: 'Direto no bolso', f: [['z', 1000]], say: v => `dá ${num(v[0])} zeny`, gives: 1, run: (v, p) => { p.zeny += Number(v[0]); } },
	exp: { cat: 'Trocas', name: 'Dar EXP', hint: 'Base e classe. A taxa de EXP de missão do servidor multiplica', f: [['z', 100000, 'base'], ['z', 50000, 'classe']], say: v => `dá ${num(v[0])} de EXP de base e ${num(v[1])} de classe`, gives: 1 },
	sorteio: { cat: 'Trocas', name: 'Sortear um prêmio', hint: 'Uma lista de itens; quanto maior o peso, mais sai', f: [], rows: { head: 0, unit: [['item', 0], ['n', 1, 'quantos', 1, 30000], ['n', 10, 'peso', 1, 1000000]], add: '+ Prêmio', max: 13 }, say: v => `sorteia entre ${v.length / 3} ${v.length === 3 ? 'prêmio' : 'prêmios'}`, gives: 1 },
	troca: { cat: 'Trocas', name: 'Trocar item por item', hint: 'Pergunta quantas vezes, até onde o que ele tem deixar', f: [['item', 0, 'recebe', 'stack'], ['n', 1, '', 1, 30000], ['item', 0, 'dá'], ['n', 1, '', 1, 30000]], say: v => `troca ${num(v[1])} ${nameOf(v[0])} por ${num(v[3])} ${nameOf(v[2])}, quantas vezes quiser`, pays: 1, need: (v, p) => (has(p, v[0]) < v[1] ? `${num(v[1])} ${nameOf(v[0])}` : ''), run: (v, p) => { bag(p, v[0], -v[1]); bag(p, v[2], Number(v[3])); } },
	marca: { cat: 'Memória', name: 'Pôr uma marca', hint: 'O NPC passa a lembrar disto', f: [['mark', 0]], say: v => `põe a marca “${mark(v[0])}”`, run: (v, p) => p.marks.set(Number(v[0]), 1) },
	tira: { cat: 'Memória', name: 'Tirar uma marca', hint: 'Ele esquece, e dá para repetir', f: [['mark', 0]], say: v => `tira a marca “${mark(v[0])}”`, run: (v, p) => p.marks.set(Number(v[0]), 0) },
	soma: { cat: 'Memória', name: 'Somar numa marca', hint: 'Para contar quantas vezes, ou guardar pontos', f: [['mark', 0], ['n', 1, 'soma', 1, 1000000]], say: v => `soma ${num(v[1])} na marca “${mark(v[0])}”`, run: (v, p) => p.marks.set(Number(v[0]), count(p, v[0]) + Number(v[1])) },
	missao: { cat: 'Missões', name: 'Dar uma missão', hint: 'Entra no diário dele (Alt+U)', f: [['mission', 0]], say: v => `dá a missão “${mission(v[0])}”`, need: (v, p) => ((p.quests.get(Number(v[0])) || 0) ? 'poder pegar a missão' : ''), run: (v, p) => p.quests.set(Number(v[0]), 1) },
	entrega: { cat: 'Missões', name: 'Receber a missão pronta', hint: 'Confere e cobra o que ela pede. Ponha o prêmio depois desta', f: [['mission', 0]], say: v => `recebe a missão “${mission(v[0])}”`, pays: 1, need: (v, p) => (p.quests.get(Number(v[0])) == 2 ? '' : 'terminar a missão'), run: (v, p) => p.quests.set(Number(v[0]), 3) },
	bencao: { cat: 'Personagem', name: 'Dar uma bênção', hint: 'Com o nível e o tempo que você escolher', f: [['buff', 'bless'], ['n', 10, 'nível', 1, 20], ['n', 10, 'minutos', 1, 240]], say: v => `dá ${buff(v[0])} ${v[1]} por ${v[2]} minutos` },
	cura: { cat: 'Personagem', name: 'Curar', hint: 'Enche o HP e o SP', f: [], say: () => 'enche o HP e o SP' },
	zera: { cat: 'Personagem', name: 'Zerar pontos', hint: 'Skills, status ou os dois', f: [['pick', 1, '', RESET]], say: v => `zera ${label(RESET, v[0])}` },
	muda: { cat: 'Personagem', name: 'Trocar de classe', hint: 'Vira a classe escolhida. Use condições para dizer quem pode', f: [['job', 7]], say: v => `muda a classe para ${jobName(v[0])}` },
	montaria: { cat: 'Personagem', name: 'Dar montaria', hint: 'Peco Peco, dragão ou Mado Gear, conforme a classe e a skill dele', f: [], say: () => 'dá a montaria da classe' },
	carrinho: { cat: 'Personagem', name: 'Dar carrinho', hint: 'Para quem tem a skill Pushcart', f: [], say: () => 'dá um carrinho' },
	falcao: { cat: 'Personagem', name: 'Dar falcão', hint: 'Para quem tem a skill Falconry Mastery', f: [], say: () => 'dá um falcão' },
	kafra: { cat: 'Serviços', name: 'Abrir a Kafra', hint: 'O depósito do jogador. Termina a conversa', f: [], say: () => 'abre a Kafra', ends: 1 },
	janela: { cat: 'Serviços', name: 'Abrir uma janela', hint: 'Forja, Alquimia, Mercado, Dungeons… Termina a conversa', f: [['win', '']], say: v => `abre ${JanelaHub.labelOf(v[0]) || 'uma janela'}`, ends: 1 },
	salva: { cat: 'Serviços', name: 'Salvar o ponto de retorno', hint: 'Para onde ele volta ao morrer', f: [['place', '-']], say: v => `salva o ponto de retorno ${place(v)}`.replace('retorno ', v[0] === '-' ? 'retorno ' : 'retorno em ') },
	ident: { cat: 'Serviços', name: 'Identificar tudo', hint: 'Todos os itens da Mochila', f: [], say: () => 'identifica os itens' },
	ondas: { cat: 'Desafios', name: 'Ondas de monstros', hint: 'Nascem em volta dele. Vencendo a última a tempo, ele ganha a marca', f: [['mark', 0, 'quem vence ganha', 'none'], ['n', 5, 'minutos', 1, 60]], rows: { head: 2, unit: [['mob', 1002], ['n', 5, 'quantos', 1, 30]], add: '+ Onda', max: 10 }, say: v => `começa ${(v.length - 2) / 2} ${v.length === 4 ? 'onda' : 'ondas'} de monstros, em ${v[1]} minutos` },
	senha: { cat: 'Perguntas', name: 'Pedir uma senha', hint: 'Só continua quem acertar a palavra', f: [['text', '', 'palavra', 60]], say: v => `pede a senha “${v[0]}”` },
	pede: { cat: 'Perguntas', name: 'Pedir um número', hint: 'O número fica guardado numa marca', f: [['mark', 0, 'guarda em'], ['n', 1, 'de', 0, 2000000000], ['n', 100, 'até', 0, 2000000000]], say: v => `pede um número de ${num(v[1])} a ${num(v[2])}` },
	mapa: { cat: 'Cena', name: 'Mostrar o caminho', hint: 'Liga a navegação até um lugar', f: [['place', '']], say: v => `mostra o caminho até ${place(v)}` },
	efeito: { cat: 'Cena', name: 'Efeito no jogador', hint: 'Todos por perto veem', f: [['pick', 42, '', EFFECTS]], say: v => `mostra o efeito ${label(EFFECTS, v[0]).toLowerCase?.() || v[0]}` },
	espera: { cat: 'Cena', name: 'Barra de espera', hint: 'Ele fica parado enquanto o NPC trabalha', f: [['n', 3, 'segundos', 1, 60]], say: v => `espera ${v[0]} segundos` },
	avisa: { cat: 'Cena', name: 'Aviso no chat', hint: 'Só ele lê', f: [['text', '', 'texto', 200]], say: v => `avisa no chat: ${v[0]}` },
	codigo: { cat: 'Avançado', name: 'Código', hint: 'Comandos do rAthena, para o que o catálogo não tem', f: [['code', '', 'act']], say: v => `roda ${line(v[0])}` },
	prepara: { cat: 'Avançado', name: 'Código antes dos desvios', hint: 'Roda assim que a fala começa, para os desvios usarem o resultado', f: [['code', '.@nivel = getskilllv("SM_BASH");', 'act']], say: v => `antes dos desvios, roda ${line(v[0])}` },
	meu: { cat: 'Minhas ações', name: 'Ação guardada', hint: '', f: [['own', 0]], hide: 1, say: v => (Known.own.get(Number(v[0]))?.name || 'ação apagada').toLowerCase() },
};
/** Como o catálogo mostra a peça, com os nomes de agora. */
export const titleOf = (T, p) => (p.k === 'meu' ? Known.own.get(Number(p.v[0]))?.name || 'Ação apagada' : T[p.k]?.name || p.k);
export const sentence = (T, p) => { try { return T[p.k]?.say(p.v) || p.k; } catch { return T[p.k]?.name || p.k; } };
const wide = f => (f[0] === 'place' ? 3 : 1), start = f => (f[0] === 'place' ? [f[1], '0', '0'] : [String(f[1])]);
export const make = (T, k) => ({ k, v: [...T[k].f.flatMap(start), ...(T[k].rows ? T[k].rows.unit.flatMap(start) : [])] });
/** Campos da peça com o lugar de cada valor: [{ f, at }]. */
export function slots(T, p) {
	const def = T[p.k], out = [];
	let at = 0;
	for (const f of def?.f || []) { out.push({ f, at }); at += wide(f); }
	if (def?.rows) for (let row = 0; at < p.v.length; row++) for (const f of def.rows.unit) { out.push({ f, at, row }); at += wide(f); }
	return out;
}
export function missing(T, p) {
	for (const { f, at } of slots(T, p)) {
		const v = p.v[at], none = !v || v === '0';
		if (f[0] === 'item' && none) return 'escolha o item';
		if (f[0] === 'mark' && (none ? f[3] !== 'none' : !Known.marks.has(Number(v)))) return 'escolha a marca';
		if (f[0] === 'mission' && !Known.missions.has(Number(v))) return 'escolha a missão';
		if (f[0] === 'own' && !Known.own.has(Number(v))) return 'a ação guardada não existe mais';
		if (f[0] === 'win' && !v) return 'escolha a janela';
		if (f[0] === 'place' && !v) return 'escolha o lugar';
		if ((f[0] === 'text' || f[0] === 'code') && !String(v).trim()) return f[0] === 'code' ? 'escreva o código' : 'escreva o texto';
		if (f[0] === 'days' && !/1/.test(v)) return 'escolha pelo menos um dia';
		if (f[0] === 'z' && !(v > 0) && p.k !== 'exp') return 'diga quanto';
		if (f[0] === 'n' && !(Number(v) >= f[3])) return `use pelo menos ${f[3]}`;
	}
	if (p.k === 'exp' && !(p.v[0] > 0) && !(p.v[1] > 0)) return 'diga quanto de EXP';
	return '';
}
export const readList = (text, act) => (!text || text === '-' ? [] : text.split(act ? ',' : '+').map(x => { const [k, ...v] = x.split('~'); return { k, v: v.length === 1 && !v[0] ? [] : v.map(decode) }; }));
export const writeList = (list, act) => list.map(p => `${p.k}~${p.v.map(x => encode(String(x))).join('~')}`).join(act ? ',' : '+');
export const cloneList = list => list.map(p => ({ k: p.k, v: [...p.v] }));
