import {profile} from './profile.js';
import {rank} from './match.js';

const $ = id => document.getElementById(id);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback } };

let prefs = load('j4j-prefs', {minimum: 60000});
let saved = load('j4j-saved', {});
let tracking = load('j4j-tracking', {});
let cached = load('j4j-feed', null);
let jobs = cached?.jobs || [];
let password = sessionStorage.getItem('j4j-password') || '';
let filter = 'all';
let feedView = 'feed';

const STATUSES = ['Not tracked', 'Interested', 'Applied', 'Interview', 'Offer', 'Rejected', 'Withdrawn'];
const APPLIED = ['Applied', 'Interview', 'Offer', 'Rejected'];
const WARN = new Set(['Seniority may be a stretch', 'Below salary target', 'Check experience requirement']);
const INFO = new Set(['Salary not disclosed', 'Salary is estimated', 'Salary range overlaps or needs confirmation']);

/* ---------- helpers ---------- */
function el(tag, txt, cls) { const n = document.createElement(tag); if (txt !== undefined) n.textContent = txt; if (cls) n.className = cls; return n }
function icon(name, cls) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}
function persist() { localStorage.setItem('j4j-saved', JSON.stringify(saved)); localStorage.setItem('j4j-tracking', JSON.stringify(tracking)) }
function sync(body) { if (!password) return; api('state', {method: 'POST', body: JSON.stringify(body)}).catch(e => toast('Not synced: ' + e.message)) }
async function loadState() {
  if (!password) return;
  try {
    const s = await api('state');
    saved = {...saved, ...s.saved}; tracking = {...tracking, ...s.tracking};
    if (s.prefs) { prefs = {...prefs, ...s.prefs}; $('minimum').value = prefs.minimum }
    persist(); localStorage.setItem('j4j-prefs', JSON.stringify(prefs)); render();
  } catch (e) { setStatus(e.message, 'error') }
}
function safeUrl(u) { try { const x = new URL(u); return ['https:', 'http:'].includes(x.protocol) ? x.href : null } catch { return null } }
const money = n => n >= 1000 ? '$' + Math.round(n / 1000) + 'k' : '$' + Math.round(n).toLocaleString();
function salaryText(j) {
  if (!j.min && !j.max) return null;
  if (j.min && j.max && j.max !== j.min) return money(j.min) + ' – ' + money(j.max);
  return money(j.min || j.max);
}
function ago(date) {
  if (!date) return '';
  const t = Date.parse(date); if (Number.isNaN(t)) return String(date).slice(0, 10);
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return '1d ago';
  if (days < 30) return days + 'd ago';
  return new Date(t).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
}
let toastTimer;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2400) }
function setStatus(msg, kind = '') { $('statusText').textContent = msg; $('status').className = 'status' + (kind ? ' ' + kind : '') }
function setMode() {
  const live = jobs.length > 0;
  $('mode').classList.toggle('live', live);
  $('modeText').textContent = live ? 'Live' : 'Ready';
}

