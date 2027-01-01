/**
 * Prêmios das dungeons próprias (#1418 em diante): a aba Prêmios, a loja de Dungeon Seals, o baú da semana e as peças das Provações.
 * Contrato: dungeon_premio.hpp (`@dungui premios`, `bau`, `compra`, `semana`). Plano: ro-source/docs/dungeons/PREMIOS.md; prévia: preview-premios.html.
 *
 *   await ler(call)               lê tudo do servidor para `pr` (null = servidor antigo, sem prêmios)
 *   linha(id), prova(id)          a linha de uma dungeon ou de uma Provação
 *   aberta(id), quando(id), restam(id)      dias da semana e baús que sobram
 *   pagina(d, dif, prefs), pecas(d), graus(d, prefs), loja(prefs), semana(prefs)    HTML; depois de pôr na tela, desenha(caixa)
 *   procura(serve)               prêmios cujo nome serve: [{ id, onde, dg: dungeon ou 0, k: dificuldade 0 a 3, ab: nível do Abismo }]
 *   Tudo tem lugar fixo: trocar de dificuldade ou marcar o filtro não move o que está em volta.
 */
import DB from 'DB/DBManager.js';
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import { ARCANOS, DIFS as NIVEIS, ROMANOS } from './DungeonNossas.js';
import BARALHO from './DungeonBaralhoDados.js';
import { ACHADO_ARMA, FAMS } from 'UI/Components/EncantadorWindow/EncantadorDados.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';

