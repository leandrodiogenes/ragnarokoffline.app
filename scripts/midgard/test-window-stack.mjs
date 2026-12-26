// Ordem das janelas na troca de mapa (#1366): node scripts/midgard/test-window-stack.mjs
// Usa o focus() REAL do client (tirado do GUIComponent.js já com os patches, se houver) sobre janelas falsas.
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const M = await import(`data:text/javascript;base64,${Buffer.from(read('patches/WindowStack.js')).toString('base64')}`);
let gui = read('vendor/roBrowserLegacy/src/UI/GUIComponent.js');
if (process.argv[2]) gui = fs.readFileSync(process.argv[2], 'utf8').replace(/\r\n/g, '\n');
let body = /\n\tfocus\(\) \{\n([\s\S]*?)\n\t\}\n/.exec(gui)[1];
if (!body.includes('WindowStack')) body = body.replace('needFocus) return;', 'needFocus) return; if (WindowStack.holding(this)) return; WindowStack.raised(this);');

let bad = 0, t = 1000;
const ck = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', n, ok ? '' : x); };
function game({ stack = true } = {}) {
	const S = M.createWindowStack(() => t);
	const none = { holding: () => false, raised() {} };
	const focus = new Function('WindowStack', `return function () {${body}\n}`)(stack ? S : none);
	const manager = { components: {} };
	const mk = (name, needFocus = true) => (manager.components[name] = {
		name, needFocus, manager, __active: false, _host: { style: { zIndex: '50', display: '' } }, focus,
		_getZIndex: c => c._host.style.zIndex, _setZIndex(c, v) { c._host.style.zIndex = String(v); },
		append() { this.__active = true; if (!stack || !S.back(this, manager.components)) this.focus(); },
	});
	const off = keep => { if (keep) S.capture(manager.components); else S.clear(); for (const c of Object.values(manager.components)) c.__active = false; };
	const order = () => Object.values(manager.components).filter(c => c.__active && c._host.style.display !== 'none')
		.sort((a, b) => a._host.style.zIndex - b._host.style.zIndex).map(c => c.name).join(' ');
	return { S, mk, off, order, all: manager.components };
}
/** HUD + Mercado + Álbum + Atlas, com o Mercado em uso; `load` remonta na ordem fixa do MapEngine. */
function scene(opt) {
	const g = game(opt), [chat, bar, mercado, album, atlas] = ['Chat', 'Barra', 'Mercado', 'Album', 'Atlas'].map(n => g.mk(n));
	const load = (list = [chat, bar, mercado, album, atlas]) => list.forEach(c => c.append());
	load(); g.S.ready(); mercado.focus();
	return { ...g, chat, bar, mercado, album, atlas, load, before: g.order() };
}

{ const s = scene({ stack: false }); s.off(true); s.load(); ck('sem a correção o problema aparece (Atlas por cima do Mercado)', s.order() !== s.before && s.order().endsWith('Atlas'), s.order()); }
{ const s = scene(); ck('cena: Mercado na frente', s.before.endsWith('Mercado'), s.before);
	for (let i = 0; i < 5; i++) { s.off(true); s.load(); s.S.ready(); t += 3000; }
	ck('cinco teleportes: mesma ordem', s.order() === s.before, s.order());
	s.album.focus(); ck('clicar no Álbum traz para a frente', s.order().endsWith('Album'), s.order());
	s.off(true); s.load(); s.S.ready(); ck('e o Álbum continua na frente no próximo mapa', s.order().endsWith('Album'), s.order()); }
{ const s = scene(), loja = s.mk('Loja'); s.off(true); s.chat.append(); s.bar.append(); loja.append(); s.load([s.mercado, s.album, s.atlas]);
	ck('janela nova durante o loading fica na frente', s.order() === `${s.before} Loja`, s.order()); }
{ const s = scene(), loja = s.mk('Loja'); s.off(true); s.load(); s.S.ready(); t += 200; loja.append(); ck('janela nova depois do loading fica na frente', s.order().endsWith('Loja'), s.order()); }
{ const s = scene(); s.off(true); s.load([s.chat, s.bar, s.mercado, s.atlas]); s.S.ready(); t += 500; s.atlas.focus(); t += 1500; s.album.append();
	ck('jogador clicou no Atlas; o Álbum atrasado volta por baixo', s.order() === 'Chat Barra Album Mercado Atlas', s.order()); }
{ const s = scene(); s.off(true); s.load([s.chat, s.bar]); s.off(true); s.load(); s.S.ready(); ck('segundo teleporte no meio da remontagem: ordem intacta', s.order() === s.before, s.order()); }
{ const s = scene(); s.off(true); s.off(true); s.load(); s.S.ready(); ck('segundo teleporte antes de remontar qualquer coisa: ordem intacta', s.order() === s.before, s.order()); }
{ const s = scene(); s.off(true); s.load([s.chat, s.bar, s.mercado, s.atlas]); s.S.ready(); t += 3000; s.S.gesture(); t += 50; s.album.append();
	ck('jogador abriu na mão uma janela que não voltou: vai para a frente', s.order().endsWith('Album'), s.order()); }
{ const s = scene(); s.off(true); s.load([s.chat, s.bar, s.mercado, s.atlas]); s.S.ready(); t += M.GRACE + 1; s.album.append();
	ck('muito depois do loading: comportamento normal (frente)', s.order().endsWith('Album'), s.order()); }
{ const s = scene(); const add = s.album.append; s.album.append = function () { add.call(this); this.focus(); }; s.off(true); s.load(); s.S.ready();
	ck('janela que dá focus() em si mesma ao voltar não passa na frente', s.order() === s.before, s.order()); }
{ const s = scene(); s.album._host.style.display = 'none'; s.off(true); s.load(); s.S.ready(); s.album._host.style.display = ''; s.album.focus();
	ck('janela escondida: mostrar depois traz para a frente', s.order().endsWith('Album'), s.order()); }
{ const s = scene(); s.off(true); s.S.clear(); s.load(); ck('login ou seleção de personagem: nada guardado', s.order().endsWith('Atlas'), s.order()); }
{ const s = scene(); s.off(true); t += M.MAX_LOAD + 1; s.load(); s.mercado.focus(); ck('mapa que nunca ficou pronto não trava o foco', s.order().endsWith('Mercado'), s.order()); }
{ const s = scene(), w = s.mk('Widget', false); w._host.style.zIndex = '49'; w.append(); s.off(true); s.load(); w.append(); s.S.ready();
	ck('widget sem foco (z 49) não é mexido', w._host.style.zIndex === '49'); }
console.log(bad ? `\n${bad} FALHA(S)` : '\ntudo certo');
process.exit(bad ? 1 : 0);
