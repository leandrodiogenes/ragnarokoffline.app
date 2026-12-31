/** Oficina de Afixos. O servidor valida cada instância e faz todas as mudanças. */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import DB from 'DB/DBManager.js';
import ItemInfo from 'UI/Components/ItemInfo/ItemInfo.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemMarks from 'UI/Components/ItemMarks/ItemMarks.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';   // #1282: carta equipada
import html from './AffixWorkshop.html?raw';
import css from './AffixWorkshop.css?raw';
import { META as metadata, isPerfect, tierOf, ceilingOf } from 'UI/Components/AffixRarity/AffixRarity.js';

const CMD = 'affixworkshopui';
const costKeys = ['moveall', 'moveone', 'remove', 'reroll', 'extract', 'apply', 'convert'];
const SCROLL_FIRST = 56001, SCROLL_LAST = 56005;
const labels = { moveone: 'Mover um afixo', moveall: 'Mover todos os afixos', remove: 'Remover afixo', reroll: 'Reroll', extract: 'Extrair para o banco', apply: 'Aplicar do banco', convert: 'Converter pergaminho' };
const tierNames = ['', 'Comum', 'Incomum', 'Raro', 'Épico'];
const window = new GUIComponent('AffixWorkshop', css);
window.render = () => html;
const icon = new GUIComponent('AffixWorkshopIcon', ':host{--ui-mod:#b89149;right:299px;top:17px;width:48px;height:48px}button{width:43px;height:43px;cursor:pointer;font:bold 24px Georgia,serif}');
icon.render = () => '<button class="ui-hudbtn" title="Oficina de Afixos"><svg viewBox="0 0 24 24" style="fill:var(--ui-gold)" aria-hidden="true"><path d="M12 2.5c1 6 3.500 8.500 9.500 9.500-6 1-8.500 3.500-9.500 9.500-1-6-3.500-8.500-9.500-9.500 6-1 8.500-3.500 9.500-9.500z"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;
const position = Preferences.get('AffixWorkshop', { x: 190, y: 110 }, 1.0);
const desired = Preferences.get('AffixWorkshopDesired', { ids: [] }, 1.0);
let ask = null, keepOpen = false, mode = 'moveone', pending = false, warpTimer = null;
let prices = { moveall: 100000, moveone: 60000, remove: 30000, reroll: 50000, extract: 100000, apply: 60000, convert: 0 };
let lockCosts = [0, 100000, 200000, 400000, 800000];
let isAdmin = false, adminSaving = false;
let targetIndex = -1, sourceIndex = -1, optionSlot = -1, replaceSlot = -1, extractMask = 0, lockMask = 0, bankChoice = '';
let scrollData = new Map(), serverFingerprints = new Map(), serverOptions = new Map(), bankData = new Map();
let signatureRequests = new Map(), signatureErrors = new Map(), signatureEpoch = 0;
let search = '', filter = 'all', message = '', messageError = false, modalAction = null;
let activeRole = 'source';
let bankSearch = '', bankExpanded = new Set(), bankCollapsedSearch = new Set();
let bankTier = '';   // filtro de raridade do banco (#295): '' = todas, '1'..'4' = só aquele tier, 'perfect' = só rolagens no teto

