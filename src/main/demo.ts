import type { JsonObject } from '../shared/types';
import type { RawResponse, Transport } from './graph';

/**
 * Data contoh: jawaban tiruan dengan bentuk yang sama seperti dokumentasi Graph API.
 * Dipakai untuk mode contoh dan untuk pengujian, lewat jalur kode yang sama dengan data asli.
 */
const DAY = 86_400_000;
type Kind = 'ok' | 'warning' | 'restricted' | 'suspended' | 'messaging' | 'denied';
interface Seed {
  id: string; name: string; category: string; followers: number; kind: Kind; tasks?: string[]; published?: boolean;
  growth: number; engagement: number; minutes: number; views: number; earn?: number; lastPostDays: number; posts: number;
  branded?: boolean; promo?: string; extra?: JsonObject; viaBusiness?: boolean; noInsights?: boolean;
}
const ALL = ['ADVERTISE', 'ANALYZE', 'CREATE_CONTENT', 'MESSAGING', 'MODERATE', 'MANAGE'];
const SEEDS: Seed[] = [
  { id: '900000000000001', name: 'Dapur Kampung Contoh', category: 'Situs web makanan', followers: 128_450, kind: 'ok', growth: 62, engagement: 2100, minutes: 9400, views: 84_000, earn: 4_812_000_000, lastPostDays: 0, posts: 25, branded: true, extra: { username: 'dapurkampungcontoh', verification_status: 'blue_verified', overall_star_rating: 4.8, rating_count: 312, instagram_business_account: { id: '17840000000000001' } } },
  { id: '900000000000002', name: 'Tani Cerdas Contoh', category: 'Pertanian', followers: 23_870, kind: 'ok', growth: 21, engagement: 940, minutes: 2600, views: 19_500, lastPostDays: 1, posts: 22, branded: true },
  { id: '900000000000003', name: 'Bengkel Motor Contoh', category: 'Bengkel sepeda motor', followers: 6_310, kind: 'warning', growth: 4, engagement: 120, minutes: 210, views: 3100, lastPostDays: 3, posts: 14, extra: { single_line_address: 'Jalan Contoh No. 1, Surabaya', phone: '+62 000-0000-0000', hours: { mon_1_open: '08:00', mon_1_close: '17:00' } } },
  { id: '900000000000004', name: 'Lucu Setiap Hari (Contoh)', category: 'Kreator digital', followers: 54_200, kind: 'restricted', growth: -35, engagement: 310, minutes: 900, views: 5200, lastPostDays: 6, posts: 19, branded: false, promo: 'Page does not comply with advertising policies' },
  { id: '900000000000005', name: 'Toko Hijab Contoh', category: 'Toko pakaian', followers: 512, kind: 'ok', growth: 3, engagement: 14, minutes: 6, views: 260, lastPostDays: 2, posts: 9, viaBusiness: true, extra: { website: 'https://contoh.example', has_whatsapp_number: true, business: { id: '800000000000001', name: 'Portofolio Contoh' } } },
  { id: '900000000000006', name: 'Info Loker Contoh', category: 'Media/berita', followers: 187, kind: 'ok', growth: 1, engagement: 5, minutes: 0, views: 90, lastPostDays: 41, posts: 4 },
  { id: '900000000000007', name: 'Klip Film Contoh', category: 'Hiburan', followers: 88_900, kind: 'suspended', published: false, growth: -120, engagement: 0, minutes: 0, views: 0, lastPostDays: 19, posts: 11, branded: false },
  { id: '900000000000008', name: 'Komunitas Mancing Contoh', category: 'Komunitas', followers: 15_640, kind: 'messaging', growth: 12, engagement: 410, minutes: 1500, views: 8800, lastPostDays: 1, posts: 17, branded: true },
  { id: '900000000000009', name: 'Jasa Desain Contoh', category: 'Desainer grafis', followers: 2_045, kind: 'denied', tasks: ['CREATE_CONTENT'], growth: 0, engagement: 0, minutes: 0, views: 0, lastPostDays: 5, posts: 8, noInsights: true },
];
export const DEMO_TOKEN = 'token-contoh';

