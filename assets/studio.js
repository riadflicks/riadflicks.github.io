const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const KEY = 'riadflicks-studio';

let cfg, branch, saved, draft, busy = false;
const thumbURL = p => `https://raw.githubusercontent.com/${cfg.owner}/${cfg.repo}/${branch}/${p.thumb}`;
const pending = new Map(); // id -> {full, thumb, url} for photos not published yet

function toast(msg) { $('toast').textContent = msg; $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => $('toast').hidden = true, 9000); }

async function gh(path, options = {}, tries = 0) {
  const r = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    cache: 'no-store', ...options,
    headers: { Authorization: 'Bearer ' + cfg.token, Accept: options.accept || 'application/vnd.github+json' },
    body: options.body && JSON.stringify(options.body),
  });
  if ((r.status === 403 || r.status === 429) && tries < 5) {
    const wait = Number(r.headers.get('retry-after')) || 0;
    const said = (await r.clone().json().catch(() => ({}))).message || '';
    if (wait || /rate limit/i.test(said)) {
      const before = $('status').textContent;
      $('status').textContent = 'GitHub asked for a short pause. Carrying on soon, keep this page open.';
      await new Promise(ok => setTimeout(ok, (wait || 60) * 1000));
      $('status').textContent = before;
      return gh(path, options, tries + 1);
    }
  }
  if (!r.ok) {
    const why = { 401: 'The access key is wrong or expired. Disconnect and paste a new one.', 403: 'GitHub refused. Check that the key has "Contents: Read and write", or wait a few minutes if you uploaded a lot.', 404: 'Not found. Check the username, repository name, and that the key can access that repository.' };
    const err = new Error(why[r.status] || `GitHub error ${r.status}. Try again.`); err.status = r.status; throw err;
  }
  return r.json();
}

const repoShas = new Map(); // path -> fingerprint of files already on the site
async function fingerprint(blob) {
  const data = await blob.arrayBuffer(), head = new TextEncoder().encode(`blob ${data.byteLength}\0`);
  const hash = await crypto.subtle.digest('SHA-1', await new Blob([head, data]).arrayBuffer());
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
// every copy after the first one
function duplicates() {
  const seen = new Set(), extra = new Set();
  for (const p of draft.photos) {
    const mark = p.sha || repoShas.get(p.full);
    if (mark) seen.has(mark) ? extra.add(p.id) : seen.add(mark);
  }
  return extra;
}

async function latest() {
  const head = (await gh(`/git/ref/heads/${branch}`)).object.sha;
  const json = await gh(`/contents/data/photos.json?ref=${head}`, { accept: 'application/vnd.github.raw+json' });
  return { head, json };
}

async function connect() {
  const info = await gh('');
  branch = info.default_branch;
  saved = (await latest()).json;
  try { for (const f of (await gh(`/git/trees/${branch}?recursive=1`)).tree) repoShas.set(f.path, f.sha); } catch {} // only used to spot duplicates
  draft = structuredClone(saved);
  $('connect').hidden = true; $('app').hidden = false; $('out').hidden = false;
  render();
}

// What differs between the published data and the draft
function changes() {
  const old = new Map(saved.photos.map(p => [p.id, p]));
  const now = new Set(draft.photos.map(p => p.id));
  const added = draft.photos.filter(p => !old.has(p.id));
  const removed = saved.photos.filter(p => !now.has(p.id));
  const edited = draft.photos.filter(p => old.has(p.id) && JSON.stringify(p) !== JSON.stringify(old.get(p.id)));
  const other = JSON.stringify([saved.settings, saved.categories]) !== JSON.stringify([draft.settings, draft.categories]);
  return { added, removed, edited, other, any: added.length || removed.length || edited.length || other };
}

function updateBar() {
  const c = changes();
  const selecting = picked.size > 0 && !busy;
  $('publishbar').hidden = !c.any && !busy && !selecting;
  $('actions').hidden = !selecting;
  $('publish').hidden = selecting;
  $('selectall').textContent = picked.size && picked.size === visible().length ? 'Select none' : 'Select all';
  if (busy) return;
  if (selecting) {
    $('starsel').textContent = chosen().every(p => p.starred) ? 'Unstar' : 'Star';
    $('status').textContent = `${picked.size} selected`;
    return;
  }
  const parts = [];
  if (c.added.length) parts.push(`${c.added.length} new`);
  if (c.edited.length) parts.push(`${c.edited.length} edited`);
  if (c.removed.length) parts.push(`${c.removed.length} to delete`);
  if (c.other) parts.push('site info changed');
  $('status').textContent = parts.join(', ');
}

const options = (select, value) => {
  select.replaceChildren(...draft.categories.map(c => el('option', { value: c.id, textContent: c.name })));
  if (value) select.value = value;
};

// Sport dropdown, with "Something else" for a new sport or event
const OTHER = '__other';
function sportList(id, value, blank) {
  const names = [...new Set([...(draft.sports || []), ...draft.photos.map(p => p.tag).filter(Boolean)])];
  $(id).replaceChildren(el('option', { value: '', textContent: blank }), ...names.map(n => el('option', { value: n, textContent: n })), el('option', { value: OTHER, textContent: 'Something else\u2026' }));
  $(id).value = names.includes(value) || value === OTHER ? value : '';
  $(id + '-new').hidden = $(id).value !== OTHER;
  $(id).onchange = () => { $(id + '-new').hidden = $(id).value !== OTHER; if ($(id).value === OTHER) $(id + '-new').focus(); };
}
const sportValue = id => $(id).value === OTHER ? $(id + '-new').value.trim() : $(id).value;

const picked = new Set();
const chosen = () => draft.photos.filter(p => picked.has(p.id));

// --- Upload and Your photos are separate screens
function show(view) {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.view === view);
  $('view-upload').hidden = view !== 'upload'; $('view-library').hidden = view !== 'library';
  if (view === 'upload' && picked.size) { picked.clear(); render(); }
  scrollTo(0, 0);
}

