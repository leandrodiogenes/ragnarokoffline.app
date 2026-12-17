import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Preferences from 'Core/Preferences.js';
import Renderer from 'Renderer/Renderer.js';
import Entity from 'Renderer/Entity/Entity.js';
import SpriteRenderer from 'Renderer/SpriteRenderer.js';
import Camera from 'Renderer/Camera.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import DB from 'DB/DBManager.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { item as clientItem, itemIcon } from 'Plugins/Ragnarok/PluginWindows.mjs';
import html from './BountyWindow.html?raw';
import css from './BountyWindow.css?raw';

const BountyWindow = new GUIComponent('BountyWindow', css);
BountyWindow.render = () => html;
const MARKER = 50071;
// The HUD button is the Bounty Marker itself: its icon, the item name on hover
// (like an inventory slot) and its description on right click.
const iconCss = `:host{--ui-mod:#b8915a;right:195px;top:17px;width:48px;height:48px;z-index:60}
#BountyIcon{position:relative;width:48px;height:48px}
#BountyIcon button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}
#BountyIcon img{width:32px;height:32px;image-rendering:pixelated;pointer-events:none}
#BountyIcon small{position:absolute;right:0;bottom:0;min-width:22px;padding:1px 3px;border-radius:10px;background:var(--ui-ac);color:var(--ui-on-ac);font:bold 10px Arial;text-align:center;pointer-events:none}`;
const BountyIcon = new GUIComponent('BountyIcon', iconCss);
BountyIcon.render = () => '<div id="BountyIcon"><button class="ui-hudbtn"><img alt=""></button><small></small></div>';
BountyIcon.needFocus = false;
// The Bounty Marker borrows the Magnifier's art (item 611). The client keeps
// resource names in the GRF's own encoding, as its itemInfo loader decoded
// them, so a Korean name written here in Unicode points at no file. Copy the
// Magnifier's names once its table is loaded: the HUD button, the inventory
// and every tooltip then draw the right icon.
const MAGNIFIER = 611;
function markerArt() {
  const art = DB.getItemInfo(MAGNIFIER), item = DB.getItemInfo(MARKER);
  if (!art?.identifiedResourceName || item === art) return false;
  item.identifiedResourceName = art.identifiedResourceName;
  item.unidentifiedResourceName = art.unidentifiedResourceName || art.identifiedResourceName;
  return true;
}
// The button shows the item being hunted (its icon, its name on hover, its
// description on right click); with no hunt, the Bounty Marker itself.
let iconItem = 0;
function hudItem() { return active.mob && active.goal && active.item ? active.item : MARKER; }
function drawHudIcon() {
  const r = BountyIcon.getRoot();
  const img = r?.querySelector('img');
  if (!img) return;
  const id = hudItem();
  if (id === iconItem && img.getAttribute('src')) return;
  if (id === MARKER && !markerArt()) return;  // item table not loaded yet
  iconItem = id;
  img.removeAttribute('src');
  itemIcon(id).then(url => { if (url && iconItem === id) img.src = url; });
}
BountyIcon.init = function() {
  const button = this.getRoot().querySelector('button');
  button.addEventListener('mousedown', event => event.stopImmediatePropagation());
  button.addEventListener('click', () => BountyWindow.open());
  button.addEventListener('contextmenu', event => showItemInfo(hudItem(), event));
  ItemTooltip.attach(button, hudItem, { note: () => hudItem() === MARKER ? '' : `${name(active.mob)} ${active.progress}/${active.goal}` });
  drawHudIcon();
};
/** The game's own item description window, as an inventory right click opens it. */
function showItemInfo(id, event) {
  event?.preventDefault?.(); event?.stopImmediatePropagation?.();
  if (!DB.getItemInfo(id)) return;
  if (ItemInfo.uid === id && ItemInfo.__active) { ItemInfo.remove(); return; }
  ItemInfo.append();
  ItemInfo.uid = id;
  ItemInfo.setItem({ ITID: id, IsIdentified: 1, count: 1, type: id === MARKER ? 2 : (DB.getItemInfo(id).type ?? 3) });
}
// The icon is appended on every map load, while the map server is still
// busy with the warp: a request sent then can be dropped. Ask a little later,
// quietly, so a lost background request never puts an error in the window.
let iconTimer = null;
// Whether the player wants the window up. A teleport (Fly Wing, HuntCraft's
// warp "Random", any map change) runs UIManager.removeComponents(), which takes
// every window down; the icon is appended again once the map is ready, and
// brings the window back with it unless the player closed it themselves.
let keepOpen = false;
BountyIcon.onAppend = function() {
  drawHudIcon();
  if (keepOpen && !BountyWindow.__active) BountyWindow.append();
  clearTimeout(iconTimer);
  iconTimer = setTimeout(() => refresh({ quiet: true }), 2500);
};
BountyIcon.setProgress = function(progress, goal) {
  const label = this.getRoot()?.querySelector('small');
  if (label) label.textContent = goal ? `${progress}/${goal}` : '';
  drawHudIcon();
};
const position = Preferences.get('BountyWindow', { x: 210, y: 90 }, 1.0);
let ask = null;
let active = { mob: 0, item: 0, progress: 0, goal: 0, credits: 0, repeat: 0, bag: 0 };
let selected = 0;
let selectedName = '';
let sprite = new Entity();
let spriteVisible = false;
let searchTimer = null;
let sequence = 0;

