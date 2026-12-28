/**
 * Prêmios das dungeons próprias (#1418 em diante): a aba Prêmios, a loja de Dungeon Seals, o baú da semana e as peças das Provações.
 * Contrato: dungeon_premio.hpp (`@dungui premios`, `bau`, `compra`, `semana`). Plano: ro-source/docs/dungeons/PREMIOS.md; prévia: preview-premios.html.
 *
 *   await ler(call)               lê tudo do servidor para `pr` (null = servidor antigo, sem prêmios)
 *   linha(id), prova(id)          a linha de uma dungeon ou de uma Provação
 *   aberta(id), quando(id), restam(id)      dias da semana e baús que sobram
 *   pagina(d, dif, prefs), pecas(d), graus(d, prefs), loja(prefs), semana(prefs)    HTML; depois de pôr na tela, desenha(caixa)
 *   Tudo tem lugar fixo: trocar de dificuldade ou marcar o filtro não move o que está em volta.
 */
import DB from 'DB/DBManager.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';

export let pr = null;
export const DIFS = ['Normal', 'Difícil', 'Pesadelo'], GRAUS = ['I', 'II', 'III', 'IV', 'V'], DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const SEAL = 59878, PASSE = 59879, CORACAO = 59870, MINUTO = 59881;
const OFICIO = { 59871: 'Ferreiro', 59872: 'Cozinha', 59873: 'Alquimia', 59874: 'Tecelão', 59875: 'Alquimia', 59876: 'Ferreiro', 59877: 'Cozinha' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const pc = n => `${(n / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const dec = n => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const nome = id => DB.getItemName?.({ ITID: id, IsIdentified: 1 }, { showItemRefine: false, showItemSlots: false, showItemGrade: false, showItemOptions: false }) || DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
const curto = id => nome(id).replace(/^Costume:? /, '');

export async function ler(call) { try { pr = await call('premios'); } catch { pr = null; } return pr; }
export const linha = id => pr?.d.find(x => x[0] === id) || null;
export const prova = id => pr?.p.find(x => x[0] === id) || null;
export const oficio = id => OFICIO[linha(id)?.[6].mat] || '';
export const aberta = (id, k = pr?.hoje ?? 0) => { const l = linha(id); return !l || !!(l[1] >> k & 1); };
export function quando(id) {
	for (let k = 1; k < 7; k++) if (aberta(id, (pr.hoje + k) % 7)) return k === 1 ? 'amanhã' : DIAS[(pr.hoje + k) % 7];
	return 'nunca';
}
/** Baús que ainda saem: [hoje, na semana, o menor dos dois]. */
export function restam(id) {
	const l = linha(id), p = prova(id), [h, s] = l ? [l[2], l[3]] : p ? [p[3], p[4]] : [[0, 0], [0, 0]], a = Math.max(0, h[1] - h[0]), b = Math.max(0, s[1] - s[0]);
	return [a, b, Math.min(a, b)];
}
export const guardado = id => !!(linha(id)?.[5] || prova(id)?.[9]);
/** Os sete dias em quadradinhos: aceso = aberta; com borda = hoje. */
export const diasHtml = id => `<span class="dgp-days">${DIAS.map((n, k) => `<i class="${aberta(id, k) ? 'y' : ''} ${k === pr.hoje ? 't' : ''}" title="${n}: ${aberta(id, k) ? 'aberta' : 'fechada'}">${n[0].toUpperCase()}</i>`).join('')}</span>`;

const slot = (id, n = 0) => `<span class="dg-slot" data-slot="${id}">${n > 1 ? `<b class="dgp-q">${n}</b>` : ''}</span>`;
const noArmario = id => !!pr?.arm.includes(id) || (Armario.data ? Armario.state(id) === 'tem' : false);
const tenho = id => (pr?.tem[id] ? `<span class="dgp-have">você tem${pr.tem[id] > 1 ? ` ${pr.tem[id]}` : ''}</span>` : '');
const linhaItem = (id, small, right = '', cls = '', n = 0) => `<div class="dgp-it ${cls}">${slot(id, n)}<span class="tx"><b class="cut" title="${esc(nome(id))}">${esc(curto(id))}</b><span class="cut sm">${small}</span></span>${right ? `<span class="pc">${right}</span>` : ''}</div>`;

/** Card de um visual: o desenho no personagem, se já está no Armário e a chance. */
function visual(id, texto, { raro = false, apagado = false } = {}) {
	const ok = noArmario(id);
	return `<div class="dgp-vis ${raro ? 'raro' : ''} ${apagado ? 'dim' : ''}" data-vis="${id}" title="${esc(nome(id))}${ok ? ': já está no seu Armário' : ': falta no seu Armário'}"><canvas width="80" height="84"></canvas><b class="cut">${esc(curto(id))}</b><span class="cut sm">${texto}</span><span class="dgp-tem ${ok ? 'ok' : ''}">${ok ? '✓ No Armário' : 'Não tenho'}</span></div>`;
}
const filtro = (prefs, n, total) => `<button class="ui-chip dgp-falta ${prefs.falta ? 'on' : ''}" title="Mostra só os visuais que ainda não estão no seu Armário">Só os que não tenho</button><small class="num">${n} de ${total} no Armário</small>`;

// ---------------------------------------------------------------- aba Prêmios
export function pagina(d, k, prefs) {
	const l = linha(d.id);
	if (!l) return '<div class="ui-empty dg-fill">Os prêmios chegam quando o servidor for reiniciado.</div>';
	const c = pr.c, b = l[6], up = t => (t > k ? 'dim' : ''), so = t => `só no ${DIFS[t]}`, eq = t => c[`eq${t}`][k], vis = [...b.vis, ...(b.raro ? [b.raro] : [])];
	const ordem = vis.filter(id => !prefs.falta || !noArmario(id)), cv = k === 2 && b.raro ? c.vis[2] * (1 - c.rara[0] / 1000) : c.vis[k];
	return `<div class="dgp-pane"><div class="dgp-bar"><span class="ui-seg">${DIFS.map((n, i) => `<button data-dif="${i}" class="${i === k ? 'on' : ''}">${n}</button>`).join('')}</span><span class="dgp-pcs"><span>Equipamento <b>${pc(eq(0) + eq(1) + eq(2))}</b></span><span>Visual <b>${pc(c.vis[k])}</b></span><span>Carta <b>${pc(c.carta1[k] + c.carta2[k] + c.propria[k])}</b></span></span></div>
	<div class="scroll"><h4>Certo em toda vitória com baú</h4><div class="dgp-g4">${linhaItem(b.mat, `para ${oficio(d.id)}`, '', '', c.mat[k])}${linhaItem(SEAL, 'a moeda da loja', '', '', c.seal[k])}<div class="dgp-it"><span class="dg-slot dgp-qq">${c.uso[k]}</span><span class="tx"><b class="cut">${c.uso[k] === 1 ? 'Consumível' : 'Consumíveis'}</b><span class="cut sm">da lista no fim</span></span></div>${linhaItem(CORACAO, `no Pesadelo, ${pr.coracao[1]} por dia`, '', up(2))}</div>
	<h4 class="gap">Equipamento <small>${c.afixo[0] ? `vem com afixos, como na caixa T${c.afixo[0]}` : 'vem sem afixos'}</small></h4><div class="dgp-g3">${b.eq.map((ids, t) => `<div class="dgp-col ${up(t)}"><div class="h"><b>Peça ${DIFS[t]}</b><span>${t > k ? so(t) : pc(eq(t))}</span></div>${ids.map(id => linhaItem(id, tenho(id) || 'ainda não tem')).join('')}</div>`).join('')}</div>
	<h4 class="gap">Cartas <small>não saem no Normal</small></h4><div class="dgp-g2">${b.ca.flatMap((ids, t) => ids.map(id => linhaItem(id, tenho(id) || 'ainda não tem', t + 1 > k ? so(t + 1) : pc(c[`carta${t + 1}`][k] / ids.length), up(t + 1)))).join('')}${linhaItem(b.carta, tenho(b.carta) || 'carta do chefe', k < 2 ? so(2) : pc(c.propria[2]), up(2))}</div>
	<h4 class="gap">Visuais ${filtro(prefs, vis.filter(noArmario).length, vis.length)}</h4><div class="dgp-vg" style="--linhas:${Math.ceil(vis.length / 6)}">${ordem.map(id => { const r = id === b.raro; return visual(id, r ? (k < 2 ? so(2) : `raro, ${pc(c.vis[2] * c.rara[0] / 1000)}`) : pc(cv / Math.max(1, b.vis.length)), { raro: r, apagado: r && k < 2 }); }).join('') || '<div class="ui-empty">Você já tem todos os visuais daqui.</div>'}</div>
	<h4 class="gap">Consumíveis <small>${c.uso[k]} por baú</small></h4><div class="dgp-g3">${pr.uso.map(([id, n, , t]) => linhaItem(id === 59901 ? 59901 : id, id === 59901 ? 'Selo de uma das seis partes' : t > k ? so(t) : `${n} de uma vez`, '', up(t), n)).join('')}</div></div></div>`;
}

// ---------------------------------------------------------------- Provações
export const marcas = (grau, mao) => { const n = pr.c.marcas[grau]; return mao ? Math.ceil(n * (100 + pr.c.mao[0]) / 100) : n; };
/** Os cinco graus, para a coluna da direita da Visão geral. */
export function graus(d, prefs) {
	const p = prova(d.id), venceu = p?.[5] ?? 0, m = p?.[2], v = prefs.mao ? d.vidaMao : d.vida, t = prefs.mao ? d.tempoMao : d.tempo;
	if (!p) return '';
	return `<h4>Graus <small>cada um abre o seguinte</small></h4><div class="dg-difs">${GRAUS.map((g, i) => `<button class="dg-dif dgp-grau ${i === prefs.grau ? 'on' : ''}" data-grau="${i}" ${i > venceu ? 'disabled title="Vença o grau anterior"' : ''}><b>Grau ${g}${i < venceu ? ' <small class="dgp-have" title="Já venceu">✓</small>' : ''}</b><span class="cut">${dec(v[i])} bi de HP, ${dec(t[i])} min</span><span class="cut">${d.reviver[i] ? '1 chance de levantar' : 'cair é perder'}</span><i class="num" title="${esc(nome(m))}">${marcas(i, prefs.mao)}<small>${marcas(i, prefs.mao) > 1 ? 'Marcas' : 'Marca'}</small></i></button>`).join('')}</div>
	<label class="ui-switch dgp-mao" title="O bot fica desligado lá dentro, do começo ao fim"><input type="checkbox" data-mao ${prefs.mao ? 'checked' : ''}><i></i><span>Sem Auto Caça<small>+${pr.c.mao[0]}% de Marcas; chefe com ${pr.c.mao_vida[0]}% da vida e mais tempo para reagir</small></span></label>`;
}
export function pecas(d) {
	const p = prova(d.id);
	if (!p) return '<div class="ui-empty dg-fill">Os prêmios chegam quando o servidor for reiniciado.</div>';
	const [, classe, m, , , , bot, mao] = p, n = pr.tem[m] || 0, t = ms => (ms ? `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}` : '-');
	return `<div class="dg-cols" style="grid-template-columns:minmax(0,1fr) 336px"><div class="scroll"><h4>Peças de ${esc(classe)} <small>feitas no Ferreiro, na faixa Provações</small></h4><div class="dgp-pecas">${p[10].map(([id, q]) => `<div class="dgp-it dgp-peca">${slot(id)}<span class="tx"><b class="cut">${esc(nome(id))}</b><span class="cut sm">${tenho(id) || 'ainda não tem'}</span><span class="dgp-prog"><i style="width:${Math.min(100, n / q * 100)}%"></i></span></span><span class="pc num">${Math.min(n, q)} de ${q}</span></div>`).join('')}</div>
		<h4 class="gap">O baú</h4><div class="dgp-g2">${linhaItem(m, `você tem ${n}`)}${linhaItem(SEAL, 'a moeda da loja')}${linhaItem(607, '5 por baú', '', '', 5)}</div></div>
		<div class="scroll"><h4>Regras</h4><ul class="dgp-rules"><li>Só ${esc(classe)} entra, sozinho. O grupo espera do lado de fora.</li><li>O baú é de cada personagem: ${pr.c.p_dia[0]} por dia e ${pr.c.p_sem[0]} por semana.</li><li>A Marca só vira peça desta classe: um personagem forte não caça para outro.</li><li>Efeitos de habilidade saem na entrada. Comida e poção ficam, e você refaz os seus.</li></ul>
		<h4 class="gap">Recordes</h4><table class="ui-table"><tr><th>Grau</th><th class="r">Com o bot</th><th class="r">Na mão</th></tr>${GRAUS.map((g, i) => `<tr><td>${g}</td><td class="r">${t(bot[i])}</td><td class="r">${t(mao[i])}</td></tr>`).join('')}</table></div></div>`;
}

// ---------------------------------------------------------------- loja e baú da semana
const venceu = id => { const r = linha(id)?.[4] || []; return r[2] ? 2 : r[1] ? 1 : r[0] ? 0 : -1; };
const ABAS = [['eq', 'Equipamento'], ['vis', 'Visuais'], ['mat', 'Materiais']];
/** Tudo o que a loja e o baú da semana oferecem: [item, dungeon, nível que precisa vencer (-1 = nenhum), tipo]. */
function ofertas(tipo, nomes) {
	const l = [];
	for (const x of pr.d) {
		const b = x[6];
		if (tipo === 'eq') b.eq.forEach((ids, t) => ids.forEach(id => l.push([id, nomes(x[0]), t, venceu(x[0]) >= t, 'eq'])));
		if (tipo === 'vis') { b.vis.forEach(id => l.push([id, nomes(x[0]), -1, true, 'vis'])); if (b.raro) l.push([b.raro, nomes(x[0]), 2, venceu(x[0]) >= 2, 'raro']); }
		if (tipo === 'mat') l.push([b.mat, nomes(x[0]), -1, true, 'mat']);
	}
	return l;
}
const cartao = ([id, de, t, ok, tipo], botao, prefs) => (tipo === 'vis' || tipo === 'raro'
	? `<div class="dgp-loja-vis">${visual(id, esc(de), { raro: tipo === 'raro', apagado: !ok })}${botao}</div>`
	: `<div class="dgp-it dgp-buy ${ok ? '' : 'dim'}">${slot(id)}<span class="tx"><b class="cut">${esc(nome(id))}</b><span class="cut sm">${ok ? `${esc(de)}${t >= 0 ? `, peça ${DIFS[t]}` : ''} ${tenho(id)}` : `Vença ${esc(de)} no ${DIFS[t]}`}</span></span>${botao}</div>`);
const topo = (titulo, sub, aba, prefs, extra) => `<div class="dgp-bar"><h4>${titulo}</h4><span class="ui-seg">${ABAS.map(([k, n]) => `<button data-aba="${k}" class="${k === aba ? 'on' : ''}">${n}</button>`).join('')}</span>${aba === 'vis' ? `<button class="ui-chip dgp-falta ${prefs.falta ? 'on' : ''}">Só os que não tenho</button>` : ''}<span class="sm cut">${sub}</span><span class="grow"></span>${extra}</div>`;
export function loja(prefs, nomes) {
	const c = pr.c, aba = prefs.aba, sub = { eq: `${pr.loja.eq} de ${c.loja_eq[0]} nesta semana`, vis: 'sem limite', mat: `${pr.loja.mat} de ${c.loja_mat[0]} nesta semana` }[aba];
	const preco = x => (x[4] === 'eq' ? c.preco[x[2]] : x[4] === 'raro' ? c.preco_vis[1] : x[4] === 'vis' ? c.preco_vis[0] : c.preco_mat[0]);
	const fim = { eq: pr.loja.eq >= c.loja_eq[0], mat: pr.loja.mat >= c.loja_mat[0] };
	const bt = (id, p, off, why) => `<button class="ui-btn sm" data-compra="${id}" data-preco="${p}" ${off ? 'disabled' : ''} title="${why}">${p} Seals</button>`;
	const l = ofertas(aba, nomes).filter(x => aba !== 'vis' || !prefs.falta || !noArmario(x[0]));
	const passe = aba === 'mat' ? cartao([PASSE, 'abre uma dungeon fechada, uma vez', -1, true, 'mat'], bt(PASSE, c.preco_passe[0], pr.seals < c.preco_passe[0], 'Gasto ao entrar'), prefs) : '';
	return `<div class="dgp-pane">${topo('Loja', sub, aba, prefs, `<span class="dgp-seals num"><b>${pr.seals}</b> Seals</span>`)}<div class="scroll"><div class="${aba === 'vis' ? 'dgp-vg loja' : 'dgp-g2'}">${l.map(x => cartao(x, bt(x[0], preco(x), !x[3] || fim[x[4]] || pr.seals < preco(x) || (/vis|raro/.test(x[4]) && noArmario(x[0])),
		!x[3] ? 'Vença essa dungeon nesta dificuldade primeiro' : fim[x[4]] ? 'O limite desta semana acabou' : pr.seals < preco(x) ? `Faltam ${preco(x) - pr.seals} Seals` : 'Comprar'), prefs)).join('')}${passe || (l.length ? '' : '<div class="ui-empty">Você já tem todos os visuais das dungeons.</div>')}</div></div></div>
	<div class="dg-foot"><span class="dg-why">A peça da loja vem sem afixos; a do baú, com. Carta e Nightmare Heart não vendem aqui.</span><button class="ui-btn lg dg-go" data-lado="">Voltar para a dungeon</button></div>`;
}
export function semana(prefs, nomes) {
	const s = pr.sem, n = Math.min(s.n, s.v.length), ok = n >= s.n && !s.pego, aba = prefs.aba;
	const l = ofertas(aba, nomes).filter(x => x[4] !== 'raro' && (aba !== 'vis' || !prefs.falta || !noArmario(x[0])));
	return `<div class="dgp-pane"><div class="dgp-sem">${Array.from({ length: s.n }, (_x, i) => (s.v[i] ? `<div class="ok"><b class="cut">${esc(nomes(s.v[i]))}</b><span class="sm">vencida</span></div>` : '<div>falta uma</div>')).join('')}</div>
	${topo('Baú da semana', 'escolha um prêmio', aba, prefs, '')}<div class="scroll"><div class="${aba === 'vis' ? 'dgp-vg loja' : 'dgp-g2'}">${l.map(x => cartao(x, `<button class="ui-btn sm" data-escolhe="${x[0]}" ${ok && x[3] ? '' : 'disabled'}>Escolher${aba === 'mat' ? ` ${pr.c.semana_mat[0]}` : ''}</button>`, prefs)).join('') || '<div class="ui-empty">Você já tem todos os visuais das dungeons.</div>'}</div></div></div>
	<div class="dg-foot"><span class="ui-tag dg-now ${s.pego ? '' : ok ? 'ok' : 'warn'}">${s.pego ? 'Já escolhido' : ok ? 'Pode escolher' : `${n} de ${s.n}`}</span><span class="dg-why">${s.pego ? 'O próximo abre na segunda.' : `Vença ${s.n} dungeons diferentes até domingo. Vem também 1 Dungeon Pass.`}</span><button class="ui-btn lg dg-go" data-lado="">Voltar para a dungeon</button></div>`;
}

/** Desenha os visuais que acabaram de entrar na tela; com o mouse em cima, o personagem anda. */
export function desenha(caixa) {
	for (const el of caixa.querySelectorAll('.dgp-vis')) {
		if (el.__drawn) continue;
		el.__drawn = true;
		const id = +el.dataset.vis, canvas = el.querySelector('canvas'), l = Armario.look(id);
		if (l) ItemVisual.thumb(id, canvas, { view: l.v, focus: true, max: 1 });
		let stop = null;
		el.addEventListener('pointerenter', () => { stop = ItemVisual.thumbPlay(canvas, { walk: true }); });
		el.addEventListener('pointerleave', () => { stop?.(); stop = null; });
	}
}
export { CORACAO, MINUTO, PASSE, SEAL };
