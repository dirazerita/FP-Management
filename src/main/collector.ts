import { PAGE_FIELDS } from '../shared/fields';
import { PERMISSION_NAMES } from '../shared/permissions';
import type { DailyPoint, Insights, Json, JsonObject, PageRecord, PageStatus, PermissionInfo, PostItem, Result, VideoItem } from '../shared/types';
import { GraphClient, GraphError, toUnavailable } from './graph';

const str = (v: Json | undefined): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: Json | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const obj = (v: Json | undefined): JsonObject | null => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const arr = (v: Json | undefined): JsonObject[] => (Array.isArray(v) ? v.map(obj).filter((x): x is JsonObject => x !== null) : []);
const nowIso = () => new Date().toISOString();

/** Metrik harian 60 hari. Yang dihentikan Meta (page_impressions, page_fans, dan sejenisnya) tidak dipakai. */
export const DAILY_METRICS = [
  'page_follows', 'page_daily_follows_unique', 'page_daily_unfollows_unique', 'page_media_view', 'page_views_total',
  'page_post_engagements', 'page_actions_post_reactions_total', 'page_video_views', 'page_video_view_time',
];
export const LAST28_METRICS = [
  'page_media_view', 'page_total_media_view_unique', 'page_views_total', 'page_post_engagements',
  'page_daily_follows_unique', 'page_daily_unfollows_unique', 'page_video_views', 'page_video_complete_views_30s',
];
export const MONEY_METRICS = ['content_monetization_earnings', 'monetization_approximate_earnings'];
export const AUDIENCE_METRICS = ['page_follows_country', 'page_follows_city'];

export interface Found { page: PageRecord; token: string | null }

export function emptyPage(id: string, name: string, foundVia: PageRecord['foundVia']): PageRecord {
  return {
    id, name, category: null, tasks: [], foundVia, picture: null, fields: { id, name }, fieldErrors: {},
    status: null, insights: null, posts: null, videos: null, settings: null, roles: null, checkedAt: null, accessError: null,
  };
}

const LIST_FIELDS = 'id,name,access_token,category,tasks,link,followers_count,fan_count,is_published,verification_status,picture.width(120).height(120){url}';

function toFound(raw: JsonObject, via: PageRecord['foundVia']): Found | null {
  const id = str(raw.id);
  if (!id) return null;
  const page = emptyPage(id, str(raw.name) ?? `Fanpage ${id}`, via);
  page.category = str(raw.category);
  page.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter((t): t is string => typeof t === 'string') : [];
  page.picture = str(obj(obj(raw.picture)?.data)?.url);
  const { access_token: token, picture: _p, tasks: _t, ...fields } = raw;
  page.fields = fields;
  return { page, token: str(token) };
}

export async function readPermissions(client: GraphClient, token: string, signal?: AbortSignal): Promise<PermissionInfo[]> {
  const rows = await client.list('me/permissions', {}, token, 200, signal);
  const got = new Map(rows.map((r) => [str(r.permission) ?? '', str(r.status) ?? '']));
  return PERMISSION_NAMES.map((name) => {
    const s = got.get(name);
    return { name, status: s === 'granted' || s === 'declined' || s === 'expired' ? s : 'missing' };
  });
}

export interface TokenInfo { expiresAt: string | null; pageIds: string[] | null; appId: string | null }
/** Memeriksa masa berlaku token dan Halaman mana saja yang dicentang saat login. */
export async function inspectToken(client: GraphClient, token: string, signal?: AbortSignal): Promise<TokenInfo> {
  const data = obj((await client.get('debug_token', { input_token: token }, token, signal)).data) ?? {};
  const exp = num(data.expires_at);
  const scope = arr(data.granular_scopes).find((s) => s.scope === 'pages_show_list');
  const ids = Array.isArray(scope?.target_ids) ? scope.target_ids.map(String) : null;
  return { expiresAt: exp ? new Date(exp * 1000).toISOString() : null, pageIds: ids, appId: data.app_id == null ? null : String(data.app_id) };
}

