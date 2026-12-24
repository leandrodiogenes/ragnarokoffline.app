// Leitura de pacotes de mapa baixados da internet (#1054): zip, grf, rar, 7z e arquivos soltos, inclusive um dentro do outro.
//
//   lePacote([{ nome, arquivo }], tmp)  ->  Promise<[{ nome, tam, le() }]>
//
// O conteúdo é de fora e não é confiável: zip e GRF são lidos em memória, nenhum nome do pacote vira caminho no disco, e o rar/7z (que
// só o tar do Windows abre) é extraído numa pasta própria, sem seguir atalhos. Nada do pacote é executado.
// Nome coreano: zip com UTF-8 ou o campo do WinRAR (0x7075); sem nenhum dos dois, e no GRF, os bytes são cp949.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFile } from 'node:child_process';
import { decodeName } from '../lib/cp949.js';

const MAX_ARQUIVO = 256 * 1024 * 1024;
const MAX_TOTAL = 2 * 1024 * 1024 * 1024;
const MAX_ENTRADAS = 200000;
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'bsdtar';

/** "a\b" -> "a/b", sem subir de pasta; nome coreano gravado como latin-1 volta a ser coreano. */
function limpa(nome) {
	let n = String(nome).replace(/\\/g, '/');
	if (/[\x80-\xff]/.test(n) && !/[^\x00-\xff]/.test(n)) { const k = decodeName(n); if (!k.includes('\ufffd')) n = k; }
	return n.split('/').filter(p => p && p !== '.' && p !== '..').join('/');
}
const confere = (tam, nome) => { if (tam > MAX_ARQUIVO) throw new Error(`${nome} é grande demais para um arquivo de mapa.`); };

/** As entradas de um zip (sem zip64 nem senha). */
export function leZip(buf) {
	let fim = -1;
	for (let i = buf.length - 22, min = Math.max(0, buf.length - 65557); i >= min; i--) if (buf.readUInt32LE(i) === 0x06054b50) { fim = i; break; }
	if (fim < 0) throw new Error('O zip está incompleto ou estragado. Baixe de novo.');
	const quantas = buf.readUInt16LE(fim + 10), out = [];
	let at = buf.readUInt32LE(fim + 16);
	if (quantas === 0xffff || at === 0xffffffff) throw new Error('Este zip é grande demais para um pacote de mapa.');
	for (let i = 0; i < quantas; i++) {
		if (at + 46 > buf.length || buf.readUInt32LE(at) !== 0x02014b50) throw new Error('O zip está incompleto ou estragado. Baixe de novo.');
		const flags = buf.readUInt16LE(at + 8), metodo = buf.readUInt16LE(at + 10), comp = buf.readUInt32LE(at + 20), tam = buf.readUInt32LE(at + 24);
		const nNome = buf.readUInt16LE(at + 28), nExtra = buf.readUInt16LE(at + 30), nObs = buf.readUInt16LE(at + 32), local = buf.readUInt32LE(at + 42);
		const bytes = buf.subarray(at + 46, at + 46 + nNome), extra = buf.subarray(at + 46 + nNome, at + 46 + nNome + nExtra);
		let nome = flags & 0x800 ? bytes.toString('utf8') : bytes.toString('latin1');
		for (let p = 0; p + 4 <= extra.length;) {
			const id = extra.readUInt16LE(p), n = extra.readUInt16LE(p + 2);
			if (id === 0x7075 && n > 5) nome = extra.subarray(p + 9, p + 4 + n).toString('utf8');
			p += 4 + n;
		}
		at += 46 + nNome + nExtra + nObs;
		if (/[\\/]$/.test(nome)) continue;
		nome = limpa(nome);
		out.push({ nome, tam, le() {
			if (flags & 1) throw new Error('O pacote tem senha. Extraia os arquivos e escolha a pasta.');
			confere(tam, nome);
			if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`${nome} está estragado no zip.`);
			const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), dados = buf.subarray(ini, ini + comp);
			if (metodo === 0) return Buffer.from(dados);
			if (metodo !== 8) throw new Error(`${nome} usa uma compressão que não sei abrir. Extraia os arquivos e escolha a pasta.`);
			return zlib.inflateRawSync(dados, { maxOutputLength: Math.max(1, tam) });
		} });
	}
	return out;
}

