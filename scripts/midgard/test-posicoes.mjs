// Contas da posição das janelas por tamanho de tela (épico 41, #582-#585): node scripts/midgard/test-posicoes.mjs
// Casos com as janelas do jogo do usuário lidas em 2026-12-13 (1902 × 991 em modo janela, monitor 5120 × 1440).
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../patches/WindowPlaceMath.js', import.meta.url), 'utf8');
const M = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
const { anchorOf, placeOf, migrateFrom, normalize, anchorFor, recordMove, rememberScreen, nearestScreen, screenKey, anchorText, recordSize, sizeFor, MAX_SCREENS, cleanScale, scalesFor, recordScale } = M;

let bad = 0;
const ck = (name, ok, extra = '') => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', name, ok ? '' : extra); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FHD = [1902, 991], UW = [5120, 1440];

// ---- âncora: referência mais próxima
const tracker = anchorOf(1652, 420, 250, 361, ...FHD);
ck('rastreador colado na direita = direita 0', tracker.h === 'R' && tracker.dx === 0, JSON.stringify(tracker));
ck('rastreador no meio vertical (+105)', tracker.v === 'M' && tracker.dy === 105, JSON.stringify(tracker));
ck('rastreador no ultrawide continua colado na direita', placeOf(tracker, 250, 361, ...UW)[0] === 5120 - 250);
const mvp = anchorOf(0, 247, 250, 442, ...FHD);
ck('MVPs colado na esquerda', mvp.h === 'L' && mvp.dx === 0);
const guia = anchorOf(290, 87, 290, 137, ...FHD);
ck('Guia: esquerda 290, topo 87', eq(guia, { h: 'L', dx: 290, v: 'T', dy: 87 }), JSON.stringify(guia));
const bar = anchorOf(1182, 843, 326, 136, ...FHD);
ck('barra perto do meio: empate borda/centro fica no centro', bar.h === 'C' && bar.dx === 394, JSON.stringify(bar));
ck('barra a 12 px da base = base 12', bar.v === 'B' && bar.dy === 12);
const chat = anchorOf(0, 758, 615, 233, ...FHD);
ck('chat colado na esquerda e na base', eq(chat, { h: 'L', dx: 0, v: 'B', dy: 0 }), JSON.stringify(chat));
ck('até 10 px da borda é ímã (0)', anchorOf(8, 200, 100, 100, ...FHD).dx === 0 && anchorOf(1902 - 109, 200, 100, 100, ...FHD).h === 'R');
ck('a 11 px da borda guarda 11', anchorOf(11, 200, 100, 100, ...FHD).dx === 11);
const mid = anchorOf(851, 400, 200, 100, ...FHD);
ck('janela no centro = centro 0', mid.h === 'C' && mid.dx === 0, JSON.stringify(mid));
ck('ida e volta na mesma tela devolve a posição', eq(placeOf(guia, 290, 137, ...FHD), [290, 87]) && eq(placeOf(bar, 326, 136, ...FHD), [1182, 843]));
ck('escala 1,5 (retângulo maior) colada na direita continua colada', placeOf(anchorOf(1902 - 375, 100, 375, 300, ...FHD), 375, 300, ...UW)[0] === 5120 - 375);
ck('janela maior que a tela: placeOf pode sair (o clamp põe dentro)', placeOf({ h: 'R', dx: 0, v: 'T', dy: 0 }, 3000, 100, ...FHD)[0] < 0);
ck('texto da âncora', anchorText(tracker) === 'direita 0 · meio +105' && anchorText(bar) === 'centro +394 · base 12', anchorText(bar));

// ---- migração (#584)
const sc = migrateFrom({ x: 2399, y: 1217, w: 326, h: 136 }, FHD, [5120, 1400]);
ck('ShortCut salvo do ultrawide: veio de outra tela', sc.other && sc.screen[0] === 5120, JSON.stringify(sc));
ck('ShortCut do ultrawide = centro', sc.anchor.h === 'C' && Math.abs(sc.anchor.dx) <= 2, JSON.stringify(sc.anchor));
const fits = migrateFrom({ x: 1652, y: 420, w: 250, h: 361 }, FHD, [5120, 1400]);
ck('posição que cabe = tela atual', !fits.other && eq(fits.anchor, tracker));
const chatV2 = migrateFrom({ x: 0, y: 1369, w: 615, h: 233, magnet: { LEFT: true, BOTTOM: true } }, FHD, [5120, 1400]);
ck('ímã gravado vira 0 px da borda', eq(chatV2.anchor, { h: 'L', dx: 0, v: 'B', dy: 0 }), JSON.stringify(chatV2));
const huge = migrateFrom({ x: 6000, y: 100, w: 300, h: 100 }, FHD, [5120, 1400]);
ck('maior que o monitor: menor tela em que caberia', huge.screen[0] === 6300 && huge.anchor.h === 'R' && huge.anchor.dx === 0, JSON.stringify(huge));
const neg = migrateFrom({ x: -50, y: -5, w: 300, h: 100 }, FHD, [5120, 1400]);
ck('negativo vira 0', neg.anchor.h === 'L' && neg.anchor.dx === 0 && neg.anchor.v === 'T');