export let pr = null;
export { ACHADO_ARMA };
/** Achados do Encantador (#1833): [id, nível do Abismo em que começa, o efeito em texto]. */
export const ACHADOS = FAMS.filter(f => f.a).map(f => [f.ids[0], f.a === 1 ? ACHADO_ARMA : 1, f.e]);
export const DIFS = ['Normal', 'Difícil', 'Pesadelo'], GRAUS = ['I', 'II', 'III', 'IV', 'V'], DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const SEAL = 59878, PASSE = 59879, CORACAO = 59870, MINUTO = 59881, ESTRELA = 59991;
const OFICIO = { 59871: 'Ferreiro', 59872: 'Cozinha', 59873: 'Alquimia', 59874: 'Tecelão', 59875: 'Alquimia', 59876: 'Ferreiro', 59877: 'Cozinha',
	59700: 'Cozinha', 59701: 'Ferreiro', 59702: 'Ferreiro', 59703: 'Alquimia', 59704: 'Alquimia', 59705: 'Alquimia', 59706: 'Cozinha', 59707: 'Ferreiro', 59708: 'Cozinha', 59709: 'Alquimia' };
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
/** O que o Abismo soma ao baú do Pesadelo, para o Encantador: [item, quantos]. n: 1 a 10. */
export const doAbismo = n => (pr?.c.ab_sigil ? [[59778, 'ab_sigil'], [59779, 'ab_heart'], [59780, 'ab_crown']].map(([id, c]) => [id, pr.c[c][n - 1]]).filter(x => x[1]) : []);
export function pagina(d, dif, prefs) {
	const k = Math.min(dif, 2), abismo = dif > 2 ? doAbismo(prefs.ab) : [];
	const l = linha(d.id);
	if (!l) return '<div class="ui-empty dg-fill">Os prêmios chegam quando o servidor for reiniciado.</div>';
	const c = pr.c, b = l[6], up = t => (t > k ? 'dim' : ''), so = t => `só no ${DIFS[t]}`, eq = t => c[`eq${t}`][k], vis = [...b.vis, ...(b.raro ? [b.raro] : [])];
	const ordem = vis.filter(id => !prefs.falta || !noArmario(id)), cv = k === 2 && b.raro ? c.vis[2] * (1 - c.rara[0] / 1000) : c.vis[k];
	return `<div class="dgp-pane"><div class="dgp-bar"><span class="ui-seg">${DIFS.map((n, i) => `<button data-dif="${i}" class="${i === dif ? 'on' : ''}">${n}</button>`).join('')}<button data-dif="3" class="${dif > 2 ? 'on' : ''}">Abismo ${ROMANOS[prefs.ab - 1]}</button></span><span class="dgp-pcs"><span>Equipamento <b>${pc(eq(0) + eq(1) + eq(2))}</b></span><span>Visual <b>${pc(c.vis[k])}</b></span><span>Carta <b>${pc(c.carta1[k] + c.carta2[k] + c.propria[k])}</b></span></span></div>
	<div class="scroll"><h4>Certo em toda vitória com baú</h4><div class="dgp-g4">${linhaItem(b.mat, `para ${oficio(d.id)}`, '', '', c.mat[k])}${linhaItem(SEAL, 'a moeda da loja', '', '', c.seal[k])}<div class="dgp-it"><span class="dg-slot dgp-qq">${c.uso[k]}</span><span class="tx"><b class="cut">${c.uso[k] === 1 ? 'Consumível' : 'Consumíveis'}</b><span class="cut sm">da lista no fim</span></span></div>${linhaItem(CORACAO, `no Pesadelo, ${pr.coracao[1]} por dia`, '', up(2))}${d.id >= 90008 && c.estrela ? linhaItem(ESTRELA, 'para o Ferreiro', '', '', c.estrela[k]) : ''}${abismo.map(([id, n]) => linhaItem(id, 'do Abismo, para o Encantador', '', '', n)).join('')}</div>
	<h4 class="gap">Equipamento <small>${c.afixo[0] ? `vem com afixos, como na caixa T${c.afixo[0]}` : 'vem sem afixos'}</small></h4><div class="dgp-g3">${b.eq.map((ids, t) => `<div class="dgp-col ${up(t)}"><div class="h"><b>Peça ${DIFS[t]}</b><span>${t > k ? so(t) : pc(eq(t))}</span></div>${ids.map(id => linhaItem(id, tenho(id) || 'ainda não tem')).join('')}</div>`).join('')}</div>
	<h4 class="gap">Cartas <small>não saem no Normal</small></h4><div class="dgp-g2">${b.ca.flatMap((ids, t) => ids.map(id => linhaItem(id, tenho(id) || 'ainda não tem', t + 1 > k ? so(t + 1) : pc(c[`carta${t + 1}`][k] / ids.length), up(t + 1)))).join('')}${linhaItem(b.carta, tenho(b.carta) || 'carta do chefe', k < 2 ? so(2) : pc(c.propria[2]), up(2))}</div>
	${abismo.length && pr.bar ? `<h4 class="gap">Baralho do Abismo <small>três cartas na mesa em cada vitória com baú; você fica com uma</small></h4><div class="dgp-g2">${[['Comuns', 'desde o Abismo I', 1], ['Raras', 'desde o IV', 4], ['Lendárias', 'desde o VIII', 8], ['Proibidas', `só no X, ${pc(pr.c.ab_rara[2] || 0)} por carta`, 10]].slice(0, pr.bar.q.length).map(([n, t, de], i) => `<div class="dgp-it dgp-rar ${prefs.ab < de ? 'dim' : ''}"><span class="tx"><b>${n}</b><span class="sm">${t}</span></span><span class="pc num">${pr.bar.q[i].join(' de ')}</span></div>`).join('')}</div>` : ''}
	${abismo.length && c.ab_achado ? `<h4 class="gap">Achados do Encantador <small>${pc(c.ab_achado[prefs.ab - 1])} por vitória com baú, direto em Guardados; os de arma, do ${ROMANOS[ACHADO_ARMA - 1]} em diante</small></h4><div class="dgp-ach">${ACHADOS.map(([id, de, e]) => `<span class="dg-slot ${prefs.ab < de ? 'dim' : ''}" data-slot="${id}" title="${esc(e.join('\n'))}"></span>`).join('')}</div>` : ''}
	<h4 class="gap">Visuais ${filtro(prefs, vis.filter(noArmario).length, vis.length)}</h4><div class="dgp-vg" style="--linhas:${Math.ceil(vis.length / 6)}">${ordem.map(id => { const r = id === b.raro; return visual(id, r ? (k < 2 ? so(2) : `raro, ${pc(c.vis[2] * c.rara[0] / 1000)}`) : pc(cv / Math.max(1, b.vis.length)), { raro: r, apagado: r && k < 2 }); }).join('') || '<div class="ui-empty">Você já tem todos os visuais daqui.</div>'}</div>
	<h4 class="gap">Consumíveis <small>${c.uso[k]} por baú</small></h4><div class="dgp-g3">${pr.uso.map(([id, n, , t]) => linhaItem(id === 59901 ? 59901 : id, id === 59901 ? 'Selo de uma das seis partes' : t > k ? so(t) : `${n} de uma vez`, '', up(t), n)).join('')}</div></div></div>`;
}

