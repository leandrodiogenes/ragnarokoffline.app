/**
 * Renderer/Effects/Ceu/CeuDados.js — configuração da janela Céu e nuvens (épico 63, #957-#960).
 *
 * Tudo é do SERVIDOR (decisão do usuário, 2026-12-20): vale igual para todos os jogadores. Mora no espaço `ceu` do @cdata
 * (client_data.cpp, dono 0): todo jogador lê, só GM 99 grava. O get traz "_gm":"1"|"0".
 *   up            camada por cima: where,preset,height,thick,alpha,count,size,wind,dir,color,custom,hole,soft,gap
 *   off:<mapa>    "1": camada por cima desligada naquele mapa
 *   sky:<mapa>    céu do mapa: bg,fog,stars,mode,count,size,depth,low
 *                 bg e low em hex sem #; mode 0 = sem nuvens embaixo, 1-10 = estilo oficial (Old_Cloud_Effect), 99 = camadas próprias
 * Chave ou valor só com letras, números e ._-:/%~!*(),#@ (até 200 letras no valor): por isso vírgulas e hex sem #.
 * Prévia aprovada: ro-source/docs/nuvens/preview.html. Doc: ro-source/docs/midgard/GUIA.md ("Céu e nuvens").
 */

const CMD = 'cdata';
const SPACE = 'ceu';

/** Prontos da camada por cima (os mesmos da prévia) */
export const PRESETS = {
	leve: { height: 170, thick: 40, alpha: 35, count: 30, size: 90, wind: 20, dir: 90, color: 'white', hole: 150, soft: 90, gap: 80 },
	nublado: { height: 150, thick: 60, alpha: 60, count: 70, size: 125, wind: 30, dir: 90, color: 'white', hole: 140, soft: 110, gap: 80 },
	tempestade: { height: 120, thick: 50, alpha: 82, count: 120, size: 150, wind: 75, dir: 45, color: 'gray', hole: 120, soft: 90, gap: 60 },
	entardecer: { height: 180, thick: 40, alpha: 52, count: 45, size: 115, wind: 15, dir: 270, color: 'dusk', hole: 150, soft: 120, gap: 80 },
	sonho: { height: 220, thick: 130, alpha: 45, count: 60, size: 160, wind: 8, dir: 135, color: 'sky', hole: 170, soft: 160, gap: 100 }
};
export const UP_DEFAULT = Object.freeze({ where: 'sky', preset: 'leve', ...PRESETS.leve, custom: 'c8b6ff' });
const UP_KEYS = ['where', 'preset', 'height', 'thick', 'alpha', 'count', 'size', 'wind', 'dir', 'color', 'custom', 'hole', 'soft', 'gap'];
const UP_TEXT = new Set(['where', 'preset', 'color', 'custom']);

/** Cores nomeadas da camada por cima (rgb 0-255) */
export const UP_RGB = { white: [255, 255, 255], gray: [141, 147, 156], dusk: [255, 190, 150] };

/**
 * Estilos oficiais das nuvens embaixo: o Old_Cloud_Effect do mapskydata.lub (Sky.js WEATHER_EFFECTS). O client toca um efeito
 * por vez: com estrelas ligadas, o estilo oficial não aparece (as camadas próprias aparecem).
 */
export const STYLES = [
	[4, 'Como o Dirigível (airplane)'],
	[1, 'Como Juno (yuno)'],
	[2, 'Como Valquíria (valkyrie)'],
	[0, 'Oficial: nuvens 1'],
	[3, 'Oficial: nuvens 4'],
	[5, 'Oficial: nuvens 6'],
	[7, 'Oficial: nuvens 7'],
	[8, 'Oficial: nuvens 8'],
	[10, 'Oficial: nuvens 10']
];
export const MODE_NONE = -1;
export const MODE_LAYERS = 99;

/** Céus prontos dos nossos mapas (o client oficial não tem ficha deles: o abismo era preto) */
const OURS = {
	arpg_hub: 'bg=9cceff,fog=0,stars=0,mode=4,count=60,size=40,depth=60,low=ffffff'
};

const SKY_DEFAULT = { bg: [0, 0, 0], fog: false, stars: false, mode: MODE_NONE, count: 60, size: 40, depth: 60, low: [255, 255, 255] };

const hex = rgb => rgb.map(v => (v & 255).toString(16).padStart(2, '0')).join('');
const rgbOf = text => {
	const m = /^[0-9a-f]{6}$/i.exec(String(text || ''));
	return m ? [0, 2, 4].map(i => parseInt(m[0].slice(i, i + 2), 16)) : null;
};
const clamp = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, Math.round(+v))) : d);
const mapKey = name => String(name || '').toLowerCase().replace(/\.(rsw|gat)$/, '');

