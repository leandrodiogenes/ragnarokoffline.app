/**
 * Cartões da barra do Grupo (#843), sem nada do jogo: o GrupoWidget.js e a prévia docs/grupo-personagens/preview.html usam
 * este mesmo arquivo (e o mesmo GrupoWidget.css), então a prévia nunca fica desatualizada.
 *
 * Estado do servidor (@grupoui estado g), um membro por linha:
 *   [cid, nome, job, nv, nvClasse, hp, hpMax, sp, spMax, mapa, _, caído, modo, faz, _, _, segue, zeny, slots, slotsMax, peso, pesoMax,
 *    lugar, missão, tempo de missão (s), pose no lounge, id da entidade no mapa, humor, ap, apMax]
 * lugar (#1551): 0 com você, 1 descansando, 2 em missão, 3 esperando (ficou onde estava quando você trocou para alguém longe).
 * O selo do lugar ocupa o espaço do botão de modo: ir descansar ou voltar não muda o tamanho nem a posição de nenhum cartão.
 */
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, Math.round((a / b) * 100))) : 0);
/** Números curtos (12,9 M · 38 k). */
export const curto = n => {
	n = Number(n) || 0;
	if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace('.', ',')} bi`;
	if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')} M`;
	if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace('.', ',')} k`;
	return String(n);
};
/** Modo do membro sem client (#789): o que ele faz quando você não o controla. */
export const MODOS = [['Seguir', 'Caça perto de quem ele segue e vem junto (Auto Caça com "seguir"). Em cidade só anda atrás.'],
	['Solo', 'Caça sozinho no mapa com a configuração de Auto Caça dele. Vem junto quando você troca de mapa.'],
	['Parado', 'Fica onde está. Vem junto quando você troca de mapa.']];

/** #1551: o selo de cada lugar: [desenho, texto, classe, dica]. */
export const LUGARES = [['', 'Com você', '', ''],
	['☾', 'Descansando', 'descanso', 'Descansando. Não vem junto quando você troca de mapa.\nClique: vir com você.'],
	['⚔', 'Missão', 'missao', 'Em missão, longe de você.\nClique: ver a missão.'],
	['⏸', 'Esperando', 'espera', 'Ficou onde estava quando você trocou para outro personagem, e se defende.\nVolta a acompanhar quando você voltar ou chamar.\nClique: vir com você.'],
	// #1763: o servidor manda 3 e a lista `o.fr`; o GrupoWidget troca por 4
	['⚔', 'Caçando', 'missao', 'Continua caçando onde você o deixou. Assuma qualquer um de lá para juntar o time de novo.\nClique: vir com você.']];
export const lugarDe = m => (m.falta ? 0 : m[22] || 0);
export const dura = s => { const m = Math.max(0, Math.floor((Number(s) || 0) / 60)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${m} min`; };
const selo = (cid, l) => { const [ic, tx, , dica] = LUGARES[l]; return `<button class="gw-modo lugar" data-lugar="${cid}" data-l="${l}" title="${esc(dica)}">${ic}<span class="tx"> ${tx}</span></button>`; };

/** Ordem da barra com subgrupos (#828): quem segue outro membro vem logo depois dele; a tecla continua a da ordem do grupo. */
export function ordemComSub(g) {
	const idx = new Map(g.map((m, i) => [m[0], i]));
	const segue = m => ((m[12] || 0) === 0 && m[16] && m[16] !== m[0] && idx.has(m[16]) ? m[16] : 0);   // inclui você (#835)
	const out = [], visto = new Set();
	const poe = (m, nivel) => {
		if (visto.has(m[0])) return;
		visto.add(m[0]);
		out.push([m, idx.get(m[0]), nivel]);
		for (const f of g) if (segue(f) === m[0]) poe(f, nivel + 1);
	};
	for (const m of g) if (!segue(m)) poe(m, 0);
	for (const m of g) poe(m, 0);   // quem sobrou (ciclo): no nível de cima
	return out;
}

/**
 * #1547: quem ainda falta entrar aparece desde o começo, no lugar dele e com o cartão do mesmo tamanho: a barra não cresce a cada
 * um que chega. `f` do servidor: [cid, nome, classe, nível, motivo, desistiu, novo, lugar]. Devolve uma lista nova.
 */
