/**
 * UI/Components/CraftKit/OficioKit.js — peças de tela das janelas de ofício com nível da conta (Cozinha e Alquimia). Instalado por scripts/mochila/alquimia.py.
 * A janela põe `OficioKit.CSS` junto da CSS dela. As contas de produção ficam no CraftKit.js; o par no servidor é o craft.hpp do Midgard.
 *
 *   OficioKit.topo(nome, mesa = true)           HTML do nível (círculo e barra de EXP) e, com `mesa`, dos seis espaços de buff, em tamanho fixo
 *   OficioKit.nivel(raiz, { lv, next, exp, titulo })   desenha o nível; next = [dentro do nível, o que ele pede ou 0]
 *   OficioKit.mesa(raiz, nameOf)                desenha os espaços (CozinhaMesa); chame no Mesa.onChange e a cada 10 s com a janela aberta
 *   OficioKit.estrelas(n)                       cinco estrelas, n acesas
 *   OficioKit.tecnicas(lista, nivel)            lista de [nível, nome, texto], com as aprendidas marcadas
 *   OficioKit.npc(info, { quem, fazer, admin })   NPC do ofício (#1437). info = "npc" da lista do servidor. null = pode fabricar; senão { botao, texto }: o botão
 *       principal (abre o mapa dele no Atlas, por data-map) e o aviso para o lugar do resultado
 *   await OficioKit.semExp(win, jobs, C, cfg)   pergunta antes de fazer o que não vai dar EXP (#1484). true = pode fazer (nada a perguntar, ou o jogador confirmou)
 *       jobs = [[receita, vezes]]; C = a conta da janela (plan, most); cfg = { usar } do servidor. A conta é o noExp do CraftKit.js
 *   OficioKit.quantidades([1, 10], n, r, most)   botões de quantidade em tamanho fixo (data-n): as fixas, "Com EXP" e "Máximo", cada um com o número dele (#1497)
 *   OficioKit.quanto(valor, r, C)               a quantidade do botão clicado (o data-n)
 *   OficioKit.cacar({ request, redraw, vivo, feito })   aba "Onde caçar": { html(receita, n, falta, tudo, vazio), pedir(ids), limpar() }
 *       request = o da janela; redraw() redesenha a aba; vivo() = aba à mostra?; feito(id) = onde se faz o que não cai de monstro, ou ''
 *       falta/tudo = { item: qtd } do que falta e do que a receita gasta inteira; vazio = o que a receita não tem quem dê
 */
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { MAX_USES, expUses, noExp } from 'UI/Components/CraftKit/CraftKit.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import Mesa, { SLOTS } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';

const plain = id => ({ ITID: id, IsIdentified: 1 });
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const label = id => esc(itemName(plain(id)));
const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
const slot = id => `<span class="islot" data-slot="${id}"></span>`;
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const SEATS = [1, 2, 3, 5, 6, 4];

