const cmds = {};
const builtin = [
	{ name: 'sit', description: 'Sits down or stands up', aliases: [] },
	{ name: 'organize', description: 'Creates a party named <Party Name>', aliases: [] },
	{ name: 'savechat', description: 'Saves current chat tab to txt file.', aliases: ['sc'] }
];
export default {
	add(n, d, fn) { cmds[n] = fn; },
	list: () => builtin,
	processCommand(t) { window.__cmds = (window.__cmds || []).concat(t); const fn = cmds[t.split(' ')[0]]; fn && fn(); }
};
