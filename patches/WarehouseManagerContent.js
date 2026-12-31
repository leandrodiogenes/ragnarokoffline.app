const labels = { allow: 'Liberado', block: 'Restrito', inherit: 'Herdado' };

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
    const d = pixels.data;
    if (d[i] === 255 && d[i + 1] === 0 && d[i + 2] === 255 && d[i + 3]) {
      d[i + 3] = 0;
      changed = true;
    }
  }
  if (!changed) return url;
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}

export default function init(_parameters, api) {
  if (!api.store?.get || !api.server?.request || !api.ui?.window) {
    throw new Error('Warehouse Manager requer a API de mods do Ragnarok Offline 1.8.5.');
  }
  const win = api.ui.window({ id: 'storage-manager', title: 'Warehouse Manager · Kafra', width: 620, height: 470, resizable: true });
  const root = win.body;
  root.innerHTML = `
    <style>
      .wm {height:100%; min-height:250px; box-sizing:border-box; display:flex; flex-direction:column; gap:8px; padding:12px; background:var(--ui-panel); color:var(--ui-tx); font:calc(var(--ui-fs) + 1px)/1.4 var(--ui-font)}
      .wm * {box-sizing:border-box} .wm input,.wm select,.wm button {font:inherit;color:inherit}
      .wm select,.wm button {border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-field);padding:5px 8px}
      .wm button:hover:not(:disabled) {filter:var(--ui-hov-f)}
      .wm .bar>.ui-search {flex:1;min-width:100px} .wm button {cursor:pointer}
      .wm button:disabled {opacity:.5;cursor:default} .wm button.primary {background:var(--ui-ac);color:var(--ui-on-ac)}
      .wm .bar,.wm footer {display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .wm .rows {flex:1;min-height:70px;overflow:auto;border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-panel)}
      .wm label.row {display:grid;grid-template-columns:18px 26px minmax(40px,1fr) auto;align-items:center;gap:8px;padding:5px 9px;border-bottom:1px solid var(--ui-line);cursor:pointer}
      .wm label.row:hover {background:var(--ui-tile-h)} .wm .row input {width:15px;height:15px;accent-color:var(--ui-ac)}
      .wm .art {width:24px;height:24px;display:grid;place-items:center;color:var(--ui-tx-2)}
      .wm img {width:24px;height:24px;object-fit:contain;image-rendering:pixelated}
      .wm .name {overflow-wrap:anywhere} .wm small {display:block;color:var(--ui-tx-2)}
      .wm .flag {font-size:var(--ui-fs);color:var(--ui-tx-2)} .wm .allow {color:var(--ui-ok)} .wm .block {color:var(--ui-bad)}
      .wm .note {padding:12px;color:var(--ui-tx-2)} .wm output {min-height:20px} .wm footer {justify-content:space-between}
      .wm label.row:has(input:checked) {background:var(--ui-sel);box-shadow:inset 0 0 0 1px var(--ui-ac)}
      .wm label.row:focus-within {outline:2px solid var(--ui-ac);outline-offset:-2px}
      .wm .rows.cards {display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));align-content:start;gap:8px;padding:8px}
      .wm .cards label.row {grid-template-columns:18px 1fr;grid-template-rows:40px auto auto;align-content:start;border:1px solid var(--ui-line-2);border-radius:min(5px, var(--ui-r-max, 99px));padding:10px}
      .wm .cards .art {justify-self:center;width:32px;height:32px}
      .wm .cards img {width:32px;height:32px}
      .wm .cards .name,.wm .cards .flag,.wm .cards .note {grid-column:1/-1}
      .wm .display-options {justify-content:space-between}
      .wm .display-options label {display:flex;align-items:center;gap:6px}
      .wm .bulk {display:flex;align-items:center;gap:6px;font-size:var(--ui-fs)}
      .wm .bulk input {width:15px;height:15px;accent-color:var(--ui-ac)}
    </style>
    <section class="wm">
      <div class="bar"><input data-ui-search type="search" aria-label="Pesquisar por nome ou ID" placeholder="Pesquisar por nome ou ID">
        <select aria-label="Itens exibidos"><option value="catalog">Catálogo</option><option value="inventory">Meu inventário</option><option value="rules">Minhas regras</option><option value="selection">Selecionados</option></select>
        <button data-action="refresh">Atualizar</button></div>
      <div class="bar display-options">
        <label>Exibição <select data-view><option value="list">Lista</option><option value="cards">Cards</option></select></label>
        <label>Liberação <select data-release title="Consulta as tabelas do servidor e as regras salvas no mod"><option value="all">Todos</option><option value="pending">Ainda não liberei</option><option value="blocked">Bloqueados na Kafra</option><option value="allowed">Permitidos na Kafra</option></select></label>
        <label class="bulk"><input type="checkbox" data-select-visible> Selecionar todos os itens exibidos</label>
      </div>
      <div class="rows"></div>
      <footer><span class="count"></span><button data-action="clear">Limpar seleção</button></footer>
      <div class="bar"><button class="primary" data-mode="allow">Liberar depósito</button><button data-mode="block">Restringir depósito</button><button data-mode="inherit">Herdar regra do servidor</button></div>
      <output aria-live="polite"></output>
    </section>`;
  const el = selector => root.querySelector(selector);
  const search = el('[type=search]'), filter = el('select'), rows = el('.rows'), status = el('output');
  const view = el('[data-view]'), release = el('[data-release]');
  view.value = api.preferences.get('view', 'list') === 'cards' ? 'cards' : 'list';
  const savedRelease = api.preferences.get('releaseFilter', 'all');
  release.value = ['pending', 'blocked', 'allowed'].includes(savedRelease) ? savedRelease : 'all';
  const saved = api.preferences.get('selectedIds', []);
  const selected = new Set((Array.isArray(saved) ? saved : []).filter(id => Number.isInteger(id) && id > 0 && id < 2 ** 32));
  let rules = {}, revision = null, busy = false, timer;
  let storage = {}, storageError = '';
  const statusQueue = new Set();
  let statusBusy = false;
  let statusEpoch = 0;
  const icons = new Map();
  let inventory = new Set(), inventoryMessage = '', inventoryRequest = 0;

  function selectedIds() {
    const ids = filter.value === 'inventory' ? [...inventory].filter(id => selected.has(id)) : [...selected];
    return ids.filter(matchesRelease);
  }

  function matchesRelease(id) {
    switch (release.value) {
      case 'pending': return revision && rules[id] !== 'allow';
      case 'blocked': return storage[id] === true;
      case 'allowed': return storage[id] === false;
      default: return true;
    }
  }

  async function loadInventory() {
    const requestId = ++inventoryRequest;
    inventory.clear();
    inventoryMessage = 'Consultando o inventário do personagem…';
    render();
    try {
      const reply = await api.server.request('wminventory', '');
      if (requestId !== inventoryRequest) return;
      if (!/^ids(?:,[1-9][0-9]*)*$/.test(reply)) throw new Error('Resposta de inventário inválida.');
      inventory = new Set(reply.split(',').slice(1).map(Number));
      inventoryMessage = inventory.size ? '' : 'O inventário deste personagem está vazio.';
    } catch {
      if (requestId !== inventoryRequest) return;
      inventoryMessage = 'O servidor não respondeu à consulta de inventário. Entre no mapa com o mod atualizado e clique em Atualizar.';
    }
    render();
  }

  function controls() {
    const size = selectedIds().length;
    el('.count').textContent = size + (size === 1 ? ' item selecionado' : ' itens selecionados') + (filter.value === 'inventory' ? ' no inventário' : '');
    el('[data-action=clear]').disabled = busy || !size;
    el('[data-action=refresh]').disabled = busy;
    for (const button of root.querySelectorAll('[data-mode]')) button.disabled = busy || !revision || !size;
    for (const box of rows.querySelectorAll('input')) box.disabled = busy;
    const visible = [...rows.querySelectorAll('input[type=checkbox][data-item-id]')];
    const bulk = el('[data-select-visible]');
    bulk.checked = visible.length > 0 && visible.every(box => selected.has(Number(box.dataset.itemId)));
    bulk.indeterminate = visible.some(box => selected.has(Number(box.dataset.itemId))) && !bulk.checked;
    bulk.disabled = busy || visible.length === 0;
  }

  function persistSelection() {
    try { api.preferences.set('selectedIds', [...selected]); }
    catch { status.textContent = 'A seleção está disponível nesta sessão. O cliente não conseguiu memorizá-la.'; }
    controls();
  }

  function render() {
    const q = search.value.trim();
    let items;
    if (filter.value === 'catalog') {
      items = q ? api.items.search(q, 100) : [];
    } else {
      const ids = filter.value === 'inventory' ? [...inventory] : filter.value === 'rules' ? Object.keys(rules).map(Number) : [...selected];
      items = ids.map(id => ({ id, name: api.items.get(id)?.name || 'Item sem nome no cliente' }))
        .filter(item => !q || String(item.id) === q || item.name.toLowerCase().includes(q.toLowerCase()));
    }
    const limited = filter.value === 'catalog' && items.length === 100;
    queueStatus(items.map(item => item.id));
    items = items.filter(item => matchesRelease(item.id));
    rows.classList.toggle('cards', view.value === 'cards');
    rows.replaceChildren();
    if (!items.length) {
      const message = document.createElement('div');
      message.className = 'note';
      message.textContent = ['blocked', 'allowed'].includes(release.value) && storageError ? storageError :
        release.value === 'pending' && !revision ? 'Atualize para consultar as liberações salvas no mod.' :
        filter.value === 'inventory' ? (inventoryMessage || 'Nenhum item do inventário corresponde aos filtros.') :
        !q && filter.value === 'catalog' ? 'Digite parte do nome de um item para pesquisar.' :
        filter.value === 'rules' && !revision ? 'Atualize para carregar as regras do mod.' : 'Nenhum item corresponde aos filtros.';
      rows.append(message);
    }
    for (const item of items) {
      const row = document.createElement('label');
      row.className = 'row';
      const box = document.createElement('input');
      box.type = 'checkbox'; box.value = item.id; box.dataset.itemId = String(item.id);
      box.checked = selected.has(item.id); box.disabled = busy;
      const art = document.createElement('span');
      art.className = 'art'; art.textContent = '◇';
      const name = document.createElement('span');
      name.className = 'name'; name.textContent = item.name;
      const number = document.createElement('small');
      number.textContent = '#' + item.id; name.append(number);
      const flag = document.createElement('span');
      const mode = rules[item.id] || 'inherit';
      const restriction = storage[item.id];
      const known = typeof restriction === 'boolean';
      flag.className = 'flag ' + (known ? restriction ? 'block' : 'allow' : '');
      flag.textContent = known ? restriction ? 'Bloqueado na Kafra' : 'Permitido na Kafra' : 'Depósito não consultado';
      flag.title = 'Restrição NoStorage na tabela do servidor. Cartas inseridas, vínculos do item e permissões de GM podem influenciar o depósito.';
      const rule = document.createElement('small');
      const pending = known && mode !== 'inherit' && (mode === 'block') !== restriction;
      rule.textContent = revision ? labels[mode] + (pending ? ' · aguarda aplicação' : '') : 'Regra não consultada';
      flag.append(rule);
      row.append(box, art, name, flag); rows.append(row);
      if (!icons.has(item.id)) {
        if (icons.size >= 300) icons.delete(icons.keys().next().value);
        icons.set(item.id, iconSource(api, item.id).catch(() => ''));
      }
      icons.get(item.id).then(url => {
        if (!url || row.parentNode !== rows) return;
        const img = document.createElement('img');
        img.alt = ''; img.src = url; art.replaceChildren(img);
      });
    }
    if (limited) {
      const note = document.createElement('small');
      note.className = 'note'; note.textContent = 'Filtros aplicados aos primeiros 100 resultados do catálogo. Refine a pesquisa para ver outros itens.';
      rows.append(note);
    }
    controls();
  }

  async function loadStatuses() {
    if (statusBusy) return;
    statusBusy = true;
    let lastEpoch = statusEpoch;
    try {
      while (statusQueue.size) {
        const ids = [...statusQueue].slice(0, 12);
        const epoch = statusEpoch;
        lastEpoch = epoch;
        for (const id of ids) statusQueue.delete(id);
        const reply = await api.server.request('wmstatus', ids.join(' '));
        if (epoch !== statusEpoch) continue;
        if (!/^ok(?: [0-9]+:[01])*$/.test(reply)) throw new Error('Resposta de armazenamento inválida.');
        for (const id of ids) storage[id] = null;
        for (const part of reply.split(' ').slice(1)) {
          const [id, blocked] = part.split(':');
          storage[id] = blocked === '1';
        }
        render();
      }
    } catch {
      if (lastEpoch === statusEpoch) {
        statusQueue.clear();
        storageError = 'A consulta ao servidor falhou. Entre no mapa e clique em Atualizar.';
        render();
      }
    } finally {
      statusBusy = false;
      if (statusQueue.size && !storageError) void loadStatuses();
    }
  }

  function queueStatus(ids) {
    if (storageError) return;
    for (const id of ids) if (!(id in storage)) statusQueue.add(id);
    if (statusQueue.size && !statusBusy) void loadStatuses();
  }

  async function request() {
    const data = await api.store.get('global', 'client');
    if (!data || typeof data !== 'object' || !Number.isInteger(data.rev)) {
      throw new Error('O servidor ainda não carregou o Warehouse Manager atualizado.');
    }
    revision = String(data.rev);
    rules = {};
    for (const [id, mode] of Object.entries(data.rules || {})) {
      if (/^[1-9][0-9]*$/.test(id) && (mode === 1 || mode === 2)) rules[id] = mode === 1 ? 'allow' : 'block';
    }
    ++statusEpoch;
    statusQueue.clear();
    storage = {};
    storageError = '';
    return { rules, revision };
  }

  async function run(mode) {
    if (busy) return;
    busy = true; controls();
    try {
      if (!mode) {
        await request();
        status.textContent = storageError || 'Kafra consultada nas tabelas do servidor. Cartas, vínculos e permissões de GM podem influenciar o depósito.';
      } else {
        const ids = selectedIds();
        if (!ids.length || !revision) return;
        status.textContent = 'Conferindo a seleção no servidor…';
        // Retirar uma regra também deve funcionar depois que um item sai do catálogo.
        if (mode !== 'inherit') {
          for (let offset = 0; offset < ids.length; offset += 12) {
            const batch = ids.slice(offset, offset + 12);
            const reply = await api.server.request('wmcatalog', batch.join(' '));
            if (reply !== 'ok') {
              if (/^ok(?: [0-9]+)+$/.test(reply)) throw new Error('Itens ausentes no servidor: ' + reply.slice(3) + '. Nenhuma regra deste lote foi salva.');
              throw new Error('O servidor não confirmou os IDs. Verifique se o mod foi carregado.');
            }
          }
        }
        let changed = 0;
        for (let offset = 0; offset < ids.length; offset += 12) {
          const reply = await api.server.request('wmset', `${revision} ${mode} ${ids.slice(offset, offset + 12).join(' ')}`);
          const match = /^ok ([0-9]+) ([0-9]+)$/.exec(reply);
          if (!match) {
            if (reply === 'denied') throw new Error('Só uma conta GM nível 99 pode alterar as regras.');
            if (reply === 'stale') throw new Error('As regras mudaram. Clique em Atualizar e confira a seleção.');
            throw new Error('O servidor não confirmou a alteração (' + reply + ').');
          }
          changed += Number(match[1]);
          revision = match[2];
        }
        await request();
        status.textContent = changed ? changed + ' regra(s) aplicada(s) na Kafra agora.' : 'A seleção já usa essa regra.';
      }
    } catch (error) {
      revision = null;
      storage = {};
      storageError = 'A consulta falhou. Clique em Atualizar para consultar as tabelas do servidor.';
      status.textContent = String(error?.message || error) + ' Use Atualizar para consultar o estado salvo.';
    } finally {
      busy = false; render();
    }
  }

  rows.addEventListener('change', e => {
    if (busy || !e.target.matches('[type=checkbox]')) return;
    const id = Number(e.target.value);
    if (e.target.checked) selected.add(id); else selected.delete(id);
    persistSelection();
    if (filter.value === 'selection') render();
  });
  el('[data-select-visible]').addEventListener('change', e => {
    if (busy) return;
    for (const box of rows.querySelectorAll('input[type=checkbox][data-item-id]')) {
      const id = Number(box.dataset.itemId);
      if (e.target.checked) selected.add(id);
      else selected.delete(id);
    }
    persistSelection();
    render();
  });
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(render, 150); });
  function refreshWindow() {
    if (filter.value === 'inventory') loadInventory();
    run();
  }
  filter.addEventListener('change', () => {
    if (filter.value === 'inventory') loadInventory();
    else render();
  });
  for (const [control, key] of [[view, 'view'], [release, 'releaseFilter']]) {
    control.addEventListener('change', () => {
      try { api.preferences.set(key, control.value); }
      catch { status.textContent = 'A preferência de exibição está disponível nesta sessão.'; }
      render();
    });
  }
  el('[data-action=clear]').addEventListener('click', () => { for (const id of selectedIds()) selected.delete(id); persistSelection(); render(); });
  el('[data-action=refresh]').addEventListener('click', refreshWindow);
  for (const button of root.querySelectorAll('[data-mode]')) button.addEventListener('click', () => run(button.dataset.mode));
  function onMapLeave() {
    ++inventoryRequest;
    inventory.clear();
    inventoryMessage = 'Aguardando a entrada do personagem no mapa.';
    if (win.isOpen() && filter.value === 'inventory') render();
  }
  function onMapEnter() { if (win.isOpen() && filter.value === 'inventory') loadInventory(); }
  render();
  return { refreshWindow, onMapLeave, onMapEnter };
}