/* ---------- job card ---------- */
function card(j, i) {
  const c = el('article', undefined, 'job');
  c.style.setProperty('--i', Math.min(i, 12));
  if (j.score >= 75) c.classList.add('top');

  const top = el('div', undefined, 'job-top');
  const main = el('div', undefined, 'job-main');
  main.append(el('h3', j.title, 'job-title'));
  const meta = el('div', undefined, 'job-meta');
  const company = el('span', undefined, 'company'); company.append(icon('briefcase'), document.createTextNode(j.company));
  const loc = el('span'); loc.append(icon(j.remote ? 'globe' : 'pin'), document.createTextNode(j.location));
  meta.append(company, loc);
  main.append(meta);

  const scoreWrap = el('div');
  const tier = j.score >= 75 ? 'hi' : j.score >= 55 ? 'mid' : 'low';
  const score = el('div', undefined, 'score ' + tier);
  score.style.setProperty('--p', j.score);
  score.setAttribute('role', 'img');
  score.setAttribute('aria-label', j.score + '% fit score');
  const num = el('b', String(j.score)); num.append(el('small', '%'));
  score.append(num);
  scoreWrap.append(score, el('span', 'Fit', 'score-label'));
  top.append(main, scoreWrap);
  c.append(top);

  const pay = el('div', undefined, 'job-pay');
  const s = salaryText(j);
  const sal = el('span', undefined, 'salary' + (s ? '' : ' none'));
  sal.append(icon('cash'), document.createTextNode(s || 'Salary not disclosed'));
  pay.append(sal);
  if (j.estimated) pay.append(el('span', 'Estimated', 'tag est'));
  if (j.remote) { const r = el('span', undefined, 'tag remote'); r.append(icon('globe'), document.createTextNode('Remote')); pay.append(r) }
  if (j.demo) pay.append(el('span', 'Sample', 'tag sample'));
  const when = ago(j.date);
  if (when) { const d = el('span', undefined, 'tag date'); d.append(icon('clock'), document.createTextNode(when)); pay.append(d) }
  c.append(pay);

  const reasons = j.reasons.filter(r => !INFO.has(r));
  if (reasons.length) {
    const chips = el('div', undefined, 'chips');
    reasons.slice(0, 3).forEach(r => chips.append(el('span', r, 'chip ' + (WARN.has(r) ? 'warn' : 'good'))));
    if (reasons.length > 3) chips.append(el('span', '+' + (reasons.length - 3), 'chip'));
    c.append(chips);
  }

  const details = el('details');
  const summary = el('summary', 'Details & fit notes'); summary.append(icon('chevron'));
  const body = el('div', undefined, 'details-body');
  body.append(el('p', j.description || 'Read the full employer listing for qualifications.'));
  const list = el('ul'); j.reasons.forEach(r => list.append(el('li', r))); body.append(list);
  details.append(summary, body);
  c.append(details);

  const actions = el('div', undefined, 'job-actions');
  const isSaved = Boolean(saved[j.id]);
  const save = el('button', undefined, 'icon-btn');
  save.type = 'button';
  save.setAttribute('aria-pressed', String(isSaved));
  save.setAttribute('aria-label', isSaved ? 'Remove from saved' : 'Save job');
  save.title = isSaved ? 'Saved' : 'Save';
  save.append(icon('heart'));
  save.addEventListener('click', () => { if (saved[j.id]) delete saved[j.id]; else saved[j.id] = j; persist(); sync({type: 'save', job: j, saved: Boolean(saved[j.id])}); toast(saved[j.id] ? 'Saved to favorites' : 'Removed from saved'); render() });
  actions.append(save);

  const wrap = el('div', undefined, 'status-select');
  const select = el('select');
  select.setAttribute('aria-label', 'Application status');
  for (const st of STATUSES) { const o = el('option', st); o.value = st; select.append(o) }
  select.value = tracking[j.id]?.status || 'Not tracked';
  if (tracking[j.id]) wrap.classList.add('set');
  select.addEventListener('change', () => { if (select.value === 'Not tracked') delete tracking[j.id]; else tracking[j.id] = {job: j, status: select.value}; persist(); sync({type: 'track', job: j, status: select.value}); toast(select.value === 'Not tracked' ? 'Removed from tracker' : 'Marked as ' + select.value); render() });
  wrap.append(select, icon('chevron'));
  actions.append(wrap);

  const url = safeUrl(j.url);
  if (url && !j.demo) {
    const a = el('a', undefined, 'btn btn-primary apply');
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.setAttribute('aria-label', 'Apply for ' + j.title + ' at ' + j.company + ' (opens in new tab)');
    a.append(el('span', 'Apply'), icon('external'));
    actions.append(a);
  } else {
    const a = el('span', undefined, 'btn apply disabled');
    a.setAttribute('aria-disabled', 'true');
    a.title = j.demo ? 'Sample listing — no real application link' : 'No application link provided';
    a.append(el('span', j.demo ? 'Sample' : 'No link'));
    actions.append(a);
  }
  c.append(actions);
  return c;
}

function empty(iconName, title, text) { const e = el('div', undefined, 'empty'); e.append(icon(iconName), el('b', title), el('p', text)); return e }
function fill(id, items, emptyState) {
  const target = $(id);
  target.replaceChildren();
  if (!items.length) { target.append(emptyState); return }
  items.forEach((j, i) => target.append(card(j, i)));
}

