const cmds = {};
export default { add(n, d, fn) { cmds[n] = fn; }, processCommand(t) { window.__cmds = (window.__cmds || []).concat(t); const fn = cmds[t.split(' ')[0]]; fn && fn(); } };
