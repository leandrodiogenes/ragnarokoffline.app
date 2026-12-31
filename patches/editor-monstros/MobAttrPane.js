/**
 * MobAttrPane — aba Atributos do Editor de monstros (#1047, DEC-42): mudar força, tipo e comportamento ao vivo e ver o que cada número faz.
 *
 * - `ficha.o` = valores do jogo, `ficha.at` = edições ("hp.500_dt.10"); o rascunho é o mesmo texto, só com o que difere do jogo.
 * - Embaixo de cada barra, o efeito em você (`ficha.eu` = os seus atributos de agora, no servidor). A barra compara com os monstros do mesmo
 *   tipo e de nível parecido (`todos`, uma vez por sessão). Só avisa, nunca trava. Contas: MobMath.js.
 * - EXP vista por (#1143): quanto a EXP base e a de classe valem para o nível e a classe escolhidos (`niveis`, a tabela do servidor).
 * - Desafio: durar N segundos, tirar N% do seu HP, acertar N%, subir tudo na proporção do jogo, EXP na proporção do HP.
 * - Testar no Campo de Treino: o rascunho vai num alvo à parte (@treinoui prova), sem salvar; lá não cai loot nem EXP.
 */
import MonsterTable from 'DB/Monsters/MonsterTable.js';   // nome da classe
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { RACES, ELEMENTS, SIZES } from 'UI/Components/CacadasWindow/CacadasShared.js';
import * as M from './MobMath.js';

const br = (n, d = 0) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: d });
/** 6.680.000 → "6,7 mi". */
export const short = n => (n >= 1e12 ? `${br(n / 1e12, 1)} tri` : n >= 1e9 ? `${br(n / 1e9, 1)} bi` : n >= 1e6 ? `${br(n / 1e6, 1)} mi` : n >= 1e4 ? `${br(n / 1e3)} mil` : br(Math.round(n)));
const time = s => (s < 1 ? 'menos de 1 s' : s < 90 ? `${br(s)} s` : s < 5400 ? `${br(s / 60, 1)} min` : `${br(s / 3600, 1)} h`);
const cut = pass => `${br((1 - pass) * 100, 1)}%`;

// chave, nome, máximo, chave da comparação, para que serve
const POWER = [
	['lv', 'Nível', 275, '', 'Entra no acerto, na esquiva, no zeny que ele dá e na força dos afixos que caem dele'],
	['hp', 'HP', 2e9, 'hp', 'A barra vai até 2 bilhões. Para mais que isso, diminua o dano que ele recebe'],
	['dt', 'Dano que recebe (%)', 1000, '', '100 = normal. 10 = cada golpe vira um décimo, como nos MVPs fortes do jogo'],
	['at', 'Ataque', 2e6, 'at', 'Golpe comum e habilidades físicas. A conta é do golpe comum: habilidade de 500% tira 5 vezes isso'],
	['ma', 'Ataque mágico', 45000, 'ma', 'Magias dele, junto com a Int e o nível. A conta é de uma magia de 100%'],
	['df', 'Defesa', 30000, 'df', 'Corta o seu dano físico'],
	['md', 'Defesa mágica', 30000, 'md', 'Corta o seu dano mágico'],
	['rs', 'Resistência (RES)', 30000, '', 'Segundo corte do dano físico, depois da defesa. Quase nenhum monstro do jogo tem'],
	['mr', 'Resist. mágica (MRES)', 30000, '', 'Segundo corte do dano mágico, depois da defesa mágica'],
	['xb', 'EXP base', 2e12, 'xb', 'O que você ganha de verdade, já com as taxas do servidor'],
	['xj', 'EXP de classe', 2e12, 'xj', 'O que você ganha de verdade, já com as taxas do servidor'],
	['xm', 'EXP de MVP', 2e12, '', 'Extra para quem fez mais dano'],
];
const STATS = [['st', 'Str', 'Soma no ataque, ponto a ponto. Perto do Ataque, quase não aparece'], ['ag', 'Agi', 'Esquiva: você erra mais'], ['vi', 'Vit', 'Um pouco de defesa fixa'], ['in', 'Int', 'Soma no ataque mágico'], ['de', 'Dex', 'Acerto: ele erra menos'], ['lu', 'Luk', 'Chance de crítico dele']];
const MOVES = [['sp', 'Velocidade', 1000, 'Milissegundos por passo: menor é mais rápido. 150 é o seu passo normal', 20], ['ad', 'Entre ataques', 10000, 'Milissegundos entre um golpe e outro', 100], ['rg', 'Alcance', 14, 'Células. 1 = corpo a corpo', 1]];
// bit do campo `mo` (MODE_BITS do mobedit.cpp)
const MODES = [[0, 'Ataca sem ser atacado'], [1, 'Não sai do lugar'], [2, 'Ajuda os iguais a ele'], [3, 'Pega itens do chão'], [4, 'Ataca quem conjura nele'], [5, 'Vê escondidos'], [12, 'Troca de alvo na perseguição']];
const IMMUNE = [[6, 'Golpe corpo a corpo tira só 1'], [7, 'Ataque à distância tira só 1'], [8, 'Magia tira só 1'], [9, 'Não é empurrado'], [10, 'Imune a efeitos negativos']];
const NAMES = Object.fromEntries([...POWER, ...STATS, ...MOVES, ['ra', 'Raça'], ['el', 'Elemento'], ['ev', 'Nível do elemento'], ['sz', 'Tamanho'], ['mo', 'Comportamento']].map(x => [x[0], x[1].replace(' (%)', '')]));
const KEYS = ['lv', 'hp', 'dt', 'at', 'ma', 'df', 'md', 'rs', 'mr', 'st', 'ag', 'vi', 'in', 'de', 'lu', 'ra', 'el', 'ev', 'sz', 'sp', 'ad', 'rg', 'xb', 'xj', 'xm', 'mo'];   // a ordem do servidor