export function comFaltas(s) {
	const g = [...(s?.g || [])];
	for (const [cid, nome, job, base, motivo, desistiu, novo, lugar] of [...(s?.f || [])].sort((a, b) => a[7] - b[7])) {
		if (g.some(m => m[0] === cid)) continue;
		const m = [cid, nome, job, base, 0, 0, 0, 0, 0, '', 0, 0, 0, '', 0, 0, 0];
		m.falta = { motivo, desistiu: !!desistiu, novo: !!novo };
		g.splice(novo ? g.length : Math.min(lugar, g.length), 0, m);   // novo: no fim, na ordem em que foi pedido
	}
	return g;
}
/** O texto curto de quem falta. */
export const faltaTexto = f => (f.desistiu ? 'não voltou' : f.novo ? 'entrando…' : 'voltando…');
function cardFalta(m, ctx) {
	const [cid, name, job, blvl] = m, f = m.falta;
	const act = f.desistiu ? f.motivo || 'não conseguiu entrar' : faltaTexto(f);
	return `<div class="gw-m falta${f.desistiu ? ' parou' : ''}" data-falta="${cid}" title="${esc(name)}: ${esc(act)}">
		<div class="gw-l1"><span class="gw-nm"><b>${esc(name)}</b><span class="gw-cls">${esc(ctx.classe(job))}</span></span>
			${f.desistiu ? `<button class="gw-modo" data-retentar="${cid}" title="Tentar de novo">↻</button><button class="gw-modo" data-esquecer="${cid}" title="Tirar do grupo: ele não volta no próximo login">✕</button>`
				: `<span class="gw-modo">${faltaTexto(f)}</span>`}</div>
		<div class="gw-bars"><span class="gw-lb">HP</span><span class="gw-bar-hp" style="--v:0%"><i></i></span><span class="gw-num">–</span>
			<span class="gw-lb sp">SP</span><span class="gw-bar-sp" style="--v:0%"><i></i></span><span class="gw-num sp">–</span></div>
		<div class="gw-st"><span>Nv ${blvl}</span></div>
		<div class="gw-act">${esc(act)}</div>
	</div>`;
}

/**
 * Um cartão: nome e classe, modo (ou "Jogando"), tecla, HP e SP com o número à direita, nível,
 * zeny, mochila e peso, e o que ele faz. ctx = { me, g, classe(job), tecla(i) }.
 */
export function card(m, i, nivel, ctx) {
	if (m.falta) return cardFalta(m, ctx);
	const [cid, name, job, blvl, jlvl, hp, hpMax, sp, spMax, map, , dead, modo = 0, faz = ''] = m;
	const [zeny = 0, inv = 0, invMax = 0, peso = 0, pesoMax = 0] = m.slice(17, 22);
	const mine = cid === ctx.me, md = MODOS[modo] || MODOS[0];
	// quem ele segue (subgrupo); também você, se o personagem que você controla segue um membro (#835)
	const guia = modo === 0 && m[16] && m[16] !== cid ? ctx.g.find(x => x[0] === m[16]) : null;
	const k = ctx.tecla(i);
	const low = hpMax > 0 && hp / hpMax < 0.3;
	const pp = pct(peso, pesoMax), pc = pp >= 90 ? 'bad' : pp >= 70 ? 'warn' : '';
	const lug = lugarDe(m), longe = !mine && lug > 0, mi = lug === 2 ? ctx.missao?.(m[23]) : null;
	const cls = `gw-m${mine ? ' me' : ''}${dead ? ' dead' : ''}${nivel ? ' sub' : ''}${longe ? ` ${LUGARES[lug][2]}` : ''}`;
	const act = dead ? `caído${longe ? ` · ${esc(map)}` : ''}` : mi ? `${mine ? 'na missão' : esc(faz || 'a caminho')} · ${esc(mi)}` : longe ? `${lug === 1 ? 'descansando' : lug === 4 ? esc(faz || 'caçando') : 'esperando você'} · ${esc(map)}` : `${guia ? `↳ ${esc(guia[1])} · ` : ''}${mine ? '' : `${esc(faz || md[0].toLowerCase())} · `}${esc(map)}`;
	return `<div class="${cls}" data-cid="${cid}" title="${mine ? 'Você está com este personagem' : `Jogar com ${esc(name)}${k ? ` (${esc(k)})` : ''}\nClique direito: mais opções`}">
		<div class="gw-l1"><span class="gw-nm"><b>${esc(name)}</b><span class="gw-cls">${esc(ctx.classe(job))}</span></span>
			${mine ? '<span class="gw-joga" title="Você está com este personagem' + (m.visita ? ', fora do grupo' : ' (líder da party)') + '">Jogando</span>'
				: longe ? selo(cid, lug) : `<button class="gw-modo m${modo}" data-modo="${cid}" data-v="${modo}" title="${esc(md[1])}\nClique para mudar.">${md[0]}</button>`}
			<span class="gw-key${k ? '' : ' off'}" title="${k ? `Atalho: ${esc(k)}` : 'Sem atalho: defina em Esc → Atalhos de teclado (grupo Personagem)'}">${k ? esc(k) : m.visita ? '' : i + 1}</span></div>
		<div class="gw-bars"><span class="gw-lb">HP</span><span class="gw-bar-hp${low ? ' low' : ''}" style="--v:${pct(hp, hpMax)}%"><i></i></span><span class="gw-num${low ? ' low' : ''}" title="HP ${hp} / ${hpMax}">${curto(hp)} / ${curto(hpMax)}</span>
			<span class="gw-lb sp">SP</span><span class="gw-bar-sp" style="--v:${pct(sp, spMax)}%"><i></i></span><span class="gw-num sp" title="SP ${sp} / ${spMax}">${curto(sp)} / ${curto(spMax)}</span></div>
		<div class="gw-st"><span title="Nível de base / classe">Nv ${blvl}/${jlvl}</span><span class="z" title="Zeny: ${Number(zeny).toLocaleString('pt-BR')}">◎ ${curto(zeny)}</span>
			<span title="Mochila: slots usados / total">▣ ${inv}/${invMax}</span>
			<span class="gw-peso ${pc}" title="Peso: ${peso} / ${pesoMax} (70%: não regenera; 90%: não ataca)"><i style="--v:${pp}%"></i>${pp}%</span></div>
		<div class="gw-act">${act}</div>
	</div>`;
}

