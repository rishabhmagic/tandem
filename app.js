/* Tandem: shared lists for two, synced to a private GitHub repo.
 * Sign-in is a PIN checked by the Tandem server (a Cloudflare Worker), which holds the GitHub token,
 * rate-limits wrong PINs and returns a signed session saying who is using the app. No token ever
 * reaches the browser.
 * Two phones editing at once are merged item by item, newest change wins. */
(() => {
  'use strict';
  const API = 'https://tandem-api.rishabhmagic.workers.dev';
  const REMEMBER_DAYS = 60, SHELVE_AFTER_DAYS = 3, POLL_MS = 15000;
  const $app = document.getElementById('app'), $bar = document.getElementById('bar'), $toast = document.getElementById('toast');

  /* ---------- small helpers ---------- */
  const ls = localStorage, ss = sessionStorage;
  const getJ = (k, s = ls) => { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } };
  const setJ = (k, v, s = ls) => s.setItem(k, JSON.stringify(v));
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 14);
  const now = () => Date.now();
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const fmtDate = s => parseYmd(s).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const dayName = s => s === today() ? 'Today' : s === addDays(today(), 1) ? 'Tomorrow' : parseYmd(s).toLocaleDateString(undefined, { weekday: 'short' });
  const I = {
    check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    back: '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    more: '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><circle cx="3" cy="8" r="1.6" fill="currentColor"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/><circle cx="13" cy="8" r="1.6" fill="currentColor"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.5" fill="currentColor"/><circle cx="4.5" cy="12" r="1.5" fill="currentColor"/><circle cx="4.5" cy="18" r="1.5" fill="currentColor"/></svg>',
    plus: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>'
  };

  /* ---------- the document ---------- */
  const blank = () => ({ v: 1, people: {}, lists: { important: { id: 'important', title: 'Important', kind: 'pinned', date: null, archived: false, created: 0, createdBy: null, updated: 0 } }, items: {} });
  let doc = getJ('tandem:doc') || blank();
  let meta = getJ('tandem:meta') || { sha: null, dirty: false };
  const saveLocal = () => { setJ('tandem:doc', doc); setJ('tandem:meta', meta); };

  function mergeMap(a = {}, b = {}) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) if (!out[k] || (v.updated || 0) > (out[k].updated || 0)) out[k] = v;
    return out;
  }
  function merge(a, b) {
    if (!a) return b; if (!b) return a;
    const m = { v: 1, people: mergeMap(a.people, b.people), lists: mergeMap(a.lists, b.lists), items: mergeMap(a.items, b.items) };
    // drop tombstones older than 30 days
    const cut = now() - 30 * 864e5;
    for (const key of ['lists', 'items']) for (const [k, v] of Object.entries(m[key])) if (v.deleted && (v.updated || 0) < cut) delete m[key][k];
    if (!m.lists.important) m.lists.important = blank().lists.important;
    return m;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- session ---------- */
  // Erase anything left from the old in-browser token setup.
  ['tandem:vault'].forEach(k => ls.removeItem(k));
  (() => { const d = getJ('tandem:device'); if (d && d.t && /^(github_pat_|ghp_)/.test(d.t)) ls.removeItem('tandem:device'); })();
  if (/^(github_pat_|ghp_)/.test(ss.getItem('tandem:token') || '')) { ss.removeItem('tandem:token'); ss.removeItem('tandem:who'); }
  let token = null, who = null;
  (() => { const r = getJ('tandem:session'); if (r && r.exp > now()) { token = r.t; who = r.w; } else if (r) ls.removeItem('tandem:session'); })();
  const nameOf = k => (doc.people[k] && doc.people[k].name) || (k === 'a' ? 'Person 1' : 'Person 2');
  const initial = k => esc(nameOf(k).trim().charAt(0).toUpperCase() || '?');
  function when(t) {
    if (!t) return '';
    const d = new Date(t), time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const day = ymd(d);
    if (day === today()) return `at ${time}`;
    if (day === addDays(today(), -1)) return `yesterday at ${time}`;
    return `on ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }
  const av = (k, sm) => k ? `<span class="av ${k === 'b' ? 'b' : 'a'}${sm ? ' sm' : ''}" aria-hidden="true">${initial(k)}</span>` : '';

  /* ---------- server ---------- */
  async function api(path, opts = {}) {
    const r = await fetch(API + path, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(opts.headers || {}) } });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (r.status === 401 && path !== '/login') { const e = new Error(j.error || 'Sign in again'); e.auth = true; throw e; }
    if (r.status === 409) { const e = new Error('conflict'); e.conflict = true; throw e; }
    if (!r.ok) throw new Error(j.error || 'Server said ' + r.status);
    return j;
  }
  async function getRemote() { const j = await api('/doc'); return j.doc ? { sha: j.sha, doc: j.doc } : null; }
  async function putRemote(body, sha) { return (await api('/doc', { method: 'PUT', body: JSON.stringify({ doc: body, sha }) })).sha; }

  /* ---------- sync ---------- */
  let syncState = 'idle', busy = false, again = false, pushTimer = null, lastErr = '';
  function setSync(s, err) { syncState = s; if (err) lastErr = err; const el = document.querySelector('.sync'); if (el) { el.dataset.s = s; el.textContent = SYNC_LABEL[s] || ''; el.title = s === 'error' ? lastErr : ''; } }
  const SYNC_LABEL = { idle: '', ok: 'Synced', saving: 'Saving…', loading: 'Syncing…', offline: 'Offline', error: 'Not synced' };

  async function sync() {
    if (!token) return;
    if (busy) { again = true; return; }
    busy = true; setSync(meta.dirty ? 'saving' : 'loading');
    try {
      for (let tries = 0; tries < 4; tries++) {
        const remote = await getRemote();
        const merged = merge(remote && remote.doc, doc);
        const changedLocal = !same(merged, doc);
        doc = merged; meta.sha = remote ? remote.sha : null; saveLocal();
        if (changedLocal) render();
        if (housekeep()) meta.dirty = true;
        if (!remote || meta.dirty || !same(doc, remote.doc)) {
          try { meta.sha = await putRemote(doc, meta.sha); meta.dirty = false; saveLocal(); break; }
          catch (e) { if (e.conflict) continue; throw e; }
        }
        meta.dirty = false; saveLocal(); break;
      }
      setSync('ok');
    } catch (e) {
      if (e.auth) { setSync('error', e.message); lock(); toast('Please sign in again.'); }
      else setSync(navigator.onLine ? 'error' : 'offline', e.message);
    } finally {
      busy = false;
      if (again) { again = false; sync(); }
    }
  }
  function schedulePush() { meta.dirty = true; saveLocal(); setSync('saving'); clearTimeout(pushTimer); pushTimer = setTimeout(sync, 700); }
  function mutate(fn) { fn(doc); schedulePush(); render(); }
  setInterval(() => { if (token && document.visibilityState === 'visible' && !busy) sync(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && token) sync(); else if (meta.dirty && token) sync(); });
  addEventListener('online', () => token && sync());
  addEventListener('offline', () => setSync('offline'));

  /* Old done items go to the shelf; past dated lists with nothing left go too. */
  function housekeep() {
    let changed = false; const t = now(), cut = t - SHELVE_AFTER_DAYS * 864e5, old = addDays(today(), -2);
    for (const it of Object.values(doc.items)) if (!it.deleted && it.done && !it.shelved && (it.doneAt || 0) < cut) { it.shelved = true; it.updated = t; changed = true; }
    for (const l of Object.values(doc.lists)) if (!l.deleted && !l.archived && l.kind === 'dated' && l.date && l.date < old && openItems(l.id).length === 0) { l.archived = true; l.updated = t; changed = true; }
    return changed;
  }

  /* ---------- queries ---------- */
  const listItems = id => Object.values(doc.items).filter(i => i.listId === id && !i.deleted && !i.shelved);
  const openItems = id => listItems(id).filter(i => !i.done).sort((a, b) => a.created - b.created);
  const doneItems = id => listItems(id).filter(i => i.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  const liveLists = () => Object.values(doc.lists).filter(l => !l.deleted && !l.archived && l.kind !== 'pinned');
  const datedLists = () => liveLists().filter(l => l.kind === 'dated').sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.created - b.created);
  const plainLists = () => liveLists().filter(l => l.kind === 'list').sort((a, b) => b.updated - a.updated);
  const nextDated = () => datedLists().find(l => l.date >= today()) || datedLists()[0];
  function suggestions() {
    const n = new Map();
    for (const i of Object.values(doc.items)) if (!i.deleted) { const k = i.text.trim(); if (k) n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 200).map(e => e[0]);
  }

  /* ---------- actions ---------- */
  function addItem(listId, text) {
    text = text.trim(); if (!text) return;
    const t = now(), id = uid();
    mutate(d => { d.items[id] = { id, listId, text, done: false, doneBy: null, doneAt: null, shelved: false, createdBy: who, created: t, updated: t }; if (d.lists[listId]) d.lists[listId].updated = Math.max(d.lists[listId].updated, t); });
  }
  function toggleItem(id) {
    const t = now();
    mutate(d => { const i = d.items[id]; if (!i) return; i.done = !i.done; i.doneBy = i.done ? who : null; i.doneAt = i.done ? t : null; i.updated = t; });
  }
  function deleteItem(id) {
    const before = { ...doc.items[id] };
    mutate(d => { d.items[id] = { ...d.items[id], deleted: true, updated: now() }; });
    toast(`Removed “${before.text}”`, () => mutate(d => { d.items[id] = { ...before, updated: now() }; }));
  }
  function createList(title, kind, date) {
    title = title.trim() || (kind === 'dated' ? 'Groceries' : 'New list');
    const t = now(), id = uid();
    mutate(d => { d.lists[id] = { id, title, kind, date: kind === 'dated' ? (date || today()) : null, archived: false, created: t, createdBy: who, updated: t }; });
    go(`#/list/${id}`);
  }
  function setList(id, patch) { mutate(d => { Object.assign(d.lists[id], patch, { updated: now() }); }); }
  function shelveDone(listId) { const t = now(); mutate(d => { for (const i of Object.values(d.items)) if (i.listId === listId && i.done && !i.shelved && !i.deleted) { i.shelved = true; i.updated = t; } }); }
  function deleteList(id) {
    const before = { ...doc.lists[id] };
    mutate(d => { d.lists[id] = { ...d.lists[id], deleted: true, updated: now() }; });
    go('#/');
    toast(`Deleted “${before.title}”`, () => mutate(d => { d.lists[id] = { ...before, updated: now() }; }));
  }

  /* ---------- routing ---------- */
  const go = h => { if (location.hash !== h) location.hash = h; else render(); };
  addEventListener('hashchange', render);
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    if (h === 'important') return { view: 'list', id: 'important' };
    if (h === 'next') { const n = nextDated(); return n ? { view: 'list', id: n.id } : { view: 'home' }; }
    if (h.startsWith('list/')) return { view: 'list', id: h.slice(5) };
    if (h === 'shelf') return { view: 'shelf' };
    if (h === 'settings') return { view: 'settings' };
    return { view: 'home' };
  }

  /* ---------- views ---------- */
  let ui = { newList: false, newKind: 'dated', menu: false };
  const openBox = new Set();
  document.addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details[data-box]')) d.open ? openBox.add(d.dataset.box) : openBox.delete(d.dataset.box); }, true);
  function renderBar() {
    $bar.innerHTML = `<a class="wordmark" href="#/">Tandem</a>` + (token
      ? `<span class="sync" data-s="${syncState}">${SYNC_LABEL[syncState] || ''}</span><a class="who" href="#/settings" aria-label="Signed in as ${esc(nameOf(who))}. Settings">${av(who)}${esc(nameOf(who))}</a>`
      : '');
  }
  const itemRow = (i, inNote) => `<li class="${i.done ? 'done' : ''}">
      <button class="chk" role="checkbox" aria-checked="${i.done}" data-act="toggle" data-id="${i.id}" aria-label="${i.done ? 'Uncheck' : 'Check'} ${esc(i.text)}">${I.check}</button>
      ${pic(i.text)}
      <span class="it-text" data-act="rename" data-id="${i.id}" role="button" tabindex="0" title="Tap to edit">${esc(i.text)}<span class="it-meta">${i.done ? `${esc(nameOf(i.doneBy))} checked it ${esc(when(i.doneAt))}` : `added by ${esc(nameOf(i.createdBy))}`}</span></span>
      ${av(i.done ? i.doneBy : i.createdBy, true)}
      <button class="x" data-act="del" data-id="${i.id}" aria-label="Remove ${esc(i.text)}">${I.x}</button>
    </li>`;
  const pic = text => { const e = window.tandemIcon && window.tandemIcon(text); return `<span class="pic${e ? '' : ' none'}" aria-hidden="true">${e ? e : esc(String(text).trim().charAt(0).toUpperCase())}</span>`; };
  const addForm = (listId, placeholder) => `<form class="row add" data-act="add" data-list="${listId}">
      <label class="visually-hidden" for="add-${listId}">Add an item</label>
      <input class="input" id="add-${listId}" name="text" placeholder="${placeholder}" autocomplete="off" list="sugg" enterkeyhint="done" maxlength="200">
      <button class="btn" type="submit" aria-label="Add">${I.plus}</button>
    </form>`;
  const datalist = () => `<datalist id="sugg">${suggestions().map(s => `<option value="${esc(s)}">`).join('')}</datalist>`;

  function home() {
    const imp = openItems('important'), impDone = doneItems('important'), recent = impDone.filter(i => (i.doneAt || 0) > now() - 864e5).slice(0, 5), dated = datedLists(), lists = plainLists();
    const tileCount = (n, d) => n ? `${n}<small>left</small>` : d ? `${d}<small>all done</small>` : `0<small>empty</small>`;
    const tileSub = (n, d) => (n + d) ? `${n + d} item${n + d === 1 ? '' : 's'}${d ? `, ${d} done` : ''}` : 'No items yet';
    const datedTiles = dated.map(l => { const n = openItems(l.id).length, dn = doneItems(l.id).length, isToday = l.date === today();
      return `<li><a class="tile" href="#/list/${l.id}"><span class="date${isToday ? ' today' : ''}"><b>${parseYmd(l.date).getDate()}</b><small>${esc(dayName(l.date))}</small></span>
        <span class="t-main"><strong>${esc(l.title)}</strong><span>${l.date < today() ? 'Past, ' : ''}${esc(parseYmd(l.date).toLocaleDateString(undefined, { month: 'long' }))}, ${tileSub(n, dn)}</span></span>
        <span class="t-count">${tileCount(n, dn)}</span></a></li>`; }).join('');
    const listTiles = lists.map(l => { const n = openItems(l.id).length, dn = doneItems(l.id).length;
      return `<li><a class="tile" href="#/list/${l.id}"><span class="glyph">${I.list}</span><span class="t-main"><strong>${esc(l.title)}</strong><span>${tileSub(n, dn)}</span></span><span class="t-count">${tileCount(n, dn)}</span></a></li>`; }).join('');
    return `
      <section class="note" aria-labelledby="imp-h">
        <div class="sec" style="margin:0"><h2 id="imp-h">Important</h2><a class="link" href="#/important">Open</a></div>
        <p class="muted">Pinned for both of you.</p>
        ${imp.length ? `<ul class="items">${imp.map(i => itemRow(i, true)).join('')}</ul>` : `<p class="empty-line">${impDone.length ? 'All done. Nice.' : 'Nothing urgent. Add what neither of you should forget.'}</p>`}
        ${recent.length ? `<details class="donebox" data-box="imp"${openBox.has('imp') ? ' open' : ''}><summary>Done today (${recent.length})</summary><ul class="items">${recent.map(i => itemRow(i, true)).join('')}</ul>
          ${impDone.length > recent.length ? `<p><a class="link" href="#/important">See all ${impDone.length} done</a></p>` : ''}</details>` : impDone.length ? `<p class="muted" style="margin-top:var(--space-xs)"><a class="link" href="#/important">See ${impDone.length} done</a></p>` : ''}
        ${addForm('important', 'Add something important')}
      </section>

      <div class="sec"><h2>Coming up</h2><button class="btn sm ${ui.newList ? 'ghost' : ''}" data-act="newlist" aria-expanded="${ui.newList}">${ui.newList ? 'Cancel' : 'New list'}</button></div>
      ${ui.newList ? newListPanel() : ''}
      ${dated.length ? `<ul class="tiles">${datedTiles}</ul>` : ui.newList ? '' : `<p class="empty-line">Nothing planned. Make a list for your next grocery run.</p>`}

      <div class="sec"><h2>Lists</h2></div>
      ${lists.length ? `<ul class="tiles">${listTiles}</ul>` : `<p class="empty-line">Bigger lists live here: a trip, a move, things to fix.</p>`}

      <div class="sec" style="justify-content:flex-start"><a class="link" href="#/shelf">Shelf</a><a class="link" href="#/settings">Settings</a></div>
      ${datalist()}`;
  }
  function newListPanel() {
    const sat = (() => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); return ymd(d); })();
    return `<form class="panel" data-act="create">
        <div class="chips" role="group" aria-label="Kind of list">
          <button type="button" class="chip" data-act="kind" data-kind="dated" aria-pressed="${ui.newKind === 'dated'}">For a date</button>
          <button type="button" class="chip" data-act="kind" data-kind="list" aria-pressed="${ui.newKind === 'list'}">Ongoing list</button>
        </div>
        <label class="field">Name<input class="input" name="title" placeholder="${ui.newKind === 'dated' ? 'Groceries' : 'Trip to Tahoe'}" maxlength="80" autocomplete="off"></label>
        ${ui.newKind === 'dated' ? `<label class="field">Date<input class="input" type="date" name="date" value="${sat}" required></label>` : ''}
        <button class="btn" type="submit">Create list</button>
      </form>`;
  }
  function listView(id) {
    const l = doc.lists[id];
    if (!l || l.deleted) return `<p class="empty-line">That list is gone.</p><a class="btn ghost" href="#/">Back to lists</a>`;
    const open = openItems(id), done = doneItems(id);
    const sub = l.kind === 'pinned' ? 'Pinned for both of you' : l.kind === 'dated' ? fmtDate(l.date) : `Started by ${nameOf(l.createdBy)}`;
    return `
      <div class="head">
        <a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a>
        <h1>${esc(l.title)}<span class="sub">${esc(sub)}${l.archived ? ', on the shelf' : ''}</span></h1>
        ${l.kind !== 'pinned' ? `<button class="btn quiet" data-act="menu" aria-expanded="${ui.menu}" aria-label="List options">${I.more}</button>` : ''}
      </div>
      ${ui.menu ? `<div class="menu">
          <button class="btn quiet" data-act="rename" data-id="${id}">Rename</button>
          ${l.kind === 'dated' ? `<label class="field" style="padding:0 12px">Date<input class="input" type="date" value="${l.date}" data-act="redate" data-id="${id}"></label>` : ''}
          <button class="btn quiet" data-act="launch" data-id="${id}">Open this list when Tandem starts</button>
          ${l.archived ? `<button class="btn quiet" data-act="unarchive" data-id="${id}">Take off the shelf</button>` : `<button class="btn quiet" data-act="archive" data-id="${id}">Move to shelf</button>`}
          <button class="btn quiet" data-act="dellist" data-id="${id}">Delete list</button>
        </div>` : ''}
      ${addForm(id, l.kind === 'dated' ? 'Add milk, eggs, coriander…' : 'Add an item')}
      ${open.length ? `<ul class="items">${open.map(i => itemRow(i)).join('')}</ul>` : `<p class="empty-line">${done.length ? 'Everything is checked off.' : 'No items yet. Add the first one above.'}</p>`}
      ${done.length ? `<details class="donebox" data-box="${id}"${openBox.has(id) ? ' open' : ''}><summary>Done (${done.length})</summary>
        <ul class="items">${done.map(i => itemRow(i)).join('')}</ul><p style="margin-top:var(--space-sm)"><button class="link" data-act="shelvedone" data-id="${id}">Move these to the shelf</button></p></details>` : ''}
      ${datalist()}`;
  }
  function shelf() {
    const lists = Object.values(doc.lists).filter(l => !l.deleted && l.archived).sort((a, b) => b.updated - a.updated);
    const items = Object.values(doc.items).filter(i => !i.deleted && i.shelved).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 80);
    return `
      <div class="head"><a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a><h1>Shelf<span class="sub">Finished lists and items, kept for later</span></h1></div>
      <div class="sec"><h2>Lists</h2></div>
      ${lists.length ? `<ul class="tiles">${lists.map(l => `<li><a class="tile" href="#/list/${l.id}"><span class="glyph">${I.list}</span><span class="t-main"><strong>${esc(l.title)}</strong><span>${l.date ? esc(fmtDate(l.date)) : 'Ongoing list'}</span></span></a></li>`).join('')}</ul>` : `<p class="empty-line">No finished lists yet.</p>`}
      <div class="sec"><h2>Items</h2></div>
      ${items.length ? `<ul class="items">${items.map(i => `<li>${pic(i.text)}<span class="it-text">${esc(i.text)}<span class="it-meta">${esc((doc.lists[i.listId] || {}).title || 'A deleted list')}${i.doneBy ? `, checked by ${esc(nameOf(i.doneBy))}` : ''}</span></span>
          <button class="btn sm ghost" data-act="again" data-id="${i.id}">Add again</button></li>`).join('')}</ul>` : `<p class="empty-line">Checked items move here after ${SHELVE_AFTER_DAYS} days.</p>`}`;
  }
  function settings() {
    const launch = ls.getItem('tandem:launch') || 'home';
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    return `
      <div class="head"><a class="btn quiet back" href="#/" aria-label="Back to all lists">${I.back}</a><h1>Settings</h1></div>
      <div class="sec"><h2>Names</h2></div>
      <form class="panel" data-act="names">
        <div class="person"><label class="field">${av('a')} Person 1<input class="input" name="a" value="${esc(nameOf('a'))}" maxlength="24"></label><span></span></div>
        <div class="person"><label class="field">${av('b')} Person 2<input class="input" name="b" value="${esc(nameOf('b'))}" maxlength="24"></label><span></span></div>
        <button class="btn" type="submit">Save names</button>
      </form>
      <div class="sec"><h2>When Tandem opens</h2></div>
      <div class="chips" role="group" aria-label="Open on start">
        ${[['home', 'All lists'], ['important', 'Important'], ['next', 'Next dated list']].map(([v, t]) => `<button class="chip" data-act="setlaunch" data-v="${v}" aria-pressed="${launch === v}">${t}</button>`).join('')}
        ${doc.lists[launch] && !['important'].includes(launch) ? `<button class="chip" aria-pressed="true" data-act="setlaunch" data-v="${launch}">${esc(doc.lists[launch].title)}</button>` : ''}
      </div>
      <div class="sec"><h2>On your phone</h2></div>
      <p class="muted">${standalone ? 'Tandem is installed on this phone.' : ios ? 'In Safari, tap Share, then Add to Home Screen.' : 'In Chrome, open the menu and tap Install app or Add to Home screen.'} On Android, press and hold the icon for shortcuts to Important and the next dated list.</p>
      <div class="sec"><h2>This phone</h2></div>
      <div class="row" style="flex-wrap:wrap"><button class="btn ghost" data-act="lock">Sign out</button><button class="btn ghost" data-act="forget">Sign out and clear this device</button></div>`;
  }

  /* lock */
  function lockView() {
    return `<form class="lock" data-act="login">
        <div><h1>Tandem</h1><p class="muted">Enter your PIN.</p></div>
        <label class="visually-hidden" for="pin">PIN</label>
        <input class="input pin" id="pin" name="pin" type="password" inputmode="numeric" autocomplete="current-password" required minlength="4" maxlength="12" autofocus>
        <button class="btn" type="submit">Open</button>
        <p class="err" id="err"></p>
      </form>`;
  }
  function startSession(t, w) {
    token = t; who = w;
    setJ('tandem:session', { t, w, exp: now() + REMEMBER_DAYS * 864e5 });
    const l = ls.getItem('tandem:launch');
    if (!location.hash || location.hash === '#/') { if (l === 'important') location.hash = '#/important'; else if (l === 'next') location.hash = '#/next'; else if (l && l !== 'home') location.hash = `#/list/${l}`; }
    render(); sync();
  }
  function lock() { token = null; who = null; ls.removeItem('tandem:session'); render(); }

  /* ---------- render ---------- */
  function render() {
    renderBar();
    if (!token) { $app.innerHTML = lockView(); const f = $app.querySelector('input'); if (f) setTimeout(() => f.focus(), 30); return; }
    const r = route();
    if (r.view !== 'list') ui.menu = false;
    const ae = document.activeElement, active = ae && ae.id, keep = ae && ae.tagName === 'INPUT' ? { v: ae.value, s: ae.selectionStart } : null;
    $app.innerHTML = r.view === 'list' ? listView(r.id) : r.view === 'shelf' ? shelf() : r.view === 'settings' ? settings() : home();
    if (active && keep) { const el = document.getElementById(active); if (el) { el.value = keep.v; el.focus(); try { el.setSelectionRange(keep.s, keep.s); } catch (e) {} } }
  }

  /* ---------- toast ---------- */
  let toastTimer;
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    $toast.innerHTML = `<div class="toast">${esc(msg)}${undo ? '<button class="btn sm ghost" data-act="undo">Undo</button>' : ''}</div>`;
    const b = $toast.querySelector('[data-act="undo"]');
    if (b) b.onclick = () => { undo(); $toast.innerHTML = ''; };
    toastTimer = setTimeout(() => { $toast.innerHTML = ''; }, 5000);
  }

  /* ---------- events ---------- */
  $app.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'FORM' || b.tagName === 'INPUT') return;
    const id = b.dataset.id, a = b.dataset.act;
    if (a === 'toggle') toggleItem(id);
    else if (a === 'del') deleteItem(id);
    else if (a === 'rename') { const it = doc.items[id]; const t = prompt('Edit item', it.text); if (t !== null && t.trim() && t.trim() !== it.text) mutate(d => { d.items[id].text = t.trim().slice(0, 200); d.items[id].updated = now(); }); }
    else if (a === 'newlist') { ui.newList = !ui.newList; render(); if (ui.newList) $app.querySelector('[name="title"]').focus(); }
    else if (a === 'kind') { ui.newKind = b.dataset.kind; render(); }
    else if (a === 'menu') { ui.menu = !ui.menu; render(); }
    else if (a === 'rename') { const t = prompt('Rename list', doc.lists[id].title); if (t && t.trim()) setList(id, { title: t.trim().slice(0, 80) }); ui.menu = false; }
    else if (a === 'archive') { setList(id, { archived: true }); ui.menu = false; go('#/'); toast('Moved to the shelf', () => setList(id, { archived: false })); }
    else if (a === 'unarchive') { setList(id, { archived: false }); ui.menu = false; }
    else if (a === 'dellist') { ui.menu = false; deleteList(id); }
    else if (a === 'launch') { ls.setItem('tandem:launch', id); ui.menu = false; render(); toast('Tandem will open this list on this phone'); }
    else if (a === 'setlaunch') { ls.setItem('tandem:launch', b.dataset.v); render(); }
    else if (a === 'shelvedone') shelveDone(id);
    else if (a === 'again') { const it = doc.items[id]; const target = doc.lists[it.listId] && !doc.lists[it.listId].deleted && !doc.lists[it.listId].archived ? it.listId : 'important'; addItem(target, it.text); toast(`Added “${it.text}” to ${doc.lists[target].title}`); }
    else if (a === 'lock') lock();
    else if (a === 'forget') { if (confirm('Sign out and remove Tandem’s saved lists from this device? Your lists stay safe online.')) { ['tandem:session', 'tandem:doc', 'tandem:meta'].forEach(k => ls.removeItem(k)); doc = blank(); meta = { sha: null, dirty: false }; lock(); } }
  });
  $app.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.act === 'redate' && el.value) setList(el.dataset.id, { date: el.value });
  });
  $app.addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, a = f.dataset.act, v = Object.fromEntries(new FormData(f)), err = f.querySelector('#err'), btn = f.querySelector('[type="submit"]');
    const fail = m => { if (err) err.textContent = m; if (btn) btn.disabled = false; };
    if (a === 'add') { addItem(f.dataset.list, v.text); const inp = document.getElementById('add-' + f.dataset.list); if (inp) { inp.value = ''; inp.focus(); } return; }
    if (a === 'create') { ui.newList = false; createList(v.title || '', ui.newKind, v.date); return; }
    if (a === 'names') { const t = now(); mutate(d => { d.people.a = { name: (v.a || 'Person 1').trim(), updated: t }; d.people.b = { name: (v.b || 'Person 2').trim(), updated: t }; }); toast('Names saved'); return; }
    btn.disabled = true;
    try {
      if (a === 'login') {
        btn.textContent = 'Checking…';
        const r = await fetch(API + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: v.pin }) });
        let j = {}; try { j = await r.json(); } catch (x) {}
        if (!r.ok || !j.token) { btn.textContent = 'Open'; f.querySelector('#pin').value = ''; return fail(j.error || 'Could not reach Tandem.'); }
        startSession(j.token, j.who);
      }
    } catch (x) { fail(x.message); if (btn) btn.textContent = 'Try again'; }
  });

  /* ---------- start ---------- */
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  if (token) { const l = ls.getItem('tandem:launch'); if (!location.hash && l && l !== 'home') location.hash = l === 'important' ? '#/important' : l === 'next' ? '#/next' : `#/list/${l}`; }
  if (token && !getJ('tandem:doc')) $app.innerHTML = '<div class="skel"></div><div class="skel"></div><div class="skel"></div>';
  render();
  if (token) sync();
})();
