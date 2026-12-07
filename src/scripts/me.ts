// My Truth (/me): signs in with the same Firebase account as the app and reads ONLY that person's own data:
//   users/{uid}/backup/{group}   { v: JSON text of the app's saved values, at }  (walks, meals, weights, steps, settings)
//   users/{uid}/activities/{id}  one record per walk, run or ride (kind, startedAt, seconds, meters, steps, points)
// Route shapes come from the walks backup; when a record's route isn't there, from the Truth helper (/v1/track/get,
// the person's own ID token). Firestore rules allow only the owner. Nothing is written anywhere.
import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  OAuthProvider,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  connectAuthEmulator,
  initializeAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
} from 'firebase/firestore/lite';
import config from '../data/firebase-web.json';

const HELPER = 'https://truth-ai.jayanthpasala10.workers.dev';
const GROUPS = ['walks', 'meals', 'weights', 'steps'] as const;
const PAGE = 20;

type Kind = 'walk' | 'run' | 'cycle';
interface Activity {
  id: string;
  kind: Kind;
  startedAt: number;
  seconds: number;
  meters: number;
  steps: number;
  name?: string;
  route?: number[]; // [lat, lng, lat, lng, ...]
  points: number; // route points stored with the helper
}
interface Data {
  activities: Activity[];
  meals: Record<string, { eaten?: { n?: string; k?: number; t?: number }[]; waterMl?: number }>;
  weights: Record<string, number>;
  steps: Record<string, number>;
  backedUpAt: Date | null;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => {
  $(id).hidden = !on;
};
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const SVG = 'http://www.w3.org/2000/svg';

// ---------- numbers ----------
const km = (m: number) => (m / 1000).toFixed(m >= 100000 ? 0 : m >= 10000 ? 1 : 2);
function duration(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
function pace(a: Activity) {
  if (a.meters < 50 || a.seconds <= 0) return '';
  if (a.kind === 'cycle') return `${((a.meters / 1000) / (a.seconds / 3600)).toFixed(1)} km/h`;
  const perKm = a.seconds / (a.meters / 1000);
  return `${Math.floor(perKm / 60)}:${String(Math.round(perKm % 60)).padStart(2, '0')} /km`;
}
const kindLabel = (k: Kind) => (k === 'run' ? 'Run' : k === 'cycle' ? 'Ride' : 'Walk');
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateText = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const timeText = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// ---------- reading ----------
function parseJson(text: unknown): unknown {
  if (typeof text !== 'string') return text;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
const isKind = (k: unknown): k is Kind => k === 'walk' || k === 'run' || k === 'cycle';
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

async function load(db: ReturnType<typeof getFirestore>, uid: string): Promise<Data> {
  const data: Data = { activities: [], meals: {}, weights: {}, steps: {}, backedUpAt: null };
  const byId = new Map<string, Activity>();

  const backups = await Promise.all(
    GROUPS.map((g) => getDoc(doc(db, 'users', uid, 'backup', g)).catch(() => null)),
  );
  backups.forEach((snap, i) => {
    if (!snap?.exists()) return;
    const at = snap.get('at');
    const when = at && typeof at.toDate === 'function' ? (at.toDate() as Date) : null;
    if (when && (!data.backedUpAt || when > data.backedUpAt)) data.backedUpAt = when;
    const values = parseJson(snap.get('v'));
    if (!values || typeof values !== 'object') return;
    const v = values as Record<string, unknown>;
    switch (GROUPS[i]) {
      case 'walks': {
        const list = parseJson(v.track_sessions_v1);
        if (!Array.isArray(list)) break;
        for (const s of list) {
          if (!s || typeof s !== 'object' || !isKind(s.kind) || !num(s.startedAt)) continue;
          const id = `${s.kind}-${s.startedAt}`;
          byId.set(id, {
            id,
            kind: s.kind,
            startedAt: num(s.startedAt),
            seconds: num(s.seconds),
            meters: num(s.meters),
            steps: num(s.steps),
            name: typeof s.name === 'string' ? s.name : undefined,
            route: Array.isArray(s.route) ? s.route.filter((x: unknown) => typeof x === 'number') : undefined,
            points: Array.isArray(s.route) ? s.route.length / 2 : 0,
          });
        }
        break;
      }
      case 'meals': {
        const log = parseJson(v.day_log_v2) as { days?: Data['meals'] } | null;
        if (log?.days && typeof log.days === 'object') data.meals = log.days;
        break;
      }
      case 'weights': {
        const w = parseJson(v.weight_log_v1);
        if (w && typeof w === 'object') data.weights = w as Record<string, number>;
        break;
      }
      case 'steps': {
        const st = parseJson(v.steps_log_v1);
        if (st && typeof st === 'object') data.steps = st as Record<string, number>;
        break;
      }
    }
  });

  // Activity records: newer, and complete even when the walks backup is too big to save.
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'activities'), orderBy('startedAt', 'desc'), limit(500)));
    for (const d of snap.docs) {
      const r = d.data();
      if (!isKind(r.kind) || !num(r.startedAt)) continue;
      const old = byId.get(d.id);
      byId.set(d.id, {
        id: d.id,
        kind: r.kind,
        startedAt: num(r.startedAt),
        seconds: num(r.seconds) || old?.seconds || 0,
        meters: num(r.meters) || old?.meters || 0,
        steps: num(r.steps) || old?.steps || 0,
        name: old?.name,
        route: old?.route,
        points: num(r.points) || old?.points || 0,
      });
    }
  } catch {
    // No records yet (older app) or offline: the backup alone is fine.
  }

  data.activities = [...byId.values()].sort((a, b) => b.startedAt - a.startedAt);
  return data;
}

