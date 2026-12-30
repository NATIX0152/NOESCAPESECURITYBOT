import { AuditLogEvent } from 'discord.js';
import { NUKE } from '../config.js';
import { attempt, outcome, sendLog, SlidingWindow } from '../utils.js';

const POINTS = {
  [AuditLogEvent.ChannelDelete]: 2,
  [AuditLogEvent.RoleDelete]: 2,
  [AuditLogEvent.MemberBanAdd]: 2,
  [AuditLogEvent.MemberKick]: 2,
  [AuditLogEvent.WebhookCreate]: 2,
  [AuditLogEvent.EmojiDelete]: 1,
  [AuditLogEvent.ChannelCreate]: 1,
  [AuditLogEvent.RoleCreate]: 1,
  [AuditLogEvent.MemberPrune]: NUKE.limit, // purge de membres : sanction immédiate
};

export class AntiNuke {
  constructor(store) {
    this.store = store;
    this.actions = new SlidingWindow(NUKE.windowMs);
    this.handling = new Set();
  }

  async onAuditEntry(entry, guild) {
    const { executorId } = entry;
    if (!executorId || !this.store.isOn(guild.id, 'antinuke')) return;
    if (this.store.isTrusted(guild, executorId)) return;

    if (entry.action === AuditLogEvent.BotAdd) {
      const error = await attempt(() => guild.members.kick(entry.targetId, 'Anti-nuke : bot non autorisé'));
      await sendLog(
        this.store, guild, '💣 Anti-nuke : bot non autorisé',
        `<@${executorId}> a ajouté le bot <@${entry.targetId}>.\n${outcome('Bot expulsé', error)}`,
      );
      return;
    }

    const points = POINTS[entry.action];
    if (!points) return;
    const key = `${guild.id}:${executorId}`;
    const total = this.actions.add(key, points).reduce((a, b) => a + b, 0);
    if (total < NUKE.limit || this.handling.has(key)) return;

    this.handling.add(key);
    this.actions.clear(key);
    try {
      const error = await attempt(() => this.neutralize(guild, executorId));
      await sendLog(
        this.store, guild, '💣 Anti-nuke : attaque détectée',
        `Auteur : <@${executorId}> (\`${executorId}\`)\n${outcome('Auteur neutralisé', error)}`,
      );
    } finally {
      this.handling.delete(key);
    }
  }

  /** Bot : expulsion. Humain : retrait des rôles puis exclusion temporaire (réversible). */
  async neutralize(guild, userId) {
    const reason = 'Anti-nuke : actions destructrices en masse';
    const member = await guild.members.fetch(userId);
    if (member.user.bot) {
      await member.kick(reason);
      return;
    }
    const removable = member.roles.cache.filter((r) => r.id !== guild.id && !r.managed && r.editable);
    if (removable.size) await member.roles.remove(removable, reason);
    await member.timeout(NUKE.timeoutMs, reason);
  }
}
