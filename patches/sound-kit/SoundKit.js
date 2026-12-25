/**
 * UI/Components/SoundKit/SoundKit.js — ouvir, cortar e converter um som (#1224). Reutilizável: nada aqui sabe de monstro.
 * Instalado por scripts/mochila/editor_monstros.py.
 *
 *   import SoundKit from 'UI/Components/SoundKit/SoundKit.js';        // CSS: some SoundKit.CSS ao da janela
 *   const som = await SoundKit.decode(bytes);                         // AudioBuffer de .wav, .mp3, .ogg, .m4a ou .flac; lança Error em português
 *   const som = await SoundKit.game('nome.wav');                      // um som do jogo (data/wav), pelo nome que está no .act; lança Error se não há
 *   SoundKit.play(som, { from, len, gain, solo });                    // no volume dos efeitos do jogo; `solo` cala o solo anterior
 *   SoundKit.stop();                                                  // cala o solo
 *   await SoundKit.wav(som, { from, len, gain });                     // Uint8Array de um .wav mono de 16 bits, o que o jogo toca
 *
 *   caixa.innerHTML = SoundKit.HTML;
 *   const corte = SoundKit.cutter(caixa, { max: 10, changed: pronto => ..., fail: texto => ... });
 *   corte.load(file)      // o mesmo que soltar ou escolher o arquivo
 *   await corte.done()    // { name, bytes } do trecho, já em .wav; null sem arquivo
 *   corte.close()         // ao fechar a janela ou o diálogo
 *
 * - Ouvir aqui não passa pelo SoundManager: ele corta sons repetidos, não toca trecho e fica mudo com os efeitos desligados. Quem clica em ouvir quer ouvir.
 * - O silêncio do começo é cortado sozinho; as pontas são arrastadas na própria onda. O tamanho é fixo: nada sai do lugar.
 */
import SoundManager from 'Audio/SoundManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemImage from 'UI/Components/ItemEditor/ItemImage.js';