export const parse = text => Object.fromEntries(String(text || '').split('_').filter(Boolean).map(t => { const [k, v] = t.split('.'); return [k, Number(v)]; }));
export const text = (o, v) => KEYS.filter(k => v[k] !== undefined && v[k] !== o[k]).map(k => `${k}.${v[k]}`).join('_');
/** O que mudou de `base` para `mine`, por cima de `theirs`. */
export function rebase(base, mine, theirs) {
	const b = parse(base), m = parse(mine), out = parse(theirs);
	for (const k of KEYS) if (b[k] !== m[k]) { if (m[k] === undefined) delete out[k]; else out[k] = m[k]; }
	return text({}, out);
}
const say = (k, v) => (k === 'ra' ? RACES[v] : k === 'el' ? ELEMENTS[v] : k === 'sz' ? SIZES[v] : k === 'dt' ? `${v}%` : k === 'mo' ? '' : br(v));
/** Uma mudança do histórico em linhas: "HP: 668.000 → 2.000.000.000". `o` = valores do jogo. */
export function histLines(x0, x1, o) {
	const a = parse(x0), b = parse(x1);
	return KEYS.filter(k => a[k] !== b[k]).map(k => (k === 'mo' ? 'Comportamento mudou' : `${NAMES[k]}: ${say(k, a[k] ?? o[k])} → ${say(k, b[k] ?? o[k])}${b[k] === undefined ? ' (do jogo)' : ''}`));
}

const row = ([k, name, max, cmp, tip]) => `<div class="ma-f" data-k="${k}"><span class="lb" title="${tip}">${name}</span><input class="ui-input" data-max="${max}" title="${tip}">
	<div class="gg">${cmp ? '<div class="rg"><span class="m"></span><span class="md"></span><span class="d"></span></div>' : ''}<small>&nbsp;</small></div><span class="vs"></span><button class="ui-iconbtn bk" title="Voltar ao do jogo">↺</button></div>`;
const FOR = `<div class="ma-x"><div><span class="lb">EXP vista por</span><span class="ui-select" title="Cada classe pede uma quantidade de EXP diferente para subir"><select class="ma-xc"></select></span>
	<label title="Nível base de quem mata o monstro">nível<input class="ui-input ma-xl" inputmode="numeric" data-max="275"></label><label title="Nível de classe de quem mata o monstro">classe<input class="ui-input ma-xn" inputmode="numeric" data-max="99"></label></div>
	<div><small class="ma-xh">&nbsp;</small><button class="ui-btn sm" data-x="me" title="A sua classe e os seus níveis de agora">Eu</button><button class="ui-btn sm" data-x="mob" title="Quem tem o mesmo nível base do monstro">Nível dele</button></div></div>`;
const TIERS = { 0: 'Novice', 1: '1ª classe', 7: '2ª classe', 4008: '2ª transcendente', 4054: '3ª classe', 4252: '4ª classe' };
const opts = list => list.map((t, i) => `<option value="${i}">${t}</option>`).join('');
const sw = ([bit, t]) => `<label class="ui-switch"><input type="checkbox" data-bit="${bit}"><i></i>${t}</label>`;
const goal = (id, label, value, unit, tip) => `<div class="ma-g" title="${tip}"><span>${label}</span><input class="ui-input" data-g="${id}" value="${value}" inputmode="decimal"><span class="un">${unit}</span><button class="ui-btn sm" data-go="${id}">Aplicar</button></div>`;

