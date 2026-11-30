const GROUPS = [
  ['all', 'Todos'], ['usable', 'Usáveis'], ['equip', 'Equipamentos'],
  ['etc', 'Etc'], ['card', 'Cartas'], ['ammo', 'Munição'], ['other', 'Outros']
];

function group(type) {
  if ([0, 2, 11, 18].includes(type)) return 'usable';
  if ([4, 5, 12].includes(type)) return 'equip';
  if (type === 3) return 'etc';
  if (type === 6) return 'card';
  if (type === 10) return 'ammo';
  return 'other';
}

async function iconSource(api, id) {
  const url = await api.items.icon(id);
  if (!url) return '';
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let changed = false;
  for (let i = 0; i < pixels.data.length; i += 4) {
    if (pixels.data[i] === 255 && pixels.data[i + 1] === 0 &&
        pixels.data[i + 2] === 255 && pixels.data[i + 3]) {
      pixels.data[i + 3] = 0;
      changed = true;
    }
  }
  if (!changed) return url;
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}

function parseReply(reply) {
  if (typeof reply !== 'string') throw new Error('Resposta inválida do servidor.');
  if (reply.startsWith('err|')) throw new Error(reply.slice(4));
  if (!reply.startsWith('ok|')) throw new Error('O servidor não reconheceu o pedido do Auto Sell.');
  return reply.slice(3);
}