function root() { return window.getRoot(); }
function el(tag, className = '', content = '') { const node = document.createElement(tag); node.className = className; node.textContent = content; return node; }
function opts(item) {
  const verified = item && serverOptions.get(item.index);
  if (verified?.id === +item.ITID) return verified.options;
  if (item && scroll(item) && scrollData.has(item.index)) return scrollData.get(item.index);
  return Array.from({ length: 5 }, (_, i) => {
    const x = item?.Options?.[i + 1];
    return x?.index > 0 ? { id: +x.index, value: +x.value || 0, param: +x.param || 0 } : null;
  });
}
function count(item) { return opts(item).filter(Boolean).length; }
function optName(o) {
  if (!o) return 'Espaço vazio';
  const name = DB.getOptionName(o.id);
  return (name && name !== 'UNKNOWN RANDOM OPTION' ? name : `Afixo #${o.id}: %d`)
    .replace('%d', String(o.value)).replace('%%', '%');
}
function optionTypeName(id) {
  const template = DB.getOptionName(id);
  if (!template || template === 'UNKNOWN RANDOM OPTION') return `Afixo #${id}`;
  return template.replace(/\s*[+−-]?\s*%d\s*%?/g, ' ').replace(/\s+/g, ' ').trim();
}
function bankSearchText(value) {
  return String(value).toLocaleLowerCase('pt-BR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function bankOption(key) {
  const [id, value, param] = key.split('_').map(Number);
  return Number.isInteger(id) && id > 0 && Number.isInteger(value) && Number.isInteger(param) ? { id, value, param } : null;
}
// byValue: o afixo tem valor próprio (linha do item/banco) e pode ser perfeito (#292); cabeçalho de tipo não.
function rarity(o, byValue = true) {
  if (byValue && isPerfect(o)) return 'aw-perfect';
  const tier = metadata[o?.id]?.forge?.[0];
  return tier ? `aw-tier-${tier}` : '';
}
// Escala da Affix Forge (affix_drops.txt, value_mult 100): sorteio × (100 + 2×nível)% nos planos (kind 0)
// e × (100 + nível)% nos percentuais (kind 1), com divisão inteira, cap quando há e mínimo 1.
// MAX_MOB_LEVEL: maior nível nos mob_db do rAthena e dos mods em 2026-12-12 (#397).
const MAX_MOB_LEVEL = 283;
const FORGE_LEVELS = [1, 100, 200, MAX_MOB_LEVEL];
function forgeRange(low, high, kind, cap, lv) {
  const mult = kind === 0 ? 100 + lv * 2 : kind === 1 ? 100 + lv : 100;
  const roll = v => Math.max(1, cap > 0 ? Math.min(cap, Math.floor(v * mult / 100)) : Math.floor(v * mult / 100));
  return [roll(low), roll(high)];
}
function hideAffixTooltip() {
  const tip = root().querySelector('.aw-affix-tooltip');
  if (tip) tip.hidden = true;
}
function showAffixTooltip(anchor, o) {
  const data = metadata[o?.id];
  if (!data || !anchor.isConnected) return;
  const tip = root().querySelector('.aw-affix-tooltip');
  tip.replaceChildren(el('h4', rarity(o, false), optionTypeName(o.id)));
  if (data.forge) {
    const [tier, low, high, kind, cap] = data.forge;
    tip.append(el('b', '', 'Affix Forge'));
    tip.append(el('div', '', `Raridade no pool: ${tierNames[tier] || 'desconhecida'}`));
    if (low === 0 && high === 0) {
      tip.append(el('div', '', 'Efeito fixo (sem valor aleatório)'));
    } else {
      tip.append(el('div', '', `Faixa base: ${low}–${high}${kind === 0 ? ' × (1 + 2% por nível do monstro)' : kind === 1 ? ' × (1 + 1% por nível do monstro)' : ''}`));
      if (kind === 0 || kind === 1) {
        const grid = el('div', 'aw-tip-ranges');
        for (const lv of FORGE_LEVELS) {
          const [a, b] = forgeRange(low, high, kind, cap, lv);
          grid.append(el('span', '', `Nv ${lv}${lv === MAX_MOB_LEVEL ? ' (máx.)' : ''}: ${a}–${b}`));
        }
        tip.append(grid);
      }
      tip.append(el('div', '', cap ? `Cap da Forge: ${cap} (limite real)` : kind === 2 ? 'Não escala com o nível' : 'Sem cap: cresce com o nível do monstro'));
    }
  }
  const chests = Array.from({ length: 6 }, (_, i) => ({ tier: i + 1, range: data[`T${i + 1}`] })).filter(x => x.range);
  if (chests.length) {
    tip.append(el('b', '', 'Caixas ARPG'));
    const grid = el('div', 'aw-tip-ranges');
    for (const x of chests) grid.append(el('span', '', x.range[0] === 0 && x.range[1] === 0 ? `T${x.tier}: efeito fixo` : `T${x.tier}: ${x.range[0]}–${x.range[1]}`));
    tip.append(grid);
  }
  const ceil = ceilingOf(o);
  if (ceil) {
    tip.append(el('b', '', 'Perfeito'));
    tip.append(el('div', '', `A partir de ${ceil} (${chests.length ? 'topo das Caixas ARPG' : 'teto da Forge'}).`));
    const top = data.forge && (data.forge[3] === 0 || data.forge[3] === 1) ? forgeRange(data.forge[1], data.forge[2], data.forge[3], data.forge[4], MAX_MOB_LEVEL)[1] : 0;
    if (top > ceil) tip.append(el('div', 'aw-tip-note', `A Forge passa disso em monstros de nível alto: até ${top}.`));
    if (Number(o.value) > ceil) tip.append(el('div', 'aw-tip-note', `Este valor (${o.value}) está acima do topo das caixas: só a Forge chega aqui.`));
  }
  tip.append(el('small', '', 'A origem da rolagem deste item não é registrada.'));
  tip.hidden = false;
  const bounds = root().querySelector('#AffixWorkshop').getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const width = tip.offsetWidth, height = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(rect.left - bounds.left, bounds.width - width - 8))}px`;
  tip.style.top = `${Math.max(8, Math.min(rect.bottom - bounds.top + 5, bounds.height - height - 8))}px`;
}
function affixInfoButton(o) {
  if (!metadata[o?.id]) return null;
  const button = el('button', 'aw-affix-info', '?');
  button.type = 'button';
  button.setAttribute('aria-label', `Ver faixas e raridade de ${optionTypeName(o.id)}`);
  button.addEventListener('mouseenter', () => showAffixTooltip(button, o));
  button.addEventListener('focus', () => showAffixTooltip(button, o));
  button.addEventListener('mouseleave', hideAffixTooltip);
  button.addEventListener('blur', hideAffixTooltip);
  button.addEventListener('click', event => { event.stopPropagation(); showAffixTooltip(button, o); });
  return button;
}
function name(item) {
  if (!item) return 'Nenhum item';
  try { return DB.getItemName(item) || `Item #${item.ITID}`; }
  catch { return `Item #${item.ITID}`; }
}
function fp(item) {
  if (!item || signatureRequests.has(item.index)) return null;
  const record = serverFingerprints.get(item?.index);
  return record?.id === +item.ITID ? record.fingerprint : null;
}
function signatureHelp(items) {
  const missing = items.filter(item => item && fp(item) === null);
  if (!missing.length) return '';
  return missing.map(item => signatureErrors.get(item.index)
    || (signatureRequests.has(item.index) ? `Conferindo ${name(item)} com o servidor…` : `Assinatura de ${name(item)} indisponível. Atualize a lista.`)).join(' ');
}
function requestSignature(item) {
  if (!ask || !item) return;
  const slot = item.index, id = +item.ITID, epoch = signatureEpoch;
  if (signatureRequests.has(slot)) return signatureRequests.get(slot);
  serverFingerprints.delete(slot);
  serverOptions.delete(slot);
  signatureErrors.delete(slot);
  let task;
  task = (async () => {
    try {
      const parts = String(await ask(CMD, `signature ${slot}`, 8000)).split('|');
      if (parts[0] !== 'ok') throw Error(parts.slice(1).join('|') || 'O servidor não respondeu à consulta.');
      const [replySlot, replyId, fingerprint, data, baseLevel] = (parts[1] || '').split(':');
      if (+replySlot !== slot || +replyId !== id) throw Error('O item mudou de espaço no inventário. Atualize a lista.');
      if (!Number.isInteger(+fingerprint) || +fingerprint < 0) throw Error('Assinatura inválida do servidor.');
      const options = (data || '').split('/').map(token => {
        const [oid, value, param] = token.split(',').map(Number);
        if (![oid, value, param].every(Number.isInteger)) throw Error('Afixos incompletos na resposta do servidor.');
        return oid > 0 ? { id: oid, value, param } : null;
      });
      if (options.length !== 5) throw Error('Afixos incompletos na resposta do servidor.');
      if (!Number.isInteger(+baseLevel) || +baseLevel < 0) throw Error('Nível do equipamento ausente na resposta do servidor.');
      if (epoch !== signatureEpoch || +get(slot)?.ITID !== id) return;
      serverFingerprints.set(slot, { id, fingerprint: +fingerprint });
      serverOptions.set(slot, { id, options, baseLevel: +baseLevel });
    } catch (error) {
      if (epoch === signatureEpoch) signatureErrors.set(slot, `Não foi possível conferir ${name(item)}: ${error.message}`);
    } finally {
      if (signatureRequests.get(slot) === task) signatureRequests.delete(slot);
      if (epoch === signatureEpoch) draw();
    }
  })();
  signatureRequests.set(slot, task);
  return task;
}
function inventory() { return (Inventory.list || []).filter(Boolean); }
let inventoryHookedUI = null, inventoryTimer = null;
const changedInventorySlots = new Set();
function onInventoryChanged() {
  clearTimeout(inventoryTimer);
  inventoryTimer = setTimeout(() => {
    if (!window.__active) { changedInventorySlots.clear(); return; }
    const sourceChanged = changedInventorySlots.has(sourceIndex);
    const targetChanged = changedInventorySlots.has(targetIndex);
    for (const slot of changedInventorySlots) {
      scrollData.delete(slot);
      serverFingerprints.delete(slot);
      serverOptions.delete(slot);
      signatureErrors.delete(slot);
    }
    changedInventorySlots.clear();
    ++signatureEpoch;
    signatureRequests = new Map();
    if (sourceChanged) { optionSlot = -1; extractMask = 0; }
    if (targetChanged) { replaceSlot = -1; lockMask = keptLocks?.index === targetIndex ? keptLocks.mask : 0; if (mode === 'remove') optionSlot = -1; }
    const source = get(sourceIndex), target = get(targetIndex);
    if (sourceIndex >= 0 && !(mode === 'convert' ? source && scroll(source) : source && gear(source))) sourceIndex = -1;
    if (targetIndex >= 0 && !(target && gear(target))) targetIndex = -1;
    draw();
    for (const item of [get(sourceIndex), get(targetIndex)]) if (item && fp(item) === null) requestSignature(item);
    if (mode === 'convert') refresh(true);
  }, 150);
}
function hookInventory() {
  const ui = Inventory.getUI?.();
  if (!ui || inventoryHookedUI === ui) return;
  for (const key of ['addItem', 'removeItem', 'updateItem', 'setItems', 'updatePlaceETCTab']) {
    const original = ui[key];
    if (typeof original !== 'function') continue;
    ui[key] = function (...args) {
      const result = original.apply(this, args);
      if (key === 'setItems') for (const item of args[0] || []) changedInventorySlots.add(item.index);
      else changedInventorySlots.add(key === 'addItem' ? args[0]?.index : args[0]);
      onInventoryChanged();
      return result;
    };
  }
  inventoryHookedUI = ui;
}
function gear(item) { return [4, 5, 12].includes(+item.type) && item.IsIdentified && !item.IsEquipped; }
/** Costume (0x3c00) ou shadow (tipo 12): nunca tem afixo (DEC-65). O servidor recusa também. */
function noAffix(item) { return +item?.type === 12 || !!((Number(item?.location) || 0) & 0x3f3c00); }
const NO_AFFIX = 'Costumes e equipamentos shadow não podem ter afixo.';
/** Operações que põem afixo no item escolhido para este papel. Tirar e extrair continuam liberados. */
const receives = role => mode === 'reroll' || mode === 'apply' || ((mode === 'moveone' || mode === 'moveall') && role === 'target');
function scroll(item) { return item.ITID >= SCROLL_FIRST && item.ITID <= SCROLL_LAST; }
function get(index) { return inventory().find(item => item.index === index) || null; }
function wanted(item) { return opts(item).filter(o => o && desired.ids.includes(o.id)).length; }
function itemPreview(item, label, danger = false, role = '') {
  const box = el(role ? 'button' : 'div', `aw-picked${danger && item ? ' danger' : ''}${role && activeRole === role ? ' active' : ''}`);
  if (role) {
    box.dataset.role = role;
    box.type = 'button';
    box.title = `Escolher ${label.toLocaleLowerCase('pt-BR')} na lista`;
    box.addEventListener('click', () => { activeRole = role; draw(); });
  }
  box.append(el('b', '', label), el('span', '', item ? name(item) : `Clique aqui e escolha ${label.toLocaleLowerCase('pt-BR')} na lista`));
  if (item) {
    box.append(el('small', '', `${count(item)}/5 afixos${danger ? scroll(item) ? ' • será consumido' : ' • será destruído' : ''}`));
    ItemTooltip.attach(box, () => get(item.index));
  }
  return box;
}
/** Rodapé + aviso no alto da janela (#782): `true`/'bad' = falhou, 'ok' = deu certo, 'warn'; sem tipo fica só no rodapé. */
function setMessage(text, tone = false) {
  message = text; messageError = tone === true || tone === 'bad'; drawMessage();
  UiTheme.winResult(window, text, tone === true ? 'bad' : tone);   // UI-PADROES: "Aviso de resultado na janela"
}
function drawMessage() {
  const box = root().querySelector('.aw-message');
  if (!box) return;
  box.textContent = message;
  box.classList.toggle('error', messageError);
}
// Depois de uma operação o servidor altera o próprio equipamento (mesmo espaço na mochila):
// o destino continua escolhido. No sorteio as travas ficam junto; sem elas, repetir o
// sorteio apagaria os afixos que estavam travados.
let keptLocks = null;
function resetSelection() { targetIndex = -1; sourceIndex = -1; optionSlot = -1; replaceSlot = -1; extractMask = 0; lockMask = 0; bankChoice = ''; activeRole = 'source'; }
function toggleWish(id) {
  desired.ids = desired.ids.includes(id) ? desired.ids.filter(x => x !== id) : [...desired.ids, id];
  desired.save?.(); draw();
}
function wishButton(o) {
  const marked = desired.ids.includes(o.id);
  const button = el('button', `aw-wish${marked ? ' on' : ''}`, marked ? '★' : '☆');
  button.type = 'button'; button.title = marked ? 'Remover este tipo de afixo dos favoritos' : 'Marcar este tipo de afixo como favorito';
  button.setAttribute('aria-label', button.title); button.setAttribute('aria-pressed', String(marked));
  button.addEventListener('click', event => { event.stopPropagation(); toggleWish(o.id); });
  return button;
}
/**
 * Por que o item não pode entrar na Oficina (ela destrói ou altera o item):
 * favorito (aba Favoritos), travado (Alt+clique na mochila, ItemMarks) ou de
 * aluguel. O servidor também recusa favorito/aluguel (S_Find); a trava só
 * existe no client, então esta checagem é a única barreira para ela.
 */
