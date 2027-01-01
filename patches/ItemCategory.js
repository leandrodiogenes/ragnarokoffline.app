/**
 * ItemCategory — as categorias das abas da Mochila e da Kafra, para filtrar qualquer lista de itens (#166).
 *
 *   import { CATEGORIES, categoryOf } from 'UI/Components/ItemCategory/ItemCategory.js';
 *   typeOf(item)       // número do tipo (4 armadura, 5 arma, 6 carta...), também de quem só tem o ID; undefined = não sabe
 *   categoryOf(item)   // 'usable' | 'cash' | 'armor' | 'weapon' | 'costume' | 'ammo' | 'card' | 'etc'
 *
 * Mesma regra do `getItemTab` da Kafra (StorageCommon.js) e do InventoryCommon (inventory_tabs.py):
 * Costume = slots visuais (location & 0x3c00) ou a flag `costume` do ItemInfo. Item só com o ID (regra,
 * catálogo) usa o tipo e a posição do ItemMeta.
 * Instalado por scripts/mochila/item_slot.py. Doc: ro-source/UI-PADROES.md.
 */
import DB from 'DB/DBManager.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';

export const CATEGORIES = [
	{ id: 'usable', label: 'Consumíveis' }, { id: 'cash', label: 'Cash' }, { id: 'armor', label: 'Armaduras' },
	{ id: 'weapon', label: 'Armas' }, { id: 'costume', label: 'Costume' }, { id: 'ammo', label: 'Munição' },
	{ id: 'card', label: 'Cartas' }, { id: 'etc', label: 'Outros' },
];
const BY_NAME = { Healing: 0, Usable: 2, Etc: 3, Armor: 4, Weapon: 5, Card: 6, Petegg: 7, Petarmor: 8, Ammo: 10, Delayconsume: 11, Shadowgear: 12, Cash: 18 };
const OF_TYPE = { 0: 'usable', 2: 'usable', 11: 'usable', 18: 'cash', 4: 'armor', 12: 'armor', 7: 'armor', 5: 'weapon', 8: 'weapon', 10: 'ammo', 6: 'card' };

export function typeOf(item) {
	const own = item && typeof item === 'object' ? item.type : undefined;
	return own !== undefined ? Number(own) : BY_NAME[ItemMeta.get(item)?.type];
}
export function categoryOf(item) {
	const it = item && typeof item === 'object' ? item : { ITID: Number(item) || 0 };
	const meta = it.type === undefined || it.location === undefined ? ItemMeta.get(it) : null;
	const type = it.type !== undefined ? Number(it.type) : BY_NAME[meta?.type];
	const location = it.location !== undefined ? Number(it.location) || 0 : ItemMeta.locationMask(it);
	if ((location & 0x3c00) || DB.getItemInfo(it.ITID)?.costume === true) return 'costume';
	return OF_TYPE[type] || 'etc';
}
export const labelOf = id => CATEGORIES.find(c => c.id === id)?.label || '';

const ItemCategory = { CATEGORIES, categoryOf, typeOf, labelOf };
export default ItemCategory;