export const HTML = `<div class="pane ma" data-p="attr" hidden><div class="ma-l">
	<div class="ui-card"><h3 class="ui-sec">Força<span class="grow"></span><span class="ma-leg"><span><i></i>faixa comum</span><span><u></u>típico</span><span class="ma-who"></span></span></h3><div class="ui-card-body ma-rows">${POWER.map(p => (p[0] === 'xb' ? FOR : '') + row(p)).join('')}</div></div>
	<div class="ui-card"><h3 class="ui-sec">Atributos</h3><div class="ui-card-body"><div class="ma-six">${STATS.map(([k, t, tip]) => `<label data-k="${k}" title="${tip}">${t}<input class="ui-input" data-max="5000"></label>`).join('')}</div><div class="hint ma-aim">&nbsp;</div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Movimento</h3><div class="ui-card-body"><div class="ma-six">${MOVES.map(([k, t, max, tip, min]) => `<label data-k="${k}" title="${tip}">${t}<input class="ui-input" data-max="${max}" data-min="${min}"></label>`).join('')}</div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Tipo e comportamento</h3><div class="ui-card-body"><div class="ma-ty"><label data-k="ra">Raça<span class="ui-select"><select>${opts(RACES)}</select></span></label><label data-k="el">Elemento<span class="ui-select"><select>${opts(ELEMENTS)}</select></span></label>
		<label data-k="ev" title="Nível do elemento, de 1 a 4: quanto maior, mais ele resiste e mais sofre com a fraqueza">Nível dele<span class="ui-select"><select>${[1, 2, 3, 4].map(n => `<option>${n}</option>`).join('')}</select></span></label><label data-k="sz">Tamanho<span class="ui-select"><select>${opts(SIZES)}</select></span></label></div>
		<div class="ma-sw">${MODES.map(sw).join('')}</div><h4>Imunidades</h4><div class="ma-sw">${IMMUNE.map(sw).join('')}</div></div></div></div>
	<div class="ma-r">
	<div class="ui-card"><h3 class="ui-sec">Contra o seu personagem</h3><div class="ui-card-body"><span class="ui-select" title="De onde vem o seu dano por segundo"><select class="ma-dps"></select></span>
		<div class="ma-own"><span>Meu DPS</span><input class="ui-input ma-my" title="Dano por segundo que você faz. Vem da luta escolhida; digite para usar outro número"></div>
		<div class="ma-big"><small>Morre em cerca de</small><b class="ma-ttk">&nbsp;</b><small class="ma-was">&nbsp;</small></div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Testar</h3><div class="ui-card-body"><button class="ui-btn pri ma-try" title="Leva você ao Campo de Treino com este monstro do jeito que está aqui, sem salvar. Lá não cai loot nem EXP. Morreu, acabou: clique de novo para vir outro. Com ele vivo, clicar troca o monstro">Testar no Campo de Treino</button>
		<div class="ui-seg ma-mode"><button data-mode="4" title="Não ataca, não anda e não usa habilidade: para medir o seu dano">Parado</button><button data-mode="0" title="Anda e dá o golpe comum, sem habilidades e sem chamar outros monstros">Só golpes</button><button data-mode="1" title="Luta como no jogo">Tudo</button></div>
		<div class="ma-line"><label class="ui-switch" title="Ele nunca morre: no golpe que mataria, a vida enche de novo, e ele continua lutando. Bom para ver quanto ele bate em você"><input type="checkbox" class="ma-immortal"><i></i>Imortal</label></div>
		<div class="ma-line"><label class="ui-switch" title="Desligado: morreu, acabou. Ligado: volta 2 segundos depois, até você desligar ou tirar o monstro"><input type="checkbox" class="ma-again"><i></i>Renasce ao morrer</label></div>
		<div class="ma-two"><button class="ui-btn sm ma-gone" title="Tira o monstro do Campo na hora e ele não volta">Tirar o monstro</button><button class="ui-btn sm ghost ma-out" title="Volta para onde você estava">Sair do Campo</button></div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Desafio</h3><div class="ui-card-body">
		${goal('last', 'Durar', '60', 's', 'Acha o HP para ele aguentar este tempo contra o seu dano. Acima de 2 bilhões, diminui o dano que ele recebe')}
		${goal('hurt', 'Tirar', '20', '% do HP', 'Acha o ataque para o golpe comum tirar isto de você. As habilidades dele batem mais que o golpe comum')}
		${goal('aim', 'Acertar', '95', '% das vezes', 'Acha a Dex para ele acertar você')}
		${goal('all', 'Subir tudo', '10', '× o HP', 'Sobe HP, ataques, defesas e EXP juntos, na proporção que os monstros do jogo seguem')}
		<button class="ui-btn sm" data-go="exp" title="A EXP que o jogo costuma dar por um HP deste tamanho">EXP na proporção do HP</button>
		<button class="ui-btn sm" data-go="typ" title="HP, ataques, defesas e EXP viram os mais comuns do nível que está na ficha">Tudo típico do nível</button></div></div>
	<div class="ui-card"><h3 class="ui-sec">Avisos</h3><div class="ui-card-body ma-warn"></div></div></div></div>`;

