import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import FileManager from 'Core/FileManager.js';
import Texture from 'Utils/Texture.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import BuffBar from 'UI/Components/StatusIcons/BuffBar.js';
import Mesa, { SLOT } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import WindowPlace from 'UI/WindowPlace.js';
import barra from 'UI/Components/GrupoWidget/GrupoWidget.js';
import cfg from 'UI/Components/GrupoWidget/GrupoBarraConfig.js';
import itens from '../../patches/cozinha/itens.json';

Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
const nomes = new Map(itens.map(i => [i.id, i.nome])), info = DB.getItemInfo.bind(DB);
DB.getItemInfo = id => nomes.has(+id) ? { slotCount: 0, identifiedDisplayName: nomes.get(+id), unidentifiedDisplayName: nomes.get(+id), identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` } : info(id);

// arquivos do jogo na própria página, sem o worker
FileManager.remoteClient = '/';
const cache = new Map();
Client.loadFile = (nome, ok, nao, args) => {
	const item = /item\/x(\d+)\.bmp$/.exec(nome);
	if (item) {   // ícone de item nosso: um quadrado de cor
		const c = document.createElement('canvas'), x = c.getContext('2d');
		c.width = c.height = 24; x.fillStyle = `hsl(${item[1] * 47 % 360} 60% 55%)`; x.beginPath(); x.arc(12, 12, 9, 0, 7); x.fill();
		return void ok?.(c.toDataURL());
	}
	let f = cache.get(nome);
	if (!f) {
		cache.set(nome, f = { pronto: false, dado: null, erro: null, espera: [] });
		fetch('/' + nome.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/')).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(buf => {
			FileManager.get = (n, cb) => cb(buf);
			return new Promise(fim => FileManager.load(nome, (d, e) => {
				const poe = x => { f.pronto = true; f.dado = x; f.erro = e; fim(); };
				if (d && /\.pal$/i.test(nome)) poe({ palette: new Uint8Array(d) });   // como o onFileLoaded do Client.js
				else if (d && /\.bmp$/i.test(nome)) Texture.load(d, function (ok2) { poe(ok2 ? this.toDataURL() : null); });
				else poe(d);
			}, args));
		}).catch(e => { f.pronto = true; f.erro = e; }).then(() => { for (const [a, b] of f.espera) f.dado ? a?.(f.dado) : b?.(f.erro); });
	}
	if (!ok && !nao) return f.pronto ? f.dado : null;
	if (f.pronto) f.dado ? ok?.(f.dado) : nao?.(f.erro); else f.espera.push([ok, nao]);
	return f.dado;
};

Session.AID = 2000000; Session.GID = 150001;
Session.Entity = { job: 4257, _job: 4257, clevel: 200, sex: 1, weight: 100, max_weight: 9999, GID: 150001 };
Renderer.width = innerWidth; Renderer.height = innerHeight;
Inventory.selectUIVersion?.();
const ui = Inventory.getUI();
ui.prepare?.();
ui.list.length = 0;
ui.list.push({ index: 2, ITID: 59950, count: 3, IsIdentified: 1, type: 2 });

// ---------------------------------------------------------------- servidor de mentira
const T = window.T = { log: [], me: 150001, demora: 40, falha: '', f: [], kafra: { 59955: 12, 59801: 7, 59966: 25, 59961: 1, 59952: 4 }, dele: { 150010: { 59950: 2, 59958: 5 } }, comeu: {} };
const look = (sexo, cab, cor, roupa, corpo = 0) => [sexo, cab, cor, roupa, corpo, 0, 0, 0, 0, 0, 0, ''];
//      cid, nome, classe, nv, job, hp, hpMax, sp, spMax, mapa, _, caído, modo, faz, aparência, _, segue, zeny, slots, max, peso, max, lugar, missão, saldo, pose, id, humor
const pessoa = (cid, nome, job, nv, hp, sp, l, x = {}) => Object.assign([cid, nome, job, nv, 60, hp, hp, sp, sp, 'bl_depth2', 0, 0, 0, 'atacando Scorpion', l, 0, 0, 5e6, 112, 600, 1800, 10000, 0, 0, 3600, 0, cid + 7e6, '', 120, 200], x);
T.g = [pessoa(150001, 'Dearlord', 4257, 275, 159000, 11000, look(1, 5, 0, 0)), pessoa(150010, 'TiffaCura', 4256, 259, 233000, 25000, look(0, 12, 3, 0)), pessoa(150008, 'Emperor', 4302, 266, 116000, 11000, look(1, 8, 1, 0), { 12: 1, 28: 200, 20: 7600 }), pessoa(150006, 'Feiticeira', 4255, 257, 175000, 23000, look(0, 3, 6, 0), { 16: 150008 })];
const EXTRA = [[4253, 'Vendedora'], [4259, 'Chemical'], [4260, 'Bandit'], [4254, 'Sinner'], [4252, 'Runa'], [4258, 'Escudeiro'], [4262, 'Shura'], [4263, 'Bardo']];
T.doze = () => { T.g.push(...EXTRA.map(([j, n], i) => pessoa(150100 + i, n, j, 240 - i, 1e5, 9000, look(i % 2, i + 2, i % 8, 0), { 12: i % 3 }))); return barra.serverEvent('mudou'); };
const H1 = 3600000;
T.on = { 150001: { 1: [59950, Date.now() + H1 * .8], 2: [59958, Date.now() + 200000] }, 150010: { 3: [59961, Date.now() + H1 / 2] } };
const texto = cid => Object.entries(T.on[cid] || {}).filter(([, [, f]]) => f > Date.now()).map(([k, [id, f]]) => `${k}:${id}:${f - Date.now()}:${H1}`).join(',');
const meu = () => Mesa.read(texto(T.me) || '-');
const come = (cid, id) => { (T.on[cid] ||= {})[SLOT[id]] = [id, Date.now() + H1]; if (cid === T.me) meu(); };
ui.useItem = item => { T.log.push(`mochila ${item.ITID}`); come(T.me, item.ITID); };
const kafra = ids => Object.fromEntries(ids.map(id => [id, T.kafra[id] ? [[1, T.kafra[id]]] : []]));
const servidor = async (cmd, linha) => {
	const [v, a = '', b = '', c = ''] = linha.split(' ');
	if (v !== 'estado') T.log.push(`${cmd} ${linha}`);
	await new Promise(ok => setTimeout(ok, T.demora));
	if (T.falha) return `err|${T.falha}`;
	if (cmd === 'cozui') { if (v === 'estoque') return `ok|${JSON.stringify({ k: kafra(a.split(',')), b: 0 })}`; T.kafra[a]--; come(T.me, +a); return 'ok|1'; }
	if (v === 'estado') return 'ok|' + JSON.stringify({ me: T.me, v: 0, g: T.g, c: [], f: T.f, o: {}, mr: [], mm: [], ms: T.ms || [], cm: Object.fromEntries(T.g.map(m => [m[0], texto(m[0])]).filter(x => x[1])) });
	if (v === 'modo') { T.g.find(m => m[0] === +a)[12] = +b; return 'ok|Modo mudado.'; }
	if (v === 'trocar') { T.me = +a; barra.trocou(+a); meu(); return 'ok|Trocando...'; }
	if (v === 'comida' && b === 'estoque') { const meus = Object.fromEntries(ui.list.map(i => [i.ITID, i.count])); return `ok|${JSON.stringify({ m: T.dele[a] || {}, s: Object.fromEntries(c.split(',').filter(id => meus[id]).map(id => [id, meus[id]])), k: kafra(c.split(',')), b: 0 })}`; }
	if (v === 'comida' && b === 'usar') { come(+a, +c); return T.dele[a]?.[c] ? 'ok|0' : T.kafra[c] ? 'ok|1' : 'ok|2'; }
	return 'ok|Feito.';
};
StatusIcons.setTransport(servidor);
barra.setTransport(servidor);
UiTheme.apply?.();
StatusIcons.prepare(); StatusIcons.append(); meu();
const achar = UIManager.getComponent.bind(UIManager);
UIManager.getComponent = n => { try { return achar(n); } catch { return null; } };   // a janela do Grupo não entra aqui
barra.prepare(); cfg.prepare();
barra.append();
const q = s => barra.getRoot().querySelector(s), qq = s => [...barra.getRoot().querySelectorAll(s)], c = s => cfg.getRoot().querySelector(s);
Object.assign(T, { barra, cfg, UIManager, WindowPlace, UiTheme, BuffBar, q, qq, c, come, look, pessoa, Client, pinta: () => barra.serverEvent('mudou') });
import * as CharSprite from 'UI/Components/LegadoWindow/CharSprite.js';
T.CharSprite = CharSprite;
/** Põe "Ctrl+N" nas teclas, como no jogo, para conferir a largura dos nomes. teclaTeste */
T.teclas = () => { for (const e of document.getElementById('folha').children) e.shadowRoot.querySelectorAll('.tec').forEach(x => { x.textContent = `Ctrl+${x.textContent}`; }); };
/** Folha com um desenho por linha, para conferir tudo de uma vez: cópias da barra (sem clique), cada uma com o retrato pintado. */
T.folha = async (pe = false, tema = 'dark', opcao = {}, mais = {}, quais = ['a', 'b', 'c', 'd', 'e']) => {
	document.getElementById('folha')?.remove();
	const f = document.createElement('div');
	f.id = 'folha'; f.style.cssText = `position:absolute;left:20px;top:20px;z-index:40;display:flex;gap:${pe ? '30px' : '18px'};flex-direction:${pe ? 'row' : 'column'};align-items:flex-start`;
	document.body.append(f);
	barra._host.style.top = '1000px';
	for (const d of quais) {
		(await import('UI/Components/GrupoWidget/GrupoWidget.js')).configura({ d, horiz: !pe, cor: tema === 'dark' ? 'escura' : 'clara', op: { [d]: opcao }, ...mais });
		await new Promise(ok => setTimeout(ok, 250));
		const h = document.createElement('div'), s = h.attachShadow({ mode: 'open' });
		s.adoptedStyleSheets = [...barra.getRoot().adoptedStyleSheets];
		h.dataset.uiTheme = d === 'c' ? 'dark' : tema;
		s.append(...[...barra.getRoot().childNodes].map(n => n.cloneNode(true)));
		const a = [...barra.getRoot().querySelectorAll('canvas')], b = [...s.querySelectorAll('canvas')];
		a.forEach((c, i) => b[i].getContext('2d').drawImage(c, 0, 0));
		f.append(h);
	}
};
