// Regras das configurações salvas (#275): node scripts/midgard/test-config.mjs [dump.json]
// dump.json (opcional): {chave: valor} de um localStorage de verdade.
import fs from 'node:fs';
class Store {
	constructor(o = {}) { this.m = new Map(Object.entries(o)); }
	get length() { return this.m.size; }
	key(i) { return [...this.m.keys()][i] ?? null; }
	getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
	setItem(k, v) { this.m.set(k, String(v)); }
	removeItem(k) { this.m.delete(k); }
}
const { kept, merge, snapshot, applyPending, clean, GROUPS } = await import('../../patches/client/ConfigStore.mjs');
let bad = 0;
const ck = (name, ok) => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', name); };
const ALL = GROUPS.map(g => g[0]);
for (const k of ['roAgent', 'WinLogin', 'ragnarok:plugin:autologin:state', 'ItemMarks_150001', 'StoragePages', 'StoragePagesIndex', 'IconesDebug', 'RoConfigPendente', 'ragnarok:phone:ChatBox'])
	ck(`nunca guarda ${k}`, !kept(k));
for (const k of ['ShortCutControls', 'InventoryV3', 'CacadasMvp', 'ragnarok:plugin:storage-manager:view']) ck(`guarda ${k}`, kept(k));
const win = '{"x":10,"y":20,"hotkey":{"code":"KeyB"},"tab":"mobs","_version":1}', now = '{"x":1,"y":2,"hotkey":null,"tab":"mvp","_version":1}';
ck('tudo = igual ao salvo', merge('W', now, win, ALL) === win);
ck('só janelas', merge('W', now, win, ['janelas']) === '{"x":10,"y":20,"hotkey":null,"tab":"mvp","_version":1}');
ck('só atalhos', merge('W', now, win, ['atalhos']) === '{"x":1,"y":2,"hotkey":{"code":"KeyB"},"tab":"mvp","_version":1}');
ck('só preferências', JSON.parse(merge('W', now, win, ['prefs'])).tab === 'mobs' && JSON.parse(merge('W', now, win, ['prefs'])).x === 1);
ck('janela que não existia', merge('W', null, win, ['janelas']) === '{"x":10,"y":20,"_version":1}');
ck('vídeo não leva janela', merge('W', now, win, ['video']) === null && merge('Graphics', '{}', '{"a":1}', ['janelas']) === null);
ck('chave inteira', merge('ShortCutControls', '{}', '{"a":1}', ['atalhos']) === '{"a":1}');
ck('bloqueada nem na recuperação total', merge('roAgent', null, '1', ALL) === null);
ck('texto simples é preferência', merge('HOM_AGGRESSIVE', '0', '1', ['prefs']) === '1' && merge('HOM_AGGRESSIVE', '0', '1', ['video']) === null);
ck('posição da tela', snapshot(new Store({ W: now }), () => ({ x: 7, y: 8 })).W.startsWith('{"x":7,"y":8'));
const s = new Store({ W: now, roAgent: '1', RoConfigPendente: JSON.stringify({ groups: ALL, keys: { W: win, roAgent: '0', WinLogin: '{}' } }) });
ck('aplica a pendente', applyPending(s) === 1 && s.getItem('W') === win && s.getItem('roAgent') === '1' && s.getItem('WinLogin') === null && s.getItem('RoConfigPendente') === null);
s.setItem('RoConfigPendente', '{ruim');
ck('pendente estragada não quebra', applyPending(s) === 0 && s.getItem('RoConfigPendente') === null);
const c = new Store({ undefined: '1', 'ragnarok:plugin:huntcraft:a': '1', 'ragnarok:plugin:dps-meter:b': '1', 'ragnarok:plugin:storage-manager:view': '1', W: '1' });
clean(c, { huntcraft: {} });
ck('limpa só o que sobrou', [...c.m.keys()].join() === 'ragnarok:plugin:huntcraft:a,ragnarok:plugin:storage-manager:view,W');
if (process.argv[2]) {
	const dump = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), snap = snapshot(new Store(dump));
	const size = JSON.stringify(snap).length;
	console.log(`     dump: ${Object.keys(dump).length} chaves -> ${Object.keys(snap).length} guardadas, ${size} caracteres`);
	ck('cabe no envio ao fechar (60 KB)', size < 60000);
	const fresh = new Store({ RoConfigPendente: JSON.stringify({ groups: ALL, keys: snap }) });
	applyPending(fresh);
	ck('ida e volta completa', JSON.stringify(snapshot(fresh)) === JSON.stringify(snap));
	const part = new Store({ RoConfigPendente: JSON.stringify({ groups: ['janelas'], keys: snap }) });
	applyPending(part);
	ck('recuperar só janelas não traz atalhos', part.getItem('ShortCutControls') === null && part.getItem('InventoryV3') !== null && !/hotkey/.test([...part.m.values()].join()));
}
console.log(bad ? `${bad} FALHA(S)` : 'tudo certo');
process.exit(bad ? 1 : 0);