export const CSS = `
.ma{gap:var(--ui-gap)}
.ma-l,.ma-r{overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap);min-width:0}
.ma-l{flex:1;container-type:inline-size}.ma-r{width:290px;flex:none}
.ma-l>*,.ma-r>*{flex:none}
.ui-card-body.ma-rows{gap:2px}
.ma-f{display:grid;grid-template-columns:150px 116px 1fr 46px 26px;gap:0 8px;align-items:center;height:40px}
.ma-f[hidden]{display:none}
.ma-x{height:62px;display:flex;flex-direction:column;justify-content:center;gap:4px;border-top:1px solid var(--ui-line)}
.ma-x>div{display:flex;align-items:center;gap:8px;min-width:0}
.ma-x .lb{flex:none;color:var(--ui-tx-2)}
.ma-x .ui-select{flex:1;min-width:0}.ma-x .ui-select select{width:100%}
.ma-x label{flex:none;display:flex;align-items:center;gap:5px;color:var(--ui-tx-2)}
.ma .ma-x .ui-input{width:48px}
.ma-xh{flex:1;min-width:0;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ma-x .ui-btn{flex:none}
.ma-f .lb{color:var(--ui-tx-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ma .ui-input{text-align:right;font-variant-numeric:tabular-nums;width:100%;box-sizing:border-box;min-height:0;height:26px}
.ma .chg .ui-input,.ma .chg select{border-color:var(--ui-warn)}
.ma-f .bk{visibility:hidden;width:26px;height:26px}.ma-f.chg .bk{visibility:visible}
.ma-f .gg{min-width:0}
.ma-f .gg small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ma-f .rg{position:relative;height:10px;border-radius:5px;background:var(--ui-well);border:1px solid var(--ui-line);margin-right:6px}
.ma-f .rg .m{position:absolute;top:0;bottom:0;border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-ac-soft)}
.ma-f .rg .md{position:absolute;top:0;bottom:0;width:2px;background:var(--ui-tx-3)}
.ma-f .rg .d{position:absolute;top:50%;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--ui-ac)}
.ma-f .rg.w .d{background:var(--ui-warn)}
.ma-f .vs{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.ma-f .vs.w{color:var(--ui-warn)}
.ma-leg{display:flex;gap:12px;align-items:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-weight:400;letter-spacing:0;text-transform:none;white-space:nowrap}
.ma-leg i{display:inline-block;width:18px;height:8px;border-radius:4px;background:var(--ui-ac-soft);margin-right:4px}
.ma-leg u{display:inline-block;width:2px;height:10px;background:var(--ui-tx-3);margin-right:4px}
.ma-six{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}
.ma-six label,.ma-ty label{display:flex;flex-direction:column;gap:3px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);min-width:0;white-space:nowrap}
.ma-ty{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.ma-ty .ui-select select{width:100%}
.ma-sw{display:grid;grid-template-columns:1fr 1fr;gap:8px 14px}
.ma h4{margin:4px 0 0;font-size:calc(var(--ui-fs) - 1px);color:var(--ui-tx-2)}
.ma-r .ui-select select{width:100%}
.ma-own{display:flex;align-items:center;gap:8px;color:var(--ui-tx-2)}.ma-own span{flex:none}
.ma-big b{display:block;font-size:calc(var(--ui-fs) + 7px);font-variant-numeric:tabular-nums}
.ma-big small{display:block;color:var(--ui-tx-3)}
.ma-mode{display:flex}.ma-mode button{flex:1;justify-content:center}
.ma-two{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.ma-line{display:flex;align-items:center;gap:6px;white-space:nowrap}.ma-line .grow{flex:1}
.ma-g{display:grid;grid-template-columns:64px 46px minmax(0,1fr) auto;gap:6px;align-items:center;color:var(--ui-tx-2);white-space:nowrap}
.ma-g .un{overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
/* janela estreita: a barra e o efeito descem para uma linha própria, com a largura toda */
@container (max-width:520px){
.ma-f{grid-template-columns:minmax(0,1fr) 116px 46px 26px;height:62px}
.ma-f .gg{grid-column:1/5;grid-row:2}
.ma-ty{grid-template-columns:1fr 1fr}
.ma-leg .ma-who{display:none}
}
.ma-warn{min-height:90px;gap:4px;color:var(--ui-warn)}
.ma-warn .k{color:var(--ui-ok)}
`;