function root() { return BountyWindow.getRoot(); }
/** Rodapé; com tom ('ok' | 'error' | 'warn'), resultado de ação: também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). */
function message(text, tone = '') { root().querySelector('.message').textContent = text || ''; UiTheme.winResult(BountyWindow, text, tone); }
function name(id) { return MonsterNameTable[id] || `Monstro #${id}`; }
function parseStatus(text) {
  const p = text.split('|');
  if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida.');
  active = { mob: +p[1] || 0, item: +p[2] || 0, progress: +p[3] || 0, goal: +p[4] || 0, credits: +p[5] || 0, repeat: +p[6] || 0, bag: +p[7] || 0 };
  drawActive();
}
function drawActive() {
  BountyIcon.setProgress(active.progress, active.goal);
  const box = root().querySelector('.active-body');
  box.replaceChildren();
  if (!active.mob || !active.goal) {
    box.textContent = `Nenhuma caçada ativa. Marcadores já usados: ${active.credits} · na mochila: ${active.bag}.`;
    root().querySelectorAll('.drop').forEach(button => { button.classList.remove('locked'); });
    return;
  }
  const info = clientItem(active.item);
  const row = document.createElement('div'); row.className = 'active-row';
  const icon = document.createElement('img'); icon.alt = '';
  itemIcon(active.item).then(url => { if (url && icon.isConnected) icon.src = url; });
  const label = document.createElement('span');
  label.textContent = `${name(active.mob)} → ${info?.name || `Item #${active.item}`} · ${active.progress}/${active.goal} abates`;
  ItemTooltip.attach(icon, active.item); icon.addEventListener('contextmenu', event => showItemInfo(active.item, event));
  row.append(icon, label);
  const bar = document.createElement('div'); bar.className = 'progress';
  const fill = document.createElement('i'); fill.style.width = `${Math.min(100, active.progress * 100 / active.goal)}%`;
  bar.append(fill);
  // Repetitions: each one costs a Bounty Marker when it starts (a used one
  // first, else one from the bag). 0 = stop after this hunt.
  const repeat = document.createElement('div'); repeat.className = 'repeat-row';
  const text = document.createElement('span');
  text.textContent = `Repetições restantes: ${active.repeat} · marcadores: ${active.credits} já usados + ${active.bag} na mochila`;
  const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.max = '999';
  input.value = String(active.repeat); input.className = 'repeat-edit';
  guardKeys(input);
  const apply = document.createElement('button'); apply.textContent = 'Alterar';
  apply.addEventListener('click', () => setRepeat(input.value));
  const cancel = document.createElement('button'); cancel.textContent = 'Cancelar caçada'; cancel.className = 'cancel';
  cancel.addEventListener('click', cancelBounty);
  repeat.append(text, input, apply, cancel);
  box.append(row, bar, repeat);
}
function guardKeys(el) {
  for (const type of ['keydown','keyup','keypress']) el.addEventListener(type, event => event.stopPropagation());
}
function repeatCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.min(999, Math.max(0, n)) : 0;
}
// Confirmation inside the window. Never window.confirm(): the browser's own
// dialog blocks the page, freezing the game loop and input until it closes (#389).
let confirmDone = null;
function confirmBox(title, text, warn, yes) {
  confirmDone?.(false);
  const box = root().querySelector('.bm-confirm');
  box.querySelector('h3').textContent = title;
  box.querySelector('.bm-confirm-text').textContent = text || '';
  const w = box.querySelector('.bm-confirm-warn'); w.textContent = warn || ''; w.hidden = !warn;
  box.querySelector('.bm-confirm-yes').textContent = yes;
  box.hidden = false;
  box.querySelector('.bm-confirm-no').focus();
  return new Promise(resolve => { confirmDone = answer => { confirmDone = null; box.hidden = true; resolve(answer); }; });
}
async function cancelBounty() {
  const what = `${name(active.mob)} → ${clientItem(active.item)?.name || `Item #${active.item}`}`;
  const pending = active.repeat ? ` As ${active.repeat} repetição(ões) pendentes também são canceladas (não gastaram marcador).` : '';
  if (!await confirmBox(`Cancelar a caçada (${active.progress}/${active.goal})?`, `${what}.`,
    `O progresso é perdido e o Bounty Marker desta caçada não é devolvido.${pending}`, 'Cancelar caçada')) return;
  try {
    parseStatus(await ask('bountyui', 'cancel', 5000));
    message('Caçada cancelada.', 'ok');
  } catch (error) { message(error.message, 'error'); }
}
async function setRepeat(value) {
  const n = repeatCount(value);
  try {
    parseStatus(await ask('bountyui', `repeat ${n}`, 5000));
    message(n ? `A caçada vai repetir mais ${n} vez(es).` : 'A caçada termina depois desta.', 'ok');
  } catch (error) { message(error.message, 'error'); }
}
let statusSeq = 0;
async function refresh({ quiet = false } = {}) {
  if (!ask) { if (!quiet) message('Servidor indisponível.'); return; }
  const token = ++statusSeq;
  let text;
  try { text = await ask('bountyui', 'status', 8000); }
  catch (error) {
    // Only the newest, user-visible request may report a failure; an older
    // or background one that timed out says nothing about the server now.
    if (!quiet && token === statusSeq) message('Sem resposta do servidor. Clique em Atualizar.');
    return;
  }
  try { parseStatus(text); if (token === statusSeq || !quiet) message(''); }
  catch (error) { message(error.message); }
}
function showMonsters(entries) {
  const list = root().querySelector('.monster-list'); list.replaceChildren();
  if (!entries.length) { list.textContent = 'Nenhum monstro encontrado.'; return; }
  for (const mob of entries) {
    const button = document.createElement('button'); button.className = 'monster' + (mob.id === selected ? ' selected' : '');
    button.dataset.id = String(mob.id);
    const label = document.createElement('span'); label.textContent = mob.name;
    const detail = document.createElement('small'); detail.textContent = `#${mob.id}${mob.level ? ` · Nv ${mob.level}` : ''}`;
    button.append(label, detail); button.addEventListener('click', () => selectMonster(mob)); list.append(button);
  }
}
function search() {
  const query = root().querySelector('.search').value.trim().toLowerCase();
  if (!query) return showMonsters([]);
  const entries = [];
  if (/^\d+$/.test(query)) entries.push({ id: +query, name: name(+query) });
  for (const [key, value] of Object.entries(MonsterNameTable)) {
    if (entries.length >= 60) break;
    if (String(value).toLowerCase().includes(query) && +key !== +query) entries.push({ id: +key, name: value });
  }
  showMonsters(entries);
}
async function mapMonsters() {
  message('Lendo monstros do mapa...');
  try {
    const response = await ask('bountyui', 'map', 7000);
    const p = response.split('|'); if (p[0] !== 'ok') throw Error(p[1] || 'Erro no mapa.');
    const entries = p.slice(2).join('|').split(';').filter(Boolean).map(line => {
      const [id, level, ...rest] = line.split(','); return { id: +id, level: +level, name: rest.join(',') };
    });
    root().querySelector('.search').value = '';
    showMonsters(entries); message(`${entries.length} tipos de monstro em ${p[1]}.`);
  } catch (error) { message(error.message, 'error'); }
}
function setSprite(id) {
  const canvas = root().querySelector('.sprite'); canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  sprite = new Entity(); sprite.set({ GID: `bounty_${id}`, objecttype: Entity.TYPE_MOB, job: id, action: 0, direction: 0, hideShadow: true });
  spriteVisible = true;
}
function renderSprite() {
  if (!spriteVisible || !BountyWindow.__active) return;
  const canvas = root().querySelector('.sprite'); const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // Like the Stylist preview: draw facing the window, not the map camera.
  const cameraDirection = Camera.direction;
  Camera.direction = 0;
  try {
    SpriteRenderer.bind2DContext(ctx, canvas.width / 2, canvas.height - 8);
    sprite.renderEntity(ctx);
  } finally { Camera.direction = cameraDirection; }
}
async function selectMonster(mob) {
  selected = mob.id; selectedName = mob.name; const token = ++sequence;
  root().querySelectorAll('.monster').forEach(el => el.classList.remove('selected'));
  root().querySelectorAll('.monster').forEach(el => { if (+el.dataset.id === mob.id) el.classList.add('selected'); });
  root().querySelector('.mob-label').textContent = `${mob.name} · #${mob.id}`;
  root().querySelector('.drop-list').textContent = 'Lendo drops...';
  setSprite(mob.id); message('');
  try {
    const p = (await ask('bountyui', `drops ${mob.id}`, 5000)).split('|');
    if (token !== sequence) return;
    if (p[0] !== 'ok') throw Error(p[1] || 'Monstro indisponível.');
    selectedName = p[2] || mob.name;
    root().querySelector('.mob-label').textContent = `${selectedName} · Nv ${p[3]} · #${mob.id}`;
    const list = root().querySelector('.drop-list'); list.replaceChildren();
    for (const line of (p[4] || '').split(';').filter(Boolean)) {
      const [id, rate, goal] = line.split(',').map(Number); const info = clientItem(id);
      const button = document.createElement('button'); button.className = 'drop' + (active.mob > 0 ? ' locked' : '');
      const icon = document.createElement('img'); icon.alt = '';
      itemIcon(id).then(url => { if (url && icon.isConnected) icon.src = url; });
      const label = document.createElement('span'); label.textContent = info?.name || `Item #${id}`;
      const detail = document.createElement('small'); detail.textContent = `${(rate / 100).toFixed(2)}% · ${goal} abates`;
      button.append(icon, label, detail); ItemTooltip.attach(button, id);
      button.addEventListener('contextmenu', event => showItemInfo(id, event));
      button.addEventListener('click', () => setBounty(mob.id, id, goal, label.textContent)); list.append(button);
    }
    if (!list.childElementCount) list.textContent = 'Este monstro não tem drops disponíveis.';
  } catch (error) { if (token === sequence) { root().querySelector('.drop-list').textContent = ''; message(error.message, 'error'); } }
}
async function setBounty(mob, item, goal, itemName) {
  if (active.mob && active.goal) { message('Conclua a caçada atual primeiro.', 'warn'); return; }
  const times = repeatCount(root().querySelector('.repeat-count').value);
  const extra = times ? `Repetir ${times} vez(es): mais ${times} Bounty Marker, um no início de cada repetição.` : '';
  if (!await confirmBox(`Usar um Bounty Marker para caçar ${selectedName}?`, `${itemName}: ${goal} abates.`, extra, 'Usar')) return;
  message('Registrando caçada...');
  try {
    parseStatus(await ask('bountyui', `set ${mob} ${item} ${times}`, 5000));
    root().querySelectorAll('.drop').forEach(button => { button.classList.add('locked'); });
    message('Caçada iniciada. O progresso será atualizado a cada abate.', 'ok');
  } catch (error) { message(error.message, 'error'); }
}