/** Gabungan tiga sumber supaya tidak ada Fanpage yang terlewat. */
export async function findPages(
  client: GraphClient, token: string, grantedIds: string[] | null, canUseBusiness: boolean, signal?: AbortSignal,
): Promise<{ pages: Found[]; notes: string[] }> {
  const byId = new Map<string, Found>();
  const notes: string[] = [];
  for (const raw of await client.list('me/accounts', { fields: LIST_FIELDS, limit: '100' }, token, 5000, signal)) {
    const f = toFound(raw, 'akun');
    if (f) byId.set(f.page.id, f);
  }

  const lookup = async (id: string, name: string | null, via: PageRecord['foundVia']) => {
    try {
      const f = toFound(await client.get(id, { fields: LIST_FIELDS.replace(',tasks', '') }, token, signal), via);
      if (f) byId.set(id, f);
    } catch (e) {
      if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
      const page = emptyPage(id, name ?? `Fanpage ${id}`, via);
      page.accessError = toUnavailable(e);
      byId.set(id, { page, token: null });
    }
  };

  // Fanpage milik portofolio bisnis kadang tidak muncul di me/accounts walau sudah dicentang.
  for (const id of grantedIds ?? []) if (!byId.has(id)) await lookup(id, null, 'izin');

  if (canUseBusiness) {
    try {
      for (const b of await client.list('me/businesses', { fields: 'id,name', limit: '100' }, token, 200, signal)) {
        const bid = str(b.id);
        if (!bid) continue;
        for (const edge of ['owned_pages', 'client_pages']) {
          try {
            for (const p of await client.list(`${bid}/${edge}`, { fields: 'id,name', limit: '100' }, token, 2000, signal)) {
              const id = str(p.id);
              if (id && !byId.has(id)) await lookup(id, str(p.name), 'bisnis');
            }
          } catch (e) {
            if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
            notes.push(`Fanpage di portofolio "${str(b.name) ?? bid}" tidak semuanya bisa dibaca.`);
          }
        }
      }
    } catch (e) {
      if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
      notes.push('Daftar portofolio bisnis tidak bisa dibaca.');
    }
  }
  return { pages: [...byId.values()], notes: [...new Set(notes)] };
}

async function attempt<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<Result<T>> {
  try { return { ok: true, value: await fn(), at: nowIso() }; } catch (e) {
    if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
    return { ok: false, error: toUnavailable(e), at: nowIso() };
  }
}

const MISSING_EMPTY = 'Facebook tidak mengirim angka. Biasanya karena Fanpage punya kurang dari 100 suka atau belum ada aktivitas.';

export async function readInsights(client: GraphClient, id: string, token: string, signal?: AbortSignal, now = Date.now()): Promise<Insights> {
  const out: Insights = { daily: {}, last28: {}, money: {}, audience: { country: [], city: [] }, missing: {} };
  const day = 86_400;
  const until = Math.floor(now / 1000);
  let anySuccess = false;
  let lastError: GraphError | null = null;

  const run = async (scope: string, metrics: string[], params: Record<string, string>, onRow: (name: string, values: JsonObject[]) => void) => {
    const seen = new Set<string>();
    const errors = await client.resilient(`insights:${scope}`, metrics,
      async (list) => {
        const rows = arr((await client.get(`${id}/insights`, { ...params, metric: list.join(',') }, token, signal)).data);
        anySuccess = true;
        return rows;
      },
      (rows) => {
        for (const row of rows) {
          const name = str(row.name);
          const values = arr(row.values);
          if (name && values.length) { onRow(name, values); seen.add(name); }
        }
      });
    for (const m of metrics) if (!seen.has(m)) {
      const key = scope === 'harian' ? m : `${m}:${scope}`;
      out.missing[key] = errors[m]?.message ?? MISSING_EMPTY;
      if (errors[m]) lastError ??= new GraphError(errors[m]);
    }
  };

  await run('harian', DAILY_METRICS, { period: 'day', since: String(until - 61 * day), until: String(until) }, (name, values) => {
    const points: DailyPoint[] = [];
    for (const v of values) {
      const value = num(v.value);
      const end = str(v.end_time);
      if (value !== null && end) points.push({ date: end.slice(0, 10), value });
    }
    if (points.length) out.daily[name] = points.sort((a, b) => a.date.localeCompare(b.date));
  });
  await run('28hari', LAST28_METRICS, { period: 'days_28' }, (name, values) => {
    const value = num(values.at(-1)?.value);
    if (value !== null) out.last28[name] = value;
  });
  await run('uang', MONEY_METRICS, { period: 'days_28' }, (name, values) => {
    const last = values.at(-1);
    const raw = last?.value;
    const o = obj(raw);
    // Bentuk jawaban uang berbeda antar-metrik. Angka dan satuannya disimpan apa adanya, tanpa dikonversi.
    const value = num(raw) ?? num(o?.microAmount) ?? num(o?.micro_amount) ?? num(o?.amount) ?? num(o?.value);
    if (value === null) return;
    const unit = o ? ('microAmount' in o || 'micro_amount' in o ? 'microAmount' : str(o.unit)) : null;
    out.money[name] = { value, unit, currency: str(o?.currency) ?? str(last?.currency) };
  });
  await run('penonton', AUDIENCE_METRICS, { period: 'day' }, (name, values) => {
    const o = obj(values.at(-1)?.value);
    if (!o) return;
    const top = Object.entries(o).filter((x): x is [string, number] => typeof x[1] === 'number').sort((a, b) => b[1] - a[1]).slice(0, 10);
    if (name === 'page_follows_country') out.audience.country = top; else out.audience.city = top;
  });
  if (!anySuccess && lastError) throw lastError;
  return out;
}

const count = (v: Json | undefined): number | null => num(obj(obj(v)?.summary)?.total_count);

