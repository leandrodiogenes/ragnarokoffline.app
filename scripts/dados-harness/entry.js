import Client from 'Core/Client.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import Mouse from 'Controls/MouseEventHandler.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WidgetSize from 'UI/WidgetSize.js';
import WindowPlace from 'UI/WindowPlace.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import BasicInfoV5 from 'UI/Components/BasicInfo/BasicInfoV5/BasicInfoV5.js';
import Dados, { milExp, limpa, PADRAO } from 'UI/Components/DadosBasicos/DadosBasicos.js';
import { emblema } from 'UI/Components/DadosBasicos/DadosClasse.js';
import JobId from 'DB/Jobs/JobConst.js';

Client.loadFile = (n, ok, nao) => { nao?.('sem arquivo'); return null; };
const eu = (job, life) => ({ GID: 150001, job, _job: job, _sex: 1, _head: 5, _headpalette: 0, position: [100, 100, 0], display: { name: 'Dearlord' }, life });
Session.Entity = eu(4257, { hp: 133661, hp_max: 163001, sp: 8106, sp_max: 11580, ap: 120, ap_max: 200 });
const tela = () => { Renderer.width = Mouse.screen.width = innerWidth; Renderer.height = Mouse.screen.height = innerHeight; };
tela(); addEventListener('resize', tela);
const T = window.T = { Dados, UiTheme, WidgetSize, WindowPlace, PopupMenu, UIManager, BasicInfoV5, emblema, Session, eu, erros: [] };
addEventListener('error', e => T.erros.push(`${e.message} ${String(e.error?.stack).split('\n').slice(1, 4).join(' <')}`));
addEventListener('unhandledrejection', e => T.erros.push(String(e.reason?.stack || e.reason)));
const espera = ms => new Promise(ok => setTimeout(ok, ms));
T.manda = (o = {}) => { const v = { name: 'Dearlord', job: 4257, blvl: 59, jlvl: 40, bexp: [2500, 10000], jexp: [63, 100], weight: [163990, 468300], zeny: 52226444, ...o };
	for (const [k, x] of Object.entries(v)) BasicInfoV5.update(k, ...(Array.isArray(x) ? x : [x])); for (const k of ['hp', 'sp', 'ap']) BasicInfoV5.update(k, 1, 1); };
BasicInfoV5.prepare(); BasicInfoV5.append(); Dados.append(); T.manda();
// na página não há sprites: um retrato pronto no lugar (docs/hud-nova/arte, fora do Git)
T.foto = () => { const c = Dados.getRoot().querySelector('.rosto canvas'), i = new Image(); i.onload = () => { c.width = 276; c.height = 372; c.style.width = '138px'; c.style.height = '186px'; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(i, 18, 4, 244, 444); }; i.src = '../../../docs/hud-nova/arte/retrato.png'; };
const R = () => Dados.getRoot(), q = s => R().querySelector(s), quadro = () => espera(60);

