// DescPadrao (patches/editor-itens/DescPadrao.js): descrição do estilo do client iRO para o nosso padrão (#1892).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mod = code => import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
const load = () => mod(read('patches/editor-itens/DescPadrao.js'));
const DASH = '------------------------', SEP = '_______________________';
const plain = lines => lines.map(l => l.replace(/\^[0-9a-fA-F]{6}/g, ''));
const PIECES = { 'Rotten Wood Card': { name: 'Rotten Wood Card', card: true, locs: ['Armor'] }, 'Silva Papilia Card': { name: 'Silva Papilia Card', card: true, locs: ['Garment'] },
	'Thanatos Bow-AD': { name: 'Thanos Bow-AD', card: false, locs: ['Both_Hand'] } };
const ctx = { self: ['Thorn Armor'], card: false, slots: 1, locs: ['Armor'], piece: n => PIECES[n] || null, skills: new Set(['Rose Blossom', 'Striking']) };
const set = (...pieces) => ['^FF0000Set Bonus:^000000', ...pieces.map(p => (p === 'OR' ? p : `^4D4DFF${p}^000000`)), '          '];

test('refino, a cada N refinos e separador', async () => {
	const { padronizar } = await load();
	const r = padronizar(['For every 2 refine levels, POW + 1.', DASH, 'For every refine level, P.ATK + 7.', DASH, 'When refined to +11 or higher, increases Rose Blossom damage by 30%.'], ctx);
	assert.deepStrictEqual(plain(r.lines), ['For each 2 Refine Levels:', 'POW + 1.', SEP, 'For each Refine Level:', 'P.ATK + 7.', SEP, 'Refine Level +11:', 'Increases Rose Blossom damage by 30%.']);
	assert.ok(r.lines.at(-1).includes('^009900Rose Blossom^000000'));
	assert.deepStrictEqual(r.raw, []);
});

test('conjunto: carta que encaixa nesta peça, carta de outra peça e nome que o jogo mostra', async () => {
	const { padronizar } = await load();
	const head = async (...p) => plain(padronizar([...set('Thorn Armor [1]', ...p), 'POW + 7.'], ctx).lines)[0];
	assert.strictEqual(await head('Rotten Wood Card'), 'When compounded with Rotten Wood Card:');
	assert.strictEqual(await head('Silva Papilia Card'), 'When equipped with Silva Papilia Card:');
	assert.strictEqual(await head('Thanatos Bow-AD [2]'), 'When equipped with Thanos Bow-AD:');
	assert.strictEqual(await head('Rotten Wood Card', 'OR', 'Silva Papilia Card'), 'When equipped with Rotten Wood Card or Silva Papilia Card:');
	assert.strictEqual(await head('Silva Papilia Card', 'Thanatos Bow-AD'), 'When equipped with Silva Papilia Card and Thanos Bow-AD:');
});

test('conjunto: condição com ponto final vale só na linha dela', async () => {
	const { padronizar } = await load();
	const r = padronizar([...set('Thorn Armor [1]', 'Thanatos Bow-AD [2]'), 'When the weapon is refined to +10, P.ATK +10.', 'ATK + 5.'], ctx);
	assert.deepStrictEqual(plain(r.lines), ['When equipped with Thanos Bow-AD:', 'ATK + 5.', SEP, 'Refine Level of Thanos Bow-AD is +10 or higher:', 'P.ATK +10.']);
});

test('grau, condição dentro de condição e duas na mesma linha', async () => {
	const { padronizar } = await load();
	const r = padronizar(['^CC3D3D[Grade Bonus]^000000', '^4D4DFF[Grade D]^000000 MHP +15%.', '[Grade C] When equipped by Arch Mage, INT +1. When equipped by Warlock, INT +2.',
		'^4D4DFF[Grade A]^000000 When refined to +13, ATK +1.', DASH, 'When refined to +10 or higher,', '  ', 'When Base STR is 108 or higher, ATK + 50.', 'When Base AGI 108 or higher, ASPD + 1.'], ctx);
	assert.deepStrictEqual(plain(r.lines), ['[Grade Bonus]', '[Grade D]: MHP +15%.', '[Grade C]:', 'When equipped by Arch Mage:', 'INT +1.', '[Grade C]:', 'When equipped by Warlock:', 'INT +2.',
		'[Grade A]:', 'Refine Level +13:', 'ATK +1.', SEP, 'Refine Level +10:', 'Base STR at least 108:', 'ATK + 50.', 'Refine Level +10:', 'Base AGI at least 108:', 'ASPD + 1.']);
});

test('ficha: requisitos num bloco próprio; "Class" de tipo e de classe', async () => {
	const { padronizar } = await load();
	const r = padronizar(['ATK + 1.', DASH, 'Class : ^777777Accessory(Left)^000000', 'Def : 0', 'Location : Lower', 'Weight : 10', 'Required Level : 230', 'Class : ^777777Inquisitor^000000'], ctx);
	assert.deepStrictEqual(plain(r.lines), ['ATK + 1.', SEP, 'Type: Accessory(Left)', 'Defense: 0', 'Position: Lower', 'Weight: 10', SEP, 'Requirement:', 'Base Level 230', 'Inquisitor']);
});

