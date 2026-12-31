/**
 * UI/Components/DadosBasicos/DadosClasse.js — emblema de cada classe (#1768, #1770): `emblema(classe)` → 'icon_4_5.png' ou ''.
 *
 * Os desenhos são do pacote que o usuário mandou (careers.zip): icon_<linha>_<grau>.png, 100 × 100. São arte de terceiros e ficam fora do Git, em
 * client-assets/data/hud/classes/ (`tools/icones_classe.py` instala). Sem o arquivo, ou em classe sem desenho, vale o ícone do jogo.
 * Grau: 1 = primeira classe, 2 = segunda, 3 = transcendente, 4 = terceira, 5 = quarta. Bebê usa o da classe adulta.
 */
import JobId from 'DB/Jobs/JobConst.js';
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';

// linha: [grau, classes...]; grau que o pacote não tem usa o de baixo
const LINHAS = {
	1: { 0: 'NOVICE NOVICE_H NOVICE_B', 1: 'SWORDMAN SWORDMAN_H SWORDMAN_B', 2: 'KNIGHT KNIGHT2 KNIGHT_B KNIGHT2_B', 3: 'KNIGHT_H KNIGHT2_H', 4: 'RUNE_KNIGHT RUNE_KNIGHT_H RUNE_KNIGHT_B RUNE_KNIGHT2 RUNE_KNIGHT2_H RUNE_KNIGHT2_B', 5: 'DRAGON_KNIGHT DRAGON_KNIGHT2 DRAGON_KNIGHT_RIDING' },
	2: { 1: 'MAGICIAN MAGICIAN_H MAGICIAN_B', 2: 'WIZARD WIZARD_B', 3: 'WIZARD_H', 4: 'WARLOCK WARLOCK_H WARLOCK_B', 5: 'ARCH_MAGE ARCH_MAGE_RIDING' },
	3: { 1: 'THIEF THIEF_H THIEF_B', 2: 'ASSASSIN ASSASSIN_B', 3: 'ASSASSIN_H', 4: 'GUILLOTINE_CROSS GUILLOTINE_CROSS_H GUILLOTINE_CROSS_B', 5: 'SHADOW_CROSS SHADOW_CROSS_RIDING' },
	4: { 1: 'ARCHER ARCHER_H ARCHER_B', 2: 'HUNTER HUNTER_B', 3: 'HUNTER_H', 4: 'RANGER RANGER_H RANGER_B RANGER2 RANGER2_H RANGER2_B', 5: 'WINDHAWK WINDHAWK2 WINDHAWK_RIDING' },
	5: { 1: 'ACOLYTE ACOLYTE_H ACOLYTE_B', 2: 'PRIEST PRIEST_B', 3: 'PRIEST_H', 4: 'ARCHBISHOP ARCHBISHOP_H ARCHBISHOP_B', 5: 'CARDINAL CARDINAL_RIDING' },
	6: { 1: 'MERCHANT MERCHANT_H MERCHANT_B', 2: 'BLACKSMITH BLACKSMITH_B', 3: 'BLACKSMITH_H', 4: 'MECHANIC MECHANIC_H MECHANIC_B MECHANIC2 MECHANIC2_H MECHANIC2_B', 5: 'MEISTER MEISTER2 MEISTER_RIDING' },
	7: { 2: 'CRUSADER CRUSADER2 CRUSADER_B CRUSADER2_B', 3: 'CRUSADER_H CRUSADER2_H', 4: 'ROYAL_GUARD ROYAL_GUARD_H ROYAL_GUARD_B ROYAL_GUARD2 ROYAL_GUARD2_H ROYAL_GUARD2_B', 5: 'IMPERIAL_GUARD IMPERIAL_GUARD2 IMPERIAL_GUARD_RIDING' },
	8: { 2: 'BARD BARD_B', 3: 'BARD_H MINSTREL MINSTREL_H MINSTREL_B', 5: 'TROUBADOUR TROUBADOUR_RIDING' },
	9: { 2: 'ROGUE ROGUE_B', 3: 'ROGUE_H', 4: 'SHADOW_CHASER SHADOW_CHASER_H SHADOW_CHASER_B', 5: 'ABYSS_CHASER ABYSS_CHASER_RIDING' },
	10: { 2: 'DANCER DANCER_B', 3: 'DANCER_H WANDERER WANDERER_H WANDERER_B', 5: 'TROUVERE TROUVERE_RIDING' },
	11: { 2: 'SAGE SAGE_B', 3: 'SAGE_H SORCERER SORCERER_H SORCERER_B', 5: 'ELEMENTAL_MASTER ELEMENTAL_MASTER_RIDING' },
	12: { 2: 'MONK MONK_B', 3: 'MONK_H', 4: 'SURA SURA_H SURA_B', 5: 'INQUISITOR INQUISITOR_RIDING' },
	13: { 2: 'ALCHEMIST ALCHEMIST_B', 3: 'ALCHEMIST_H', 4: 'GENETIC GENETIC_H GENETIC_B', 5: 'BIOLO BIOLO_RIDING' },
	14: { 3: 'SUPERNOVICE SUPERNOVICE_B', 4: 'SUPERNOVICE2 SUPERNOVICE2_B', 5: 'HYPER_NOVICE HYPER_NOVICE_RIDING' },
	15: { 4: 'DO_SUMMONER DO_SUMMONER_B DO_CART_SUMMONER1', 5: 'SPIRIT_HANDLER SPIRIT_HANDLER_RIDING1' },
	16: { 3: 'NINJA NINJA_B', 4: 'KAGEROU OBORO KAGEROU_B OBORO_B', 5: 'SHINKIRO SHIRANUI SHINKIRO_RIDING SHIRANUI_RIDING' },
};
const DE = new Map();
for (const [linha, graus] of Object.entries(LINHAS)) for (const [grau, nomes] of Object.entries(graus)) for (const n of nomes.split(' ')) if (JobId[n] !== undefined) DE.set(JobId[n], `icon_${linha}_${grau}.png`);
export const emblema = job => DE.get(Number(job)) || '';
/**
 * Põe o emblema da classe num <img>: o nosso desenho e, sem ele, o ícone do jogo (que ganha a classe `px`: é de 25 px e se amplia sem borrar).
 * `nosso: false` = sempre o do jogo. Pode chamar de novo à vontade: só troca quando a classe muda, e resposta atrasada de outra classe não entra.
 */
export function mostraEmblema(img, job, { nosso = true } = {}) {
	const chave = `${job}/${nosso}`, vale = () => img.dataset.emblema === chave;
	if (!job || vale()) return;
	img.dataset.emblema = chave;
	const doJogo = () => { if (vale()) Client.loadFile(`${DB.INTERFACE_PATH}renewalparty/icon_jobs_${job}.bmp`, url => { if (!vale()) return; img.classList.add('px'); img.src = url; }); };
	const nome = nosso ? emblema(job) : '';
	if (!nome) { doJogo(); return; }
	const teste = new Image();
	teste.onload = () => { if (!vale()) return; img.classList.remove('px'); img.src = teste.src; };
	teste.onerror = doJogo;
	teste.src = `/data/hud/classes/${nome}`;
}
export default emblema;