// --- filters. Changing one clears the selection, so nothing hidden can be edited or deleted
const filter = { sport: '', date: '', art: false, star: false };
const matches = p => (!filter.sport || p.tag === filter.sport) && (!filter.date || p.shot === filter.date) && (!filter.art || p.graphic) && (!filter.star || p.starred);
const visible = () => draft.photos.filter(matches);
function setFilter(change) { Object.assign(filter, change); picked.clear(); render(); }
function drawFilters() {
  const sports = [...new Set(draft.photos.map(p => p.tag).filter(Boolean))].sort();
  if (!sports.includes(filter.sport)) filter.sport = '';
  $('f-sport').replaceChildren(...['', ...sports].map(name => {
    const b = el('button', { type: 'button', textContent: name || 'All' });
    b.setAttribute('aria-pressed', filter.sport === name);
    b.onclick = () => setFilter({ sport: name, date: '' });
    return b;
  }));
  const dates = [...new Set(draft.photos.filter(p => !filter.sport || p.tag === filter.sport).map(p => p.shot).filter(Boolean))].sort().reverse();
  if (!dates.includes(filter.date)) filter.date = '';
  $('f-date').replaceChildren(el('option', { value: '', textContent: 'All dates' }), ...dates.map(d => el('option', { value: d, textContent: new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) })));
  $('f-date').value = filter.date;
  $('f-art').setAttribute('aria-pressed', filter.art); $('f-star').setAttribute('aria-pressed', filter.star);
  $('filterbar').hidden = !draft.photos.length;
}

