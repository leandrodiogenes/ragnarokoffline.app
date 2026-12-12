const ITEMS = {
	501: { identifiedDisplayName: 'Red Potion', identifiedResourceName: 'red', type: 0 },
	7031: { identifiedDisplayName: 'Old Frying Pan', identifiedResourceName: 'pan', type: 3 },
	2501: { identifiedDisplayName: 'Muffler', identifiedResourceName: 'muf', type: 4 },
	4035: { identifiedDisplayName: 'Hydra Card', identifiedResourceName: 'card', type: 6 },
	11517: { identifiedDisplayName: 'Pickled Vegetables', identifiedResourceName: 'veg', type: 0 }
};
const DB = {
	INTERFACE_PATH: 'data/texture/ui/',
	getItemInfo: id => ITEMS[id] || { identifiedDisplayName: 'Unknown', identifiedResourceName: '' },
	getItemName(item) {
		const info = ITEMS[item.ITID] || { identifiedDisplayName: `#${item.ITID}` };
		const refine = item.RefiningLevel ? `+${item.RefiningLevel} ` : '';
		return refine + info.identifiedDisplayName + (item.type === 4 ? ' [1]' : '');
	},
	getMessage: (id, def) => def || `MSG ${id}`,
	parseItemLink(link) {
		const m = /(\d+)/.exec(link);
		if (!m) return null;
		const id = Number(m[1]);
		return { ITID: id, IsIdentified: 1, RefiningLevel: 0, type: ITEMS[id]?.type ?? 3, name: ITEMS[id]?.identifiedDisplayName || 'Item' };
	},
	createItemLink: item => `<ITEMLINK>${item.ITID}</ITEMLINK>`,
	getItemNameFromLink: link => DB.parseItemLink(link)?.name
};
export default DB;