/**
 * A lista inteira: quem segue um membro fica com ele numa moldura ("Dearlord + 1 seguindo"), os cartões encostados e um elo
 * entre eles. Devolve o HTML da .gw-list.
 */
export function lista(ctx) {
	const ordem = ordemComSub(ctx.g);
	let html = '', bloco = [], soltos = [];
	// #843: quem não está num subgrupo fica numa moldura só de borda, com título ("Solo", "Você · Parado"...): todas as
	// molduras têm a mesma altura e, na horizontal, não sobra espaço vazio embaixo dos cartões soltos
	const rotulo = m => (lugarDe(m) && m[0] !== ctx.me ? LUGARES[lugarDe(m)][1] : m.falta ? faltaTexto(m.falta).replace(/^./, c => c.toUpperCase()) : m[0] === ctx.me ? 'Você' : m[12] === 1 ? 'Solo' : m[12] === 2 ? 'Parado' : 'Seguindo você');
	const fechaSoltos = () => {
		if (!soltos.length) return;
		const t = [...new Set(soltos.map(([m]) => rotulo(m)))].join(' · ');
		html += `<div class="gw-sg solto"><div class="gw-sg-t">${esc(t)}</div><div class="gw-sg-in">${soltos.map(([m, i]) => card(m, i, 0, ctx)).join('')}</div></div>`;
		soltos = [];
	};
	const fecha = () => {
		if (bloco.length > 1) {
			fechaSoltos();
			const nome = esc(bloco[0][0][1]), n = bloco.length - 1;   // o 1º do bloco é quem os outros seguem
			const eq = lugarDe(bloco[0][0]) === 2 && bloco.every(([m]) => lugarDe(m) === 2);   // #1585
			html += `<div class="gw-sg"><div class="gw-sg-t" title="${eq ? `Em missão: ${nome} é o capitão` : `Subgrupo: no Seguir, eles seguem ${nome}`}">${eq ? `⚔ Equipe de ${nome} + ${n}` : `🔗 ${nome} + ${n} seguindo`}</div>`
				+ `<div class="gw-sg-in">${bloco.map(([m, i, nivel]) => card(m, i, nivel, ctx)).join('')}</div></div>`;
		} else if (bloco.length) {
			soltos.push(bloco[0]);
		}
		bloco = [];
	};
	for (const [m, i, nivel] of ordem) {
		if (!nivel) fecha();
		bloco.push([m, i, nivel]);
	}
	fecha();
	fechaSoltos();
	return html;
}
