import { toCsv } from '../shared/csv';
import type { AccountInfo, AppState, ManualNote, ManualState, PageRecord, PermissionInfo, Reply } from '../shared/types';
import { beginLogin, exchangeCode, extendToken, type LoginAttempt } from './auth';
import { findPages, inspectPage, inspectToken, readPermissions, type Found, type TokenInfo } from './collector';
import { DEMO_TOKEN, demoTransport } from './demo';
import { GraphClient, GraphError, toUnavailable, type Transport } from './graph';
import type { Secrets, Store } from './store';

interface Deps { version: string; store: Store; transport: Transport; openExternal(url: string): Promise<void>; encryption: boolean; demoDelayMs?: number; loginPort?: number }
const text = (e: unknown) => (e instanceof GraphError || (e instanceof Error && !/fetch|net::|ENOT|ECONN/i.test(e.message)) ? e.message : toUnavailable(e).message);
const IDLE = { running: false, done: 0, total: 0, current: null, message: null };

export class Controller {
  private state: AppState;
  private client: GraphClient | null = null;
  /** Token per Fanpage hanya ada di memori. */
  private readonly pageTokens = new Map<string, string>();
  private job: AbortController | null = null;
  private login: LoginAttempt | null = null;
  private listeners = new Set<(s: AppState) => void>();
  /** Catatan akun asli disisihkan saat mode contoh supaya tidak tertimpa. */
  private demo = false;

  static async create(d: Deps): Promise<Controller> { return new Controller(d, await d.store.loadSecrets()); }

  private constructor(private readonly d: Deps, private secrets: Secrets | null) {
    const cache = d.store.loadCache();
    this.state = {
      version: d.version, account: cache?.account ?? null, pages: cache?.pages ?? [], notes: d.store.loadNotes(),
      progress: IDLE, metaApp: this.metaApp(), encryption: d.encryption, notice: null,
    };
    if (cache && !this.secrets?.token) this.state.notice = 'Ini hasil terakhir yang tersimpan. Hubungkan akun lagi untuk memperbaruinya.';
  }

  private metaApp() { return this.secrets?.appId ? { appId: this.secrets.appId, hasSecret: Boolean(this.secrets.appSecret) } : null; }
  getState(): AppState { return this.state; }
  onChange(cb: (s: AppState) => void) { this.listeners.add(cb); }
  private set(patch: Partial<AppState>) { this.state = { ...this.state, ...patch }; for (const l of this.listeners) l(this.state); }
  private putPage(p: PageRecord) { this.set({ pages: this.state.pages.map((x) => (x.id === p.id ? p : x)) }); }

  private resolveApp(appId: string, appSecret: string): { appId: string; appSecret: string } {
    const id = appId.trim();
    const typed = appSecret.trim();
    // Kolom rahasia boleh dikosongkan bila App ID-nya sama dengan yang sudah tersimpan.
    return { appId: id, appSecret: typed || (this.secrets?.appId === id ? this.secrets.appSecret ?? '' : '') };
  }

  async startLogin(input: { appId: string; appSecret: string; scopes: string[] }): Promise<Reply> {
    const { appId, appSecret } = this.resolveApp(input.appId, input.appSecret);
    if (!/^\d{5,25}$/.test(appId)) return { ok: false, message: 'App ID hanya berisi angka. Salin dari dasbor aplikasi Meta Anda.' };
    if (!/^[0-9a-f]{16,64}$/i.test(appSecret)) return { ok: false, message: 'App Secret belum diisi atau tidak lengkap.' };
    this.cancelLogin();
    try {
      const login = await beginLogin(appId, input.scopes, this.d.loginPort);
      this.login = login;
      await this.d.openExternal(login.url);
      const code = await login.code;
      const short = await exchangeCode(this.d.transport, appId, appSecret, code, login.redirectUri);
      const long = await extendToken(this.d.transport, appId, appSecret, short.token).catch(() => short);
      return await this.connect({ appId, appSecret, token: long.token, tokenExpiresAt: long.expiresAt });
    } catch (e) {
      return { ok: false, message: text(e) };
    } finally { this.login = null; }
  }
  cancelLogin() { this.login?.cancel(); this.login = null; }

