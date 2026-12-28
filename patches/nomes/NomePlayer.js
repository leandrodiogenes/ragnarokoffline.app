/**
 * Renderer/Entity/NomePlayer.js — nome dos players no mapa (#1611): quando aparece e o que mostra. Como o MobRank.js dos monstros, não importa
 * nada: o EntityDisplay e o EntityRender usam este módulo, e quem preenche é o NomesWindow (Esc → Nomes dos personagens).
 *
 * De onde vem cada parte:
 *   todo player   nível e classe (pacote de quem aparece na tela), nome, grupo (party), guilda e cargo ou clã, título e emblema (pedido do nome)
 *   só os seus    nível de classe, HP e SP, o que está fazendo e o humor no lounge (estado do Grupo, a cada poucos segundos)
 * Quem é do seu grupo (e não é quem você controla) sai em outra cor (`cor`).
 * Linha 1: nível, nome e classe. Linha 2: o resto. O nome desenhado só é refeito quando algo dele muda.
 */
export const PADRAO = { sempre: true, quem: 'todos', eu: true, nivel: true, nome: true, classe: true, job: false, party: false, guilda: false, titulo: false, emblema: false, vida: false, faz: false, humor: false, cor: 'verde' };
/** Cor de quem é do seu grupo. Monstro é rosado, NPC azulado e item amarelado: estas não se confundem com eles. */
export const CORES = { nao: '', verde: '#8dff9a', ciano: '#7df4ff', laranja: '#ffb35c', lilas: '#d3a6ff' };   // tema: desenhadas sobre o mapa, iguais nos dois temas
export const nomePlayer = {
	cfg: { ...PADRAO },
	versao: 0,            // sobe quando a configuração muda
	meus: new Map(),      // GID -> { nv, nj, hp, sp, faz, humor, grupo }: os personagens da conta que estão no mundo
	eu: () => null,       // a entidade que você controla
	classe: () => '',
	ask: null             // pede o nome ao servidor
};
const ePlayer = e => e && e.objecttype === e.constructor.TYPE_PC;
const SEP = ' - ';

/** O texto das duas linhas, a partir do que se sabe do player. Separado da entidade para a prévia da janela usar. */
export function texto(p, cfg = nomePlayer.cfg) {
	const nv = [cfg.nivel && p.nv ? String(p.nv) : '', cfg.job && p.nj ? String(p.nj) : ''].filter(Boolean).join('/');
	const um = [nv, cfg.nome ? p.nome : '', cfg.classe ? p.classe : ''].filter(Boolean).join(SEP);
	const dois = [cfg.titulo && p.titulo ? `[${p.titulo}]` : '', cfg.vida && p.hp >= 0 ? `HP ${p.hp}%  SP ${p.sp}%` : '', cfg.party && p.party ? `(${p.party})` : '',
		cfg.guilda && (p.guilda || p.cargo) ? (p.guilda && p.cargo ? `${p.guilda} [${p.cargo}]` : p.guilda || p.cargo) : '', cfg.faz && p.faz ? p.faz : '', cfg.humor && p.humor ? p.humor : ''].filter(Boolean).join(' · ');
	return um ? [um, dois] : [dois, ''];
}
function dados(e, d) {
	const m = nomePlayer.meus.get(e.GID), eu = e === nomePlayer.eu();
	return { nv: (eu ? e.clevel || m?.nv : m?.nv || e.clevel) || 0, nj: m?.nj || 0, nome: (d.fakename || d.name).split('#')[0], classe: nomePlayer.classe(e.job), titulo: d.title_name, party: d.party_name,
		guilda: d.guild_name, cargo: d.guild_rank, hp: m ? m.hp : -1, sp: m ? m.sp : -1, faz: m?.faz || '', humor: m?.humor || '' };
}
/** As linhas do nome deste player, ou null (não é player). */
export const linhasPlayer = (e, d) => (ePlayer(e) ? texto(dados(e, d)) : null);
/** Cor do nome deste player, ou '' (a de sempre). */
export const corPlayer = e => (ePlayer(e) && nomePlayer.meus.get(e.GID)?.grupo && e !== nomePlayer.eu() && CORES[nomePlayer.cfg.cor] || '');
export const semEmblema = e => ePlayer(e) && !nomePlayer.cfg.emblema;

/** Refaz o desenho se nível, classe, vida ou a configuração mudaram. Uma comparação de texto por player na tela, a cada quadro. */
function confere(e) {
	const { display: d } = e, m = nomePlayer.meus.get(e.GID);
	const chave = `${nomePlayer.versao}|${e.clevel}|${e.job}|${m ? m.chave : ''}|${corPlayer(e)}`;
	if (d._pcChave === chave) return;
	d._pcChave = chave;
	d.refresh(e);
}
/** O nome deve aparecer sem o mouse em cima? */
export function playerSempre(e) {
	if (!ePlayer(e)) return false;
	const { display: d } = e, cfg = nomePlayer.cfg;
	if (d.load === d.TYPE.COMPLETE) confere(e);   // também com o mouse em cima
	if (!cfg.sempre || !e.effectColor[3] || e.remove_tick) return false;
	const eu = e === nomePlayer.eu();
	if (eu ? !cfg.eu : cfg.quem === 'meus' && !nomePlayer.meus.has(e.GID)) return false;
	if (d.load === d.TYPE.NONE) nomePlayer.ask?.(e);
	return d.load === d.TYPE.COMPLETE;
}