/** As entradas de um GRF (0x200 e 0x300), como o vendor/rathena/tools/world_sync/grf_reader.py. */
export function leGrf(arquivo) {
	const pega = (pos, n) => {
		const b = Buffer.alloc(n), fd = fs.openSync(arquivo, 'r');
		try { if (fs.readSync(fd, b, 0, n, pos) !== n) throw new Error('O GRF está incompleto. Baixe de novo.'); } finally { fs.closeSync(fd); }
		return b;
	};
	const h = pega(0, 46), ver = h.readUInt32LE(42);
	if (ver !== 0x200 && ver !== 0x300) throw new Error('Este GRF é de um tipo que não sei abrir (só 2.0 e 3.0, sem proteção).');
	const tabela = 46 + (ver === 0x300 ? Number(h.readBigUInt64LE(30)) + 4 : h.readUInt32LE(30));
	const t0 = pega(tabela, 8), comp = t0.readUInt32LE(0), tam = t0.readUInt32LE(4);
	confere(comp, 'A lista do GRF'); confere(tam, 'A lista do GRF');
	const t = zlib.inflateSync(pega(tabela + 8, comp), { maxOutputLength: Math.max(1, tam) }), n = ver === 0x300 ? 21 : 17, out = [];
	for (let p = 0; p < t.length;) {
		const e = t.indexOf(0, p);
		if (e < 0 || e + 1 + n > t.length) break;
		const nome = limpa(decodeName(t.toString('latin1', p, e)));
		p = e + 1;
		const cs = t.readUInt32LE(p), ca = t.readUInt32LE(p + 4), us = t.readUInt32LE(p + 8), fl = t[p + 12];
		const pos = ver === 0x300 ? Number(t.readBigUInt64LE(p + 13)) : t.readUInt32LE(p + 13);
		p += n;
		if (!(fl & 1)) continue;
		out.push({ nome, tam: us, le() {
			if (fl & 6) throw new Error(`${nome} está protegido dentro do GRF.`);
			confere(us, nome); confere(ca, nome);
			const d = pega(46 + pos, ca);
			return cs === us && us === ca ? d : zlib.inflateSync(d, { maxOutputLength: Math.max(1, us) });
		} });
	}
	return out;
}

const tar = args => new Promise((ok, falha) => execFile(TAR, args, { timeout: 180000, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
	(e, out, err) => (e ? falha(new Error(/passphrase|encrypt/i.test(err) ? 'O pacote tem senha. Extraia os arquivos e escolha a pasta.' : 'Não consegui abrir este pacote. Extraia os arquivos e escolha a pasta.')) : ok(out))));

/** rar e 7z: pelo tar do Windows, numa pasta só deste pacote. */
async function leTar(arquivo, pasta) {
	let total = 0;
	for (const l of (await tar(['-tvf', arquivo])).split('\n')) total += Number(/^\S+\s+\S+\s+\S+\s+\S+\s+(\d+)\s/.exec(l)?.[1] || 0);
	if (total > MAX_TOTAL) throw new Error('O pacote aberto passa de 2 GB: não parece um mapa.');
	fs.mkdirSync(pasta, { recursive: true });
	await tar(['-xf', arquivo, '-C', pasta]);
	const out = [];
	const anda = (dir, rel) => {
		for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
			const f = path.join(dir, d.name), r = rel ? `${rel}/${d.name}` : d.name;
			if (d.isDirectory()) anda(f, r);
			else if (d.isFile()) { const { size } = fs.statSync(f); out.push({ nome: limpa(r), tam: size, le() { confere(size, r); return fs.readFileSync(f); } }); }
		}
	};
	anda(pasta, '');
	return out;
}

/** O tipo pelo conteúdo, não pela extensão: '' = arquivo comum. */
function tipo(cab) {
	if (cab.length >= 4 && [0x04034b50, 0x06054b50].includes(cab.readUInt32LE(0))) return 'zip';
	const s = cab.toString('latin1');
	return s.startsWith('Rar!\x1a\x07') ? 'rar' : s.startsWith("7z\xbc\xaf'\x1c") ? '7z' : s.startsWith('Master of Magic') ? 'grf' : '';
}

/**
 * Tudo o que há nos arquivos dados, com os pacotes de dentro já abertos (até 2 níveis: rar com um grf, pasta com um grf).
 * `tipos` recebe os tipos encontrados, para mostrar na tela.
 */
export async function lePacote(arquivos, tmp, tipos = new Set()) {
	const out = [];
	let n = 0, total = 0;
	const abre = async (nome, arquivo, nivel) => {
		const fd = fs.openSync(arquivo, 'r'), cab = Buffer.alloc(16);
		let t = '';
		try { t = tipo(cab.subarray(0, fs.readSync(fd, cab, 0, 16, 0))); } finally { fs.closeSync(fd); }
		if (!t || nivel > 2) { const { size } = fs.statSync(arquivo); out.push({ nome: limpa(nome), tam: size, le() { confere(size, nome); return fs.readFileSync(arquivo); } }); return; }
		tipos.add(t);
		const dentro = t === 'zip' ? leZip(fs.readFileSync(arquivo)) : t === 'grf' ? leGrf(arquivo) : await leTar(arquivo, path.join(tmp, `aberto-${n++}`));
		for (const e of dentro) {
			total += e.tam;
			if (out.length > MAX_ENTRADAS || (t !== 'grf' && total > MAX_TOTAL)) throw new Error('O pacote é grande demais: não parece um mapa.');
			if (nivel < 2 && /\.(zip|rar|7z|grf)$/i.test(e.nome)) {
				const f = path.join(tmp, `dentro-${n++}`);
				fs.writeFileSync(f, e.le());
				await abre(e.nome, f, nivel + 1);
			} else out.push(e);
		}
	};
	for (const { nome, arquivo } of arquivos) await abre(nome, arquivo, 1);
	return out;
}