const reply = (body: JsonObject, status = 200): RawResponse => ({ status, headers: { 'x-app-usage': '{"call_count":4,"total_cputime":1,"total_time":2}' }, body: JSON.stringify(body) });
const fail = (code: number, message: string) => reply({ error: { message, type: 'OAuthException', code } }, 400);
const wave = (i: number, seed: number) => 1 + 0.35 * Math.sin(i * 0.9 + seed) + 0.18 * Math.sin(i * 2.3 + seed * 3);

/** Field yang sengaja "tidak ada", untuk menguji bahwa satu penolakan tidak menggagalkan field lain. */
const GONE = ['members', 'artists_we_like'];

function pageStatus(s: Seed, now: number): JsonObject {
  const t = Math.floor(now / 1000);
  const base = { id: s.id, timestamp: t };
  const spam = { type: 'SPAM', description: 'Page posted content that violates spam policies.', url: 'https://transparency.meta.com/policies/community-standards/spam/' };
  if (s.kind === 'warning') return { ...base, status: 'warning', violations: [spam], restrictions: [], recommended_actions: [{ action_type: 'LEARN_MORE', url: 'https://www.facebook.com/help/1985220725104252', violation_type: ['SPAM'] }] };
  if (s.kind === 'restricted') {
    return {
      ...base, status: 'restricted', violations: [spam],
      restrictions: [{ feature: 'page_read_only', status: 'RESTRICTED', description: 'This Page cannot post or make changes for 7 days.', applied_time: t - 3 * 86_400, expiration_time: t + 4 * 86_400, violation_type: ['SPAM'] }],
      recommended_actions: [{ action_type: 'FILE_APPEAL', url: 'https://www.facebook.com/help/1985220725104252', violation_type: ['SPAM'] }],
      actions_events: [{ type: 'FILE_APPEAL', status: 'PENDING', created_time: t - 2 * 86_400, updated_time: t - 86_400, violation_type: ['SPAM'] }],
    };
  }
  if (s.kind === 'suspended') {
    return {
      ...base, status: 'suspended', violations: [{ type: 'INTELLECTUAL_PROPERTY', description: 'Page repeatedly posted content owned by others.' }],
      restrictions: [{ feature: 'page_publish', status: 'RESTRICTED', description: 'We suspended your Page.', applied_time: t - 12 * 86_400 }],
      recommended_actions: [{ action_type: 'FILE_APPEAL', url: 'https://www.facebook.com/help/1985220725104252' }],
    };
  }
  if (s.kind === 'messaging') return { ...base, status: 'ok', violations: [], restrictions: [{ feature: 'page_messaging_api', status: 'RESTRICTED', description: 'This page is restricted from sending messages via Messenger Platform for 3 days', applied_time: t - 86_400, expiration_time: t + 2 * 86_400, violation_type: ['SPAM'] }] };
  return { ...base, status: 'ok', violations: [], restrictions: [], recommended_actions: [], actions_events: [] };
}

