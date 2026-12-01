const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
let data, shots = [], art = [], clips = [], cat = 'all', tag = 'all', onlyStar = false, photoDay = '', artDay = '', clipDay = '', hero = 0, highlights = [], list = [], at = 0;

const catName = id => data.categories.find(c => c.id === id)?.name || '';
// "2026-10-16" shows as "Oct 16"; the year only appears once it is no longer the current one
function day(p) {
  if (!p.shot) return '';
  const d = new Date(p.shot + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}
const label = p => [p.title, p.tag].filter(Boolean).join(', ') || catName(p.category) + (p.video ? ' video' : p.graphic ? ' graphic' : ' photo');

function fitMark() {
  const m = $('mark'); m.style.fontSize = '100px';
  m.style.fontSize = 100 * m.parentElement.clientWidth / m.offsetWidth * .99 + 'px';
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let paused = calm;

// Slideshow timing comes from the progress bar animation, so pausing one pauses both
function showHero(i) {
  hero = (i + highlights.length) % highlights.length;
  [...$('stage').querySelectorAll('.slide')].forEach((s, n) => {
    const on = n === hero, front = s.querySelector('.front');
    // the picture being left fades out at the size it had reached, instead of snapping back
    if (on) front.style.transform = ''; else if (s.classList.contains('on')) front.style.transform = getComputedStyle(front).transform;
    if (on) s.querySelectorAll('img[data-src]').forEach(m => { m.src = m.dataset.src; delete m.dataset.src; });
    s.classList.toggle('on', on); s.tabIndex = on ? 0 : -1; s.setAttribute('aria-hidden', !on);
  });
  [...$('dots').children].forEach((d, n) => d.setAttribute('aria-current', n === hero));
  const p = highlights[hero], text = [p.title, p.tag, day(p)].filter(Boolean).join(', ');
  const cap = $('stage').querySelector('.caption');
  cap.textContent = text; cap.hidden = !text;
}

// Slideshow: starred photos only, the newest one from every sport. With three sports or fewer, Football then
// Basketball fill the extra places up to five. Graphics and videos stay out.
function slideshow() {
  // newest game date first, then newest upload
  const newest = (a, b) => (b.shot || b.date.slice(0, 10)).localeCompare(a.shot || a.date.slice(0, 10)) || b.date.localeCompare(a.date);
  const sorted = shots.filter(p => p.starred).sort(newest);
  // nothing starred yet: show the newest photo rather than an empty space
  if (!sorted.length) return [...shots].sort(newest).slice(0, 1);
  const bySport = new Map();
  for (const p of sorted) if (p.tag) bySport.has(p.tag) ? bySport.get(p.tag).push(p) : bySport.set(p.tag, [p]);
  if (!bySport.size) return sorted.slice(0, 5);
  const first = ['Football', 'Basketball'], rank = s => first.includes(s) ? first.indexOf(s) : first.length;
  const groups = [...bySport.keys()].sort((a, b) => rank(a) - rank(b)).map(s => bySport.get(s));
  const size = groups.length > 3 ? groups.length : Math.min(5, groups.flat().length);
  const out = [];
  for (let round = 0; out.length < size; round++)
    for (const g of groups) if (g[round] && out.length < size) out.push(g[round]);
  return out;
}

// A plain shuffle often bunches one sport together, so the grid is mixed: still random,
// but at most two of the same sport in a row while the other sports can keep up
function mix(items) {
  const bySport = new Map();
  for (const p of items) bySport.has(p.tag) ? bySport.get(p.tag).push(p) : bySport.set(p.tag, [p]);
  const out = [];
  while (out.length < items.length) {
    const rest = items.length - out.length;
    // two in a row at most; more only when one sport outnumbers the rest too far for that
    const big = Math.max(...[...bySport.values()].map(g => g.length));
    const cap = Math.max(2, Math.ceil(big / (rest - big + 1)));
    const last = out.at(-1)?.tag, run = out.length >= cap && out.slice(-cap).every(p => p.tag === last);
    let open = [...bySport].filter(([tag, g]) => g.length && !(run && tag === last));
    if (!open.length) open = [...bySport].filter(([, g]) => g.length);
    // a sport with far more photos left goes now, so it doesn't pile up at the end
    const urgent = open.find(([, g]) => g.length > cap * (rest - g.length));
    let n = Math.random() * open.reduce((sum, [, g]) => sum + g.length, 0);
    const [, group] = urgent || open.find(([, g]) => (n -= g.length) < 0) || open[0];
    out.push(group.shift()); // the list arrived shuffled, so the next one is a random one
  }
  return out;
}

function buildHero() {
  highlights = slideshow();
  if (!highlights.length) {
    $('stage').replaceChildren(el('div', { className: 'empty-stage' }, el('h2', { textContent: 'First photos coming soon' }), el('p', { textContent: 'Follow @riadflicks on Instagram in the meantime.' })));
    return;
  }
  const slides = highlights.map((p, i) => {
    const back = el('img', { className: 'back', alt: '' }), front = el('img', { className: 'front', alt: label(p) });
    back.dataset.src = p.thumb; front.dataset.src = p.file;
    const b = el('button', { className: 'slide', ariaLabel: 'Open ' + label(p) }, back, front);
    b.onclick = () => openBox(highlights, i);
    return b;
  });
  $('stage').replaceChildren(...slides, el('span', { className: 'caption' }));
  $('dots').replaceChildren(...highlights.map((p, i) => {
    const d = el('button', { ariaLabel: 'Show slide ' + (i + 1) }, el('span'));
    d.onclick = () => showHero(i); return d;
  }));
  $('bar').hidden = highlights.length < 2;
  setPaused(paused);
  showHero(0);
}

function setPaused(value) {
  paused = value;
  $('highlights').classList.toggle('paused', paused);
  $('pause').textContent = paused ? '\u25B6' : '\u275A\u275A';
  $('pause').setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
}

// Fade things in as they scroll into view, one after another
const seen = new IntersectionObserver(entries => entries.filter(e => e.isIntersecting).forEach((e, i) => {
  const t = e.target;
  t.style.transitionDelay = i * 70 + 'ms';
  t.classList.add('in'); seen.unobserve(t);
  setTimeout(() => t.style.transitionDelay = '', 1200 + i * 70);
}), { threshold: .08 });
document.querySelectorAll('.reveal').forEach(n => seen.observe(n));
setTimeout(() => {
  if (!document.querySelector('.tile.in, .reveal.in')) document.querySelectorAll('.tile, .reveal').forEach(n => n.classList.add('in'));
}, 2500);

function buildBand() {
  // only real tags from the photos, mixed with the brand name
  let words = [...new Set([...(data.sports || []), ...data.photos.map(p => p.tag).filter(Boolean)]), '@riadflicks', 'Riad Muallem'];
  while (words.length < 5) words = words.concat(words);
  $('track').replaceChildren(...words.concat(words).map(textContent => el('span', { textContent })));
}

// Photos glide to their new places when a filter changes (where the browser supports it)
// Only the pictures on screen (and just past it) take part, so the browser has a few to move instead of dozens,
// and the moving band of words is left out so it keeps running instead of freezing and jumping.
function nameVisible() {
  for (const t of document.querySelectorAll('.grid .tile[data-vt]')) {
    const r = t.getBoundingClientRect();
    t.style.viewTransitionName = r.bottom > -150 && r.top < innerHeight + 150 ? t.dataset.vt : '';
  }
}
function change(update, box) {
  const apply = () => { update(); render(true); box?.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); nameVisible(); };
  if (!document.startViewTransition || calm) return apply();
  nameVisible();
  const run = document.startViewTransition(apply);
  run.finished.finally(() => document.querySelectorAll('.grid .tile').forEach(t => t.style.viewTransitionName = ''));
}

function filterRow(box, items, current, pick) {
  box.replaceChildren(...items.map(([id, name]) => {
    const b = el('button', { textContent: name });
    b.setAttribute('aria-pressed', id === current);
    b.onclick = () => change(() => pick(id), box);
    return b;
  }));
  box.hidden = items.length < 3; // "All" plus one choice isn't a choice
}

// The photo grid shows a batch at a time; changing a filter starts again from the first batch
const BATCH = 30;
let shown = BATCH, view = '';
function showMore() {
  const from = shown; shown += BATCH;
  $('grid').append(...tiles(list, false, photoDay, pickPhotoDay, from, shown));
  $('more').hidden = list.length <= shown;
  if ($('more').hidden) $('grid').children[from]?.querySelector('.open').focus({ preventScroll: true });
}

// Graphics do the same, nine at a time
const ART_BATCH = 9;
let artShown = ART_BATCH, artView = '';
const artList = () => arrange(art).filter(p => !artDay || p.shot === artDay);
function showMoreArt() {
  const from = artShown, items = artList(); artShown += ART_BATCH;
  $('graphic-grid').append(...tiles(items, false, artDay, pickArtDay, from, artShown));
  $('more-art').hidden = items.length <= artShown;
  if ($('more-art').hidden) $('graphic-grid').children[from]?.querySelector('.open').focus({ preventScroll: true });
}

function render(instant) {
  const used = data.categories.filter(c => shots.some(p => p.category === c.id));
  filterRow($('cats'), [['all', 'All'], ...used.map(c => [c.id, c.name])], cat, v => { cat = v; tag = 'all'; });
  const inCat = shots.filter(p => cat === 'all' || p.category === cat);
  const sports = cat === 'all' || cat === 'sports' ? data.sports || [] : [];
  const tags = [...new Set([...sports, ...inCat.map(p => p.tag).filter(Boolean)])];
  filterRow($('tags'), [['all', 'All'], ...tags.map(t => [t, t])], tag, v => tag = v);
  list = arrange(shots).filter(p => (cat === 'all' || p.category === cat) && (tag === 'all' || p.tag === tag) && (!onlyStar || p.starred) && (!photoDay || p.shot === photoDay));
  const now = [cat, tag, onlyStar, photoDay].join('|');
  if (now !== view) { view = now; shown = BATCH; }
  $('grid').replaceChildren(...tiles(list, instant, photoDay, pickPhotoDay, 0, shown));
  $('more').hidden = list.length <= shown;
  dayMenu($('day'), inCat.filter(p => (tag === 'all' || p.tag === tag) && (!onlyStar || p.starred)).map(p => p.shot), photoDay, pickPhotoDay);
  if (artDay !== artView) { artView = artDay; artShown = ART_BATCH; }
  $('graphic-grid').replaceChildren(...tiles(artList(), instant, artDay, pickArtDay, 0, artShown));
  $('more-art').hidden = artList().length <= artShown;
  dayMenu($('art-day'), art.map(p => p.shot), artDay, pickArtDay);
  $('video-grid').replaceChildren(...tiles(arrange(clips).filter(p => !clipDay || p.shot === clipDay), instant, clipDay, pickClipDay));
  dayMenu($('clip-day'), clips.map(p => p.shot), clipDay, pickClipDay);
  $('note').hidden = list.length > 0;
  $('note').textContent = !shots.length ? 'No photos posted yet. Check back soon.' : tag !== 'all' && !inCat.some(p => p.tag === tag) ? `${tag} photos are coming soon.` : 'No photos match these filters. Choose a different one.';
}

// Pictures from the same game date are kept apart in the grids. There is one order for every size and every
// filter: changing size only moves pictures up or down, and a filter only takes pictures out and closes the gaps.
// That order is built so that Highlights alone, or one sport alone, also comes out with dates kept apart.
const arranged = new Map();
// rows are 1, 2, 3 or 5 wide, so these gaps are the pictures beside and above. Beside matters most.
const GAPS = [[1, 1000], [2, 100], [3, 100], [5, 50]];
function arrange(items) {
  const key = items.map(p => p.id).join();
  if (!arranged.has(key)) arranged.set(key, spaced(items));
  return arranged.get(key);
}
// With only a few dates showing, not every gap can be kept, so this takes the order with the fewest repeats
function spaced(items) {
  let best = [], low = Infinity;
  // a sport shot on a single date can't be spread out when it is shown on its own
  const dates = new Map();
  for (const p of items) if (p.tag && p.shot) dates.set(p.tag, (dates.get(p.tag) || new Set()).add(p.shot));
  for (let attempt = 0; attempt < 40 && low >= 50; attempt++) {
    const groups = new Map(), out = [];
    for (const p of items) { const d = p.shot || p.id; groups.has(d) ? groups.get(d).push(p) : groups.set(d, [p]); }
    let total = 0, star = ''; // date of the highlight placed last
    const sport = new Map(); // date of the picture placed last for each sport
    while (out.length < items.length) {
      const i = out.length;
      // a third picture of one sport in a row is only a tie-breaker
      const cost = p => GAPS.reduce((sum, [gap, weight]) => sum + (p.shot && out[i - gap]?.shot === p.shot ? weight : 0), 0)
        // who it would sit beside with only highlights showing, or only its sport
        + (p.starred && p.shot && p.shot === star ? 500 : 0)
        + (p.shot && dates.get(p.tag)?.size > 1 && sport.get(p.tag) === p.shot ? 500 : 0)
        + (p.tag && out[i - 1]?.tag === p.tag && out[i - 2]?.tag === p.tag ? 1 : 0);
      const open = [...groups.values()].filter(g => g.length).map(g => [g, cost(g[0])]);
      const min = Math.min(...open.map(o => o[1])), fit = open.filter(o => o[1] === min);
      // dates with more pictures left go more often, so one date doesn't pile up at the end
      let n = Math.random() * fit.reduce((sum, [g]) => sum + g.length ** 2, 0);
      const [group] = fit.find(([g]) => (n -= g.length ** 2) < 0) || fit[0];
      const next = group.shift();
      if (next.starred) star = next.shot;
      sport.set(next.tag, next.shot);
      out.push(next); total += min;
    }
    if (total < low) { low = total; best = out; }
  }
  return low >= 50 ? tidy(best, dates) : best;
}
// Clears up what is left over by trading places, keeping a trade only if it doesn't add repeats
function tidy(order, dates) {
  const score = () => {
    let total = 0, star = '';
    const sport = new Map(), at = [];
    order.forEach((p, i) => {
      let cost = GAPS.reduce((sum, [gap, weight]) => sum + (p.shot && order[i - gap]?.shot === p.shot ? weight : 0), 0)
        + (p.starred && p.shot && p.shot === star ? 500 : 0)
        + (p.shot && dates.get(p.tag)?.size > 1 && sport.get(p.tag) === p.shot ? 500 : 0);
      if (p.starred) star = p.shot;
      sport.set(p.tag, p.shot);
      if (cost) { total += cost; at.push(i); }
    });
    return { total, at };
  };
  let now = score();
  for (let tries = 0; tries < 4000 && now.at.length; tries++) {
    const i = now.at[Math.floor(Math.random() * now.at.length)], j = Math.floor(Math.random() * order.length);
    [order[i], order[j]] = [order[j], order[i]];
    const next = score();
    if (next.total <= now.total) now = next; else [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// Each tile holds two buttons: the photo itself, and its date (which filters to that day)
function tiles(items, instant, picked, pickDay, from = 0, to = items.length) {
  return items.slice(from, to).map((p, k) => {
    const i = from + k; // the viewer still steps through every photo that matches
    const open = el('button', { className: 'open', ariaLabel: 'Open ' + label(p) },
      el('span', { className: 'pic' }, el('img', { src: p.thumb, alt: label(p), width: p.w, height: p.h, loading: 'lazy' })));
    open.onclick = () => openBox(items, i);
    const b = el('div', { className: 'tile' }, open);
    if (p.video) open.firstChild.append(el('span', { className: 'play', ariaHidden: 'true' }));
    if (p.starred) open.firstChild.append(el('span', { className: 'badge', textContent: '★', title: 'Highlight' }));
    if (p.shot) {
      open.ariaLabel += ', ' + day(p);
      const d = el('button', { className: 'when', textContent: day(p), title: picked === p.shot ? 'Show every date' : 'Show only ' + day(p) });
      d.setAttribute('aria-pressed', picked === p.shot);
      d.onclick = () => pickDay(picked === p.shot ? '' : p.shot);
      b.append(d);
    }
    b.dataset.vt = 'p-' + p.id.replace(/[^\w-]/g, '');
    if (instant) b.classList.add('in'); else seen.observe(b);
    b.style.setProperty('--r', (p.w / p.h || 1.5).toFixed(4));
    return b;
  });
}

// Filter one section (photos or graphics) to a single day, keeping its heading in view
function pickDay(section, set, value) {
  const apply = () => {
    set(value); render(true);
    const top = $(section);
    if (top.getBoundingClientRect().top < 0) top.scrollIntoView({ behavior: 'instant' });
    const target = top.querySelector('.day-button');
    target?.focus({ preventScroll: true });
  };
  if (document.startViewTransition && !calm) document.startViewTransition(apply); else apply();
}
const pickPhotoDay = v => pickDay('work', x => photoDay = x, v);
const pickArtDay = v => pickDay('graphics', x => artDay = x, v);
const pickClipDay = v => pickDay('videos', x => clipDay = x, v);

// Game date menu, styled like the other filters. Newest date first.
function dayMenu(box, dates, value, pick) {
  const days = [...new Set([...dates, value].filter(Boolean))].sort().reverse();
  box.hidden = !value && days.length < 2;
  const name = d => d ? day({ shot: d }) : 'All dates';
  const button = el('button', { className: 'day-button', type: 'button', textContent: name(value) });
  button.setAttribute('aria-expanded', false);
  button.setAttribute('aria-label', 'Game date: ' + name(value));
  const menu = el('div', { className: 'day-list' }, ...['', ...days].map(d => {
    const b = el('button', { type: 'button', textContent: name(d) });
    b.setAttribute('aria-pressed', d === value);
    b.onclick = () => { toggle(false); pick(d); };
    return b;
  }));
  const toggle = open => { box.classList.toggle('open', open); button.setAttribute('aria-expanded', open); };
  button.onclick = () => toggle(!box.classList.contains('open'));
  box.onkeydown = e => { if (e.key === 'Escape') { toggle(false); button.focus(); } };
  box.onfocusout = e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) toggle(false); };
  box.classList.remove('open');
  box.replaceChildren(button, menu);
}
addEventListener('pointerdown', e => document.querySelectorAll('.day-menu.open').forEach(m => {
  if (!m.contains(e.target)) { m.classList.remove('open'); m.firstChild.setAttribute('aria-expanded', false); }
}));

let boxList = [];
function paint() {
  const p = boxList[at];
  const img = $('lb-img'), video = $('lb-video'); img.classList.remove('swap');
  video.pause(); video.hidden = !p.video; img.hidden = !!p.video;
  video.onvolumechange = null; video.muted = !!p.muted;
  // a video muted in the Studio stays muted, even from the player's own speaker button
  video.onvolumechange = () => { if (p.muted && !video.muted) video.muted = true; };
  if (p.video) {
    img.onload = null; video.poster = p.file; video.src = p.full; video.setAttribute('aria-label', label(p));
    video.play().catch(() => {}); // the play button is there if the browser waits for a tap
  } else { video.removeAttribute('src'); video.load(); }
  img.onload = () => {
    void img.offsetWidth; img.classList.add('swap');
    img.onload = null;
    if (!p.full) return;
    const sharp = new Image(); // swap in the full-resolution original once it has arrived
    sharp.onload = () => { if (boxList[at] === p && $('lb').open) img.src = p.full; };
    sharp.src = p.full;
  };
  if (!p.video) img.src = p.file; $('lb-img').alt = label(p);
  $('lb-cap').textContent = `${p.starred ? '★ ' : ''}${[label(p), day(p)].filter(Boolean).join(', ')} (${at + 1} of ${boxList.length})`;
}
const step = d => { at = (at + d + boxList.length) % boxList.length; paint(); };
function openBox(items, i) { boxList = items; at = i; paint(); $('lb').showModal(); document.body.style.overflow = 'hidden'; $('highlights').classList.add('paused'); }

$('lb').onclose = () => { $('lb-video').pause(); document.body.style.overflow = ''; $('highlights').classList.toggle('paused', paused); };
// fade out before closing, for both the button and the Escape key
function closeBox() {
  if (calm) return $('lb').close();
  $('lb').classList.add('closing');
  setTimeout(() => { $('lb').close(); $('lb').classList.remove('closing'); }, 450);
}
$('lb-close').onclick = closeBox;
$('lb').oncancel = e => { e.preventDefault(); closeBox(); };
$('lb-prev').onclick = () => step(-1);
$('lb-next').onclick = () => step(1);
$('lb').onkeydown = e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); };
let x0 = null;
$('lb').ontouchstart = e => x0 = e.touches.length === 1 ? e.touches[0].clientX : null;
$('lb').ontouchend = e => { const d = x0 === null ? 0 : e.changedTouches[0].clientX - x0; if (Math.abs(d) > 50) step(d > 0 ? -1 : 1); };
$('more').onclick = showMore;
$('more-art').onclick = showMoreArt;
$('prev').onclick = () => showHero(hero - 1);
$('next').onclick = () => showHero(hero + 1);
$('only-star').onclick = () => change(() => { onlyStar = !onlyStar; $('only-star').setAttribute('aria-pressed', onlyStar); });
// Visitors pick how big the photos are; their choice is remembered on their device
function setSize(size) {
  document.documentElement.dataset.size = size;
  $('sizes').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.set === size));
  try { localStorage.setItem('riadflicks-size', size); } catch {}
}
$('sizes').querySelectorAll('button').forEach(b => b.onclick = () => change(() => setSize(b.dataset.set), $('sizes')));
let startSize = 'm';
try { startSize = localStorage.getItem('riadflicks-size') || 'm'; } catch {}
setSize(['s', 'm', 'l'].includes(startSize) ? startSize : 'm');
$('pause').onclick = () => setPaused(!paused);
$('dots').addEventListener('animationend', () => showHero(hero + 1));
if (!calm && matchMedia('(pointer: fine)').matches) {
  $('frame').onpointermove = e => { const r = $('frame').getBoundingClientRect(); $('frame').style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5) * 3 + 'deg'); $('frame').style.setProperty('--rx', (.5 - (e.clientY - r.top) / r.height) * 3 + 'deg'); };
  $('frame').onpointerleave = () => { $('frame').style.removeProperty('--rx'); $('frame').style.removeProperty('--ry'); };
}
// The buttons that jump down the page glide there: a slow start and a soft landing, longer for longer trips.
// Scrolling, tapping or pressing a key takes over straight away.
let glide = 0;
const stopGlide = () => { if (!glide) return; cancelAnimationFrame(glide); glide = 0; document.documentElement.style.scrollBehavior = ''; };
['wheel', 'touchstart', 'mousedown', 'keydown'].forEach(type => addEventListener(type, stopGlide, { passive: true }));
function glideTo(target) {
  stopGlide();
  const root = document.documentElement, from = scrollY;
  // worked out on every frame, in case the page grows while moving
  const end = () => Math.max(0, Math.min(root.scrollHeight - innerHeight, target.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0)));
  const time = Math.min(1700, 750 + Math.abs(end() - from) * .12);
  let start;
  root.style.scrollBehavior = 'auto';
  const step = now => {
    start ??= now;
    const t = Math.min(1, (now - start) / time), e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    scrollTo(0, from + (end() - from) * e);
    if (t < 1) glide = requestAnimationFrame(step); else stopGlide();
  };
  glide = requestAnimationFrame(step);
}
document.addEventListener('click', e => {
  const link = e.target.closest?.('a[href^="#"]');
  const target = link && document.getElementById(link.getAttribute('href').slice(1));
  if (!target || calm || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  history.pushState(null, '', link.getAttribute('href'));
  glideTo(target);
});

$('year').textContent = new Date().getFullYear();
addEventListener('resize', fitMark);
document.fonts.ready.then(fitMark);

fetch('data/photos.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => {
  data = d;
  // a new random order on every visit, so different games are mixed together
  for (let i = data.photos.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [data.photos[i], data.photos[j]] = [data.photos[j], data.photos[i]];
  }
  clips = data.photos.filter(p => p.video); const stills = data.photos.filter(p => !p.video);
  shots = mix(stills.filter(p => !p.graphic)); art = stills.filter(p => p.graphic);
  $('videos').hidden = $('videos-link').hidden = !clips.length;
  const used = data.categories.filter(c => shots.some(p => p.category === c.id));
  if (used.length > 1) $('kind').textContent = used.map(c => c.name).join(', ') + ' photography';
  if (d.settings?.contact) $('contact-line').textContent = d.settings.contact;
  if (d.settings?.email) { $('mail').href = 'mailto:' + d.settings.email; $('mail').hidden = false; }
  $('star-filter').hidden = !shots.some(p => p.starred);
  $('graphics').hidden = $('graphics-link').hidden = !art.length;
  buildHero(); buildBand(); render();
  // lift the loading screen once the fonts, first slide and first row of pictures are ready
  const first = [$('stage').querySelector('.front'), ...[...$('grid').querySelectorAll('img')].slice(0, 6)].filter(Boolean);
  first.forEach(m => m.loading = 'eager');
  Promise.all([document.fonts.ready, ...first.map(m => m.decode().catch(() => {}))]).then(() => window.reveal?.());
}).catch(() => { window.reveal?.(); $('note').hidden = false; $('note').textContent = 'The photos could not load. Refresh the page to try again.'; });
