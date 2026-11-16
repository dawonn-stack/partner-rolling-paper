import { createStore } from './store.js';

const CFG = window.WARM_CONFIG;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const snackById = Object.fromEntries(CFG.SNACKS.map((s) => [s.id, s]));
const params = new URLSearchParams(location.search);
const isWall = params.get('mode') === 'wall';

const state = {
  view: 'home',
  snack: null,
  to: 'all',
  items: [],        // 현재 목록에 불러온 카드 (최신순)
  cursor: null,
  hasMore: false,
  loading: false,
  total: 0,         // 전체 카드 수 (난로 온도용)
  counts: null,     // 받는 분 필터 기준 간식별 개수
  filter: 'all',
  snackFilter: 'all',
  newIds: new Set(),
};

let store;

/* ---------- helpers ---------- */
function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
}

function snackImg(snack, cls = '') {
  const img = el('img', { src: snack.img, alt: snack.name, class: cls, loading: 'lazy' });
  img.onerror = () => img.replaceWith(el('span', { class: 'fallback', 'aria-label': snack.name }, snack.emoji));
  return img;
}

function toLabel(m) {
  if (m.to === 'partner' && m.toCompany) return `${m.toCompany}에게`;
  return (CFG.RECIPIENTS.find((r) => r.id === m.to) || CFG.RECIPIENTS[0]).label;
}
const fromLabel = (m) => (m.anonymous ? '— 익명의 따뜻한 마음' : `— ${m.fromCompany ? m.fromCompany + ' ' : ''}${m.fromName}`);
const senderShort = (m) => (m.anonymous ? '익명' : `${m.fromCompany} ${m.fromName}`.trim());

function tilt(id) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0;
  return ((h % 5) - 2) * 0.6;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('is-shown');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('is-shown'), 2600);
}

/* ---------- navigation ---------- */
function go(view) {
  state.view = view;
  $$('.view').forEach((v) => v.classList.toggle('is-active', v.id === `view-${view}`));
  if (view === 'write') renderPreview();
  if (view === 'stove' && !isWall) refreshStove();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (!isWall) history.replaceState(null, '', view === 'home' ? location.pathname : `#${view}`);
}

/* ---------- step 1: pick ---------- */
function renderSnacks() {
  const grid = $('#snack-grid');
  grid.replaceChildren(...CFG.SNACKS.map((s) => el('button', {
    type: 'button', class: 'snack', role: 'radio', id: `snack-${s.id}`,
    'aria-checked': String(state.snack === s.id),
    onclick: () => selectSnack(s.id),
    ondblclick: () => { selectSnack(s.id); go('write'); },
  },
  el('span', { class: 'snack-check', 'aria-hidden': 'true' }, '✓'),
  el('div', { class: 'snack-art' }, snackImg(s)),
  el('p', { class: 'snack-name' }, s.name),
  el('p', { class: 'snack-line' }, s.line))));
}

function selectSnack(id) {
  state.snack = id;
  $$('.snack').forEach((b) => b.setAttribute('aria-checked', String(b.id === `snack-${id}`)));
  $('#btn-to-write').disabled = false;
}

/* ---------- step 2: write ---------- */
function setupForm() {
  $('#to-chips').replaceChildren(...CFG.RECIPIENTS.map((r) => el('button', {
    type: 'button', class: 'chip', role: 'radio', 'data-to': r.id, 'aria-checked': String(r.id === state.to),
    onclick: () => {
      state.to = r.id;
      $$('#to-chips .chip').forEach((c) => c.setAttribute('aria-checked', String(c.dataset.to === r.id)));
      $('#to-company').classList.toggle('is-hidden', r.id !== 'partner');
      renderPreview();
    },
  }, r.label)));

  $('#to-company').replaceChildren(
    el('option', { value: '' }, '파트너사를 선택하세요'),
    ...CFG.PARTNERS.map((p) => el('option', { value: p }, p)),
  );
  $('#from-company-select').replaceChildren(
    el('option', { value: '' }, '소속을 선택하세요'),
    el('option', { value: 'Google Cloud' }, 'Google Cloud'),
    ...CFG.PARTNERS.map((p) => el('option', { value: p }, p)),
    el('option', { value: '__etc' }, '기타 (직접 입력)'),
  );

  $('#from-company-select').addEventListener('change', (e) => {
    const etc = e.target.value === '__etc';
    $('#from-company-etc').classList.toggle('is-hidden', !etc);
    if (etc) $('#from-company-etc').focus();
    renderPreview();
  });
  $('#anonymous').addEventListener('change', (e) => {
    const anon = e.target.checked;
    $('#sender-fields').classList.toggle('is-disabled', anon);
    ['#from-name', '#from-company-select', '#from-company-etc'].forEach((s) => ($(s).disabled = anon));
    $('#form-error').textContent = '';
    renderPreview();
  });
  ['#from-name', '#from-company-etc', '#message', '#to-company'].forEach((s) =>
    $(s).addEventListener('input', renderPreview));
  $('#write-form').addEventListener('submit', onSubmit);
}

