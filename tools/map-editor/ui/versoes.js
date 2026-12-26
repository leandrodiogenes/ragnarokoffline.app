// Mapas do jogo na página do editor (#1053): salvar no próprio mapa, a janela de Versões e "Instalar no jogo".
// Só vale quando o servidor do editor roda com --nativos (E.context.nativos). Servidor: server/nativos.js.

import { get, post } from './host.js';

export const PREFIXO = 'jogo:';
export const ehDoJogo = mod => String(mod || '').startsWith(PREFIXO);
/** ver:<id> (#1391): mapa de um pacote aberto só para ver, pelo Importar mapa. Nada dele é salvo. */
export const ehSoVer = mod => String(mod || '').startsWith('ver:');
export const AVISO_VER = 'Este mapa está aberto só para ver: nada é salvo. Para ficar com ele, use Importar na página Importar mapa.';
let app = null;
const ready = async () => (app ||= await import('./app.js'));

function el(tag, props = {}, ...kids) {
	const n = Object.assign(document.createElement(tag), props);
	n.append(...kids);
	return n;
}
function abre(titulo, corpo, botoes = []) {
	const dlg = document.getElementById('dialog'), form = document.getElementById('dialog-form');
	const head = el('div', { className: 'dh' }, el('h2', { textContent: titulo }));
	const foot = el('div', { className: 'df' }, el('button', { type: 'button', className: 'btn', textContent: 'Fechar', onclick: () => dlg.close() }), ...botoes);
	form.replaceChildren(head, el('div', { className: 'db' }, corpo), foot);
	dlg.oncancel = null;
	if (!dlg.open) dlg.showModal();
	return dlg;
}

/** Os botões da barra, no modo mapas do jogo. Chamado uma vez, ao abrir a página. */
export function preparaBarra(E) {
	const teste = document.getElementById('btn-test'), salvar = document.getElementById('btn-save');
	teste.textContent = 'Instalar no jogo';
	teste.title = 'Salva o mapa e o põe no jogo (vale depois de Desligar e Ligar o servidor no launcher)';
	teste.onclick = () => janelaInstalar(E);
	salvar.title = 'Salva o mapa do jogo; a versão anterior fica guardada (Ctrl+S)';
	const v = el('button', { type: 'button', className: 'btn', id: 'btn-versoes', textContent: 'Versões', disabled: true, title: 'A original e as versões anteriores deste mapa', onclick: () => janelaVersoes(E) });
	salvar.before(v);
}

/** Antes de salvar: o projeto segue o nome do mapa; pergunta antes de mudar um mapa que não é o que foi aberto. false = desistiu. */
export async function antesDeSalvar(E, { remote = false, override = false } = {}) {
	const { ask } = await ready(), map = E.doc.name, mod = PREFIXO + map;
	if (E.mod !== mod || !E.project) { E.mod = mod; E.project = await get(`api/project?mod=${encodeURIComponent(mod)}`); }
	const src = E.doc.source || {}, abriu = src.kind === 'new' ? null : src.map;
	let texto = '';
	if (E.project.exists && abriu !== map) texto = `Já existe um mapa do jogo chamado ${map}. Salvar troca ele por este.`;
	else if (!E.project.exists && (E.tables.maps || []).some(m => m.map === map)) texto = `${map} é um mapa oficial do jogo. Salvar muda ele para todos. Para criar um mapa novo, cancele e troque o nome em Map → Name.`;
	if (!texto || override || E.jogoOk === map) return true;
	if (remote) throw new Error(`${texto} Passe override: true para confirmar.`);
	if (!(await ask({ title: 'Mudar este mapa?', text: `${texto} A versão de agora fica guardada como Original.`, ok: 'Salvar' }))) return false;
	E.jogoOk = map;
	return true;
}

/** O aviso depois de salvar. */
export function textoSalvo(map, r) {
	const extra = (r.extras || []).length ? ' NPCs, portais, monstros, céu e música ficaram guardados, mas ainda não entram no jogo por aqui.' : '';
	return `${map} salvo. ${r.copia ? 'A versão anterior ficou guardada em Versões.' : 'A Original está guardada em Versões.'}${extra} Use Instalar no jogo quando terminar.`;
}

const quando = ms => new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dataDoId = id => { const [, a, m, d, h, mi, s] = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(id) || []; return a ? `${d}/${m}/${a} ${h}:${mi}:${s}` : id; };

