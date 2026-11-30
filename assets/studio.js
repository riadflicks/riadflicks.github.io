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
// Shift-click: everything from the last photo clicked to this one, in the order on screen
let anchor = '';
function pickPhoto(id, range) {
  const buttons = [...$('cards').querySelectorAll('.pick')], ids = buttons.map(b => b.dataset.id);
  const on = !picked.has(id), to = ids.indexOf(id);
  const from = range && picked.size && ids.includes(anchor) ? ids.indexOf(anchor) : to;
  for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
    on ? picked.add(ids[i]) : picked.delete(ids[i]);
    buttons[i].setAttribute('aria-pressed', on);
  }
  anchor = id; updateBar();
}

// --- Upload, Your photos (graphics included) and Your videos are separate screens
function show(view) {
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.view === view);
  $('view-upload').hidden = view !== 'upload'; $('view-library').hidden = view === 'upload';
  picked.clear();
  if (view !== 'upload' && view !== filter.kind) Object.assign(filter, { kind: view, sport: '', date: '', art: false, star: false });
  render(); scrollTo(0, 0);
}

// --- filters. Changing one clears the selection, so nothing hidden can be edited or deleted
const filter = { kind: 'photo', sport: '', date: '', art: false, star: false };
const inTab = p => !!p.video === (filter.kind === 'video');
const noun = n => `${filter.kind}${n === 1 ? '' : 's'}`;
const matches = p => inTab(p) && (!filter.sport || p.tag === filter.sport) && (!filter.date || p.shot === filter.date) && (!filter.art || p.graphic) && (!filter.star || p.starred);
const visible = () => draft.photos.filter(matches);
function setFilter(change) { Object.assign(filter, change); picked.clear(); render(); }
function drawFilters() {
  const sports = [...new Set(draft.photos.filter(inTab).map(p => p.tag).filter(Boolean))].sort();
  if (!sports.includes(filter.sport)) filter.sport = '';
  $('f-sport').replaceChildren(...['', ...sports].map(name => {
    const b = el('button', { type: 'button', textContent: name || 'All' });
    b.setAttribute('aria-pressed', filter.sport === name);
    b.onclick = () => setFilter({ sport: name, date: '' });
    return b;
  }));
  const dates = [...new Set(draft.photos.filter(p => inTab(p) && (!filter.sport || p.tag === filter.sport)).map(p => p.shot).filter(Boolean))].sort().reverse();
  if (!dates.includes(filter.date)) filter.date = '';
  $('f-date').replaceChildren(el('option', { value: '', textContent: 'All dates' }), ...dates.map(d => el('option', { value: d, textContent: new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) })));
  $('f-date').value = filter.date;
  $('f-art').setAttribute('aria-pressed', filter.art); $('f-star').setAttribute('aria-pressed', filter.star);
  $('f-art').hidden = filter.kind === 'video';
  $('filterbar').hidden = !draft.photos.some(inTab);
}

// One thumbnail per photo: tap it to select, tap the star to highlight
const rethumbs = new Map(); // id -> { blob, url } smaller grid pictures waiting to be published
const slow = () => draft.photos.filter(p => !p.small && !pending.has(p.id));
$('speed').onclick = async () => {
  const todo = slow(); $('speed').disabled = true;
  let n = 0, failed = 0;
  for (const p of todo) {
    $('speed').textContent = `Shrinking ${++n} of ${todo.length}`;
    try {
      const r = await fetch(thumbURL(p)); if (!r.ok) throw 0;
      const src = URL.createObjectURL(await r.blob()), img = new Image(); img.src = src; await img.decode();
      const { blob } = await resize(img, 1080, .8); URL.revokeObjectURL(src);
      rethumbs.set(p.id, { blob, url: URL.createObjectURL(blob) });
      p.thumb = `photos/${p.id}-grid.jpg`; p.small = true;
    } catch { failed++; }
  }
  $('speed').disabled = false; render();
  toast(failed ? `${failed} could not be read. Try again in a minute.` : 'Done. Click Publish to put the faster pictures on your site.');
};