test('o que não entende fica como estava e vai para raw', async () => {
	const { padronizar, foraDoPadrao } = await load();
	const line = 'When total base basic status 300 or higher,';
	const r = padronizar([line, 'MHP + 20%', DASH, 'Weight : 1'], ctx);
	assert.deepStrictEqual(r.lines.slice(0, 2), [line, 'MHP + 20%']);
	assert.deepStrictEqual(r.raw, [line]);
	assert.ok(foraDoPadrao(['a', DASH]) && !foraDoPadrao(['a', SEP]));
});

test('texto antigo do iRO: sem separador, ficha em duas colunas e ataque da arma solto', async () => {
	const { padronizar } = await load();
	const t = (...l) => plain(padronizar(l, ctx).lines);
	assert.deepStrictEqual(t('ATK + 1.', '  ', 'When refined to +7 or higher', 'ASPD +10%', 'If its refine level is 9 or above, MaxHP + 5%.', 'When equipped with Rotten Wood Card, ATK + 2.',
		'Type : ^777777Helm^000000 Defense : ^7777770^000000', 'Requires Level: 130', 'Usable By: All Jobs'),
	['ATK + 1.', SEP, 'Refine Level +7:', 'ASPD +10%', SEP, 'Refine Level +9:', 'MaxHP + 5%.', SEP, 'When equipped with Rotten Wood Card:', 'ATK + 2.', SEP, 'Type: Helm', 'Defense: 0', SEP,
		'Requirement:', 'Base Level 130', 'All Jobs']);
	assert.deepStrictEqual(t('When refined to +7,', 'SP + 1', 'ATK + 360, MATK + 160', '', 'Type: Book', 'Weapon Level : 4'),
		['Refine Level +7:', 'SP + 1', SEP, 'Type: Book', 'Weapon Level: 4', 'Attack: 360', 'Magic Attack: 160']);
	assert.deepStrictEqual(t('When Inspiration Lv.5, INT + 20.', 'When using Inspiration lv5,', 'ATK + 1'), ['When level 5 Inspiration is learned:', 'INT + 20.', 'When using Inspiration lv5,', 'ATK + 1']);
	assert.deepStrictEqual(t('When equipped with Moonlight pet,', 'ATK + 1'), ['When equipped with Moonlight pet,', 'ATK + 1']);
});

test('consertar mexe só na linha mal escrita', async () => {
	const { consertar } = await load();
	const fix = (...l) => plain(consertar(l));
	assert.deepStrictEqual(fix('ATK +1', 'If refine to + 5', 'Every Refine Decreases Damage taken from ^FF0000Insect^000000 race by 1%.'),
		['ATK +1', 'Refine Level +5:', 'For each Refine Level:', 'Decreases Damage taken from Insect race by 1%.']);
	assert.deepStrictEqual(fix('Refine Level of Chaos Sword at least +14:', "When Pantie's Refine Level +7:"), ['Refine Level of Chaos Sword is +14 or higher:', 'Refine Level of Pantie is +7 or higher:']);
	const keep = ['Refine Level of Evil Dragon Armor is +6 to +8:', 'every Refine of axe further inrease damage by 5%.', 'Refine Level of A and B each is +7:'];
	assert.deepStrictEqual(fix(...keep), keep);
});

test('todo cabeçalho escrito é reconhecido pelo ItemTooltip', async () => {
	const { padronizar } = await load();
	const src = read('patches/ItemTooltip.js');
	const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b); assert.ok(i >= 0 && j > i, `âncora sumiu do ItemTooltip: ${a}`); return src.slice(i, j); };
	const { headOf } = await mod(`const strip = s => String(s || '').replace(/\\^[0-9a-fA-F]{6}/g, '');\n${cut('const REFINE_AT', '/** Teto de atributo:')}${cut('function capAttr', '/** Quantas vezes')}\nexport { headOf };`);
	const cases = { 'For every 3 refine level, X +1.': 'every', 'If refine rate is 9 or higher, X +1.': 'at', 'When Weapon refined to +9 or higher, X +1.': 'oat', 'For every 2 refine level of Shoes, X +1.': 'oevery',
		'When Shield Grade is B or higher, X +1.': 'ograde', 'When total refine level of set is 18 or higher, X +1.': 'settotal', 'For every 10 Base Level, X +1.': 'level', 'When Base Level is 200 or higher, X +1.': 'lvmin',
		'If Base Level is 200 or lower, X +1.': 'lvmax', 'When Base Level is below 100, X +1.': 'lvmax', 'For every 10 pure STR, X +1.': 'attr', 'If pure VIT is 100, X +1.': 'attrmin', 'When equipped by Merchant classes, X +1.': 'class',
		'For every level of Striking learned, X +1.': 'skill', 'When learned Striking Lv 5, X +1.': 'learned' };
	for (const [line, kind] of Object.entries(cases)) {
		const { lines } = padronizar([line], ctx);
		assert.strictEqual(headOf(plain(lines)[0])?.kind, kind, `${line} → ${plain(lines)[0]}`);
		assert.strictEqual(lines[1], 'X +1.');
	}
});
