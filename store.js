// 저장소 어댑터
// 화면 코드는 아래 인터페이스만 사용합니다.
//   add(msg)                         → 카드 1장 저장
//   page({ to, snack, cursor })      → 최신순 카드 PAGE_SIZE장 + 다음 페이지 커서
//   listAll({ to })                  → (카루셀 전용) 조건에 맞는 전체 카드 최신순 조회
//   counts({ to })                   → { total, bySnack: { [snackId]: n } }
//   watchLatest(cb)                  → (라이브 월 전용) 최신 PAGE_SIZE장 실시간 구독
//   watchNew(cb, { to, intervalMs }) → (카루셀 전용) 신규 카드 실시간 감지용 최신 목록 구독
//
// local    → localStorage + BroadcastChannel (프로토타입/데모)
// firebase → Cloud Firestore. 무료(Spark) 요금제의 하루 읽기 5만 건 안에서 운영되도록
//            "필요한 만큼만" 읽습니다: 목록은 페이지 단위, 개수는 집계(count) 쿼리.

const CFG = window.WARM_CONFIG;
const LS_KEY = 'warm_messages_v1';
const PAGE = CFG.PAGE_SIZE || 48;

const SAMPLES = [
  { snack: 'mandu', fromName: '김구글', fromCompany: 'Google Cloud', to: 'all', toCompany: '',
    text: '올 한 해 함께 빚어온 성과들, 손만두처럼 꽉 찬 한 해였어요. 내년에도 잘 부탁드립니다!' },
  { snack: 'hotteok', fromName: '이파트너', fromCompany: '클루커스', to: 'google', toCompany: '',
    text: '추운 날에도 늘 먼저 손 내밀어 주셔서 감사합니다. 덕분에 든든했어요 🙌' },
  { snack: 'bungeoppang', fromName: '박클라우드', fromCompany: '메가존클라우드', to: 'all', toCompany: '',
    text: '붕어빵은 둘이 먹어야 더 맛있죠. 2027년도 함께 바삭하게!' },
  { snack: 'hotchoco', fromName: '최제미나이', fromCompany: 'Google Cloud', to: 'partner', toCompany: '베스핀 글로벌',
    text: '바쁜 연말, 달콤한 핫초코 한 잔처럼 잠깐 쉬어가세요. 늘 고맙습니다 ☕' },
  { snack: 'goguma', anonymous: true, fromName: '', fromCompany: '', to: 'all', toCompany: '',
    text: '호호 불어가며 같이 고생한 프로젝트들 잊지 못할 거예요. 모두 따뜻한 연말 보내세요!' },
  { snack: 'hoppang', fromName: '한온기', fromCompany: '골든플래닛', to: 'google', toCompany: '',
    text: '겉은 포근, 속은 따끈한 파트너팀 덕분에 한 해가 행복했습니다 🧡' },
].map((m, i) => ({ ...m, id: 'sample-' + i, sample: true, createdAt: Date.now() - (6 - i) * 3600e3 }));

function sanitize(msg) {
  const s = (v, n) => String(v || '').trim().slice(0, n);
  const anonymous = !!msg.anonymous;
  return {
    snack: s(msg.snack, 20),
    anonymous,
    fromName: anonymous ? '' : s(msg.fromName, 20),
    fromCompany: anonymous ? '' : s(msg.fromCompany, 30),
    to: s(msg.to, 10),
    toCompany: s(msg.toCompany, 30),
    text: s(msg.text, CFG.MAX_LENGTH),
  };
}

const matches = (m, { to = 'all', snack = 'all' } = {}) =>
  (to === 'all' || m.to === to) && (snack === 'all' || m.snack === snack);