// One thumbnail per photo: tap it to select, tap the star to highlight
function card(p, extra) {
  const isNew = pending.has(p.id);
  const name = [p.title, p.tag, p.shot].filter(Boolean).join(', ') || 'Photo';
  const img = el('img', { alt: '', loading: 'lazy', src: isNew ? pending.get(p.id).url : thumbURL(p) });
  const pick = el('button', { className: 'pick', type: 'button', ariaLabel: 'Select ' + name }, img);
  pick.setAttribute('aria-pressed', picked.has(p.id));
  pick.onclick = () => {
    picked.has(p.id) ? picked.delete(p.id) : picked.add(p.id);
    pick.setAttribute('aria-pressed', picked.has(p.id)); updateBar();
  };
  const star = el('button', { className: 'star', type: 'button', ariaLabel: 'Highlight ' + name, textContent: p.starred ? '\u2605' : '\u2606' });
  star.setAttribute('aria-pressed', !!p.starred);
  star.onclick = () => { p.starred = !p.starred; render(); };
  // same kind of toggle as the star: on means it is a Photoshop graphic
  const art = el('button', { className: 'art', type: 'button', ariaLabel: 'Graphic: ' + name, title: 'Mark as graphic', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/></svg>' });
  art.setAttribute('aria-pressed', !!p.graphic);
  art.onclick = () => { if (p.graphic) delete p.graphic; else p.graphic = true; render(); };
  const info = [p.tag, p.shot && new Date(p.shot + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })].filter(Boolean).join(', ');
  const box = el('div', { className: 'card' + (isNew ? ' new' : '') }, pick, art, star, el('span', { className: 'info', textContent: (isNew ? 'New. ' : '') + info }));
  if (extra) box.append(el('span', { className: 'dupe', textContent: 'Duplicate' }));
  return box;
}

function render() {
  options($('cat'), $('cat').value);
  $('cat').parentElement.hidden = draft.categories.length < 2;
  sportList('tag', $('tag').value, 'Choose a sport');
  for (const id of picked) if (!draft.photos.some(p => p.id === id)) picked.delete(id);
  drawFilters();
  const sorted = visible().sort((a, b) => pending.has(b.id) - pending.has(a.id) || (b.shot || '').localeCompare(a.shot || '') || b.date.localeCompare(a.date));
  const extra = duplicates();
  $('cards').replaceChildren(...sorted.map(p => card(p, extra.has(p.id))));
  $('empty').hidden = sorted.length > 0;
  $('empty').textContent = draft.photos.length ? 'No photos match these filters.' : 'Nothing here yet. Add photos in the Upload tab.';
  $('selectall').hidden = !sorted.length;
  $('count').textContent = draft.photos.length || '';
  $('catlist').textContent = 'Current types: ' + draft.categories.map(c => c.name).join(', ');
  $('contact').value = draft.settings.contact || '';
  $('email').value = draft.settings.email || '';
  updateBar();
  syncFields();
}

// --- actions on everything selected
$('selectall').onclick = () => {
  const shown = visible();
  if (picked.size === shown.length) picked.clear(); else shown.forEach(p => picked.add(p.id));
  render();
};
$('done').onclick = () => { picked.clear(); render(); };
$('starsel').onclick = () => {
  const on = !chosen().every(p => p.starred);
  chosen().forEach(p => p.starred = on); picked.clear(); render();
};
$('delsel').onclick = () => {
  const n = picked.size, live = chosen().filter(p => !pending.has(p.id)).length;
  if (live && !confirm(`Delete ${n} ${n === 1 ? 'photo' : 'photos'}? They leave your site when you publish.`)) return;
  draft.photos = draft.photos.filter(p => !picked.has(p.id));
  picked.forEach(id => pending.delete(id)); picked.clear(); render();
};

// Edit: only the boxes you change are applied to the selected photos
$('editsel').onclick = () => {
  const many = chosen().length > 1, first = chosen()[0];
  const same = key => chosen().every(p => (p[key] || '') === (first[key] || '')) ? first[key] || '' : '';
  $('e-title').textContent = many ? `Edit ${picked.size} photos` : 'Edit photo';
  $('e-section').value = chosen().every(p => !!p.graphic === !!first.graphic) ? (first.graphic ? 'graphic' : 'photo') : '';
  options($('e-cat'), same('category'));
  if (!same('category')) $('e-cat').selectedIndex = -1;
  $('e-cat').parentElement.hidden = draft.categories.length < 2;
  $('e-tag-new').value = ''; sportList('e-tag', same('tag'), 'Leave as is'); $('e-shot').value = same('shot');
  $('e-caption').value = first.title || ''; $('e-caption').parentElement.hidden = many;
  for (const id of ['e-section', 'e-cat', 'e-shot', 'e-caption']) $(id).dataset.was = $(id).value;
  $('e-tag').dataset.was = sportValue('e-tag');
  syncFields();
  $('editor').showModal();
};
$('e-cancel').onclick = () => $('editor').close();
$('editor').querySelector('form').onsubmit = () => {
  const changed = id => $(id).value !== $(id).dataset.was;
  for (const p of chosen()) {
    if (changed('e-section') && $('e-section').value) { if ($('e-section').value === 'graphic') p.graphic = true; else delete p.graphic; }
    if (changed('e-cat') && $('e-cat').value) p.category = $('e-cat').value;
    if (sportValue('e-tag') && sportValue('e-tag') !== $('e-tag').dataset.was) p.tag = sportValue('e-tag');
    if (changed('e-shot')) p.shot = $('e-shot').value;
    if (changed('e-caption') && chosen().length === 1) p.title = $('e-caption').value.trim();
  }
  picked.clear(); render();
};

// Resizing on a canvas also strips camera metadata, including GPS location
function resize(img, max, quality) {
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = el('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // transparent areas turn white
  g.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, fail) => c.toBlob(blob => blob ? ok({ blob, w: c.width, h: c.height }) : fail(), 'image/jpeg', quality));
}