const CSS = `
.ck-lv { flex: none; width: 46px; height: 46px; display: grid; place-content: center; text-align: center; border-radius: 50%; border: 2px solid var(--ui-gold); background: radial-gradient(circle, color-mix(in srgb, var(--ui-mod) 34%, transparent), transparent 72%); }
.ck-lv small { display: block; font-size: calc(var(--ui-fs) - 4px); line-height: 1; color: var(--ui-tx-2); }
.ck-lv b { font: bold calc(var(--ui-fs) + 5px)/1.1 var(--ui-font); color: var(--ui-gold); font-variant-numeric: tabular-nums; }
.ck-exp { flex: 0 1 240px; min-width: 200px; display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; }
.ck-exp .ck-name { font-weight: 600; color: var(--ui-tx); overflow: hidden; text-overflow: ellipsis; }
.ck-exp .ck-num { color: var(--ui-tx-2); font-variant-numeric: tabular-nums; }
.ck-exp .ui-progress { grid-column: 1 / 3; }
.ck-mesa { flex: none; display: flex; gap: 3px; }
.ck-seat { width: 40px; text-align: center; }
.ck-seat .islot { width: 30px; height: 30px; margin: 0 auto; border-style: dashed; opacity: .6; }
.ck-seat.on .islot { border-style: solid; border-color: var(--ui-ok); opacity: 1; }
.ck-seat .islot > img.is-img { width: 24px; height: 24px; }
.ck-seat small { display: block; height: 14px; line-height: 14px; font-size: calc(var(--ui-fs) - 3px); color: var(--ui-tx-3); white-space: nowrap; font-variant-numeric: tabular-nums; }
.ck-seat.on small { color: var(--ui-ok); }
.ck-qty button { padding: 0 5px; }
.ck-qty .num { width: calc(var(--ui-fs) * 7.7); font-variant-numeric: tabular-nums; }
.ck-qty .num b { color: var(--ui-tx); }
.ck-qty .none b { color: var(--ui-warn); }
.ck-stars { font-size: calc(var(--ui-fs) - 1px); font-weight: normal; color: var(--ui-line-2); letter-spacing: 1px; }
.ck-stars b { color: var(--ui-gold); }
.ck-tec { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 4px 10px 4px 6px; border-top: 1px solid var(--ui-line); opacity: .5; }
.ck-tec.on { opacity: 1; }
.ck-tec .lv { flex: none; width: 26px; text-align: center; font-size: calc(var(--ui-fs) - 2px); font-weight: 600; color: var(--ui-gold); font-variant-numeric: tabular-nums; }
.ck-tec.on .lv::after { content: '✓'; display: block; color: var(--ui-ok); }
.ck-tec div { min-width: 0; }
.ck-tec b, .ck-tec small { display: block; line-height: 1.3; }
.ck-tec small { color: var(--ui-tx-2); }
.ck-head { display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 12px; border-radius: min(8px, var(--ui-r-max, 99px)); border: 1px solid var(--ui-line); background: var(--ui-tile); }
.ck-head small { display: block; color: var(--ui-tx-2); }
.ck-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.ck-need { height: 88px; overflow: auto; padding: 5px; border-radius: min(6px, var(--ui-r-max, 99px)); background: var(--ui-well); align-content: flex-start; }
.ck-chips .chip { display: inline-flex; align-items: center; gap: 5px; height: 36px; padding: 0 4px; border-radius: min(6px, var(--ui-r-max, 99px)); background: var(--ui-tile); border: 1px solid var(--ui-line); }
.ck-chips .chip.shop { border-style: dashed; }
.ck-chips .islot { width: 28px; height: 28px; }
.ck-chips .islot > img.is-img { width: 22px; height: 22px; }
.ck-chips b { min-width: 22px; font-variant-numeric: tabular-nums; color: var(--ui-tx); }
.ck-hunt { flex: 1 1 0 !important; min-height: 0; overflow: auto; background: var(--ui-panel); border: 1px solid var(--ui-line); border-radius: min(6px, var(--ui-r-max, 99px)); }
.ck-hunt tr[data-map] { cursor: pointer; }
.ck-hunt tr[data-map]:hover { background: var(--ui-tile); }
.ck-hunt small { color: var(--ui-tx-3); }
.ck-hunt td.r { font-variant-numeric: tabular-nums; }
.ck-foot { height: 46px; overflow: auto; padding: 5px 9px; border-radius: min(5px, var(--ui-r-max, 99px)); background: var(--ui-well); color: var(--ui-tx-2); line-height: 1.5; }
.ck-foot b { color: var(--ui-tx); }
`;

const topo = (nome, mesa = true) => `<div class="ck-lv" title="Nível de ${nome} da conta"><small>Nível</small><b>–</b></div><div class="ck-exp"><span class="ck-name">${nome}</span><span class="ck-num"></span><div class="ui-progress exp"><i></i></div></div>
	${mesa ? `<div class="ck-mesa">${SEATS.map(n => `<span class="ck-seat" data-seat="${n}"><span class="islot"></span><small></small></span>`).join('')}</div>` : ''}`;
function nivel(raiz, { lv, next: [into, need], exp, titulo }) {
	set(raiz.querySelector('.ck-lv b'), String(lv));
	set(raiz.querySelector('.ck-name'), titulo);
	set(raiz.querySelector('.ck-num'), need ? `${fmt(into)} / ${fmt(need)} EXP` : `${fmt(exp)} EXP · nível máximo`);
	raiz.querySelector('.ck-exp .ui-progress').style.setProperty('--v', `${need ? into / need * 100 : 100}%`);
}
/** Só muda o que mudou. */
function mesa(raiz, nameOf = id => itemName(plain(id))) {
	for (const seat of raiz.querySelectorAll('.ck-seat')) {
		const n = +seat.dataset.seat, now = Mesa.active(n), item = now ? String(now.item) : '', box = seat.firstElementChild;
		if (seat.dataset.item !== item) {
			seat.dataset.item = item;
			box.replaceChildren();
			if (now) ItemSlot.fill(box, plain(now.item), { count: 0 });
			seat.classList.toggle('on', !!now);
		}
		set(seat.lastElementChild, now ? Mesa.leftText(now.end - Date.now()) : 'livre');
		seat.title = `${SLOTS[n]}: ${now ? nameOf(now.item) : 'livre'}${Mesa.GRUPO.has(n) ? '. Vale para os seus personagens no mapa' : ''}`;
	}
}
const estrelas = n => `<span class="ck-stars" title="${n} de 5 estrelas"><b>${'★'.repeat(n)}</b>${'★'.repeat(5 - n)}</span>`;
const tecnicas = (lista, lv) => lista.map(([n, name, text]) => `<div class="ck-tec ${lv >= n ? 'on' : ''}"><span class="lv">${n}</span><div><b>${name}</b><small>${text}</small></div></div>`).join('');