function card(p, extra) {
  const isNew = pending.has(p.id);
  const name = [p.title, p.tag, p.shot].filter(Boolean).join(', ') || 'Photo';
  const img = el('img', { alt: '', loading: 'lazy', src: isNew ? pending.get(p.id).url : rethumbs.get(p.id)?.url || thumbURL(p) });
  const pick = el('button', { className: 'pick', type: 'button', ariaLabel: 'Select ' + name }, img);
  pick.setAttribute('aria-pressed', picked.has(p.id));
  pick.dataset.id = p.id;
  pick.onclick = e => pickPhoto(p.id, e.shiftKey);
  const star = el('button', { className: 'star', type: 'button', ariaLabel: 'Highlight ' + name, textContent: p.starred ? '\u2605' : '\u2606' });
  star.setAttribute('aria-pressed', !!p.starred);
  star.onclick = () => { p.starred = !p.starred; render(); };
  // same kind of toggle as the star: on means it is a Photoshop graphic
  const art = el('button', { className: 'art', type: 'button', ariaLabel: 'Graphic: ' + name, title: 'Mark as graphic', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/></svg>' });
  art.setAttribute('aria-pressed', !!p.graphic);
  art.onclick = () => { if (p.graphic) delete p.graphic; else p.graphic = true; render(); };
  // videos get a mute toggle in that spot. It is a setting only, so the file is untouched
  const mute = el('button', { className: 'art', type: 'button', ariaLabel: 'Mute: ' + name, title: p.muted ? 'Unmute sound' : 'Mute sound', innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L13 19V5L7.500 9.5z"/><path d="${p.muted ? 'M16.500 9.500l5 5M21.500 9.500l-5 5' : 'M16.500 9a4 4 0 010 6M19 6.500a8 8 0 010 11'}"/></svg>` });
  mute.setAttribute('aria-pressed', !!p.muted);
  mute.onclick = () => { if (p.muted) delete p.muted; else p.muted = true; render(); };
  const info = [p.tag, p.shot && new Date(p.shot + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })].filter(Boolean).join(', ');
  const box = el('div', { className: 'card' + (isNew ? ' new' : '') }, pick, p.video ? mute : art, star, el('span', { className: 'info', textContent: (isNew ? 'New. ' : '') + (p.video ? (p.muted ? 'Video, muted. ' : 'Video. ') : '') + info }));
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
  $('speed').hidden = filter.kind === 'video' || !slow().length; $('speed').textContent = 'Speed up my site';
  const extra = duplicates();
  $('cards').replaceChildren(...sorted.map(p => card(p, extra.has(p.id))));
  $('empty').hidden = sorted.length > 0;
  $('empty').textContent = draft.photos.some(inTab) ? `No ${noun()} match these filters.` : `No ${noun()} yet. Add them in the Upload tab.`;
  $('lib-title').textContent = `Your ${noun()}`;
  $('lib-help').textContent = `Tap ${noun()} to select them, or click one and Shift-click another to select everything in between. Tap the star to highlight, or the ${filter.kind === 'video' ? 'speaker icon to mute its sound' : 'layers icon for a Photoshop graphic'}. Publish when you are done.`;
  $('selectall').hidden = !sorted.length;
  $('count').textContent = draft.photos.filter(p => !p.video).length || '';
  $('vcount').textContent = draft.photos.filter(p => p.video).length || '';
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
  if (live && !confirm(`Delete ${n} ${noun(n)}? They leave your site when you publish.`)) return;
  draft.photos = draft.photos.filter(p => !picked.has(p.id));
  picked.forEach(id => pending.delete(id)); picked.clear(); render();
};

// Edit: only the boxes you change are applied to the selected photos
$('editsel').onclick = () => {
  const many = chosen().length > 1, first = chosen()[0];
  const same = key => chosen().every(p => (p[key] || '') === (first[key] || '')) ? first[key] || '' : '';
  $('e-title').textContent = many ? `Edit ${picked.size} ${noun()}` : `Edit ${noun(1)}`;
  $('e-section').parentElement.hidden = filter.kind === 'video';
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
    if (changed('e-section') && $('e-section').value) { if ($('e-section').value === 'graphic' && !p.video) p.graphic = true; else delete p.graphic; }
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
  const dates = batch.dates = await Promise.all(files.map(f => isVideo(f) ? '' : shotDate(f))); // videos are always asked about
  const undated = files.filter((file, i) => !dates[i]);
  if (!undated.length) { waiting = null; return addFiles(files, dates); }
  const count = n => `${n} ${n === 1 ? 'file' : 'files'}`, rest = files.length - undated.length;
  $('d-title').textContent = `${count(undated.length)} with no date`;
  $('d-note').textContent = 'Pick the game date, or leave it blank.' + (rest ? ` The other ${count(rest)} already ${rest === 1 ? 'has its' : 'have their'} camera date.` : '');
  $('d-add').textContent = `Add ${count(files.length)}`;
  $('d-photos').replaceChildren(...undated.map(file => {
    if (isVideo(file)) return el('video', { src: URL.createObjectURL(file) + '#t=0.5', muted: true, preload: 'metadata', playsInline: true });
    const img = el('img', { src: URL.createObjectURL(file), alt: file.name });
    img.onload = img.onerror = () => URL.revokeObjectURL(img.src);
    return img;
  }));
  $('shot').value = '';
  // dates the camera saved on the rest of this batch: one tap if there is one, a list if there are more
  const others = [...new Set(dates.filter(Boolean))].sort().reverse(), named = d => calendar.text({ value: d });
  $('d-same').hidden = others.length !== 1;
  if (others.length === 1) {
    $('d-same').textContent = `Use date from other photos: ${named(others[0])}`;
    $('d-same').onclick = () => { $('shot').value = others[0]; $('dater').querySelector('form').requestSubmit($('d-add')); };
  }
  $('d-from-box').hidden = others.length < 2;
  $('d-from').replaceChildren(el('option', { value: '', textContent: 'Choose a date' }), ...others.map(d => el('option', { value: d, textContent: `${named(d)} (${count(dates.filter(x => x === d).length)})` })));
  $('d-from').value = '';
  $('d-from').onchange = () => { $('shot').value = $('d-from').value; syncFields(); };
  $('shot').onchange = () => { $('d-from').value = others.includes($('shot').value) ? $('shot').value : ''; syncFields(); };
  syncFields();
  $('dater').showModal();
}
$('d-cancel').onclick = () => $('dater').close();
$('dater').onclose = () => { waiting = null; };
$('dater').querySelector('form').onsubmit = () => {
  readyAudio();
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
        if (old.muted) copy.muted = true;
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

const isVideo = file => /^video\//.test(file.type) || /\.(mp4|m4v|mov)$/i.test(file.name);

// Phones write where a video was filmed into the file. Blank those parts, leaving every byte position as it was.
function cleanVideo(bytes) {
  const view = new DataView(bytes.buffer), name = i => String.fromCharCode(...bytes.subarray(i + 4, i + 8));
  const walk = (from, to) => {
    for (let i = from; i + 8 <= to;) {
      let size = view.getUint32(i), head = 8;
      if (size === 1) { size = Number(view.getBigUint64(i + 8)); head = 16; }
      if (size === 0) size = to - i;
      if (size < head || i + size > to) return;
      const type = name(i);
      if (type === 'udta' || type === 'meta' || type === 'uuid') { bytes.set([102, 114, 101, 101], i + 4); bytes.fill(0, i + head, i + size); }
      else if (type === 'moov' || type === 'trak' || type === 'mdia') walk(i + head, i + size);
      i += size;
    }
  };
  walk(0, bytes.length);
  return bytes;
}

// A still frame from the video, used as its cover
async function coverFrame(src) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  const wait = event => new Promise((ok, fail) => { const t = setTimeout(fail, 20000); v.addEventListener(event, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); fail(); }, { once: true }); });
  const ready = wait('loadeddata'); v.src = src; v.load(); await ready;
  const moved = wait('seeked'); v.currentTime = Math.min(1, (v.duration || 2) / 2); await moved;
  if (!v.videoWidth) throw new Error('no picture');
  const c = el('canvas', { width: v.videoWidth, height: v.videoHeight });
  c.getContext('2d').drawImage(v, 0, 0);
  const img = new Image(); img.src = c.toDataURL('image/jpeg', .92); await img.decode();
  return img;
}

// Videos over the limit are re-recorded smaller in the browser. This runs at playing speed.
const LIMIT = 50e6;
let audio; // started from a tap, which browsers require before they will handle sound
function readyAudio() { try { audio ||= new AudioContext(); audio.resume(); } catch {} }

async function shrinkVideo(file, src, progress) {
  const type = ['video/mp4;codecs="avc1.640028,mp4a.40.2"', 'video/mp4;codecs="avc1.4d0028,mp4a.40.2"', 'video/mp4;codecs="avc1.42E01E,mp4a.40.2"'].find(t => window.MediaRecorder?.isTypeSupported(t));
  if (!type) throw new Error('this browser cannot shrink videos');
  const v = el('video', { muted: true, playsInline: true, preload: 'auto', className: 'offscreen' }), c = el('canvas', { className: 'offscreen' });
  document.body.append(v, c);
  let recorder, sound, onHide;
  try {
    await new Promise((ok, fail) => { v.onloadeddata = ok; v.onerror = () => fail(new Error('could not be opened')); v.src = src; });
    // aim a little under the limit, never above what looks good at 1080p
    const bits = Math.min(10e6, LIMIT * .85 * 8 / v.duration - 192e3);
    if (!(bits >= 2.5e6)) throw new Error('too long to shrink');
    const k = Math.min(1, 1080 / Math.min(v.videoWidth, v.videoHeight), 1920 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * k / 2) * 2; c.height = Math.round(v.videoHeight * k / 2) * 2;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    const draw = () => g.drawImage(v, 0, 0, c.width, c.height);
    draw();
    const stream = c.captureStream();
    try { // the sound is fed straight into the recording, not out of the speakers
      const buffer = await audio.decodeAudioData(await file.arrayBuffer());
      const out = audio.createMediaStreamDestination();
      sound = audio.createBufferSource(); sound.buffer = buffer; sound.connect(out);
      stream.addTrack(out.stream.getAudioTracks()[0]);
    } catch { sound = null; } // a clip with no sound
    recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(bits), audioBitsPerSecond: 192000 });
    const parts = [];
    recorder.ondataavailable = e => parts.push(e.data);
    const stopped = new Promise((ok, fail) => { recorder.onstop = ok; recorder.onerror = () => fail(new Error('recording failed')); });
    let frames = 0;
    const frame = () => {
      if (v.ended) return;
      frames++; draw(); progress(Math.min(99, Math.round(v.currentTime / v.duration * 100)));
      v.requestVideoFrameCallback ? v.requestVideoFrameCallback(frame) : requestAnimationFrame(frame);
    };
    const ended = new Promise(ok => v.onended = ok);
    await v.play();
    recorder.start(1000); sound?.start(0, v.currentTime); frame();
    // switching tabs would freeze the picture, so everything waits until you are back
    onHide = () => {
      if (document.hidden) { v.pause(); recorder.pause(); audio.suspend(); }
      else { audio.resume(); recorder.resume(); v.play(); }
    };
    document.addEventListener('visibilitychange', onHide);
    await ended;
    recorder.stop(); await stopped;
    if (frames < v.duration * 20) throw new Error('came out choppy'); // better no video than a stuttering one
    const blob = new Blob(parts, { type: 'video/mp4' });
    if (!blob.size || blob.size > LIMIT) throw new Error('still too big');
    return blob;
  } finally {
    if (onHide) document.removeEventListener('visibilitychange', onHide);
    try { sound?.stop(); } catch {}
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    v.removeAttribute('src'); v.load(); v.remove(); c.remove();
  }
}

