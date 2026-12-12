import 'PATCHES/PopupMenu.js';
const COLORS = { 501: '#d33', 7031: '#996', 2501: '#55a', 4035: '#c9a33a', 11517: '#6a4' };
globalThis.__itemSlot = {
	img(item, cls) { const i = document.createElement('img'); i.className = cls; const c = document.createElement('canvas'); c.width = c.height = 18; const g = c.getContext('2d'); g.fillStyle = COLORS[item.ITID] || '#888'; g.beginPath(); g.arc(9, 9, 7, 0, 7); g.fill(); i.src = c.toDataURL(); return i; },
	showInfo(item) { window.__info = item; console.log('showInfo', item.ITID); }
};
let tip;
const tt = {
	show(item, x, y) { tip ||= Object.assign(document.body.appendChild(document.createElement('div')), { id: 'tip' }); tip.textContent = `Tooltip: item #${item.ITID}`; tip.style.cssText = `position:fixed;left:${x + 14}px;top:${y + 14}px;background:#14161a;border:1px solid #5a5a5a;color:#eee;padding:8px 10px;border-radius:6px;font:12px Arial;z-index:9999`; },
	move(x, y) { if (tip) { tip.style.left = x + 14 + 'px'; tip.style.top = y + 14 + 'px'; } },
	hide() { if (tip) tip.remove(); tip = null; },
	attach(el, item) { el.addEventListener('mouseenter', e => tt.show(typeof item === 'function' ? item() : item, e.clientX, e.clientY)); el.addEventListener('mousemove', e => tt.move(e.clientX, e.clientY)); el.addEventListener('mouseleave', tt.hide); }
};
globalThis.__itemTooltip = tt;
globalThis.__affixRarity = { affixesOf: it => (it.Options || []).filter(o => o && o.index > 0), tierOf: o => o.tier || 0, isPerfect: o => !!o.perfect };
document.documentElement.style.setProperty('--affix-t3', '#4ea3ff');
document.documentElement.style.setProperty('--affix-t4', '#c06bff');

import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import ChatBoxSettings from 'UI/Components/ChatBoxSettings/ChatBoxSettings.js';
window.ChatBox = ChatBox;
window.ChatBoxSettings = ChatBoxSettings;
ChatBox.onRequestTalk = (user, text, type) => {
	window.__sent = (window.__sent || []).concat([[user, text, type]]);
	if (user) ChatBox.addText(`[ To <span class="nickname-link" data-nickname="${user}">${user}</span> ] : ${ChatBox.messageToHTML(text)}`, ChatBox.TYPE.PRIVATE, ChatBox.FILTER.WHISPER, null, true);
	else ChatBox.addText(`Leandro : ${text}`, ChatBox.TYPE.PUBLIC | ChatBox.TYPE.SELF, type & ChatBox.TYPE.PARTY ? ChatBox.FILTER.PARTY : ChatBox.FILTER.PUBLIC_CHAT);
};
ChatBox.prepare();
ChatBox.append();
ChatBoxSettings.prepare();
ChatBoxSettings.append();

const T = ChatBox.TYPE, F = ChatBox.FILTER;
const say = (...a) => ChatBox.addText(...a);
window.feed = function feed() {
	say('Karadrion : Bom dia! alguém pra Glast Heim?', T.PUBLIC, F.PUBLIC_CHAT);
	say('Marada : vende o <ITEMLINK>2501</ITEMLINK>?', T.PUBLIC, F.PUBLIC_CHAT);
	say('Orafes : Card when? Leandro, vem pro grupo', T.PARTY, F.PARTY);
	say('Belasel : guild war hoje 21h', T.GUILD, F.GUILD);
	say('[ From <span class="nickname-link" data-nickname="Marada">Marada</span> ] : faço 200k no muffler', T.PRIVATE, F.WHISPER, null, true);
	for (let i = 0; i < 7; i++) say("Your actions are slow because you are carrying too much weight.", T.ERROR, F.PUBLIC_LOG);
	for (let i = 0; i < 6; i++) say('You got Pickled Vegetables (30).', T.BLUE, F.ITEM, null, false, { channel: 'loot', kind: 'pickup', item: { ITID: 11517, IsIdentified: 1, count: 30, type: 0 }, count: 30 });
	say('x', T.BLUE, F.ITEM, null, false, { channel: 'loot', kind: 'pickup', item: { ITID: 2501, IsIdentified: 1, RefiningLevel: 7, type: 4, Options: [{ index: 3, value: 5, tier: 3 }] }, count: 1 });
	say('x', T.BLUE, F.ITEM, null, false, { channel: 'loot', kind: 'pickup', item: { ITID: 4035, IsIdentified: 1, type: 6 }, count: 1 });
	say('You got 12450 zeny.', T.BLUE, F.ZENY);
	say('Experience gained from Quest, Base:15000', null, F.EXP, '#A442DC');
	say('Oridecon Arrow is taken off.', T.ERROR, F.EQUIP);
	say('Skill has failed.', T.ERROR, F.SKILL_FAIL);
	say('[Companions] Orafes, Belasel, Rinala are back on their feet and catching up with you.', T.PUBLIC | T.SELF, F.PUBLIC_CHAT);
	say('@@chat hunt Baphomet apareceu em prt_maze03 (101, 97)!', T.PUBLIC | T.SELF, F.PUBLIC_CHAT);
	say('[Halloween Town] TRICK! The pumpkins exploded.', T.PUBLIC | T.SELF, F.PUBLIC_CHAT);
	say('Server: Manutenção às 23h. Salve seu progresso!', T.ANNOUNCE, F.PUBLIC_CHAT, '#FFFF00');
	say('Leandro : obrigado galera', T.PUBLIC | T.SELF, F.PUBLIC_CHAT);
	say('Deal completed.', T.BLUE, F.MARKET);
};
window.feed();

// Simula o Core/Mobile.js: conta toques que chegariam ao mapa (listener na janela, fase de bolha).
window.__mapTouches = 0;
window.addEventListener('touchstart', () => { window.__mapTouches++; }, { passive: false });