const topFields = (q: string) => { // memecah daftar field tanpa memotong isi kurung
  const out: string[] = []; let depth = 0; let cur = '';
  for (const c of q) {
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    if ('{('.includes(c)) depth++; if ('})'.includes(c)) depth--;
    cur += c;
  }
  return [...out, cur].map((x) => x.replace(/[{.(].*$/, '')).filter(Boolean);
};

export function demoTransport(now: () => number = Date.now, delayMs = 0): Transport {
  const node = (s: Seed): JsonObject => ({
    id: s.id, name: s.name, category: s.category, category_list: [{ id: '1', name: s.category }], access_token: `token-contoh-${s.id}`,
    tasks: s.tasks ?? ALL, link: `https://www.facebook.com/${s.id}`, about: `Fanpage contoh untuk kategori ${s.category.toLowerCase()}.`,
    followers_count: s.followers, fan_count: s.followers, talking_about_count: Math.round(s.engagement * 1.4), is_published: s.published ?? true,
    verification_status: 'not_verified', has_transitioned_to_new_page_experience: true, is_permanently_closed: false, can_post: true,
    is_eligible_for_branded_content: s.branded ?? false, promotion_eligible: !s.promo && s.kind !== 'suspended',
    ...(s.promo ? { promotion_ineligible_reason: s.promo } : {}), unread_message_count: s.followers % 7, unread_notif_count: s.followers % 13,
    has_whatsapp_number: false, were_here_count: 0, checkins: 0, ...s.extra,
  });

  return async (rawUrl, _headers, signal) => {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    signal?.throwIfAborted();
    const u = new URL(rawUrl);
    const parts = u.pathname.split('/').filter(Boolean).slice(1);
    const [a, b] = parts;
    const q = u.searchParams;
    if (a === 'me' && !b) return reply({ id: '700000000000001', name: 'Akun Contoh' });
    if (a === 'me' && b === 'permissions') return reply({ data: ['pages_show_list', 'pages_read_engagement', 'pages_manage_metadata', 'read_insights', 'pages_read_user_content', 'business_management'].map((permission) => ({ permission, status: 'granted' })) });
    if (a === 'me' && b === 'accounts') return reply({ data: SEEDS.filter((s) => !s.viaBusiness).map((s) => node(s)) });
    if (a === 'me' && b === 'businesses') return reply({ data: [{ id: '800000000000001', name: 'Portofolio Contoh' }] });
    if (a === '800000000000001') return reply({ data: b === 'owned_pages' ? SEEDS.filter((s) => s.viaBusiness).map((s) => ({ id: s.id, name: s.name })) : [] });
    if (a === 'debug_token') return reply({ data: { app_id: '1', is_valid: true, expires_at: Math.floor((now() + 58 * DAY) / 1000), granular_scopes: [{ scope: 'pages_show_list' }] } });

    const s = SEEDS.find((x) => x.id === a);
    if (!s) return fail(100, 'Unsupported get request. Object does not exist');
    const n = SEEDS.indexOf(s) + 1;
    if (!b) {
      const names = topFields(q.get('fields') ?? '');
      const gone = names.find((x) => GONE.includes(x));
      if (gone) return fail(100, `(#100) Tried accessing nonexisting field (${gone}) on node type (Page)`);
      const full = node(s);
      return reply(Object.fromEntries(names.concat('id').filter((k) => full[k] !== undefined).map((k) => [k, full[k]])));
    }
    if (b === 'page_status') return s.kind === 'denied' ? fail(200, '(#200) Requires pages_manage_metadata permission') : reply(pageStatus(s, now()));
    if (b === 'insights') {
      if (s.noInsights) return fail(200, '(#200) The user must have the ANALYZE task on the Page');
      const metrics = (q.get('metric') ?? '').split(',');
      if (s.followers < 200) return reply({ data: [] });
      const bad = metrics.find((m) => m === 'page_actions_post_reactions_total');
      if (bad) return fail(100, '(#100) The value must be a valid insights metric');
      const daily = (m: string, i: number, days: number): number => {
        const w = Math.max(0, wave(i, n));
        switch (m) {
          case 'page_follows': return Math.max(0, s.followers - s.growth * (days - 1 - i));
          case 'page_daily_follows_unique': return Math.round((Math.abs(s.growth) + 6) * w);
          case 'page_daily_unfollows_unique': return Math.round((s.growth < 0 ? Math.abs(s.growth) * 2 : 4) * w);
          case 'page_media_view': return Math.round(s.views * w);
          case 'page_total_media_view_unique': return Math.round(s.views * 0.41 * w);
          case 'page_views_total': return Math.round(s.views * 0.02 * w);
          case 'page_post_engagements': return Math.round(s.engagement * w);
          case 'page_video_views': return Math.round(s.views * 0.6 * w);
          case 'page_video_complete_views_30s': return Math.round(s.views * 0.12 * w);
          case 'page_video_view_time': return Math.round(s.minutes * 60_000 * w);
          default: return 0;
        }
      };
      const period = q.get('period');
      const end = (back: number) => `${new Date(now() - back * DAY).toISOString().slice(0, 10)}T08:00:00+0000`;
      const data = metrics.map((name) => {
        if (name === 'page_follows_country') return { name, period, values: [{ end_time: end(0), value: { ID: Math.round(s.followers * 0.91), MY: Math.round(s.followers * 0.04), TW: Math.round(s.followers * 0.02), HK: Math.round(s.followers * 0.01) } }] };
        if (name === 'page_follows_city') return { name, period, values: [{ end_time: end(0), value: { 'Surabaya, Indonesia': Math.round(s.followers * 0.14), 'Jakarta, Indonesia': Math.round(s.followers * 0.11), 'Malang, Indonesia': Math.round(s.followers * 0.06), 'Bandung, Indonesia': Math.round(s.followers * 0.05) } }] };
        if (name === 'content_monetization_earnings') return { name, period, values: [{ end_time: end(0), value: { microAmount: s.earn ?? 0, currency: 'USD' } }] };
        if (name === 'monetization_approximate_earnings') return { name, period, values: [{ end_time: end(0), value: 0 }] };
        if (period === 'days_28') return { name, period, values: [{ end_time: end(0), value: Array.from({ length: 28 }, (_, i) => daily(name, i, 28)).reduce((x, y) => x + y, 0) }] };
        return { name, period, values: Array.from({ length: 60 }, (_, i) => ({ end_time: end(59 - i), value: daily(name, i, 60) })) };
      });
      return reply({ data });
    }
    if (b === 'published_posts') {
      const texts = ['Tips hari ini untuk teman-teman semua', 'Selamat pagi, sudah sarapan?', 'Video baru sudah tayang', 'Tanya jawab sore ini', 'Terima kasih atas dukungannya'];
      return reply({ data: Array.from({ length: s.posts }, (_, i) => ({
        id: `${s.id}_${1000 + i}`, message: `${texts[i % texts.length]} (contoh)`, status_type: i % 3 ? 'added_photos' : 'added_video',
        created_time: `${new Date(now() - (s.lastPostDays + i * (30 / s.posts)) * DAY).toISOString().slice(0, 19)}+0000`,
        permalink_url: `https://www.facebook.com/${s.id}/posts/${1000 + i}`,
        reactions: { data: [], summary: { total_count: Math.round(s.engagement * 0.3 * Math.max(0.1, wave(i, n))) } },
        comments: { data: [], summary: { total_count: Math.round(s.engagement * 0.05 * Math.max(0.1, wave(i, n))) } }, shares: { count: Math.round(s.engagement * 0.02) },
      })) });
    }
    if (b === 'videos' || b === 'video_reels') {
      const reel = b === 'video_reels'; const size = s.minutes > 100 ? (reel ? 6 : 4) : reel ? 1 : 0;
      return reply({ data: Array.from({ length: size }, (_, i) => ({
        id: `${s.id}${reel ? 5 : 6}${i}`, description: `${reel ? 'Reel' : 'Video'} contoh ${i + 1}`, length: reel ? 28 + i * 7 : 190 + i * 45, views: Math.round(s.views * (reel ? 1.7 : 0.8) * Math.max(0.1, wave(i, n))),
        created_time: `${new Date(now() - (s.lastPostDays + i * 3) * DAY).toISOString().slice(0, 19)}+0000`, permalink_url: `/${reel ? 'reel' : `${s.id}/videos`}/${s.id}${i}/`,
      })) });
    }
    if (b === 'settings') return reply({ data: [{ setting: 'USERS_CAN_POST', value: true }, { setting: 'USERS_CAN_MESSAGE', value: true }, { setting: 'REVIEW_POSTS_BY_OTHER', value: false }] });
    if (b === 'roles') return s.kind === 'denied' ? fail(200, '(#200) Permissions error') : reply({ data: [{ id: '700000000000001', name: 'Akun Contoh', role: 'Administrator', tasks: ALL }] });
    return fail(100, 'Unsupported get request');
  };
}
