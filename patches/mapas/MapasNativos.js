/**
 * UI/Components/MapasNativos/MapasNativos.js — mapas nativos no client (épico 39). Doc: ro-source/docs/eventos/GUIA.md.
 *
 * Cada patches/mapas/<mapa>/mapa.json vira uma entrada de MapasNativos.json (gerado por scripts/mochila/mapas.py):
 *   { "hw_town.rsw": { skyColor: [r,g,b,1], cloudColor: [r,g,b], bgm: "150.mp3", efeito: "morcegos" } }
 * - céu, nuvens e música: o DB/Map/CustomMaps.js lê NATIVOS antes do customMaps dos mods (um mod pode sobrescrever);
 * - efeito de tela: um pass de gráfico (o mesmo api.graphics.registerPass dos mods), ligado só no mapa dele.
 * - título: data/mapas_nativos.json (escrito pelo mapas-client.py), lido aqui: mapa importado ganha nome sem recompilar (#1054).
 * Os arquivos do mapa (.gat/.gnd/.rsw, minimapa) vão para client-assets/data; o servidor é o apply-mapas-server.py.
 */
import Runtime from 'Plugins/Ragnarok/ExtensionRuntime.mjs';
import Client from 'Core/Client.js';
import { setLegacyMapName } from 'DB/Map/MapDatabase.js';
import NATIVOS from './MapasNativos.json';
import { FRAGMENT as MORCEGOS } from './efeitos/morcegos.js';

export { NATIVOS };
const EFEITOS = { morcegos: MORCEGOS };
const rsw = name => `${String(name || '').toLowerCase().replace(/\.(gat|rsw)$/, '')}.rsw`;

let comTitulos = false;
/** Os títulos dos mapas nativos, para o DB.getMapName (Atlas, tooltips de mapa). Sem o arquivo, fica o nome interno. */
function titulos() {
	if (comTitulos) return;
	comTitulos = true;
	Client.getRawFile('data/mapas_nativos.json', data => {
		try {
			for (const [map, titulo] of Object.entries(JSON.parse(typeof data === 'string' ? data : new TextDecoder().decode(data)))) setLegacyMapName(0, rsw(map), String(titulo));
		} catch (error) { console.error('[MapasNativos] títulos', error); }
	}, () => {});
}

let started = false;
/** Liga os efeitos de tela dos mapas nativos. Chamado pelo MapEngine a cada mapa (só faz algo na primeira vez que dá certo). */
export function start() {
	titulos();
	if (started) return;
	try {
		// Runtime.scope de novo com o mesmo nome descarta o anterior: dá para tentar de novo no próximo mapa.
		const api = Runtime.scope('mapas-nativos').api;
		let here = '';
		api.on('map:enter', ({ name }) => { here = rsw(name); });
		api.on('map:leave', () => { here = ''; });
		const byEffect = new Map();
		for (const [map, look] of Object.entries(NATIVOS)) {
			if (!look.efeito || !EFEITOS[look.efeito]) continue;
			if (!byEffect.has(look.efeito)) byEffect.set(look.efeito, new Set());
			byEffect.get(look.efeito).add(map);
		}
		if (!byEffect.size) { started = true; return; }
		if (!api.graphics?.supported()) return;   // o renderizador ainda não está pronto: tenta no próximo mapa
		for (const [effect, maps] of byEffect) {
			api.graphics.registerPass({ name: `mapa nativo: ${effect}`, fragment: EFEITOS[effect], enabled: () => maps.has(here) });
		}
		started = true;
	} catch (error) { console.error('[MapasNativos]', error); }
}

export default { NATIVOS, start };