// ---------------------------------------------------------------- só com o NPC (#1437)
function npc(info, { quem, fazer, admin }) {
	if (!info?.on || info.ok) return null;
	if (!info.l.length) return { botao: `<button class="ui-btn lg pri main" disabled>Nenhum ${quem} no mundo</button>`,
		texto: admin ? `Para ${fazer}, falta um NPC ${quem}: marque o ofício em Esc → Editor de NPCs, na aba O que faz. Ou desligue a exigência em Configurar.` : `Só dá para ${fazer} com um NPC ${quem}, e não há nenhum agora.` };
	const [name, map, x, y] = info.l[0];
	return { botao: `<button class="ui-btn lg pri main" data-map="${esc(map)}" title="Abre o mapa dele no Atlas, com o teleporte">Ver onde está o ${quem}</button>`,
		texto: `Daqui você só planeja. Para ${fazer}, fale com <b>${esc(name)}</b> em ${esc(mapLabel(map))} (${x}, ${y}) e fique perto${info.l.length > 1 ? `. Há mais ${info.l.length - 1} ${quem}${info.l.length > 2 ? 's' : ''}` : ''}.` };
}

// ---------------------------------------------------------------- onde caçar
/**
 * Junta o que falta com os mapas que dão cada item. need = { item: qtd }; drops = Map(item -> [[mapa, por 100 abates ×1000]]).
 * -> [{ map, items: [item], kills }] do que resolve mais materiais para o que resolve menos; kills = abates para juntar todos eles ali.
 */
export function huntPlan(need, drops) {
	const maps = new Map();
	for (const [id, q] of Object.entries(need)) for (const [map, per] of drops.get(+id) || []) {
		if (per <= 0) continue;
		if (!maps.has(map)) maps.set(map, { map, items: [], kills: 0 });
		const m = maps.get(map);
		m.items.push(+id);
		m.kills = Math.max(m.kills, Math.ceil(q * 100000 / per));
	}
	return [...maps.values()].sort((a, b) => b.items.length - a.items.length || a.kills - b.kills);
}
const TTL = 300000;
function cacar({ request, redraw, vivo, feito = () => '' }) {
	let drops = new Map(), at = 0, bad = false, busy = 0, epoch = 0;
	/** Pede ao Atlas os mapas de cada material que ainda não veio. */
	async function pedir(ids) {
		if (Date.now() - at > TTL) { drops = new Map(); at = Date.now(); }
		const want = ids.filter(id => !drops.has(id));
		if (!want.length || busy) return;
		const mine = ++epoch, book = drops;
		busy = mine;
		bad = false;
		await Promise.all(want.map(async id => { try { book.set(id, await request(`item ${id}`, 'atlasui')); } catch (_e) { bad = true; } }));
		if (busy === mine) busy = 0;
		if (vivo()) redraw();
	}
	function html(item, n, lack, all) {
		const have = !Object.keys(lack).length, need = have ? all : lack, ids = Object.keys(need).map(Number);
		const ready = ids.every(id => drops.has(id)), plan = ready ? huntPlan(need, drops).slice(0, 40) : [], lonely = ready ? ids.filter(id => !drops.get(id).length) : [];
		const where = id => feito(id) || 'compre no NPC ou no Mercado';
		return `<div class="ck-head">${slot(item)}<div><b>${label(item)} ×${fmt(n)}</b><small>${have ? 'Você já tem tudo. Abaixo, o que a receita gasta e onde repor.' : `${ids.length === 1 ? 'Falta 1 material' : `Faltam ${ids.length} materiais`}, já contando os intermediários.`}</small></div></div>
			<div class="ck-need ck-chips">${ids.map(id => `<span class="chip ${lonely.includes(id) ? 'shop' : ''}" title="${label(id)}${lonely.includes(id) ? `: não cai de monstro; ${where(id)}` : ''}">${slot(id)}<b>${fmt(need[id])}</b></span>`).join('')}</div>
			<div class="ck-hunt">${!ready ? `<div class="ui-empty">${bad ? '<button class="ui-btn" data-act="drops">Sem resposta do servidor. Clique aqui para tentar de novo ↻</button>' : 'Procurando os mapas…'}</div>` : plan.length ? `<table class="ui-table"><thead><tr><th>Mapa</th><th>O que dá</th><th class="r" title="Abates, em média, para juntar tudo o que o mapa dá, com os seus bônus de drop">Abates</th></tr></thead><tbody>${
				plan.map(m => `<tr data-map="${m.map}"><td><b>${esc(mapLabel(m.map))}</b><br><small>${m.map}</small></td><td><span class="ck-chips">${m.items.map(id => `<span class="chip" title="${label(id)}">${slot(id)}</span>`).join('')}</span></td><td class="r">${fmt(m.kills)}</td></tr>`).join('')}</tbody></table>`
				: '<div class="ui-empty">Nada disso cai de monstro.</div>'}</div>
			<div class="ck-foot">${lonely.length ? `<b>Não caem de monstro:</b> ${lonely.map(id => `${label(id)} (${where(id)})`).join(', ')}.` : 'Clique num mapa para abrir a ficha dele no Atlas, com o teleporte.'}</div>`;
	}
	return { html, pedir, limpar: () => { drops = new Map(); busy = 0; ++epoch; } };
}

