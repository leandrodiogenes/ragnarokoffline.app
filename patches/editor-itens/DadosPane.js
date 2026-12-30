/**
 * DadosPane — aba Dados do Editor de itens (#936): o resto do item_db, ao vivo (tipo, posição, peso, preços, ATK/MATK/DEF, alcance,
 * slots, níveis, sexo, refinável, grau, restrições de troca e quem equipa). Prévia aprovada: ro-source/docs/editor-itens/preview.html.
 *
 * - O servidor manda na ficha `dt` (como está agora) e `dt0` (o original do item_db); o rascunho guarda só o que difere do original
 *   no campo `x` ("t.5_l.256_j0.-1", ItemEditLive.dataText). Salvar é o da janela; Voltar ao original da janela também volta isto.
 * - Cada campo tem um ↺ (lugar reservado: aparece só quando o campo difere do original, sem mexer em nada).
 * - Quem equipa: as famílias do ItemMeta.FAMILIES (bits do class_base do rAthena, iguais aos do gerador do ItemMeta) e as classes
 *   (normais, transcendentais, bebês, 3ª, 4ª: class_upper).
 *
 * - Mercado (#1072), só item criado no editor: ligar grava o preço de referência no campo `mk`; a sugestão e quantos aparecem por dia vêm
 *   do servidor (`mercado <id>`), com os drops já salvos.
 *
 * - Tipo da carta (#1699): campo `ct` (0 automático, 1 normal, 2 chefe, 3 MVP), que manda no Álbum; `tier` da ficha = como ela conta agora.
 *
 *   const pane = DadosPane.create(ctx);   pane.paint();
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemEditLive from './ItemEditLive.js';

const TYPES = [[0, 'Cura'], [2, 'Usável'], [11, 'Usável (com espera)'], [3, 'Diversos'], [4, 'Armadura'], [5, 'Arma'], [6, 'Carta'], [7, 'Ovo de mascote'],
	[8, 'Acessório de mascote'], [10, 'Munição'], [12, 'Equipamento sombrio'], [18, 'Cash']];
const WEAPON_PT = ['Punho', 'Adaga', 'Espada', 'Espada de duas mãos', 'Lança', 'Lança de duas mãos', 'Machado', 'Machado de duas mãos', 'Maça',
	'Maça de duas mãos', 'Cajado', 'Arco', 'Soqueira', 'Instrumento', 'Chicote', 'Livro', 'Katar', 'Revólver', 'Rifle', 'Metralhadora', 'Escopeta',
	'Lança-granadas', 'Shuriken Huuma', 'Cajado de duas mãos'];
const AMMO_PT = ['—', 'Flecha', 'Adaga de arremesso', 'Bala', 'Cartucho', 'Granada', 'Shuriken', 'Kunai', 'Bala de canhão', 'Arremesso'];
const subOptions = t => (t === 5 ? WEAPON_PT : t === 10 ? AMMO_PT : t === 6 ? ['Carta', 'Encantamento'] : null);
// Posição em tabela: uma linha por lugar do corpo, colunas Equipamento | Visual (costume) | Sombra (0 = não existe ali)
const LOC_ROWS = [
	['Cabeça: topo', 0x100, 0x400, 0], ['Cabeça: meio', 0x200, 0x800, 0], ['Cabeça: baixo', 0x1, 0x1000, 0],
	['Armadura', 0x10, 0, 0x10000], ['Capa', 0x4, 0x2000, 0], ['Calçado', 0x40, 0, 0x80000],
	['Mão direita (arma)', 0x2, 0, 0x20000], ['Mão esquerda (escudo)', 0x20, 0, 0x40000],
	['Acessório direito', 0x8, 0, 0x100000], ['Acessório esquerdo', 0x80, 0, 0x200000], ['Munição', 0x8000, 0, 0],
];
const locCell = bit => (bit ? `<label class="ui-check dlc"><input type="checkbox" class="ie-dl" data-bit="${bit}"><i></i></label>` : '<span class="dln">—</span>');
const TO_COSTUME = [[0x100, 0x400], [0x200, 0x800], [0x1, 0x1000], [0x4, 0x2000]];
// Um item é de um grupo só: equipamento, visual ou sombra. Misturado, o servidor o põe nos dois lugares e soma os bônus duas vezes.
const GROUPS = { e: LOC_ROWS.reduce((m, r) => m | r[1], 0), c: LOC_ROWS.reduce((m, r) => m | r[2], 0x4000), s: LOC_ROWS.reduce((m, r) => m | r[3], 0) };
const groupOf = bit => (bit & GROUPS.c ? 'c' : bit & GROUPS.s ? 's' : 'e');
const mixed = l => Object.values(GROUPS).filter(g => l & g).length > 1;
const SHADOW = 12;   // só o tipo Equipamento sombrio usa as posições de sombra (regra do item_db)
const NUMS = [
	['w', 'Peso', 'Peso do jogo (10 = 1,0)', 0.1], ['b', 'Preço de compra (zeny)', 'O que a loja de NPC cobra'], ['s', 'Preço de venda (zeny)', 'O que o NPC paga'],
	['a', 'ATK', 'Ataque da arma (ou da munição)'], ['m', 'MATK', 'Ataque mágico da arma'], ['d', 'DEF', 'Defesa do equipamento'],
	['r', 'Alcance', 'Alcance da arma em células'], ['sl', 'Slots de carta', '0 a 4'], ['el', 'Nível mínimo', '0 = sem exigência'],
	['ex', 'Nível máximo', '0 = sem teto'], ['wl', 'Nível de arma', '1 a 5'], ['al', 'Nível de armadura', '1 a 2'],
];
const TRADE = [[1, 'jogar no chão'], [2, 'negociar'], [4, 'negociar com parceiro'], [8, 'vender ao NPC'], [16, 'pôr no carrinho'],
	[32, 'guardar na Kafra'], [64, 'guardar no armazém do clã'], [128, 'enviar por correio'], [256, 'leiloar']];
const UPPER = [[1, 'Normais'], [2, 'Transcendentais'], [4, 'Bebês'], [8, '3ª classe'], [16, '3ª trans.'], [32, '3ª bebê'], [64, '4ª classe']];
// ordem do campo `x` (a mesma do servidor)
const ORDER = ['t', 'st', 'l', 'w', 'b', 's', 'a', 'm', 'd', 'r', 'sl', 'el', 'ex', 'wl', 'al', 'sx', 'rf', 'gr', 'tr', 'j0', 'j1', 'j2', 'cu', 'mk', 'ct'];
const MK_MAX = 2e9, fmt = n => Number(n).toLocaleString('pt-BR');
const perDay = n => (n >= 1 ? `cerca de ${fmt(n >= 10 ? Math.round(n) : Math.round(n * 10) / 10)} por dia` : `um a cada ${fmt(Math.round(1 / n))} dias`);

export const HTML = `<div class="pane dpane" data-p="dados" hidden>
	<div class="col grow">
		<div class="dhead"><span class="hint ie-dnote">Dados do servidor (item_db). Mudar aqui vale na hora, como os bônus; quem está com o item recebe a mochila de novo.</span>
			<span class="grow"></span><button class="ui-btn sm ghost ie-dreset" title="Volta todos os campos desta aba ao item_db (só no rascunho; vale ao Salvar)">Dados originais</button></div>
		<div class="dgrid">
			<div class="ui-card"><h3 class="ui-sec">Tipo e posição</h3><div class="ui-card-body dform">
				<div class="df" data-k="t"><label>Tipo</label><span class="ui-select"><select class="ie-d" data-k="t">${TYPES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="df" data-k="st"><label>Subtipo</label><span class="ui-select"><select class="ie-d" data-k="st"></select></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="df" data-k="ct"><label title="Como a carta conta no Álbum e nos combos">Tipo da carta</label><span class="ui-select"><select class="ie-d" data-k="ct"><option value="0">Automático</option><option value="1">Normal</option><option value="2">Chefe</option><option value="3">MVP</option></select></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="hint ie-ctn">&nbsp;</div>
				<div class="df" data-k="sx"><label>Sexo</label><span class="ui-select"><select class="ie-d" data-k="sx"><option value="2">Ambos</option><option value="0">Só feminino</option><option value="1">Só masculino</option></select></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="dloc" data-k="l"><div class="dlh"><label>Posição</label><span class="grow"></span>
					<button class="ui-btn sm ghost ie-dcos" title="Cabeça e capa viram as posições de visual (costume)">Virar visual</button>
					<button class="ui-btn sm ghost ie-dequ" title="As posições de visual viram as de equipamento">Virar equipamento</button><button class="dr" title="Voltar ao original">↺</button></div>
					<div class="dltab"><span class="dlh2"></span><span class="dlh2">Equipamento</span><span class="dlh2">Visual</span><span class="dlh2">Sombra</span>
						${LOC_ROWS.map(([l, e, c, s]) => `<span class="dll">${l}</span>${locCell(e)}${locCell(c)}${locCell(s)}`).join('')}</div>
					<div class="hint ie-dlnote">&nbsp;</div>
				</div>
			</div></div>
			<div class="ui-card"><h3 class="ui-sec">Números</h3><div class="ui-card-body dnums">
				${NUMS.map(([k, l, t, step]) => `<div class="df" data-k="${k}"><label title="${t}">${l}</label><input class="ui-input ie-d" data-k="${k}" type="number" min="0" step="${step || 1}" title="${t}"><button class="dr" title="Voltar ao original">↺</button></div>`).join('')}
			</div></div>
			<div class="ui-card dmk"><h3 class="ui-sec">Mercado</h3><div class="ui-card-body">
				<label class="ui-switch" title="Outros personagens passam a vender e comprar este item no Mercado Central, e você também"><input type="checkbox" class="ie-mk"><i></i>Vender no Mercado</label>
				<div class="df"><label title="O preço sobe e desce em volta deste valor">Preço de referência</label><input class="ui-input ie-mkp" inputmode="numeric" maxlength="13"><span class="ui-muted">z</span><button class="ui-btn sm ie-mks" title="Itens do mesmo tipo que aparecem mais ou menos o mesmo tanto">Usar o sugerido</button></div>
				<div class="hint ie-mkn"></div>
			</div></div>
			<div class="ui-card"><h3 class="ui-sec">Quem equipa</h3><div class="ui-card-body">
				<div class="df wide" data-k="j"><label>Famílias</label><span class="grow"></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="chips ie-djobs"><button class="ui-chip" data-all="1" title="Todas as classes (inclusive Novice)">Todas</button>${ItemMeta.FAMILIES.map(f => `<button class="ui-chip" data-fam="${f.key}">${f.name}</button>`).join('')}</div>
				<div class="hint">Família marcada = a classe e as evoluções dela. Para só a 2ª classe (ex.: Knight sem Crusader), mantenha o original.</div>
				<div class="df wide" data-k="cu"><label>Classes</label><span class="grow"></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="chips ie-dupper">${UPPER.map(([b, l]) => `<button class="ui-chip" data-up="${b}">${l}</button>`).join('')}</div>
			</div></div>
			<div class="ui-card"><h3 class="ui-sec">Regras</h3><div class="ui-card-body">
				<div class="df wide" data-k="rf"><label class="ui-switch"><input type="checkbox" class="ie-dsw" data-k="rf"><i></i>Refinável</label><span class="grow"></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="df wide" data-k="gr"><label class="ui-switch"><input type="checkbox" class="ie-dsw" data-k="gr"><i></i>Tem grau (Gradable)</label><span class="grow"></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="df wide" data-k="tr"><label>Não pode</label><span class="grow"></span><button class="dr" title="Voltar ao original">↺</button></div>
				<div class="dtr">${TRADE.map(([b, l]) => `<label class="ui-check"><input type="checkbox" class="ie-dtr" data-bit="${b}"><i></i>${l}</label>`).join('')}</div>
			</div></div>
		</div>
	</div>
</div>`;

export const CSS = `
.dpane .col{overflow:auto}
.dhead{display:flex;align-items:center;gap:8px;flex:none;height:30px}
.dhead .hint{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dhead .grow{flex:1}
.dgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:var(--ui-gap);align-items:start}
.dform,.dnums{display:flex;flex-direction:column;gap:6px}
.dnums{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px 12px}
.df{display:flex;align-items:center;gap:6px;min-height:28px}
.df>label{flex:none;width:110px;color:var(--ui-tx-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dnums .df>label{width:auto;flex:1;min-width:0}
.df .ui-select,.df>input{flex:1;min-width:0}
.dnums .df>input{flex:none;width:90px;font-variant-numeric:tabular-nums}
.df.wide>label{width:auto}
.df .grow,.dlh .grow{flex:1}
.dr{all:unset;flex:none;width:18px;text-align:center;cursor:pointer;color:var(--ui-ac);visibility:hidden}
.df.chg .dr,.dloc.chg .dr{visibility:visible}
.df.chg>label,.dloc.chg .dlh>label{color:var(--ui-ac)}
.dloc{display:flex;flex-direction:column;gap:4px;margin-top:4px}
.dlh{display:flex;align-items:center;gap:6px}
.dlh>label{color:var(--ui-tx-2)}
.dltab{display:grid;grid-template-columns:minmax(130px,1fr) repeat(3,82px);align-items:center;row-gap:1px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);overflow:hidden}
.dltab>*{padding:2px 8px;min-height:22px;display:flex;align-items:center}
.dltab>.dlh2{background:var(--ui-well);color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);justify-content:center}
.dltab>.dlh2:first-child{justify-content:flex-start}
.dltab>.dll{color:var(--ui-tx-2)}
.dltab>.dlc,.dltab>.dln{justify-content:center}
.dltab>.dln{color:var(--ui-tx-3)}
.dltab>:nth-child(8n+5),.dltab>:nth-child(8n+6),.dltab>:nth-child(8n+7),.dltab>:nth-child(8n+8){background:var(--ui-tile)}
.ie-dlnote{min-height:2.8em}
.ie-dlnote.w{color:var(--ui-warn)}
.dtr{display:grid;grid-template-columns:1fr 1fr;gap:4px 10px}
.ie-djobs,.ie-dupper{margin:2px 0 6px}
.dmk .df>input{text-align:right;font-variant-numeric:tabular-nums}.dmk .df .ui-btn{flex:none}
.dmk .df{margin:6px 0}.dmk .df>label{width:auto}
.ie-mkn{height:4.3em;overflow:hidden}
.ie-ctn{height:2.8em;overflow:hidden}
.ie-mkn.w{color:var(--ui-warn)}
`;

export function create(ctx) {
	const { $, $$, toast } = ctx;
	const d0 = () => { const f = ctx.ficha(); return f && f.id === ctx.sel() && f.dt0 ? f.dt0 : null; };
	const over = () => ItemEditLive.dataOf(ctx.draft()?.x || '');
	const val = k => { const o = over(); return k in o ? o[k] : d0()?.[k]; };
	function set(k, v) {
		const d = ctx.draft(), base = d0();
		if (!d || !base) return;
		const o = over();
		if (Number(v) === Number(base[k])) delete o[k];
		else o[k] = Math.trunc(Number(v));
		const sorted = Object.fromEntries(ORDER.filter(x => x in o).map(x => [x, o[x]]));
		d.x = ItemEditLive.dataText(sorted);
		paint();
		ctx.changed();
	}
	function setMany(pairs) {
		const d = ctx.draft(), base = d0();
		if (!d || !base) return;
		const o = over();
		for (const [k, v] of pairs) {
			if (Number(v) === Number(base[k])) delete o[k];
			else o[k] = Math.trunc(Number(v));
		}
		d.x = ItemEditLive.dataText(Object.fromEntries(ORDER.filter(x => x in o).map(x => [x, o[x]])));
		paint();
		ctx.changed();
	}
	// famílias: bit da família nos 3 índices do class_base (Novice só no 0, Super Novice só no 1), como o ItemMeta.famOk
	const famBits = f => {
		const bit = 2 ** (f.mapid & 0xff);
		return f.key === 'NOVICE' ? [bit, 0, 0] : f.key === 'SUPER_NOVICE' ? [0, bit, 0] : [bit, bit, bit];
	};
	const ALL_FAM = ItemMeta.FAMILIES.reduce((a, f) => famBits(f).map((b, i) => a[i] + (Math.floor(a[i] / b) % 2 ? 0 : b)), [0, 0, 0]);
	const jobs = () => ['j0', 'j1', 'j2'].map(k => Number(val(k)));
	const has = (n, bit) => n < 0 || Math.floor(n / bit) % 2 === 1;
	const famOn = f => famBits(f).some((b, i) => b && has(jobs()[i], b));

	// Mercado: a resposta vale para aquela versão do item (drops e estado salvos)
	let mk = null, mkKey = '', mkOld = 0;
	const made = () => !!ctx.ficha()?.novo;
	async function askMarket() {
		const f = ctx.ficha(), key = `${ctx.sel()}|${f?.v}|${f?.dh}|${f?.novo?.st}`;
		if (key === mkKey) return;
		mkKey = key;
		mk = null;
		try { const got = JSON.parse(String(await ctx.call(`mercado ${ctx.sel()}`))); if (key === mkKey) mk = got; }
		catch (error) { if (key === mkKey) mk = { erro: error.message || String(error) }; }
		if (key === mkKey) paintMarket();
	}
	function paintMarket() {
		const base = d0(), ok = !!base && !!ctx.draft(), can = ok && made() && 'mk' in base, price = can ? Number(val('mk')) : 0, box = $('.ie-mkp'), note = $('.ie-mkn');
		if (can && ctx.visible()) askMarket();
		const locked = can && !!(Number(val('tr')) & 2), off = ctx.ficha()?.novo?.st === 2, ready = mk && !mk.erro;
		$('.ie-mk').disabled = !can || (!price && !ready);
		$('.ie-mk').checked = price > 0;
		box.disabled = !price;
		if (box !== ctx.focused()) box.value = price ? fmt(price) : '';
		$('.ie-mks').disabled = !price || !ready || price === mk.p;
		const how = !ready ? '' : mk.lam > 0 ? `Pelos drops salvos, aparece ${perDay(mk.lam)}.` : 'Nenhum monstro em mapa derruba este item: ele entra no Mercado, mas sem ofertas.';
		note.classList.toggle('w', !!price && (locked || off || (ready && !mk.lam)));
		note.textContent = !ok ? '' : !made() ? 'Só para item criado por você. Os do jogo já estão no Mercado.'
			: !can ? 'O servidor ainda não tem esta opção.'
				: locked ? 'Este item não pode ser negociado (veja Regras): ele não vai ao Mercado.'
					: off ? 'Item desativado: fora do Mercado até você reativar.'
						: mk?.erro ? `Não consegui a sugestão: ${mk.erro}`
							: !ready ? 'Calculando a sugestão…'
								: `${how} Preço sugerido: ${fmt(mk.p)} z.${mk.on && price ? ` No Mercado agora: ${fmt(mk.P)} z, ${mk.n ? `${fmt(mk.n)} à venda` : 'nenhum à venda'}.` : price ? ' Vale ao Salvar.' : ''}`;
	}
	function paint() {
		paintMarket();
		const base = d0(), dr = ctx.draft();
		const ok = !!base && !!dr;
		$$('.dpane .ie-d, .dpane .ie-dl, .dpane .ie-dsw, .dpane .ie-dtr, .dpane .ie-djobs button, .dpane .ie-dupper button, .ie-dcos, .ie-dequ, .ie-dreset').forEach(c => (c.disabled = !ok));
		$('.ie-dnote').textContent = !ctx.sel() ? ' ' : !ok ? 'Lendo o servidor…'
			: `Dados do servidor (item_db, AegisName ${ctx.ficha().aegis}). Mudar aqui vale na hora, como os bônus; quem está com o item recebe a mochila de novo.`;
		if (!ok) return;
		const o = over();
		const t = Number(val('t'));
		$('.ie-d[data-k="t"]').value = String(t);
		const subs = subOptions(t), sub = $('.ie-d[data-k="st"]');
		const want = subs ? subs.map((l, i) => `<option value="${i}">${l}</option>`).join('') : '<option value="0">—</option>';
		if (sub.dataset.for !== String(t)) { sub.innerHTML = want; sub.dataset.for = String(t); }
		sub.value = String(val('st'));
		sub.disabled = !subs;
		const card = t === 6 && Number(val('st')) !== 1 && 'ct' in base, ct = Number(val('ct')) || 0, tier = ctx.ficha().tier, KIND = ['', 'normal', 'de chefe', 'de MVP'];
		$('.ie-d[data-k="ct"]').value = String(ct);
		$('.ie-d[data-k="ct"]').disabled = !card;
		$('.ie-ctn').textContent = !('ct' in base) ? 'Tipo da carta: o servidor ainda não tem esta opção.' : !card ? 'Só para cartas.'
			: ct !== Number(ctx.ficha().dt?.ct) ? 'Muda no Álbum e nos combos ao Salvar.'
				: `${tier ? `No Álbum conta como carta ${KIND[tier]}.` : 'Ainda não está no Álbum.'}${ct ? '' : ' Automático: pelo monstro que a derruba; sem monstro, normal.'}`;
		$('.ie-d[data-k="sx"]').value = String(val('sx'));
		for (const [k, , , step] of NUMS) {
			const el = $(`.ie-d[data-k="${k}"]`);
			const v = k === 'w' ? Number(val(k)) / 10 : Number(val(k));
			if (el !== ctx.focused() || Number(el.value) !== v) el.value = String(v ?? '');
			el.disabled = !(k in base);
			if (step) el.title = 'Peso do jogo (o item_db guarda ×10)';
		}
		const loc = Number(val('l'));
		const shadow = t === SHADOW;
		$$('.ie-dl').forEach(c => {
			c.checked = (loc & Number(c.dataset.bit)) === Number(c.dataset.bit);
			c.disabled = (groupOf(Number(c.dataset.bit)) === 's') !== shadow && !c.checked;   // posição errada já marcada continua podendo sair
		});
		$('.ie-dcos').disabled = $('.ie-dequ').disabled = shadow;
		const wrong = (loc & GROUPS.s ? !shadow : shadow && !!loc), none = !loc && [4, 5, SHADOW].includes(t);
		$('.ie-dlnote').textContent = mixed(loc) ? 'Misturado: o item ocuparia os dois lugares e somaria os bônus em dobro. Deixe um grupo só.'
			: wrong ? 'Esta posição não serve para o tipo escolhido: sombra só com o tipo Equipamento sombrio.'
				: none ? 'Sem posição marcada: ninguém consegue vestir este item.'
					: shadow ? 'Equipamento sombrio usa só a coluna Sombra.' : 'Um grupo por item: marcar em outra coluna troca. Sombra só com o tipo Equipamento sombrio.';
		$('.ie-dlnote').classList.toggle('w', mixed(loc) || wrong || none);
		for (const k of ['rf', 'gr']) $(`.ie-dsw[data-k="${k}"]`).checked = !!Number(val(k));
		const tr = Number(val('tr'));
		$$('.ie-dtr').forEach(c => (c.checked = !!(tr & Number(c.dataset.bit))));
		const all = jobs().every(n => n < 0);
		$('.ie-djobs [data-all]').classList.toggle('on', all);
		$$('.ie-djobs [data-fam]').forEach(b => b.classList.toggle('on', !all && famOn(ItemMeta.FAMILIES.find(f => f.key === b.dataset.fam))));
		const cu = Number(val('cu'));
		$$('.ie-dupper [data-up]').forEach(b => b.classList.toggle('on', !!(cu & Number(b.dataset.up))));
		// marca do que difere do original (o ↺ tem lugar reservado: só aparece)
		$$('.dpane .df[data-k], .dpane .dloc').forEach(el => {
			const k = el.dataset.k;
			el.classList.toggle('chg', k === 'j' ? ['j0', 'j1', 'j2'].some(x => x in o) : k in o);
		});
	}
	/** Troca do tipo: entrando ou saindo de Equipamento sombrio, a posição vai para a coluna certa (ou volta à original com o tipo original). */
	function setType(t) {
		const was = Number(val('t')), l = Number(val('l')), base = d0();
		let to = l;
		if ((t === SHADOW) !== (was === SHADOW)) {
			to = LOC_ROWS.reduce((m, [, e, , s]) => (t === SHADOW ? (l & e && s ? m | s : m) : l & s ? m | e : m), 0);
			if (t === Number(base?.t)) to = Number(base.l);
		}
		setMany([['t', t], ['st', 0], ['l', to]]);
		if (to !== l) toast(to ? 'Posição ajustada para o tipo novo: confira na tabela.' : 'A posição antiga não serve para o tipo novo: marque outra na tabela.', 'warn');
	}
	function toggleFam(key) {
		const f = ItemMeta.FAMILIES.find(x => x.key === key);
		if (!f) return;
		let j = jobs().map((n, i) => (n < 0 ? ALL_FAM[i] : n));   // "Todas" vira a lista das famílias, para tirar uma
		const on = famOn(f);
		j = j.map((n, i) => { const b = famBits(f)[i]; if (!b) return n; const hasB = Math.floor(n / b) % 2 === 1; return on ? (hasB ? n - b : n) : (hasB ? n : n + b); });
		setMany([['j0', j[0]], ['j1', j[1]], ['j2', j[2]]]);
	}

	const root = ctx.root();
	root.addEventListener('change', e => {
		const t = e.target;
		if (t.matches?.('.ie-mk')) {
			if (!t.checked) mkOld = Number(val('mk'));   // religar antes de salvar devolve o preço que estava lá
			set('mk', t.checked ? mkOld || mk?.p || 1 : 0);
			mkOld = t.checked ? 0 : mkOld;
			return;
		}
		if (t.matches?.('.dpane select.ie-d')) {
			if (t.dataset.k === 't') setType(Number(t.value));
			else set(t.dataset.k, t.value);
		} else if (t.matches?.('.ie-dl')) {
			const bit = Number(t.dataset.bit), cur = Number(val('l'));
			set('l', t.checked ? ((cur & GROUPS[groupOf(bit)]) | bit) >>> 0 : (cur & ~bit) >>> 0);   // marcar em outra coluna troca de grupo
		} else if (t.matches?.('.ie-dsw')) set(t.dataset.k, t.checked ? 1 : 0);
		else if (t.matches?.('.ie-dtr')) {
			const bit = Number(t.dataset.bit), cur = Number(val('tr'));
			set('tr', t.checked ? cur | bit : cur & ~bit);
		}
	});
	root.addEventListener('input', e => {
		const t = e.target;
		if (t.matches?.('.ie-mkp')) {
			const n = Math.min(MK_MAX, Number(t.value.replace(/\D/g, '')) || 0);
			if (n > 0) set('mk', n);
			return;
		}
		if (!t.matches?.('.dpane input.ie-d')) return;
		if (t.value === '' || Number(t.value) < 0) return;
		const k = t.dataset.k;
		set(k, k === 'w' ? Math.round(Number(t.value) * 10) : Math.trunc(Number(t.value)));
	});
	$('.ie-mkp').addEventListener('blur', () => setTimeout(paintMarket, 0));   // fora do campo, com os pontos de milhar
	$('.ie-mkp').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
	$('.dpane').addEventListener('click', e => {
		if (e.target.closest('.ie-mks')) { if (mk?.p) set('mk', mk.p); return; }
		const r = e.target.closest('.dr');
		if (r) {
			const k = r.closest('[data-k]')?.dataset.k;
			const base = d0();
			if (!k || !base) return;
			if (k === 'j') setMany(['j0', 'j1', 'j2'].map(x => [x, base[x]]));
			else set(k, base[k]);
			return;
		}
		const fam = e.target.closest('[data-fam]');
		if (fam && !fam.disabled) { toggleFam(fam.dataset.fam); return; }
		const all = e.target.closest('[data-all]');
		if (all && !all.disabled) {
			const isAll = jobs().every(n => n < 0);
			setMany(isAll ? [['j0', 0], ['j1', 0], ['j2', 0]] : [['j0', -1], ['j1', -1], ['j2', -1]]);
			return;
		}
		const up = e.target.closest('[data-up]');
		if (up && !up.disabled) { set('cu', Number(val('cu')) ^ Number(up.dataset.up)); return; }
		if (e.target.closest('.ie-dcos, .ie-dequ')) {
			const toCos = !!e.target.closest('.ie-dcos');
			let l = Number(val('l'));
			for (const [eq, cos] of TO_COSTUME) {
				const [from, to] = toCos ? [eq, cos] : [cos, eq];
				if (l & from) l = ((l & ~from) | to) >>> 0;
			}
			l &= toCos ? GROUPS.c : GROUPS.e;   // armadura, calçado... não têm posição de visual
			if (!l) { toast(toCos ? 'Só cabeça e capa têm posição de visual.' : 'Nada marcado em Visual.', 'warn'); return; }
			set('l', l);
			toast(toCos ? 'Posições de visual (costume) marcadas; ao Salvar vale.' : 'Posições de equipamento marcadas; ao Salvar vale.', 'ok');
			return;
		}
		if (e.target.closest('.ie-dreset')) {
			const d = ctx.draft();
			if (d && d.x) { d.x = ''; paint(); ctx.changed(); }
		}
	});
	return { paint };
}

export default { create, HTML, CSS };
