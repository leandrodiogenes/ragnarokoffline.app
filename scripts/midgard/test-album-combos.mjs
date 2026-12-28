// Limite de combos ativos do Álbum (#1478): node scripts/midgard/test-album-combos.mjs
// Roda os trechos REAIS da AlbumWindow que decidem vaga, estado e aviso.
import fs from 'node:fs';
const A = fs.readFileSync(new URL('../../patches/AlbumWindow.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = re => { const m = re.exec(A); if (!m) throw Error(`não achei ${re}`); return m[0]; };
let bad = 0;
const ck = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', n, ok ? '' : JSON.stringify(x)); };
const janela = (cfg, active) => new Function('cfg', 'data', `
	const msgs = [], pedidos = [], fechou = [];
	let busy = false, comboTroca = 0, comboUm = 0, falha = 0;
	const setMessage = (t, tom) => { msgs.push([t, tom]); }, refresh = async () => {}, updateCombos = () => {}, comboClose = () => fechou.push(1);
	const act = async fn => { try { await fn(); } catch (e) { setMessage(e.message, 'error'); } };
	const request = async linha => { pedidos.push(linha); const [, op, id] = linha.split(' '); if (op === 'on' && falha) { falha = 0; throw Error('caiu'); } data.active = op === 'on' ? [...data.active, +id] : data.active.filter(x => x !== +id); return { active: data.active }; };
	${cut(/const comboLimit = [^\n]*\n/)}${cut(/const comboSlot = [^\n]*\n/)}${cut(/const comboFull = [^\n]*\n/)}${cut(/function toggleCombo[\s\S]*?\n}\n/)}${cut(/function swapCombo[\s\S]*?\n}\n/)}
	return { comboLimit, comboSlot, toggleCombo, swapCombo, msgs, pedidos, data, troca: () => comboTroca, cair: () => { falha = 1; } };`)(cfg, { active });
const vez = () => new Promise(r => setTimeout(r, 5));
ck('sem resposta do servidor: 4', janela({}, []).comboLimit() === 4);
ck('usa o limite configurado', janela({ combos: 6 }, []).comboLimit() === 6);
const cheia = janela({ combos: 4 }, [1000, 1006, 1011, 1022]), niflheim = { id: 1015, name: 'Niflheim' }, campos = { id: 1000, name: 'Campos' };
cheia.toggleCombo(niflheim, true);
ck('cheio: pede quem sai e não manda pedido', cheia.pedidos.length === 0 && cheia.troca() === 1015 && /4 vagas estão cheias/.test(cheia.msgs[0]?.[0]) && cheia.msgs[0][1] === 'warn', cheia.msgs);
cheia.toggleCombo(niflheim, true);
ck('cheio: clicar de novo desiste', cheia.troca() === 0 && cheia.pedidos.length === 0);
cheia.swapCombo(campos, niflheim); await vez();
ck('troca: tira um e põe o outro', cheia.pedidos.join() === 'combo off 1000,combo on 1015' && cheia.data.active.join() === '1006,1011,1022,1015', cheia.pedidos);
const cai = janela({ combos: 4 }, [1000, 1006, 1011, 1022]); cai.cair(); cai.swapCombo(campos, niflheim); await vez();
ck('troca que falha no meio devolve quem saiu', cai.data.active.includes(1000) && cai.data.active.length === 4 && cai.msgs.at(-1)[1] === 'error', cai.data.active);
const vaga = janela({ combos: 4 }, [1000, 1006, 1011]); vaga.toggleCombo(niflheim, true); await vez();
ck('com vaga: manda o pedido', vaga.pedidos.join() === 'combo on 1015', vaga.pedidos);
const baixou = janela({ combos: 2 }, [1000, 1006, 1011]);
ck('limite baixado: só os dois primeiros contam', [1000, 1006, 1011, 1015].map(id => baixou.comboSlot({ id })).join() === 'true,true,false,false');
// Cards (#1496): assunto de cada bônus e a arrumação das colunas
const { columnsFor } = await import('../../patches/theme/CardGrid.js');
ck('colunas pela largura', [300, 612, 622, 938, 2600].map(w => columnsFor(w, 306, 10)).join() === '1,1,2,3,8', [300, 612, 622, 938, 2600].map(w => columnsFor(w, 306, 10)));
const tipos = new Function(`${cut(/const KINDS = \[[\s\S]*?\];/)}\n${cut(/const COMBO_TIPOS = \[[\s\S]*?\n\];/)} const n = COMBO_TIPOS.flatMap(t => t[3]); return { falta: KINDS.filter(k => !n.includes(k)), sobra: n.filter(k => !KINDS.includes(k)), dobro: n.filter((k, i) => n.indexOf(k) !== i) };`)();
ck('todo tipo de bônus está em um assunto, e em um só', !tipos.falta.length && !tipos.sobra.length && !tipos.dobro.length, tipos);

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
	return { KINDS, CRESCE, bonusText, comboLevel, comboBonus, comboTarget, comboNext };`)(new Map([[1, { tier: 1 }], [2, { tier: 2 }], [9, { tier: 3 }]]), { have }, { need: [0, 10, 3, 1], extra }, n => n.toLocaleString('pt-BR'));
const kb = { cards: [1, 2, 9], need: 3, bonus: [['ATK', 10], ['Chance de drop %', 10], ['Segunda chance (min)', 10]] };
const cresce = new Function('k', `return ${/constexpr bool grows\(int32 k\) \{\n\treturn ([^;]+);/.exec(cpp)[1]};`);
ck('os mesmos bônus crescem no servidor e na janela', evolui({}).KINDS.every((n, i) => evolui({}).CRESCE.has(n) === !!cresce(i)));
ck('nível do combo pelas cartas', [{}, { 1: 3, 2: 3 }, { 1: 3, 2: 3, 9: 1 }, { 1: 10, 2: 3, 9: 1 }, { 1: 20, 2: 5, 9: 1 }, { 1: 20, 2: 6, 9: 1 }].map(h => evolui(h).comboLevel(kb)).join() === '0,0,1,2,2,3');
ck('combo só de MVP não evolui', evolui({ 9: 5 }).comboLevel({ cards: [9], need: 1, bonus: [] }) === 1);
const n2 = evolui({ 1: 20, 2: 5, 9: 1 }), n0 = evolui({ 1: 2, 2: 3 });
ck('meta do próximo nível: dobro no 2, a do combo no incompleto, MVP sempre 1 (#1587)', [1, 2, 9].map(id => n2.comboTarget(kb, id)).join() === '20,6,1' && [1, 2, 9].map(id => n0.comboTarget(kb, id)).join() === '3,3,1');
ck('o que falta para o próximo nível', JSON.stringify([n2.comboNext(kb), n0.comboNext(kb), evolui({ 1: 20, 2: 6, 9: 1 }).comboNext(kb)]) === '[{"level":2,"next":3,"short":[2]},{"level":0,"next":1,"short":[1,9]},{"level":3,"next":0,"short":[]}]', [n2.comboNext(kb), n0.comboNext(kb)]);
const n3 = evolui({ 1: 20, 2: 6, 9: 1 });
ck('nível 3: atributo cresce, drop e efeito não', n3.bonusText(n3.comboBonus(kb)) === 'ATK +15, Chance de drop +10%, Golpe fatal deixa com 30% do HP, a cada 10 min', n3.bonusText(n3.comboBonus(kb)));
ck('peso conta as cópias além da primeira', n3.bonusText([['Peso por carta repetida', 20]]) === 'Peso +20 por carta repetida no álbum (agora +480)', n3.bonusText([['Peso por carta repetida', 20]]));
process.exit(bad ? 1 : 0);
