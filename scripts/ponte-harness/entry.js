import Client from 'Core/Client.js';
import Renderer from 'Renderer/Renderer.js';
import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Storage from 'UI/Components/Storage/Storage.js';
import DB from 'DB/DBManager.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Session from 'Engine/SessionStorage.js';
import ItemTable from 'DB/Items/ItemTable.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import 'UI/Components/ItemEditor/ItemEditorWindow.js';
import Ponte from 'UI/Components/ItemEditor/PonteRascunho.js';

globalThis.__harness = { Client, Renderer, Configs, PACKETVER, Storage, DB, UIManager };   // na ordem em que o jogo os carrega
Client.loadFile = (file, ok, fail) => { fail?.('sem arquivos na página de teste'); };   // aqui não há leitor de arquivos do jogo
UiTheme.init?.();
const real = window.fetch.bind(window);   // o launcher de teste mora em outra porta: nenhum pedido daqui chega ao de verdade
window.fetch = (url, opts) => real(String(url).replace(':3340/', ':3341/'), opts);

// servidor do jogo de mentira: o que o itemedit.cpp responde a get, set, since, novos e list
const T = window.T = { avisos: [], log: [], ed: {}, v: 1, cai: 0, offers: [], NotifyCenter, ItemEditLive, Ponte };
const nomes = { 2912345: 'Rascunho de teste' };
const nome = id => nomes[id] || ItemTable[id]?.identifiedDisplayName;
const ficha = id => ({ id, aegis: `I${id}`, nome: nome(id), tipo: 3, sub: 0, loc: 0, look: 0, look0: 0, ed: { ...T.ed[id] }, h: 0, src: {}, cb: [], dt: { t: 3, l: 0, w: 10 }, dt0: { t: 3, l: 0, w: 10 }, v: T.v, tier: 0,
	dr: '', ds: [], dm: [], dh: 0, af: 0, ...(id === 2912345 ? { novo: { st: 0, base: 0, k: 'etc', aegis: 'R' } } : {}) });
ItemEditLive.setTransport(async (cmd, line) => {
	T.log.push(line);
	if (T.cai > 0) { T.cai--; throw new Error('Servidor indisponível.'); }
	const [verb, n, ...rest] = line.split(' '), id = Number(n), ok = x => `ok|${JSON.stringify(x)}`;
	if (verb === 'since') return ok({ v: T.v, gm: 1, d: [], vw: [], dd: [] });
	if (verb === 'get' || verb === 'set' || verb === 'rasc') {
		if (!nome(id)) return `err|Item ${id} não existe no servidor.`;
		for (const t of rest) {
			if (t[0] === '-') delete T.ed[id]?.[t.slice(1)];
			else (T.ed[id] ||= {})[t.slice(0, t.indexOf('='))] = t.slice(t.indexOf('=') + 1);
		}
		if (verb !== 'get') T.v++;
		if (verb === 'set' && T.perde > 0) { T.perde--; throw new Error('Servidor não respondeu.'); }   // gravou, e a resposta se perdeu
		return ok(ficha(id));
	}
	return ok({ d: [] });
});
const show = NotifyCenter.aviso;
NotifyCenter.aviso = spec => { T.avisos.push(spec); return show(spec); };
await ItemEditLive.sync();
Session.Playing = true;
Session.Entity = Session.Entity || { GID: 1 };
Ponte.start();
T.res = id => ItemTable[id]?.identifiedResourceName;
T.desc = id => ItemTable[id]?.identifiedDescriptionName;
T.pronto = true;