/* ---------------- camada por cima ---------------- */
function parseUp(text) {
	const out = { ...UP_DEFAULT };
	if (!text) return out;
	String(text).split(',').forEach((v, i) => {
		const k = UP_KEYS[i];
		if (!k) return;
		out[k] = UP_TEXT.has(k) ? v : clamp(v, 0, 1000, UP_DEFAULT[k]);
	});
	if (!['off', 'sky', 'open'].includes(out.where)) out.where = UP_DEFAULT.where;
	if (!rgbOf(out.custom)) out.custom = UP_DEFAULT.custom;
	return out;
}
const upText = up => UP_KEYS.map(k => up[k]).join(',');

/* ---------------- céu do mapa ---------------- */
function parseSky(text) {
	const s = { ...SKY_DEFAULT };
	for (const part of String(text || '').split(',')) {
		const [k, v] = part.split('=');
		if (k === 'bg' || k === 'low') s[k] = rgbOf(v) || s[k];
		else if (k === 'fog' || k === 'stars') s[k] = v === '1';
		else if (k === 'mode') s.mode = clamp(v, -1, 99, MODE_NONE);
		else if (k === 'count') s.count = clamp(v, 1, 600, s.count);
		else if (k === 'size') s.size = clamp(v, 5, 200, s.size);
		else if (k === 'depth') s.depth = clamp(v, 10, 400, s.depth);
	}
	return s;
}
const skyText = s =>
	`bg=${hex(s.bg)},fog=${s.fog ? 1 : 0},stars=${s.stars ? 1 : 0},mode=${s.mode},count=${s.count},size=${s.size},depth=${s.depth},low=${hex(s.low)}`;

/**
 * O céu no formato do MapSkyData.get (o que o Sky.init lê): fundo, névoa, estrelas, nuvens novas (Cloud_Effect, os 17
 * campos do GetCloudInfo, como o readSkyTable faz) e o estilo oficial (Old_Cloud_Effect).
 */
export function skyEntry(s) {
	const clouds = [];
	if (s.mode === MODE_LAYERS) {
		// as camadas do client oficial (WeatherEffect.js makeCloudLayer): duas, a segunda maior e mais rala
		for (const [share, grow] of [[1, 1], [0.5, 1.25]]) {
			clouds.push({
				count: Math.max(1, Math.round(s.count * share)), range: 400,
				red: s.low[0], green: s.low[1], blue: s.low[2],
				scaleBase: Math.round(s.size * grow), scaleRange: Math.round(s.size * grow), scaleAmplitude: 0.05,
				fadeInBase: 80, fadeInRange: 50, fadeInStep: 1, fadeOutBase: 300, fadeOutRange: 200, fadeOutStep: 0.5,
				height: s.depth, heightRange: 10, renderFlag: 0
			});
		}
	}
	return {
		exists: true,
		backgroundColor: s.bg.slice(),
		backgroundFog: !!s.fog,
		stars: !!s.stars,
		clouds,
		oldClouds: s.mode >= 0 && s.mode < MODE_LAYERS ? [s.mode] : []
	};
}

/**
 * O que o servidor ou o jogo diz do céu de um mapa nosso, já lido. null: o mapa segue o client oficial.
 * Ordem: ajuste do servidor, céu pronto do jogo (OURS).
 */
export function ownSky(map) {
	const k = mapKey(map);
	if (state.skies[k]) return parseSky(state.skies[k]);
	if (OURS[k]) return parseSky(OURS[k]);
	return null;
}
/** De onde vem o céu do mapa: 'server' (ajustado), 'ours' (pronto do jogo), null (oficial ou nenhum) */
export function skyOrigin(map) {
	const k = mapKey(map);
	return state.skies[k] ? 'server' : OURS[k] ? 'ours' : null;
}
/** Céu do mapa a partir do formato MapSkyData (para "copiar de um mapa oficial") */
export function fromEntry(entry) {
	const s = { ...SKY_DEFAULT };
	if (!entry || !entry.exists) return s;
	s.bg = (entry.backgroundColor || [0, 0, 0]).map(v => v & 255);
	s.fog = !!entry.backgroundFog;
	s.stars = !!entry.stars;
	if (entry.oldClouds?.length) s.mode = entry.oldClouds[0];
	else if (entry.clouds?.length) {
		const c = entry.clouds[0];
		s.mode = MODE_LAYERS;
		s.count = clamp(entry.clouds.reduce((n, x) => n + (x.count | 0), 0), 1, 600, s.count);
		s.size = clamp(c.scaleBase, 5, 200, s.size);
		s.depth = clamp(c.height, 10, 400, s.depth);
		s.low = [c.red & 255, c.green & 255, c.blue & 255];
	}
	return s;
}
export { parseSky, skyText, mapKey, hex, rgbOf, SKY_DEFAULT };