/* ---------- render ---------- */
function render() {
  const ranked = rank(jobs, prefs.minimum);
  const q = $('search').value.trim().toLowerCase();
  const appliedJobs = Object.values(tracking).filter(x => APPLIED.includes(x.status)).map(x => x.job);
  const savedJobs = Object.values(saved);
  // Keep every saved/tracked ID, even if two applications share a title.
  const viewJobs = feedView === 'saved' ? savedJobs : appliedJobs;
  const source = feedView === 'feed' ? ranked : viewJobs.map(j => rank([j], 0)[0]).filter(Boolean).sort((a,b) => b.score-a.score);
  const visible = source.filter(j => (j.title + ' ' + j.company).toLowerCase().includes(q) && (filter === 'all' || (filter === 'remote' && j.remote) || (filter === 'local' && !j.remote)));
  const filtered = q || filter !== 'all';
  const emptyState = filtered ? empty('search', 'No matches', 'Try a different search or filter.') : feedView === 'saved' ? empty('heart', 'Nothing saved yet', 'Tap the heart on any job to keep it here.') : feedView === 'applied' ? empty('tracker', 'No applications yet', 'Mark a job as Applied to view it here.') : empty('search', 'No matches', 'Tap Find jobs to load fresh listings.');
  fill('jobs', visible, emptyState);
  for (const b of document.querySelectorAll('.stats button')) b.setAttribute('aria-pressed', String(b.dataset.view === feedView));
  $('viewSummary').hidden = feedView === 'feed';
  $('viewSummary').textContent = feedView === 'saved' ? `${visible.length} of ${savedJobs.length} saved jobs` : `${visible.length} of ${appliedJobs.length} applications`;
  fill('savedJobs', rank(Object.values(saved), 0), empty('heart', 'Nothing saved yet', 'Tap the heart on any job to keep it here.'));
  fill('trackedJobs', rank(Object.values(tracking).map(x => x.job), 0), empty('tracker', 'No applications tracked', 'Set a status on any job card to follow it here.'));

  const pipe = $('pipeline'); pipe.replaceChildren();
  for (const st of STATUSES.slice(1)) {
    const n = Object.values(tracking).filter(x => x.status === st).length;
    const p = el('span', undefined, 'pipe' + (n ? '' : ' zero')); p.append(el('b', String(n)), document.createTextNode(st)); pipe.append(p);
  }

  const savedN = Object.keys(saved).length;
  $('count').textContent = ranked.length;
  $('savedCount').textContent = savedN;
  $('appliedCount').textContent = appliedJobs.length;
  $('savedBadge').hidden = !savedN;
  $('savedBadge').textContent = savedN > 99 ? '99+' : savedN;
  setMode();
}

async function api(path, opts = {}) {
  const response = await fetch('/.netlify/functions/' + path, {...opts, headers: {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + password, ...opts.headers}});
  let data;
  try { data = await response.json() } catch { throw Error('Backend not available. Deploy through Netlify first.') }
  if (!response.ok) throw Error(data.error || 'Request failed');
  return data;
}

/* ---------- profile & settings ---------- */
$('minimum').value = prefs.minimum;
$('password').value = password;
{
  const p = $('profile');
  const head = el('div', undefined, 'profile-head');
  const info = el('div'); info.append(el('b', profile.name), el('span', profile.education));
  head.append(el('div', profile.name.slice(0, 1), 'avatar'), info);
  const exp = el('ul'); profile.experience.forEach(x => exp.append(el('li', x)));
  const skills = el('div', undefined, 'chips'); profile.skills.forEach(x => skills.append(el('span', x, 'chip')));
  const projects = el('ul'); profile.projects.forEach(x => projects.append(el('li', x)));
  p.append(head, el('h3', 'Experience'), exp, el('h3', 'Skills'), skills, el('h3', 'Projects'), projects);
}
$('prefsForm').addEventListener('submit', e => {
  e.preventDefault();
  prefs.minimum = Math.max(0, Number($('minimum').value) || 0);
  password = $('password').value;
  sessionStorage.setItem('j4j-password', password);
  localStorage.setItem('j4j-prefs', JSON.stringify(prefs));
  sync({type: 'prefs', minimum: prefs.minimum, filter});
  loadState();
  $('pushStatus').textContent = 'Preferences saved for this browser.';
  toast('Preferences saved');
  render();
});

