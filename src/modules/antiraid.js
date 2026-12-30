import { RAID } from '../config.js';
import { attempt, sendLog, SlidingWindow } from '../utils.js';

export class AntiRaid {
  constructor(store) {
    this.store = store;
    this.joins = new SlidingWindow(RAID.windowMs);
    this.lockedUntil = new Map();
  }

  isLocked(guildId) {
    return (this.lockedUntil.get(guildId) ?? 0) > Date.now();
  }

  reset(guildId) {
    this.joins.clear(guildId);
    this.lockedUntil.delete(guildId);
  }

  async onJoin(member) {
    const { guild } = member;
    if (!this.store.isOn(guild.id, 'antiraid')) return;
    // Les bots ajoutés relèvent de l'anti-nuke.
    if (member.user.bot || this.store.isTrusted(guild, member.id)) return;

    const recent = this.joins.add(guild.id, member);
    const wasLocked = this.isLocked(guild.id);
    if (recent.length >= RAID.joins) {
      this.lockedUntil.set(guild.id, Date.now() + RAID.lockdownMs);
    }
    if (!this.isLocked(guild.id)) return;

    // Au déclenchement, on expulse aussi ceux qui viennent d'entrer.
    const targets = wasLocked ? [member] : recent;
    const errors = await Promise.all(targets.map((m) => attempt(() => m.kick('Anti-raid'))));
    if (wasLocked && !errors[0]) return; // un seul message de log par raid
    const kicked = errors.filter((e) => !e).length;
    const failure = errors.find(Boolean);
    await sendLog(
      this.store, guild, '🛡️ Anti-raid',
      `Mode raid actif : les nouveaux arrivants sont expulsés pendant ${RAID.lockdownMs / 60000} min.\n`
      + `Expulsés : ${kicked}/${targets.length}${failure ? `\n⚠️ ${failure}` : ''}`,
    );
  }
}