function quantidades(list, n, r, most) {
	const uses = expUses(r), none = !uses, all = uses === Infinity;
	const tip = !r.exp ? 'Esta receita não dá EXP' : all ? 'Sem limite: todas dão EXP ao fazer' : `Sem usar: ${fmt(r.pend)} de ${fmt(r.room)}. ${none ? 'Use alguns para voltar a ganhar EXP ao fazer' : `Dá para fazer mais ${fmt(uses)} ganhando EXP. Clique para pôr essa quantidade`}`;
	return `<span class="ui-seg ck-qty">${list.map(k => `<button data-n="${k}" class="${n === k ? 'on' : ''}">${k}</button>`).join('')}<button class="num ${none && r.exp ? 'none' : ''}" data-n="xp" title="${tip}" ${none || all ? 'disabled' : ''}>Com EXP <b>${!r.exp ? '–' : all ? 'todas' : fmt(uses)}</b></button><button class="num" data-n="max" title="Quantas vezes o material que você tem dá para fazer. Clique para pôr essa quantidade">Máximo <b>${most >= MAX_USES ? '30 mil+' : fmt(most)}</b></button></span>`;
}
const quanto = (value, r, C) => value === 'max' ? Math.max(1, C.most(r)) : value === 'xp' ? expUses(r) : +value;

/** Confirmação antes de fazer além do limite de feitos sem usar. Só a EXP de fazer some: a de usar continua, e o texto diz isso. */
async function semExp(win, jobs, C, cfg) {
	const list = noExp(jobs, C);
	if (!list.length) return true;
	const none = list.length === new Set(jobs.map(([r]) => r)).size && list.every(x => !x.give), name = r => itemName(plain(r.item));
	const line = ({ r, times, give }) => `${name(r)} ×${fmt(times)}: ${give ? `só ${give === 1 ? 'a primeira vez dá' : `as primeiras ${fmt(give)} vezes dão`} EXP ao fazer` : 'nenhuma EXP ao fazer'}. Sem usar: ${fmt(r.pend)} (limite: ${fmt(r.room)}).`;
	return UiTheme.winConfirm(win, {
		title: none ? 'Fazer sem ganhar EXP?' : 'Parte não vai dar EXP. Fazer assim mesmo?',
		text: [...list.slice(0, 5).map(line), list.length > 5 && `E mais ${fmt(list.length - 5)} da fila.`, `Use os que já fez para abrir lugar.${cfg?.usar ? ' Usar sempre dá EXP, inclusive os que você fizer agora.' : ''}`],
		ok: 'Fazer assim mesmo',
	});
}

export default { CSS, topo, nivel, mesa, estrelas, tecnicas, npc, cacar, quantidades, quanto, semExp, huntPlan };