/** Para a busca da janela: tudo o que sai em baú, nas Provações, no Abismo, no Baralho e com os Arcanos. */
export function procura(serve, nomes) {
	const l = [], poe = (id, onde, dg, k = 0, ab = 0) => { if (id && serve(nome(id))) l.push({ id, onde, dg, k, ab }); };
	for (const d of pr?.d || []) {
		const b = d[6], n = nomes(d[0]);
		b.eq.forEach((ids, t) => ids.forEach(id => poe(id, `${n}, ${NIVEIS[t]}`, d[0], t)));
		b.ca.forEach((ids, t) => ids.forEach(id => poe(id, `${n}, ${NIVEIS[t + 1]}`, d[0], t + 1)));
		poe(b.carta, `${n}, Pesadelo`, d[0], 2);
		b.vis.forEach(id => poe(id, n, d[0]));
		poe(b.raro, `${n}, Pesadelo`, d[0], 2);
		poe(b.mat, n, d[0]);
	}
	for (const p of pr?.p || []) {
		poe(p[2], `Provação de ${p[1]}`, p[0]);
		for (const [id] of p[10]) poe(id, `Provação de ${p[1]}, no Ferreiro`, p[0]);
		poe(p[11], `Provação de ${p[1]}, graus IV e V`, p[0]);
	}
	if (pr?.c.ab_sigil) for (const [c, id] of [['ab_sigil', 59778], ['ab_heart', 59779], ['ab_crown', 59780]]) { const n = pr.c[c].findIndex(Boolean) + 1; poe(id, `Abismo, do ${ROMANOS[n - 1]} em diante`, 0, 3, n); }
	if (pr?.c.ab_achado) for (const [id, de] of ACHADOS) poe(id, de > 1 ? `Achado do Encantador, do Abismo ${ROMANOS[de - 1]} em diante` : 'Achado do Encantador, no Abismo', 0, 3, de);
	if (pr?.bar) {
		for (const [id, , , , inv] of ARCANOS) { poe(id, 'Arcano, do Abismo I ao V', 0, 3); poe(inv, 'Arcano invertido, do Abismo VI em diante', 0, 3, 6); }
		BARALHO.forEach((ids, r) => { const n = [1, 4, 8, 10][r]; for (const id of ids) poe(id, r === 3 ? 'Baralho, só no Abismo X' : `Baralho, do Abismo ${ROMANOS[n - 1]} em diante`, 0, 3, n); });
	}
	return l;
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
		<h4 class="gap">O baú</h4><div class="dgp-g2">${linhaItem(m, `você tem ${n}`)}${linhaItem(SEAL, 'a moeda da loja')}${linhaItem(607, '5 por baú', '', '', 5)}${p[11] && pr.c.p_carta ? linhaItem(p[11], tenho(p[11]) || `a carta da classe: grau IV ${pc(pr.c.p_carta[3])}, V ${pc(pr.c.p_carta[4])}`) : ''}</div></div>
		<div class="scroll"><h4>Regras</h4><ul class="dgp-rules"><li>Só ${esc(classe)} entra, sozinho. O grupo espera do lado de fora.</li><li>O baú é de cada personagem: ${pr.c.p_dia[0]} por dia e ${pr.c.p_sem[0]} por semana.</li><li>A Marca só vira peça desta classe: um personagem forte não caça para outro.</li><li>Efeitos de habilidade saem na entrada. Comida e poção ficam, e você refaz os seus.</li></ul>
		<h4 class="gap">Recordes</h4><table class="ui-table"><tr><th>Grau</th><th class="r">Com o bot</th><th class="r">Na mão</th></tr>${GRAUS.map((g, i) => `<tr><td>${g}</td><td class="r">${t(bot[i])}</td><td class="r">${t(mao[i])}</td></tr>`).join('')}</table></div></div>`;
}

// ---------------------------------------------------------------- loja e baú da semana
const venceu = id => { const r = linha(id)?.[4] || []; return r[2] ? 2 : r[1] ? 1 : r[0] ? 0 : -1; };
const ABAS = [['eq', 'Equipamento'], ['vis', 'Visuais'], ['mat', 'Materiais']], LOJA = [['vit', 'Vitrine'], ...ABAS, ['ut', 'Úteis']];
/** Tudo o que a loja e o baú da semana oferecem: [item, dungeon, nível que precisa vencer (-1 = nenhum), pode, tipo, id da dungeon]. */
function ofertas(tipo, nomes) {
	const l = [];
	for (const x of pr.d) {
		const b = x[6];
		if (tipo === 'eq') b.eq.forEach((ids, t) => ids.forEach(id => l.push([id, nomes(x[0]), t, venceu(x[0]) >= t, 'eq', x[0]])));
		if (tipo === 'vis') { b.vis.forEach(id => l.push([id, nomes(x[0]), -1, true, 'vis', x[0]])); if (b.raro) l.push([b.raro, nomes(x[0]), 2, venceu(x[0]) >= 2, 'raro', x[0]]); }
		if (tipo === 'mat') l.push([b.mat, nomes(x[0]), -1, true, 'mat', x[0]]);
	}
	return l;
}
const cartao = ([id, de, t, ok, tipo], botao) => (tipo === 'vis' || tipo === 'raro' || tipo === 'vit'
	? `<div class="dgp-loja-vis">${visual(id, esc(de), { raro: tipo !== 'vis', apagado: !ok })}${botao}</div>`
	: `<div class="dgp-it dgp-buy ${ok ? '' : 'dim'}">${slot(id)}<span class="tx"><b class="cut" title="${esc(nome(id))}">${esc(nome(id))}</b><span class="cut sm" title="${ok ? esc(de) : `Vença ${esc(de)} no ${DIFS[t]}`}">${ok ? tenho(id) || (tipo === 'mat' ? esc(de) : 'ainda não tem') : `vença no ${DIFS[t]}`}</span></span>${botao}</div>`);
const topo = (titulo, sub, aba, prefs, extra, abas = ABAS) => `<div class="dgp-bar"><h4>${titulo}</h4><span class="ui-seg">${abas.map(([k, n]) => `<button data-aba="${k}" class="${k === aba ? 'on' : ''}">${n}</button>`).join('')}</span><span class="sm cut">${sub}</span><span class="grow"></span>${extra}</div>`;

// ---- loja (#1659): vitrine da semana, equipamento e visuais por dungeon, materiais por ofício e os úteis
/** O que cada útil faz, em poucas palavras. */
const SERVE = { 59881: 'a primeira queda do grupo não gasta um reviver', 59880: 'golpes e ondas das dungeons -15%', 59882: 'dano contra chefes +15%', 59883: 'baús: peça e visual x 1,2', 59768: 'golpes e ondas das dungeons -25%', 59766: 'baús: peça e visual x 1,35',
	7621: 'levanta quem caiu', 6635: 'protege a peça no refino', 55005: 'caixa de equipamento T6', 59922: 'peça de visual ou carta à sorte', 59870: 'peças da faixa Apelão, no Ferreiro', 59879: 'abre uma dungeon fechada, uma vez' };
const oferta = id => pr.of?.includes(id);
const precoDe = x => (x[4] === 'eq' ? (oferta(x[0]) ? Math.max(1, Math.floor(pr.c.preco[x[2]] * (100 - pr.c.oferta[0]) / 100)) : pr.c.preco[x[2]]) : x[4] === 'vit' ? pr.c.preco_vit[0] : x[4] === 'raro' ? pr.c.preco_vis[1] : x[4] === 'vis' ? pr.c.preco_vis[0] : pr.c.preco_mat[0]);
const acabou = t => (t === 'eq' ? pr.loja.eq >= pr.c.loja_eq[0] : t === 'mat' ? pr.loja.mat >= pr.c.loja_mat[0] : false);
/** O botão com o preço; desligado, o motivo fica no title. */
function compra(id, preco, pode, porque, antes = 0) {
	const falta = preco - pr.seals, off = !pode || falta > 0;
	return `<button class="ui-btn sm dgl-preco ${off ? '' : 'pri'}" data-compra="${id}" ${off ? 'disabled' : ''} title="${!pode ? porque : falta > 0 ? `Custa ${preco} Seals; faltam ${falta}` : `Comprar por ${preco} Seals`}">${antes ? `<s>${antes}</s>` : ''}<b>${preco}</b><i></i></button>`;
}
const botao = x => { const p = precoDe(x), vis = /vis|raro|vit/.test(x[4]); return compra(x[0], p, x[3] && !acabou(x[4]) && !(vis && noArmario(x[0])), !x[3] ? `Vença ${x[1]} no ${DIFS[x[2]]} primeiro` : vis && noArmario(x[0]) ? 'Já está no seu Armário' : 'O limite desta semana acabou', x[4] === 'eq' && p < pr.c.preco[x[2]] ? pr.c.preco[x[2]] : 0); };
const secao = (titulo, detalhe, corpo, id = 0) => `<section class="dgl-sec"><header>${id ? `<span class="dg-face" data-rosto="${id}"></span>` : ''}<b class="cut">${esc(titulo)}</b><small class="cut">${detalhe}</small></header>${corpo}</section>`;
const prazo = () => { const d = Math.floor(pr.seg / 86400), h = Math.floor(pr.seg % 86400 / 3600); return d ? `${d} ${d > 1 ? 'dias' : 'dia'}` : `${h} h`; };
const nivelTag = id => { const v = venceu(id); return v < 0 ? 'ainda não venceu' : `venceu no ${DIFS[v]}`; };
const VER = {
	vit(prefs, nomes) {
		const eq = ofertas('eq', nomes).filter(x => oferta(x[0]));
		return secao('Só nesta semana', `cinco visuais que não saem em baú nenhum; trocam em ${prazo()}`, `<div class="dgl-vit">${pr.vit.map(id => cartao([id, 'só na loja', -1, true, 'vit'], botao([id, '', -1, true, 'vit']))).join('')}</div>`)
			+ secao(`Peças com ${pr.c.oferta[0]}% de desconto`, `${pr.loja.eq} de ${pr.c.loja_eq[0]} equipamentos comprados nesta semana`, `<div class="dgp-g3">${eq.map(x => cartao(x, botao(x))).join('')}</div>`)
			+ secao('Para levar na próxima luta', 'os mais usados; a lista inteira está em Úteis', `<div class="dgp-g2">${pr.ut.slice(0, 6).map(util).join('')}</div>`);
	},
	eq(prefs, nomes) {
		const l = ofertas('eq', nomes).filter(x => (!prefs.falta || !pr.tem[x[0]]) && (!prefs.posso || (x[3] && precoDe(x) <= pr.seals)));
		return pr.d.map(d => { const m = l.filter(x => x[5] === d[0]); return m.length ? secao(nomes(d[0]), nivelTag(d[0]), `<div class="dgl-tres">${[0, 1, 2].map(t => `<div><small class="dgl-nv">${DIFS[t]}</small>${m.filter(x => x[2] === t).map(x => cartao(x, botao(x))).join('') || '<span class="dgl-nada"></span>'}</div>`).join('')}</div>`, d[0]) : ''; }).join('');
	},
	vis(prefs, nomes) {
		const l = ofertas('vis', nomes).filter(x => (!prefs.falta || !noArmario(x[0])) && (!prefs.posso || (x[3] && precoDe(x) <= pr.seals)));
		return pr.d.map(d => { const m = l.filter(x => x[5] === d[0]), todos = [...d[6].vis, d[6].raro].filter(Boolean); return m.length ? secao(nomes(d[0]), `${todos.filter(noArmario).length} de ${todos.length} no Armário`, `<div class="dgp-vg loja">${m.map(x => cartao(x, botao(x))).join('')}</div>`, d[0]) : ''; }).join('');
	},
	mat(prefs, nomes) {
		const l = ofertas('mat', nomes).filter(x => !prefs.posso || precoDe(x) <= pr.seals);
		return ['Ferreiro', 'Cozinha', 'Alquimia', 'Tecelão'].map(o => { const m = l.filter(x => OFICIO[x[0]] === o); return m.length ? secao(o, 'material dos baús', `<div class="dgp-g2">${m.map(x => cartao(x, botao(x))).join('')}</div>`) : ''; }).join('');
	},
	ut: prefs => secao('Úteis', `cada um tem o seu limite; zera em ${prazo()}`, `<div class="dgp-g2">${pr.ut.filter(x => !prefs.posso || x[2] <= pr.seals).map(util).join('')}</div>`),
};
function util([id, n, preco, limite, ja]) {
	return `<div class="dgp-it dgp-buy dgl-util ${ja >= limite ? 'dim' : ''}">${slot(id, n)}<span class="tx"><b class="cut" title="${esc(nome(id))}">${esc(nome(id))}</b><span class="cut sm" title="${esc(SERVE[id] || '')}">${esc(SERVE[id] || '')}</span></span><small class="num" title="Compras nesta semana">${ja}/${limite}</small>${compra(id, preco, ja < limite, 'O limite desta semana acabou')}</div>`;
}
export function loja(prefs, nomes) {
	const aba = VER[prefs.aba] && pr.vit ? prefs.aba : 'eq', sub = { vit: '', eq: `${pr.loja.eq} de ${pr.c.loja_eq[0]} nesta semana`, vis: 'sem limite', mat: `${pr.loja.mat} de ${pr.c.loja_mat[0]} nesta semana`, ut: '' }[aba], filtra = aba === 'eq' || aba === 'vis';
	const corpo = VER[aba](prefs, nomes);
	return `<div class="dgp-pane">${topo('Loja', sub, aba, prefs, `<span class="dgl-saldo" title="Dungeon Seals, na mochila e na Kafra">${slot(SEAL)}<span><b class="num">${pr.seals.toLocaleString('pt-BR')}</b><small>Seals</small></span></span>`, LOJA)}
	<div class="dgl-filtros"><button class="ui-chip dgp-posso ${prefs.posso ? 'on' : ''}" ${aba === 'vit' ? 'disabled' : ''} title="Mostra só o que cabe nos seus Seals">Dá para comprar</button><button class="ui-chip dgp-falta ${prefs.falta ? 'on' : ''}" ${filtra ? '' : 'disabled'}>Só os que não tenho</button></div>
	<div class="scroll">${corpo || `<div class="ui-empty">${prefs.posso ? 'Nada aqui cabe nos seus Seals com esse filtro.' : 'Você já tem tudo o que há aqui.'}</div>`}</div></div>
	<div class="dg-foot"><span class="dg-why">A peça da loja vem sem afixos; a do baú, com. Carta não vende aqui.</span><button class="ui-btn lg dg-go" data-lado="">Voltar para a dungeon</button></div>`;
}
export function semana(prefs, nomes) {
	const s = pr.sem, n = Math.min(s.n, s.v.length), ok = n >= s.n && !s.pego, aba = ABAS.some(x => x[0] === prefs.aba) ? prefs.aba : 'eq';
	const l = ofertas(aba, nomes).filter(x => x[4] !== 'raro' && (aba !== 'vis' || !prefs.falta || !noArmario(x[0])));
	return `<div class="dgp-pane"><div class="dgp-sem">${Array.from({ length: s.n }, (_x, i) => (s.v[i] ? `<div class="ok"><b class="cut">${esc(nomes(s.v[i]))}</b><span class="sm">vencida</span></div>` : '<div>falta uma</div>')).join('')}</div>
	${topo('Baú da semana', 'escolha um prêmio', aba, prefs, `<button class="ui-chip dgp-falta ${prefs.falta ? 'on' : ''}" ${aba === 'vis' ? '' : 'disabled'}>Só os que não tenho</button>`)}<div class="scroll"><div class="${aba === 'vis' ? 'dgp-vg loja' : 'dgp-g2'}">${l.map(x => cartao(x, `<button class="ui-btn sm" data-escolhe="${x[0]}" ${ok && x[3] ? '' : 'disabled'}>Escolher${aba === 'mat' ? ` ${pr.c.semana_mat[0]}` : ''}</button>`)).join('') || '<div class="ui-empty">Você já tem todos os visuais das dungeons.</div>'}</div></div></div>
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
