/**
 * NpcCabelo — cabelos e cores que existem de verdade para um personagem do editor. Cor de cabelo sem arquivo faz o desenho inteiro sumir.
 *   HAIR                                 // [[número, nome, amostra]]; de 9 em diante são nossas (scripts/cabelos-client.py: mude nos dois)
 *   styles(job)                          // quantos cabelos a classe tem (Doram tem os dela)
 *   await hairColors({ job, sex, head }) // Set dos números com arquivo; 0 = a cor do próprio desenho, sempre existe
 *   await clothColors({ job, sex })      // a maior cor de roupa da classe. A que ela não tem o client monta com a cor de cabelo do mesmo
 *                                        // número (Core/ClothPalette.js): por isso 9 a 17 são o preto, o vinho... daqui também na roupa.
 *                                        // Classe sem nenhuma cor própria (Novice) fica em 0; o Spirit Handler para na 7
 *   nameOf(n)                            // nome da cor
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';

export const HAIR = [[0, 'Original', '#d0605f'], [1, 'Loiro', '#eba171'], [2, 'Roxo', '#a38799'], [3, 'Castanho', '#a6705d'], [4, 'Verde', '#80a387'], [5, 'Cinza-azulado', '#817a91'],   // tema: dado
	[6, 'Branco', '#dccbc3'], [7, 'Castanho-acinzentado', '#835e5f'], [9, 'Preto', '#17171d'], [10, 'Grafite', '#4e525e'], [11, 'Castanho-escuro', '#43271b'], [12, 'Azul-marinho', '#20305e'],   // tema: dado
	[13, 'Azul', '#2f6edc'], [14, 'Rosa', '#dc5c96'], [15, 'Vinho', '#641626'], [16, 'Verde-escuro', '#1e4c2e'], [17, 'Laranja', '#e06a14']];   // tema: dado
const CLOTH = 17;
export const nameOf = n => HAIR.find(h => h[0] === n)?.[1] || '';
export const styles = job => (DB.isDoram(job) ? 10 : 45);

const files = new Map();   // caminho -> Promise<bool>
function exists(path) {
	if (!path) return Promise.resolve(false);
	if (!files.has(path)) files.set(path, new Promise(resolve => { try { Client.loadFile(path, data => resolve(!!data), () => resolve(false)); } catch { resolve(false); } }));
	return files.get(path);
}
export async function hairColors({ job, sex, head }) {
	const have = await Promise.all(HAIR.map(([n]) => (n ? exists(DB.getHeadPalPath(head || 1, n, job, sex)) : true)));
	return new Set(HAIR.filter((_, i) => have[i]).map(([n]) => n));
}
export async function clothColors({ job, sex }) {
	const have = await Promise.all(Array.from({ length: CLOTH }, (_, i) => exists(DB.getBodyPalPath(job, i + 1, sex)))), end = have.indexOf(false);
	return end < 0 ? CLOTH : end;
}