const RATE = 44100, HUGE = 60 * 1024 * 1024;
const sec = n => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: n < 1 ? 2 : 1 })} s`;

let audio = null, solo = null;
export async function decode(data) {
	try {
		// uma cópia: o navegador esvazia o ArrayBuffer que recebe
		return await new OfflineAudioContext(1, 1, RATE).decodeAudioData(data instanceof ArrayBuffer ? data.slice(0) : data.slice().buffer);
	} catch { throw new Error('não parece um arquivo de som.'); }
}
export const game = name => fetch(ItemImage.assetUrl(`data/wav/${name}`)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('404')))).then(decode);
export function stop() { try { solo?.stop(); } catch { /* já tinha acabado */ } solo = null; }
export function play(sound, { from = 0, len, gain = 1, solo: alone = false } = {}) {
	if (alone) stop();
	if (!sound) return;
	audio ||= new AudioContext();
	if (audio.state !== 'running') audio.resume().catch(() => {});
	const source = audio.createBufferSource(), level = audio.createGain();
	source.buffer = sound;
	level.gain.value = Math.min(4, (SoundManager.volume || 0.5) * gain);
	source.connect(level).connect(audio.destination);
	source.onended = () => level.disconnect();
	source.start(0, from, len);
	if (alone) solo = source;
}
export async function wav(sound, { from = 0, len = sound.duration - from, gain = 1 } = {}) {
	const off = new OfflineAudioContext(1, Math.max(1, Math.round(len * RATE)), RATE), source = off.createBufferSource(), level = off.createGain();
	source.buffer = sound;
	level.gain.value = gain;
	source.connect(level).connect(off.destination);
	source.start(0, from, len);
	const data = (await off.startRendering()).getChannelData(0), out = new Uint8Array(44 + data.length * 2), v = new DataView(out.buffer);
	const word = (at, text) => { for (let i = 0; i < text.length; i++) out[at + i] = text.charCodeAt(i); };
	word(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true);
	word(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
	v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
	word(36, 'data'); v.setUint32(40, data.length * 2, true);
	for (let i = 0; i < data.length; i++) v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, data[i])) * 32767), true);
	return out;
}

export const HTML = `<div class="sk-drop"><canvas class="sk-wave" title="Arraste as pontas para cortar"></canvas><div class="sk-ask"><b>Solte o arquivo aqui</b><span>.wav, .mp3, .ogg, .m4a ou .flac</span><button class="ui-btn" data-sk="pick">Escolher arquivo…</button></div></div>
	<div class="sk-bar"><span class="sk-name">&nbsp;</span><button class="ui-btn sm" data-sk="pick" disabled>Outro arquivo…</button><button class="ui-btn sm" data-sk="hear" disabled>Ouvir o trecho</button></div>
	<label class="ui-range sk-vol" title="Mais alto ou mais baixo que o arquivo"><span>Volume</span><input type="range" min="10" max="300" step="5" value="100" disabled><output>100%</output></label>`;
export const CSS = `
.sk-drop{position:relative;flex:1;min-height:120px;border:1px dashed var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-well);overflow:hidden}
.sk-drop.over{border-color:var(--ui-ac);box-shadow:inset 0 0 0 2px var(--ui-ac)}
.sk-wave{position:absolute;inset:0;width:100%;height:100%;cursor:ew-resize;touch-action:none}
.sk-ask{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;background:var(--ui-well)}.sk-ask[hidden]{display:none}
.sk-ask span{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.sk-bar{display:flex;gap:8px;align-items:center;flex:none}.sk-bar .ui-btn{flex:none}
.sk-name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.sk-vol.ui-range{display:grid;grid-template-columns:72px 1fr 52px;gap:10px;align-items:center;flex:none}
`;
export function cutter(box, { max = 10, changed = () => {}, fail = () => {} } = {}) {
	const q = s => box.querySelector(s), wave = q('.sk-wave'), drop = q('.sk-drop'), level = q('.sk-vol input');
	let cur = null, peaks = [], turn = 0;   // cur = { name, sound, a, b, gain }; peaks = altura da onda em cada coluna
	function measure() {
		const w = wave.clientWidth, h = wave.clientHeight;
		if (!w || !h) return;
		wave.width = w;
		wave.height = h;
		peaks = new Float32Array(w);
		if (cur) for (let c = 0; c < cur.sound.numberOfChannels; c++) {
			const data = cur.sound.getChannelData(c), k = data.length / w, step = Math.max(1, Math.floor(k / 200));   // música inteira: basta uma amostra da coluna
			for (let x = 0; x < w; x++) for (let i = Math.floor(x * k), end = Math.min(data.length, Math.floor((x + 1) * k)); i < end; i += step) peaks[x] = Math.max(peaks[x], Math.abs(data[i]));
		}
		draw();
	}
	function draw() {
		const { width: w, height: h } = wave, c = wave.getContext('2d'), css = getComputedStyle(wave);
		c.clearRect(0, 0, w, h);
		q('.sk-ask').hidden = !!cur;
		if (!cur) return;
		const len = cur.sound.duration, x0 = cur.a / len * w, x1 = cur.b / len * w, on = css.getPropertyValue('--ui-ac'), off = css.getPropertyValue('--ui-line-2');
		for (let x = 0; x < w; x++) {
			c.fillStyle = x >= x0 && x <= x1 ? on : off;
			const y = Math.max(1, Math.min(1, peaks[x] * cur.gain) * h * 0.46);
			c.fillRect(x, h / 2 - y, 1, y * 2);
		}
		c.fillStyle = css.getPropertyValue('--ui-tx');
		for (const x of [x0, x1]) { c.fillRect(Math.max(0, Math.min(w - 2, x - 1)), 0, 2, h); c.fillRect(Math.max(0, Math.min(w - 8, x - 4)), h / 2 - 9, 8, 18); }
		const s = cur.b - cur.a;
		q('.sk-name').textContent = `${cur.name} · ${sec(s)} · .wav de ${Math.ceil((44 + s * RATE * 2) / 1024).toLocaleString('pt-BR')} KB`;
		q('.sk-name').title = cur.name;
	}
	async function load(file) {
		const mine = ++turn;
		try {
			if (file.size > HUGE) throw new Error('é grande demais (máximo de 60 MB).');
			const sound = await decode(await file.arrayBuffer());
			if (mine !== turn) return;
			let first = Infinity;
			for (let c = 0; c < sound.numberOfChannels; c++) { const i = sound.getChannelData(c).findIndex(x => Math.abs(x) >= 0.01); if (i >= 0) first = Math.min(first, i); }
			const a = Number.isFinite(first) ? Math.max(0, first / sound.sampleRate - 0.01) : 0;
			stop();
			cur = { name: file.name, sound, a, b: Math.min(sound.duration, a + max), gain: 1 };
			level.value = 100;
			q('.sk-vol output').textContent = '100%';
			level.disabled = false;
			for (const b of box.querySelectorAll('.sk-bar [data-sk]')) b.disabled = false;
			measure();
			changed(true);
		} catch (error) { if (mine === turn) fail(`${file.name}: ${error.message}`); }
	}
	function pick() {
		const input = document.createElement('input');
		input.type = 'file';
		input.accept = 'audio/*,.wav,.mp3,.ogg,.m4a,.flac';
		input.addEventListener('change', () => { if (input.files[0]) load(input.files[0]); }, { once: true });
		input.click();
	}
	const click = e => {
		const what = e.target.closest('[data-sk]')?.dataset.sk;
		if (what === 'pick') pick();
		else if (what === 'hear' && cur) play(cur.sound, { from: cur.a, len: cur.b - cur.a, gain: cur.gain, solo: true });
	};
	box.addEventListener('click', click);
	level.addEventListener('input', () => { cur.gain = level.value / 100; q('.sk-vol output').textContent = `${level.value}%`; draw(); });
	level.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });   // setas não andam com o personagem
	let edge = '';
	const drag = e => {
		if (!edge || !cur) return;
		const r = wave.getBoundingClientRect(), len = cur.sound.duration, t = Math.max(0, Math.min(len, (e.clientX - r.left) / r.width * len)), least = Math.min(0.05, len);
		if (edge === 'a') cur.a = Math.max(0, cur.b - max, Math.min(t, cur.b - least)); else cur.b = Math.min(len, cur.a + max, Math.max(t, cur.a + least));
		draw();
	};
	wave.addEventListener('pointerdown', e => {
		if (!cur || e.button) return;
		e.preventDefault();
		e.stopPropagation();
		const r = wave.getBoundingClientRect(), t = (e.clientX - r.left) / r.width * cur.sound.duration;
		edge = Math.abs(t - cur.a) < Math.abs(t - cur.b) ? 'a' : 'b';
		wave.setPointerCapture?.(e.pointerId);
		drag(e);
	});
	wave.addEventListener('pointermove', drag);
	for (const x of ['pointerup', 'pointercancel']) wave.addEventListener(x, () => { edge = ''; });
	drop.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; drop.classList.add('over'); });
	drop.addEventListener('dragleave', e => { if (!drop.contains(e.relatedTarget)) drop.classList.remove('over'); });
	drop.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
	const size = new ResizeObserver(measure), unTheme = UiTheme.on?.(draw);
	size.observe(wave);
	return {
		load, get ready() { return !!cur; },
		async done() { return cur && { name: cur.name, bytes: await wav(cur.sound, { from: cur.a, len: cur.b - cur.a, gain: cur.gain }) }; },
		close() { turn++; size.disconnect(); if (typeof unTheme === 'function') unTheme(); stop(); },
	};
}
export default { decode, game, play, stop, wav, cutter, sec, HTML, CSS };
