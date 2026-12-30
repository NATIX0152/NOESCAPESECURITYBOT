import { EmbedBuilder } from 'discord.js';

/** Garde, par clé, les éléments ajoutés pendant les `windowMs` dernières millisecondes. */
export class SlidingWindow {
  constructor(windowMs) {
    this.windowMs = windowMs;
    this.entries = new Map();
  }

  add(key, item) {
    const now = Date.now();
    if (this.entries.size > 1000) this.sweep(now);
    const recent = (this.entries.get(key) ?? []).filter((e) => now - e.at < this.windowMs);
    recent.push({ at: now, item });
    this.entries.set(key, recent);
    return recent.map((e) => e.item);
  }

  clear(key) {
    this.entries.delete(key);
  }

  sweep(now) {
    for (const [key, list] of this.entries) {
      if (now - list.at(-1).at >= this.windowMs) this.entries.delete(key);
    }
  }
}

/** Exécute une action Discord ; renvoie null si réussie, sinon la raison de l'échec. */
export async function attempt(action) {
  try {
    await action();
    return null;
  } catch (error) {
    console.error('[action refusée]', error.message);
    return error.message;
  }
}

export async function sendLog(store, guild, title, description, color = 0xe74c3c) {
  const { logChannelId } = store.get(guild.id);
  console.log(`[${guild.name}] ${title} — ${description.replaceAll('\n', ' | ')}`);
  const channel = logChannelId && guild.channels.cache.get(logChannelId);
  if (!channel) return;
  const embed = new EmbedBuilder().setTitle(title).setDescription(description).setColor(color).setTimestamp();
  await attempt(() => channel.send({ embeds: [embed] }));
}

export const outcome = (success, error) => (error ? `⚠️ Échec : ${error}` : `✅ ${success}`);