// After picking files: the date step only appears when some have no camera date
let waiting = null;
async function askDate(files) {
  if (!files.length || waiting) return;
  const batch = waiting = { files };
  const dates = batch.dates = await Promise.all(files.map(shotDate));
  const undated = files.filter((file, i) => !dates[i]);
  if (!undated.length) { waiting = null; return addFiles(files, dates); }
  const count = n => `${n} ${n === 1 ? 'photo' : 'photos'}`, rest = files.length - undated.length;
  $('d-title').textContent = `${count(undated.length)} with no date`;
  $('d-note').textContent = 'Pick the game date, or leave it blank.' + (rest ? ` The other ${count(rest)} already ${rest === 1 ? 'has its' : 'have their'} camera date.` : '');
  $('d-add').textContent = `Add ${count(files.length)}`;
  $('d-photos').replaceChildren(...undated.map(file => {
    const img = el('img', { src: URL.createObjectURL(file), alt: file.name });
    img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
    return img;
  }));
  $('shot').value = '';
  syncFields();
  $('dater').showModal();
}
$('d-cancel').onclick = () => $('dater').close();
$('dater').onclose = () => { waiting = null; };
$('dater').querySelector('form').onsubmit = () => {
  const { files, dates } = waiting, day = $('shot').value;
  addFiles(files, dates.map(d => d || day));
};

// A photo that is already there: replace the old copy, keep both, or leave it as it was
function askDuplicates(added) {
  const extra = duplicates(), copies = added.filter(p => extra.has(p.id));
  if (!copies.length) return;
  const one = copies.length === 1;
  $('u-title').textContent = one ? 'Duplicate photo' : `${copies.length} duplicate photos`;
  $('u-note').textContent = `${one ? 'This photo is' : 'These photos are'} already there. Replace the old ${one ? 'copy' : 'copies'}, or add ${one ? 'it' : 'them'} a second time?`;
  $('u-add').textContent = one ? 'Add' : 'Add all';
  $('u-photos').replaceChildren(...copies.map(p => el('img', { src: pending.get(p.id).url, alt: p.tag || 'Photo' })));
  const box = $('dupes');
  box.returnValue = 'skip'; // pressing Escape counts as Cancel
  box.onclose = () => {
    const drop = id => { draft.photos = draft.photos.filter(p => p.id !== id); pending.delete(id); picked.delete(id); };
    for (const copy of copies) {
      if (!['add', 'replace'].includes(box.returnValue)) drop(copy.id); // Cancel or Escape
      if (box.returnValue !== 'replace') continue;
      const mark = copy.sha;
      for (const old of draft.photos.filter(p => p.id !== copy.id && !added.includes(p) && (p.sha || repoShas.get(p.full)) === mark)) {
        // the new copy keeps the star, graphic mark and caption
        if (old.starred) copy.starred = true;
        if (old.graphic) copy.graphic = true;
        copy.title ||= old.title; copy.tag ||= old.tag; copy.shot ||= old.shot;
        drop(old.id);
      }
      // the same file picked twice in one go counts once
      if (draft.photos.includes(copy)) for (const twin of added.filter(p => p !== copy && p.sha === mark && draft.photos.includes(p))) drop(twin.id);
    }
    render();
  };
  box.showModal();
}

async function addFiles(files, days) {
  const bad = [];
  let count = 0;
  for (const file of files) {
    $('progress').textContent = `Adding ${++count} of ${files.length}`;
    const src = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = src; await img.decode();
      const view = await resize(img, 3200, .93), thumb = await resize(img, 1600, .9);
      const original = await originalFile(file) || { blob: (await resize(img, Infinity, .97)).blob, ext: 'jpg' };
      if (original.blob.size > 70e6) throw new Error('too large');
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const shot = days[count - 1], sha = await fingerprint(original.blob);
      pending.set(id, { view: view.blob, original: original.blob, thumb: thumb.blob, url: URL.createObjectURL(thumb.blob) });
      draft.photos.push({ id, file: `photos/${id}.jpg`, thumb: `photos/${id}-small.jpg`, full: `photos/${id}-original.${original.ext}`, w: view.w, h: view.h, category: $('cat').value, tag: sportValue('tag'), title: '', starred: false, shot, sha, date: new Date(file.lastModified).toISOString() });
    } catch { bad.push(file.name); }
    URL.revokeObjectURL(src);
  }
  $('progress').textContent = '';
  // jump to the new photos, ready to star and publish
  if (files.length > bad.length) { Object.assign(filter, { sport: '', date: '', art: false, star: false }); picked.clear(); render(); show('library'); }
  else render();
  askDuplicates(draft.photos.slice(draft.photos.length - (files.length - bad.length)));
  if (bad.length) toast(`Could not read ${bad.join(', ')}. Export as a JPEG or PNG under 70 MB and add again.`);
}

