/**
 * UI/Components/BotWindow/UsarNaCacada.js — "Usar na caçada" (#1340): menu que põe um item de efeito (comida, poção de buff, velocidade, EXP)
 * na lista que o Auto Caça usa sozinho, para você e para cada membro do grupo, sem abrir a janela dele.
 *
 *   import UsarNaCacada from 'UI/Components/BotWindow/UsarNaCacada.js';
 *   UsarNaCacada.pode(id)                 o bot sabe usar este item?
 *   UsarNaCacada.abrir(id, x, y, janela)  abre o menu no ponto (px da tela). `janela`: onde sai o aviso do resultado; sem ela, no alto da tela.
 *   UsarNaCacada.botao(id, attr)          HTML do botão das janelas que produzem (Cozinha, Alquimia), sempre no mesmo lugar, desligado quando não serve
 *
 * Também entra no clique direito de qualquer item desses (registro do ItemMenu). Servidor: `@botui <id> usar <item> [<cid> 0|1]` (autocaca.cpp).
 * O que acabar na mochila volta da Kafra: "Repor da Kafra", na aba Consumíveis do Auto Caça. Instalado por scripts/mochila/bot.py, que também
 * gera o BotItens.js a partir da tabela do bot (autocaca_itens.hpp).
 */
import Mouse from 'Controls/MouseEventHandler.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { SLOT } from 'UI/Components/CozinhaWindow/CozinhaDados.js';
import { GRUPO } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import { CURES } from 'UI/Components/AlquimiaWindow/AlquimiaDados.js';
import BOT_ITENS from './BotItens.js';

const nome = id => itemName({ ITID: id, IsIdentified: 1 });
const bot = () => globalThis.__botWindow;
export const pode = id => !!SLOT[id] || CURES.has(Number(id)) || BOT_ITENS.has(Number(id));   // poção de cura da Alquimia vira a escolhida para HP e SP (#1347)

function avisar(janela, texto, tipo) {
	if (janela?.__active) UiTheme.winToast(janela, texto, tipo);
	else NotifyCenter.aviso({ icon: tipo === 'bad' ? '⚠' : '🏹', title: 'Usar na caçada', text: texto, cls: tipo === 'bad' ? '' : 'rank' });
}

async function pedir(linha) {
	const texto = String(await bot().pedir(`usar ${linha}`)), corte = texto.indexOf('|');
	if (texto.slice(0, corte) !== 'ok') throw Error(texto.slice(corte + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(texto.slice(corte + 1));
}

function mostrar(id, dados, x, y, janela) {
	const mudar = async quem => {
		let novo;
		try { for (const [cid, on] of quem) novo = await pedir(`${id} ${cid} ${on ? 1 : 0}`); } catch (e) { avisar(janela, e.message, 'bad'); return; }
		const usam = novo.g.filter(g => g[2]).map(g => g[1]);
		avisar(janela, usam.length ? `${nome(id)}: ${usam.join(', ')} ${usam.length > 1 ? 'usam' : 'usa'} na caçada.` : `${nome(id)}: ninguém usa na caçada.`, 'ok');
		bot().recarregar?.();
		mostrar(id, novo, x, y, janela);
	};
	const todos = dados.g.every(g => g[2]), repor = dados.g.some(g => g[4]);
	PopupMenu.open(x, y, [
		{ title: `${nome(id)} · ${Number(dados.kafra).toLocaleString('pt-BR')} na Kafra` },
		...dados.g.map(([cid, quem, on, n]) => ({ label: quem, checked: !!on, note: n ? `×${n} na mochila` : 'nenhum na mochila', hint: on ? 'Clique para o Auto Caça parar de usar' : CURES.has(Number(id)) ? 'Vira a poção escolhida para HP ou SP, no limite que já está no Auto Caça' : 'O Auto Caça usa sempre que o efeito estiver livre', action: () => mudar([[cid, !on]]) })),
		dados.g.length > 1 && '-',
		dados.g.length > 1 && { label: todos ? 'Tirar de todos' : 'Todos do grupo', icon: '👥', action: () => mudar(dados.g.filter(g => !!g[2] === todos).map(g => [g[0], !todos])) },
		'-',
		dados.g.length > 1 && GRUPO.has(dados.e) && { label: 'Um só usando já vale para todos no mapa', icon: 'ℹ', disabled: true, hint: 'Quem está com este espaço livre recebe o efeito junto' },
		!repor && { label: 'Repor da Kafra está desligado', icon: '⚠', disabled: true, hint: 'Ligue na aba Consumíveis do Auto Caça' },
		{ label: 'Abrir o Auto Caça', icon: '🏹', action: () => bot().open() },
	], { wide: true });
}

export async function abrir(id, x, y, janela = null) {
	if (!bot()?.pedir) return;
	try { mostrar(id, await pedir(String(id)), x, y, janela); } catch (e) { avisar(janela, e.message, 'bad'); }
}

export function botao(id, attr = 'data-act="hunt"') {
	const serve = pode(id);
	return `<button class="ui-btn sm usar-cacada" ${attr} ${serve ? '' : 'disabled'} title="${serve ? CURES.has(Number(id)) ? 'O Auto Caça bebe quando o HP ou o SP cair. Escolha quem do grupo.' : 'O Auto Caça usa sozinho quando o efeito estiver livre. Escolha quem do grupo.' : 'O Auto Caça não usa este item sozinho'}">Usar na caçada…</button>`;
}

// Pelo registro global, sem importar o ItemMenu: ele puxa Mochila e Kafra, e a carga em círculo quebraria o client inteiro.
(globalThis.__itemMenuExtras ??= []).push({ lugar: 'meio', ordem: 25, fn: (item, where) => {
	const id = Number(item?.ITID ?? item) || 0;
	if (!pode(id) || !bot()?.pedir || where === 'slot-inerte') return [];
	return [{ label: 'Usar na caçada…', icon: '🏹', hint: 'O Auto Caça usa sozinho quando o efeito estiver livre', action: () => abrir(id, Mouse.screen.x, Mouse.screen.y) }];
} });

const UsarNaCacada = { pode, abrir, botao };
globalThis.__usarNaCacada = UsarNaCacada;
export default UsarNaCacada;
