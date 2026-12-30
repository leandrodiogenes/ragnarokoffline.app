/** Os arquivos de efeito de verdade, tirados dos GRFs por efeitos.py. */
const BASE = 'dist-fx/';
const kr = new TextDecoder('euc-kr'), uni = t => ([...t].every(c => c.charCodeAt(0) < 256) ? kr.decode(Uint8Array.from(t, c => c.charCodeAt(0))) : t);   // o .str traz os nomes em bytes
const get = (path, ok, bad) => fetch(BASE + uni(path).toLowerCase().replace(/\\/g, '/').replace('data/texture/effect/', '')).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(ok, e => bad?.(e));
export default { getRawFile: get, loadFile: () => null };