/* ---------------- local (데모) ---------------- */
function createLocalStore() {
  const channel = 'BroadcastChannel' in window ? new BroadcastChannel('warm-messages') : null;
  const watchers = new Set();
  const read = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
  const all = () => (CFG.SEED_SAMPLES ? [...SAMPLES, ...read()] : read()).sort((a, b) => b.createdAt - a.createdAt);
  const emit = () => { const l = all().slice(0, PAGE); watchers.forEach((cb) => cb(l)); };
  window.addEventListener('storage', (e) => { if (e.key === LS_KEY) emit(); });
  if (channel) channel.onmessage = emit;

  return {
    kind: 'local',
    async add(msg) {
      const id = crypto.randomUUID?.() ?? `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item = { ...sanitize(msg), id, createdAt: Date.now() };
      localStorage.setItem(LS_KEY, JSON.stringify([...read(), item]));
      emit();
      channel && channel.postMessage('added');
      return item;
    },
    async page(f = {}) {
      const list = all().filter((m) => matches(m, f));
      const start = f.cursor || 0;
      const items = list.slice(start, start + PAGE);
      return { items, cursor: start + items.length, hasMore: start + items.length < list.length };
    },
    async counts({ to = 'all' } = {}) {
      const list = all().filter((m) => matches(m, { to }));
      const bySnack = {};
      CFG.SNACKS.forEach((s) => (bySnack[s.id] = list.filter((m) => m.snack === s.id).length));
      return { total: list.length, bySnack };
    },
    async listAll(f = {}) {
      return all().filter((m) => matches(m, f));
    },
    watchLatest(cb) { watchers.add(cb); cb(all().slice(0, PAGE)); return () => watchers.delete(cb); },
    watchNew(cb, f = {}) {
      const wrapped = () => cb(all().filter((m) => matches(m, f)).slice(0, PAGE));
      watchers.add(wrapped);
      return () => watchers.delete(wrapped);
    },
  };
}

/* ---------------- firebase (운영) ---------------- */
async function createFirebaseStore() {
  const v = '10.12.2';
  const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${v}/firebase-app.js`);
  const fs = await import(`https://www.gstatic.com/firebasejs/${v}/firebase-firestore.js`);
  const app = initializeApp(CFG.FIREBASE);
  const db = fs.getFirestore(app);
  const col = fs.collection(db, CFG.COLLECTION);

  const toItem = (d) => {
    const data = d.data();
    return { ...data, id: d.id, createdAt: data.createdAt?.toMillis?.() ?? Date.now() };
  };
  const filters = ({ to = 'all', snack = 'all' } = {}) => {
    const w = [fs.where('hidden', '==', false)];
    if (to !== 'all') w.push(fs.where('to', '==', to));
    if (snack !== 'all') w.push(fs.where('snack', '==', snack));
    return w;
  };

  return {
    kind: 'firebase',
    async add(msg) {
      const item = { ...sanitize(msg), hidden: false, createdAt: fs.serverTimestamp() };
      const ref = await fs.addDoc(col, item);
      return { ...item, id: ref.id, createdAt: Date.now() };
    },
    // 읽기 비용: 불러온 카드 수만큼 (최대 PAGE_SIZE)
    async page(f = {}) {
      const parts = [...filters(f), fs.orderBy('createdAt', 'desc')];
      if (f.cursor) parts.push(fs.startAfter(f.cursor));
      parts.push(fs.limit(PAGE));
      const snap = await fs.getDocs(fs.query(col, ...parts));
      return {
        items: snap.docs.map(toItem),
        cursor: snap.docs[snap.docs.length - 1] || null,
        hasMore: snap.docs.length === PAGE,
      };
    },
    // 읽기 비용: 쿼리당 1건 (카드 1,000장마다 +1)
    async counts({ to = 'all' } = {}) {
      const count = async (snack) =>
        (await fs.getCountFromServer(fs.query(col, ...filters({ to, snack })))).data().count;
      const ids = CFG.SNACKS.map((s) => s.id);
      const [total, ...each] = await Promise.all([count('all'), ...ids.map(count)]);
      const bySnack = {};
      ids.forEach((id, i) => (bySnack[id] = each[i]));
      return { total, bySnack };
    },
    async listAll(f = {}) {
      const snap = await fs.getDocs(fs.query(col, ...filters(f), fs.orderBy('createdAt', 'desc')));
      return snap.docs.map(toItem);
    },
    // 라이브 월 전용: 최초 PAGE_SIZE건 + 새 카드 1장당 1건
    watchLatest(cb) {
      const q = fs.query(col, ...filters(), fs.orderBy('createdAt', 'desc'), fs.limit(PAGE));
      return fs.onSnapshot(q, (snap) => cb(snap.docs.map(toItem)));
    },
    watchNew(cb, f = {}) {
      const q = fs.query(col, ...filters(f), fs.orderBy('createdAt', 'desc'), fs.limit(PAGE));
      return fs.onSnapshot(q, (snap) => cb(snap.docs.map(toItem)));
    },
  };
}

/* ---------------- supabase (무료 운영 · 빌링 불필요) ---------------- */
async function createSupabaseStore() {
  const baseUrl = CFG.SUPABASE.url.replace(/\/+$/, '').replace(/\/rest\/v1$/, '');
  const key = CFG.SUPABASE.anonKey;
  const table = CFG.COLLECTION;
  const restUrl = `${baseUrl}/rest/v1/${table}`;

  const baseHeaders = {
    apikey: key,
    'Content-Type': 'application/json',
    // 레거시 JWT anon key(eyJ...)인 경우에만 Authorization 헤더 추가 (신규 sb_publishable_ 키는 apikey 헤더만 사용)
    ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}),
  };

  const toItem = (row) => ({
    id: row.id,
    snack: row.snack,
    anonymous: !!row.anonymous,
    fromName: row.from_name || '',
    fromCompany: row.from_company || '',
    to: row.to_type || 'all',
    toCompany: row.to_company || '',
    text: row.text || '',
    createdAt: row.created_at ? Date.parse(row.created_at) : Date.now(),
  });

  const buildFilterQuery = ({ to = 'all', snack = 'all' } = {}) => {
    const p = new URLSearchParams({ hidden: 'eq.false' });
    if (to !== 'all') p.set('to_type', `eq.${to}`);
    if (snack !== 'all') p.set('snack', `eq.${snack}`);
    return p;
  };

  const fetchCount = async (f) => {
    const p = buildFilterQuery(f);
    p.set('select', 'id');
    p.set('limit', '1');
    const res = await fetch(`${restUrl}?${p.toString()}`, {
      headers: { ...baseHeaders, Prefer: 'count=exact' },
    });
    if (!res.ok) throw new Error(`Supabase count failed: ${res.status}`);
    const range = res.headers.get('content-range') || '';
    const total = Number(range.split('/')[1]);
    return Number.isFinite(total) ? total : 0;
  };

  return {
    kind: 'supabase',
    async add(msg) {
      const s = sanitize(msg);
      const res = await fetch(restUrl, {
        method: 'POST',
        headers: { ...baseHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({
          snack: s.snack,
          anonymous: s.anonymous,
          from_name: s.fromName,
          from_company: s.fromCompany,
          to_type: s.to,
          to_company: s.toCompany,
          text: s.text,
          hidden: false,
        }),
      });
      if (!res.ok) throw new Error(`Supabase insert failed: ${res.status}`);
      const rows = await res.json();
      return toItem(rows[0] || { ...s, id: `tmp-${Date.now()}` });
    },
    async page(f = {}) {
      const start = Number(f.cursor) || 0;
      const p = buildFilterQuery(f);
      p.set('select', 'id,snack,anonymous,from_name,from_company,to_type,to_company,text,created_at');
      p.set('order', 'created_at.desc');
      p.set('limit', String(PAGE));
      p.set('offset', String(start));
      const res = await fetch(`${restUrl}?${p.toString()}`, { headers: baseHeaders });
      if (!res.ok) throw new Error(`Supabase query failed: ${res.status}`);
      const rows = await res.json();
      const items = rows.map(toItem);
      return { items, cursor: start + items.length, hasMore: items.length === PAGE };
    },
    async counts({ to = 'all' } = {}) {
      const ids = CFG.SNACKS.map((s) => s.id);
      const [total, ...each] = await Promise.all([
        fetchCount({ to, snack: 'all' }),
        ...ids.map((snack) => fetchCount({ to, snack })),
      ]);
      const bySnack = {};
      ids.forEach((id, i) => (bySnack[id] = each[i]));
      return { total, bySnack };
    },
    // 카루셀 전용: 전체 카드 페이지 루프로 모두 수집
    async listAll(f = {}) {
      const BATCH = 200;
      const MAX_TOTAL = 2000;
      const out = [];
      for (let offset = 0; offset < MAX_TOTAL; offset += BATCH) {
        const p = buildFilterQuery(f);
        p.set('select', 'id,snack,anonymous,from_name,from_company,to_type,to_company,text,created_at');
        p.set('order', 'created_at.desc');
        p.set('limit', String(BATCH));
        p.set('offset', String(offset));
        const res = await fetch(`${restUrl}?${p.toString()}`, { headers: baseHeaders });
        if (!res.ok) throw new Error(`Supabase listAll failed: ${res.status}`);
        const rows = await res.json();
        out.push(...rows.map(toItem));
        if (rows.length < BATCH) break;
      }
      return out;
    },
    // 라이브 월(?mode=wall) 전용: 8초 간격 자동 새로고침
    watchLatest(cb) {
      let stopped = false;
      const poll = async () => {
        if (stopped) return;
        try {
          const res = await this.page({ to: 'all', snack: 'all', cursor: 0 });
          if (!stopped) cb(res.items);
        } catch (e) {
          console.error('Supabase 라이브 월 갱신 실패', e);
        }
      };
      poll();
      const timer = setInterval(poll, 8000);
      return () => { stopped = true; clearInterval(timer); };
    },
    // 카루셀(?mode=carousel) 전용: 10초 간격 신규 카드 감지
    watchNew(cb, { to = 'all', intervalMs = 10000 } = {}) {
      let stopped = false;
      const poll = async () => {
        if (stopped) return;
        try {
          const res = await this.page({ to, snack: 'all', cursor: 0 });
          if (!stopped) cb(res.items);
        } catch (e) {
          console.error('Supabase 카루셀 실시간 갱신 실패', e);
        }
      };
      const timer = setInterval(poll, intervalMs);
      return () => { stopped = true; clearInterval(timer); };
    },
  };
}

export async function createStore() {
  if (CFG.BACKEND === 'supabase' && CFG.SUPABASE?.url && CFG.SUPABASE?.anonKey) {
    try { return await createSupabaseStore(); } catch (e) { console.error('Supabase 연결 실패, local 모드로 전환', e); }
  }
  if (CFG.BACKEND === 'firebase' && CFG.FIREBASE.projectId) {
    try { return await createFirebaseStore(); } catch (e) { console.error('Firebase 연결 실패, local 모드로 전환', e); }
  }
  return createLocalStore();
}