const base64 = blob => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = fail; r.readAsDataURL(blob); });
const upload = async blob => (await gh('/git/blobs', { method: 'POST', body: { content: await base64(blob), encoding: 'base64' } })).sha;
const entry = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });

// Apply only my changes on top of whatever is published now (e.g. edits from another device)
function merge(remote, c) {
  const gone = new Set(c.removed.map(p => p.id)), mine = new Map(c.edited.map(p => [p.id, p]));
  const photos = remote.photos.filter(p => !gone.has(p.id)).map(p => mine.get(p.id) || p);
  photos.push(...c.added);
  const settingsChanged = JSON.stringify(saved.settings) !== JSON.stringify(draft.settings);
  const categories = [...remote.categories, ...draft.categories.filter(d => !remote.categories.some(r => r.id === d.id))];
  return { ...remote, settings: settingsChanged ? draft.settings : remote.settings, categories, photos };
}

async function publish() {
  busy = true; $('publish').disabled = true; $('app').inert = true;
  try {
    const c = changes(), files = [];
    let n = 0;
    for (const p of c.added) {
      $('status').textContent = `Uploading ${++n} of ${c.added.length}`;
      const x = pending.get(p.id);
      x.shas ||= [await upload(x.view), await upload(x.thumb), await upload(x.original)];
      files.push(entry(p.file, x.shas[0]), entry(p.thumb, x.shas[1]), entry(p.full, x.shas[2]));
    }
    $('status').textContent = 'Saving';
    for (let attempt = 1; ; attempt++) {
      const { head, json } = await latest();
      const next = merge(json, c);
      const here = new Set(json.photos.map(p => p.id));
      const deletions = c.removed.filter(p => here.has(p.id)).flatMap(p => [p.file, p.thumb, p.full].filter(Boolean).map(path => entry(path, null)));
      const baseTree = (await gh(`/git/commits/${head}`)).tree.sha;
      const tree = await gh('/git/trees', { method: 'POST', body: { base_tree: baseTree, tree: [...files, ...deletions, { path: 'data/photos.json', mode: '100644', type: 'blob', content: JSON.stringify(next, null, 2) + '\n' }] } });
      const commit = await gh('/git/commits', { method: 'POST', body: { message: 'Update photos from Studio', tree: tree.sha, parents: [head] } });
      try { await gh(`/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit.sha } }); }
      catch (e) { if (e.status === 422 && attempt < 3) continue; throw e; }
      saved = next; draft = structuredClone(next);
      break;
    }
    // New thumbnails are readable from the repository right away
    pending.clear();
    toast('Published. Your site updates in a minute or two.');
  } catch (e) {
    toast((e.message || 'Publishing failed.') + ' Your changes are still here.');
  }
  busy = false; $('publish').disabled = false; $('app').inert = false;
  render();
}

$('publish').onclick = publish;
for (const b of $('tabs').children) b.onclick = () => show(b.dataset.view);
$('f-date').onchange = () => setFilter({ date: $('f-date').value });
$('f-art').onclick = () => setFilter({ art: !filter.art });
$('f-star').onclick = () => setFilter({ star: !filter.star });
$('files').onchange = e => { askDate([...e.target.files]); e.target.value = ''; };
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => askDate([...e.dataTransfer.files].filter(f => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))));
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => e.preventDefault());

$('addcat').onclick = () => {
  const name = $('newcat').value.trim();
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!id || id === 'all' || draft.categories.some(c => c.id === id)) return toast('Enter a new type name that is not already listed.');
  draft.categories.push({ id, name }); $('newcat').value = ''; render(); $('cat').value = id;
};
for (const key of ['contact', 'email']) $(key).oninput = e => { draft.settings[key] = e.target.value.trim(); updateBar(); };
addEventListener('beforeunload', e => { if (draft && changes().any) e.preventDefault(); });

$('connect').onsubmit = async e => {
  e.preventDefault();
  cfg = { owner: $('owner').value.trim(), repo: $('repo').value.trim(), token: $('token').value.trim() };
  try { await connect(); localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (err) { toast(err.message); }
};
$('out').onclick = () => { localStorage.removeItem(KEY); draft = null; location.reload(); };

if (location.hostname.endsWith('.github.io')) {
  $('owner').value = location.hostname.split('.')[0];
  const first = location.pathname.split('/')[1];
  $('repo').value = first && !first.endsWith('.html') ? first : location.hostname;
}
try { cfg = JSON.parse(localStorage.getItem(KEY)); } catch {}
if (cfg) connect().catch(err => toast(err.message));
