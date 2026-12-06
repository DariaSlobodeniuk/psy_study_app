// Навчання: розклад, завдання і прогрес. Дані лежать у data/data.json,
// а все, що ти змінюєш у додатку (статуси, свої завдання, посилання), зберігається на телефоні.

const $ = (s, el = document) => el.querySelector(s);
const view = $('#view');
const sheet = $('#sheet');

const DAYS = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', "п'ятниця", 'субота'];
const DAYS_SHORT = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const STATUS = ['Не почато', 'В процесі', 'Готово'];

// ---------- маскот ----------
// Котика намалювала River: шість настроїв у icons/cat/*.webp
const CAT = { happy: 'love', love: 'love', question: 'question', sleepy: 'sleepy', excited: 'excited', sad: 'sad', proud: 'proud' };
function mascot(mood = 'happy', cls = '') {
  const m = CAT[mood] || 'love';
  return `<img class="mascot cat cat-${m} ${cls}" src="icons/cat/${m}.webp" alt="" aria-hidden="true" draggable="false">`;
}

// ---------- збережений стан ----------
const store = {
  get(key, def) { try { const v = localStorage.getItem('study:' + key); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(key, val) { try { localStorage.setItem('study:' + key, JSON.stringify(val)); } catch {} },
};
const state = {
  tab: store.get('tab', 'today'),
  week: 0,
  filter: store.get('filter', 'all'),
  showDone: store.get('showDone', false),
  status: store.get('status', {}),
  custom: store.get('custom', []),
  links: store.get('links', {}),
  notified: store.get('notified', {}),
  steps: store.get('steps', {}),
  read: store.get('read', {}),
  cards: store.get('cards', {}),
  plans: store.get('plans', {}),
  budget: store.get('budget', 60),
  learnFilter: store.get('learnFilter', 'all'),
  program: store.get('program', 'all'),
  profile: store.get('profile', null), // 'knu' — лише Каразін, 'all' — Каразін і УКУ
  quizRes: store.get('quizRes', {}),
  scaleRes: store.get('scaleRes', {}),
  testMode: store.get('testMode', 'quiz'), // 'quiz' — питання до лекцій, 'scales' — скринінгові шкали
  techGroup: store.get('techGroup', 'all'),
  scale: null,
  reading: null,
  deck: null,
  quiz: null,
};
let DATA = null;
let LEARN = [];
let QUIZ = {};
let SCALES = [];
let TECH = { groups: [], items: [] };
const cache = {};

// ---------- дати ----------
const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const at = (date, time) => { const d = parseDate(date); const [h, m] = time.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = d => addDays(d, -((d.getDay() + 6) % 7));
const daysUntil = s => Math.round((parseDate(s) - today()) / 864e5);
const fmtDay = d => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
const fmtShort = s => { const d = parseDate(s); return `${d.getDate()}.${pad(d.getMonth() + 1)}`; };

function dueLabel(s) {
  const n = daysUntil(s);
  if (n < 0) return { text: `прострочено на ${-n} дн.`, cls: 'over' };
  if (n === 0) return { text: 'сьогодні', cls: 'over' };
  if (n === 1) return { text: 'завтра', cls: 'soon' };
  if (n <= 7) return { text: `через ${n} дн. (${fmtShort(s)})`, cls: 'soon' };
  return { text: `до ${fmtShort(s)}`, cls: '' };
}
function until(ms) {
  const m = Math.round(ms / 6e4);
  if (m < 60) return `${m} хв`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return r ? `${h} год ${r} хв` : `${h} год`;
  const d = Math.round(h / 24);
  return `${d} дн.`;
}

// ---------- дані ----------
const subj = id => DATA.subjects.find(s => s.id === id) || { short: 'Інше', name: 'Інше', color: '#cbbfe0' };
function derivedStatus(t) {
  if (state.status[t.id] !== undefined) return state.status[t.id];
  const steps = t.steps || [];
  const done = steps.filter(s => state.steps[s.id]).length;
  if (steps.length && done === steps.length) return 2;
  return done ? 1 : 0;
}
const allTasks = () => [...DATA.tasks, ...state.custom].map(t => ({ ...t, st: derivedStatus(t) }));
const lesson = id => LEARN.find(l => l.id === id);
// Що показувати: обидві програми або лише одну (Каразін чи УКУ)
const inProg = id => state.program === 'all' || subj(id).program === state.program;
const V = {
  subjects: () => DATA.subjects.filter(s => inProg(s.id)),
  events: () => DATA.events.filter(e => inProg(e.subject)),
  tasks: () => allTasks().filter(t => inProg(t.subject)),
  milestones: () => (DATA.milestones || []).filter(m => inProg(m.subject)),
  learn: () => LEARN.filter(l => l.kind !== 'test' && inProg(l.subject)),
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function eventsOn(dateStr) {
  return V.events().filter(e => e.date === dateStr).sort((a, b) => a.start.localeCompare(b.start));
}
function nextEvent() {
  const now = new Date();
  return V.events()
    .map(e => ({ e, s: at(e.date, e.start), f: at(e.date, e.end) }))
    .filter(x => x.f > now)
    .sort((a, b) => a.s - b.s)[0];
}

// ---------- шматки інтерфейсу ----------
function eventHTML(e, opts = {}) {
  const s = subj(e.subject);
  const now = new Date();
  const st = at(e.date, e.start), fn = at(e.date, e.end);
  const cls = now >= st && now < fn ? 'now' : (fn < now ? 'past' : '');
  const link = state.links[e.subject];
  const title = e.subject === 'mil' ? e.title : `${e.type}`;
  return `<div class="card event ${cls}" style="--c:${s.color}">
    <div class="time">${e.start}<small>${e.end}</small></div>
    <div class="body">
      <div class="subj">${esc(s.short)}</div>
      <div class="meta">${esc(title)} · ${esc(e.format)}${e.subject !== 'mil' ? ' · ' + esc(s.teacher) : ''}</div>
      ${link && e.format === 'Zoom' && cls !== 'past' ? `<a class="join" href="${esc(link)}" target="_blank" rel="noopener">Приєднатися в Zoom →</a>` : ''}
      ${opts.date ? `<div class="meta">${fmtDay(parseDate(e.date))}</div>` : ''}
    </div>
  </div>`;
}

function taskHTML(t) {
  const s = subj(t.subject);
  const due = t.deadline ? dueLabel(t.deadline) : null;
  const ck = ['', 'progress', 'done'][t.st];
  return `<div class="card task ${t.st === 2 ? 'done' : ''}" data-task="${t.id}">
    <button class="check ${ck}" data-cycle="${t.id}" aria-label="Змінити статус: ${STATUS[t.st]}">${t.st === 2 ? '✓' : ''}</button>
    <div>
      <div class="title ${t.priority === 'Високий' && t.st !== 2 ? 'prio-high' : ''}">${esc(t.title)}</div>
      <div class="row">
        <span class="chip" style="--c:${s.color}"><span class="dot"></span>${esc(s.short)}</span>
        ${due && t.st !== 2 ? `<span class="due ${due.cls}">${due.text}</span>` : ''}
        ${!t.deadline && t.st !== 2 ? '<span class="small muted">без дати</span>' : ''}
        ${t.st === 1 ? '<span class="small" style="color:var(--warn)">в процесі</span>' : ''}
      </div>
      ${t.steps && t.steps.length && t.st !== 2 ? `<div class="mini" title="кроки"><span style="width:${t.steps.filter(s => state.steps[s.id]).length / t.steps.length * 100}%"></span></div>` : ''}
    </div>
  </div>`;
}

function cheer(text, mood = 'happy') {
  return `<div class="cheer">${mascot(mood)}<div>${text}</div></div>`;
}

// ---------- екрани ----------
function renderToday() {
  const t = today();
  const now = new Date();
  const ev = eventsOn(iso(t));
  const nx = nextEvent();
  const tasks = V.tasks().filter(x => x.st !== 2);
  const dated = tasks.filter(x => x.deadline && daysUntil(x.deadline) <= 14).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const inProgress = tasks.filter(x => x.st === 1 && !dated.includes(x));
  const ms = V.milestones().filter(m => daysUntil(m.date) >= 0 && daysUntil(m.date) <= 21);
  const h = now.getHours();
  const hi = h < 12 ? 'Доброго ранку' : h < 18 ? 'Гарного дня' : 'Добрий вечір';

  let html = `<p class="muted" style="margin:0 4px 12px">${hi}! Сьогодні ${DAYS[t.getDay()]}, ${fmtDay(t)}.</p>`;

  if (nx) {
    const s = subj(nx.e.subject);
    const live = now >= nx.s;
    html += `<div class="card hero">
      <div class="label">${live ? 'Зараз іде' : 'Наступне заняття'}</div>
      <div class="big">${esc(s.short)}</div>
      <div class="countdown">${nx.e.subject === 'mil' ? esc(nx.e.title) + '<br>' : ''}${DAYS[nx.s.getDay()]}, ${fmtDay(nx.s)}, ${nx.e.start}–${nx.e.end}
        · ${live ? 'закінчиться через ' + until(nx.f - now) : 'через ' + until(nx.s - now)}</div>
    </div>`;
  }

  html += planHTML();
  html += `<div class="section-title">Заняття сьогодні</div>`;
  html += ev.length ? `<div class="stack">${ev.map(e => eventHTML(e)).join('')}</div>` : cheer('Сьогодні занять немає. Можна видихнути 🌸', 'sleepy');

  if (ms.length) {
    html += `<div class="section-title">Важливі дати</div><div class="stack">` + ms.map(m => {
      const s = subj(m.subject); const n = daysUntil(m.date);
      return `<div class="card" style="display:flex;gap:10px;align-items:center"><span class="dot" style="--c:${s.color};width:12px;height:12px"></span>
        <div><b>${esc(m.title)}</b><div class="small muted">${fmtDay(parseDate(m.date))} · ${n === 0 ? 'сьогодні' : 'через ' + n + ' дн.'}</div></div></div>`;
    }).join('') + `</div>`;
  }

  html += `<div class="section-title">Дедлайни на два тижні</div>`;
  html += dated.length ? `<div class="stack">${dated.map(taskHTML).join('')}</div>` : `<div class="card empty">Найближчими днями нічого здавати не треба ✨</div>`;
  const doneSoon = V.tasks().filter(x => x.st === 2 && x.deadline && daysUntil(x.deadline) >= -3 && daysUntil(x.deadline) <= 14);
  if (doneSoon.length) html += `<div class="small muted" style="margin:14px 4px 8px">Позначені виконаними. Якщо помилилась, натисни на галочку, і завдання повернеться.</div><div class="stack">${doneSoon.map(taskHTML).join('')}</div>`;

  if (inProgress.length) html += `<div class="section-title">Ти зараз робиш</div><div class="stack">${inProgress.map(taskHTML).join('')}</div>`;

  const undated = tasks.filter(x => !x.deadline).length;
  if (undated) html += `<p class="small muted" style="margin:14px 4px">Ще ${undated} завдань без дати, вони у вкладці «Завдання».</p>`;
  return html;
}

function renderSchedule() {
  const mon = addDays(mondayOf(today()), state.week * 7);
  const sun = addDays(mon, 6);
  const label = state.week === 0 ? 'Цей тиждень' : state.week === 1 ? 'Наступний тиждень' : state.week === -1 ? 'Минулий тиждень' : `${fmtDay(mon)} – ${fmtDay(sun)}`;
  let html = `<div class="weeknav">
    <button data-week="-1" aria-label="Попередній тиждень">‹</button>
    <div class="label">${label}<div class="small muted">${fmtDay(mon)} – ${fmtDay(sun)}</div></div>
    <button data-week="1" aria-label="Наступний тиждень">›</button></div>`;
  let any = false;
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i), ds = iso(d);
    const ev = eventsOn(ds);
    const dl = V.tasks().filter(t => t.deadline === ds && t.st !== 2);
    const ms = V.milestones().filter(m => m.date === ds);
    if (!ev.length && !dl.length && !ms.length) continue;
    any = true;
    html += `<div class="day-head ${ds === iso(today()) ? 'today' : ''}"><b>${DAYS[d.getDay()]}, ${fmtDay(d)}</b><span class="small muted">${ev.length ? ev.length + ' зан.' : ''}</span></div><div class="stack">`;
    html += ev.map(e => eventHTML(e)).join('');
    html += ms.map(m => `<div class="card small">📍 ${esc(m.title)}</div>`).join('');
    html += dl.map(taskHTML).join('');
    html += `</div>`;
  }
  if (!any) html += cheer('На цьому тижні в розкладі порожньо', 'sleepy');
  if (state.week !== 0) html += `<p style="text-align:center;margin-top:18px"><button class="btn ghost" data-week="0">До цього тижня</button></p>`;
  return html;
}

function renderTasks() {
  const list = V.tasks();
  const used = V.subjects().filter(s => list.some(t => t.subject === s.id));
  let html = used.length < 2 ? '' : `<div class="filters">
    <button data-filter="all" class="${state.filter === 'all' ? 'on' : ''}">Усі</button>
    ${used.map(s => `<button data-filter="${s.id}" class="${state.filter === s.id ? 'on' : ''}">${esc(s.short)}</button>`).join('')}
  </div>`;
  let items = list.filter(t => state.filter === 'all' || t.subject === state.filter);
  const open = items.filter(t => t.st !== 2);
  const done = items.filter(t => t.st === 2);
  const dated = open.filter(t => t.deadline).sort((a, b) => a.deadline.localeCompare(b.deadline));
  const undated = open.filter(t => !t.deadline).sort((a, b) => (a.priority === 'Високий' ? 0 : 1) - (b.priority === 'Високий' ? 0 : 1));

  if (dated.length) html += `<div class="section-title">З дедлайном</div><div class="stack">${dated.map(taskHTML).join('')}</div>`;
  if (undated.length) html += `<div class="section-title">До сесії, дата ще невідома</div><div class="stack">${undated.map(taskHTML).join('')}</div>`;
  if (!open.length) html += cheer('Усе зроблено! Ти молодець 💜', 'excited');
  if (done.length) {
    html += `<div class="section-title" style="display:flex;justify-content:space-between;align-items:center">Зроблено (${done.length})
      <button class="icon-btn small" data-toggle-done>${state.showDone ? 'сховати' : 'показати'}</button></div>`;
    if (state.showDone) html += `<div class="stack">${done.map(taskHTML).join('')}</div>`;
  }
  html += `<p class="small muted" style="margin:16px 4px">Натисни кружечок, щоб змінити статус: не почато → в процесі → готово.</p>`;
  html += `<button class="btn fab" data-add aria-label="Додати завдання">+</button>`;
  return html;
}

function renderProgress() {
  const list = V.tasks();
  const total = list.length, done = list.filter(t => t.st === 2).length, prog = list.filter(t => t.st === 1).length;
  let html = `<div class="stats">
    <div class="card stat"><b>${done}</b><span>готово</span></div>
    <div class="card stat"><b>${prog}</b><span>в процесі</span></div>
    <div class="card stat"><b>${total - done - prog}</b><span>не почато</span></div></div>`;

  const lect = V.learn().filter(l => l.kind !== 'qa');
  const qa = V.learn().filter(l => l.kind === 'qa');
  const stepsAll = V.tasks().flatMap(t => t.steps || []);
  html += `<div class="stats" style="margin-top:8px">
    <div class="card stat"><b>${stepsAll.filter(s => state.steps[s.id]).length}</b><span>кроків з ${stepsAll.length}</span></div>
    <div class="card stat"><b>${lect.filter(l => state.read[l.id]).length}</b><span>конспектів з ${lect.length}</span></div>
    <div class="card stat"><b>${qa.reduce((a, l) => a + cardsKnown(l.id), 0)}</b><span>карток з ${qa.reduce((a, l) => a + l.count, 0)}</span></div></div>`;
  const ql = quizLessons(), qd = ql.filter(l => state.quizRes[l.id]);
  if (ql.length) html += `<div class="stats" style="margin-top:8px">
    <div class="card stat"><b>${qd.length}</b><span>тестів з ${ql.length}</span></div>
    <div class="card stat"><b>${qd.length ? Math.round(qd.reduce((a, l) => a + state.quizRes[l.id].best, 0) / qd.length) + '%' : '—'}</b><span>середній найкращий</span></div>
    <div class="card stat"><b>${ql.filter(l => (state.quizRes[l.id]?.best || 0) >= 80).length}</b><span>на 80%+</span></div></div>`;

  // навчання: прочитане і тести
  html += learnProgressHTML();

  // прогрес по предметах
  html += `<div class="section-title">Завдання по предметах</div><div class="card">`;
  for (const s of V.subjects()) {
    const ts = list.filter(t => t.subject === s.id);
    if (!ts.length) continue;
    const d = ts.filter(t => t.st === 2).length, p = ts.filter(t => t.st === 1).length;
    html += `<div class="bar-row"><span>${esc(s.short)}</span>
      <div class="bar"><span style="width:${d / ts.length * 100}%;background:${s.color}"></span><span style="width:${p / ts.length * 100}%;background:${s.color};opacity:.4"></span></div>
      <span class="n">${d}/${ts.length}</span></div>`;
  }
  html += `<div class="legend"><span><i style="background:var(--accent)"></i>готово</span><span><i style="background:var(--accent);opacity:.4"></i>в процесі</span></div></div>`;

  // навантаження по тижнях: години занять
  const start = addDays(mondayOf(today()), -21);
  const weeks = [];
  for (let w = 0; w < 10; w++) {
    const a = addDays(start, w * 7), b = addDays(a, 7);
    const per = {};
    let sum = 0;
    for (const e of V.events()) {
      const d = parseDate(e.date);
      if (d >= a && d < b) {
        const hrs = (at(e.date, e.end) - at(e.date, e.start)) / 36e5;
        per[e.subject] = (per[e.subject] || 0) + hrs; sum += hrs;
      }
    }
    weeks.push({ a, per, sum, cur: w === 3 });
  }
  const max = Math.max(4, ...weeks.map(w => w.sum));
  html += `<div class="section-title">Години занять по тижнях</div><div class="card"><div class="load">` +
    weeks.map(w => `<div class="col ${w.cur ? 'cur' : ''}" title="${w.sum.toFixed(1)} год">
      <small>${w.sum ? Math.round(w.sum) : ''}</small>
      <div class="stackbar" style="height:${w.sum / max * 100}%">${Object.entries(w.per).map(([k, v]) => `<span style="height:${v / w.sum * 100}%;background:${subj(k).color}"></span>`).join('')}</div>
      <small>${w.a.getDate()}.${pad(w.a.getMonth() + 1)}</small></div>`).join('') +
    `</div><div class="legend">${V.subjects().filter(s => V.events().some(e => e.subject === s.id)).map(s => `<span><i style="background:${s.color}"></i>${esc(s.short)}</span>`).join('')}</div>
    <p class="small muted" style="margin:10px 0 0">Тиждень, у якому ти зараз, виділено. Сесія Каразіна в розкладі поки лише одна, бо дат наступної ще немає.</p></div>`;

  // курс УКУ
  const mil = state.program === 'knu' ? [] : DATA.events.filter(e => e.subject === 'mil');
  const now = new Date();
  for (const st of [1, 2]) {
    const ls = mil.filter(e => e.stage === st);
    if (!ls.length) continue;
    const past = ls.filter(e => at(e.date, e.end) < now).length;
    html += `${st === 1 ? '<div class="section-title">Курс УКУ: військовий психолог</div>' : ''}<div class="card" style="margin-top:8px">
      <div style="display:flex;justify-content:space-between"><b>Ступінь ${st}</b><span class="small muted">${past} з ${ls.length} лекцій</span></div>
      <div class="bar" style="margin-top:8px"><span style="width:${past / ls.length * 100}%;background:linear-gradient(90deg,var(--accent),var(--accent-2))"></span></div>
      <div class="small muted" style="margin-top:6px">${fmtDay(parseDate(ls[0].date))} – ${fmtDay(parseDate(ls[ls.length - 1].date))}</div></div>`;
  }
  return html;
}


// Готовність по лекції: половина за прочитаний конспект, половина за найкращий результат тесту
function lessonReady(l) {
  const r = state.read[l.id] ? 50 : 0;
  const q = QUIZ[l.id] ? (state.quizRes[l.id]?.best || 0) / 2 : (state.read[l.id] ? 50 : 0);
  return r + q;
}
function ring(pct, label) {
  const R = 42, C = 2 * Math.PI * R;
  return `<svg class="ring" viewBox="0 0 100 100" aria-label="${label}">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b18cf2"/><stop offset="1" stop-color="#f7a8c8"/></linearGradient></defs>
    <circle cx="50" cy="50" r="${R}" fill="none" stroke="var(--accent-soft)" stroke-width="11"/>
    <circle cx="50" cy="50" r="${R}" fill="none" stroke="url(#rg)" stroke-width="11" stroke-linecap="round"
      stroke-dasharray="${C * pct / 100} ${C}" transform="rotate(-90 50 50)"/>
    <text x="50" y="56" text-anchor="middle" font-size="22" font-weight="800" fill="currentColor">${pct}%</text></svg>`;
}
function learnProgressHTML() {
  const lect = V.learn().filter(l => l.kind !== 'qa');
  if (!lect.length) return '';
  const qa = V.learn().filter(l => l.kind === 'qa');
  const readN = lect.filter(l => state.read[l.id]).length;
  const ql = lect.filter(l => QUIZ[l.id]), qd = ql.filter(l => state.quizRes[l.id]);
  const avg = qd.length ? Math.round(qd.reduce((a, l) => a + state.quizRes[l.id].best, 0) / qd.length) : 0;
  const ready = Math.round(lect.reduce((a, l) => a + lessonReady(l), 0) / lect.length);
  const mood = ready >= 70 ? 'Ти вже майже готова, так тримати 💜' : ready >= 30 ? 'Гарний рух! Ще трохи читання й тестів.' : 'Почни з одного конспекту і тесту до нього, це хвилин 30.';
  let html = `<div class="section-title">Навчання</div>
    <div class="card ready">${ring(ready, 'Готовність')}<div>
      <div class="t">Готовність до заліків</div>
      <div class="small muted">Половина за прочитаний конспект, половина за найкращий результат тесту.</div>
      <div class="small" style="margin-top:6px">${mood}</div></div></div>
    <div class="card" style="margin-top:8px">
      <div class="bar-row"><span>Прочитано</span><div class="bar"><span style="width:${readN / lect.length * 100}%;background:linear-gradient(90deg,var(--accent),var(--accent-2))"></span></div><span class="n">${readN}/${lect.length}</span></div>
      <div class="bar-row"><span>Тести</span><div class="bar"><span style="width:${ql.length ? qd.length / ql.length * 100 : 0}%;background:linear-gradient(90deg,var(--accent),var(--accent-2))"></span></div><span class="n">${qd.length}/${ql.length}</span></div>
      <div class="bar-row"><span>Середній бал</span><div class="bar"><span style="width:${avg}%;background:linear-gradient(90deg,var(--accent),var(--accent-2))"></span></div><span class="n">${qd.length ? avg + '%' : '—'}</span></div>
      ${qa.map(l => `<div class="bar-row"><span>Картки: ${esc(subj(l.subject).short)}</span><div class="bar"><span style="width:${cardsKnown(l.id) / l.count * 100}%;background:${subj(l.subject).color}"></span></div><span class="n">${cardsKnown(l.id)}/${l.count}</span></div>`).join('')}
    </div>`;
  for (const s of V.subjects()) {
    const ls = lect.filter(l => l.subject === s.id); if (!ls.length) continue;
    const r = ls.filter(l => state.read[l.id]).length, t = ls.filter(l => state.quizRes[l.id]).length;
    html += `<details class="card subj-prog" style="--c:${s.color};margin-top:8px">
      <summary><span class="dot"></span><b>${esc(s.short)}</b><span class="small muted">📖 ${r}/${ls.length} · ✏️ ${t}/${ls.filter(l => QUIZ[l.id]).length}</span></summary>
      <div class="lp-list">${ls.map(l => {
        const q = state.quizRes[l.id];
        const short = l.title.replace(/^(Лекція \d+|Практичне \d+[^.]*)\.\s*/, '$1: ').split('.')[0];
        return `<div class="lp" data-open-learn="${l.id}">
          <span class="lp-ico">${state.read[l.id] ? '✅' : '⚪'}</span>
          <span class="lp-t">${esc(short)}</span>
          <span class="lp-q ${q ? (q.best >= 80 ? 'good' : q.best >= 50 ? 'mid' : 'low') : ''}">${q ? q.best + '%' : QUIZ[l.id] ? 'тест' : ''}</span></div>`;
      }).join('')}</div></details>`;
  }
  return html;
}

// ---------- шторки ----------
function openSheet(html) {
  sheet.innerHTML = `<div class="sheet">${html}</div>`;
  sheet.showModal();
}
sheet.addEventListener('click', e => { if (e.target === sheet || e.target.closest('[data-close]')) sheet.close(); });

function taskSheet(id) {
  const t = allTasks().find(x => x.id === id);
  if (!t) return;
  const s = subj(t.subject);
  const isCustom = state.custom.some(c => c.id === id);
  openSheet(`
    <span class="chip" style="--c:${s.color}"><span class="dot"></span>${esc(s.name)}</span>
    <h2 style="margin-top:10px">${esc(t.title)}</h2>
    ${t.deadline ? `<p><b>Дедлайн:</b> ${fmtDay(parseDate(t.deadline))} (${dueLabel(t.deadline).text})</p>` : '<p class="muted">Дати поки немає.</p>'}
    ${t.notes ? `<div class="note">${esc(t.notes)}</div>` : ''}
    ${t.steps && t.steps.length ? `<label>Кроки (${t.steps.filter(x => state.steps[x.id]).length} з ${t.steps.length})</label>
      <div class="steps-list">${t.steps.map(stepRow).join('')}</div>` : ''}
    <label>Статус</label>
    <div class="seg">${STATUS.map((n, i) => `<button data-set="${i}" class="${t.st === i ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="actions">
      ${isCustom ? '<button class="btn ghost" data-del>Видалити</button>' : ''}
      <button class="btn" data-close>Готово</button>
    </div>`);
  sheet.querySelectorAll('[data-set]').forEach(b => b.onclick = () => { setStatus(id, +b.dataset.set); taskSheet(id); });
  sheet.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { toggleStep(b.dataset.step); taskSheet(id); });
  sheet.querySelectorAll('[data-open-learn]').forEach(b => b.onclick = () => { sheet.close(); openLearn(b.dataset.openLearn); });
  const del = $('[data-del]', sheet);
  if (del) del.onclick = () => { state.custom = state.custom.filter(c => c.id !== id); store.set('custom', state.custom); sheet.close(); render(); };
}

function addSheet() {
  openSheet(`<h2>Нове завдання</h2>
    <form id="add-form">
      <label for="f-title">Що зробити</label><input id="f-title" required placeholder="Наприклад, прочитати статтю">
      <label for="f-subj">Предмет</label><select id="f-subj">${V.subjects().map(s => `<option value="${s.id}" ${state.filter === s.id ? 'selected' : ''}>${esc(s.short)}</option>`).join('')}</select>
      <label for="f-date">Дедлайн (можна залишити порожнім)</label><input id="f-date" type="date">
      <label for="f-notes">Нотатки</label><textarea id="f-notes"></textarea>
      <div class="actions"><button type="button" class="btn ghost" data-close>Скасувати</button><button class="btn">Додати</button></div>
    </form>`);
  $('#add-form').onsubmit = e => {
    e.preventDefault();
    state.custom.push({ id: 'c' + Date.now(), title: $('#f-title').value.trim(), subject: $('#f-subj').value, deadline: $('#f-date').value || null, priority: 'Середній', notes: $('#f-notes').value.trim() });
    store.set('custom', state.custom);
    sheet.close(); toast('Додано 💜'); render();
  };
}

function settingsSheet() {
  const theme = store.get('theme', 'auto');
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const ics = new URL(state.profile === 'knu' ? 'calendar-knu.ics' : 'calendar.ics', location.href).href;
  const knuLink = new URL('?p=knu', location.href.split('?')[0]).href;
  const zoomSubjects = DATA.subjects.filter(s => DATA.events.some(e => e.subject === s.id && e.format === 'Zoom'));
  openSheet(`<h2>Налаштування</h2>
    <label>Тема</label>
    <div class="seg">${[['auto', 'Як у системі'], ['light', 'Світла'], ['dark', 'Темна']].map(([k, n]) => `<button data-theme="${k}" class="${theme === k ? 'on' : ''}">${n}</button>`).join('')}</div>

    <label>Що показувати</label>
    <div class="seg">${[['knu', '🎓 Лише Каразін'], ['all', 'Каразін і УКУ']].map(([k, n]) => `<button data-profile="${k}" class="${state.profile === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <p class="small muted" style="margin:6px 0 8px">Для подруг з групи: посилання одразу відкриває версію лише з Каразіним. Це просто вибір вигляду, а не пароль.</p>
    <button class="btn ghost block" data-copy="${esc(knuLink)}">Скопіювати посилання «лише Каразін»</button>

    <label>Нагадування в додатку</label>
    ${perm === 'unsupported' ? '<p class="small muted">Цей браузер не вміє показувати сповіщення.</p>' :
      perm === 'granted' ? '<p class="small">Увімкнено. Додаток нагадає за 15 хвилин до заняття і зранку про дедлайни, коли він відкритий або нещодавно відкривався.</p>' :
      '<button class="btn block" data-notify>Увімкнути нагадування</button>'}

    <label>Нагадування через календар</label>
    <p class="small" style="margin:0 0 8px">Найнадійніше: підписатися на календар додатку, тоді Google Календар сам нагадуватиме навіть із закритим додатком.</p>
    <button class="btn ghost block" data-copy="${esc(ics)}">Скопіювати посилання на календар</button>
    <p class="small muted">У Google Календарі на комп'ютері: «Інші календарі» → «+» → «За URL» → встав посилання.</p>

    <label>Посилання на Zoom</label>
    <p class="small muted" style="margin:0 0 6px">Вони зберігаються лише на цьому пристрої, в репозиторій не потрапляють.</p>
    ${zoomSubjects.map(s => `<input data-link="${s.id}" placeholder="${esc(s.short)}" value="${esc(state.links[s.id] || '')}" style="margin-bottom:6px">`).join('')}

    <p class="small muted" style="margin-top:16px">Дані оновлено ${fmtDay(parseDate(DATA.updated))}. ${(DATA.notes || []).map(esc).join(' ')}</p>
    <div class="actions"><button class="btn" data-close>Готово</button></div>`);
  sheet.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => { setProfile(b.dataset.profile); settingsSheet(); });
  sheet.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { store.set('theme', b.dataset.theme); applyTheme(); settingsSheet(); });
  sheet.querySelectorAll('[data-link]').forEach(i => i.onchange = () => { state.links[i.dataset.link] = i.value.trim(); store.set('links', state.links); render(); });
  const n = $('[data-notify]', sheet);
  if (n) n.onclick = async () => { await Notification.requestPermission(); checkReminders(); settingsSheet(); };
  sheet.querySelectorAll('[data-copy]').forEach(c => c.onclick = async () => { try { await navigator.clipboard.writeText(c.dataset.copy); toast('Скопійовано'); } catch { prompt('Скопіюй посилання:', c.dataset.copy); } });
}

// ---------- дії ----------
function setStatus(id, st) {
  const prev = state.status[id] ?? 0;
  state.status[id] = st; store.set('status', state.status);
  if (st === 2) toast(['Ура! 🎉', 'Готово, так тримати 💜', 'Ще одне зроблено ✨', 'Молодець 🌸'][Math.floor(Math.random() * 4)], () => setStatus(id, prev === 2 ? 0 : prev));
  render();
}
function toast(text, undo) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div'); t.className = 'toast pop'; t.textContent = text;
  if (undo) { const b = document.createElement('button'); b.textContent = 'Скасувати'; b.onclick = () => { t.remove(); undo(); }; t.append(b); }
  document.body.append(t); setTimeout(() => t.remove(), undo ? 5000 : 1800);
}
function applyTheme() {
  const t = store.get('theme', 'auto');
  if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = t;
}

// ---------- нагадування, поки додаток відкритий ----------
async function notify(key, title, body) {
  if (state.notified[key]) return;
  state.notified[key] = Date.now(); store.set('notified', state.notified);
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: key });
    else new Notification(title, { body });
  } catch {}
}
function checkReminders() {
  if (!DATA || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  for (const e of DATA.events) {
    const s = at(e.date, e.start), diff = (s - now) / 6e4;
    if (diff > 0 && diff <= 15) notify(`ev:${e.date}:${e.start}:${e.subject}`, `${subj(e.subject).short} о ${e.start}`, e.subject === 'mil' ? e.title : `${e.type}, ${e.format}`);
  }
  if (now.getHours() >= 9) {
    for (const t of allTasks()) {
      if (!t.deadline || t.st === 2) continue;
      const n = daysUntil(t.deadline);
      if (n === 0 || n === 1 || n === 3) notify(`dl:${t.id}:${iso(today())}`, n === 0 ? 'Дедлайн сьогодні' : `Дедлайн через ${n} дн.`, t.title);
    }
  }
}

// ---------- кроки і план на день ----------
function stepRow(s) {
  const done = !!state.steps[s.id];
  return `<div class="step ${done ? 'done' : ''}">
    <button class="check ${done ? 'done' : ''}" data-step="${s.id}" aria-label="Відмітити крок">${done ? '✓' : ''}</button>
    <span class="t">${esc(s.title)}${s.learn && lesson(s.learn) ? ` <button class="linkish" data-open-learn="${s.learn}">відкрити →</button>` : ''}</span>
    <span class="small muted">${s.min} хв</span></div>`;
}
function toggleStep(id) {
  state.steps[id] = !state.steps[id];
  if (!state.steps[id]) delete state.steps[id];
  store.set('steps', state.steps);
  if (state.steps[id]) toast(['Крок зроблено ✨', 'Так тримати 💜', 'Ще трішки ближче 🌸', 'Молодець!'][Math.floor(Math.random() * 4)]);
}
function allSteps() {
  const out = [];
  for (const t of allTasks()) {
    if (t.st === 2 || !t.steps) continue;
    t.steps.forEach((s, i) => out.push({ ...s, task: t, idx: i }));
  }
  return out;
}
// Кроки на сьогодні: спершу те, що з найближчим дедлайном, далі високий пріоритет,
// по одному кроку з завдання, поки не набереться твій час на день.
function buildPlan() {
  const stepsById = Object.fromEntries(allSteps().map(s => [s.id, s]));
  const key = iso(today()) + ':' + state.program;
  if (state.plans[key]) return state.plans[key].map(id => stepsById[id] || findStep(id)).filter(Boolean);
  const tasks = V.tasks().filter(t => t.st !== 2 && t.steps && t.steps.some(s => !state.steps[s.id]));
  const score = t => {
    let v = t.deadline ? Math.max(0, daysUntil(t.deadline)) : 200;
    if (t.priority === 'Високий') v -= 20;
    return v;
  };
  tasks.sort((a, b) => score(a) - score(b));
  const plan = []; let used = 0; const usedSubj = {};
  for (const pass of [0, 1]) {
    for (const t of tasks) {
      if (plan.length >= 4) break;
      if (pass === 0 && usedSubj[t.subject]) continue;
      const s = t.steps.find(x => !state.steps[x.id] && !plan.some(p => p.id === x.id));
      if (!s) continue;
      if (used + s.min > state.budget && plan.length) continue;
      plan.push({ ...s, task: t }); used += s.min; usedSubj[t.subject] = 1;
    }
  }
  for (const k of Object.keys(state.plans)) if (!k.startsWith(iso(today()))) delete state.plans[k];
  state.plans[key] = plan.map(p => p.id); store.set('plans', state.plans);
  return plan;
}
function findStep(id) {
  for (const t of allTasks()) for (const s of t.steps || []) if (s.id === id) return { ...s, task: t };
}
function planHTML() {
  const plan = buildPlan();
  const done = plan.filter(s => state.steps[s.id]).length;
  const mins = plan.reduce((a, s) => a + s.min, 0);
  let html = `<div class="section-title" style="display:flex;justify-content:space-between;align-items:center">План на сьогодні
    <span><button class="linkish" data-budget>${state.budget} хв на день</button></span></div>`;
  if (!plan.length) return html + cheer('На сьогодні кроків немає. Відпочивай 💜');
  html += `<div class="card plan">` + plan.map(s => {
    const d = !!state.steps[s.id]; const sb = subj(s.task.subject);
    return `<div class="step ${d ? 'done' : ''}">
      <button class="check ${d ? 'done' : ''}" data-step="${s.id}" aria-label="Відмітити крок">${d ? '✓' : ''}</button>
      <div><div class="t">${esc(s.title)}</div>
        <div class="s"><span class="dot" style="--c:${sb.color}"></span>${esc(sb.short)} · ${esc(s.task.title)}
        ${s.learn && lesson(s.learn) ? `<button class="linkish" data-open-learn="${s.learn}">відкрити →</button>` : ''}</div></div>
      <span class="min">${s.min} хв</span></div>`;
  }).join('') +
  `<div class="small muted" style="display:flex;justify-content:space-between;margin-top:8px">
     <span>${done === plan.length ? 'Усе на сьогодні зроблено 🎉' : `Зроблено ${done} з ${plan.length} · разом ~${mins} хв`}</span>
     <button class="linkish" data-replan>інші кроки</button></div></div>`;
  return html;
}
function budgetSheet() {
  openSheet(`<h2>Скільки часу на навчання в день?</h2>
    <p class="small muted">Від цього залежить, скільки кроків буде в плані на сьогодні.</p>
    <div class="seg">${[30, 60, 90, 120].map(m => `<button data-b="${m}" class="${state.budget === m ? 'on' : ''}">${m} хв</button>`).join('')}</div>
    <div class="actions"><button class="btn" data-close>Готово</button></div>`);
  sheet.querySelectorAll('[data-b]').forEach(b => b.onclick = () => {
    state.budget = +b.dataset.b; store.set('budget', state.budget);
    delete state.plans[iso(today()) + ':' + state.program]; store.set('plans', state.plans);
    budgetSheet(); render();
  });
}

// ---------- вчити: конспекти і картки ----------
async function getFile(file) {
  if (!cache[file]) {
    const r = await fetch('data/learn/' + file, { cache: 'no-cache' });
    cache[file] = file.endsWith('.json') ? await r.json() : await r.text();
  }
  return cache[file];
}
function openLearn(id) {
  const l = lesson(id); if (!l) return;
  state.backTab = state.tab === 'tech' ? 'tech' : null;
  state.tab = 'learn'; store.set('tab', 'learn');
  if (l.kind === 'qa') { state.deck = { id, shown: false, cur: null }; state.reading = null; }
  else { state.reading = id; state.deck = null; }
  render(); window.scrollTo({ top: 0 });
}
// ---------- техніки ----------
// data/learn/techniques.json: groups [{id,name,icon}], items [{id,group,title,goal,steps[],when,note,subject,src,learn}]
function renderTech() {
  const items = TECH.items.filter(t => inProg(t.subject));
  if (!items.length) return cheer('Технік поки немає. Щойно лектори дадуть вправи, вони з\'являться тут.', 'question');
  const groups = TECH.groups.filter(g => items.some(t => t.group === g.id));
  const cur = groups.some(g => g.id === state.techGroup) ? state.techGroup : 'all';
  let html = `<p class="small muted" style="margin:0 4px 8px">Вправи з лекцій, згруповані за метою. Натисни на техніку, щоб побачити кроки.</p>
    <div class="filters hscroll"><button data-tgroup="all" class="${cur === 'all' ? 'on' : ''}">Усі · ${items.length}</button>
    ${groups.map(g => `<button data-tgroup="${g.id}" class="${cur === g.id ? 'on' : ''}">${g.icon} ${esc(g.name)}</button>`).join('')}</div>`;
  for (const g of groups) {
    if (cur !== 'all' && cur !== g.id) continue;
    const list = items.filter(t => t.group === g.id);
    html += `<div class="section-title">${g.icon} ${esc(g.name)}</div><div class="stack">`;
    html += list.map(t => { const s = subj(t.subject); return `<details class="card tech" style="--c:${s.color}"><summary><div class="t">${esc(t.title)}</div><div class="meta">${esc(t.goal)}</div></summary>
      ${t.when ? `<p class="small"><b>Коли:</b> ${esc(t.when)}</p>` : ''}
      <ol>${t.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      ${t.note ? `<p class="small muted">⚠️ ${esc(t.note)}</p>` : ''}
      <p class="small muted">${esc(t.src)}${t.learn && lesson(t.learn) ? ` · <a href="#" data-open-learn="${t.learn}">повний текст</a>` : ''}</p></details>`; }).join('');
    html += `</div>`;
  }
  return html;
}
async function renderLearn() {
  if (state.reading) {
    const l = lesson(state.reading);
    const html = await getFile(l.file);
    const s = subj(l.subject);
    return `<div class="backbar"><button data-back>‹ Назад</button><span class="chip" style="--c:${s.color}"><span class="dot"></span>${esc(s.short)}</span></div>
      <h2 style="margin:4px 4px 12px;font-size:21px;line-height:1.3">${esc(l.title)}</h2>
      <article class="reader">${html}</article>
      <p style="margin-top:16px"><button class="btn block ${state.read[l.id] ? 'ghost' : ''}" data-mark-read="${l.id}">${state.read[l.id] ? 'Прочитано ✓ (натисни, щоб зняти)' : 'Я прочитала 📖'}</button></p>
      ${QUIZ[l.id] ? `<p style="margin-top:8px"><button class="btn block soft" data-start-quiz="${l.id}">Перевір себе: ${QUIZ[l.id].length} питань ✏️</button></p>` : ''}`;
  }
  if (state.deck) return renderDeck();
  const subjects = V.subjects().filter(s => LEARN.some(l => l.subject === s.id));
  let html = subjects.length < 2 ? '' : `<div class="filters">
    <button data-lfilter="all" class="${state.learnFilter === 'all' ? 'on' : ''}">Усі</button>
    ${subjects.map(s => `<button data-lfilter="${s.id}" class="${state.learnFilter === s.id ? 'on' : ''}">${esc(s.short)}</button>`).join('')}</div>`;
  for (const s of subjects) {
    if (state.learnFilter !== 'all' && state.learnFilter !== s.id) continue;
    const items = LEARN.filter(l => l.subject === s.id && l.kind !== 'test' && l.kind !== 'tech');
    const readN = items.filter(l => l.kind !== 'qa' && state.read[l.id]).length;
    const lect = items.filter(l => l.kind !== 'qa').length;
    html += `<div class="section-title" style="display:flex;justify-content:space-between">${esc(s.short)}<span>${lect ? `${readN}/${lect} прочитано` : ''}</span></div>`;
    if (s.resources?.length) html += `<div class="res-links">${s.resources.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.t)} ↗</a>`).join('')}</div>`;
    html += `<div class="stack">`;
    html += items.map(l => {
      if (l.kind === 'qa') {
        const known = cardsKnown(l.id);
        return `<div class="card lesson" style="--c:${s.color}" data-open-learn="${l.id}"><div class="ico">🃏</div>
          <div><div class="t">${esc(l.title)}</div><div class="meta">Картки для самоперевірки · запам'ятала ${known} з ${l.count}</div>
          <div class="mini"><span style="width:${known / l.count * 100}%"></span></div></div></div>`;
      }
      const r = state.read[l.id];
      return `<div class="card lesson" style="--c:${s.color}" data-open-learn="${l.id}"><div class="ico">${r ? '✅' : l.kind === 'practice' ? '🧩' : l.kind === 'ref' ? '🧰' : '📖'}</div>
        <div><div class="t">${esc(l.title)}</div><div class="meta">${l.date ? fmtDay(parseDate(l.date)) + ' · ' : ''}~${l.minutes} хв читання${r ? ' · прочитано' : ''}</div></div></div>`;
    }).join('');
    html += `</div>`;
  }
  const missing = V.subjects().filter(s => !LEARN.some(l => l.subject === s.id)).map(s => s.short);
  if (missing.length) html += `<p class="small muted" style="margin:16px 4px">Конспектів ще немає: ${missing.map(esc).join(', ')}. Скинь записи лекцій, і я додам.</p>`;
  return html;
}
function cardsKnown(id) { return Object.entries(state.cards).filter(([k, v]) => k.startsWith(id + ':') && v >= 2).length; }
async function renderDeck() {
  const l = lesson(state.deck.id);
  const cards = await getFile(l.file);
  if (state.deck.cur === null) {
    // спершу ті, що ще не знаєш; серед них — з найменшою кількістю «знаю»
    const order = cards.map((c, i) => ({ i, box: state.cards[`${l.id}:${i}`] || 0 }))
      .filter(x => x.box < 2).sort((a, b) => a.box - b.box || a.i - b.i);
    state.deck.cur = order.length ? order[0].i : -1;
    state.deck.shown = false;
  }
  const known = cardsKnown(l.id);
  let html = `<div class="backbar"><button data-back>‹ Назад</button><span class="small muted">запам'ятала ${known} з ${cards.length}</span></div>
    <div class="mini" style="margin:0 4px 14px"><span style="width:${known / cards.length * 100}%"></span></div>`;
  if (state.deck.cur === -1) return html + cheer('Усі картки запам\'ятала! Ти неймовірна 💜', 'excited') +
    `<p style="text-align:center"><button class="btn ghost" data-reset-deck>Почати спочатку</button></p>`;
  const c = cards[state.deck.cur];
  html += `<div class="card flash">
    <div class="lec">${esc(c.lecture || '')}</div>
    <div class="q">${esc(c.q)}</div>
    ${state.deck.shown ? `<div class="a">${c.a}</div>` : `<p class="muted small" style="margin-top:auto">Спробуй згадати відповідь, а потім подивись.</p>`}
  </div>`;
  html += state.deck.shown
    ? `<div class="flash-actions"><button class="btn soft" data-answer="no">Ще повторю</button><button class="btn good" data-answer="yes">Знаю 💜</button></div>`
    : `<div class="flash-actions"><button class="btn block" data-reveal>Показати відповідь</button></div>`;
  html += `<p class="small muted" style="margin:14px 4px">Картка вважається вивченою, коли двічі натиснеш «Знаю». Відповіді писала Claude за лекціями, звіряй їх перед іспитом.</p>`;
  return html;
}
function answerCard(yes) {
  const key = `${state.deck.id}:${state.deck.cur}`;
  state.cards[key] = yes ? (state.cards[key] || 0) + 1 : 0;
  store.set('cards', state.cards);
  state.deck.cur = null; render(); window.scrollTo({ top: 0 });
}
function afterRender() {
  if (state.tab === 'tech') { const on = view.querySelector('.filters.hscroll .on'); if (on) on.parentElement.scrollLeft = on.offsetLeft - 16; }
  const r = $('[data-reset-deck]');
  if (r) r.onclick = () => {
    for (const k of Object.keys(state.cards)) if (k.startsWith(state.deck.id + ':')) delete state.cards[k];
    store.set('cards', state.cards); state.deck.cur = null; render();
  };
}


// ---------- тести ----------
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const quizLessons = () => LEARN.filter(l => inProg(l.subject) && QUIZ[l.id]);
function startQuiz(id, only) {
  // only — номери питань, які треба повторити (помилки)
  let items;
  if (id === 'mix') {
    // беремо питання, яких ще не було в попередніх змішаних тестах; коли всі пройдено, починаємо коло спочатку
    const all = quizLessons().flatMap(l => QUIZ[l.id].map((_, qi) => ({ lid: l.id, qi })));
    let seen = new Set(store.get('mixSeen', []));
    let fresh = all.filter(it => !seen.has(it.lid + ':' + it.qi));
    if (fresh.length < 10) { seen = new Set(fresh.map(it => it.lid + ':' + it.qi)); fresh = shuffle(fresh).concat(shuffle(all.filter(it => !seen.has(it.lid + ':' + it.qi)))); seen = new Set(); }
    items = shuffle(fresh.slice(0, 10));
    items.forEach(it => seen.add(it.lid + ':' + it.qi));
    store.set('mixSeen', [...seen]);
  }
  else items = (only || QUIZ[id].map((_, qi) => qi)).map(qi => ({ lid: id, qi }));
  if (id !== 'mix') items = shuffle(items);
  items.forEach(it => it.perm = shuffle([0, 1, 2, 3]));
  const lim = !only && lesson(id)?.minutes && lesson(id)?.kind === 'test' ? lesson(id).minutes : 0;
  state.quiz = { id, items, pos: 0, picked: null, score: 0, wrong: [], until: lim ? Date.now() + lim * 60000 : 0 };
  state.tab = 'tests'; store.set('tab', 'tests'); state.reading = null; state.deck = null;
  render(); window.scrollTo({ top: 0 });
}
function pickAnswer(k) {
  const z = state.quiz; if (z.picked !== null) return;
  const it = z.items[z.pos], q = QUIZ[it.lid][it.qi];
  z.picked = k;
  if (it.perm[k] === q.a) z.score++; else z.wrong.push(it);
  render();
}
function nextQuestion() {
  const z = state.quiz;
  z.pos++; z.picked = null;
  if (z.pos === z.items.length) {
    const r = state.quizRes[z.id] || { best: 0 };
    const pct = Math.round(z.score / z.items.length * 100);
    state.quizRes[z.id] = { best: Math.max(r.best || 0, pct), last: pct, at: iso(today()) };
    store.set('quizRes', state.quizRes);
  }
  render(); window.scrollTo({ top: 0 });
}
const testSeg = () => SCALES.length ? `<div class="seg"><button class="${state.testMode === 'quiz' ? 'on' : ''}" data-tmode="quiz">✏️ Знання</button><button class="${state.testMode === 'scales' ? 'on' : ''}" data-tmode="scales">📋 Шкали</button></div>` : '';
function renderTests() {
  if (state.quiz) return renderQuiz();
  if (state.scale) return renderScale();
  if (state.testMode === 'scales' && SCALES.length) return testSeg() + renderScaleList();
  const ls = quizLessons();
  if (!ls.length) return testSeg() + cheer('Тестів поки немає. Щойно з\'являться конспекти, я складу до них питання.', 'sleepy');
  let html = testSeg() + `<div class="card hero quiz-hero">${mascot('question')}<div><div class="t">Змішаний тест</div>
    <div class="small">10 питань з усіх лекцій, щоразу нові${state.program === 'all' ? '' : ' цієї програми'}</div>
    <button class="btn" data-start-quiz="mix" style="margin-top:10px">Почати ✏️</button></div></div>`;
  for (const s of V.subjects()) {
    const items = ls.filter(l => l.subject === s.id); if (!items.length) continue;
    const done = items.filter(l => state.quizRes[l.id]).length;
    html += `<div class="section-title" style="display:flex;justify-content:space-between">${esc(s.short)}<span>${done}/${items.length} пройдено</span></div><div class="stack">`;
    html += items.map(l => {
      const r = state.quizRes[l.id], n = QUIZ[l.id].length;
      const ico = !r ? '✏️' : r.best >= 80 ? '🌟' : r.best >= 50 ? '🙂' : '🌱';
      return `<div class="card lesson" style="--c:${s.color}" data-start-quiz="${l.id}"><div class="ico">${ico}</div>
        <div><div class="t">${esc(l.title)}</div><div class="meta">${n} питань${r ? ` · найкраще ${r.best}% · востаннє ${r.last}%` : ' · ще не проходила'}</div>
        ${r ? `<div class="mini"><span style="width:${r.best}%"></span></div>` : ''}</div></div>`;
    }).join('') + `</div>`;
  }
  html += `<p class="small muted" style="margin:16px 4px">Питання склала Claude за конспектами лекцій. Якщо якесь здається неточним, звір із конспектом і скажи мені.</p>`;
  return html;
}
function renderQuiz() {
  const z = state.quiz, n = z.items.length;
  const title = z.id === 'mix' ? 'Змішаний тест' : lesson(z.id)?.title || '';
  if (z.until && z.pos < n && Date.now() >= z.until) { z.timeUp = true; z.pos = n; }
  const left = z.until && z.pos < n ? Math.max(0, Math.ceil((z.until - Date.now()) / 1000)) : 0;
  let html = `<div class="backbar"><button data-quiz-exit>‹ До тестів</button><span class="small muted">${left ? `<b id="qtimer">⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b> · ` : ''}${Math.min(z.pos + 1, n)} з ${n}</span></div>
    <div class="mini" style="margin:0 4px 14px"><span style="width:${z.pos / n * 100}%"></span></div>`;
  if (z.pos === n) {
    const pct = Math.round(z.score / n * 100);
    const msg = pct >= 90 ? 'Майже все правильно! Ти чудово знаєш цю тему 💜' : pct >= 70 ? 'Дуже добре! Лишилось трохи підтягнути.' : pct >= 50 ? 'Непогано для початку. Перечитай конспект і спробуй ще раз.' : 'Тема ще свіжа, це нормально. Почитай конспект, а потім повернись сюди.';
    if (z.timeUp) html += `<p class="small muted" style="margin:0 4px 10px">⏱ Час вийшов. Питання без відповіді зараховано як неправильні.</p>`;
    html += `<div class="card quiz-result"><div class="big">${z.score} з ${n}</div><div class="muted">${title ? esc(title) : ''}</div></div>` + cheer(msg, pct >= 90 ? 'excited' : pct >= 70 ? 'proud' : pct >= 50 ? 'love' : 'sad');
    html += `<div class="stack" style="margin-top:12px">
      ${z.wrong.length ? `<button class="btn block" data-quiz-wrong>Повторити помилки (${z.wrong.length})</button>` : ''}
      ${z.id === 'mix' ? `<button class="btn block ${z.wrong.length ? 'ghost' : ''}" data-start-quiz="mix">Ще 10 нових питань ✨</button>` : `<button class="btn block ghost" data-start-quiz="${z.id}">Пройти ще раз</button>
      ${lesson(z.id)?.kind === 'test' ? '' : `<button class="btn block ghost" data-open-learn="${z.id}">Відкрити конспект 📖</button>`}`}
      <button class="btn block ghost" data-quiz-exit>До всіх тестів</button></div>`;
    return html;
  }
  const it = z.items[z.pos], q = QUIZ[it.lid][it.qi];
  const qm = z.picked === null ? 'question' : it.perm[z.picked] === QUIZ[it.lid][it.qi].a ? 'excited' : 'sad';
  html += `<div class="card quiz">${mascot(qm, 'quiz-cat')}
    <div class="lec">${esc(z.id === 'mix' ? lesson(it.lid)?.title : title)}</div>
    <div class="q">${esc(q.q)}</div>
    <div class="opts">${it.perm.map((oi, k) => {
      let cls = '';
      if (z.picked !== null) { if (oi === q.a) cls = 'right'; else if (k === z.picked) cls = 'wrong'; else cls = 'dim'; }
      return `<button class="opt ${cls}" data-pick="${k}" ${z.picked !== null ? 'disabled' : ''}>${esc(q.o[oi])}</button>`;
    }).join('')}</div>
    ${z.picked !== null ? `<div class="expl"><b>${it.perm[z.picked] === q.a ? 'Правильно! ' : 'Не зовсім. '}</b>${esc(q.e)}</div>` : ''}
  </div>`;
  if (z.picked !== null) html += `<div class="flash-actions"><button class="btn block" data-quiz-next>${z.pos + 1 === n ? 'Результат' : 'Далі'}</button></div>`;
  return html;
}

// ---------- скринінгові шкали ----------
const scaleById = id => SCALES.find(x => x.id === id);
const scaleOpts = (sc, it) => it.o || sc.options;
const fmtDate = d => d.split('-').reverse().slice(0, 2).join('.');
function scoreScale(sc, ans) {
  const val = i => { const a = ans[i]; return a == null || Array.isArray(a) ? 0 : scaleOpts(sc, sc.items[i])[a].v; };
  let total = 0;
  sc.items.forEach((it, i) => { if (!it.noscore) total += val(i); });
  const subs = (sc.subscales || []).map(s => {
    const vs = s.items.map(n => val(n - 1));
    const max = s.items.reduce((m, n) => m + Math.max(...scaleOpts(sc, sc.items[n - 1]).map(o => o.v)), 0);
    const sym = vs.filter(v => v >= 2).length;
    const sum = vs.reduce((a, b) => a + b, 0);
    if (sc.mean) { const m = Math.round(sum / vs.length); return { name: s.name, sum: m, max: 100, band: sc.bands.find(b => m <= b.to) }; }
    return { name: s.name, sum, max, sym, need: s.need, ok: s.need ? sym >= s.need : null };
  });
  // для шкал із середнім (CBI) головний показник — найвища з підшкал
  if (sc.mean) total = Math.max(...subs.map(x => x.sum));
  const band = (sc.bands || []).find(b => total <= b.to) || null;
  return { total, subs, band };
}
function startScale(id) {
  state.scale = { id, pos: 0, ans: [] };
  state.tab = 'tests'; store.set('tab', 'tests'); state.quiz = null;
  render(); window.scrollTo({ top: 0 });
}
function scaleStep(dir) {
  const z = state.scale, sc = scaleById(z.id);
  z.pos = Math.max(0, z.pos + dir);
  if (z.pos === sc.items.length) {
    const r = scoreScale(sc, z.ans);
    const hist = state.scaleRes[z.id] || [];
    hist.unshift({ at: iso(today()), total: r.total, band: r.band?.label || '' });
    state.scaleRes[z.id] = hist.slice(0, 10);
    store.set('scaleRes', state.scaleRes);
  }
  render(); window.scrollTo({ top: 0 });
}
function pickScale(k) {
  const z = state.scale, sc = scaleById(z.id), it = sc.items[z.pos];
  if (it.multi) {
    const a = new Set(z.ans[z.pos] || []); a.has(k) ? a.delete(k) : a.add(k);
    z.ans[z.pos] = [...a]; return render();
  }
  z.ans[z.pos] = k;
  render();
  setTimeout(() => { if (state.scale === z && z.ans[z.pos] === k) scaleStep(1); }, 220);
}
function renderScaleList() {
  let html = `<div class="card hero quiz-hero">${mascot('question')}<div><div class="t">Скринінгові шкали</div>
    <div class="small">Опитувальники з матеріалів курсу. Можна пройти за себе або за уявного клієнта, щоб потренуватися. Застосунок сам порахує бали.</div></div></div><div class="stack">`;
  html += SCALES.map(sc => {
    const last = (state.scaleRes[sc.id] || [])[0];
    return `<div class="card lesson" style="--c:var(--accent)" data-start-scale="${sc.id}"><div class="ico">📋</div>
      <div><div class="t">${esc(sc.name)}</div><div class="meta">${esc(sc.full)}</div>
      <div class="meta">${sc.items.length} пунктів · ${esc(sc.period)}${last ? ` · востаннє ${last.total} балів (${fmtDate(last.at)})` : ''}</div></div></div>`;
  }).join('') + `</div>`;
  html += `<p class="small muted" style="margin:16px 4px">Скринінг не ставить діагноз, він лише показує, на що звернути увагу. Відповіді зберігаються тільки на цьому телефоні.
    HADS і шкалу Спілбергера–Ханіна сюди не додано: на них є авторські права, а сайт відкритий для всіх, тож їх краще проходити з паперового бланка.</p>`;
  if (Object.keys(state.scaleRes).length) html += `<p style="margin:0 4px 16px"><button class="btn ghost small-btn" data-scale-clear>Стерти історію шкал</button></p>`;
  return html;
}
function renderScale() {
  const z = state.scale, sc = scaleById(z.id), n = sc.items.length;
  let html = `<div class="backbar"><button data-scale-exit>‹ До шкал</button><span class="small muted">${sc.name} · ${Math.min(z.pos + 1, n)} з ${n}</span></div>
    <div class="mini" style="margin:0 4px 14px"><span style="width:${z.pos / n * 100}%"></span></div>`;
  if (z.pos === n) return html + scaleResult(sc, z);
  const it = sc.items[z.pos], opts = scaleOpts(sc, it), a = z.ans[z.pos];
  html += `<div class="card quiz">${mascot('question', 'quiz-cat')}
    ${z.pos === 0 ? `<div class="instr">${esc(sc.instr)}</div>` : `<div class="lec">${esc(sc.period)}</div>`}
    <div class="q"><span class="qn">${z.pos + 1}.</span> ${esc(it.t)}</div>
    <div class="opts">${opts.map((o, k) => {
      const on = it.multi ? (a || []).includes(k) : a === k;
      return `<button class="opt ${on ? 'sel' : ''}" data-spick="${k}">${it.multi ? (on ? '☑ ' : '☐ ') : ''}${esc(o.t)}${!it.multi && !it.noscore && !it.o ? `<span class="pts">${o.v}</span>` : ''}</button>`;
    }).join('')}</div></div>
    <div class="flash-actions">${z.pos ? `<button class="btn ghost" data-sstep="-1">‹ Назад</button>` : ''}
    ${it.multi || a != null ? `<button class="btn block" data-sstep="1">${z.pos + 1 === n ? 'Результат' : 'Далі'}</button>` : ''}</div>`;
  return html;
}
function scaleResult(sc, z) {
  const r = scoreScale(sc, z.ans);
  let html = `<div class="card quiz-result"><div class="muted">${esc(sc.name)} · ${esc(sc.full)}</div><div class="big">${r.total}</div><div class="muted">${sc.mean ? 'найвища зі шкал, від 0 до 100' : `з ${sc.max} балів`}</div>
    ${r.band ? `<div class="band tone-${r.band.tone}">${esc(r.band.label)}</div><p>${esc(r.band.text)}</p>` : ''}</div>`;
  if (sc.safety && (z.ans[sc.safety.item - 1] ?? 0) >= sc.safety.min) html += `<div class="card safety">
    <b>Пункт ${sc.safety.item} відмічено більше нуля.</b> У роботі з клієнтом це завжди привід окремо розпитати про суїцидальний ризик, незалежно від загальної суми.
    Якщо ти відповідала за себе, будь ласка, не лишайся з цим сама: розкажи людині, якій довіряєш, або психотерапевту. Якщо є безпосередня небезпека, дзвони <a href="tel:112">112</a>. Лінія 7333 зараз не працює, а інші кризові лінії є в конспекті лекції 6, розділ 6.8 (перед дзвінком перевір номер на сайті служби).</div>`;
  if (r.subs.length) html += `<div class="section-title">Субшкали</div><div class="card stack">` + r.subs.map(s => `<div>
      <div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(s.name)}</span><b>${s.sum} / ${s.max}</b></div>
      <div class="mini"><span style="width:${s.sum / s.max * 100}%"></span></div>
      ${s.band ? `<div class="small muted">${esc(s.band.label)}</div>` : ''}
      ${s.need ? `<div class="small muted">симптомів (2+ бали): ${s.sym}, потрібно ${s.need} ${s.ok ? '✓' : '✗'}</div>` : ''}</div>`).join('') + `</div>`;
  if (sc.clusterRule) {
    const all = r.subs.every(s => s.ok);
    html += `<div class="card small"><b>${all ? 'Критерії кластерів DSM-5 виконано.' : 'Критерії кластерів DSM-5 не виконано.'}</b> ${esc(sc.clusterRule)}</div>`;
  }
  if (sc.levels) {
    const marked = sc.items.map((it, i) => it.noscore ? [].concat(z.ans[i] ?? []).map(k => it.multi ? it.o[k].t : `${it.t} ${it.o[k].t}`) : []).flat();
    html += `<div class="section-title">Як читати суму</div><div class="card stack small">${sc.levels.map(l => `<div><b>${esc(l.label)}.</b> ${esc(l.text)}</div>`).join('')}
      <div class="muted">Чим вища сума, тим інтенсивнішим був бойовий досвід. Точних меж між рівнями в матеріалах курсу немає.</div></div>`;
    if (marked.length) html += `<div class="card small"><b>Також відмічено:</b><ul>${marked.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>`;
  }
  html += `<details class="card small"><summary>Мої відповіді</summary><ol>${sc.items.map((it, i) => {
    const a = z.ans[i], o = scaleOpts(sc, it);
    const t = a == null ? '—' : Array.isArray(a) ? (a.length ? a.map(k => o[k].t).join('; ') : 'нічого') : `${o[a].t}${it.noscore ? '' : ` (${o[a].v})`}`;
    return `<li>${esc(it.t)}<br><b>${esc(t)}</b></li>`;
  }).join('')}</ol></details>`;
  const hist = (state.scaleRes[sc.id] || []).slice(1, 6);
  if (hist.length) html += `<div class="card small"><b>Попередні результати:</b> ${hist.map(h => `${h.total} (${fmtDate(h.at)})`).join(', ')}</div>`;
  html += `<div class="card small muted">${esc(sc.about)} ${esc(sc.src)} Скринінг не ставить діагноз.</div>`;
  html += cheer('Дякую, що пройшла. Пам\'ятай, що це лише орієнтир 💜', 'love');
  html += `<div class="stack" style="margin-top:12px"><button class="btn block ghost" data-start-scale="${sc.id}">Пройти ще раз</button>
    <button class="btn block ghost" data-scale-exit>До шкал</button></div>`;
  return html;
}

// ---------- профіль ----------
function applyProfile() {
  if (state.profile === 'knu') { state.program = 'knu'; store.set('program', 'knu'); }
  $('#progbar').hidden = state.profile === 'knu';
}
function setProfile(p) {
  state.profile = p; store.set('profile', p);
  if (p === 'all') { state.program = 'all'; store.set('program', 'all'); }
  state.filter = 'all'; state.learnFilter = 'all'; state.reading = null; state.deck = null; state.quiz = null; state.scale = null;
  applyProfile(); render();
}
function profileSheet() {
  openSheet(`<div style="text-align:center">${mascot('love', 'onb')}</div>
    <h2 style="text-align:center">Привіт! Що ти вчиш?</h2>
    <p class="small muted" style="text-align:center;margin-top:0">Додаток покаже тільки твої предмети. Змінити можна будь-коли в налаштуваннях.</p>
    <div class="stack"><button class="btn block" data-profile="knu">🎓 Магістратура Каразіна</button>
    <button class="btn block ghost" data-profile="all">🎓 Каразін і 🪖 курс УКУ</button></div>`);
  sheet.querySelectorAll('[data-profile]').forEach(b => b.onclick = () => { setProfile(b.dataset.profile); sheet.close(); });
}

// ---------- головний цикл ----------
const TITLES = { today: 'Сьогодні', schedule: 'Розклад', tasks: 'Завдання', learn: 'Вчити', tech: 'Техніки', tests: 'Тести', progress: 'Прогрес' };
function render() {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  document.querySelectorAll('#progbar button').forEach(b => b.classList.toggle('on', b.dataset.prog === state.program));
  $('#screen-title').innerHTML = (state.tab === 'today' ? mascot('proud') : '') + TITLES[state.tab];
  const fn = { today: renderToday, schedule: renderSchedule, tasks: renderTasks, learn: renderLearn, tech: renderTech, tests: renderTests, progress: renderProgress }[state.tab];
  const out = fn();
  if (out instanceof Promise) out.then(h => { view.innerHTML = h; afterRender(); }); else { view.innerHTML = out; afterRender(); }
}

document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  state.tab = b.dataset.tab; store.set('tab', state.tab); if (state.tab === 'schedule') state.week = 0;
  state.reading = null; state.deck = null; state.quiz = null; state.scale = null;
  render(); window.scrollTo({ top: 0 });
});
view.addEventListener('click', e => {
  const cyc = e.target.closest('[data-cycle]');
  if (cyc) { e.stopPropagation(); const t = allTasks().find(x => x.id === cyc.dataset.cycle); setStatus(t.id, (t.st + 1) % 3); return; }
  const task = e.target.closest('[data-task]'); if (task) return taskSheet(task.dataset.task);
  const wk = e.target.closest('[data-week]'); if (wk) { const v = +wk.dataset.week; state.week = v === 0 ? 0 : state.week + v; return render(); }
  const f = e.target.closest('[data-filter]'); if (f) { state.filter = f.dataset.filter; store.set('filter', state.filter); return render(); }
  if (e.target.closest('[data-toggle-done]')) { state.showDone = !state.showDone; store.set('showDone', state.showDone); return render(); }
  if (e.target.closest('[data-add]')) return addSheet();
  const st = e.target.closest('[data-step]'); if (st) { toggleStep(st.dataset.step); return render(); }
  const tg = e.target.closest('[data-tgroup]'); if (tg) { state.techGroup = tg.dataset.tgroup; store.set('techGroup', state.techGroup); return render(); }
  const tm = e.target.closest('[data-tmode]'); if (tm) { state.testMode = tm.dataset.tmode; store.set('testMode', state.testMode); return render(); }
  const ss = e.target.closest('[data-start-scale]'); if (ss) return startScale(ss.dataset.startScale);
  const sp = e.target.closest('[data-spick]'); if (sp) return pickScale(+sp.dataset.spick);
  const sst = e.target.closest('[data-sstep]'); if (sst) return scaleStep(+sst.dataset.sstep);
  if (e.target.closest('[data-scale-exit]')) { state.scale = null; state.testMode = 'scales'; store.set('testMode', 'scales'); render(); return window.scrollTo({ top: 0 }); }
  if (e.target.closest('[data-scale-clear]')) { if (confirm('Стерти всі збережені результати шкал?')) { state.scaleRes = {}; store.set('scaleRes', {}); render(); } return; }
  const sq = e.target.closest('[data-start-quiz]'); if (sq) return startQuiz(sq.dataset.startQuiz);
  const pk = e.target.closest('[data-pick]'); if (pk) return pickAnswer(+pk.dataset.pick);
  if (e.target.closest('[data-quiz-next]')) return nextQuestion();
  if (e.target.closest('[data-quiz-exit]')) { state.quiz = null; render(); return window.scrollTo({ top: 0 }); }
  if (e.target.closest('[data-quiz-wrong]')) { const z = state.quiz; const w = z.wrong; if (z.id === 'mix') { state.quiz = { id: 'mix', items: shuffle(w).map(it => ({ ...it, perm: shuffle([0, 1, 2, 3]) })), pos: 0, picked: null, score: 0, wrong: [] }; render(); return window.scrollTo({ top: 0 }); } return startQuiz(z.id, w.map(it => it.qi)); }
  const ol = e.target.closest('[data-open-learn]'); if (ol) { state.quiz = null; return openLearn(ol.dataset.openLearn); }
  const lf = e.target.closest('[data-lfilter]'); if (lf) { state.learnFilter = lf.dataset.lfilter; store.set('learnFilter', state.learnFilter); return render(); }
  if (e.target.closest('[data-back]')) { state.reading = null; state.deck = null; if (state.backTab) { state.tab = state.backTab; state.backTab = null; store.set('tab', state.tab); } render(); return window.scrollTo({ top: 0 }); }
  if (e.target.closest('[data-mark-read]')) { const id = e.target.closest('[data-mark-read]').dataset.markRead; state.read[id] = !state.read[id]; store.set('read', state.read); if (state.read[id]) toast('Прочитано 📖'); return render(); }
  if (e.target.closest('[data-reveal]')) { state.deck.shown = true; return render(); }
  const ans = e.target.closest('[data-answer]'); if (ans) return answerCard(ans.dataset.answer === 'yes');
  if (e.target.closest('[data-replan]')) { delete state.plans[iso(today()) + ':' + state.program]; store.set('plans', state.plans); return render(); }
  if (e.target.closest('[data-budget]')) return budgetSheet();
});
$('#progbar').addEventListener('click', e => {
  const b = e.target.closest('[data-prog]'); if (!b) return;
  state.program = b.dataset.prog; store.set('program', state.program);
  state.filter = 'all'; state.learnFilter = 'all'; store.set('filter', 'all'); store.set('learnFilter', 'all');
  state.reading = null; state.deck = null;
  render(); window.scrollTo({ top: 0 });
});
$('#settings-btn').onclick = () => DATA && settingsSheet();

async function init() {
  applyTheme();
  try {
    const r = await fetch('data/data.json', { cache: 'no-cache' });
    DATA = await r.json();
    try { LEARN = await (await fetch('data/learn/index.json', { cache: 'no-cache' })).json(); } catch { LEARN = []; }
    try { QUIZ = await (await fetch('data/learn/quiz.json', { cache: 'no-cache' })).json(); } catch { QUIZ = {}; }
    LEARN = LEARN.concat((QUIZ._tests || []).map(t => ({ ...t, kind: 'test' })));
    try { SCALES = await (await fetch('data/learn/scales.json', { cache: 'no-cache' })).json(); } catch { SCALES = []; }
    try { TECH = await (await fetch('data/learn/techniques.json', { cache: 'no-cache' })).json(); } catch { TECH = { groups: [], items: [] }; }
  } catch {
    view.innerHTML = cheer('Не вдалося завантажити дані. Перевір інтернет і онови сторінку.', 'sad');
    return;
  }
  // кроки, які Claude позначив зробленими в data.json ("done": true), ставимо один раз; далі River може зняти галочку
  { const seen = new Set(store.get('presetSteps', [])); let ch = false;
    for (const tk of DATA.tasks) for (const s of tk.steps || []) if (s.done && !seen.has(s.id)) { seen.add(s.id); state.steps[s.id] = true; ch = true; }
    if (ch) { store.set('steps', state.steps); store.set('presetSteps', [...seen]); } }
  // ?zoom_<предмет>=<посилання> зберігає Zoom-лінк лише на цьому телефоні, у репозиторії його немає
  const qs = new URLSearchParams(location.search); let gotLink = false;
  for (const [k, v] of qs) if (k.startsWith('zoom_') && /^https:\/\/[\w.-]*zoom\.us\//.test(v) && DATA.subjects.some(s => s.id === k.slice(5))) { state.links[k.slice(5)] = v; gotLink = true; }
  if (gotLink) { store.set('links', state.links); history.replaceState(null, '', location.pathname); setTimeout(() => toast('Посилання на Zoom збережено 🔗'), 600); }
  // ?p=knu — посилання на версію лише з Каразіним, ?p=all — обидві програми
  const p = qs.get('p');
  if (p === 'knu' || p === 'all') { state.profile = p; store.set('profile', p); if (p === 'all') { state.program = 'all'; store.set('program', 'all'); } history.replaceState(null, '', location.pathname); }
  if (state.profile === 'knu' && !['today', 'schedule', 'tasks', 'learn', 'tech', 'tests', 'progress'].includes(state.tab)) state.tab = 'today';
  applyProfile();
  render();
  if (!state.profile) profileSheet();
  checkReminders();
  setInterval(() => { checkReminders(); if (state.tab === 'today') render(); }, 60_000);
  // таймер для тестів з обмеженням часу (minutes у _tests)
  setInterval(() => {
    const z = state.quiz; if (!z || !z.until || z.pos >= z.items.length) return;
    const left = Math.max(0, Math.ceil((z.until - Date.now()) / 1000));
    if (!left) {
      for (let k = z.pos + (z.picked !== null ? 1 : 0); k < z.items.length; k++) z.wrong.push(z.items[k]);
      z.timeUp = true; z.pos = z.items.length;
      const r = state.quizRes[z.id] || { best: 0 }, pct = Math.round(z.score / z.items.length * 100);
      state.quizRes[z.id] = { best: Math.max(r.best || 0, pct), last: pct, at: iso(today()) }; store.set('quizRes', state.quizRes);
      return render();
    }
    const el = document.getElementById('qtimer'); if (el) el.textContent = `⏱ ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); checkReminders(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
init();