/* ---------------- estado e servidor ---------------- */
const state = {
	loaded: false,
	gm: false,
	up: { ...UP_DEFAULT },
	off: new Set(),
	skies: {}, // mapa -> texto gravado
	at: 0
};
let ask = null;
let loading = null;
const listeners = new Set();

export function setTransport(fn) {
	ask = fn;
}
export function onChange(fn) {
	listeners.add(fn);
	return () => listeners.delete(fn);
}
function emit(what) {
	for (const fn of listeners) {
		try {
			fn(what);
		} catch (error) {
			console.error('[Ceu]', error);
		}
	}
}

/** O pedido inteiro, "ok|..." ou erro */
async function call(line) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, 8000));
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar),
		body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body;
}
const pack = text => encodeURIComponent(String(text)).replace(/'/g, '%27');
const unpack = text => {
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
};

/**
 * Lê a configuração do servidor. Sem força, só se passou mais de 60 s da última leitura (cada troca de mapa chama).
 * @return {Promise<boolean>} true se mudou algo
 */
export function load(force = false) {
	if (loading) return loading;
	if (!force && state.loaded && Date.now() - state.at < 60000) return Promise.resolve(false);
	if (!ask) return Promise.resolve(false);
	loading = (async () => {
		try {
			// o transporte (Windows.request) põe o número do pedido: "@cdata <req> get ceu"
			const data = JSON.parse(await call(`get ${SPACE}`));
			const before = JSON.stringify([state.up, [...state.off], state.skies]);
			state.gm = data._gm === '1';
			state.up = parseUp(unpack(data.up || ''));
			state.off = new Set();
			state.skies = {};
			for (const [k, v] of Object.entries(data)) {
				if (k.startsWith('off:') && v === '1') state.off.add(k.slice(4));
				else if (k.startsWith('sky:')) state.skies[k.slice(4)] = unpack(v);
			}
			state.loaded = true;
			state.error = '';
			state.at = Date.now();
			const changed = before !== JSON.stringify([state.up, [...state.off], state.skies]);
			if (changed) emit('load');
			return changed;
		} catch (error) {
			console.warn('[Ceu] configuração do servidor:', error.message || error);
			state.error = String(error.message || error || 'Sem resposta do servidor.');   // a janela mostra e deixa tentar de novo (#947)
			state.at = Date.now();
			return false;
		} finally {
			loading = null;
		}
	})();
	return loading;
}

/** Grava pares chave-valor ([chave, valor | null]); null apaga a chave. Só GM. */
async function write(pairs) {
	const set = pairs.filter(([, v]) => v !== null);
	const del = pairs.filter(([, v]) => v === null);
	if (set.length) await call(`set ${SPACE} ${set.map(([k, v]) => `${k} ${pack(v)}`).join(' ')}`);
	if (del.length) await call(`del ${SPACE} ${del.map(([k]) => k).join(' ')}`);
	state.at = Date.now();
}

export const get = () => state;

/** Muda a camada por cima (já vale na tela; grava no servidor) */
export async function saveUp(up) {
	state.up = { ...state.up, ...up };
	emit('up');
	await write([['up', upText(state.up)]]);
}
/** Liga (true) ou desliga a camada por cima num mapa */
export async function setMapOn(map, on) {
	const k = mapKey(map);
	if (on) state.off.delete(k);
	else state.off.add(k);
	emit('off');
	await write([[`off:${k}`, on ? null : '1']]);
}
/** Grava o céu de um mapa; null volta ao padrão (céu pronto do jogo ou oficial) */
export async function saveSky(map, sky) {
	const k = mapKey(map);
	if (sky) state.skies[k] = skyText(sky);
	else delete state.skies[k];
	emit('sky:' + k);
	await write([[`sky:${k}`, sky ? skyText(sky) : null]]);
}
/** Muda só na tela, sem gravar (enquanto o GM arrasta um controle) */
export function previewUp(up) {
	state.up = { ...state.up, ...up };
	emit('up');
}
export function previewSky(map, sky) {
	const k = mapKey(map);
	state.skies[k] = skyText(sky);
	emit('sky:' + k);
}

export default {
	PRESETS, UP_DEFAULT, UP_RGB, STYLES, MODE_NONE, MODE_LAYERS,
	setTransport, onChange, load, get, saveUp, setMapOn, saveSky, previewUp, previewSky,
	ownSky, skyOrigin, skyEntry, fromEntry, parseSky, skyText, mapKey, hex, rgbOf
};