async function routeFromHelper(user: User, id: string): Promise<number[] | null> {
  try {
    const token = await user.getIdToken();
    const res = await fetch(`${HELPER}/v1/track/get`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body?.points) ? body.points : null;
  } catch {
    return null;
  }
}

// ---------- drawing ----------
function routeSvg(route: number[] | undefined, label: string) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'me-route');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  drawRoute(svg, route);
  return svg;
}
function drawRoute(svg: SVGSVGElement, route: number[] | undefined) {
  svg.replaceChildren();
  if (!route || route.length < 4) {
    const t = document.createElementNS(SVG, 'text');
    t.setAttribute('x', '50');
    t.setAttribute('y', '54');
    t.setAttribute('text-anchor', 'middle');
    t.textContent = 'No map';
    svg.append(t);
    return;
  }
  // Flat projection, longitude scaled by latitude so the shape isn't stretched.
  const lat0 = route[0];
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i + 1 < route.length; i += 2) {
    xs.push(route[i + 1] * kx);
    ys.push(-route[i]);
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1e-9;
  const pad = 12;
  const s = (100 - pad * 2) / span;
  const ox = pad + (100 - pad * 2 - (maxX - minX) * s) / 2;
  const oy = pad + (100 - pad * 2 - (maxY - minY) * s) / 2;
  let d = '';
  for (let i = 0; i < xs.length; i++) {
    d += `${i ? 'L' : 'M'}${(ox + (xs[i] - minX) * s).toFixed(2)} ${(oy + (ys[i] - minY) * s).toFixed(2)}`;
  }
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', d);
  svg.append(p);
}

function bars(host: HTMLElement, days: { label: string; value: number; text: string; today: boolean }[]) {
  host.replaceChildren();
  const max = Math.max(1, ...days.map((d) => d.value));
  for (const d of days) {
    const b = el('div', `me-bar${d.today ? ' today' : ''}`);
    b.title = `${d.label}: ${d.text}`;
    const em = el('em', undefined, d.value > 0 ? d.text : '');
    const i = el('i');
    i.style.height = `${Math.round((d.value / max) * 100)}%`;
    b.append(em, i, el('small', undefined, d.label));
    host.append(b);
  }
}

function lastDays(n: number) {
  const out: Date[] = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) out.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
  return out;
}