export async function janelaVersoes(E) {
	const { toast, ask, openMap } = await ready(), map = E.doc.name;
	const lista = el('div', { className: 'list', style: 'height:360px;overflow:auto' }, el('div', { className: 'li muted', textContent: 'Lendo as versões…' }));
	const corpo = el('div', {}, el('p', { className: 'muted', textContent: `Mapa ${map}. A Original fica guardada para sempre. As outras são as versões anteriores a cada Salvar (até 30).` }), lista);
	const dlg = abre(`Versões de ${map}`, corpo);
	let r;
	try { r = await post('api/jogo/versoes', { map }); } catch (e) { lista.replaceChildren(el('div', { className: 'li', textContent: e.message })); return; }
	if (!r.versoes.length) { lista.replaceChildren(el('div', { className: 'li muted', textContent: 'Ainda não há versões: este mapa nunca foi salvo por aqui.' })); return; }
	const igual = r.versoes.find(v => v.atual);
	const agora = el('div', { className: 'li', style: 'display:flex;align-items:center;gap:10px' }, el('b', { textContent: 'De agora' }),
		el('small', { textContent: [`salva em ${quando(r.em)}`, igual ? `igual à ${igual.original ? 'Original' : `de ${dataDoId(igual.id)}`}` : '', r.noJogo ? 'está no jogo' : r.instalado ? 'ainda não instalada no jogo' : ''].filter(Boolean).join(' · ') }));
	lista.replaceChildren(agora, ...r.versoes.map(v => {
		const marcas = [v.atual ? 'é a de agora' : '', v.noJogo ? 'está no jogo' : ''].filter(Boolean).join(' · ');
		const b = el('button', { type: 'button', className: 'btn small', textContent: 'Voltar para esta', disabled: v.atual, style: 'margin-left:auto' });
		b.onclick = async () => {
			dlg.close();
			const nome = v.original ? 'a Original' : `a versão de ${dataDoId(v.id)}`;
			if (!(await ask({ title: `Voltar para ${nome}?`, text: `O mapa ${map} passa a ser ${nome}. A versão salva de agora fica guardada.${E.dirty ? ' O que você mudou e ainda não salvou será perdido.' : ''}`, ok: 'Voltar' }))) return janelaVersoes(E);
			try {
				await post('api/jogo/voltar', { map, id: v.id });
				await openMap({ mod: PREFIXO + map, map, discard: true });
				toast(`${map} voltou para ${nome}. Use Instalar no jogo para valer.`);
			} catch (e) { toast(e.message, true, 8000); }
		};
		return el('div', { className: 'li', style: 'display:flex;align-items:center;gap:10px' },
			el('b', { textContent: v.original ? 'Original' : dataDoId(v.id) }),
			el('small', { textContent: [v.original ? `guardada em ${quando(v.em)}` : '', marcas].filter(Boolean).join(' · ') }), b);
	}));
}

export async function janelaInstalar(E) {
	const { toast, check, save, renderPanelTool } = await ready(), map = E.doc.name;
	const nota = el('p', { className: 'hint', style: 'min-height:3em', textContent: 'Leva cerca de um minuto. Pode continuar jogando: nada muda no jogo até você reiniciar o servidor.' });
	const go = el('button', { type: 'button', className: 'btn primary', textContent: 'Salvar e instalar' });
	go.onclick = async () => {
		go.disabled = true;
		try {
			nota.textContent = 'Conferindo o mapa…';
			const erros = (await check()).filter(i => i.level === 'error');
			if (erros.length) { document.getElementById('dialog').close(); renderPanelTool?.('check'); toast(`Corrija ${erros.length} problema(s) antes: ${erros[0].message}`, true, 10000); return; }
			if (E.dirty || !E.project?.exists) {
				if (!(await save({ silent: true }))) return;
				await janelaInstalarProgresso(map, toast);
				return;
			}
			await janelaInstalarProgresso(map, toast);
		} catch (e) { document.getElementById('dialog').close(); toast(e.message, true, 12000); }
	};
	abre('Instalar no jogo', el('div', {}, el('p', {}, 'Salva o mapa ', el('b', { textContent: map }), ' e o põe no jogo.'), nota), [go]);
}
async function janelaInstalarProgresso(map, toast) {
	const p = el('p', { textContent: `Instalando ${map}… Não feche esta página.` });
	abre('Instalar no jogo', p);
	const r = await post('api/jogo/instalar', { map });
	p.textContent = r.message;
	toast(r.message, false, 12000);
}
