{
// ---------- small helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const money0 = n => (n < 0 ? '-' : '') + '$' + Math.abs(Math.round(n)).toLocaleString('en-US');
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const monday = d => { const x = new Date(d); x.setHours(0,0,0,0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const sum = (arr, f) => arr.reduce((t, x) => t + f(x), 0);
const load = (k, f) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f; } catch (e) { return f; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

const CATS = ['Rent', 'Groceries', 'Gas', 'Car', 'Food out', 'Phone & internet', 'Bills', 'Shopping', 'Gym', 'Fun', 'Other'];

// ---------- sample data (8 weeks of Amazon + Uber, plus spending) ----------
function sampleData() {
  const shifts = [], spend = [];
  const start = monday(new Date()); start.setDate(start.getDate() - 49);
  let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const day = (w, d) => { const x = new Date(start); x.setDate(x.getDate() + w * 7 + d); return x; };
  for (let w = 0; w < 8; w++) {
    for (const d of [0, 2, 4]) shifts.push({date: ymd(day(w, d)), job: 'Amazon', type: 'W2', hours: 10, pay: 176.67, miles: 0, costs: 0});
    for (const d of [5, 6]) { const h = 4 + Math.round(r() * 3); shifts.push({date: ymd(day(w, d)), job: 'Uber', type: '1099', hours: h, pay: +(h * (21 + r() * 9)).toFixed(2), miles: Math.round(h * (17 + r() * 6)), costs: 0}); }
    spend.push({date: ymd(day(w, 1)), amount: +(70 + r() * 45).toFixed(2), cat: 'Groceries', note: 'Giant'});
    spend.push({date: ymd(day(w, 5)), amount: +(42 + r() * 20).toFixed(2), cat: 'Gas', note: 'Shell'});
    spend.push({date: ymd(day(w, 3)), amount: +(18 + r() * 30).toFixed(2), cat: 'Food out', note: 'Chipotle'});
    if (w % 2) spend.push({date: ymd(day(w, 6)), amount: +(25 + r() * 60).toFixed(2), cat: 'Shopping', note: 'Amazon order'});
  }
  for (let w = 0; w < 8; w++) { const d = day(w, 0); for (let i = 0; i < 7; i++) { const x = new Date(d); x.setDate(x.getDate() + i);
    if (x.getDate() === 1) { spend.push({date: ymd(x), amount: 900, cat: 'Rent', note: 'Rent'}); spend.push({date: ymd(x), amount: 65, cat: 'Phone & internet', note: 'Phone bill'}); spend.push({date: ymd(x), amount: 29.99, cat: 'Gym', note: 'Gym membership'}); } } }
  const today = new Date();
  return {
    shifts: shifts.filter(e => parse(e.date) <= today).map((e, i) => ({...e, id: i + 1})),
    spend: spend.filter(e => parse(e.date) <= today).map((e, i) => ({...e, id: i + 1}))
  };
}

const first = sampleData();
let shifts = load('gig.shifts', null) || first.shifts;
let spend = load('gig.spend', null) || first.spend;
let cfg = Object.assign({county: 3.2, car: 0.25, irs: 0.70}, load('gig.cfg', {}));
let period = 'week';
// monthly budget per category, and saving goals
let budgets = load('gig.budgets', {Groceries: 400, 'Food out': 150, Gas: 220, Shopping: 150, Fun: 100});
let goals = load('gig.goals', [
  {id: 1, name: 'Emergency fund', target: 1000, saved: 250, date: ymd(new Date(new Date().getFullYear() + 1, 3, 1))},
  {id: 2, name: 'New tires', target: 450, saved: 80, date: ymd(new Date(new Date().getFullYear() + 1, 1, 15))}
]);

// ---------- tax engine (2026, single filer) ----------
const FED = [[12400, .10], [50400, .12], [105700, .22], [201775, .24], [256225, .32], [640600, .35], [Infinity, .37]];
const MD = [[1000, .02], [2000, .03], [3000, .04], [100000, .0475], [125000, .05], [150000, .0525], [250000, .055], [500000, .0575], [1000000, .0625], [Infinity, .065]];
const bracketTax = (x, table) => { let t = 0, low = 0; for (const [top, rate] of table) { if (x > low) t += (Math.min(x, top) - low) * rate; low = top; } return t; };

function taxRates() {
  if (!shifts.length) return {w2: .0765, p: .153 * .9235, yr: null};
  const earliest = shifts.reduce((m, e) => e.date < m ? e.date : m, shifts[0].date);
  const weeks = Math.max(1, Math.ceil((Date.now() - parse(earliest)) / 6048e5));
  const w2 = sum(shifts.filter(e => e.type === 'W2'), e => +e.pay) / weeks * 52;
  const profit = Math.max(0, sum(shifts.filter(e => e.type === '1099'), e => e.pay - e.miles * cfg.irs - e.costs)) / weeks * 52;
  const se = profit > 400 ? profit * .9235 * .153 : 0;
  const fica = w2 * .0765;
  const agi = w2 + profit - se / 2;
  const fed = bracketTax(Math.max(0, agi - 16100), FED);
  const mdTaxable = Math.max(0, agi - 3350 - 3200);
  const md = bracketTax(mdTaxable, MD);
  const local = mdTaxable * cfg.county / 100;
  const base = w2 + profit;
  const inc = base > 0 ? (fed + md + local) / base : 0;
  return {w2: .0765 + inc, p: (profit > 0 ? se / profit : 0) + inc, yr: {w2, profit, fica, se, fed, md, local, base}};
}
let rates = taxRates();

// what one shift is worth before and after tax
function calc(e) {
  const costs = e.miles * cfg.car + +e.costs;
  const taxable = e.type === '1099' ? Math.max(0, e.pay - e.miles * cfg.irs - e.costs) : +e.pay;
  const tax = taxable * (e.type === '1099' ? rates.p : rates.w2);
  const after = e.pay - tax;
  const keep = after - costs;
  return {tax, after, costs, keep, hr: e.hours > 0 ? keep / e.hours : 0};
}

// ---------- drawing the page ----------
function inPeriod(dateStr) {
  const d = parse(dateStr), now = new Date();
  if (period === 'week') return d >= monday(now);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

function render() {
  rates = taxRates();
  shifts.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  spend.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  const all = shifts.map(e => ({e, c: calc(e)}));

  // money flow for this week / month
  const ps = all.filter(x => inPeriod(x.e.date)), pp = spend.filter(x => inPeriod(x.date));
  const gross = sum(ps, x => +x.e.pay), tax = sum(ps, x => x.c.tax), spent = sum(pp, x => +x.amount);
  const left = gross - tax - spent, label = period === 'week' ? 'this week' : 'this month';
  $('flow').innerHTML = [
    [money0(gross), 'earned before tax', ''],
    [money0(tax), 'taxes (est.)', 'tax'],
    [money0(gross - tax), 'after tax', 'keep'],
    [money0(spent), 'spent', ''],
    [money0(left), left >= 0 ? 'left over' : 'over budget', left >= 0 ? 'keep' : 'tax']
  ].map(([v, l, c]) => `<div><b class="${c}">${v}</b><span>${l} <em>${label}</em></span></div>`).join('');

  // 8-week chart: before-tax column split into after tax + taxes, with spending marked
  const wk0 = monday(new Date()), weeks = [];
  for (let i = 7; i >= 0; i--) { const d = new Date(wk0); d.setDate(d.getDate() - i * 7); weeks.push(d); }
  const wd = weeks.map(w => {
    const end = new Date(w); end.setDate(end.getDate() + 7);
    const inW = s => { const d = parse(s); return d >= w && d < end; };
    const xs = all.filter(x => inW(x.e.date));
    return {w, after: sum(xs, x => x.c.after), tax: sum(xs, x => x.c.tax), spent: sum(spend.filter(x => inW(x.date)), x => +x.amount)};
  });
  const max = Math.max(1, ...wd.map(w => Math.max(w.after + w.tax, w.spent)));
  $('chart').innerHTML = wd.map(w => `<div class="col">
    <span class="v" style="bottom:calc(${(w.after + w.tax) / max * 100}% + 4px)">${w.after ? money0(w.after) : ''}</span>
    <i style="height:${w.after / max * 100}%;background:var(--keep)"></i>
    <i style="height:${w.tax / max * 100}%;background:var(--tax);order:-1"></i>
    ${w.spent ? `<span class="spent" style="bottom:${w.spent / max * 100}%" title="Spent ${money0(w.spent)}"></span>` : ''}
  </div>`).join('');
  $('wk').innerHTML = wd.map(w => `<span>${w.w.toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}</span>`).join('');
  const done = wd.slice(0, -1).filter(w => w.after);
  const avg = done.length ? sum(done, w => w.after) / done.length : 0, avgS = done.length ? sum(done, w => w.spent) / done.length : 0;
  $('chartTitle').textContent = avg ? `On average you take home ${money0(avg)} a week and spend ${money0(avgS)}` : 'Last 8 weeks';

  // spending by category
  const byCat = {}; pp.forEach(x => byCat[x.cat] = (byCat[x.cat] || 0) + +x.amount);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]), top = cats.length ? cats[0][1] : 1;
  $('catTitle').textContent = `Spending by category, ${label}`;
  $('cats').innerHTML = cats.length ? cats.map(([c, v]) => `<div class="cat"><span>${esc(c)}</span><span class="bar"><i style="width:${v / top * 100}%"></i></span><b>${money(v)}</b></div>`).join('') : `<p class="note">No spending logged ${label}.</p>`;

  // per-job summary
  const jobs = {};
  all.forEach(x => { const j = jobs[x.e.job] || (jobs[x.e.job] = {type: x.e.type, h: 0, pay: 0, after: 0, keep: 0, miles: 0}); j.h += +x.e.hours; j.pay += +x.e.pay; j.after += x.c.after; j.keep += x.c.keep; j.miles += +x.e.miles; });
  $('jobs').innerHTML = Object.entries(jobs).map(([n, j]) => `<div class="job"><h3>${esc(n)} <small style="font-weight:400;color:var(--mute)">${j.type === 'W2' ? 'W-2' : '1099'}</small></h3>
    <div class="rate keep">${money(j.h ? j.keep / j.h : 0)}<small style="font-size:15px;color:var(--mute)"> /hr kept</small></div>
    <p>${money(j.h ? j.pay / j.h : 0)}/hr before tax · ${money(j.h ? j.after / j.h : 0)}/hr after tax</p>
    <p>${Math.round(j.h)} h · ${money0(j.pay)} before tax${j.miles ? ' · ' + Math.round(j.miles) + ' mi' : ''}</p></div>`).join('') || '<p class="note">No shifts yet.</p>';
  $('jobList').innerHTML = Object.keys(jobs).map(n => `<option value="${esc(n)}">`).join('');

  // tables
  $('log').innerHTML = all.length ? all.map(({e, c}) => `<tr><td data-l="Date">${parse(e.date).toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'})}</td><td data-l="Job">${esc(e.job)} <small style="color:var(--mute)">${e.type === 'W2' ? 'W-2' : '1099'}</small></td><td class="n" data-l="Hours">${e.hours}</td><td class="n" data-l="Before tax">${money(+e.pay)}</td><td class="n tax" data-l="Taxes">${money(c.tax)}</td><td class="n" data-l="After tax">${money(c.after)}</td><td class="n" data-l="Costs">${c.costs ? money(c.costs) : '–'}</td><td class="n" data-l="You keep">${money(c.keep)}</td><td class="n keep" data-l="True $/hr"><b>${money(c.hr)}</b></td><td class="n" data-l=""><button class="x" data-shift="${e.id}" aria-label="Delete shift">Delete</button></td></tr>`).join('') : '<tr><td colspan="10" class="note">No shifts yet.</td></tr>';
  $('spendLog').innerHTML = spend.length ? spend.slice(0, 200).map(x => `<tr><td data-l="Date">${parse(x.date).toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'})}</td><td data-l="What for">${esc(x.note || '–')}</td><td data-l="Category">${esc(x.cat)}</td><td class="n" data-l="Amount">${money(+x.amount)}</td><td class="n" data-l=""><button class="x" data-spend="${x.id}" aria-label="Delete spending">Delete</button></td></tr>`).join('') : '<tr><td colspan="5" class="note">No spending yet.</td></tr>';

  // tax breakdown
  const y = rates.yr;
  $('taxBox').innerHTML = y ? [
    ['Projected yearly Amazon pay (W-2)', y.w2], ['Projected yearly Uber profit (1099)', y.profit],
    ['Social Security + Medicare on W-2', y.fica], ['Self-employment tax on Uber', y.se],
    ['Federal income tax', y.fed], ['Maryland state tax', y.md], ['County tax', y.local]
  ].map(([l, v], i) => `<div class="tax-row"${i === 1 ? ' style="border-bottom-color:var(--ink)"' : ''}><span>${l}</span><b>${money0(v)}</b></div>`).join('')
    + `<div class="tax-row total"><span>Total yearly tax (est.)</span><span class="tax">${money0(y.fica + y.se + y.fed + y.md + y.local)}</span></div>`
    + `<div class="tax-row"><span>Rate used on Amazon pay</span><b>${(rates.w2 * 100).toFixed(1)}%</b></div><div class="tax-row"><span>Rate used on Uber profit</span><b>${(rates.p * 100).toFixed(1)}%</b></div>` : '<p class="note">Log a shift to see your estimate.</p>';

  renderExtras(all);
  save('gig.shifts', shifts); save('gig.spend', spend); save('gig.cfg', cfg); save('gig.budgets', budgets); save('gig.goals', goals);
}

// ---------- shift form ----------
function preview() {
  const e = {type: $('fType').value, hours: +$('fHours').value, pay: +$('fPay').value, miles: +$('fMiles').value || 0, costs: +$('fCosts').value || 0};
  if (!e.pay || !e.hours) { $('prev').textContent = 'Fill in pay and hours to see before and after tax.'; return; }
  const c = calc(e);
  $('prev').innerHTML = `${money(e.pay)} before tax, <b class="tax">${money(c.tax)}</b> taxes, <b class="keep">${money(c.after)}</b> after tax. After costs you keep ${money(c.keep)} (${money(c.hr)}/hr).`;
}
const nextId = arr => Math.max(0, ...arr.map(x => x.id)) + 1;
$('fDate').value = $('sDate').value = ymd(new Date());
['fType', 'fHours', 'fPay', 'fMiles', 'fCosts'].forEach(id => $(id).addEventListener('input', preview));
$('fJob').addEventListener('change', () => { const m = shifts.find(s => s.job.toLowerCase() === $('fJob').value.trim().toLowerCase()); if (m) { $('fType').value = m.type; preview(); } });
$('f').addEventListener('submit', ev => {
  ev.preventDefault();
  shifts.push({id: nextId(shifts), date: $('fDate').value, job: $('fJob').value.trim(), type: $('fType').value, hours: +$('fHours').value, pay: +$('fPay').value, miles: +$('fMiles').value || 0, costs: +$('fCosts').value || 0});
  $('fHours').value = $('fPay').value = ''; $('fMiles').value = $('fCosts').value = 0; preview(); render();
});

// ---------- spending form ----------
// (the rows for adding several purchases at once are set up near the end of this file)
const tab = which => { $('f').hidden = which !== 'shift'; $('s').hidden = which !== 'spend'; $('tShift').classList.toggle('on', which === 'shift'); $('tSpend').classList.toggle('on', which === 'spend'); };
$('tShift').addEventListener('click', () => tab('shift'));
$('tSpend').addEventListener('click', () => tab('spend'));

// ---------- CSV import (Apple Card or any bank) ----------
function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); if (row.some(c => c.trim())) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell); if (row.some(c => c.trim())) rows.push(row);
  return rows;
}
const toYmd = s => { s = s.trim(); let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/); if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${pad(m[1])}-${pad(m[2])}`; } m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null; };
const APPLE_CAT = {grocery: 'Groceries', gas: 'Gas', restaurants: 'Food out', shopping: 'Shopping', entertainment: 'Fun', transportation: 'Car', utilities: 'Bills', health: 'Gym', airlines: 'Fun', hotels: 'Fun'};
$('csv').addEventListener('change', async () => {
  const file = $('csv').files[0]; if (!file) return;
  const rows = parseCSV(await file.text()); const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  const find = (...names) => head.findIndex(h => names.some(n => h.includes(n)));
  const iD = find('transaction date', 'date'), iA = find('amount'), iN = find('merchant', 'description', 'name'), iT = head.findIndex(h => h === 'type'), iC = find('category');
  if (iD < 0 || iA < 0) { $('csvMsg').textContent = 'Could not find Date and Amount columns in that file.'; return; }
  const nums = rows.map(r => parseFloat(String(r[iA]).replace(/[$,]/g, '')));
  const negSpend = iT < 0 && nums.filter(n => n < 0).length > nums.filter(n => n > 0).length;
  const seen = new Set(spend.map(x => x.date + '|' + (+x.amount).toFixed(2) + '|' + x.note));
  let added = 0, id = nextId(spend);
  rows.forEach((r, i) => {
    const date = toYmd(r[iD] || ''), n = nums[i]; if (!date || isNaN(n)) return;
    if (iT >= 0 && /payment|credit|refund|return/i.test(r[iT] || '')) return;
    const amt = negSpend ? -n : n; if (amt <= 0) return;
    const note = (r[iN] || '').trim(), raw = iC >= 0 ? (r[iC] || '').trim().toLowerCase() : '';
    const cat = APPLE_CAT[raw] || CATS.find(c => c.toLowerCase() === raw) || 'Other';
    const key = date + '|' + amt.toFixed(2) + '|' + note; if (seen.has(key)) return; seen.add(key);
    spend.push({id: id++, date, amount: +amt.toFixed(2), cat, note}); added++;
  });
  $('csvMsg').textContent = added ? `Added ${added} purchases. Change any category by deleting and re-adding it.` : 'No new purchases found in that file.';
  $('csv').value = ''; render();
});

// ---------- tables, period, settings ----------
document.addEventListener('click', ev => {
  const b = ev.target.closest('.x'); if (!b) return;
  if (b.dataset.shift) shifts = shifts.filter(s => s.id != b.dataset.shift);
  if (b.dataset.spend) spend = spend.filter(s => s.id != b.dataset.spend);
  render();
});
const setPeriod = p => { period = p; $('pWeek').classList.toggle('on', p === 'week'); $('pMonth').classList.toggle('on', p === 'month'); render(); };
$('pWeek').addEventListener('click', () => setPeriod('week'));
$('pMonth').addEventListener('click', () => setPeriod('month'));
const bindCfg = (id, k) => { $(id).value = cfg[k]; $(id).addEventListener('input', () => { const v = parseFloat($(id).value); if (!isNaN(v)) { cfg[k] = v; render(); preview(); } }); };
bindCfg('cCounty', 'county'); bindCfg('cCar', 'car'); bindCfg('cIrs', 'irs');
let armed = false;
$('clear').addEventListener('click', () => {
  if (!armed) { armed = true; $('clear').textContent = 'Tap again to delete everything'; setTimeout(() => { armed = false; $('clear').textContent = 'Clear all data'; }, 4000); return; }
  shifts = []; spend = []; goals = []; armed = false; $('clear').textContent = 'Clear all data'; render();
});
$('sample').addEventListener('click', () => { const d = sampleData(); shifts = d.shifts; spend = d.spend; render(); });

// ---------- purchases sent from the iPhone Shortcuts app ----------
// The shortcut opens: https://gia-pay-tracker.web.app/#add&amount=18.00&merchant=Giant
// The part after # never leaves the phone, so purchases are not sent to any server.
const GUESS = [[/giant|safeway|aldi|lidl|walmart|target|costco|food lion|wegmans|grocery|market/i, 'Groceries'],
  [/shell|exxon|bp|sunoco|royal farms|wawa|citgo|7-eleven|speedway|gas/i, 'Gas'],
  [/mcdonald|chicken|pizza|burger|chipotle|wendy|taco|subway|popeyes|kfc|starbucks|dunkin|restaurant|grill|cafe|uber eats|doordash/i, 'Food out'],
  [/verizon|t-mobile|at&t|comcast|xfinity|internet/i, 'Phone & internet'],
  [/planet fitness|la fitness|gym|fitness/i, 'Gym'],
  [/bge|electric|water|insurance|geico|progressive/i, 'Bills'],
  [/jiffy|autozone|car wash|parking|toll|mva/i, 'Car'],
  [/amazon|best buy|apple|nike|mall/i, 'Shopping'],
  [/netflix|spotify|cinema|movie|ticket/i, 'Fun']];
const guessCat = m => (GUESS.find(([re]) => re.test(m)) || [0, 'Other'])[1];
function addFromLink() {
  if (!location.hash.startsWith('#add')) return;
  const q = new URLSearchParams(location.hash.slice(1).replace(/^add&?/, ''));
  const amount = parseFloat(String(q.get('amount') || '').replace(/[^0-9.]/g, ''));
  const merchant = (q.get('merchant') || 'Card purchase').trim().slice(0, 80);
  history.replaceState(null, '', location.pathname);
  if (!(amount > 0)) return;
  const cat = guessCat(merchant);
  spend.push({id: nextId(spend), date: ymd(new Date()), amount: +amount.toFixed(2), cat, note: merchant});
  render(); tab('spend');
  $('csvMsg').textContent = `Added ${money(amount)} at ${merchant} (${cat}).`;
  $('s').scrollIntoView({block: 'start'});
}
window.addEventListener('hashchange', addFromLink);

// ---------- add several purchases at once ----------
// Each row is one purchase. Typing "what for" guesses the category,
// unless you picked a category yourself on that row.
const catOptions = CATS.map(c => `<option>${esc(c)}</option>`).join('');
function addRow(note = '', amount = '') {
  const row = document.createElement('div');
  row.className = 'srow';
  row.innerHTML = `<input class="rNote" placeholder="What for (Giant)" aria-label="What for">
    <input class="rAmt" type="number" step="0.01" min="0" placeholder="$0.00" aria-label="Amount" inputmode="decimal">
    <select class="rCat" aria-label="Category">${catOptions}</select>
    <button type="button" class="x rDel" aria-label="Remove row">✕</button>`;
  const n = row.querySelector('.rNote'), c = row.querySelector('.rCat');
  n.value = note; row.querySelector('.rAmt').value = amount;
  c.value = note ? guessCat(note) : 'Other';
  n.addEventListener('input', () => { if (!c.dataset.picked) c.value = guessCat(n.value); });
  c.addEventListener('change', () => c.dataset.picked = '1');
  row.querySelector('.rDel').addEventListener('click', () => { row.remove(); if (!$('sRows').children.length) addRow(); sumRows(); });
  $('sRows').appendChild(row);
  return row;
}
function sumRows() {
  const rows = [...$('sRows').children].filter(r => +r.querySelector('.rAmt').value > 0);
  const t = sum(rows, r => +r.querySelector('.rAmt').value);
  $('sTotal').textContent = rows.length ? `${rows.length} purchase${rows.length > 1 ? 's' : ''}, ${money(t)} total` : '';
  $('sGo').textContent = rows.length > 1 ? `Add all ${rows.length}` : 'Add spending';
}
$('sRows').addEventListener('input', sumRows);
$('sMore').addEventListener('click', () => addRow().querySelector('.rNote').focus());
// paste a list like "Giant 30.03" (one per line) and turn it into rows
$('sParse').addEventListener('click', () => {
  const lines = $('sList').value.split(/\n|,(?=\s*[^\d\s])/).map(l => l.trim()).filter(Boolean);
  let added = 0;
  [...$('sRows').children].forEach(r => { if (!r.querySelector('.rAmt').value && !r.querySelector('.rNote').value) r.remove(); });
  lines.forEach(l => { const m = l.match(/^(.*?)[\s:–-]*\$?\s*(\d+(?:\.\d{1,2})?)\s*$/); if (m && m[1].trim()) { addRow(m[1].trim(), m[2]); added++; } });
  if (!$('sRows').children.length) addRow();
  $('sList').value = ''; sumRows();
  $('csvMsg').textContent = added ? `Made ${added} rows. Check them, then tap Add.` : 'Write one purchase per line, like: Giant 30.03';
});
$('s').addEventListener('submit', ev => {
  ev.preventDefault();
  const rows = [...$('sRows').children].filter(r => +r.querySelector('.rAmt').value > 0);
  if (!rows.length) { $('csvMsg').textContent = 'Enter an amount first.'; return; }
  let id = nextId(spend);
  rows.forEach(r => spend.push({id: id++, date: $('sDate').value, amount: +(+r.querySelector('.rAmt').value).toFixed(2), cat: r.querySelector('.rCat').value, note: r.querySelector('.rNote').value.trim()}));
  $('csvMsg').textContent = `Added ${rows.length} purchase${rows.length > 1 ? 's' : ''}.`;
  $('sRows').innerHTML = ''; addRow(); sumRows(); render();
});
addRow(); addRow(); addRow();
// ---------- budgets, alerts, insights, saving plans, monthly report ----------
const monthKey = d => d.slice(0, 7);
const thisMonth = () => ymd(new Date()).slice(0, 7);
const monthName = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('en-US', {month: 'long', year: 'numeric'}); };
const prevMonth = k => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 2, 1); return ymd(d).slice(0, 7); };
const pct = n => Math.round(n * 100) + '%';

const FIXED = ['Rent', 'Phone & internet', 'Bills', 'Gym']; // paid once a month, not every day
function monthStats(all, k, maxDay = 31) {
  const inM = d => monthKey(d) === k && +d.slice(8, 10) <= maxDay;
  const sh = all.filter(x => inM(x.e.date)), sp = spend.filter(x => inM(x.date));
  const byCat = {}; sp.forEach(x => byCat[x.cat] = (byCat[x.cat] || 0) + +x.amount);
  const gross = sum(sh, x => +x.e.pay), tax = sum(sh, x => x.c.tax), spent = sum(sp, x => +x.amount), hours = sum(sh, x => +x.e.hours);
  return {gross, tax, after: gross - tax, spent, saved: gross - tax - spent, hours, keepHr: hours ? sum(sh, x => x.c.keep) / hours : 0, byCat};
}

function renderExtras(all) {
  const k = thisMonth(), now = new Date();
  const m = monthStats(all, k);
  const day = now.getDate(), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  // monitoring: budget bars + alerts
  const cats = CATS.filter(c => budgets[c] || m.byCat[c]);
  $('budTitle').textContent = `Monthly budgets, ${monthName(k).split(' ')[0]}`;
  $('budList').innerHTML = cats.map(c => {
    const spent = m.byCat[c] || 0, lim = budgets[c] || 0, r = lim ? spent / lim : 0;
    const state = !lim ? '' : r >= 1 ? 'over' : r >= .8 ? 'near' : '';
    return `<div class="bud ${state}"><div class="budtop"><span>${esc(c)}</span><span>${money0(spent)} of <input type="number" min="0" step="10" value="${lim || ''}" placeholder="no limit" data-bud="${esc(c)}" aria-label="${esc(c)} monthly budget"></span></div>
      <div class="bar"><i style="width:${Math.min(100, r * 100)}%"></i></div>
      <small>${!lim ? 'No limit set' : r >= 1 ? `Over by ${money0(spent - lim)}` : `${money0(lim - spent)} left · ${pct(r)} used, ${pct(day / days)} of the month gone`}</small></div>`;
  }).join('') || '<p class="note">No spending this month yet.</p>';

  const alerts = [];
  CATS.forEach(c => { const lim = budgets[c], sp = m.byCat[c] || 0; if (!lim) return;
    if (sp >= lim) alerts.push(['over', `${c} is over budget: ${money0(sp)} of ${money0(lim)}.`]);
    else if (sp >= lim * .8) alerts.push(['near', `${c} is at ${pct(sp / lim)} of its ${money0(lim)} budget with ${days - day} days left.`]); });
  const fixed = sum(FIXED, c => m.byCat[c] || 0);
  const paceSpend = day ? fixed + (m.spent - fixed) / day * days : 0, paceIncome = day ? m.after / day * days : 0;
  if (paceSpend > paceIncome && m.spent) alerts.push(['over', `At this pace you'll spend ${money0(paceSpend)} this month but take home only about ${money0(paceIncome)}.`]);
  $('alerts').innerHTML = alerts.map(([t, msg]) => `<div class="alert ${t}"><b>${t === 'over' ? 'Warning' : 'Heads up'}</b> ${esc(msg)}</div>`).join('');

  // smart insights
  const last30 = new Date(); last30.setDate(last30.getDate() - 30);
  const recentSp = spend.filter(x => parse(x.date) >= last30), recentSh = all.filter(x => parse(x.e.date) >= last30);
  const by30 = {}; recentSp.forEach(x => by30[x.cat] = (by30[x.cat] || 0) + +x.amount);
  const tot30 = sum(recentSp, x => +x.amount), top = Object.entries(by30).sort((a, b) => b[1] - a[1]).filter(([c]) => c !== 'Rent')[0];
  const jobs = {}; all.forEach(x => { const j = jobs[x.e.job] || (jobs[x.e.job] = {h: 0, keep: 0}); j.h += +x.e.hours; j.keep += x.c.keep; });
  const jr = Object.entries(jobs).map(([n, j]) => [n, j.h ? j.keep / j.h : 0]).sort((a, b) => b[1] - a[1]);
  const uberHr = (jobs.Uber && jobs.Uber.h) ? jobs.Uber.keep / jobs.Uber.h : (jr[0] ? jr[0][1] : 0);
  const wk0 = monday(new Date()), lefts = [];
  for (let i = 1; i <= 4; i++) { const a = new Date(wk0); a.setDate(a.getDate() - i * 7); const b = new Date(a); b.setDate(b.getDate() + 7);
    const inW = s => { const d = parse(s); return d >= a && d < b; };
    lefts.push(sum(all.filter(x => inW(x.e.date)), x => x.c.after) - sum(spend.filter(x => inW(x.date)), x => +x.amount)); }
  const avgLeft = sum(lefts, x => x) / 4;
  const ins = [];
  if (m.spent) ins.push(['Month pace', money0(paceSpend), `projected spending for ${monthName(k).split(' ')[0]}, counting bills once and everyday spending at your pace so far (${money0(m.spent)} in ${day} days).`]);
  if (top) ins.push(['Biggest habit', money0(top[1]), `on ${top[0].toLowerCase()} in the last 30 days, ${pct(top[1] / tot30)} of your spending${uberHr > 0 ? `. That's about ${Math.round(top[1] / uberHr)} hours of driving` : ''}.`]);
  if (jr.length > 1) ins.push(['Best-paying job', money(jr[0][1]) + '/hr', `kept at ${jr[0][0]}, vs ${money(jr[1][1])}/hr at ${jr[1][0]} after taxes and costs.`]);
  if (lefts.some(x => x)) ins.push([avgLeft >= 0 ? 'You could save' : 'Shortfall', money0(Math.abs(avgLeft)) + '/wk', avgLeft >= 0 ? 'left over on average over the last 4 weeks. Move part of it into a saving goal.' : 'more spent than earned per week on average over the last 4 weeks.']);
  const u = all.filter(x => x.e.type === '1099' && monthKey(x.e.date) === k);
  if (u.length) ins.push(['Tax to set aside', money0(sum(u, x => x.c.tax)), `from your ${monthName(k).split(' ')[0]} Uber earnings so far. Amazon already withholds yours.`]);
  $('insightList').innerHTML = ins.map(([t, big, txt]) => `<div class="ins"><span>${t}</span><b>${big}</b><p>${esc(txt)}</p></div>`).join('') || '<p class="note">Log some shifts and spending to get insights.</p>';

  // saving plans
  $('saveHint').textContent = avgLeft > 0 ? `You've had about ${money0(avgLeft)} left over each week lately. Here's what each goal needs.` : 'Set a goal and see how much to put away each week.';
  $('goalList').innerHTML = goals.map(g => {
    const wks = Math.max(1, Math.ceil((parse(g.date) - new Date()) / 6048e5)), need = Math.max(0, g.target - g.saved), per = need / wks, r = Math.min(1, g.saved / g.target);
    return `<div class="goal"><div class="budtop"><b>${esc(g.name)}</b><span>${money0(g.saved)} of ${money0(g.target)}</span></div>
      <div class="bar"><i style="width:${r * 100}%;background:var(--keep)"></i></div>
      <p>${need ? `Save <b>${money0(per)} a week</b> for ${wks} weeks to reach it by ${parse(g.date).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'})}.${avgLeft > 0 ? ` That's ${pct(per / avgLeft)} of what you usually have left.` : ''}` : 'Goal reached. Nice work.'}</p>
      <div class="grow"><input type="number" min="0" step="1" placeholder="$ amount" aria-label="Amount to add to ${esc(g.name)}" data-addto="${g.id}"><button type="button" data-addbtn="${g.id}">Add money</button><button type="button" class="x" data-delgoal="${g.id}">Delete</button></div></div>`;
  }).join('') || '<p class="note">No goals yet.</p>';

  // monthly report
  const months = [...new Set([...shifts.map(x => monthKey(x.date)), ...spend.map(x => monthKey(x.date)), k])].sort().reverse();
  const sel = $('repMonth'), cur = sel.value && months.includes(sel.value) ? sel.value : k;
  sel.innerHTML = months.map(x => `<option value="${x}">${monthName(x)}</option>`).join(''); sel.value = cur;
  // for the current month, compare with the same days of last month so it's fair
  const sameDays = cur === k ? day : 31;
  const A = monthStats(all, cur), B = monthStats(all, prevMonth(cur), sameDays);
  const rows = [['Earned before tax', 'gross', 1], ['Taxes (est.)', 'tax', -1], ['After tax', 'after', 1], ['Spent', 'spent', -1], ['Left over', 'saved', 1], ['Hours worked', 'hours', 0], ['Kept per hour', 'keepHr', 1]];
  const fmt = (key, v) => key === 'hours' ? Math.round(v) + ' h' : key === 'keepHr' ? money(v) : money0(v);
  $('repTitle').textContent = `Monthly report, ${monthName(cur)}`;
  $('repTable').innerHTML = `<thead><tr><th></th><th class="n">${monthName(cur).split(' ')[0]}</th><th class="n">${monthName(prevMonth(cur)).split(' ')[0]}${cur === k ? ` 1–${day}` : ''}</th><th class="n">Change</th></tr></thead><tbody>` +
    rows.map(([l, key, good]) => { const d = A[key] - B[key], cls = !good || !d || !B[key] ? '' : (d * good > 0 ? 'keep' : 'tax');
      return `<tr><td>${l}</td><td class="n"><b>${fmt(key, A[key])}</b></td><td class="n">${fmt(key, B[key])}</td><td class="n ${cls}">${B[key] ? (d >= 0 ? '+' : '') + fmt(key, d).replace('-', '−') : '–'}</td></tr>`; }).join('') + '</tbody>';
  const rc = Object.entries(A.byCat).sort((a, b) => b[1] - a[1]).slice(0, 6), rtop = rc.length ? rc[0][1] : 1;
  $('repCats').innerHTML = rc.map(([c, v]) => { const p = B.byCat[c] || 0, ch = p ? (v - p) / p : 0;
    return `<div class="cat"><span>${esc(c)}</span><span class="bar"><i style="width:${v / rtop * 100}%"></i></span><b>${money0(v)}${p ? ` <small class="${ch > 0 ? 'tax' : 'keep'}">${ch > 0 ? '▲' : '▼'}${pct(Math.abs(ch))}</small>` : ''}</b></div>`; }).join('') || '<p class="note">No spending this month.</p>';
  $('repNote').textContent = A.gross ? `You kept ${pct(Math.max(0, A.saved) / A.gross)} of what you earned before tax${cur === k ? ' so far this month' : ''}.` : '';
}

// budget inputs, goal buttons, report month
document.addEventListener('change', ev => {
  const b = ev.target.dataset && ev.target.dataset.bud; if (b === undefined) return;
  const v = parseFloat(ev.target.value); if (v > 0) budgets[b] = v; else delete budgets[b]; render();
});
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.dataset.addbtn) { const inp = document.querySelector(`[data-addto="${t.dataset.addbtn}"]`), v = parseFloat(inp.value); const g = goals.find(x => x.id == t.dataset.addbtn); if (g && v) { g.saved = +(g.saved + v).toFixed(2); render(); } }
  if (t.dataset.delgoal) { goals = goals.filter(x => x.id != t.dataset.delgoal); render(); }
});
$('repMonth').addEventListener('change', render);
$('gDate').value = ymd(new Date(new Date().getFullYear(), new Date().getMonth() + 6, 1));
$('g').addEventListener('submit', ev => {
  ev.preventDefault();
  goals.push({id: nextId(goals), name: $('gName').value.trim(), target: +$('gTarget').value, saved: +$('gSaved').value || 0, date: $('gDate').value});
  $('gName').value = $('gTarget').value = ''; $('gSaved').value = 0; render();
});

render();
addFromLink();
}