function render(user: User, data: Data) {
  $('me-name').textContent = user.displayName ? `Hi, ${user.displayName.split(' ')[0]}.` : 'Hi.';
  $('me-email').textContent = user.email ?? '';
  $('me-backup').textContent = data.backedUpAt
    ? `Last backup from your phone: ${data.backedUpAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`
    : '';

  const any =
    data.activities.length > 0 ||
    Object.keys(data.meals).length > 0 ||
    Object.keys(data.weights).length > 0 ||
    Object.keys(data.steps).length > 0;
  show('me-empty', !any);

  // Totals
  const acts = data.activities;
  show('me-totals', acts.length > 0);
  if (acts.length) {
    const now = new Date();
    const weekStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const sum = (from: number) => acts.filter((a) => a.startedAt >= from).reduce((t, a) => t + a.meters, 0);
    const count = (from: number) => acts.filter((a) => a.startedAt >= from).length;
    const stats = [
      [`${km(sum(weekStart))} km`, `this week · ${count(weekStart)} ${count(weekStart) === 1 ? 'activity' : 'activities'}`],
      [`${km(sum(monthStart))} km`, `this month · ${count(monthStart)} ${count(monthStart) === 1 ? 'activity' : 'activities'}`],
      [`${km(sum(0))} km`, `in all · ${acts.length} ${acts.length === 1 ? 'activity' : 'activities'}`],
      [duration(acts.reduce((t, a) => t + a.seconds, 0)), 'moving time in all'],
    ];
    const host = $('me-stats');
    host.replaceChildren();
    for (const [big, small] of stats) {
      const s = el('div', 'me-stat');
      s.append(el('b', undefined, big), el('span', undefined, small));
      host.append(s);
    }
  }

  // Activity list
  show('me-activities', acts.length > 0);
  const list = $('me-list');
  list.replaceChildren();
  let shown = 0;
  const more = $('me-more');
  const addPage = () => {
    for (const a of acts.slice(shown, shown + PAGE)) {
      const li = el('li', 'me-item');
      const title = a.name || `${kindLabel(a.kind)}`;
      const svg = routeSvg(a.route, `Route of the ${kindLabel(a.kind).toLowerCase()} on ${dateText(a.startedAt)}`);
      if (!a.route?.length && a.points > 0) {
        routeFromHelper(user, a.id).then((r) => r && drawRoute(svg, r));
      }
      const text = el('div');
      text.append(
        el('h3', undefined, title),
        el('p', 'me-figs', [`${km(a.meters)} km`, duration(a.seconds), pace(a)].filter(Boolean).join(' · ')),
        el('p', undefined, `${kindLabel(a.kind)} · ${dateText(a.startedAt)}, ${timeText(a.startedAt)}`),
      );
      li.append(svg, text);
      list.append(li);
    }
    shown = Math.min(acts.length, shown + PAGE);
    more.hidden = shown >= acts.length;
  };
  more.onclick = addPage;
  addPage();

  // Steps (Android; iPhone steps stay in Apple Health)
  const stepDays = lastDays(14);
  const hasSteps = stepDays.some((d) => num(data.steps[dayKey(d)]) > 0);
  show('me-steps', hasSteps);
  if (hasSteps) {
    const today = dayKey(new Date());
    bars(
      $('me-steps-bars'),
      stepDays.map((d) => {
        const v = num(data.steps[dayKey(d)]);
        return {
          label: d.toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }),
          value: v,
          text: v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v),
          today: dayKey(d) === today,
        };
      }),
    );
  }

  // Food
  const foodDays = lastDays(7);
  const kcalOf = (key: string) => (data.meals[key]?.eaten ?? []).reduce((t, e) => t + num(e?.k), 0);
  const hasFood = foodDays.some((d) => kcalOf(dayKey(d)) > 0);
  show('me-food', hasFood);
  if (hasFood) {
    const today = dayKey(new Date());
    bars(
      $('me-food-bars'),
      foodDays.map((d) => ({
        label: d.toLocaleDateString(undefined, { weekday: 'short' }),
        value: kcalOf(dayKey(d)),
        text: `${Math.round(kcalOf(dayKey(d)))} kcal`,
        today: dayKey(d) === today,
      })),
    );
    const lastLogged = [...foodDays].reverse().find((d) => kcalOf(dayKey(d)) > 0)!;
    const key = dayKey(lastLogged);
    $('me-food-day').textContent =
      `${key === today ? 'Today' : lastLogged.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}: ${Math.round(kcalOf(key))} kcal`;
    const meals = $('me-meals');
    meals.replaceChildren();
    for (const e of [...(data.meals[key]?.eaten ?? [])].sort((a, b) => num(a?.t) - num(b?.t))) {
      if (!e) continue;
      meals.append(el('li', undefined, `${e.n || 'Food'} · ${Math.round(num(e.k))} kcal`));
    }
  }

  // Weight
  const weights = Object.entries(data.weights)
    .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && num(v) > 0)
    .sort(([a], [b]) => a.localeCompare(b));
  show('me-weight', weights.length > 0);
  if (weights.length) {
    const [lastDay, lastKg] = weights[weights.length - 1];
    $('me-weight-now').textContent = `${lastKg.toFixed(1)} kg`;
    const monthAgo = dayKey(new Date(Date.now() - 30 * 86400000));
    const base = weights.find(([d]) => d >= monthAgo) ?? weights[0];
    const diff = lastKg - base[1];
    $('me-weight-change').textContent =
      `Last weigh-in ${new Date(lastDay + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` +
      (base[0] !== lastDay ? ` · ${diff > 0 ? '+' : ''}${diff.toFixed(1)} kg since ${new Date(base[0] + 'T12:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '');
    const recent = weights.slice(-60);
    const line = $('me-weight-line') as unknown as SVGSVGElement;
    line.replaceChildren();
    if (recent.length > 1) {
      const vals = recent.map(([, v]) => v);
      const lo = Math.min(...vals), hi = Math.max(...vals), r = hi - lo || 1;
      const d = recent.map(([, v], i) => `${i ? 'L' : 'M'}${((i / (recent.length - 1)) * 300).toFixed(1)} ${(55 - ((v - lo) / r) * 50).toFixed(1)}`).join('');
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      line.append(p);
    }
  }

  // Download
  $('me-download').onclick = () => {
    const out = {
      exportedAt: new Date().toISOString(),
      account: { email: user.email, name: user.displayName },
      activities: data.activities.map(({ points, ...a }) => ({ ...a, routePoints: points })),
      foodLog: data.meals,
      weights: data.weights,
      steps: data.steps,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `truth-my-data-${dayKey(new Date())}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
}

// ---------- start ----------
export function startMe() {
  const status = $('me-status');
  const app = initializeApp(config);
  // Sign in every visit (the user, 7 Dec 2026): the session lives only in this tab and ends when it is closed.
  const auth = initializeAuth(app, { persistence: browserSessionPersistence, popupRedirectResolver: browserPopupRedirectResolver });
  const db = getFirestore(app);
  // Local testing against the Firebase emulators: http://localhost:<port>/me?emu=1 (never on the real site).
  if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emu')) {
    connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, 'localhost', 8080);
    // Test-only: sign in a fake emulator account without a pop-up (the emulator accepts unsigned test tokens).
    (window as unknown as { emuSignIn: (sub: string, name: string) => Promise<unknown> }).emuSignIn = (sub, name) =>
      signInWithCredential(
        auth,
        GoogleAuthProvider.credential(JSON.stringify({ sub, email: `${sub}@example.com`, email_verified: true, name })),
      );
  }

  const signIn = async (which: string) => {
    status.textContent = 'Signing in…';
    let provider: GoogleAuthProvider | OAuthProvider;
    if (which === 'apple') {
      provider = new OAuthProvider('apple.com');
      provider.addScope('email');
    } else {
      provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
    }
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string })?.code ?? '';
      status.textContent =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Sign-in was closed. Try again when you are ready.'
          : code === 'auth/popup-blocked'
            ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
            : which === 'apple' && (code === 'auth/operation-not-allowed' || code === 'auth/invalid-credential' || code === 'auth/internal-error')
              ? 'Apple sign-in on the website is coming soon. Please use Google, or the app.'
              : 'Sign-in did not work. Please try again.';
    }
  };
  document.querySelectorAll<HTMLButtonElement>('[data-signin]').forEach((b) => {
    b.addEventListener('click', () => signIn(b.dataset.signin ?? 'google'));
  });
  $('me-signout').addEventListener('click', () => signOut(auth));

  onAuthStateChanged(auth, async (user) => {
    if (!user || user.isAnonymous) {
      show('content', false);
      show('me-out', true);
      if (!status.textContent?.startsWith('Sign')) status.textContent = '';
      return;
    }
    show('me-out', false);
    status.textContent = 'Loading your data…';
    try {
      const data = await load(db, user.uid);
      render(user, data);
      show('content', true);
      status.textContent = '';
    } catch {
      status.textContent = 'Your data could not be loaded. Check your connection and try again.';
    }
  });
}