async function readPosts(client: GraphClient, id: string, token: string, signal?: AbortSignal): Promise<PostItem[]> {
  const base = 'id,message,created_time,permalink_url,status_type,shares';
  const call = async (fields: string) => arr((await client.get(`${id}/published_posts`, { fields, limit: '25' }, token, signal)).data);
  let rows: JsonObject[];
  try {
    rows = await call(`${base},reactions.limit(0).summary(total_count),comments.limit(0).summary(total_count)`);
  } catch (e) {
    // Jumlah komentar butuh izin tambahan; tanpa itu daftar postingan tetap ditampilkan.
    if (!(e instanceof GraphError) || e.stopsAll || !['izin', 'tidak-didukung'].includes(e.info.kind)) throw e;
    rows = await call(base);
  }
  return rows.flatMap((r) => {
    const pid = str(r.id); const createdTime = str(r.created_time);
    if (!pid || !createdTime) return [];
    return [{
      id: pid, createdTime, message: (str(r.message) ?? '').slice(0, 280), link: str(r.permalink_url), type: str(r.status_type),
      reactions: count(r.reactions), comments: count(r.comments), shares: num(obj(r.shares)?.count),
    }];
  });
}

async function readVideos(client: GraphClient, id: string, token: string, signal?: AbortSignal): Promise<VideoItem[]> {
  const out: VideoItem[] = [];
  const read = async (edge: string, kind: VideoItem['kind']) => {
    const body = await client.get(`${id}/${edge}`, { fields: 'id,title,description,created_time,length,views,permalink_url', limit: '25' }, token, signal);
    for (const r of arr(body.data)) {
      const vid = str(r.id); const createdTime = str(r.created_time);
      if (!vid || !createdTime || out.some((v) => v.id === vid)) continue;
      const link = str(r.permalink_url);
      out.push({
        id: vid, createdTime, kind, title: (str(r.title) ?? str(r.description) ?? '').slice(0, 160),
        link: link?.startsWith('/') ? `https://www.facebook.com${link}` : link, seconds: num(r.length), views: num(r.views),
      });
    }
  };
  let error: unknown = null;
  // Reels dibaca dulu: video yang sama juga bisa muncul di daftar video biasa.
  for (const [edge, kind] of [['video_reels', 'reel'], ['videos', 'video']] as const) {
    try { await read(edge, kind); } catch (e) {
      if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
      error ??= e;
      if (edge === 'videos' && !out.length) throw error;
    }
  }
  return out.sort((a, b) => b.createdTime.localeCompare(a.createdTime));
}

/** Memeriksa satu Fanpage selengkapnya. `onPart` dipanggil tiap ada bagian baru supaya layar terisi bertahap. */
export async function inspectPage(
  client: GraphClient, found: Found, onPart: (p: PageRecord) => void, signal?: AbortSignal,
): Promise<PageRecord> {
  const page: PageRecord = { ...found.page, fields: { ...found.page.fields }, fieldErrors: {} };
  const { token } = found;
  if (!token) {
    page.accessError ??= { kind: 'izin', message: 'Facebook tidak memberi akses baca untuk Fanpage ini. Biasanya karena peran Anda terbatas.' };
    page.checkedAt = nowIso();
    onPart(page);
    return page;
  }
  const push = () => onPart({ ...page });

  page.status = await attempt(async () => (await client.get(`${page.id}/page_status`, {}, token, signal)) as unknown as PageStatus, signal);
  push();

  const queries = new Map(PAGE_FIELDS.map((f) => [f.key, f.query ?? f.key]));
  try {
    page.fieldErrors = await client.resilient('page', PAGE_FIELDS.map((f) => f.key),
      (keys) => client.get(page.id, { fields: keys.map((k) => queries.get(k)!).join(',') }, token, signal),
      (part) => { const { access_token: _t, ...rest } = part; Object.assign(page.fields, rest); });
  } catch (e) {
    if (signal?.aborted || (e instanceof GraphError && e.stopsAll)) throw e;
    const error = toUnavailable(e);
    for (const f of PAGE_FIELDS) if (page.fields[f.key] === undefined) page.fieldErrors[f.key] = error;
  }
  page.name = str(page.fields.name) ?? page.name;
  page.category = str(page.fields.category) ?? page.category;
  push();

  page.insights = await attempt(() => readInsights(client, page.id, token, signal), signal);
  push();
  page.posts = await attempt(() => readPosts(client, page.id, token, signal), signal);
  page.videos = await attempt(() => readVideos(client, page.id, token, signal), signal);
  push();
  page.settings = await attempt(async () => (await client.list(`${page.id}/settings`, {}, token, 200, signal))
    .map((r) => ({ setting: str(r.setting) ?? '', value: typeof r.value === 'string' ? r.value : JSON.stringify(r.value ?? null) }))
    .filter((r) => r.setting), signal);
  page.roles = await attempt(async () => (await client.list(`${page.id}/roles`, { fields: 'id,name,role,tasks' }, token, 200, signal))
    .map((r) => ({ name: str(r.name) ?? `ID ${str(r.id) ?? '?'}`, role: str(r.role) ?? (Array.isArray(r.tasks) ? r.tasks.join(', ') : '-') })), signal);
  page.checkedAt = nowIso();
  push();
  return page;
}