// ---- tamanho em % de cada widget, por tela (#1753)
{
	ck('tamanho: de 5 em 5, entre 50 e 200; lixo vira 100', eq([112, 20, 900, '125', 'x', null, NaN, 0, -30].map(cleanScale), [110, 50, 200, 125, 100, 100, 100, 100, 100]));
	const s = normalize({ telas: { '1902x991': { usada: 1, janelas: {} } }, escalas: { A: 100, B: 'x', C: 131 } });
	ck('estado antigo é consertado e 100% não fica guardado', eq(s.telas['1902x991'].escalas, {}) && eq(s.escalas, { C: 130 }));
	delete s.escalas.C;
	recordScale(s, 'LootCounter', 130, ...UW, 2);
	ck('aumentar no 5K não muda a tela já lembrada', eq(scalesFor(s, ...UW), { LootCounter: 130 }) && eq(scalesFor(s, ...FHD), {}));
	ck('tela ainda não lembrada começa com a última escolha', eq(scalesFor(s, 1280, 720), { LootCounter: 130 }));
	rememberScreen(s, '1280x720', 'X', { h: 'L', dx: 0, v: 'T', dy: 0 }, 3);
	ck('e continua com ela quando passa a ser lembrada', eq(scalesFor(s, 1280, 720), { LootCounter: 130 }));
	recordScale(s, 'LootCounter', 80, ...FHD, 4);
	ck('cada tela fica com o dela', scalesFor(s, ...UW).LootCounter === 130 && scalesFor(s, ...FHD).LootCounter === 80 && scalesFor(s, 1280, 720).LootCounter === 130);
	recordScale(s, 'LootCounter', 100, ...UW, 5);
	ck('voltar a 100% apaga só o desta tela', eq(scalesFor(s, ...UW), {}) && scalesFor(s, ...FHD).LootCounter === 80);
	s.porTela = false;
	recordScale(s, 'LootCounter', 150, ...UW, 6);
	ck('sem lembrar cada tela: um tamanho só, e as telas não mudam', scalesFor(s, ...FHD).LootCounter === 150 && s.telas['1902x991'].escalas.LootCounter === 80);
	s.porTela = true; s.on = false;
	ck('com posição fixa também vale um tamanho só', scalesFor(s, ...FHD).LootCounter === 150);
}

// ---- tamanho dos widgets por tela (#1362)
{
	const big = { c: 16, r: 8 }, small = { c: 6, r: 2 };
	let s = normalize({ telas: { '1902x991': { usada: 1, janelas: {} } } });
	ck('tela antiga (sem tamanhos) é consertada', eq(s.telas['1902x991'].tamanhos, {}));
	ck('tela não lembrada: widget fica como está e nada é gravado', sizeFor(s, 'LootCounter', big, ...UW) === null && Object.keys(s.telas).length === 1);
	ck('tela lembrada sem o tamanho: guarda o de agora', sizeFor(s, 'LootCounter', small, 1920, 1009)?.stored && eq(s.telas['1902x991'].tamanhos.LootCounter, small));
	recordSize(s, 'LootCounter', big, ...UW, 2);
	ck('aumentar no 5K não muda o Full HD', eq(s.telas['1902x991'].tamanhos.LootCounter, small) && eq(s.telas['5120x1440'].tamanhos.LootCounter, big));
	ck('volta ao Full HD: devolve o pequeno', eq(sizeFor(s, 'LootCounter', big, ...FHD)?.apply, small));
	ck('volta ao 5K: devolve o grande', eq(sizeFor(s, 'LootCounter', small, ...UW)?.apply, big));
	ck('mesmo tamanho: nada a fazer', sizeFor(s, 'LootCounter', small, ...FHD) === null);
	recordMove(s, 'LootCounter', tracker, ...UW, 3);
	ck('mover não apaga o tamanho', eq(s.telas['5120x1440'].tamanhos.LootCounter, big));
	ck('o que foi devolvido é cópia', (sizeFor(s, 'LootCounter', big, ...FHD).apply.c = 99, s.telas['1902x991'].tamanhos.LootCounter.c === 6));
	s.porTela = false;
	ck('lembrança por tela desligada: não devolve nem grava', sizeFor(s, 'LootCounter', big, ...FHD) === null && recordSize(s, 'LootCounter', big, ...FHD) === false);
	ck('tamanho estragado sai no conserto', eq(normalize({ telas: { '1902x991': { usada: 1, janelas: {}, tamanhos: { A: 5, B: small } } } }).telas['1902x991'].tamanhos, { B: small }));
}

