import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AccountInfo, ManualNote, PageRecord } from '../shared/types';

export interface Cipher { available: boolean; encrypt(text: string): Promise<Buffer>; decrypt(data: Buffer): Promise<string> }
export interface Secrets { appId: string; appSecret: string | null; token: string | null; tokenExpiresAt: string | null }
export interface Cache { account: AccountInfo; pages: PageRecord[] }

/**
 * Rahasia (token, App Secret) hanya ditulis ke disk dalam bentuk terenkripsi oleh sistem operasi.
 * Bila enkripsi tidak tersedia, rahasia hanya ada di memori dan hilang saat aplikasi ditutup.
 */
export class Store {
  constructor(private readonly dir: string, private readonly cipher: Cipher) { mkdirSync(dir, { recursive: true }); }
  private file(name: string) { return join(this.dir, name); }
  private write(name: string, data: string | Buffer) {
    const tmp = this.file(`${name}.tmp`);
    writeFileSync(tmp, data, { mode: 0o600 });
    renameSync(tmp, this.file(name));
  }
  private json<T>(name: string): T | null {
    try { return JSON.parse(readFileSync(this.file(name), 'utf8')) as T; } catch { return null; }
  }

  async saveSecrets(s: Secrets): Promise<boolean> {
    if (!this.cipher.available) { this.clearSecrets(); return false; }
    this.write('rahasia.bin', await this.cipher.encrypt(JSON.stringify(s)));
    return true;
  }
  async loadSecrets(): Promise<Secrets | null> {
    if (!this.cipher.available) return null;
    try { return JSON.parse(await this.cipher.decrypt(readFileSync(this.file('rahasia.bin')))) as Secrets; } catch { return null; }
  }
  clearSecrets() { rmSync(this.file('rahasia.bin'), { force: true }); }

  saveCache(c: Cache) { this.write('hasil.json', JSON.stringify(c)); }
  loadCache(): Cache | null { return this.json<Cache>('hasil.json'); }
  clearCache() { rmSync(this.file('hasil.json'), { force: true }); }

  saveNotes(n: Record<string, ManualNote>) { this.write('catatan.json', JSON.stringify(n)); }
  loadNotes(): Record<string, ManualNote> { return this.json<Record<string, ManualNote>>('catatan.json') ?? {}; }
}
