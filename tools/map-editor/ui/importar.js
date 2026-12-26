// A página Importar mapa (#1054). Servidor: server/importar.js. Nada aqui muda de lugar: faixas, rodapé e avisos têm lugar fixo.

import { get, post } from './host.js';

const HOST = window.MAP_EDITOR_HOST || {};
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[<&>"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const falta = q => (q === 1 ? 'Falta' : 'Faltam');
const n = (q, um, varios) => `${q} ${q === 1 ? um : varios}`;
const NOME = /^[a-z0-9_-]{1,11}$/;
const LIMITE = 300 * 1024 * 1024;
let P = null, sel = 0, ocupado = '', existem = new Set();

let tempo = 0;
function aviso(texto) { $('aviso').textContent = texto; $('aviso').classList.add('on'); clearTimeout(tempo); tempo = setTimeout(() => $('aviso').classList.remove('on'), 9000); }
$('aviso').onclick = () => $('aviso').classList.remove('on');

// ---- Escolher o pacote

async function manda(id, nome, arquivo) {
	const r = await fetch(`api/importar/arquivo?id=${id}&nome=${encodeURIComponent(nome)}`, { method: 'POST', headers: { 'x-map-editor': HOST.token || '' }, body: arquivo });
	if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Não consegui ler ${nome}.`);
}
/** `itens`: [{ nome, arquivo: File }]. */
async function abre(titulo, itens) {
	if (ocupado) return;
	itens = itens.filter(i => /\.(zip|rar|7z|grf|gat|gnd|rsw|bmp|tga|jpe?g|png|rsm2?|wav|json|mp3|extra)$/i.test(i.nome));
	if (!itens.length) return aviso('Aqui não há nenhum pacote nem arquivo de mapa (.zip, .rar, .7z, .grf ou .gat, .gnd e .rsw).');
	if (itens.length > 5000) return aviso('Esta pasta tem arquivos demais. Escolha só a pasta do mapa.');
	const grande = itens.find(i => i.arquivo.size > LIMITE);
	if (grande) return aviso(`${grande.nome} tem mais de 300 MB. Escolha um pacote só com o mapa.`);
	$('aviso').classList.remove('on');
	P = null; sel = 0; ocupado = 'Lendo o pacote…';
	$('arq').textContent = titulo; $('arqs').textContent = ocupado;
	desenha();
	try {
		const { id } = await post('api/importar/novo', { nome: titulo });
		for (const i of itens) await manda(id, i.nome, i.arquivo);
		ocupado = 'Conferindo os mapas…'; rodape();
		const r = await post('api/importar/ler', { id });
		existem = new Set(r.existentes);
		P = { id, ...r, mapas: r.mapas.map(m => ({ ...m, marcado: !m.erro, textura: 'chao', modelo: 'tirar' })) };
		const ig = [...new Set(r.ignorados)];
		$('arqs').textContent = [r.tipos.join(' + ') || 'arquivos soltos', n(r.arquivos, 'arquivo', 'arquivos'), ig.length ? `ignorados: ${ig.slice(0, 4).join(', ')}${ig.length > 4 ? '…' : ''}` : ''].filter(Boolean).join(' · ');
	} catch (e) { $('arqs').textContent = 'Não deu para abrir este pacote. Escolha outro.'; aviso(e.message); }
	ocupado = '';
	desenha();
}
$('bArq').onclick = () => $('iArq').click();
$('bPasta').onclick = () => $('iPasta').click();
$('iArq').onchange = e => { const l = [...e.target.files].map(f => ({ nome: f.name, arquivo: f })); e.target.value = ''; if (l.length) abre(l.length > 1 ? `${l[0].nome} e mais ${l.length - 1}` : l[0].nome, l); };
$('iPasta').onchange = e => { const l = [...e.target.files].map(f => ({ nome: f.webkitRelativePath || f.name, arquivo: f })); e.target.value = ''; if (l.length) abre(`Pasta ${l[0].nome.split('/')[0]}`, l); };

async function daEntrada(ent, rel = '') {
	const nome = rel ? `${rel}/${ent.name}` : ent.name;
	if (ent.isFile) return [{ nome, arquivo: await new Promise((ok, falha) => ent.file(ok, falha)) }];
	const leitor = ent.createReader(), out = [];
	for (;;) {
		const parte = await new Promise((ok, falha) => leitor.readEntries(ok, falha));
		if (!parte.length) return out;
		for (const x of parte) { out.push(...await daEntrada(x, nome)); if (out.length > 5001) return out; }
	}
}
addEventListener('dragover', e => { e.preventDefault(); $('pick').classList.add('sobre'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) $('pick').classList.remove('sobre'); });
addEventListener('drop', async e => {
	e.preventDefault(); $('pick').classList.remove('sobre');
	const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
	if (!ents.length) return;
	try { const l = (await Promise.all(ents.map(x => daEntrada(x)))).flat(); abre(ents.length === 1 ? (ents[0].isDirectory ? `Pasta ${ents[0].name}` : ents[0].name) : `${ents[0].name} e mais ${ents.length - 1}`, l); } catch { aviso('Não consegui ler o que você arrastou. Use Escolher arquivo ou Escolher pasta.'); }
});

// ---- A tela

const troca = m => existem.has(m.nome);
function ruim(m) {
	if (!NOME.test(m.nome)) return 'Use até 11 letras minúsculas, números, _ ou -.';
	return P.mapas.some(o => o !== m && o.marcado && m.marcado && o.nome === m.nome) ? 'Outro mapa marcado já usa este nome.' : '';
}
function estado(m) {
	if (m.erro) return ['bad', 'Não dá para importar'];
	if (ruim(m)) return ['bad', 'Arrume o nome'];
	if (troca(m)) return ['warn', 'Substitui o mapa atual'];
	const f = m.texturas.faltam.length + m.deModelos.faltam.length, g = m.modelos.faltam.length;
	return f || g ? ['warn', [f && `${falta(f)} ${n(f, 'textura', 'texturas')}`, g && `${f ? '' : `${falta(g)} `}${n(g, 'modelo', 'modelos')}`].filter(Boolean).join(' e ')] : ['ok', 'Completo'];
}
const foto = m => (m.imagem ? `<img src="${m.imagem}" alt="Minimapa de ${esc(m.mapa)}">` : '<div class="sem"></div>');

function desenha() {
	$('bArq').disabled = $('bPasta').disabled = !!ocupado;
	$('n').textContent = P ? P.mapas.length : '';
	const l = $('maps');
	if (!P) {
		l.innerHTML = `<div class="vazio">${ocupado ? 'Lendo…' : 'Os mapas do pacote aparecem aqui,<br>com o minimapa de cada um.'}</div>`;
		$('det').innerHTML = `<div class="vazio">${ocupado ? 'Conferindo…' : 'Escolha um pacote para conferir antes de importar.'}</div>`;
		$('dn').textContent = '';
		return rodape();
	}
	const topo = l.scrollTop;
	l.innerHTML = P.mapas.map((m, i) => { const e = estado(m); return `<div class="m ${i === sel ? 'on' : ''}" data-i="${i}"><input type="checkbox" ${m.marcado ? 'checked' : ''} ${m.erro ? 'disabled' : ''} aria-label="Importar ${esc(m.mapa)}">${foto(m)}<div><b>${esc(m.mapa)}</b><small>${m.largura ? `${m.largura} × ${m.altura} células` : ''}</small><span class="tag ${e[0]}">${e[1]}</span></div></div>`; }).join('');
	l.scrollTop = topo;
	for (const d of l.children) {
		d.onclick = () => { sel = +d.dataset.i; desenha(); };
		const c = d.querySelector('input');
		c.onclick = ev => ev.stopPropagation();
		c.onchange = () => { P.mapas[+d.dataset.i].marcado = c.checked; marcas(); };
	}
	detalhe();
	rodape();
}
/** Só os selos e o rodapé, sem refazer a lista (o campo de nome continua com o foco). */
function marcas() {
	[...$('maps').children].forEach((d, i) => { const e = estado(P.mapas[i]), t = d.querySelector('.tag'); t.className = `tag ${e[0]}`; t.textContent = e[1]; });
	textoNome(); rodape();
}
const linha = (c, i, t, s = '') => `<li><span class="i ${c}">${i}</span><div>${t}${s ? `<small>${s}</small>` : ''}</div></li>`;
const nomes = l => `${l.slice(0, 8).map(esc).join(', ')}${l.length > 8 ? ` e mais ${l.length - 8}` : ''}`;
const deOnde = x => (x.pacote ? `${x.pacote} do pacote${x.jogo ? `, ${x.jogo} do jogo` : ''}` : 'todos já são do jogo');
function detalhe() {
	const m = P.mapas[sel];
	$('dn').textContent = m.mapa;
	if (m.erro) { $('det').innerHTML = `<div>${foto(m)}</div><ul class="ck">${linha('bad', '×', 'Este mapa não pode ser importado', `Motivo: ${esc(m.erro)}.`)}</ul>`; return; }
	const l = [linha('ok', '✓', 'Terreno e células conferem', `${m.largura} × ${m.altura} células`)];
	const tx = m.texturas, dm = m.deModelos, md = m.modelos, so = m.sons;
	if (tx.faltam.length) l.push(linha('warn', '!', `${falta(tx.faltam.length)} ${n(tx.faltam.length, 'textura', 'texturas')} do chão`, `${nomes(tx.faltam)}. O pacote não traz e o jogo não tem.<br><select id="sTx" aria-label="Textura que falta"><option value="chao">Trocar pelo chão mais usado neste mapa</option><option value="deixar">Deixar sem textura</option></select>`));
	else l.push(linha('ok', '✓', `${n(tx.total, 'textura encontrada', 'texturas encontradas')}`, deOnde(tx).replace('todos', 'todas')));
	if (md.faltam.length) l.push(linha('warn', '!', `${falta(md.faltam.length)} ${n(md.faltam.length, 'modelo', 'modelos')}`, `${nomes(md.faltam)}. O pacote não traz e o jogo não tem.<br><select id="sMd" aria-label="Modelo que falta"><option value="tirar">Tirar do mapa</option><option value="deixar">Deixar a referência (nada aparece no lugar)</option></select>`));
	else l.push(linha('ok', '✓', md.total ? n(md.total, 'modelo encontrado', 'modelos encontrados') : 'O mapa não usa modelos', md.total ? deOnde(md) : ''));
	if (dm.faltam.length) l.push(linha('warn', '!', `${falta(dm.faltam.length)} ${n(dm.faltam.length, 'textura', 'texturas')} de modelos do pacote`, `${nomes(dm.faltam)}. Essas partes aparecem sem imagem.`));
	if (so.faltam.length) l.push(linha('warn', '!', `${falta(so.faltam.length)} ${n(so.faltam.length, 'som', 'sons')}`, `${nomes(so.faltam)}. O mapa funciona, só sem eles.`));
	l.push(m.iguais.length ? linha('ok', '✓', `${n(m.iguais.length, 'arquivo tem', 'arquivos têm')} o mesmo nome de um do jogo, com outro desenho`, `Fica o do jogo, para não mudar outros mapas: ${nomes(m.iguais)}.`) : linha('ok', '✓', 'Nada do pacote muda arquivos do jogo'));
	if (P.musica) l.push(linha('ok', '·', 'A música do pacote não é importada'));
	$('det').innerHTML = `<div>${foto(m)}<div class="cap">${m.minimapa === 'pacote' ? 'Minimapa do pacote.' : m.minimapa === 'vazio' ? 'O minimapa do pacote vem em branco: este foi desenhado aqui.' : 'O pacote não tem minimapa: este foi desenhado aqui.'}</div></div><div>
		<div class="f"><label for="fn">Nome no jogo</label><input id="fn" maxlength="11" spellcheck="false" autocomplete="off" value="${esc(m.nome)}"><small id="fe"></small></div>
		<div class="f"><label for="ft">Título</label><input id="ft" maxlength="40" autocomplete="off" value="${esc(m.titulo)}"><small>O nome que aparece no Atlas.</small></div>
		<ul class="ck">${l.join('')}</ul></div>`;
	$('fn').oninput = e => { m.nome = e.target.value; marcas(); };
	$('ft').oninput = e => { m.titulo = e.target.value; };
	if ($('sTx')) { $('sTx').value = m.textura; $('sTx').onchange = e => { m.textura = e.target.value; }; }
	if ($('sMd')) { $('sMd').value = m.modelo; $('sMd').onchange = e => { m.modelo = e.target.value; }; }
	textoNome();
}
function textoNome() {
	const m = P?.mapas[sel], e = $('fe');
	if (!m || !e) return;
	const r = ruim(m);
	e.className = r || troca(m) ? 'bad' : '';
	e.textContent = r || (troca(m) ? 'Já existe no jogo: vai trocar o mapa atual, que fica guardado em Versões.'
		: m.jaExiste ? `${m.mapa} já existe no jogo, então sugeri outro nome.`
			: m.nome !== m.mapa && !NOME.test(m.mapa) ? `${m.mapa} não serve como nome no jogo${m.mapa.includes('@') ? ' (o @ é dos mapas de instância)' : ''}, então ajustei.` : 'É o nome usado no @warp.');
}
function rodape() {
	const q = P ? P.mapas.filter(m => m.marcado) : [], x = q.some(ruim);
	$('imp').disabled = $('ins').disabled = !!ocupado || !q.length || x;
	$('ver').disabled = !!ocupado || !P || !!P.mapas[sel]?.erro;
	$('msg').textContent = ocupado || (!P ? '' : x ? 'Arrume o nome marcado em vermelho.' : q.length ? `${n(q.length, 'mapa', 'mapas')} para importar` : 'Marque pelo menos um mapa.');
}

// ---- Importar e instalar

let feitos = [];
function janela(titulo, html, { fechar = true, instalar = false, linkEditor = false } = {}) {
	$('dt').textContent = titulo; $('dp').innerHTML = html;
	$('dFecha').disabled = !fechar; $('dInst').disabled = !instalar; $('dInst').style.visibility = feitos.length ? '' : 'hidden';
	const e = $('dEditor'), m = feitos[0]?.nome;
	if (linkEditor && m) { e.href = editor(m); e.style.visibility = ''; } else { e.removeAttribute('href'); e.style.visibility = 'hidden'; }
	if (!$('dlg').open) $('dlg').showModal();
}
$('dlg').oncancel = e => { if ($('dFecha').disabled) e.preventDefault(); };
$('dFecha').onclick = () => $('dlg').close();
$('dInst').onclick = () => instala();

function resumo() {
	const novos = feitos.filter(f => !f.substituiu), trocados = feitos.filter(f => f.substituiu), l = a => a.map(f => `<b>${esc(f.nome)}</b>`).join(', ');
	return [novos.length && `<p>${l(novos)} ${novos.length > 1 ? 'são mapas' : 'é um mapa'} do jogo agora. A versão importada fica guardada como <b>Original</b>.</p>`,
		trocados.length && `<p>${l(trocados)} ${trocados.length > 1 ? 'foram trocados' : 'foi trocado'} pelo importado. O mapa que estava lá ficou guardado: editor de mapas → <b>Versões</b>.</p>`].filter(Boolean).join('');
}
async function importa(eInstala) {
	const q = P.mapas.filter(m => m.marcado);
	ocupado = 'Importando…'; rodape();
	try {
		const r = await post('api/importar/importar', { id: P.id, mapas: q.map(({ chave, nome, titulo, textura, modelo }) => ({ chave, nome, titulo, textura, modelo })) });
		feitos = r.mapas;
		for (const f of feitos) existem.add(f.nome);
		if (eInstala) await instala();
		else janela('Importado', `${resumo()}<p>Ainda não está no jogo: clique em <b>Instalar no jogo</b> quando quiser.</p>`, { instalar: true, linkEditor: true });
	} catch (e) { aviso(e.message); }
	ocupado = ''; marcas();
}
async function instala() {
	janela('Instalando no jogo…', `${resumo()}<p>Leva cerca de um minuto. Pode continuar jogando: nada muda até você reiniciar o servidor. Não feche esta janela.</p>`, { fechar: false });
	try { await post('api/importar/instalar', { mapas: feitos.map(f => f.nome) }); } catch (e) { return janela('Importado, mas não instalado', `${resumo()}<p>${esc(e.message)}</p>`, { instalar: true, linkEditor: true }); }
	janela('Importado e instalado', `${resumo()}<p><b>Para valer: Desligar e Ligar o servidor no launcher e abrir o jogo de novo.</b></p><p>Para entrar: procure no <b>Atlas</b> ou use <code>@warp ${esc(feitos[0].nome)}</code>. O mapa começa vazio, sem monstros nem portais.</p>`, { linkEditor: true });
}
/**
 * Abre no editor o mapa escolhido na lista, sem gravar nada no projeto nem no jogo (#1391).
 * Só chama window.open com o endereço pronto: na janela do launcher ele vai para o navegador do Windows, e um about:blank antes disso
 * faz o Windows procurar um programa para "about". Lá window.open devolve null mesmo quando deu certo.
 */
async function soVer() {
	const { chave, textura, modelo } = P.mapas[sel];
	let feito = '';
	ocupado = 'Abrindo no editor…'; rodape();
	try {
		const r = await post('api/importar/ver', { id: P.id, chave, textura, modelo });
		const url = new URL(`./?mod=${encodeURIComponent(`ver:${r.id}`)}&map=${r.map}`, location.href).href;
		if (window.open(url, '_blank') || window.pywebview) feito = `${r.map} aberto no editor, no navegador. Nada foi importado.`;
		else {   // o navegador bloqueou: um link clicado nunca é bloqueado
			feitos = [];
			janela('Pronto para ver', '<p>O navegador não deixou abrir a aba sozinho. Clique em <b>Abrir no editor de mapas</b>.</p><p>Nada foi importado nem instalado.</p>');
			$('dEditor').href = url; $('dEditor').style.visibility = '';
		}
	} catch (e) { aviso(e.message); }
	ocupado = ''; rodape();
	if (feito) $('msg').textContent = feito;
}
$('imp').onclick = () => importa(false);
$('ins').onclick = () => importa(true);
$('ver').onclick = soVer;

// ---- Meus mapas: o que está no jogo, remover e trazer de volta

const editor = map => `./?mod=${encodeURIComponent(`jogo:${map}`)}&map=${map}`;
const SITUACAO = { jogo: ['ok', 'No jogo'], reiniciar: ['warn', 'Falta Desligar e Ligar'], instalar: ['warn', 'Falta instalar'] };
let trabalho = false;
function aba(meus) {
	$('aMeus').setAttribute('aria-selected', meus); $('aImportar').setAttribute('aria-selected', !meus);
	$('vMeus').hidden = !meus; $('vImportar').hidden = meus;
	if (meus) lista();
}
$('aImportar').onclick = () => aba(false);
$('aMeus').onclick = () => aba(true);

function pergunta(titulo, html, sim) {
	$('pt').textContent = titulo; $('pp').innerHTML = html; $('pSim').textContent = sim;
	$('dlgP').showModal();
	$('pNao').focus({ preventScroll: true });
	return new Promise(ok => { const fim = v => { $('dlgP').close(); ok(v); }; $('pSim').onclick = () => fim(true); $('pNao').onclick = () => fim(false); $('dlgP').oncancel = () => ok(false); });
}
const figura = m => (m.imagem ? `<img src="${m.imagem}" alt="Minimapa de ${esc(m.map)}">` : '<div class="sem"></div>');
const data = em => em.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d).*/, '$3/$2/$1 $4:$5');
async function lista() {
	if (!$('mLista').children.length) $('mLista').innerHTML = $('rLista').innerHTML = '<div class="vazio">Lendo os mapas…</div>';
	let r;
	try { r = await post('api/importar/meus'); } catch (e) { return aviso(e.message); }
	$('mN').textContent = r.mapas.length;
	$('mLista').innerHTML = r.mapas.map(m => {
		const [c, t] = SITUACAO[m.situacao];
		return `<div class="l" data-map="${m.map}">${figura(m)}<div><b>${esc(m.titulo)}</b><small>${m.map}</small><small title="${esc(m.origem)}">${esc(m.origem) || '&nbsp;'}</small></div><div><span class="tag ${c}">${t}</span></div>
			<div class="acoes"><button class="btn" data-a="instalar" ${m.situacao === 'instalar' ? '' : 'disabled'}>Instalar</button><a class="btn" href="${editor(m.map)}" target="_blank">Abrir no editor</a><button class="btn sai" data-a="remover" ${m.fixo ? `disabled title="Não pode ser removido: ${esc(m.fixo)} este mapa."` : ''}>Remover do jogo</button></div></div>`;
	}).join('') || '<div class="vazio">Nenhum mapa ainda. Use a aba Importar.</div>';
	$('rLista').innerHTML = r.removidos.map(m => `<div class="l" data-id="${m.id}" data-map="${m.map}">${figura(m)}<div><b>${esc(m.titulo)}</b><small>${m.map}</small><small>${esc(m.origem) || '&nbsp;'}</small></div><div><small>removido em</small><small>${data(m.em)}</small></div>
		<div class="acoes"><button class="btn" data-a="trazer" ${m.ocupado ? `disabled title="Já existe um mapa chamado ${m.map} no jogo. Remova ele primeiro."` : ''}>Trazer de volta</button></div></div>`).join('') || '<div class="vazio">Nenhum mapa removido.</div>';
}
/** Faz uma ação demorada com a janela de progresso; `fim` devolve [título, html]. */
async function faz(titulo, fn, fim) {
	if (trabalho) return;
	trabalho = true; feitos = [];
	janela(titulo, '<p>Leva cerca de um minuto. Pode continuar jogando: nada muda até você reiniciar o servidor. Não feche esta janela.</p>', { fechar: false });
	try { const [t, h] = fim(await fn()); janela(t, h); } catch (e) { janela('Não deu certo', `<p>${esc(e.message)}</p>`); }
	trabalho = false;
	lista();
}
const VALER = '<p><b>Para valer: Desligar e Ligar o servidor no launcher e abrir o jogo de novo.</b></p>';
$('vMeus').onclick = async e => {
	const b = e.target.closest('button[data-a]'), l = b?.closest('.l');
	if (!b || trabalho) return;
	const map = l.dataset.map, nome = `<b>${esc(l.querySelector('b').textContent)}</b> (${map})`;
	if (b.dataset.a === 'instalar') return faz(`Instalando ${map}…`, () => post('api/importar/instalar', { mapas: [map] }), () => ['Instalado', `<p>${nome} está pronto.</p>${VALER}`]);
	if (b.dataset.a === 'remover') {
		if (!(await pergunta(`Remover ${map} do jogo?`, `<p>${nome} sai do jogo e do Atlas. Nada é apagado: ele fica em <b>Removidos</b>, com a Original e as Versões.</p><p>Não deixe personagem dentro do mapa. Até você reiniciar o servidor, ele ainda está lá: não entre nele de novo.</p>`, 'Remover'))) return;
		return faz(`Removendo ${map}…`, () => post('api/importar/remover', { map }), r => { existem.delete(map); return ['Removido', `<p>${nome} foi para <b>Removidos</b>.${r.oficial ? ' O mapa oficial do jogo volta no lugar.' : ''}</p>${VALER}<p>Até lá, não entre nele.</p>`]; });
	}
	faz(`Trazendo ${map} de volta…`, async () => { await post('api/importar/trazer', { id: l.dataset.id }); return post('api/importar/instalar', { mapas: [map] }); }, () => ['De volta', `<p>${nome} voltou, com a Original e as Versões.</p>${VALER}`]);
};

setInterval(() => get('api/context').catch(() => {}), 5 * 60000);   // o servidor sai sozinho sem uso: com a página aberta, não
desenha();
