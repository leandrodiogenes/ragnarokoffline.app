// ScriptDesc (patches/editor-itens/ScriptDesc.js): do Script do item para a descrição (#920).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const load = () => import(`data:text/javascript;base64,${fs.readFileSync(path.join(__dirname, '../patches/editor-itens/ScriptDesc.js')).toString('base64')}`);
const plain = lines => lines.map(l => l.replace(/\^[0-9a-fA-F]{6}/g, ''));

test('bônus simples numa linha e frases', async () => {
	const { generate } = await load();
	const r = generate('bonus bBaseAtk,100;\nbonus bPow,10;\nbonus bDelayrate,-10;\nbonus2 bAddClass,Class_All,15;');
	assert.deepStrictEqual(r.skipped, []);
	assert.deepStrictEqual(plain(r.lines), ['ATK +100, POW +10.', 'Decreases After Skill Delay by 10%.', 'Increases Physical Damage against enemies of every class by 15%.']);
});

test('acumulador por refino, conta por refino e teto', async () => {
	const { generate } = await load();
	const r = generate('.@r = getrefine();\n.@a = 5;\nif (.@r>=7) .@a += 10;\nbonus bAtkRate,.@a;\nbonus bMatk,5*(.@r/2);\nbonus bMaxHP,min(100*.@r,1000);');
	assert.deepStrictEqual(r.skipped, []);
	const t = plain(r.lines).join('\n');
	assert.match(t, /^ATK \+5%\./);
	assert.match(t, /For each 2 Refine Levels:\nMATK \+5\./);
	assert.match(t, /MaxHP \+100 \(up to \+10 Refine Level\)\./);
	assert.match(t, /Refine Level \+7:\nATK \+10%\./);
});

test('conjunto: refino e grau da outra peça pelo nome', async () => {
	const { comboBlock } = await load();
	const script = 'bonus2 bSkillAtk,"MT_SPARK_BLASTER",15;\nif (getequiprefinerycnt(EQI_HAND_R) >= 10) { bonus2 bSkillAtk,"MT_SPARK_BLASTER",15; }\nif (getenchantgrade(EQI_HAND_R) >= ENCHANTGRADE_C) { bonus bPatk,10; }';
	const r = comboBlock(script, ['Mace'], { slots: { EQI_HAND_R: 'Mace' }, setSlots: 2, skillNames: () => 'Spark Blaster' });
	const t = plain(r.lines).join('\n');
	assert.match(t, /^When equipped with Mace:\nIncreases Damage of Spark Blaster by 15%\./);
	assert.match(t, /Refine Level of Mace is \+10 or higher:/);
	assert.match(t, /If the Mace's Grade is C or higher:\nP\.ATK \+10\./);
});

test('o que não entende vai para skipped, sem inventar texto', async () => {
	const { generate } = await load();
	const r = generate('bonus bStr,1;\nswitch(x) { case 1: bonus bAgi,1; break; }\nsc_start SC_BLESSING,1000,10;');
	assert.deepStrictEqual(plain(r.lines), ['STR +1.']);
	assert.strictEqual(r.skipped.length, 2);
});