// ---- lembrança por tela (#585)
let st = normalize({});
ck('estado novo: ligado, por tela, guia', st.on && st.porTela && st.guia && eq(st.geral, {}));
st.geral.CacadasTracker = tracker;
st.geral.ShortCut = bar;
rememberScreen(st, screenKey(...FHD), 'CacadasTracker', tracker, 1);
ck('tela nova nasce com a disposição inteira', Object.keys(st.telas['1902x991'].janelas).length === 2);
// arrumar o ultrawide não mexe no Full HD
const moved = anchorOf(3000, 300, 250, 361, ...UW);
recordMove(st, 'CacadasTracker', moved, ...UW, 2);
ck('mover no ultrawide: ultrawide lembra', eq(anchorFor(st, 'CacadasTracker', ...UW).anchor, moved));
ck('mover no ultrawide: Full HD continua igual', eq(anchorFor(st, 'CacadasTracker', ...FHD).anchor, tracker));
ck('ultrawide nasceu com a barra (cópia da geral de antes)', eq(st.telas['5120x1440'].janelas.ShortCut, bar));
ck('tela desconhecida usa a geral (último arraste)', eq(anchorFor(st, 'CacadasTracker', 2560, 1369).anchor, moved));
ck('tolerância: 5120 × 1400 usa a lembrança 5120 × 1440', nearestScreen(st.telas, 5120, 1400) === '5120x1440');
ck('fora da tolerância: 5120 × 1300 não usa', nearestScreen(st.telas, 5120, 1300) === null);
ck('mover em 5120 × 1400 grava na lembrança 5120 × 1440 (não cria outra)', (recordMove(st, 'ShortCut', bar, 5120, 1400, 3), !st.telas['5120x1400']));
st.porTela = false;
ck('lembrança desligada: só a geral', eq(anchorFor(st, 'CacadasTracker', ...FHD).anchor, moved));
st.porTela = true;
for (let i = 0; i < MAX_SCREENS + 3; i++) rememberScreen(st, `${1000 + i * 100}x700`, 'X', tracker, 10 + i);
ck(`no máximo ${MAX_SCREENS} telas`, Object.keys(st.telas).length === MAX_SCREENS);
ck('sai a usada há mais tempo', !st.telas['1902x991']);
const broken = normalize({ on: 'x', geral: { A: { h: 'Q', dx: 1, v: 'T', dy: 0 }, B: tracker }, telas: { lixo: {}, '800x600': { janelas: { A: null } } } });
ck('estado estragado é consertado', broken.on === true && !broken.geral.A && broken.geral.B && !broken.telas.lixo && eq(broken.telas['800x600'].janelas, {}));

// ---- Configurações salvas (#589)
class Store {
	constructor(o = {}) { this.m = new Map(Object.entries(o)); }
	get length() { return this.m.size; }
	key(i) { return [...this.m.keys()][i] ?? null; }
	getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
	setItem(k, v) { this.m.set(k, String(v)); }
	removeItem(k) { this.m.delete(k); }
}
const { applyPending, merge, GROUPS } = await import('../../patches/client/ConfigStore.mjs');
const pos = JSON.stringify({ on: true, porTela: false, guia: true, geral: { ShortCut: bar }, telas: { '1902x991': { usada: 1, janelas: {} } }, legado: { ShortCut: { x: 1 } }, _version: 1 });
const old = new Store({ Posicoes: pos, ShortCut: '{"x":1,"y":2,"_version":1}',
	RoConfigPendente: JSON.stringify({ groups: ['janelas'], keys: { ShortCut: '{"x":2399,"y":1217,"_version":1}' } }) });
applyPending(old);
const after = JSON.parse(old.getItem('Posicoes'));
ck('cópia antiga (sem âncoras): x/y recuperado e âncoras esquecidas', JSON.parse(old.getItem('ShortCut')).x === 2399 && eq(after.geral, {}) && eq(after.telas, {}));
ck('cópia antiga: opções e legado ficam', after.porTela === false && after.legado.ShortCut.x === 1);
const fresh = new Store({ Posicoes: pos, RoConfigPendente: JSON.stringify({ groups: ['prefs'], keys: { ShortCut: '{"x":5,"y":5,"_version":1}' } }) });
applyPending(fresh);
ck('sem o grupo Janelas as âncoras ficam', eq(JSON.parse(fresh.getItem('Posicoes')).geral, { ShortCut: bar }));
ck('Posicoes entra inteira no grupo Janelas', merge('Posicoes', pos, '{"on":false}', ['janelas']) === '{"on":false}' && merge('Posicoes', pos, '{"on":false}', ['prefs']) === null);
ck('grupo Janelas existe', GROUPS.some(g => g[0] === 'janelas'));

console.log(bad ? `\n${bad} FALHA(S)` : '\ntudo certo');
process.exit(bad ? 1 : 0);
