// Prévia do slot de 48 (épico 98), só na página de teste (?previa): a janela de verdade, a Mochila simulada (36 x 48) e a tabela de cada marca.
import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { Paginas } from 'UI/Components/Storage/StoragePages.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';

const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
const CSS = `
:host { position: fixed; inset: 0; z-index: 2147482000; font: 13px var(--ui-font); color: var(--ui-tx); pointer-events: none; }
.bar { position: absolute; left: 0; right: 0; top: 0; height: 44px; display: flex; align-items: center; gap: 6px; padding: 0 14px; background: var(--ui-bg); border-bottom: 1px solid var(--ui-line); pointer-events: auto; }
.bar button { height: 30px; padding: 0 14px; border: 1px solid var(--ui-line-2); border-radius: 6px; background: var(--ui-btn-bg); color: var(--ui-tx); font: inherit; cursor: pointer; }
.bar button.on { background: var(--ui-ac); color: var(--ui-on-ac); font-weight: 600; }
.bar label { margin-left: 12px; display: flex; align-items: center; gap: 6px; cursor: pointer; }
.pg { position: absolute; inset: 44px 0 0; overflow: auto; background: var(--ui-bg); padding: 16px; pointer-events: auto; }
.pg[hidden] { display: none; }
.two { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }
h2 { margin: 0 0 4px; font: 600 16px var(--ui-font); }
p { margin: 0 0 12px; color: var(--ui-tx-2); max-width: 900px; line-height: 1.45; }
.g { display: grid; justify-content: start; gap: 4px; }
.g.v36 { grid-template-columns: repeat(14, 36px); }
.g.v48 { grid-template-columns: repeat(14, 48px); }
table { border-collapse: collapse; } td, th { padding: 7px 14px; border-bottom: 1px solid var(--ui-line); text-align: left; vertical-align: middle; }
th { color: var(--ui-tx-3); font-weight: 600; } td.c { text-align: center; } td b { font-weight: 600; } td.o { color: var(--ui-tx-2); max-width: 520px; }
.old-new { position: absolute; inset: 1px; background: center / contain no-repeat; pointer-events: none; }
.old-count { position: absolute; right: 1px; top: 12px; min-width: 12px; font: 700 9px/12px Arial; text-align: center; background: var(--ui-ac); color: var(--ui-on-ac); border-radius: 3px; }
.old-star { position: absolute; right: 2px; top: 0; color: var(--ui-gold); font-size: 10px; } .old-tick { position: absolute; left: 2px; top: 0; color: var(--ui-ac); font: 700 11px Arial; }
.old-pin { position: absolute; right: -1px; top: -1px; border: solid; border-width: 0 9px 9px 0; border-color: transparent var(--ui-ac) transparent transparent; }
.old-dst { position: absolute; right: 1px; top: 1px; width: 9px; height: 9px; border-radius: 50%; background: var(--ui-zeny); }
.old-goal { position: absolute; left: 3px; right: 3px; bottom: 2px; height: 3px; background: linear-gradient(90deg, var(--ui-ac) 60%, var(--ui-well) 60%); }
.none { color: var(--ui-tx-3); }
`;