function protectedReason(item) {
  if (!item || scroll(item)) return '';
  if (item.PlaceETCTab) return 'favorito';
  try { if (ItemMarks.isLocked(item)) return 'travado'; } catch (e) { /* sem marcas */ }
  if (item.HireExpireDate || item.ExpireDate || item.ExpireTime) return 'de aluguel';
  return '';
}
/** #1282: extrair, ou ser a origem de um Mover, destrói a peça: com carta equipada, não. Alterar os afixos dela continua liberado. */
const consumes = role => mode === 'extract' || ((mode === 'moveone' || mode === 'moveall') && role === 'source');
function protectedHelp(item) {
  const why = protectedReason(item);
  if (!why) return '';
  return why === 'travado' ? `${name(item)} está travado. Alt+clique nele no inventário para destravar e usar aqui.`
    : why === 'favorito' ? `${name(item)} está nos favoritos. Retire dos favoritos no inventário para usar aqui.`
    : `${name(item)} é de aluguel e fica protegido.`;
}
function selectItem(item, chosenRole = activeRole) {
  if (receives(chosenRole) && noAffix(item)) {
    setMessage(NO_AFFIX, true);
    return;
  }
  if (protectedReason(item)) {
    setMessage(protectedHelp(item), true);
    return;
  }
  if (consumes(chosenRole) && ItemGuard.cardLock(item)) { setMessage(ItemGuard.cardLock(item), true); return; }
  if (mode === 'extract') { sourceIndex = item.index; extractMask = 0; }   // começa sem nada marcado
  else if (mode === 'convert') { sourceIndex = item.index; }
  else if (mode === 'apply') { targetIndex = item.index; }
  else if (mode === 'moveone' || mode === 'moveall') {
    if (chosenRole === 'target') {
      if (sourceIndex === item.index) sourceIndex = targetIndex;
      targetIndex = item.index;
    } else {
      if (targetIndex === item.index) targetIndex = sourceIndex;
      sourceIndex = item.index;
    }
    activeRole = chosenRole;
  } else targetIndex = item.index;
  optionSlot = -1; replaceSlot = -1; lockMask = 0;
  requestSignature(item);
  draw();
}
function draggedInventoryItem(event) {
  let data = globalThis._OBJ_DRAG_;
  if (!data && event?.dataTransfer) {
    try { data = JSON.parse(event.dataTransfer.getData('Text')); } catch (_e) { return null; }
  }
  if (data?.type !== 'item' || data.from !== 'Inventory') return null;
  const index = Number(data.data?.index);
  const id = Number(data.data?.ITID);
  const item = Number.isInteger(index) ? get(index) : null;
  return item && item.ITID === id ? item : null;
}
function droppedRole(event) {
  if (mode !== 'moveone' && mode !== 'moveall') return activeRole;
  const role = event.target.closest?.('.aw-picked[data-role]')?.dataset.role;
  return role === 'source' || role === 'target' ? role : activeRole;
}
function initInventoryDrop() {
  const box = root().querySelector('#AffixWorkshop');
  const clearDrop = () => box.classList.remove('aw-drop-over');
  box.addEventListener('dragover', event => {
    if (!draggedInventoryItem(event) || modalAction || !root().querySelector('.aw-bank-back').hidden || !root().querySelector('.aw-admin-back').hidden || !root().querySelector('.aw-help-back').hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    event.dataTransfer.dropEffect = 'copy';
    box.classList.add('aw-drop-over');
  });
  box.addEventListener('dragleave', event => { if (!box.contains(event.relatedTarget)) clearDrop(); });
  box.addEventListener('drop', event => {
    clearDrop();
    const item = draggedInventoryItem(event);
    if (!item || modalAction || !root().querySelector('.aw-bank-back').hidden || !root().querySelector('.aw-admin-back').hidden || !root().querySelector('.aw-help-back').hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (mode === 'convert') { setMessage('A aba Converter aceita pergaminhos; escolha outra operação para usar equipamentos.', true); return; }
    const state = window.affixState(item);
    if (!state) { setMessage('Solte um equipamento do inventário.', true); return; }
    if (state.blocked) { setMessage(protectedHelp(item) || `Não é possível usar ${name(item)}: ${state.blocked}.`, true); return; }
    if (['extract', 'remove', 'reroll'].includes(mode) && !state.affixes) { setMessage('Esta operação exige um equipamento com afixos.', true); return; }
    if (['extract', 'apply'].includes(mode) && item.ITID === 55100) { setMessage('Este equipamento não pode ser usado nesta operação.', true); return; }
    const role = droppedRole(event);
    selectItem(item, role);
    if (mode === 'moveone' || mode === 'moveall') {
      if (role === 'source' && targetIndex < 0) activeRole = 'target';
      else if (role === 'target' && sourceIndex < 0) activeRole = 'source';
      draw();
    }
  });
  document.addEventListener('dragend', clearDrop, true);
}
function visibleItems() {
  const q = search.trim().toLocaleLowerCase('pt-BR');
  let items = inventory().filter(item => mode === 'convert' ? scroll(item) : gear(item));
  if (receives(activeRole)) items = items.filter(item => !noAffix(item));
  if (mode === 'extract' || mode === 'apply') items = items.filter(item => item.ITID !== 55100);
  if (mode === 'extract' || mode === 'remove' || mode === 'reroll') items = items.filter(item => count(item));
  if (filter === 'affixed') items = items.filter(item => count(item));
  if (filter === 'four') items = items.filter(item => count(item) >= 4);
  if (filter === 'wishlist') items = items.filter(item => wanted(item));
  if (filter === 'bankgain' && bankReady) items = items.filter(item => bankTally(item).gain);
  if (q) items = items.filter(item => name(item).toLocaleLowerCase('pt-BR').includes(q) || opts(item).some(o => o && optName(o).toLocaleLowerCase('pt-BR').includes(q)));
  return items.sort((a, b) => wanted(b) - wanted(a) || count(b) - count(a) || name(a).localeCompare(name(b)));
}
function drawList() {
  const box = root().querySelector('.aw-list'); box.replaceChildren();
  const items = visibleItems();
  root().querySelector('.aw-count').textContent = `${items.length} exibidos`;
  for (const item of items) {
    const row = el('div', 'aw-row');
    row.classList.toggle('target', item.index === targetIndex);
    row.classList.toggle('source', item.index === sourceIndex);
    const main = el('button', 'aw-row-main'); main.type = 'button'; main.append(ItemSlot.fill(el('span', 'aw-ico'), item, { count: 0, tooltip: false, info: false }));
    const info = el('span', 'aw-row-text');
    const title = el('strong', '', name(item));
    const summary = scroll(item) ? `Pergaminho • ${count(item)} afixo(s)` : `${count(item)}/5 afixos${wanted(item) ? ` • ★ ${wanted(item)} favorito(s)` : ''}${protectedReason(item) ? ` • protegido (${protectedReason(item)})` : ''}`;
    info.append(title, el('small', '', summary));
    const sum = bankSummary(bankTally(item));
    if (sum) info.append(sum);
    main.append(info); row.append(main);
    main.addEventListener('click', () => selectItem(item));
    main.addEventListener('contextmenu', event => {
      event.preventDefault(); event.stopImmediatePropagation();
      ItemInfo.append(); ItemInfo.setItem(item);
    });
    ItemTooltip.attach(main, () => get(item.index));
    if (mode === 'moveone' || mode === 'moveall') {
      const actions = el('div', 'aw-row-roles');
      for (const [role, label] of [['source', 'Origem'], ['target', 'Destino']]) {
        const button = el('button', `${role}${item.index === (role === 'source' ? sourceIndex : targetIndex) ? ' on' : ''}`, label);
        button.type = 'button'; button.addEventListener('click', () => selectItem(item, role)); actions.append(button);
      }
      row.append(actions);
    }
    const affixes = opts(item).filter(Boolean);
    if (affixes.length) {
      const list = el('div', 'aw-row-affixes');
      affixes.forEach((o, i) => {
        const line = el('div', 'aw-row-affix');
        const cell = el('span', 'aw-row-affix-name');
        cell.append(el('span', rarity(o), optName(o)));
        bankMarks(cell, o, line);
        line.append(el('span', 'aw-row-affix-number', `${i + 1}.`), cell, affixInfoButton(o) || el('span'), wishButton(o));
        list.append(line);
      });
      row.append(list);
    }
    box.append(row);
  }
  if (!items.length) box.append(el('div', 'aw-hint', 'Nenhum item corresponde ao filtro.'));
}
// Comparação com o banco (igual ao tooltip de item): melhor valor e unidades por id+param.
let bankCmpOf = null, bankCmp = null;
function bankCompare(o) {
  if (!bankReady || !o) return null;
  if (bankCmpOf !== bankData) {
    bankCmp = new Map();
    for (const [key, qty] of bankData) {
      const b = bankOption(key); if (!b) continue;
      const k = `${b.id}_${b.param}`, cur = bankCmp.get(k) || { best: -Infinity, units: 0 };
      cur.units += qty; if (b.value > cur.best) cur.best = b.value;
      bankCmp.set(k, cur);
    }
    bankCmpOf = bankData;
  }
  const have = bankCmp.get(`${o.id}_${o.param || 0}`);
  if (!have) return { state: 'new' };
  const diff = o.value - have.best;
  return { state: diff > 0 ? 'up' : diff < 0 ? 'down' : 'eq', diff, best: have.best, units: have.units };
}
function bankTally(item) {
  const t = { ready: bankReady, new: 0, up: 0, gain: false };
  if (!bankReady) return t;
  for (const o of opts(item)) { const c = bankCompare(o); if (c && (c.state === 'new' || c.state === 'up')) t[c.state]++; }
  t.gain = t.new + t.up > 0;
  return t;
}
function bankSummary(t) {
  if (!t.ready) return null;
  const sum = el('span', 'aw-cmp-sum');
  if (t.new) sum.append(el('span', 's-new', `★ ${t.new} ${t.new === 1 ? 'novo' : 'novos'}`));
  if (t.up) sum.append(el('span', 's-up', `▲ ${t.up} ${t.up === 1 ? 'melhor' : 'melhores'}`));
  if (!t.gain) sum.append(el('span', 's-none', 'nada novo'));
  return sum;
}
function bankMarks(row, o, holder = row) {
  const c = bankCompare(o);
  if (!c) return null;
  holder.classList.add(`aw-cmp-${c.state}`);
  const badge = c.state === 'new' ? 'NOVO' : c.state === 'up' ? `▲ +${c.diff}` : c.state === 'eq' ? '= igual' : `▼ −${-c.diff}`;
  row.append(el('em', 'aw-cmp-badge', badge));
  const line = el('span', 'aw-cmp-line');
  if (c.state === 'new') line.append(el('span', '', 'Banco: nenhum'));
  else {
    const pct = /%%|%$/.test(String(DB.getOptionName(o.id) || '')) ? '%' : '';
    const best = el('span', '', 'Banco: melhor ');
    best.append(el('span', `aw-cmp-best${c.state === 'up' ? ' lo' : c.state === 'down' ? ' hi' : ''}`, `${c.best}${pct}`));
    line.append(best, el('span', '', `${c.units} ${c.units === 1 ? 'unidade' : 'unidades'}`));
  }
  row.append(line);
  return c.state;
}
function optionGroup(title, item, select, selected, allowWish = true) {
  const group = el('div', 'aw-option-group'); const head = el('b', '', title); group.append(head);
  const tally = { new: 0, up: 0 };
  opts(item).forEach((o, i) => {
    const line = el('div', 'aw-option-line');
    const locked = select === 'lock' && Boolean(selected & (1 << i));
    const row = el('button', `aw-option${o ? '' : ' empty'}${(selected === i && select !== 'lock') || locked ? ' on' : ''}${locked ? ' locked' : ''}`);
    row.type = 'button'; row.disabled = !o && select !== 'replace';
    if (select === 'lock' && o) {
      row.title = locked ? 'Destravar este afixo' : 'Travar este afixo no próximo reroll';
      row.setAttribute('aria-pressed', String(locked));
    }
    row.append(el('span', rarity(o), `${select === 'lock' && o ? locked ? '🔒 ' : '🔓 ' : ''}${i + 1}. ${optName(o)}`));
    row.addEventListener('click', () => { if (select === 'option') { optionSlot = i; replaceSlot = -1; } else if (select === 'replace') replaceSlot = i; else if (select === 'extract') extractMask ^= 1 << i; else if (select === 'lock') lockMask ^= 1 << i; draw(); });
    if (select === 'extract') {
      row.classList.toggle('on', Boolean(extractMask & (1 << i)));
      const state = o ? bankMarks(row, o) : null;
      if (state in tally) tally[state]++;
    }
    if (!select) row.disabled = true;
    line.append(row);
    if (o) { const info = affixInfoButton(o); if (info) line.append(info); }
    if (o && allowWish) line.append(wishButton(o));
    group.append(line);
  });
  if (select === 'extract' && bankReady && opts(item).some(Boolean)) {
    head.classList.add('aw-cmp-head');
    head.append(bankSummary({ ready: true, ...tally, gain: tally.new + tally.up > 0 }));
  }
  return group;
}
function optionPlaceholder(title) {
  const group = el('div', 'aw-option-group aw-option-placeholder');
  group.append(el('b', '', title), el('div', 'aw-hint', 'Escolha um item na lista.'));
  return group;
}
function placeAffix(current, moving, requestedSlot) {
  const same = current.map((o, i) => o?.id === moving.id ? i : -1).filter(i => i >= 0);
  const free = current.findIndex(o => !o);
  let slot = -1, replacement = -1;
  if (requestedSlot >= 0) {
    if (same.length && current[requestedSlot]?.id !== moving.id)
      return { help: 'O item já tem esse afixo e não pode ter dois iguais. Substitua o que ele já tem.' };
    if (free >= 0 && !same.length)
      return { help: 'Há um espaço vazio disponível; use-o primeiro.' };
    slot = requestedSlot; replacement = requestedSlot;
  } else if (same.length) slot = same[0];
  else if (free >= 0) slot = free;
  else return { help: 'O destino já tem cinco afixos. Escolha qual substituir.' };
  const old = current[slot];
  const effect = !old ? `Preenche o espaço ${slot + 1}: ${current.filter(Boolean).length + 1}/5 afixos.`
    : old.id === moving.id ? moving.value > old.value ? 'Melhora o valor deste afixo.' : moving.value < old.value ? 'PIORA o valor deste afixo.' : 'Substitui pelo mesmo valor.'
      : `Substitui ${optName(old)}.`;
  return { slot, replacement, effect };
}
function plan() {
  const t = get(targetIndex), s = get(sourceIndex);
  // marcado depois de escolhido: nada roda até tirar a proteção
  for (const item of [s, t]) if (protectedReason(item)) return { help: protectedHelp(item) };
  if (t && receives('target') && noAffix(t)) return { help: NO_AFFIX };
  if (s && consumes('source') && ItemGuard.cardLock(s)) return { help: ItemGuard.cardLock(s) };
  if (mode === 'extract') {
    if (!s) return { help: 'Escolha o equipamento cujos afixos deseja guardar.' };
    if (signatureHelp([s])) return { help: signatureHelp([s]) };
    if (!count(s)) return { help: 'Este equipamento não tem afixos.' };
    const selected = opts(s).filter((o, i) => o && (extractMask & (1 << i)));
    if (!selected.length) return { help: 'Marque os afixos que deseja guardar. O item inteiro será destruído.' };
    return { op: `extract ${s.index} ${fp(s)} ${extractMask}`, title: 'Extrair afixos', cost: `${prices.extract.toLocaleString('pt-BR')} × ${selected.length} = ${(prices.extract * selected.length).toLocaleString('pt-BR')} zeny`,
      detail: `${selected.length} afixo(s) selecionado(s) irão para o banco da conta: ${selected.map(optName).join(' • ')}.`, warning: `${name(s)} será destruído; os afixos não marcados serão perdidos.` };
  }
  if (mode === 'convert') {
    if (!s) return { help: 'Escolha um pergaminho antigo para guardar todos os afixos dele no banco.' };
    if (signatureHelp([s])) return { help: signatureHelp([s]) };
    return { op: `convert ${s.index} ${fp(s)}`, title: 'Converter pergaminho', cost: prices.convert ? `${prices.convert.toLocaleString('pt-BR')} zeny` : 'gratuito',
      detail: `${count(s)} afixo(s) serão guardados no banco da conta.`, warning: `${name(s)} será consumido.` };
  }
  if (signatureHelp([t, s])) return { help: signatureHelp([t, s]) };
  if (!t) return { help: mode === 'moveone' || mode === 'moveall' ? 'Escolha origem e destino em qualquer ordem. Use os botões de cada item para trocar a seleção.' : mode === 'apply' ? 'Escolha um equipamento de destino e um afixo do banco.' : 'Escolha um equipamento.' };
  if (mode === 'apply') {
    const moving = bankOption(bankChoice), current = opts(t);
    if (!moving || !bankData.has(bankChoice)) return { help: 'Escolha um afixo do banco.' };
    const placement = placeAffix(current, moving, replaceSlot);
    if (placement.help) return { help: placement.help };
    return { op: `apply ${t.index} ${fp(t)} ${moving.id} ${moving.value} ${moving.param} ${placement.replacement}`, title: 'Aplicar afixo do banco', cost: `${prices.apply.toLocaleString('pt-BR')} zeny`,
      detail: `${optName(moving)} → ${name(t)}. ${placement.effect}`, warning: 'Uma unidade desta rolagem será consumida do banco.' };
  }
  if (mode === 'reroll') {
    const current = opts(t), total = current.filter(Boolean).length;
    if (!total) return { help: 'Esse item não tem afixos para sortear novamente.' };
    if (current.some((o, i) => !o && (lockMask & (1 << i)))) return { help: 'Um espaço travado ficou vazio. Escolha os afixos novamente.' };
    const locked = current.filter((o, i) => o && (lockMask & (1 << i)));
    if (locked.length > 4) return { help: 'É possível travar no máximo quatro afixos.' };
    if (locked.length === total) return { help: 'Todos os afixos estão travados. Destrave ao menos um para sortear.' };
    const baseLevel = serverOptions.get(t.index)?.baseLevel;
    if (!Number.isInteger(baseLevel)) return { help: 'Aguarde a consulta do nível base do equipamento.' };
    const tier = baseLevel <= 30 ? 1 : baseLevel <= 60 ? 2 : baseLevel <= 99 ? 3 : baseLevel <= 150 ? 4 : baseLevel <= 199 ? 5 : 6;
    const totalCost = locked.length ? lockCosts[locked.length] : prices.reroll;
    return { op: `reroll ${t.index} ${fp(t)} ${lockMask}`, title: 'Sortear novamente',
      cost: `${totalCost.toLocaleString('pt-BR')} zeny`,
      detail: `Nível base requerido ${baseLevel} → faixa T${tier}. ${total - locked.length} afixo(s) serão sorteados; ${locked.length} travado(s) permanecerão no item${locked.length ? `: ${locked.map(optName).join(' • ')}` : '.'}`,
      warning: 'O resultado dos afixos não travados só será conhecido depois da operação.' };
  }
  if (mode === 'remove') {
    if (optionSlot < 0 || !opts(t)[optionSlot]) return { help: 'Escolha o afixo a remover.' };
    return { op: `remove ${t.index} ${fp(t)} ${optionSlot}`, title: 'Remover afixo', cost: `${prices.remove.toLocaleString('pt-BR')} zeny`,
      detail: `${optName(opts(t)[optionSlot])} será removido de ${name(t)}.` };
  }
  if (!s) return { help: 'Escolha também um equipamento de origem. Ele será destruído.' };
  if (t.index === s.index) return { help: 'Origem e destino precisam ser itens diferentes.' };
  if (!count(s)) return { help: 'A origem não tem afixos.' };
  if (mode === 'moveall' && new Set(opts(s).filter(Boolean).map(o => o.id)).size < count(s)) return { help: 'A origem tem o mesmo afixo duas vezes, e um item não pode ter dois iguais. Extraia para o banco ou mova um por vez.' };
  if (mode === 'moveall') return { op: `moveall ${t.index} ${fp(t)} ${s.index} ${fp(s)}`, title: 'Mover todos os afixos', cost: `${prices.moveall.toLocaleString('pt-BR')} zeny`,
    detail: `${count(s)} afixo(s) da origem substituirão os ${count(t)} do destino.`, warning: `${name(s)} será destruído.` };
  if (optionSlot < 0 || !opts(s)[optionSlot]) return { help: 'Escolha um afixo da origem.' };
  const moving = opts(s)[optionSlot], current = opts(t);
  const placement = placeAffix(current, moving, replaceSlot);
  if (placement.help) return { help: placement.help };
  return { op: `moveone ${t.index} ${fp(t)} ${s.index} ${fp(s)} ${optionSlot} ${placement.replacement}`, title: 'Mover um afixo', cost: `${prices.moveone.toLocaleString('pt-BR')} zeny`,
    detail: `${optName(moving)} → ${name(t)}. ${placement.effect}`, warning: `${name(s)} será destruído, mesmo que tenha outros afixos.` };
}
function projectedOptions(t, s) {
  if (!t) return null;
  // A prévia nunca pode alterar o array guardado em serverOptions. Ele também
  // alimenta a lista e as validações das operações seguintes.
  const result = [...opts(t)];
  if (mode === 'moveall') return s ? opts(s) : null;
  if (mode === 'remove' && optionSlot >= 0) { result[optionSlot] = null; return [...result.filter(Boolean), ...Array(5).fill(null)].slice(0, 5); }
  if (mode !== 'moveone' && mode !== 'apply') return null;
  const moving = mode === 'apply' ? bankOption(bankChoice) : s && optionSlot >= 0 ? opts(s)[optionSlot] : null;
  if (!moving) return null;
  const placement = placeAffix(result, moving, replaceSlot);
  if (placement.help) return null;
  result[placement.slot] = moving;
  return [...result.filter(Boolean), ...Array(5).fill(null)].slice(0, 5);
}
function bankPicker() {
  const group = el('div', 'aw-option-group aw-bank-picker');
  group.append(el('b', '', 'Afixo do banco'));
  const selected = bankOption(bankChoice);
  if (selected && bankData.has(bankChoice)) {
    const picked = el('div', 'aw-bank-picked');
    picked.append(el('span', rarity(selected), optName(selected)), el('strong', '', `×${bankData.get(bankChoice)}`));
    const info = affixInfoButton(selected);
    if (info) picked.append(info);
    group.append(picked);
  } else group.append(el('div', 'aw-hint', 'Escolha uma rolagem do banco da conta.'));
  const open = el('button', 'aw-bank-pick-button', selected ? 'Trocar afixo…' : 'Escolher afixo…');
  open.type = 'button'; open.addEventListener('click', openBankDialog);
  group.append(open);
  return group;
}
function drawBankDialog() {
  hideAffixTooltip();
  const list = root().querySelector('.aw-bank-list');
  const oldScroll = list.scrollTop;
  list.replaceChildren();
  const q = bankSearchText(bankSearch);
  const groups = new Map();
  for (const [key, qty] of bankData) {
    const option = bankOption(key);
    if (!option) continue;
    if (!groups.has(option.id)) groups.set(option.id, []);
    groups.get(option.id).push({ key, qty, option });
  }
  const ids = [...groups.keys()].sort((a, b) => optionTypeName(a).localeCompare(optionTypeName(b), 'pt-BR'));
  let shownTypes = 0, shownRolls = 0;
  for (const id of ids) {
    const entries = groups.get(id);
    entries.sort((a, b) => b.option.value - a.option.value || a.option.param - b.option.param);
    if (bankTier && bankTier !== 'perfect' && String(tierOf(id)) !== bankTier) continue;
    const typeMatches = bankSearchText(optionTypeName(id)).includes(q);
    let visible = q && !typeMatches ? entries.filter(x => bankSearchText(optName(x.option)).includes(q)) : entries;
    if (bankTier === 'perfect') visible = visible.filter(x => isPerfect(x.option));
    if (!visible.length) continue;
    shownTypes++; shownRolls += visible.length;
    const unitCount = entries.reduce((n, x) => n + x.qty, 0);
    const card = el('section', 'aw-bank-type');
    const head = el('div', 'aw-bank-type-head');
    const narrowed = q || bankTier === 'perfect';   // busca ou "só perfeitos": tipos já vêm abertos
    const expanded = narrowed ? !bankCollapsedSearch.has(id) : bankExpanded.has(id);
    const toggle = el('button', 'aw-bank-type-toggle');
    toggle.type = 'button'; toggle.setAttribute('aria-expanded', String(expanded));
    toggle.append(el('span', 'aw-bank-chevron', expanded ? '▾' : '▸'), el('strong', rarity(entries[0].option, false), optionTypeName(id)));
    toggle.addEventListener('click', () => {
      const set = narrowed ? bankCollapsedSearch : bankExpanded;
      if (set.has(id)) set.delete(id); else set.add(id);
      drawBankDialog();
    });
    head.append(toggle, el('span', 'aw-bank-type-count', `${entries.length} valor(es) • ${unitCount} unidade(s)`));
    const info = affixInfoButton(entries[0].option);
    if (info) head.append(info);
    card.append(head);
    if (expanded) {
      const rolls = el('div', 'aw-bank-rolls');
      for (const entry of visible) {
        const row = el('button', `aw-bank-roll${bankChoice === entry.key ? ' on' : ''}`);
        row.type = 'button';
        row.append(el('span', rarity(entry.option), optName(entry.option)), el('strong', '', `×${entry.qty}`));
        row.addEventListener('click', () => {
          bankChoice = entry.key; replaceSlot = -1; mode = 'apply';
          hideBankDialog(); draw();
        });
        rolls.append(row);
      }
      card.append(rolls);
    }
    list.append(card);
  }
  root().querySelector('.aw-bank-count').textContent = `${shownTypes} tipo(s) • ${shownRolls} rolagem(ns)`;
  if (!shownTypes) list.append(el('div', 'aw-hint', bankData.size ? 'Nenhum afixo corresponde à busca ou ao filtro de raridade.' : 'Banco vazio. Extraia equipamentos ou converta pergaminhos antigos.'));
  list.scrollTop = oldScroll;
}
function openBankDialog() {
  hideAffixTooltip();
  const dialog = root().querySelector('.aw-bank-back');
  dialog.hidden = false;
  bankSearch = '';
  bankCollapsedSearch.clear();
  const input = root().querySelector('.aw-bank-search');
  input.value = '';
  const selected = bankOption(bankChoice);
  if (selected) bankExpanded.add(selected.id);
  drawBankDialog();
  input.focus();
}
function hideBankDialog() { hideAffixTooltip(); root().querySelector('.aw-bank-back').hidden = true; }
function drawWork() {
  const t = get(targetIndex), s = get(sourceIndex), selection = root().querySelector('.aw-selection');
  selection.replaceChildren();
  if (mode === 'extract') selection.append(itemPreview(s, 'Extração', true));
  else if (mode === 'convert') selection.append(itemPreview(s, 'Pergaminho', true));
  else if (mode === 'moveone' || mode === 'moveall') {
    selection.append(itemPreview(s, 'Origem', true, 'source'), itemPreview(t, 'Destino', false, 'target'));
  } else {
    selection.append(itemPreview(t, 'Equipamento', false));
  }
  const options = root().querySelector('.aw-options'); options.replaceChildren();
  options.classList.toggle('single', !['moveone', 'moveall', 'apply'].includes(mode));
  if (mode === 'moveone' || mode === 'moveall') {
    const moving = mode === 'moveone' && s && optionSlot >= 0 ? opts(s)[optionSlot] : null;
    const chooseReplacement = mode === 'moveone' && t && (count(t) === 5 || moving && opts(t).some(o => o?.id === moving.id));
    options.append(
      s ? optionGroup(mode === 'moveone' ? 'Origem • escolha o afixo' : 'Origem • afixos a transferir', s, mode === 'moveone' ? 'option' : '', optionSlot) : optionPlaceholder('Origem'),
      t ? optionGroup('Destino • 5 espaços', t, chooseReplacement ? 'replace' : '', replaceSlot) : optionPlaceholder('Destino')
    );
  } else if (mode === 'apply') {
    const moving = bankOption(bankChoice);
    const chooseReplacement = t && (count(t) === 5 || moving && opts(t).some(o => o?.id === moving.id));
    options.append(
      bankPicker(),
      t ? optionGroup('Destino • escolha o afixo substituído', t, chooseReplacement ? 'replace' : '', replaceSlot) : optionPlaceholder('Equipamento de destino')
    );
  } else if (mode === 'extract') {
    if (s) options.append(optionGroup('Marque os afixos a guardar', s, 'extract', -1));
  } else if (mode === 'convert') {
    if (s) options.append(optionGroup('Todos serão guardados no banco', s, '', -1));
  } else if (mode === 'remove' || mode === 'reroll') {
    if (t) options.append(optionGroup(mode === 'reroll' ? 'Clique nos afixos para travar ou destravar' : 'Afixos atuais', t, mode === 'remove' ? 'option' : 'lock', mode === 'remove' ? optionSlot : lockMask));
  }
  const p = plan(), preview = root().querySelector('.aw-preview'); preview.replaceChildren();
  preview.append(el('b', '', p.title || labels[mode]));
  if (p.detail) preview.append(el('div', '', p.detail));
  const projected = signatureHelp([t, s]) ? null : projectedOptions(t, s);
  if (projected) {
    preview.append(el('b', '', 'Resultado previsto • 5 espaços'));
    const before = opts(t);
    projected.forEach((o, i) => {
      const old = before[i];
      const cls = o && !old ? 'good' : o && old?.id === o.id && o.value > old.value ? 'good' : o && old?.id === o.id && o.value < old.value ? 'bad' : 'neutral';
      preview.append(el('div', cls, `${i + 1}. ${optName(o)}`));
    });
  }
  if (p.help) preview.append(el('div', 'aw-hint', p.help));
  if (p.warning) preview.append(el('div', 'bad', p.warning));
  const actions = root().querySelector('.aw-actions'); actions.replaceChildren();
  if (p.cost) actions.append(el('strong', '', p.cost));
  const run = el('button', '', p.op ? 'Revisar operação' : 'Escolha os itens'); run.disabled = !p.op || pending;
  run.addEventListener('click', () => confirmPlan(p)); actions.append(run);
}
function draw() {
  if (!window.__active) return;
  hideAffixTooltip();
  root().querySelectorAll('.aw-tabs button').forEach(x => x.classList.toggle('on', x.dataset.mode === mode));
  root().querySelector('.aw-admin').hidden = !isAdmin;
  root().querySelector('.aw-wallet').textContent = `Banco: ${[...bankData.values()].reduce((n, x) => n + x, 0)} afixos`;
  root().querySelector('.aw-wish-open').textContent = `☆ Afixos favoritos (${desired.ids.length})`;
  drawList(); drawWork(); drawMessage();
  if (!root().querySelector('.aw-bank-back').hidden) drawBankDialog();
}
function showModal(title, text, acceptLabel, action) {
  const modal = root().querySelector('.aw-modal');
  modal.querySelector('h3').textContent = title;
  modal.querySelector('.aw-modal-text').textContent = text;
  modal.querySelector('.aw-accept').textContent = acceptLabel;
  modal.hidden = false; modalAction = action;
}
function hideModal() { root().querySelector('.aw-modal').hidden = true; modalAction = null; }
function openAdmin() {
  if (!isAdmin) return;
  hideAffixTooltip();
  const panel = root().querySelector('.aw-admin-back');
  for (const key of costKeys) panel.querySelector(`[data-cost="${key}"]`).value = String(prices[key]);
  for (let count = 1; count <= 4; count++) panel.querySelector(`[data-lock-cost="${count}"]`).value = String(lockCosts[count]);
  panel.querySelector('.aw-admin-error').textContent = '';
  panel.hidden = false;
  panel.querySelector('[data-cost="moveall"]').focus();
}
function hideAdmin() { root().querySelector('.aw-admin-back').hidden = true; }
async function saveAdmin() {
  if (!isAdmin || adminSaving || !ask) return;
  const panel = root().querySelector('.aw-admin-back');
  const errorBox = panel.querySelector('.aw-admin-error');
  const values = costKeys.map(key => panel.querySelector(`[data-cost="${key}"]`).value.trim());
  const lockValues = Array.from({ length: 4 }, (_, i) => panel.querySelector(`[data-lock-cost="${i + 1}"]`).value.trim());
  if ([...values, ...lockValues].some(value => value === '' || !Number.isInteger(+value) || +value < 0 || +value > 400000000)) {
    errorBox.textContent = 'Use preços inteiros de 0 a 400.000.000.';
    return;
  }
  adminSaving = true;
  const button = panel.querySelector('.aw-admin-save');
  button.disabled = true; errorBox.textContent = '';
  try {
    const parts = String(await ask(CMD, `config ${values.map(Number).join(' ')} 1 ${lockValues.map(Number).join(' ')}`, 8000)).split('|');
    if (parts[0] !== 'ok') throw Error(parts.slice(1).join('|') || 'O servidor recusou a configuração.');
    hideAdmin();
    setMessage(parts.slice(1).join('|'), 'ok');
    await refresh(true);
  } catch (error) { errorBox.textContent = error.message; }
  finally { adminSaving = false; button.disabled = false; }
}
function showHelp() { hideAffixTooltip(); root().querySelector('.aw-help-back').hidden = false; }
function hideHelp() { root().querySelector('.aw-help-back').hidden = true; }
function confirmPlan(p) {
  showModal(p.title, `${p.detail || ''}\n${p.warning || ''}\n\nCusto: ${p.cost || 'sem custo'}.`, 'Confirmar', () => execute(p.op));
}
/**
 * Lê o banco inteiro (páginas de BANK_PAGE). Devolve null se `isCurrent()`
 * deixar de valer no meio. Não há limite fixo de rolagens: o teto é a cota do
 * mod store da conta, e o servidor devolve a capacidade estimada (4º campo).
 */
const BANK_PAGE = 100;
let bankCap = 0;
async function fetchBank(isCurrent = () => true) {
  const nextBank = new Map();
  const page = async n => {
    const response = String(await ask(CMD, `bank ${n} ${BANK_PAGE}`, 10000)).split('|');
    if (response[0] !== 'ok') throw Error(response[1] || 'Falha ao consultar o banco.');
    if (+response[3] > 0) bankCap = +response[3];
    return { total: +response[1] || 0, records: (response[2] || '').split(';').filter(Boolean) };
  };
  // #1192: a página 0 diz o total; as outras saem juntas (antes era uma por vez).
  const first = await page(0);
  if (!isCurrent()) return null;
  const pages = Math.min(1000, Math.ceil(first.total / BANK_PAGE));
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => page(i + 1)));
  if (!isCurrent()) return null;
  for (const { records } of [first, ...rest]) {
    for (const record of records) {
      const comma = record.lastIndexOf(',');
      const key = record.slice(0, comma), qty = +record.slice(comma + 1);
      if (bankOption(key) && Number.isInteger(qty) && qty > 0) nextBank.set(key, qty);
    }
  }
  return nextBank;
}