/** Devolve as falhas. */
T.testa = async () => {
	const falhas = [], ck = (nome, ok, extra) => { T.casos++; if (!ok) falhas.push(`${nome}: ${JSON.stringify(extra)}`); };
	T.casos = 0;
	const some = k => getComputedStyle(BasicInfoV5._host).display === 'none', nivel = k => q(`[data-n="${k}"] b`).textContent;
	Dados.configura({ ...PADRAO }); T.manda(); await quadro();
	ck('nível com percentual', nivel('base') === '59.250' && nivel('classe') === '40.630', [nivel('base'), nivel('classe')]);
	for (const [e, r] of [[[0, 100], 0], [[1, 100], 10], [[999, 1000], 999], [[12345, 100000], 123], [[1e13 - 1, 1e13], 999], [[100, 100], null], [[5, 0], null], [[4e12, 1.6e13], 250]]) ck(`milésimos ${e}`, milExp(e) === r, milExp(e));
	T.manda({ bexp: [700, 10000] }); await quadro(); ck('casa com zero na frente', nivel('base') === '59.070', nivel('base'));
	const jx = () => Math.round(q('[data-n="classe"]').getBoundingClientRect().left * 10); T.manda({ blvl: 275, bexp: [0, 100] }); await quadro(); const jx0 = jx(); T.manda({ blvl: 275, bexp: [888, 1000] }); await quadro(); ck('3 casas cabem e o JOB não anda', nivel('base') === '275.888' && jx() === jx0, [nivel('base'), jx0, jx()]);
	T.manda({ blvl: 275, bexp: [0, 0] }); await quadro(); ck('nível máximo sem casas', nivel('base') === '275', nivel('base'));
	T.manda(); await quadro();
	ck('vida', q('.hp em').textContent === '133.661 / 163.001' && q('.sp em').textContent === '8.106 / 11.580' && q('.apn').textContent === '120', [q('.hp em').textContent, q('.apn').textContent]);
	ck('peso e zeny', q('.peso').textContent.replace(/\s/g, '') === '35%16.399/46.830' && q('.zeny').textContent === '52.226.444', [q('.peso').textContent, q('.zeny').textContent]);
	ck('a janela do jogo sumiu', some());
	// nada muda de lugar: número, AP que some, nome comprido, zeny de um dígito
	const onde = () => ['.nome', '.niveis', '.hp', '.sp', '.ap', '.extra', '.zeny', '[data-n="classe"]', '.emblema', '.aro'].map(s => { const r = q(s).getBoundingClientRect(); return `${s} ${Math.round(r.left)},${Math.round(r.top)}`; }).join(' ');
	const base = onde();
	T.manda({ name: 'Um Nome Bem Comprido Aqui', blvl: 275, jlvl: 60, bexp: [0, 0], jexp: [0, 0], weight: [4000, 9999990], zeny: 5 }); Session.Entity.life = { hp: 5, hp_max: 9, sp: 0, sp_max: 0, ap: 0, ap_max: 0 }; await quadro();
	ck('nada sai do lugar', onde() === base, [base, onde()]);
	ck('sem AP a barra some', getComputedStyle(q('.ap')).visibility === 'hidden' && q('.apn').textContent === '', 0);
	ck('SP zero não dá erro', q('.sp em').textContent === '0 / 0', q('.sp em').textContent);
	Session.Entity = eu(4257, { hp: 20, hp_max: 100, sp: 50, sp_max: 100, ap: 200, ap_max: 200 }); T.manda({ weight: [70, 100] }); await quadro();
	ck('pouca vida fica vermelha', q('.hp').classList.contains('pouco')); ck('AP cheio', q('.ap').classList.contains('cheio'));
	ck('peso de 70%', q('.peso').classList.contains('alto')); T.manda({ weight: [900, 1000] }); await quadro(); ck('peso de 90%', q('.peso').classList.contains('ruim') && !q('.peso').classList.contains('alto'));
	// as barras saem de trás do retrato, e a conta é só da parte à vista
	for (const [k, v] of [['hp', 0], ['hp', 1], ['hp', 50], ['hp', 100], ['sp', 10], ['ap', 25]]) {
		Session.Entity.life = { hp: 100, hp_max: 100, sp: 100, sp_max: 100, ap: 100, ap_max: 100, [k]: v }; T.manda(); await quadro(); await espera(300);
		const b = q(`.${k} > i`).getBoundingClientRect(), f = q(`.${k} s`).getBoundingClientRect(), a = q('.aro').getBoundingClientRect(), z = b.height && (Dados.scale || 1), h = parseFloat(getComputedStyle(q(`.${k}`)).getPropertyValue('--h')) * z;
		ck(`${k} ${v}%: cheio à vista`, Math.abs((f.right - b.left - h) - (b.width - h) * v / 100) < 1.5, [f.right - b.left - h, (b.width - h) * v / 100]);
		ck(`${k}: começa atrás do retrato`, b.left < a.left + a.width * .7 && !!(q(`.${k}`).compareDocumentPosition(q('.aro')) & 4), [b.left, a.right]);
	}
	Session.Entity.life = { hp: 20, hp_max: 100, sp: 50, sp_max: 100, ap: 200, ap_max: 200 }; T.manda(); await quadro();
	// opções e o menu do botão direito
	for (const [k, s] of [['nome', '.nome'], ['fundo', '.fundo'], ['extra', '.extra']]) { Dados.configura({ [k]: false }); ck(`${k} esconde`, getComputedStyle(q(s)).display === 'none'); Dados.configura({ [k]: true }); ck(`${k} volta`, getComputedStyle(q(s)).display !== 'none'); }
	Dados.configura({ num: 'pct' }); await quadro(); ck('percentual da vida', q('.hp em').textContent === '20%', q('.hp em').textContent); Dados.configura({ num: 'valor' }); ck('só o atual', q('.hp em').textContent === '20', q('.hp em').textContent);
	const e = WidgetSize.entries('DadosBasicos').map(x => x.label); ck('menu', ['Nome e classe', 'Tema', 'Tamanho', 'Lugar'].every(x => e.includes(x)), e);
	WidgetSize.entries('DadosBasicos').find(x => x.label === 'Lugar').submenu[3].action(); ck('volta a do jogo', !some() && Dados._host.style.display === 'none');
	BasicInfoV5.remove(); BasicInfoV5.append(); Dados.remove(); Dados.append(); ck('continua a do jogo depois do teleporte', !some() && Dados._host.style.display === 'none');
	WidgetSize.entries('BasicInfo').find(x => x.label === 'Dados básicos').submenu[0].action(); await quadro(); ck('e volta a nossa', some() && Dados._host.style.display === '');
	BasicInfoV5.remove(); BasicInfoV5.append(); Dados.remove(); Dados.append(); await quadro(); ck('teleporte', some() && q('.hp em').textContent !== '');
	// o clique entre as peças é do jogo
	const r = Dados._host.getBoundingClientRect(); ck('entre as peças o clique é do jogo', document.elementFromPoint(r.right - 4, r.top + 6) !== Dados._host && document.elementFromPoint(r.left + 200, r.top + 48 + 62) === Dados._host);
	// configuração estragada e emblemas
	ck('configuração estragada', JSON.stringify(limpa({ modo: 'x', nome: 3, num: null })) === JSON.stringify(PADRAO));
	const quarta = ['DRAGON_KNIGHT', 'MEISTER', 'SHADOW_CROSS', 'ARCH_MAGE', 'CARDINAL', 'WINDHAWK', 'IMPERIAL_GUARD', 'BIOLO', 'ABYSS_CHASER', 'ELEMENTAL_MASTER', 'INQUISITOR', 'TROUBADOUR', 'TROUVERE', 'SHINKIRO', 'SHIRANUI', 'HYPER_NOVICE', 'SPIRIT_HANDLER'];
	ck('emblema das quartas classes', quarta.every(n => /_5\.png$/.test(emblema(JobId[n]))), quarta.filter(n => !emblema(JobId[n])));
	const faltam = [...new Set(Object.values(JobId).map(emblema).filter(Boolean))]; const ruins = []; for (const f of faltam) { const ok = await fetch(`../../../docs/hud-nova/arte/classes/${f}`).then(x => x.ok, () => false); if (!ok) ruins.push(f); } ck('todo emblema existe no pacote', !ruins.length, ruins);
	Session.Entity = eu(4257, { hp: 133661, hp_max: 163001, sp: 8106, sp_max: 11580, ap: 120, ap_max: 200 }); Dados.configura({ ...PADRAO }); T.manda();
	return [...falhas, ...T.erros];
};
document.title = 'pronto';
