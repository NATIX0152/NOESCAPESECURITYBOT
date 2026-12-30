import fs from 'node:fs';
import path from 'node:path';
import { MODULES } from './config.js';

const defaults = () => ({
  modules: Object.fromEntries(Object.keys(MODULES).map((id) => [id, false])),
  whitelist: [],
  insults: [],
  logChannelId: null,
});

/** Réglages par serveur, conservés dans un fichier JSON pour survivre aux redémarrages. */
export class Store {
  constructor(file) {
    this.file = file;
    this.guilds = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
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
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    // Écriture puis renommage : un arrêt brutal ne peut pas corrompre le fichier.
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.guilds, null, 2));
    fs.renameSync(tmp, this.file);
    return settings;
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