// Tooltip de item: compara as runas com o banco. Carrega sob demanda (no 1º
// hover de item com runas) e recarrega a cada 10 min; guardar/aplicar na
// Oficina já atualiza via refresh(). Antes de carregar, o tooltip fica sem selos.
let bankReady = false, bankLoadedAt = 0, bankLoading = false;
function setBank(map) {
  bankData = map; bankReady = true; bankLoadedAt = Date.now();
  ItemTooltip.redraw();
  if (window.__active) draw();
}
function loadBankForTooltip() {
  if (!ask || bankLoading) return;
  bankLoading = true;
  bankLoadedAt = Date.now();
  // Falhou (#1192): tenta de novo em 10 s no próximo hover (antes eram 10 min sem os selos do banco).
  fetchBank().then(map => { if (map) setBank(map); }).catch(() => { bankLoadedAt = Date.now() - 600000 + 10000; }).finally(() => { bankLoading = false; });
}
ItemTooltip.setAffixBank(() => {
  if (!bankLoadedAt || Date.now() - bankLoadedAt > 600000) loadBankForTooltip();
  return bankReady ? { entries: bankData, used: bankData.size, limit: bankCap || null } : null;
});

async function refresh(quiet = false) {
  if (!ask) { if (!quiet) setMessage('Ponte com o servidor indisponível.', true); return; }
  const epoch = ++signatureEpoch;
  signatureRequests = new Map();
  signatureErrors = new Map();
  serverFingerprints = new Map();
  serverOptions = new Map();
  try {
    const parts = String(await ask(CMD, 'status', 8000)).split('|');
    if (epoch !== signatureEpoch) return;
    if (parts[0] !== 'ok') throw Error(parts[1] || 'Falha ao consultar o servidor.');
    [prices.moveall, prices.moveone, prices.remove, prices.reroll, prices.extract, prices.apply, prices.convert] = parts.slice(1, 8).map(Number);
    isAdmin = parts[9] === '1';
    const configuredLocks = parts.slice(11, 15).map(Number);
    if (configuredLocks.length === 4 && configuredLocks.every(value => Number.isInteger(value) && value >= 0 && value <= 400000000)) lockCosts = [0, ...configuredLocks];
    if (!isAdmin) root().querySelector('.aw-admin-back').hidden = true;
    scrollData = new Map();
    for (const rec of (parts[8] || '').split(';').filter(Boolean)) {
      const [slot, id, data] = rec.split(':');
      const item = get(+slot);
      if (!item || item.ITID !== +id) continue;
      const options = (data || '').split('/').slice(0, 5).map(token => {
        const [oid, value, param] = token.split(',').map(Number);
        return oid > 0 ? { id: oid, value: value || 0, param: param || 0 } : null;
      });
      while (options.length < 5) options.push(null);
      scrollData.set(+slot, options);
    }
    const nextBank = await fetchBank(() => epoch === signatureEpoch);
    if (!nextBank) return;
    setBank(nextBank);
    if (bankChoice && !bankData.has(bankChoice)) bankChoice = '';
    for (const item of [get(sourceIndex), get(targetIndex)]) if (item && fp(item) === null && !signatureErrors.has(item.index)) requestSignature(item);
    draw();
  } catch (error) { if (!quiet && window.__active) setMessage(error.message, true); }
}
async function execute(command) {
  hideModal(); if (!ask || pending) return;
  // última checagem: a trava pode ter mudado com a confirmação aberta
  const blocked = plan();
  if (blocked.help || blocked.op !== command) { setMessage(blocked.help || 'A seleção mudou. Confira e confirme de novo.', true); draw(); return; }
  pending = true; draw();
  const kept = mode === 'extract' || mode === 'convert' ? null : { index: targetIndex, id: get(targetIndex)?.ITID, mask: mode === 'reroll' ? lockMask : 0 };
  keptLocks = kept;
  try {
    const parts = String(await ask(CMD, command, 12000)).split('|');
    if (parts[0] !== 'ok') throw Error(parts.slice(1).join('|') || 'Operação recusada.');
    resetSelection(); setMessage(parts.slice(1).join('|'), 'ok');
    if (kept && get(kept.index)?.ITID === kept.id) { targetIndex = kept.index; lockMask = kept.mask; }
    await refresh(true);
    setTimeout(() => { if (window.__active) refresh(true); }, 300);
  } catch (error) { setMessage(error.message, true); await refresh(true); }
  finally { pending = false; setTimeout(() => { if (keptLocks === kept) keptLocks = null; }, 600); draw(); }
}
window.setTransport = fn => { ask = fn; };
// trava/destrava na mochila: a lista e o botão de executar se refazem
ItemMarks.onChange(() => { if (window.__active) draw(); });
window.serverEvent = function (text) { if (String(text).trim() === 'open') this.open(); };
window.open = function () { keepOpen = true; if (!this.__active) this.append(); draw(); refresh(); };
window.close = function () { keepOpen = false; hideBankDialog(); hideAdmin(); this.remove(); };
window.toggle = function () { if (this.__active) this.close(); else this.open(); };
/**
 * Menu do item (ItemMenu → "Afixos ▸"): o que a Oficina aceita deste item.
 * null = não é equipamento da Oficina; senão { affixes, max, blocked } —
 * `blocked` = motivo (favorito/travado/aluguel/vestido) ou ''.
 */