export default function init(_parameters, api) {
  if (!api.ui?.window || !api.server?.request || !api.items?.search) {
    throw new Error('Auto Sell requer a API de mods do Ragnarok Offline 1.8.5.');
  }
  const win = api.ui.window({
    id: 'auto-sell', title: 'Auto Sell · Regras de venda', width: 660, height: 530, resizable: true
  });
  const root = win.body;
  root.innerHTML = `
    <style>
      .as {height:100%;min-height:320px;box-sizing:border-box;display:flex;flex-direction:column;gap:9px;padding:12px;background:#f5f6fa;color:#253249;font:13px/1.4 Tahoma,sans-serif}
      .as * {box-sizing:border-box} .as button,.as input {font:inherit;color:inherit}
      .as button {border:1px solid #8996ac;border-radius:4px;background:white;padding:5px 9px;cursor:pointer}
      .as button:disabled {opacity:.5;cursor:default} .as button.on,.as button.primary {background:#364d79;color:white}
      .as .bar,.as .tabs,.as .actions,.as .heading {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .as .heading {justify-content:space-between} .as .heading strong {font-size:15px}
      .as .switch {display:flex;align-items:center;gap:5px;font-weight:bold}
      .as .switch input {accent-color:#364d79;width:17px;height:17px}
      .as .chk {display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap}
      .as .chk input {accent-color:#364d79;width:15px;height:15px}
      .as .search {flex:1;min-width:160px;border:1px solid #8996ac;border-radius:4px;background:white;padding:6px 8px}
      .as .tabs {border-bottom:1px solid #c8cfdd;padding-bottom:6px}
      .as .tabs button {padding:3px 7px;font-size:12px}
      .as .rows {flex:1;min-height:90px;overflow:auto;border:1px solid #b6bed0;border-radius:4px;background:white}
      .as .row {display:grid;grid-template-columns:20px 30px minmax(100px,1fr) minmax(120px,auto) auto;gap:8px;align-items:center;padding:8px;border-bottom:1px solid #e4e7ed}
      .as .sel {display:grid;place-items:center}
      .as .sel input {width:16px;height:16px;accent-color:#364d79;cursor:pointer}
      .as .batch {display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 9px;border:1px solid #c3b26a;border-radius:5px;background:#fbf6e3}
      .as .batch[hidden] {display:none}
      .as .batch .count {color:#637089;font-size:12px}
      .as .batch .grow {flex:1}
      .as .batch button.quick {background:#364d79;color:white;border-color:#28406a}
      .as .row:hover {background:#f1f4fa} .as .name {font-weight:bold;overflow-wrap:anywhere}
      .as small,.as .muted {color:#637089;font-size:11px} .as .meta {text-align:right}
      .as .art {width:27px;height:27px;display:grid;place-items:center;color:#889}
      .as img {width:27px;height:27px;object-fit:contain;image-rendering:pixelated}
      .as .note {padding:13px;color:#637089} .as output {min-height:20px;display:block}
      .as .editor {border:1px solid #aebad0;border-radius:5px;background:#eaf0fa;padding:10px;display:grid;gap:8px}
      .as .editor[hidden] {display:none} .as .editor-fields {display:flex;gap:12px;align-items:end;flex-wrap:wrap}
      .as .discard-warn {color:#9b3541;font-weight:bold;background:#fdecec;border:1px solid #e3b4b4;border-radius:4px;padding:6px 8px;font-size:12px}
      .as .discard-warn[hidden] {display:none}
      .as .tag-discard {color:#9b3541;font-weight:bold}
      .as .editor-fields label {display:grid;gap:3px}
      .as input[type=number] {width:90px;border:1px solid #8996ac;border-radius:4px;padding:5px}
      .as select {border:1px solid #8996ac;border-radius:4px;padding:5px;background:white}
      .as .danger {color:#9b3541} .as .row button {white-space:nowrap}
    </style>
    <section class="as">
      <div class="heading"><strong>Auto Sell</strong><label class="switch"><input type="checkbox" data-global> Venda automática ligada</label></div>
      <div class="muted">Avalia o inventário a cada 8 segundos enquanto o personagem está no mapa. Revise itens especiais antes de ativar.</div>
      <div class="bar">
        <button data-source="rules" class="on">Minhas regras</button>
        <button data-source="catalog">Catálogo</button>
        <button data-source="inventory">Meu inventário</button>
        <button data-source="ignored">Ignorados</button>
        <input class="search" type="search" aria-label="Pesquisar item" placeholder="Pesquisar por nome ou ID">
        <label class="chk"><input type="checkbox" data-unruled> Só sem regra</label>
        <button data-refresh>Atualizar</button>
      </div>
      <div class="tabs" role="tablist" aria-label="Tipos de item"></div>
      <div class="batch" hidden>
        <label class="chk"><input type="checkbox" data-select-all> Selecionar todos</label>
        <span class="count" data-sel-count>0 selecionados</span>
        <span class="grow"></span>
        <button class="quick" data-batch="2">Criar regra 0/0 · Personagem</button>
        <button class="quick" data-batch="0">Criar regra 0/0 · Global</button>
      </div>
      <div class="rows"></div>
      <div class="editor" hidden>
        <strong data-editor-title></strong>
        <div class="discard-warn" data-discard-warn hidden>⚠ Sem valor de venda no NPC — esta regra vai DESCARTAR (apagar) o excedente, sem receber zeny.</div>
        <div class="editor-fields">
          <label>Vender quando tiver mais que<input type="number" data-trigger min="0" max="100000" value="0"></label>
          <label>Manter no inventário<input type="number" data-keep min="0" max="100000" value="0"></label>
          <label>Aplicar em<select data-scope>
            <option value="2">Este personagem</option>
            <option value="1">Toda a conta</option>
            <option value="0">Global (servidor)</option>
          </select></label>
          <label class="switch"><input type="checkbox" data-rule-enabled checked> Regra ativa</label>
        </div>
        <div class="muted">Exemplo: mais que 10 e manter 30 vende o excedente de 30 assim que houver 31 ou mais.</div>
        <div class="actions"><button class="primary" data-save>Salvar regra</button><button data-cancel>Cancelar</button></div>
      </div>
      <output aria-live="polite"></output>
    </section>`;

  const $ = selector => root.querySelector(selector);
  const rows = $('.rows'), output = $('output'), search = $('.search');
  const rules = new Map(), inventory = new Map(), metadata = new Map(), icons = new Map();
  const ignores = new Set();
  const selected = new Set();
  let source = 'rules', category = 'all', onMap = false, enabled = false, onlyUnruled = false;
  let busy = false, syncing = false, ticking = false, editorId = null;
  let searchTimer, searchSerial = 0, pollTimer;
  let catalog = [];

  const itemName = id => api.items.get(id)?.name || 'Item #' + id;
  const itemType = id => metadata.get(id)?.type ?? inventory.get(id)?.type;
  const request = async command => parseReply(await api.server.request('autosell', command, { timeout: 8000 }));
  const say = message => { output.textContent = message; };

  function setBusy(value) {
    busy = value;
    root.querySelectorAll('button,input,select').forEach(control => {
      if (control === search) return;
      control.disabled = value;
    });
    search.disabled = value;
  }

  function renderTabs() {
    const bar = $('.tabs');
    bar.replaceChildren();
    for (const [key, label] of GROUPS) {
      const button = document.createElement('button');
      button.textContent = label;
      button.dataset.category = key;
      button.classList.toggle('on', key === category);
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', key === category ? 'true' : 'false');
      bar.append(button);
    }
  }

  function visibleItems() {
    const q = search.value.trim().toLowerCase();
    const ids = source === 'rules' ? [...rules.keys()] :
      source === 'inventory' ? [...inventory.keys()] :
      source === 'ignored' ? [...ignores] : catalog.map(item => item.id);
    const pickable = source === 'inventory' || source === 'catalog';
    return [...new Set(ids)].filter(id => {
      if (pickable && ignores.has(id)) return false;
      if (pickable && onlyUnruled && rules.has(id)) return false;
      if (category !== 'all' && group(itemType(id)) !== category) return false;
      return !q || String(id) === q || itemName(id).toLowerCase().includes(q);
    }).sort((a, b) => itemName(a).localeCompare(itemName(b)));
  }

  function render() {
    root.querySelectorAll('[data-source]').forEach(button => {
      button.classList.toggle('on', button.dataset.source === source);
    });
    $('[data-global]').checked = enabled;
    $('[data-global]').disabled = busy || syncing || !onMap;
    $('[data-save]').disabled = busy || syncing || !onMap;
    renderTabs();
    rows.replaceChildren();
    const ids = visibleItems();
    if (!ids.length) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = source === 'catalog' && !search.value.trim()
        ? 'Digite um nome ou ID para pesquisar no catálogo.'
        : source === 'rules' && !rules.size ? 'Nenhuma regra salva. Pesquise no catálogo ou no inventário para adicionar.'
        : source === 'ignored' && !ignores.size ? 'Nenhum item ignorado. Use "Ignorar" no inventário ou no catálogo para ocultar itens aqui.'
        : 'Nenhum item corresponde à busca e à aba selecionada.';
      rows.append(note);
    }
    for (const id of ids) {
      const row = document.createElement('div');
      row.className = 'row';
      const sel = document.createElement('span');
      sel.className = 'sel';
      if ((source === 'inventory' || source === 'catalog') && !rules.has(id)) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.dataset.select = String(id);
        cb.checked = selected.has(id);
        sel.append(cb);
      }
      const art = document.createElement('span');
      art.className = 'art';
      art.textContent = '◇';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = itemName(id);
      const num = document.createElement('small');
      num.textContent = ' #' + id;
      name.append(num);
      const meta = document.createElement('span');
      meta.className = 'meta';
      const rule = rules.get(id);
      const have = inventory.get(id)?.amount;
      const price = metadata.get(id)?.price;
      const willDiscard = price != null && price <= 0;
      const priceText = price != null && price > 0 ? price + ' z/un' : '';
      const discardTag = text => {
        const span = document.createElement('span');
        span.className = 'tag-discard';
        span.textContent = text;
        return span;
      };
      if (rule) {
        const scopeLabel = { 0: 'Global', 1: 'Conta', 2: 'Personagem' }[rule.scope] ?? 'Personagem';
        meta.textContent = 'Mais que ' + rule.trigger + ' · manter ' + rule.keep;
        const small = document.createElement('small');
        small.textContent = (rule.active ? 'Regra ativa' : 'Regra pausada') + ' · ' + scopeLabel +
          (have != null ? ' · ' + have + ' no inventário' : '') +
          (priceText ? ' · ' + priceText : '');
        if (willDiscard) small.append(discardTag(' · descarta (sem valor)'));
        meta.append(document.createElement('br'), small);
      } else {
        const bits = [];
        if (have != null) bits.push(have + ' no inventário');
        if (priceText) bits.push(priceText);
        meta.textContent = bits.join(' · ');
        if (willDiscard) meta.append(discardTag((bits.length ? ' · ' : '') + 'sem valor (descarta)'));
      }
      const actions = document.createElement('span');
      actions.className = 'actions';
      if (source === 'ignored') {
        const back = document.createElement('button');
        back.dataset.unignore = String(id);
        back.textContent = 'Devolver';
        actions.append(back);
      } else {
        const edit = document.createElement('button');
        edit.dataset.edit = String(id);
        edit.textContent = rule ? 'Editar' : 'Adicionar';
        actions.append(edit);
        if (rule) {
          const remove = document.createElement('button');
          remove.dataset.remove = String(id);
          remove.className = 'danger';
          remove.textContent = 'Remover';
          actions.append(remove);
        } else if (source === 'inventory' || source === 'catalog') {
          const ign = document.createElement('button');
          ign.dataset.ignore = String(id);
          ign.textContent = 'Ignorar';
          actions.append(ign);
        }
      }
      row.append(sel, art, name, meta, actions);
      rows.append(row);
      if (!icons.has(id)) {
        if (icons.size >= 300) icons.delete(icons.keys().next().value);
        icons.set(id, iconSource(api, id).catch(() => ''));
      }
      icons.get(id).then(url => {
        if (!url || row.parentNode !== rows) return;
        const img = document.createElement('img');
        img.alt = '';
        img.src = url;
        art.replaceChildren(img);
      });
    }
    if (source === 'catalog' && catalog.length === 100) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = 'Mostrando os primeiros 100 resultados. Refine a busca para encontrar outros itens.';
      rows.append(note);
    }
    updateBatchBar();
  }

  function updateBatchBar() {
    const addable = source === 'inventory' || source === 'catalog';
    $('.batch').hidden = !addable;
    if (!addable) return;
    for (const id of [...selected]) if (rules.has(id)) selected.delete(id);
    const vis = visibleItems().filter(id => !rules.has(id));
    $('[data-select-all]').checked = vis.length > 0 && vis.every(id => selected.has(id));
    $('[data-sel-count]').textContent = selected.size + ' selecionado' + (selected.size === 1 ? '' : 's');
    const off = busy || syncing || !onMap || selected.size === 0;
    $('[data-batch="2"]').disabled = off;
    $('[data-batch="0"]').disabled = off;
  }

  async function batchAdd(scope) {
    const ids = [...selected].filter(id => !rules.has(id));
    if (!ids.length || busy || !onMap) return;
    setBusy(true);
    let ok = 0, fail = 0, lastError = '';
    try {
      for (const id of ids) {
        try { await request('set ' + id + ' 0 0 1 ' + scope); ok++; }
        catch (error) { fail++; lastError = String(error?.message || error); }
      }
      selected.clear();
      await sync();
      const scopeName = scope === '0' ? 'global' : 'personagem';
      say(ok + ' regra(s) 0/0 criada(s) para ' + scopeName + (fail ? ' · ' + fail + ' falhou: ' + lastError : '.'));
    } finally {
      setBusy(false);
      render();
    }
  }

  async function loadMetadata(ids) {
    const missing = [...new Set(ids)].filter(id => metadata.get(id)?.price == null);
    for (let i = 0; i < missing.length; i += 7) {
      const chunk = missing.slice(i, i + 7);
      const body = await request('info ' + chunk.join(' '));
      for (const entry of body.split(',').filter(Boolean)) {
        const [id, type, price] = entry.split(':').map(Number);
        if (Number.isInteger(id)) metadata.set(id, { type, price });
      }
    }
    render();
  }

  async function loadCatalog() {
    const serial = ++searchSerial;
    const q = search.value.trim();
    catalog = q ? api.items.search(q, 100) : [];
    render();
    if (!q || !onMap) return;
    try {
      await loadMetadata(catalog.map(item => item.id));
      if (serial !== searchSerial) return;
    } catch (error) {
      if (serial === searchSerial) say(String(error?.message || error));
    }
  }

  async function loadInventory() {
    if (!onMap) return;
    try {
      const body = await request('inventory');
      inventory.clear();
      for (const entry of body.split(',').filter(Boolean)) {
        const [id, amount, type] = entry.split(':').map(Number);
        if (!Number.isInteger(id) || !Number.isInteger(amount)) continue;
        const prior = inventory.get(id);
        inventory.set(id, { amount: amount + (prior?.amount || 0), type });
        if (!metadata.has(id)) metadata.set(id, { type });
      }
      render();
      await loadMetadata([...inventory.keys()]);
    } catch (error) {
      say(String(error?.message || error));
    }
  }

  async function loadIgnores() {
    if (!onMap) return;
    try {
      const body = await request('ignores');
      ignores.clear();
      for (const part of body.split(',').filter(Boolean)) {
        const id = Number(part);
        if (Number.isInteger(id)) ignores.add(id);
      }
      render();
      await loadMetadata([...ignores]);
    } catch (error) {
      say(String(error?.message || error));
    }
  }

  async function setIgnore(id, flag) {
    if (busy || !onMap) return;
    setBusy(true);
    try {
      await request('ignore ' + id + ' ' + (flag ? 1 : 0));
      if (flag) ignores.add(id); else ignores.delete(id);
      say(flag ? itemName(id) + ' ocultado da lista.' : itemName(id) + ' devolvido à lista.');
    } catch (error) {
      say(String(error?.message || error));
    } finally {
      setBusy(false);
      render();
    }
  }

  async function sync({ quiet = false } = {}) {
    if (!onMap || syncing) return false;
    syncing = true;
    render();
    try {
      const body = await request('list');
      const separator = body.indexOf('|');
      if (separator < 0) throw new Error('Lista de regras inválida.');
      enabled = body.slice(0, separator) === '1';
      rules.clear();
      for (const entry of body.slice(separator + 1).split(',').filter(Boolean)) {
        const [id, trigger, keep, active, scope] = entry.split(':').map(Number);
        if (Number.isInteger(id) && Number.isInteger(trigger) && Number.isInteger(keep)) {
          rules.set(id, { trigger, keep, active: active === 1, scope: Number.isInteger(scope) ? scope : 2 });
        }
      }
      render();
      await loadMetadata([...rules.keys()]);
      await loadIgnores();
      if (win.isOpen()) await loadInventory();
      if (win.isOpen() && source === 'catalog') await loadCatalog();
      return true;
    } catch (error) {
      if (!quiet) say(String(error?.message || error) + ' Entre no mapa com o mod atualizado e clique em Atualizar.');
      return false;
    } finally {
      syncing = false;
      render();
    }
  }

  // Travas da mochila (Alt+clique; ItemMarks do client do jogo): o servidor
  // guarda os IDs em autosell.lock.<id> e o tick pula esses itens. Sincroniza
  // antes de cada tick, só quando a lista muda.
  let lockSynced = null;
  async function syncLocks() {
    const marks = globalThis.__itemMarks;
    if (!marks?.lockedIds) return;
    const ids = marks.lockedIds();
    const key = ids.join(',');
    if (key === lockSynced) return;
    await request('lockclear');
    for (let i = 0; i < ids.length; i += 20) await request('lockadd ' + ids.slice(i, i + 20).join(' '));
    lockSynced = key;
  }

  async function tick() {
    if (!onMap || !enabled || ticking || busy || syncing) return;
    ticking = true;
    try {
      await syncLocks();
      const body = await request('tick');
      const [sold, earned, discarded] = body.split('|').map(Number);
      if (sold > 0 || discarded > 0) {
        const parts = [];
        if (sold > 0) parts.push('Vendidos ' + sold + ' item(ns) por ' + earned + ' zeny');
        if (discarded > 0) parts.push('Descartados ' + discarded + ' item(ns) sem valor');
        say(parts.join(' · ') + '.');
        if (win.isOpen() && source === 'inventory') await loadInventory();
      }
    } catch (error) {
      say('Auto Sell: ' + String(error?.message || error));
    } finally {
      ticking = false;
    }
  }

  function openEditor(id) {
    editorId = id;
    const rule = rules.get(id);
    $('[data-editor-title]').textContent = (rule ? 'Editar ' : 'Adicionar ') + itemName(id) + ' #' + id;
    $('[data-trigger]').value = rule?.trigger ?? 0;
    $('[data-keep]').value = rule?.keep ?? 0;
    $('[data-scope]').value = String(rule?.scope ?? 2);
    $('[data-rule-enabled]').checked = rule?.active ?? true;
    $('[data-discard-warn]').hidden = !(metadata.get(id)?.price <= 0);
    $('.editor').hidden = false;
    $('[data-trigger]').focus();
  }

  async function mutate(command, success) {
    if (busy || !onMap) return;
    setBusy(true);
    try {
      await request(command);
      await sync();
      say(success);
    } catch (error) {
      say(String(error?.message || error));
      await sync();
    } finally {
      setBusy(false);
      render();
    }
  }

  rows.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit]');
    const remove = event.target.closest('[data-remove]');
    const ignore = event.target.closest('[data-ignore]');
    const unignore = event.target.closest('[data-unignore]');
    if (edit) openEditor(Number(edit.dataset.edit));
    if (remove) mutate('remove ' + remove.dataset.remove, 'Regra removida.');
    if (ignore) setIgnore(Number(ignore.dataset.ignore), true);
    if (unignore) setIgnore(Number(unignore.dataset.unignore), false);
  });
  rows.addEventListener('change', event => {
    const cb = event.target.closest('[data-select]');
    if (!cb) return;
    const id = Number(cb.dataset.select);
    if (cb.checked) selected.add(id); else selected.delete(id);
    updateBatchBar();
  });
  $('[data-select-all]').addEventListener('change', event => {
    const vis = visibleItems().filter(id => !rules.has(id));
    if (event.target.checked) for (const id of vis) selected.add(id);
    else for (const id of vis) selected.delete(id);
    render();
  });
  root.querySelectorAll('[data-batch]').forEach(button => button.addEventListener('click', () => batchAdd(button.dataset.batch)));
  $('.tabs').addEventListener('click', event => {
    const button = event.target.closest('[data-category]');
    if (!button) return;
    category = button.dataset.category;
    render();
  });
  root.querySelectorAll('[data-source]').forEach(button => button.addEventListener('click', () => {
    source = button.dataset.source;
    selected.clear();
    render();
    if (source === 'catalog') loadCatalog();
    if (source === 'inventory') loadInventory();
    if (source === 'ignored') loadIgnores();
  }));
  $('[data-unruled]').addEventListener('change', event => {
    onlyUnruled = event.target.checked;
    render();
  });
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => source === 'catalog' ? loadCatalog() : render(), 220);
  });
  $('[data-save]').addEventListener('click', async () => {
    if (editorId == null) return;
    const trigger = Number($('[data-trigger]').value);
    const keep = Number($('[data-keep]').value);
    if (![trigger, keep].every(n => Number.isInteger(n) && n >= 0 && n <= 100000)) {
      say('Use quantidades inteiras de 0 a 100000.');
      return;
    }
    const id = editorId;
    const active = $('[data-rule-enabled]').checked ? 1 : 0;
    const scope = $('[data-scope]').value;
    await mutate('set ' + id + ' ' + trigger + ' ' + keep + ' ' + active + ' ' + scope, 'Regra salva para ' + itemName(id) + '.');
    $('.editor').hidden = true;
    editorId = null;
    if (enabled) tick();
  });
  $('[data-cancel]').addEventListener('click', () => { $('.editor').hidden = true; editorId = null; });
  $('[data-global]').addEventListener('change', async event => {
    const desired = event.target.checked;
    await mutate('enabled ' + (desired ? 1 : 0), desired ? 'Venda automática ligada.' : 'Venda automática desligada.');
    if (desired) tick();
  });
  $('[data-refresh]').addEventListener('click', async () => {
    await sync();
    if (source === 'inventory') await loadInventory();
    if (source === 'catalog') await loadCatalog();
    say('Lista atualizada.');
  });

  api.ui.menuButton({
    background: 'esc_auto_sell_a.bmp',
    hover: 'esc_auto_sell_b.bmp',
    down: 'esc_auto_sell_c.bmp',
    title: 'Auto Sell',
    onClick: () => {
      win.toggle();
      if (win.isOpen()) {
        search.focus();
        sync();
        loadInventory();
      }
    }
  });
  // After a warp/Fly Wing/loading the atcommand bridge can be briefly unready, so the
  // first sync may fail. Retry quietly until it lands, instead of leaving the window blank.
  let resyncTimer = null, resyncTries = 0;
  function scheduleResync(delay) {
    clearTimeout(resyncTimer);
    resyncTimer = setTimeout(async () => {
      if (!onMap) return;
      const ok = await sync({ quiet: true });
      if (!ok && onMap && resyncTries++ < 8) scheduleResync(1000);
      else resyncTries = 0;
    }, delay);
  }
  api.on('map:enter', () => {
    onMap = true;
    resyncTries = 0;
    render();
    scheduleResync(0);
  }, { replay: true });
  // Leaving a map (teleport, loading) only pauses selling. Keep the rules and the
  // "venda automática ligada" state on screen; map:enter refreshes them.
  api.on('map:leave', () => {
    onMap = false;
    lockSynced = null;   // outro personagem pode entrar: sincroniza de novo
    clearTimeout(resyncTimer);
    render();
  });
  pollTimer = setInterval(tick, 8000);
  api.cleanup(() => {
    clearInterval(pollTimer);
    clearTimeout(searchTimer);
    clearTimeout(resyncTimer);
    icons.clear();
  });
  render();
}