export default function (H) {
	if (H.icon?._host) H.icon._host.style.display = 'none';
	const host = el('div'), root = host.attachShadow({ mode: 'open' }), style = el('style');
	style.textContent = CSS + ItemMarks.CSS;
	root.append(style);
	document.body.append(host);

	// itens reais; refinado é sempre protegido (laranja), como no jogo; as outras marcas que a página não tem como saber (trava, laranja, N...) são exemplos
	const all = Object.values(H.P).flat(), meta = r => ItemMeta.get(r[1]), gear = r => meta(r)?.equip && meta(r).type !== 'Ammo';
	const TYPE = { Healing: 0, Usable: 2, Etc: 3, Armor: 4, Weapon: 5, Card: 6, Petegg: 7, Petarmor: 8, Ammo: 10, Delayconsume: 11, Shadowgear: 12, Cash: 18 };
	const itemOf = r => ({ ITID: r[1], IsIdentified: 1, count: r[2], type: TYPE[meta(r)?.type] ?? 3, RefiningLevel: r[3] || 0, enchantgrade: r[6] || 0, location: ItemMeta.locationMask(r[1]), slot: { card1: r[5]?.[0], card2: r[5]?.[1], card3: r[5]?.[2], card4: r[5]?.[3] },
		Options: String(r[7] || '').split('/').filter(Boolean).map(o => { const [index, value, param] = o.split('.').map(Number); return { index, value, param }; }) });
	const affixes = r => String(r[7] || '').split('/').filter(Boolean).length, lv = r => ItemMeta.requiredLevel(itemOf(r)) || 0;
	const strong = all.find(r => gear(r) && r[3] >= 11 && affixes(r) >= 5 && lv(r) >= 200) || all.find(r => gear(r) && r[3] >= 7);
	const plainGear = all.find(r => gear(r) && !r[3] && affixes(r) === 3 && lv(r) > 40), low = all.find(r => gear(r) && ItemMeta.levelReduction(itemOf(r)) > 0) || plainGear;
	const stack = all.filter(r => !gear(r) && r[2] > 9999)[0] || all.find(r => r[2] > 100), pot = all.find(r => meta(r)?.type === 'Healing' && r[2] > 20) || stack;
	const visual = H.Tudo.entries.find(e => e.auto?.[0] === 59)?.item || itemOf(plainGear), card = all.find(r => meta(r)?.type === 'Card') || stack;
	const FLAGGED = new WeakSet(), NOVO = new WeakSet();
	ItemBadges.addFlag('previa', { color: '#ff8a1f', rank: 1, test: i => FLAGGED.has(i) || i.RefiningLevel > 0 });
	const depot = () => {
		const page = Paginas.order().find(p => Paginas.icon(p)), w = el('span'), pic = ItemSlot.img(Paginas.icon(page));
		w.style.cssText = `width:16px;height:16px;display:grid;place-items:center;border:1px solid ${Paginas.color(page)};border-radius:4px;background:var(--ui-bg);box-sizing:border-box`;
		pic.style.cssText = 'width:14px;height:14px';
		w.append(pic);
		return w;
	};
	const img = k => window.UI_IMG?.[k] || '';

	/** O slot de 36 com as marcas de hoje. */
	function old(item, s = {}) {
		const b = ItemSlot.create(item, { count: s.count ?? item.count, info: false });
		b.classList.add('item');
		const mark = s.mark;
		if (mark) { b.classList.add(`mk-${mark}`); b.append(el('i', 'mk')); }
		if (s.mark === 'trash') b.querySelector('img').style.opacity = '.6';
		if (s.fresh) { const n = el('span', 'old-new'); n.style.backgroundImage = `url(${img('basic_interface/new_item.bmp')})`; b.prepend(n); }
		if (s.on) b.style.cssText += ';border-color:var(--ui-ac);background:var(--ui-ac-soft);box-shadow:inset 0 0 0 1px var(--ui-ac)';
		if (s.dim) b.style.cssText += ';opacity:.3;filter:grayscale(1)';
		if (s.star) b.append(el('span', 'old-star', '★'));
		if (s.pin) b.append(el('span', 'old-pin'));
		if (s.fate) { const d = el('span', 'old-dst'); if (s.fate === 'drop') d.style.cssText = 'background:var(--ui-bad);border-radius:2px'; b.append(d); }
		if (s.goal) b.append(el('span', 'old-goal'));
		if (s.plus) b.append(el('span', 'old-count', s.plus));
		grade(b, item);
		novo(b, item, s);
		return b;
	}
	function neu(item, s = {}) {
		const b = ItemTile.create(item, s, { info: false });
		if (s.plus) { const p = el('span', 'igrid-plus old-count', s.plus); p.style.cssText = 'right:auto;left:0'; b.append(p); }
		grade(b, item);
		novo(b, item, s);
		return b;
	}
	const grade = (b, item) => { const g = b.querySelector('.ib-grade'); if (g) g.style.backgroundImage = `url(${img(`grade_enchant/grade_icon${item.enchantgrade === 4 ? 4 : 1}.bmp`)})`; };
	const novo = (b, item, s) => { if (s.novo) b.append(el('i', 'ib-novo', 'N')); };
	const flag = item => { FLAGGED.add(item); return item; };

	// ------------------------------------------------ Mochila antes e depois
	const bag = el('div', 'pg'), two = el('div', 'two');
	const mine = (H.P[`m${window.DADOS.chars[0][0]}`] || []).filter(r => !(r[8] & 4)).sort((a, b) => (gear(a) ? 1 : 0) - (gear(b) ? 1 : 0)).slice(0, 126);
	const demo = {}, G = mine.map((r, i) => [r, i]).filter(([r]) => gear(r)).map(x => x[1]), M = mine.map((r, i) => [r, i]).filter(([r]) => !gear(r)).map(x => x[1]);
	const say = (list, at, s) => { if (list[at] !== undefined) demo[list[at]] = { ...demo[list[at]], ...s }; };
	say(M, 2, { fresh: true }); say(M, 5, { mark: 'lock' }); say(M, 9, { mark: 'trash' }); say(M, 14, { on: true }); say(M, 15, { on: true }); say(M, 21, { dim: true });
	[1, 4, 5, 8, 11].forEach(i => say(G, i, { flag: true })); say(G, 3, { mark: 'lock' }); say(G, 6, { mark: 'trash' }); say(G, 8, { mark: 'lock' }); say(G, 10, { on: true }); say(G, 12, { fresh: true });
	for (const [name, cls, make] of [['Hoje: 36', 'v36', old], ['Novo: 48', 'v48', neu]]) {
		const box = el('div'), g = el('div', `g ${cls}`);
		mine.forEach((r, i) => { const s = demo[i] || {}, item = itemOf(r); if (s.flag) flag(item); g.append(make(item, s)); });
		if (cls === 'v48') for (let i = mine.length; i % 14; i++) g.append(ItemTile.empty());
		box.append(el('h2', '', name), g);
		two.append(box);
	}
	bag.append(el('p', '', 'Os itens são os da mochila de quem está jogando. Trava, lixo, faixa laranja, item novo, marcado e escurecido pelo filtro são exemplos, para você ver todos ao mesmo tempo. Os dois lados têm 14 colunas, a largura de fábrica da Mochila.'), two);

	// ------------------------------------------------ cada marca
	const marks = el('div', 'pg'), t = el('table'), S = itemOf(strong), P = itemOf(plainGear);
	const row = (name, text, item, s, was = true) => {
		const tr = el('tr'), a = el('td', 'c'), b = el('td', 'c'), n = el('td'), o = el('td', 'o', text);
		a.append(was ? old(item(), s) : el('span', 'none', 'não tem')); b.append(neu(item(), s)); n.append(el('b', '', name)); tr.append(a, b, n, o); t.append(tr);
	};
	const head = el('tr'); for (const h of ['Hoje', 'Novo', 'Marca', 'O que quer dizer e onde aparece']) head.append(el('th', '', h)); t.append(head);
	const g = extra => () => ({ ...P, ...extra }), k = extra => () => ({ ...itemOf(pot), ...extra });
	row('Tudo ao mesmo tempo', 'O pior caso: +N, nível, grau, 5 afixos, protegido, travado e vestido. Nada cobre o ícone.', () => flag({ ...S, enchantgrade: 4 }), { mark: 'lock', worn: true });
	row('Refino (+N)', 'Em cima, à esquerda, como hoje.', g({ RefiningLevel: 9 }), {});
	row('Nível', 'Novo. Em cima, à direita, em todo equipamento.', g(), {}, false);
	row('Nível reduzido', 'Hoje é o ▼. Agora é a cor do próprio número: amarelo = reduzido; verde = reduzido e você já pode equipar.', () => itemOf(low), {});
	row('Grau de encantamento', 'D, C, B ou A, à esquerda.', g({ enchantgrade: 4 }), {});
	row('Afixos', 'Uma bolinha por afixo, na cor da raridade. A laranja que brilha é valor perfeito.', () => ({ ...S, RefiningLevel: 0 }), {});
	row('Quantidade', 'Embaixo, à esquerda. De um milhão em diante vira "1,2 mi".', () => itemOf(stack), {});
	row('Cópias iguais (×N)', 'Só na Tudo que eu tenho, com ou sem Juntar cópias.', g(), { copies: 12 }, false);
	row('Faixa laranja', 'Protegido da venda e da reciclagem automáticas: já saiu da Kafra, tem afixo protegido ou perfeito, refino ou carta. Você escolhe os motivos nas Proteções.', () => flag({ ...P }), {});
	row('Cadeado', 'Travado por você (Alt+clique).', g(), { mark: 'lock' });
	row('Lixo', 'Marcado para vender (Alt+Shift+clique).', g(), { mark: 'trash' });
	row('Vestido (E)', 'Equipado, seu ou de outro personagem.', g(), { worn: true }, false);
	row('Visual novo (N)', 'O Armário ainda não tem este visual.', () => ({ ...visual }), { novo: true });
	row('Chegou agora', 'O fundo dourado do item que você acabou de pegar.', k(), { fresh: true });
	row('Marcado', 'Selecionado para mover em lote.', k(), { on: true });
	row('Fora do filtro', 'Filtros avançados com "escurecer".', k(), { dim: true });
	row('Mais um lugar (+1)', 'Agrupar por classe ou por slot: o item serve em mais grupos.', g(), { plus: '+1' });
	row('Favorito', 'Armazém do Mercado: volta favorito para a mochila. Na Mochila, a aba já diz.', k(), { star: true });
	row('Troca de equipamento', 'Está na troca rápida de equipamento.', g(), { swap: true }, false);
	row('Depósito', 'Mostrar depósito, na Tudo que eu tenho.', k(), { where: depot() }, false);
	row('Também serve para', 'Os ofícios, só em item que não é equipamento.', k(), { crafts: [['C', '#b4540a'], ['A', '#23854a']] }, false);
	row('Fixado', 'Contador de Loot.', k(), { pin: true });
	row('Meta', 'Contador de Loot: quanto falta. Verde quando completa.', k(), { goal: .6 });
	row('Destino do loot', 'Filtro de Loot: moeda = vendido; quadrado vermelho = descartado.', k(), { fate: 'sell' });
	row('Carta', 'Contador de Loot e Resumo da Caça: destaque dourado.', () => itemOf(card), { gold: true });
	row('Sem nenhum', 'Contador de Loot: item fixado que ainda não caiu.', k({ count: 0 }), { zero: true, count: 0 }, false);
	// combinações cheias: refino x nível, todas com laranja, 5 afixos e grau (#1635: "+10" e "200" ficavam colados)
	const full = el('div'), ft = el('table'), hr = el('tr');
	const lines = [['Nível normal', 200, 0, {}], ['Nível reduzido', 185, 15, {}], ['Travado', 200, 0, { mark: 'lock' }], ['Vestido', 230, 0, { worn: true }], ['Lixo', 99, 0, { mark: 'trash' }], ['Com cópias', 200, 0, { copies: 12 }]];
	['', 'Hoje', 'Só laranja', '+7', '+10', '+11', '+20', '+20 e grau A'].forEach(h => hr.append(el('th', '', h)));
	ft.append(hr);
	for (const [name, level, less, s] of lines) {
		const tr = el('tr'), cell = b => { const td = el('td', 'c'); td.append(b); tr.append(td); };
		const piece = (RefiningLevel, enchantgrade = 0) => flag({ ...S, RefiningLevel, enchantgrade });
		tr.append(el('td', '', name));
		cell(old(piece(11), s));
		for (const [r, gr] of [[0], [7], [10], [11], [20], [20, 4]]) cell(neu(piece(r, gr), { level, less, ...s }));
		ft.append(tr);
	}
	full.append(el('h2', '', 'Combinações cheias'), el('p', '', 'Encantado com 5 afixos, protegido (laranja), com nível de três dígitos e refino, tudo junto.'), ft);
	full.style.marginBottom = '28px';
	marks.append(full, el('h2', '', 'Cada marca'), t);

	// ------------------------------------------------ barra
	const bar = el('div', 'bar'), views = [['Tudo que eu tenho', null], ['Mochila e Kafra: antes e depois', bag], ['Cada marca', marks]];
	const show = n => { [bag, marks].forEach(p => { p.hidden = p !== views[n][1]; }); bar.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === n)); ItemTooltip.hide(); };
	views.forEach(([name], i) => { const b = el('button', '', name); b.onclick = () => show(i); bar.append(b); });
	const label = el('label'), light = el('input');
	light.type = 'checkbox';
	light.checked = H.UiTheme.isLight();
	light.onchange = () => H.UiTheme.set({ theme: light.checked ? 'light' : 'dark' });
	label.append(light, 'Tema claro');
	bar.append(label);
	root.append(bag, marks, bar);
	show(0);
	window.PREVIA = { show, root };
}