window.affixState = function (item) {
  if (!item || ![4, 5, 12].includes(+item.type)) return null;
  const affixes = count(item);
  let blocked = protectedReason(item);
  if (!blocked && !item.IsIdentified) blocked = 'não identificado';
  if (!blocked && (item.IsEquipped || item.WearState)) blocked = 'vestido';
  return { affixes, max: 5, blocked };
};
/** Abre a Oficina na aba `modeName` com o item (índice da mochila) já escolhido como origem/alvo. */
window.openFor = function (modeName, index) {
  this.open();
  mode = modeName;
  resetSelection();
  const item = get(index);
  if (item) selectItem(item, 'source');
  else draw();
};
globalThis.__affixWorkshop = window;
window.init = function () {
  this._host.style.left = `${position.x}px`; this._host.style.top = `${position.y}px`;
  this.draggable('.aw-title');
  initInventoryDrop();
  root().querySelector('.aw-close').addEventListener('click', () => this.close());
  root().querySelector('.aw-admin').addEventListener('click', openAdmin);
  root().querySelector('.aw-admin-close').addEventListener('click', hideAdmin);
  root().querySelector('.aw-admin-cancel').addEventListener('click', hideAdmin);
  root().querySelector('.aw-admin-save').addEventListener('click', saveAdmin);
  root().querySelector('.aw-admin-back').addEventListener('click', event => { if (event.target === event.currentTarget) hideAdmin(); });
  root().querySelector('.aw-help').addEventListener('click', showHelp);
  root().querySelector('.aw-help-close').addEventListener('click', hideHelp);
  root().querySelector('.aw-help-done').addEventListener('click', hideHelp);
  root().querySelector('.aw-refresh').addEventListener('click', () => refresh());
  root().querySelector('.aw-wallet').addEventListener('click', openBankDialog);
  root().querySelector('.aw-bank-close').addEventListener('click', hideBankDialog);
  root().querySelector('.aw-bank-done').addEventListener('click', hideBankDialog);
  root().querySelector('.aw-bank-back').addEventListener('click', event => { if (event.target === event.currentTarget) hideBankDialog(); });
  root().querySelector('.aw-bank-search').addEventListener('input', event => { bankSearch = event.target.value; bankCollapsedSearch.clear(); root().querySelector('.aw-bank-list').scrollTop = 0; drawBankDialog(); });
  root().querySelector('.aw-bank-list').addEventListener('scroll', hideAffixTooltip);
  root().querySelector('.aw-bank-rarity').addEventListener('change', event => { bankTier = event.target.value; bankCollapsedSearch.clear(); root().querySelector('.aw-bank-list').scrollTop = 0; drawBankDialog(); });
  root().querySelector('.aw-search').addEventListener('input', event => { search = event.target.value; draw(); });
  root().querySelector('.aw-filter').addEventListener('change', event => { filter = event.target.value; draw(); });
  root().querySelectorAll('.aw-tabs button').forEach(button => button.addEventListener('click', () => { mode = button.dataset.mode; resetSelection(); draw(); }));
  root().querySelector('.aw-cancel').addEventListener('click', hideModal);
  root().querySelector('.aw-accept').addEventListener('click', () => { const action = modalAction; if (action) action(); });
  root().querySelector('.aw-wish-open').addEventListener('click', () => showModal('Afixos favoritos', `A estrela marca um TIPO de afixo, independentemente do valor. Os itens que o contêm sobem na lista, recebem ★ e aparecem no filtro “Com afixos favoritos”. Ela não altera o item nem protege contra desmanche.\n\n${desired.ids.length ? desired.ids.map(id => `★ ${DB.getOptionName(id)}`).join('\n') : 'Nenhum marcado ainda. Clique na estrela ao lado de um afixo.'}`, 'Fechar', hideModal));
};
window.onAppend = function () { hookInventory(); draw(); };
window.onKeyDown = function (event) { if (event.key === 'Escape') { if (!root().querySelector('.aw-help-back').hidden) hideHelp(); else if (!root().querySelector('.aw-admin-back').hidden) hideAdmin(); else if (!root().querySelector('.aw-bank-back').hidden) hideBankDialog(); else if (modalAction) hideModal(); else this.close(); return false; } return true; };
window.onRemove = function () {
  root().querySelector('#AffixWorkshop')?.classList.remove('aw-drop-over');
  ItemTooltip.hide(); hideAffixTooltip(); hideAdmin(); isAdmin = false;
  position.x = this._host.offsetLeft; position.y = this._host.offsetTop; position.save?.();
};
icon.init = function () {
  const button = this.getRoot().querySelector('button');
  button.addEventListener('mousedown', event => event.stopImmediatePropagation());
  button.addEventListener('click', () => window.toggle());
};
icon.onAppend = function () {
  if (keepOpen && !window.__active) window.append();
  clearTimeout(warpTimer);
  warpTimer = setTimeout(() => { if (keepOpen) refresh(true); }, 2500);
};
export const affixWorkshopIcon = UIManager.addComponent(icon);
export default UIManager.addComponent(window);