function fromCompany() {
  const v = $('#from-company-select').value;
  return v === '__etc' ? $('#from-company-etc').value.trim() : v;
}

function draft() {
  const anonymous = $('#anonymous').checked;
  return {
    snack: state.snack,
    to: state.to,
    toCompany: state.to === 'partner' ? $('#to-company').value : '',
    anonymous,
    fromName: anonymous ? '' : $('#from-name').value.trim(),
    fromCompany: anonymous ? '' : fromCompany(),
    text: $('#message').value.trim(),
  };
}

function renderPreview() {
  const snack = snackById[state.snack] || CFG.SNACKS[0];
  const d = draft();
  const img = $('#preview-img');
  img.src = snack.img; img.alt = snack.name;
  $('#preview-to').textContent = toLabel(d);
  const text = $('#preview-text');
  text.textContent = d.text || `${snack.name}처럼 따끈한 마음을 적어주세요`;
  text.classList.toggle('is-placeholder', !d.text);
  $('#preview-from').textContent = d.anonymous || d.fromName ? fromLabel(d) : '— 보내는 분';
  const len = [...$('#message').value].length;
  const c = $('#counter');
  c.textContent = `${len} / ${CFG.MAX_LENGTH}`;
  c.classList.toggle('is-near', len >= CFG.MAX_LENGTH - 10);
}

function validate(d) {
  if (!d.snack) return '간식 카드를 먼저 골라주세요.';
  if (d.to === 'partner' && !d.toCompany) return '받는 파트너사를 선택해주세요.';
  if (!d.anonymous && !d.fromName) return '보내는 분 이름을 적어주세요. (익명으로 보내려면 위 스위치를 켜주세요)';
  if (!d.anonymous && !d.fromCompany) return '소속을 선택하거나 입력해주세요.';
  if (!d.text) return '메시지를 적어주세요.';
  if ([...d.text].length > CFG.MAX_LENGTH) return `메시지는 ${CFG.MAX_LENGTH}자 이내로 적어주세요.`;
  return '';
}

async function onSubmit(e) {
  e.preventDefault();
  const d = draft();
  const err = validate(d);
  $('#form-error').textContent = err;
  if (err) return;

  const btn = $('#btn-submit');
  btn.disabled = true;
  const from = $('#preview-card').getBoundingClientRect();
  try {
    const saved = await store.add(d);
    // 방금 쓴 카드가 바로 보이도록 필터 초기화
    state.filter = 'all'; state.snackFilter = 'all';
    renderFilters();
    go('stove');                         // → refreshStove() 로 최신 목록·개수 다시 불러옴
    await flyIntoStove(from, d);
    await state.refreshing;
    if (!state.items.some((m) => m.id === saved.id)) { state.items.unshift(saved); renderBasket(); }
    state.newIds = new Set([saved.id]); renderBasket(); state.newIds = new Set();
    highlight(saved.id);
    toast('온기가 난로에 담겼어요 🔥 고맙습니다!');
    $('#message').value = '';
    state.snack = null;
    renderSnacks();
    $('#btn-to-write').disabled = true;
  } catch (ex) {
    console.error(ex);
    $('#form-error').textContent = '저장 중 문제가 생겼어요. 잠시 후 다시 시도해주세요.';
  } finally {
    btn.disabled = false;
  }
}

