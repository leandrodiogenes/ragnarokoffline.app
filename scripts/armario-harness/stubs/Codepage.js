/** Nomes de textura em coreano, como o client lê. */
const cp = new TextDecoder('euc-kr');
export default { decode: (b, _c) => cp.decode(b instanceof Uint8Array ? b : new Uint8Array(b)), decodeString: s => s, detectEncodingByUserLang: () => 'euc-kr' };
