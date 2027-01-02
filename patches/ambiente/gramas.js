// Texturas de chão que ganham grama (#1907). Nomes em bytes CP949, como o client os recebe. PARTES: qualquer textura cujo nome contenha isto;
// EXATAS: o nome do arquivo sem pasta e sem extensão. Cada ponto ainda precisa ser verde na própria textura (Grama.js).
export const PARTES = ['\u00c7\u00ae', '\u00c0\u00dc\u00b5\u00f0', '\u00c3\u00ca\u00bf\u00f8', '\u00b5\u00e9\u00c6\u00c7', '\u00bd\u00a3', 'grass'];
const JP = '\u00c0\u00cf\u00ba\u00bb\u00b9\u00d9\u00b4\u00da', GF = '\u00b0\u00d4\u00c6\u00e6\u00c7\u00ca\u00b5\u00e5-', GM = '\u00b0\u00d4\u00c6\u00e6\u00be\u00f0\u00b4\u00f6-';
export const EXATAS = new Set([...['11', '10', '08', '07', '03'].map(n => JP + n), ...['04', '06', '00'].map(n => GF + n), GM + '09', GM + '10']);
export const temGrama = nome => { const n = String(nome || '').toLowerCase(), b = String(nome || '').split(/[\\/]/).at(-1).replace(/\.\w+$/, ''); return PARTES.some(p => n.includes(p.toLowerCase())) || EXATAS.has(b); };
