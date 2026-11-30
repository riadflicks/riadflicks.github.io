// Dropdowns and a calendar in the site's own style. The ordinary select and date
// boxes stay in the page (hidden) and hold the values.
const syncers = [];
function syncFields() { syncers.forEach(f => f()); }

function field(input, build) {
  let box = input.parentElement;
  if (box.tagName === 'LABEL') { // a plain box, so taps inside the popup are not forwarded
    const div = document.createElement('div');
    div.className = ('field-label ' + box.className).trim(); div.append(...box.childNodes); box.replaceWith(div); box = div;
  }
  const title = box.firstChild.textContent.trim();
  const wrap = document.createElement('div'), button = document.createElement('button'), pop = document.createElement('div');
  wrap.className = 'field'; button.type = 'button'; button.className = 'field-button'; pop.className = 'pop';
  button.setAttribute('aria-expanded', false);
  wrap.append(button, pop); input.after(wrap); input.hidden = true; input.tabIndex = -1;
  const close = () => { wrap.classList.remove('open'); button.setAttribute('aria-expanded', false); };
  const show = () => { button.textContent = build.text(input); button.setAttribute('aria-label', title + ': ' + button.textContent); };
  const choose = value => {
    input.value = value; close(); show(); button.focus();
    input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  button.onclick = () => {
    if (wrap.classList.contains('open')) return close();
    document.querySelectorAll('.field.open').forEach(f => f.close());
    build.fill(pop, input, choose);
    wrap.classList.add('open'); button.setAttribute('aria-expanded', true);
    pop.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  wrap.close = close;
  wrap.onkeydown = e => { if (e.key === 'Escape' && wrap.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); close(); button.focus(); } };
  wrap.onfocusout = e => { if (e.relatedTarget && !wrap.contains(e.relatedTarget)) close(); };
  syncers.push(show); show();
}
addEventListener('pointerdown', e => document.querySelectorAll('.field.open').forEach(f => { if (!f.contains(e.target)) f.close(); }));

const make = (tag, props) => Object.assign(document.createElement(tag), props);

const dropdown = {
  text: s => s.selectedOptions[0]?.textContent || 'Mixed',
  fill(pop, select, choose) {
    pop.replaceChildren(...[...select.options].filter(o => !o.disabled).map(o => {
      const b = make('button', { type: 'button', className: 'option', textContent: o.textContent });
      b.setAttribute('aria-pressed', o.value === select.value);
      b.onclick = () => choose(o.value);
      return b;
    }));
  },
};

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const calendar = {
  text: i => i.value ? new Date(i.value + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Pick a date',
  fill(pop, input, choose) {
    const start = input.value ? new Date(input.value + 'T12:00:00') : new Date();
    let year = start.getFullYear(), month = start.getMonth();
    const head = make('div', { className: 'cal-head' }), grid = make('div', { className: 'cal-grid' }), foot = make('div', { className: 'cal-foot' });
    const name = make('strong', {});
    const arrow = (text, label, step) => {
      const b = make('button', { type: 'button', className: 'cal-arrow', textContent: text, ariaLabel: label });
      b.onclick = () => { const d = new Date(year, month + step, 1); year = d.getFullYear(); month = d.getMonth(); draw(); };
      return b;
    };
    const draw = () => {
      name.textContent = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const cells = [...'SMTWTFS'].map(textContent => make('span', { textContent }));
      for (let i = new Date(year, month, 1).getDay(); i > 0; i--) cells.push(make('i', {}));
      for (let n = 1; n <= new Date(year, month + 1, 0).getDate(); n++) {
        const value = iso(new Date(year, month, n));
        const b = make('button', { type: 'button', className: 'cal-day', textContent: n, ariaLabel: calendar.text({ value }) });
        b.dataset.day = value;
        b.setAttribute('aria-pressed', value === input.value);
        if (value === iso(new Date())) b.classList.add('today');
        b.onclick = () => choose(value);
        cells.push(b);
      }
      grid.replaceChildren(...cells);
      grid.classList.remove('turn'); void grid.offsetWidth; grid.classList.add('turn');
    };
    head.append(arrow('‹', 'Previous month', -1), name, arrow('›', 'Next month', 1));
    for (const [text, value] of [['Clear', ''], ['Today', iso(new Date())]]) {
      const b = make('button', { type: 'button', textContent: text });
      b.onclick = () => choose(value); foot.append(b);
    }
    pop.classList.add('cal');
    pop.replaceChildren(head, grid, foot); draw();
  },
};

document.querySelectorAll('select').forEach(s => field(s, dropdown));
document.querySelectorAll('input[type=date]').forEach(i => field(i, calendar));
