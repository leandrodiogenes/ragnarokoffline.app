// Limite de combos ativos do Álbum (#1478): node scripts/midgard/test-album-combos.mjs
// Roda os trechos REAIS da AlbumWindow que decidem vaga, estado e aviso.
import fs from 'node:fs';
const A = fs.readFileSync(new URL('../../patches/AlbumWindow.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = re => { const m = re.exec(A); if (!m) throw Error(`não achei ${re}`); return m[0]; };
let bad = 0;
const ck = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', n, ok ? '' : JSON.stringify(x)); };
const janela = (cfg, active) => new Function('cfg', 'data', `
	const msgs = [], pedidos = [];
	let busy = false;
	const setMessage = (t, tom) => { msgs.push([t, tom]); }, refresh = async () => {}, act = fn => fn();
	const request = async linha => { pedidos.push(linha); return { active: data.active }; };
	${cut(/const comboLimit = [^\n]*\n/)}${cut(/const comboSlot = [^\n]*\n/)}${cut(/const comboFull = [^\n]*\n/)}${cut(/const toggleCombo = [^\n]*\n/)}
	return { comboLimit, comboSlot, comboFull, toggleCombo, msgs, pedidos };`)(cfg, { active });
ck('sem resposta do servidor: 4', janela({}, []).comboLimit() === 4);
ck('usa o limite configurado', janela({ combos: 6 }, []).comboLimit() === 6);
const cheia = janela({ combos: 4 }, [1000, 1006, 1011, 1022]);
cheia.toggleCombo({ id: 1015, name: 'Niflheim' }, true);
ck('cheio: avisa e não manda pedido', cheia.pedidos.length === 0 && /Limite de 4/.test(cheia.msgs[0]?.[0]) && cheia.msgs[0][1] === 'error', cheia.msgs);
cheia.toggleCombo({ id: 1000, name: 'Campos' }, false);
ck('cheio: desativar continua funcionando', cheia.pedidos.join() === 'combo off 1000', cheia.pedidos);
const vaga = janela({ combos: 4 }, [1000, 1006, 1011]);
vaga.toggleCombo({ id: 1015, name: 'Niflheim' }, true);
ck('com vaga: manda o pedido', vaga.pedidos.join() === 'combo on 1015', vaga.pedidos);
const baixou = janela({ combos: 2 }, [1000, 1006, 1011]);
ck('limite baixado: só os dois primeiros contam', [1000, 1006, 1011, 1015].map(id => baixou.comboSlot({ id })).join() === 'true,true,false,false');
// Tipos de bônus (#1479): o servidor grava o índice, então as duas listas têm de ser iguais.
const cpp = fs.readFileSync(new URL('../../third-party/midgard/files/src/map/midgard/album.cpp', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const servidor = [.../const s_kind KINDS\[\] = \{([\s\S]*?)\n\};/.exec(cpp)[1].matchAll(/\{ "([^"]+)"/g)].map(m => m[1]);
const client = new Function(`${cut(/const KINDS = \[[\s\S]*?\];/)} return KINDS;`)();
ck('KINDS igual no servidor e na janela', servidor.join() === client.join(), servidor.map((k, i) => [k, client[i]]).filter(([a, b]) => a !== b));
const texto = new Function('fmt', `const FRASE = {}; ${cut(/const bonusText = [^\n]*\n/)} return bonusText;`)(n => n.toLocaleString('pt-BR'))([['Custo de SP %', -20], ['HP por abate', 2000]]);
ck('bônus negativo sai com um sinal só', texto === 'Custo de SP -20%, HP por abate +2.000', texto);
// Combo que evolui, frases dos efeitos e peso por carta repetida (#1490)
const evolui = (have, extra = [25, 50, 6, 18, -3, 5, 10, 20, 40]) => new Function('cat', 'data', 'cfg', 'fmt', `
	const el = (_t, className) => ({ className }), have = id => data.have[id] || 0, need = id => cfg.need[cat.get(id)?.tier] || 1;
	const comboNeed = (k, id) => (cat.get(id)?.tier === 3 ? 1 : Math.min(need(id), k.need));
	${cut(/const KINDS = \[[\s\S]*?\];/)}
	${cut(/const CRESCE = [^\n]*\n/)}${cut(/const pct1 = [^\n]*\n/)}${cut(/const FRASE = \{[\s\S]*?\n\};/)}
	${cut(/const bonusText = [^\n]*\n/)}${cut(/const repetidas = [^\n]*\n/)}${cut(/const comboCommons = [\s\S]*?\n(?=const comboSlot)/)}
	return { KINDS, CRESCE, bonusText, comboLevel, comboBonus, levelLine };`)(new Map([[1, { tier: 1 }], [2, { tier: 2 }], [9, { tier: 3 }]]), { have }, { need: [0, 10, 3, 1], extra }, n => n.toLocaleString('pt-BR'));
const kb = { cards: [1, 2, 9], need: 3, bonus: [['ATK', 10], ['Chance de drop %', 10], ['Segunda chance (min)', 10]] };
const cresce = new Function('k', `return ${/constexpr bool grows\(int32 k\) \{\n\treturn ([^;]+);/.exec(cpp)[1]};`);
ck('os mesmos bônus crescem no servidor e na janela', evolui({}).KINDS.every((n, i) => evolui({}).CRESCE.has(n) === !!cresce(i)));
ck('nível do combo pelas cartas', [{}, { 1: 3, 2: 3 }, { 1: 3, 2: 3, 9: 1 }, { 1: 10, 2: 3, 9: 1 }, { 1: 20, 2: 5, 9: 1 }, { 1: 20, 2: 6, 9: 1 }].map(h => evolui(h).comboLevel(kb)).join() === '0,0,1,2,2,3');
ck('combo só de MVP não evolui', evolui({ 9: 5 }).comboLevel({ cards: [9], need: 1, bonus: [] }) === 1);
const n3 = evolui({ 1: 20, 2: 6, 9: 1 });
ck('nível 3: atributo cresce, drop e efeito não', n3.bonusText(n3.comboBonus(kb)) === 'ATK +15, Chance de drop +10%, Golpe fatal deixa com 30% do HP, a cada 10 min', n3.bonusText(n3.comboBonus(kb)));
ck('peso conta as cópias além da primeira', n3.bonusText([['Peso por carta repetida', 20]]) === 'Peso +20 por carta repetida no álbum (agora +480)', n3.bonusText([['Peso por carta repetida', 20]]));
process.exit(bad ? 1 : 0);