/* ---------- navigation ---------- */
const tabs = [...document.querySelectorAll('.tabbar button')];
function showTab(name, scroll = true) {
  for (const panel of document.querySelectorAll('.panel')) panel.hidden = panel.id !== name;
  for (const b of tabs) { if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current') }
  sessionStorage.setItem('j4j-tab', name);
  if (scroll) window.scrollTo({top: 0, behavior: 'instant' in window ? 'instant' : 'auto'});
}
tabs.forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
const lastTab = sessionStorage.getItem('j4j-tab');
if (lastTab && $(lastTab)?.classList.contains('panel')) showTab(lastTab, false);

const appbar = document.querySelector('.appbar');
const onScroll = () => appbar.classList.toggle('scrolled', window.scrollY > 4);
window.addEventListener('scroll', onScroll, {passive: true}); onScroll();

/* ---------- search & filter ---------- */
for (const b of document.querySelectorAll('.stats button')) b.addEventListener('click', () => {
  feedView = b.dataset.view;
  $('search').value = '';
  filter = 'all';
  for (const x of document.querySelectorAll('#filter button')) x.setAttribute('aria-pressed', String(x.dataset.filter === filter));
  render();
});
$('search').addEventListener('input', render);
for (const b of document.querySelectorAll('#filter button')) b.addEventListener('click', () => {
  filter = b.dataset.filter;
  for (const x of document.querySelectorAll('#filter button')) x.setAttribute('aria-pressed', String(x === b));
  render();
});

/* ---------- live refresh ---------- */
if (cached) setStatus(cached.jobs.length + ' saved live listings from last search · ' + new Date(cached.at).toLocaleString());
$('refresh').addEventListener('click', async () => {
  if (!password) { setStatus('Open Me and enter your personal access password first.', 'error'); return }
  const b = $('refresh');
  b.disabled = true; b.classList.add('spin');
  setStatus('Searching live listings…');
  try {
    const data = await api('jobs');
    jobs = data.jobs;
    localStorage.setItem('j4j-feed', JSON.stringify({jobs, at: Date.now()}));
    const src = (data.sources || []).map(x => x.source + (x.ok ? ' ' + x.count : ' unavailable')).join(' · ');
    setStatus(jobs.length + ' live listings · ' + new Date().toLocaleString() + (src ? ' · ' + src : ''), data.partial ? '' : 'ok');
    render();
  } catch (e) {
    setStatus(e.message + ' Existing feed retained.', 'error');
  } finally {
    b.disabled = false; b.classList.remove('spin');
  }
});

/* ---------- PWA & push ---------- */
let registration;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').then(r => registration = r).catch(() => {});
function decode(s) { const padded = (s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(padded), x => x.charCodeAt(0)) }
$('enablePush').addEventListener('click', async () => {
  try {
    if (!registration || !('PushManager' in window) || !('Notification' in window)) throw Error('Push unavailable. On iPhone, add to Home Screen and reopen the installed app.');
    if (!password) throw Error('Save your access password first.');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') throw Error('Notification permission not granted.');
    const {key} = await api('push');
    const ready = await navigator.serviceWorker.ready;
    const sub = await ready.pushManager.getSubscription() || await ready.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: decode(key)});
    await api('push', {method: 'POST', body: JSON.stringify(sub.toJSON())});
    $('pushStatus').textContent = 'Phone notifications registered.';
  } catch (e) { $('pushStatus').textContent = e.message }
});
$('disablePush').addEventListener('click', async () => {
  try {
    const sub = await registration?.pushManager.getSubscription();
    if (sub) { await api('push', {method: 'DELETE', body: JSON.stringify({endpoint: sub.endpoint})}); await sub.unsubscribe() }
    $('pushStatus').textContent = 'Phone notifications disabled.';
  } catch (e) { $('pushStatus').textContent = e.message }
});

render();
loadState();
