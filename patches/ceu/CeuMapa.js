/**
 * Renderer/Effects/Ceu/CeuMapa.js — o céu de cada mapa pela configuração do servidor (épico 63, #958).
 *
 * Gancho de uma linha no Sky.init (scripts/mochila/ceu.py): o Sky pergunta aqui antes de usar o MapSkyData.
 *   1. céu gravado no servidor (janela Céu e nuvens) ou céu pronto do jogo (CeuDados OURS, ex.: arpg_hub);
 *   2. senão, o mapskydata.lub oficial (MapSkyData.get);
 *   3. senão, se o mapa tem céu próprio no WeatherTable (mapas nativos pelo CustomMaps, como o hw_town), null: o Sky segue o
 *      caminho antigo do roBrowser. Depois do merge do upstream de 2026-12 o MapSkyData respondia "não existe" antes e esses
 *      mapas ficavam pretos.
 * Quando a configuração muda (outro GM gravou, a janela mexeu), o céu do mapa atual é refeito pelo Sky (setReapply).
 */
import CeuDados from './CeuDados.js';

let lastInit = null; // { gl, mapname, fog } do último Sky.init
let reapplyFn = null;
let applied = ''; // texto do céu nosso aplicado no mapa atual ('' = nenhum)
let hasSky = false; // o mapa atual tem céu (fundo ou nuvens): "Mapas com céu" da camada por cima
let timer = 0;

/**
 * @param {WebGLRenderingContext} gl
 * @param {string} mapname - 'prontera.rsw'
 * @param {object} fog - MapRenderer.fog
 * @param {object|null} official - MapSkyData.get(mapname)
 * @param {object|undefined} legacy - WeatherTable.sky[mapname]
 * @return {object|null} entrada no formato do MapSkyData, ou null para o caminho antigo do Sky
 */
export function skyFor(gl, mapname, fog, official, legacy) {
	lastInit = { gl, mapname, fog };
	CeuDados.load(); // a cada mapa (no máximo uma vez por minuto); se mudar algo, onChange refaz o céu
	const own = CeuDados.ownSky(mapname);
	applied = own ? CeuDados.skyText(own) : '';
	if (own) {
		hasSky = true;
		return CeuDados.skyEntry(own);
	}
	if (official && official.exists) {
		hasSky = true;
		return official;
	}
	if (legacy && legacy.skyColor) {
		hasSky = true;
		return null;
	}
	hasSky = false;
	return official;
}

/** O Sky entrega a função que refaz o céu do mapa atual (tira as nuvens e o efeito, init e setUpCloudData de novo) */
export function setReapply(fn) {
	reapplyFn = fn;
}
export const current = () => lastInit;
export const currentHasSky = () => hasSky;
/** Cor do fundo do mapa atual (0-255), para a cor "do céu" da camada por cima */
export function currentBackground() {
	if (!lastInit) return null;
	const own = CeuDados.ownSky(lastInit.mapname);
	return own ? own.bg : null;
}
/** Chamado ao sair do mapa (Sky.free) */
export function leave() {
	lastInit = null;
	applied = '';
	hasSky = false;
}

CeuDados.onChange(what => {
	if (!lastInit || !reapplyFn || (what !== 'load' && !String(what).startsWith('sky:'))) return;
	const own = CeuDados.ownSky(lastInit.mapname);
	if ((own ? CeuDados.skyText(own) : '') === applied) return;
	// enquanto o GM arrasta um controle chegam vários: refaz uma vez só
	clearTimeout(timer);
	timer = setTimeout(() => {
		try {
			reapplyFn();
		} catch (error) {
			console.error('[Ceu] refazer o céu do mapa:', error);
		}
	}, 150);
});

export default { skyFor, setReapply, current, currentHasSky, currentBackground, leave };
