// O resto do que o Filtro de Loot importa: só o bastante para a aba Proteções abrir.
const nada = () => null;
export const itemName = x => `Item #${x?.ITID ?? x}`, mobName = id => `Monstro #${id}`, searchItems = () => [], mountHotkeyControl = () => ({ cancel() {} });
export default new Proxy({ currentMap: 'prontera.gat', onChange: () => nada, map: () => ({ state: 'ok', mobs: [] }), register: () => ({ key: nada, set() {}, label: () => '' }) }, { get: (o, k) => (k in o ? o[k] : nada) });