/* ---------- animation: card → stove ---------- */
function flyIntoStove(fromRect, d) {
  return new Promise((resolve) => {
    const stove = $('#view-stove [data-stove]');
    const snack = snackById[d.snack];
    const flyer = el('div', { class: 'flyer' },
      el('article', { class: 'msg-card' },
        el('div', { class: 'msg-card-art' }, snackImg(snack)),
        el('p', { class: 'msg-card-text' }, d.text.slice(0, 28) + (d.text.length > 28 ? '…' : ''))));
    const startX = Math.min(fromRect.left + fromRect.width / 2, innerWidth / 2) - 90;
    const startY = Math.min(fromRect.top + 40, innerHeight - 260);
    flyer.style.left = `${startX}px`;
    flyer.style.top = `${startY}px`;
    document.body.append(flyer);

    requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = stove.getBoundingClientRect();
      const dx = r.left + r.width / 2 - (startX + 90);
      const dy = r.top + r.height * 0.6 - (startY + 100);
      flyer.style.transform = `translate(${dx}px, ${dy}px) scale(.12) rotate(-14deg)`;
      flyer.style.opacity = '0.2';
    }));
    setTimeout(() => {
      flyer.remove();
      stove.classList.remove('is-fed'); void stove.offsetWidth; stove.classList.add('is-fed');
      resolve();
    }, 1100);
  });
}

