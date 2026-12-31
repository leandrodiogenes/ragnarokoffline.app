// Serve a página de teste e busca os sprites no servidor de arquivos do jogo aberto (só leitura).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), TIPO = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.webp': 'image/webp' };
http.createServer(async (q, r) => {
	const u = new URL(q.url, 'http://x');
	if (/^\/(data|System)\//i.test(u.pathname)) {
		try {
			const f = await fetch('http://127.0.0.1:3338' + u.pathname);
			r.writeHead(f.status, { 'content-type': f.headers.get('content-type') || 'application/octet-stream' });
			return r.end(Buffer.from(await f.arrayBuffer()));
		} catch { r.writeHead(502); return r.end(); }
	}
	const arq = u.pathname === '/fundo.webp' ? path.join(H, '../../../docs/tema/fundo-jogo.webp') : path.join(H, u.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(u.pathname)));
	if (!arq.startsWith(path.resolve(H, '../../..')) || !fs.existsSync(arq) || fs.statSync(arq).isDirectory()) { r.writeHead(404); return r.end(); }
	r.writeHead(200, { 'content-type': TIPO[path.extname(arq)] || 'application/octet-stream', 'cache-control': 'no-store' });
	r.end(fs.readFileSync(arq));
}).listen(8957, '127.0.0.1', () => console.log('http://127.0.0.1:8957'));
