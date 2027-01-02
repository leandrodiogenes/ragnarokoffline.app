// O que o ItemGuard pede do jogo: mochila, equipamento e personagem. A página troca o conteúdo por `BOLSA`.
import META from 'PATCHES/AffixMetadata.json';
export const BOLSA = new Map();
const Jogo = { getUI: () => ({ getWorn: () => null, addItem() {}, setItems() {} }), getItemByIndex: i => BOLSA.get(i) || null, GID: 150001, Entity: {}, decorate() {}, refreshFlags() { window.MARCAS = (window.MARCAS || 0) + 1; }, addFlag(id, o) { window.MARCA = o; } };
export const affixName = id => String(META[id]?.name || `Opção #${id}`).replace(/%d/g, 'N').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();
export default Jogo;