async function addFiles(files, days) {
  const bad = [], big = [];
  let shrunk = 0;
  $('files').disabled = true;
  let count = 0;
  for (const file of files) {
    $('progress').textContent = `Adding ${++count} of ${files.length}`;
    const src = URL.createObjectURL(file);
    try {
      const video = isVideo(file);
      let smaller;
      if (video && file.size > LIMIT) {
        try {
          smaller = await shrinkVideo(file, src, done => $('progress').textContent = `Shrinking video ${count} of ${files.length}: ${done}%. Keep this tab open and in front.`);
          shrunk++;
        } catch { big.push(`${file.name} (${Math.round(file.size / 1e6)} MB)`); URL.revokeObjectURL(src); continue; }
      }
      let img;
      if (video) img = await coverFrame(src); else { img = new Image(); img.src = src; await img.decode(); }
      const view = await resize(img, 2560, .88), thumb = await resize(img, 1080, .8);
      const ext = !smaller && /\.mov$/i.test(file.name) ? 'mov' : 'mp4';
      const original = video ? { blob: new Blob([cleanVideo(new Uint8Array(await (smaller || file).arrayBuffer()))], { type: ext === 'mov' ? 'video/quicktime' : 'video/mp4' }), ext }
        : await originalFile(file) || { blob: (await resize(img, Infinity, .97)).blob, ext: 'jpg' };
      if (original.blob.size > 70e6) throw new Error('too large');
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      const shot = days[count - 1], sha = await fingerprint(smaller ? file : original.blob);
      pending.set(id, { view: view.blob, original: original.blob, thumb: thumb.blob, url: URL.createObjectURL(thumb.blob) });
      draft.photos.push({ id, file: `photos/${id}.jpg`, thumb: `photos/${id}-small.jpg`, full: `photos/${id}-original.${original.ext}`, w: view.w, h: view.h, category: $('cat').value, tag: sportValue('tag'), title: '', starred: false, ...(video && { video: true }), small: true, shot, sha, date: new Date(file.lastModified).toISOString() });
    } catch { bad.push(file.name); }
    URL.revokeObjectURL(src);
  }
  $('progress').textContent = '';
  $('files').disabled = false;
  // jump to the new photos, ready to star and publish
  const fresh = draft.photos.slice(draft.photos.length - (files.length - bad.length - big.length));
  if (files.length > bad.length + big.length) { filter.kind = ''; show(fresh.every(p => p.video) ? 'video' : 'photo'); }
  else render();
  askDuplicates(draft.photos.slice(draft.photos.length - (files.length - bad.length - big.length)));
  if (big.length) toast(`Could not shrink ${big.join(', ')}. Export it at 1080p, about 10,000 kb/s, under 50 MB, and add it again.`);
  else if (!bad.length && shrunk) toast('Video shrunk to fit. Check it plays well, then publish.');
  if (!big.length && bad.length) toast(`Could not add ${bad.join(', ')}. Photos: JPEG or PNG under 70 MB. Videos: MP4 (H.264) under 50 MB.`);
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
    const shrunk = c.edited.filter(p => rethumbs.has(p.id)), old = [];
    for (const p of shrunk) {
      $('status').textContent = `Uploading smaller pictures ${shrunk.indexOf(p) + 1} of ${shrunk.length}`;
      const x = rethumbs.get(p.id);
      x.sha ||= await upload(x.blob);
      files.push(entry(p.thumb, x.sha));
      old.push(saved.photos.find(s => s.id === p.id).thumb);
    }
    $('status').textContent = 'Saving';
    for (let attempt = 1; ; attempt++) {
      const { head, json } = await latest();
      const next = merge(json, c);
      const here = new Set(json.photos.map(p => p.id));
      const deletions = c.removed.filter(p => here.has(p.id)).flatMap(p => [p.file, p.thumb, p.full].filter(Boolean).map(path => entry(path, null)));
      for (const p of json.photos) if (old.includes(p.thumb)) deletions.push(entry(p.thumb, null));
      const baseTree = (await gh(`/git/commits/${head}`)).tree.sha;
      const tree = await gh('/git/trees', { method: 'POST', body: { base_tree: baseTree, tree: [...files, ...deletions, { path: 'data/photos.json', mode: '100644', type: 'blob', content: JSON.stringify(next, null, 2) + '\n' }] } });
      const commit = await gh('/git/commits', { method: 'POST', body: { message: 'Update photos from Studio', tree: tree.sha, parents: [head] } });
      try { await gh(`/git/refs/heads/${branch}`, { method: 'PATCH', body: { sha: commit.sha } }); }
      catch (e) { if (e.status === 422 && attempt < 3) continue; throw e; }
      saved = next; draft = structuredClone(next);
      break;
    }
    // New thumbnails are readable from the repository right away
    pending.clear(); rethumbs.clear();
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
drop.addEventListener('drop', e => askDate([...e.dataTransfer.files].filter(f => f.type.startsWith('image/') || isVideo(f) || /\.hei[cf]$/i.test(f.name))));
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