export function create(ctx) {
	const { $, $$, prefs, toast, esc, root } = ctx;
	let pares = null, asking = null, levels = null, askingLevels = null;   // levels = { lv, jl, ml, t } (niveis)
	const ready = () => !!ctx.sel() && !!ctx.ficha()?.o;
	const native = () => ctx.ficha().o, now = () => ({ ...native(), ...parse(ctx.attrs()) });
	const type = () => ctx.type(), mvp = () => type() === 2, eu = () => ctx.ficha().eu;
	const count = () => (ready() ? Object.keys(parse(ctx.attrs())).length : 0);
	/** Muda chaves no rascunho; igual ao jogo sai da lista. */
	function put(changes) { ctx.writeAttrs(text(native(), { ...now(), ...changes })); }

	// ------------------------------------------------------------ o seu dano: lutas do Medidor de DPS ou um número à mão
	const fights = () => (globalThis.__dpsMeter?.history?.() || []).filter(h => h.my > 0 && h.secs > 0);
	const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };
	let dpsShown = '';
	function paintFights() {
		const list = fights(), key = list.map(h => h.id).join();
		if (dpsShown === key && $('.ma-dps').options.length) return;
		dpsShown = key;
		$('.ma-dps').innerHTML = list.map(h => `<option value="${h.id}">${esc(h.name)} · ${short(h.my / h.secs)}/s · há ${ago(h.when)}</option>`).join('') + '<option value="own">Número digitado</option>';
		$('.ma-dps').value = list.some(h => String(h.id) === String(prefs.dpsFrom)) ? String(prefs.dpsFrom) : list.length && prefs.dpsFrom !== 'own' ? String(list[0].id) : 'own';
	}
	const picked = () => fights().find(x => String(x.id) === $('.ma-dps').value);
	/** Dano por segundo. Se a luta foi contra um monstro conhecido, desconta a defesa dele e a do rascunho entra na conta do tempo. */
	function dps() {
		const h = picked();
		if (!h) return { raw: Math.max(1, Number(prefs.dpsOwn) || 1e6), known: false };
		// luta no Campo de Treino contra um rascunho: vale a defesa que ele tinha no teste, não a do jogo
		const t = /guild_vs2|#/.test(h.map || '') && (prefs.trials || []).find(x => x.id === h.mob && x.at <= h.when);
		if (t) return { raw: h.my / h.secs / M.passPhys(t), known: true };
		const p = h.mob && pares?.find(x => x[0] === h.mob);
		return p ?{ raw: h.my / h.secs / M.passPhys({ df: p[7], rs: p[9], dt: p[4] }), known: true } : { raw: h.my / h.secs, known: false };
	}
	/** Segundos para matar e o dano por segundo que chega na barra "real" (HP ÷ dano que recebe). */
	function against(v) {
		const d = dps(), eff = d.known ? d.raw * M.passDef(v.df) * M.passRes(v.rs) : d.raw;
		return { secs: M.realHp(v) / Math.max(1, eff), eff };
	}

	// ------------------------------------------------------------ quanto a EXP vale para o nível escolhido (#1143)
	/** Quem mata: { t: [classe, base, classe], lv, jl }. Sem escolha, você. */
	function killer() {
		const t = levels.t[Math.max(0, levels.t.findIndex((x, i) => i && String(x[0]) === String(prefs.expJob)))];
		return { t, lv: Math.min(prefs.expLv || levels.lv, t[1].length + 1), jl: Math.min(prefs.expJl || levels.jl, t[2].length + 1) };
	}
	const share = p => (p >= 100 ? br(p) : p >= 1 ? br(p, 1) : p >= 0.01 ? br(p, 2) : p > 0 ? '< 0,01' : '0') + '%';
	function worth(x, col) {
		if (!levels) return '';
		const k = killer(), lv = col === 1 ? k.lv : k.jl, r = M.expAt(x, k.t[col], lv, levels.ml), what = `nível ${lv}`;   // a linha já diz se é EXP base ou de classe
		if (!r) return `${what} já é o máximo desta classe`;
		return !x ? `não dá nada para o ${what}` : r.to > lv ? `um abate leva do ${what} ao ${r.to}` : `${share(r.pct)} do ${what} · ${short(r.kills)} ${r.kills === 1 ? 'abate' : 'abates'}`;
	}
	function paintFor(typing) {
		const sel = $('.ma-xc'), l = $('.ma-xl'), n = $('.ma-xn'), hint = $('.ma-xh');
		for (const f of [sel, l, n, ...$$('.ma-x button')]) f.disabled = !levels;
		if (!levels) return;
		if (!sel.options.length) sel.innerHTML = levels.t.map((x, i) => `<option value="${i ? x[0] : 'me'}">${esc(i ? TIERS[x[0]] || MonsterTable[x[0]] || x[0] : `Minha classe (${MonsterTable[x[0]] || x[0]})`)}</option>`).join('');
		const k = killer();
		sel.value = k.t === levels.t[0] ? 'me' : String(k.t[0]);
		if (typing !== l) l.value = String(k.lv);
		if (typing !== n) n.value = String(k.jl);
		const list = pares && M.near(pares, k.lv, 0), mid = list?.length ? M.expAt(M.quant(M.valuesOf(list, 'xb'), 0.5), k.t[1], k.lv, levels.ml) : null;
		hint.textContent = !mid ? '\u00a0' : `Comum do nível ${k.lv}: ${share(mid.pct)} da EXP base`;
		hint.title = 'O mais típico entre os monstros comuns do jogo de nível parecido, com as taxas deste servidor. Sem grupo nem bônus de EXP.';
	}

	// ------------------------------------------------------------ o que cada número faz
	function effect(k, v) {
		const me = eu();
		if (k === 'lv') return `zeny médio ${short(mvp() ? (v.lv + (v.lv - 1) / 2) * 124.5 : v.lv + (v.lv - 1) / 2)} por abate`;
		if (k === 'hp') return v.dt === 100 ? '' : `na prática são ${short(M.realHp(v))}`;
		if (k === 'dt') return v.dt === 100 ? 'dano normal' : `1 milhão de dano seu vira ${short(1e4 * v.dt)}`;
		if (k === 'at') { const b = M.blow(v, me); return `golpe tira ~${short(b)} (${br(b / me[1] * 100, 1)}% do seu HP)`; }
		if (k === 'ma') { const b = M.spell(v, me); return `magia tira ~${short(b)} (${br(b / me[1] * 100, 1)}% do seu HP)`; }
		if (k === 'df') return `corta ${cut(M.passDef(v.df))} do seu dano físico`;
		if (k === 'md') return `corta ${cut(M.passMdef(v.md))} do seu dano mágico`;
		if (k === 'rs') return v.rs ? `corta mais ${cut(M.passRes(v.rs))} do físico` : 'não tem';
		if (k === 'mr') return v.mr ? `corta mais ${cut(M.passRes(v.mr))} do mágico` : 'não tem';
		if (k === 'xb') return worth(v.xb, 1);
		if (k === 'xj') return worth(v.xj, 2);
		return '';
	}
	function gauge(el, k, v, list) {
		const vs = el.querySelector('.vs'), rg = el.querySelector('.rg'), sorted = list ? M.valuesOf(list, k) : [];
		if (!rg || !sorted.length) { vs.textContent = ''; return ''; }
		const x = k === 'hp' ? M.realHp(v) : v[k], lo = Math.log10(Math.max(1, sorted[0])), hi = Math.max(lo + 0.3, Math.log10(sorted[sorted.length - 1]));
		const at = n => Math.max(0, Math.min(100, (Math.log10(Math.max(1, n)) - lo) / (hi - lo) * 100)), med = M.quant(sorted, 0.5), a = at(M.quant(sorted, 0.25)), b = at(M.quant(sorted, 0.75)), r = x / med, wild = r > 4 || r < 0.25;
		rg.querySelector('.m').style.cssText = `left:${a}%;width:${Math.max(2, b - a)}%`;
		rg.querySelector('.md').style.left = `${at(med)}%`;
		rg.querySelector('.d').style.left = `${at(x)}%`;
		rg.classList.toggle('w', wild);
		rg.title = `${sorted.length} monstros do mesmo tipo e de nível parecido: do menor (${short(sorted[0])}) ao maior (${short(sorted[sorted.length - 1])}). Típico: ${short(med)}`;
		vs.textContent = r > 0.95 && r < 1.05 ? 'típico' : r < 0.1 ? '< 0,1×' : r >= 1000 ? `${short(r)}×` : `${br(r, r < 10 ? 1 : 0)}×`;
		vs.classList.toggle('w', wild);
		return !wild ? '' : r > 1 ? `${NAMES[k]}: ${vs.textContent} o típico do nível` : `${NAMES[k]} bem abaixo do típico do nível`;
	}
	function fill(typing = null) {
		if (!ready()) return;
		const v = now(), o = native(), list = pares && M.near(pares, v.lv, type()), warn = [], busy = ctx.busy();
		for (const el of $$('.ma [data-k]')) {
			const k = el.dataset.k, f = el.querySelector('.ui-input, select');
			if (f !== typing) f.value = k === 'ev' ? String(v[k]) : String(v[k]);
			f.disabled = busy;
			el.classList.toggle('chg', v[k] !== o[k]);
			if (!el.classList.contains('ma-f')) continue;
			el.querySelector('small').textContent = el.querySelector('small').title = effect(k, v) || '\u00a0';
			const w = gauge(el, k, v, list);
			if (w && k !== 'xj') warn.push(w);
		}
		$('.ma-f[data-k="xm"]').hidden = !mvp();
		paintFor(typing);
		$('.ma-who').textContent = `entre ${['comuns', 'chefes', 'MVPs'][type()]} do nível`;
		$('.ma-aim').textContent = `Ele acerta ${br(M.hitsMe(v, eu()))}% dos golpes em você · você acerta ${br(M.hitsIt(v, eu()))}% nele (habilidades com acerto próprio mudam isso)`;
		for (const i of $$('.ma [data-bit]')) { i.checked = !!(v.mo >> i.dataset.bit & 1); i.disabled = busy; }
		const { secs } = against(v), was = against(o).secs;
		const my = $('.ma-my'), h = picked();
		if (my !== typing) my.value = String(Math.round(h ? h.my / h.secs : Number(prefs.dpsOwn) || 1e6));
		$('.ma-ttk').textContent = time(secs);
		$('.ma-was').textContent = ctx.attrs() ? `no jogo: ${time(was)}` : `${short(M.realHp(v))} de HP na prática`;
		$('.ma-ttk').title = dps().known ? 'Conta a defesa do monstro daquela luta e a deste. Não conta elemento, raça e tamanho' : 'Não conta defesa, elemento, raça e tamanho';
		if (pares) {
			const fair = M.fairExp(v, type(), pares).xb;
			if (v.xb > fair * 8) warn.unshift(`Dá ${short(v.xb / fair)}× a EXP comum para este HP: bom demais para upar`);
		}
		if ((v.mo >> 6 & 1) && (v.mo >> 7 & 1) && (v.mo >> 8 & 1)) warn.unshift('Imune a tudo: só morre de 1 em 1 de dano');
		$('.ma-warn').innerHTML = warn.map(t => `<div>${esc(t)}</div>`).join('') || '<div class="k">Dentro do comum para o nível.</div>';
	}
	function paint() {
		if (!ctx.visible('attr')) return;
		const ok = ready();
		$('.ma').style.visibility = ok ? '' : 'hidden';   // o lugar já é o final: nada pula quando a ficha chega
		if (!ok) return;
		if (!pares && !asking) asking = ctx.call('todos', 30000).then(b => { pares = JSON.parse(b).d; fill(); }).catch(e => toast(e.message || String(e), 'bad')).finally(() => { asking = null; });
		if (!levels && !askingLevels) askingLevels = ctx.call('niveis').then(b => { levels = JSON.parse(b); fill(); }).catch(() => {}).finally(() => { askingLevels = null; });   // servidor antigo: a linha fica desligada
		paintFights();
		const typing = root()?.activeElement;
		fill(typing?.matches?.('.ma [data-k] .ui-input, .ma-my, .ma-x .ui-input') ? typing : null);
	}

	// ------------------------------------------------------------ desafio
	function apply(id) {
		const v = now(), field = $(`[data-g="${id}"]`), n = Number(String(field?.value || '').replace(/\./g, '').replace(',', '.'));
		if (field && !(n > 0)) { toast('Digite um número maior que zero.', 'warn'); return; }
		if (!pares && ['all', 'exp', 'typ'].includes(id)) { toast('Ainda lendo os monstros do jogo. Tente de novo.', 'warn'); return; }
		let next, note = '';
		if (id === 'last') { const a = against(v); next = M.lastFor(v, n, a.eff); const got = against({ ...v, ...next }).secs; if (got < n * 0.95) note = ` O máximo é ${time(got)}: suba também a defesa.`; }
		else if (id === 'hurt') { next = M.hurt(v, Math.min(100, n), eu()); const p = M.spell({ ...v, ...next }, eu()) / eu()[1] * 100; if (p < n * 0.95) note = ` A magia chega a ${br(p, 1)}%: é o teto do ataque mágico.`; }
		else if (id === 'aim') next = M.aim(v, Math.min(100, n), eu());
		else if (id === 'all') next = M.scaleAll(v, n, pares);
		else if (id === 'exp') next = M.fairExp(v, type(), pares);
		else next = M.typical(v, type(), pares);
		put(next);
		fill();
		toast(`${Object.keys(next).filter(k => next[k] !== v[k]).map(k => NAMES[k]).join(', ') || 'Nada'} no rascunho.${note}`, note ? 'warn' : 'ok');
	}
	/** Opções do alvo (treino.hpp): 1 habilidades, 2 renasce, 4 parado, 8 imortal. */
	const mode = () => (['0', '1', '4'].includes(String(prefs.tryMode)) ? Number(prefs.tryMode) : 1);
	const options = () => mode() + (prefs.tryAgain ? 2 : 0) + (prefs.tryImmortal ? 8 : 0);
	function paintMode() { for (const b of $$('.ma-mode button')) b.classList.toggle('on', Number(b.dataset.mode) === mode()); }
	/** Vale também para o monstro que já está lá; sem ninguém no Campo, não faz nada. */
	const live = () => ctx.training(`opcoes ${options()}`).catch(err => toast(err.message || String(err), 'warn'));
	/** Rascunho no Campo de Treino, sem salvar. */
	async function trial() {
		const b = $('.ma-try'), id = ctx.sel(), { df, rs, dt } = now();
		b.disabled = true;
		try {
			const luta = ctx.luta() === ctx.savedLuta() ? '' : ctx.luta() || '-';   // habilidades e fases ainda não salvas também vão
			await ctx.training(`prova ${id} ${options()}${ctx.attrs() || luta ? ` ${ctx.attrs() || '-'}` : ''}${luta ? ` ${luta}` : ''}`);
			prefs.trials = [{ id, at: Date.now(), df, rs, dt }, ...(prefs.trials || [])].slice(0, 30);
			prefs.save?.();
			toast(`${ctx.nameOf(id)} está no Campo de Treino, como neste rascunho.`, 'ok');
		} catch (e) { toast(e.message || String(e), 'bad'); } finally { b.disabled = false; }
	}

	// ------------------------------------------------------------ ligações
	const pane = $('.ma');
	for (const i of pane.querySelectorAll('[data-k] .ui-input')) UiTheme.numMask(i, { max: Number(i.dataset.max) });
	UiTheme.numMask($('.ma-my'), { max: 1e13 });
	paintMode();
	$('.ma-again').checked = !!prefs.tryAgain;
	$('.ma-immortal').checked = !!prefs.tryImmortal;
	const min = k => (k === 'lv' || k === 'hp' || k === 'dt' ? 1 : Number($(`.ma [data-k="${k}"] .ui-input`)?.dataset.min) || 0);
	pane.addEventListener('input', e => {
		const k = e.target.closest('[data-k]')?.dataset.k, xl = e.target.matches('.ma-xl');
		if (xl || e.target.matches('.ma-xn')) { if (Number(e.target.value) >= 1) { prefs[xl ? 'expLv' : 'expJl'] = Number(e.target.value); prefs.save?.(); fill(e.target); } }
		else if (e.target.matches('.ma-my')) { prefs.dpsOwn = Number(e.target.value) || 0; prefs.dpsFrom = $('.ma-dps').value = 'own'; prefs.save?.(); fill(e.target); }
		else if (k && e.target.matches('.ui-input') && e.target.value !== '' && Number(e.target.value) >= min(k)) { put({ [k]: Number(e.target.value) }); fill(e.target); }
	});
	pane.addEventListener('change', e => {
		const t = e.target, k = t.closest('[data-k]')?.dataset.k;
		if (t.matches('.ma-xc')) { prefs.expJob = t.value; prefs.save?.(); fill(); }
		else if (t.matches('.ma-x .ui-input')) { const w = killer(); prefs.expLv = w.lv; prefs.expJl = w.jl; prefs.save?.(); fill(); }   // acima do máximo da classe: fica no máximo
		else if (t.matches('.ma-dps')) { prefs.dpsFrom = t.value; prefs.save?.(); fill(); }
		else if (t.matches('.ma-immortal')) { prefs.tryImmortal = t.checked; prefs.save?.(); live(); }
		else if (t.matches('.ma-again')) { prefs.tryAgain = t.checked; prefs.save?.(); live(); }
		else if (t.dataset.bit) { const b = 1 << t.dataset.bit, mo = now().mo; put({ mo: t.checked ? mo | b : mo & ~b }); fill(); }
		else if (k && t.tagName === 'SELECT') { put({ [k]: Number(t.value) }); fill(); }
		else if (k) fill();   // campo vazio ou abaixo do mínimo: volta ao valor que está valendo
	});
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ui-input')) { const g = e.target.dataset.g; if (g) apply(g); else e.target.blur(); } });
	pane.addEventListener('click', e => {
		const bk = e.target.closest('.bk'), go = e.target.closest('[data-go]')?.dataset.go;
		const x = e.target.closest('[data-x]')?.dataset.x;
		if (x) { if (x === 'me') Object.assign(prefs, { expJob: 'me', expLv: 0, expJl: 0 }); else prefs.expLv = now().lv; prefs.save?.(); fill(); }
		else if (bk) { const k = bk.closest('[data-k]').dataset.k; put({ [k]: native()[k] }); fill(); }
		else if (go) apply(go);
		else if (e.target.closest('[data-mode]')) { prefs.tryMode = Number(e.target.closest('[data-mode]').dataset.mode); prefs.save?.(); paintMode(); live(); }
		else if (e.target.closest('.ma-try')) trial();
		else if (e.target.closest('.ma-gone')) ctx.training('prova 0').then(() => toast('O monstro saiu do Campo de Treino.', 'ok')).catch(err => toast(err.message || String(err), 'warn'));
		else if (e.target.closest('.ma-out')) ctx.training('leave').catch(err => toast(err.message || String(err), 'warn'));
	});
	return { paint, count };
}
export default { HTML, CSS, create, parse, text, rebase, histLines };
