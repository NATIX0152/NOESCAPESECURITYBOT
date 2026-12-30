import { PermissionFlagsBits } from 'discord.js';
import { SPAM, STRIKES } from '../config.js';
import { hasInsult, hasLink } from '../detection.js';
import { attempt, outcome, sendLog, SlidingWindow } from '../utils.js';

/** Anti-spam, anti-lien et anti-insulte. */
export class MessageGuard {
  constructor(store) {
    this.store = store;
    this.recent = new SlidingWindow(SPAM.windowMs);
    this.strikes = new SlidingWindow(STRIKES.windowMs);
  }

  async onMessage(message, { edited = false } = {}) {
    const { guild, author } = message;
    if (!guild || !author || author.bot || message.webhookId || message.system) return;
    const { modules, insults } = this.store.get(guild.id);
    if (!modules.antispam && !modules.antilink && !modules.antiinsulte) return;
    if (this.store.isTrusted(guild, author.id)) return;
    const member = message.member ?? await guild.members.fetch(author.id).catch(() => null);
    if (!member || member.permissions.has(PermissionFlagsBits.ManageMessages)) return;

    if (modules.antispam && !edited && await this.checkSpam(message, member)) return;

    // Les messages transférés portent leur texte dans messageSnapshots.
    const text = [message.content, ...(message.messageSnapshots?.map((s) => s.content) ?? [])].join('\n');
    if (modules.antiinsulte && hasInsult(text, insults)) {
      await this.punish(message, member, '🤬 Anti-insulte', 'les insultes sont interdites ici.');
    } else if (modules.antilink && hasLink(text)) {
      await this.punish(message, member, '🔗 Anti-lien', 'les liens sont interdits ici.');
    }
  }

  async checkSpam(message, member) {
    const { guild, author, mentions } = message;
    const key = `${guild.id}:${author.id}`;
    const recent = this.recent.add(key, message);
    const massMention = mentions.users.size + mentions.roles.size >= SPAM.mentions;
    if (recent.length < SPAM.messages && !massMention) return false;
    this.recent.clear(key);

    const byChannel = new Map();
    for (const m of recent) byChannel.set(m.channel, [...(byChannel.get(m.channel) ?? []), m]);
    const [timeoutError, ...deleteErrors] = await Promise.all([
      attempt(() => member.timeout(SPAM.timeoutMs, 'Anti-spam')),
      ...[...byChannel].map(([channel, list]) => attempt(() => channel.bulkDelete(list, true))),
    ]);
    await sendLog(
      this.store, guild, '💬 Anti-spam',
      `Membre : <@${author.id}> (${massMention ? 'mentions de masse' : 'flood'})\n`
      + `${outcome(`Exclu ${SPAM.timeoutMs / 60000} min`, timeoutError)}\n`
      + outcome('Messages supprimés', deleteErrors.find(Boolean)),
    );
    return true;
  }

  async punish(message, member, title, reason) {
    const { guild, author, channel } = message;
    const key = `${guild.id}:${author.id}`;
    const deleteError = await attempt(() => message.delete());
    const count = this.strikes.add(key, title).length;
    const lines = [
      `Membre : <@${author.id}> dans <#${channel.id}>`,
      `Message : ${message.content.slice(0, 500) || '*(message transféré)*'}`,
      outcome('Message supprimé', deleteError),
    ];
    if (count >= STRIKES.limit) {
      this.strikes.clear(key);
      const error = await attempt(() => member.timeout(STRIKES.timeoutMs, title));
      lines.push(outcome(`Exclu ${STRIKES.timeoutMs / 60000} min (${count} infractions)`, error));
    }
    await Promise.all([
      this.warn(channel, `<@${author.id}>, ${reason} (${count}/${STRIKES.limit})`),
      sendLog(this.store, guild, title, lines.join('\n'), 0xe67e22),
    ]);
  }

  async warn(channel, content) {
    await attempt(async () => {
      const sent = await channel.send(content);
      setTimeout(() => sent.delete().catch(() => {}), 5000).unref();
    });
  }
}