function highlight(id) {
  const li = $(`.basket-item[data-id="${CSS.escape(id)}"]`);
  if (!li) return;
  li.classList.remove('is-new'); void li.offsetWidth; li.classList.add('is-new');
  li.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------- stove / basket ---------- */
const PAGE = CFG.PAGE_SIZE || 48;

function renderFilters() {
  const opts = [{ id: 'all', label: '받는 분 전체' }, { id: 'google', label: 'Google Cloud 파트너팀' }, { id: 'partner', label: '파트너사' }];
  $('#filters').replaceChildren(...opts.map((o) => el('button', {
    type: 'button', class: 'chip chip-sm', role: 'radio', 'aria-checked': String(state.filter === o.id),
    onclick: () => { if (state.filter === o.id) return; state.filter = o.id; renderFilters(); refreshStove(); },
  }, o.label)));
}

function renderSnackTabs() {
  const c = state.counts;
  const count = (id) => (!c ? '·' : (id === 'all' ? c.total : c.bySnack[id] || 0).toLocaleString('ko-KR'));
  const tabs = [{ id: 'all', name: '전체', emoji: '🔥' }, ...CFG.SNACKS];
  $('#snack-tabs').replaceChildren(...tabs.map((t) => el('button', {
    type: 'button', class: 'snack-tab', role: 'tab', id: `tab-${t.id}`,
    'aria-selected': String(state.snackFilter === t.id),
    onclick: () => { if (state.snackFilter === t.id) return; state.snackFilter = t.id; renderSnackTabs(); loadBasket(true); },
  },
  t.img ? snackImg(t, 'snack-tab-img') : el('span', { class: 'snack-tab-emoji', 'aria-hidden': 'true' }, t.emoji),
  el('span', { class: 'snack-tab-name' }, t.name),
  el('span', { class: 'snack-tab-count' }, count(t.id)))));
}

function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return '방금 전';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}.${d.getDate()}`;
}

function renderTemperature() {
  const n = state.total;
  const ratio = Math.min(1, n / CFG.GOAL_COUNT);
  const temp = (20 + 80 * ratio).toFixed(1);
  $$('[data-count]').forEach((e) => (e.textContent = n.toLocaleString('ko-KR')));
  $$('[data-temp]').forEach((e) => (e.textContent = `${temp}°C`));
  $$('[data-thermo-fill]').forEach((e) => (e.style.width = `${Math.max(4, ratio * 100)}%`));
  $$('[data-stove]').forEach((e) => e.style.setProperty('--glow', (0.35 + 0.5 * ratio).toFixed(2)));
}

function renderBasket() {
  const c = state.counts;
  const resultCount = !c ? state.items.length
    : state.snackFilter === 'all' ? c.total : (c.bySnack[state.snackFilter] || 0);
  $('#result-count').textContent = resultCount.toLocaleString('ko-KR');

  const more = $('#btn-more');
  more.classList.toggle('is-hidden', !state.hasMore || isWall);
  more.disabled = state.loading;
  const left = Math.max(0, resultCount - state.items.length);
  more.textContent = state.loading ? '불러오는 중…' : left ? `카드 더 보기 (${left.toLocaleString('ko-KR')}장 남음)` : '카드 더 보기';

  const items = state.items.map((m) => {
    const snack = snackById[m.snack] || CFG.SNACKS[0];
    const isNew = state.newIds.has(m.id);
    return el('li', { class: `basket-item${isNew ? ' is-new' : ''}`, 'data-id': m.id },
      el('button', { type: 'button', style: `--tilt:${tilt(m.id)}deg`, onclick: () => openReader(m), 'aria-label': `${snack.name} 카드 읽기` },
        snackImg(snack),
        el('div', {},
          el('p', { class: 'bi-text' }, m.text),
          el('p', { class: 'bi-from' }, `${toLabel(m)} · ${senderShort(m)} · ${timeAgo(m.createdAt)}`))));
  });
  $('#basket').replaceChildren(...items);
  $('#empty').classList.toggle('is-shown', items.length === 0 && !state.loading);
}

// 목록 불러오기 (reset=true 면 처음부터, 아니면 다음 페이지 이어 붙이기)
async function loadBasket(reset = false) {
  if (state.loading && !reset) return;
  const token = (state.loadToken = (state.loadToken || 0) + 1);
  state.loading = true;
  if (reset) { state.items = []; state.cursor = null; state.hasMore = false; }
  renderBasket();
  try {
    const res = await store.page({ to: state.filter, snack: state.snackFilter, cursor: state.cursor });
    if (token !== state.loadToken) return; // 필터가 바뀌어 더 최신 요청이 있음
    state.items = reset ? res.items : [...state.items, ...res.items];
    state.cursor = res.cursor;
    state.hasMore = res.hasMore;
  } catch (e) {
    console.error(e);
    toast('카드를 불러오지 못했어요. 잠시 후 다시 시도해주세요.');
  } finally {
    if (token === state.loadToken) { state.loading = false; renderBasket(); }
  }
}

// 개수 집계: 전체(난로 온도) + 받는 분 필터 기준 간식별
async function loadCounts() {
  try {
    const [overall, filtered] = await Promise.all([
      store.counts({ to: 'all' }),
      state.filter === 'all' ? null : store.counts({ to: state.filter }),
    ]);
    state.total = overall.total;
    state.counts = filtered || overall;
    renderTemperature(); renderSnackTabs(); renderBasket();
  } catch (e) { console.error(e); }
}

function refreshStove() {
  if (!store) return Promise.resolve();
  state.refreshing = Promise.all([loadBasket(true), loadCounts()]);
  return state.refreshing;
}

function openReader(m) {
  const snack = snackById[m.snack] || CFG.SNACKS[0];
  $('#reader-img').src = snack.img; $('#reader-img').alt = snack.name;
  $('#reader-to').textContent = toLabel(m);
  $('#reader-text').textContent = m.text;
  $('#reader-from').textContent = fromLabel(m);
  $('#reader').showModal();
}

// 라이브 월: 최신 카드 실시간 구독
function startWall() {
  document.body.classList.add('is-wall');
  go('stove');
  let first = true;
  const seen = new Set();
  store.watchLatest((list) => {
    state.newIds = new Set(first ? [] : list.filter((m) => !seen.has(m.id)).map((m) => m.id));
    list.forEach((m) => seen.add(m.id));
    state.items = list; state.hasMore = false;
    renderBasket();
    if (!first && state.newIds.size) {
      const stove = $('#view-stove [data-stove]');
      stove.classList.remove('is-fed'); void stove.offsetWidth; stove.classList.add('is-fed');
      loadCounts();
    }
    state.newIds = new Set();
    first = false;
  });
  loadCounts();
  setInterval(loadCounts, 5 * 60_000);
}

/* ---------- init ---------- */
async function init() {
  $('#event-name').textContent = CFG.EVENT_NAME;
  $('#message').maxLength = CFG.MAX_LENGTH;
  renderSnacks();
  setupForm();
  renderFilters();
  renderSnackTabs();
  $('#btn-more').addEventListener('click', () => loadBasket(false));
  setInterval(() => state.view === 'stove' && renderBasket(), 60_000); // 'n분 전' 갱신

  $('#btn-start').addEventListener('click', () => go('pick'));
  $('#btn-peek').addEventListener('click', () => go('stove'));
  $('#brand-home').addEventListener('click', () => go('home'));
  $('#btn-to-write').addEventListener('click', () => state.snack && go('write'));
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  $('#reader-close').addEventListener('click', () => $('#reader').close());
  $('#reader').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  store = await createStore();

  if (isWall) { startWall(); return; }
  loadCounts(); // 첫 화면의 난로 온도·카드 수
  const hash = location.hash.slice(1);
  if (hash === 'stove' || hash === 'pick') go(hash);
}

init();