  async useToken(input: { token: string; appId: string; appSecret: string }): Promise<Reply> {
    const token = input.token.trim();
    if (token.length < 20 || /\s/.test(token)) return { ok: false, message: 'Token belum lengkap. Salin seluruh isi kolom Access Token.' };
    const { appId, appSecret } = this.resolveApp(input.appId, input.appSecret);
    try {
      let current: { token: string; expiresAt: string | null } = { token, expiresAt: null };
      if (appId && appSecret) current = await extendToken(this.d.transport, appId, appSecret, token);
      return await this.connect({ appId, appSecret: appSecret || null, token: current.token, tokenExpiresAt: current.expiresAt });
    } catch (e) { return { ok: false, message: text(e) }; }
  }

  private async connect(secrets: Secrets): Promise<Reply> {
    const token = secrets.token!;
    const client = new GraphClient(this.d.transport, secrets.appSecret);
    const me = await client.get('me', { fields: 'id,name' }, token);
    const permissions = await readPermissions(client, token);
    if (permissions.find((p) => p.name === 'pages_show_list')?.status !== 'granted') {
      return { ok: false, message: 'Izin pages_show_list belum diberikan, jadi daftar Fanpage tidak bisa dibaca. Ulangi dan setujui izin itu.' };
    }
    const info: TokenInfo = await inspectToken(client, token).catch(() => ({ expiresAt: null, pageIds: null, appId: null }));
    this.drop();
    this.demo = false;
    this.client = client;
    this.secrets = secrets;
    this.pageTokens.clear();
    const id = String(me.id);
    const sameAccount = this.state.account?.id === id && !this.state.account.demo;
    const stored = await this.d.store.saveSecrets(secrets).catch(() => false);
    this.set({
      account: this.account(id, String(me.name ?? 'Akun Facebook'), false, permissions, secrets.tokenExpiresAt ?? info.expiresAt, stored, info.pageIds?.length ?? null),
      pages: sameAccount ? this.state.pages : [], notes: this.d.store.loadNotes(), metaApp: this.metaApp(), notice: null,
    });
    void this.refresh();
    return { ok: true, value: undefined };
  }
  private account(id: string, name: string, demo: boolean, permissions: PermissionInfo[], tokenExpiresAt: string | null, stored: boolean, grantedPageCount: number | null): AccountInfo {
    return { id, name, demo, permissions, tokenExpiresAt, stored, grantedPageCount };
  }

  async openDemo(): Promise<Reply> {
    this.drop();
    this.demo = true;
    this.client = new GraphClient(demoTransport(Date.now, this.d.demoDelayMs ?? 25), null);
    this.pageTokens.clear();
    const permissions = await readPermissions(this.client, DEMO_TOKEN);
    this.set({ account: this.account('700000000000001', 'Akun Contoh', true, permissions, null, false, null), pages: [], notes: {}, notice: null });
    void this.refresh();
    return { ok: true, value: undefined };
  }

  private token(): string | null { return this.demo ? DEMO_TOKEN : this.secrets?.token ?? null; }