BountyWindow.setTransport = fn => { ask = fn; };
BountyWindow.serverEvent = function(text) {
  const p = String(text).split(' ');
  if (p[0] === 'open') { this.open(); return; }
  if (p[0] === 'progress') {
    // The server is the authority: take the hunt from the event itself, so the
    // BM badge counts even before the window has asked for the status.
    active.mob = +p[1]; active.item = +p[2]; active.progress = +p[3]; active.goal = +p[4]; drawActive();
  }
  if (p[0] === 'repeat') {
    active.mob = +p[1]; active.item = +p[2]; active.progress = 0; active.goal = +p[3]; active.repeat = +p[4];
    drawActive(); message(`Item recebido! Repetição iniciada (${active.repeat} restante(s)).`);
    refresh({ quiet: true });
    return;
  }
  if (p[0] === 'paid') { active.mob = 0; active.repeat = 0; active.item = 0; active.goal = 0; active.progress = 0; drawActive(); message('Item garantido recebido!'); }
};
BountyWindow.open = function() { keepOpen = true; if (!this.__active) this.append(); refresh(); };
BountyWindow.close = function() { keepOpen = false; ++sequence; this.remove(); };
BountyWindow.init = function() {
  this._host.style.left = `${position.x}px`; this._host.style.top = `${position.y}px`;
  const r = root(); this.draggable('.bar');
  r.querySelector('.close').addEventListener('click', () => this.close());
  r.querySelector('.search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 120); });
  r.querySelector('.map').addEventListener('click', mapMonsters);
  r.querySelector('.refresh').addEventListener('click', refresh);
  guardKeys(r.querySelector('.search')); guardKeys(r.querySelector('.repeat-count'));
  r.querySelector('.bm-confirm').addEventListener('mousedown', event => event.stopPropagation());
  r.querySelector('.bm-confirm-no').addEventListener('click', () => confirmDone?.(false));
  r.querySelector('.bm-confirm-yes').addEventListener('click', () => confirmDone?.(true));
  showMonsters([]);
};
BountyWindow.onAppend = function() { Renderer.render(renderSprite); };
BountyWindow.onKeyDown = function(event) {
  if (event.key === 'Escape') { if (confirmDone) confirmDone(false); else this.close(); return false; }
  return true;
};
BountyWindow.onRemove = function() {
  confirmDone?.(false);
  // On a teleport the window comes straight back (see keepOpen): keep the
  // chosen monster's sprite and any drop list still loading.
  Renderer.stop(renderSprite);
  if (!keepOpen) spriteVisible = false;
  position.x = this._host.offsetLeft; position.y = this._host.offsetTop;
};
export default UIManager.addComponent(BountyWindow);
export const bountyIcon = UIManager.addComponent(BountyIcon);
