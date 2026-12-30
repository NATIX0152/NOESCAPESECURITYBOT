import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { MODULES } from './config.js';

const RETRY_MS = 30_000;

const defaults = () => ({
  modules: Object.fromEntries(Object.keys(MODULES).map((id) => [id, false])),
  whitelist: [],
  insults: [],
  logChannelId: null,
});

/** Sauvegarde dans un fichier JSON : PC, VPS ou hébergeur avec disque. */
export class FileBackend {
  constructor(file) {
    this.file = file;
  }

  async load() {
    return fs.existsSync(this.file) ? JSON.parse(fs.readFileSync(this.file, 'utf8')) : {};
  }

  async save(_guildId, _settings, all) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // Écriture puis renommage : un arrêt brutal ne peut pas corrompre le fichier.
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
    fs.renameSync(tmp, this.file);
  }

  async close() {}
}

/** Sauvegarde dans PostgreSQL : hébergement gratuit, dont le disque est effacé. */
export class PostgresBackend {
  constructor(connectionString) {
    this.pool = new pg.Pool({ connectionString, max: 2, connectionTimeoutMillis: 15_000, query_timeout: 15_000 });
    // Une base gratuite coupe les connexions inactives : ce n'est pas une panne.
    this.pool.on('error', (error) => console.warn('[base de données]', error.message));
  }

  async load() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS guild_settings (guild_id TEXT PRIMARY KEY, settings JSONB NOT NULL)');
    const { rows } = await this.pool.query('SELECT guild_id, settings FROM guild_settings');
    return Object.fromEntries(rows.map((r) => [r.guild_id, r.settings]));
  }

  async save(guildId, settings) {
    await this.pool.query(
      'INSERT INTO guild_settings VALUES ($1, $2) ON CONFLICT (guild_id) DO UPDATE SET settings = EXCLUDED.settings',
      [guildId, JSON.stringify(settings)],
    );
  }

  async close() {
    await this.pool.end();
  }
}

/**
 * Réglages par serveur. Tout est lu en mémoire ; les changements s'appliquent
 * immédiatement puis sont sauvegardés en arrière-plan, avec nouvel essai en cas d'échec.
 */
export class Store {
  constructor(backend, guilds) {
    this.backend = backend;
    this.guilds = guilds;
    this.dirty = new Set();
    this.saving = null;
    this.saveFailed = false;
  }

  static async open(backend) {
    return new Store(backend, await backend.load());
  }

  get(guildId) {
    const base = defaults();
    const saved = this.guilds[guildId] ?? {};
    return { ...base, ...saved, modules: { ...base.modules, ...saved.modules } };
  }

  update(guildId, change) {
    const settings = structuredClone(this.get(guildId));
    change(settings);
    this.guilds[guildId] = settings;
    this.dirty.add(guildId);
    this.flush();
    return settings;
  }

  /** Enregistre tout ce qui est en attente ; une seule sauvegarde à la fois. */
  flush() {
    this.saving ??= this.saveDirty().finally(() => { this.saving = null; });
    return this.saving;
  }

  async saveDirty() {
    while (this.dirty.size) {
      const [guildId] = this.dirty;
      this.dirty.delete(guildId);
      try {
        await this.backend.save(guildId, this.guilds[guildId], this.guilds);
        this.saveFailed = false;
      } catch (error) {
        this.dirty.add(guildId);
        this.saveFailed = true;
        console.error('[sauvegarde impossible, nouvel essai dans 30 s]', error.message);
        clearTimeout(this.retry);
        this.retry = setTimeout(() => this.flush(), RETRY_MS).unref();
        return;
      }
    }
  }

  async close() {
    await this.flush();
    clearTimeout(this.retry);
    await this.backend.close();
  }

  isOn(guildId, moduleId) {
    return this.get(guildId).modules[moduleId];
  }

  /** Propriétaire, bot lui-même et liste blanche : jamais sanctionnés. */
  isTrusted(guild, userId) {
    return userId === guild.ownerId
      || userId === guild.client.user.id
      || this.get(guild.id).whitelist.includes(userId);
  }
}