  async refresh(pageId?: string): Promise<Reply> {
    if (this.job) return { ok: false, message: 'Pemeriksaan masih berjalan.' };
    const token = this.token();
    if (!token) return { ok: false, message: 'Hubungkan akun Facebook dulu.' };
    const client = (this.client ??= new GraphClient(this.d.transport, this.secrets?.appSecret ?? null));
    client.usage = 0;
    const job = new AbortController();
    this.job = job;
    const { signal } = job;
    const progress = (done: number, total: number, current: string | null, message: string | null) => {
      if (this.job === job) this.set({ progress: { running: true, done, total, current, message } });
    };
    let failure: string | null = null;
    let notes: string[] = [];
    try {
      let targets: Found[];
      if (pageId) {
        const page = this.state.pages.find((p) => p.id === pageId);
        if (!page) return { ok: false, message: 'Fanpage tidak ditemukan.' };
        progress(0, 1, page.name, null);
        const got = this.pageTokens.get(pageId) ?? String((await client.get(pageId, { fields: 'access_token' }, token, signal)).access_token ?? '');
        targets = [{ page: { ...page, accessError: null }, token: got || null }];
      } else {
        progress(0, 0, null, 'Mengambil daftar Fanpage');
        const grantedIds = this.demo ? null : await inspectToken(client, token, signal).then((i) => i.pageIds, () => null);
        const business = this.state.account?.permissions.some((p) => p.name === 'business_management' && p.status === 'granted') ?? false;
        const found = await findPages(client, token, grantedIds, business, signal);
        targets = found.pages; notes = found.notes;
        // Hasil lama tetap terlihat sampai hasil barunya datang.
        const old = new Map(this.state.pages.map((p) => [p.id, p]));
        this.set({ pages: targets.map(({ page }) => { const o = old.get(page.id); return o?.checkedAt ? { ...o, name: page.name, tasks: page.tasks } : page; }) });
      }
      // Yang belum pernah atau paling lama tidak dicek didahulukan, supaya pemeriksaan yang terhenti bisa dilanjutkan.
      const seen = new Map(this.state.pages.map((p) => [p.id, p.checkedAt ?? '']));
      targets.sort((a, b) => (seen.get(a.page.id) ?? '').localeCompare(seen.get(b.page.id) ?? ''));
      for (const t of targets) if (t.token) this.pageTokens.set(t.page.id, t.token);
      let done = 0;
      for (const t of targets) {
        progress(done, targets.length, t.page.name, null);
        await inspectPage(client, t, (p) => { if (this.job === job) this.putPage(p); }, signal);
        done++;
      }
    } catch (e) {
      failure = signal.aborted ? 'Pemeriksaan dihentikan. Fanpage yang belum sempat dicek ditandai di daftar.' : text(e);
    } finally {
      if (this.job === job) {
        this.job = null;
        this.set({ progress: IDLE, notice: failure ?? (notes.length ? notes.join(' ') : null) });
        if (!this.demo && this.state.account) this.d.store.saveCache({ account: this.state.account, pages: this.state.pages });
      }
    }
    return failure ? { ok: false, message: failure } : { ok: true, value: undefined };
  }

  stop() { this.job?.abort(); }
  /** Menghentikan pemeriksaan dan mengabaikan sisa hasilnya, misalnya saat akun berganti. */
  private drop() { this.stop(); this.job = null; }

  saveNote(pageId: string, note: { state: ManualState; note: string } | null) {
    const notes: Record<string, ManualNote> = { ...this.state.notes };
    if (note) notes[pageId] = { state: note.state, note: note.note.slice(0, 1000), at: new Date().toISOString() }; else delete notes[pageId];
    if (!this.demo) this.d.store.saveNotes(notes);
    this.set({ notes });
  }

  /** Menghapus token, App Secret, dan hasil dari komputer ini. Catatan pribadi tetap disimpan. */
  disconnect() {
    this.cancelLogin(); this.drop();
    this.client = null; this.pageTokens.clear();
    if (this.demo) {
      this.demo = false;
      const cache = this.d.store.loadCache();
      this.set({ account: cache?.account ?? null, pages: cache?.pages ?? [], notes: this.d.store.loadNotes(), progress: IDLE, notice: null });
      return;
    }
    this.secrets = null;
    this.d.store.clearSecrets(); this.d.store.clearCache();
    this.set({ account: null, pages: [], metaApp: null, progress: IDLE, notice: null });
  }

  csv(): string { return toCsv(this.state.pages, this.state.notes, this.demo); }
}
