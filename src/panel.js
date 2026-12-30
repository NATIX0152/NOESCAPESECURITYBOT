import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionsBitField,
} from 'discord.js';
import { MODULES } from './config.js';

const PERMISSION_NAMES = {
  KickMembers: 'Expulser des membres',
  ViewAuditLog: 'Voir les logs du serveur',
  ManageRoles: 'Gérer les rôles',
  ManageMessages: 'Gérer les messages',
  ModerateMembers: 'Exclure temporairement des membres',
};

export function buildPanel(guild, settings, { raidActive = false, saveFailed = false } = {}) {
  const ids = Object.keys(MODULES);
  const online = ids.filter((id) => settings.modules[id]).length;

  const embed = new EmbedBuilder()
    .setTitle('🔐 Panneau de sécurité')
    .setColor(online === ids.length ? 0x2ecc71 : online ? 0xf1c40f : 0xe74c3c)
    .setDescription(`**${online}/${ids.length}** protections en ligne${raidActive ? '\n🚨 **Mode raid en cours**' : ''}${saveFailed ? '\n⚠️ **Réglages pas encore sauvegardés** (base de données injoignable)' : ''}`)
    .addFields(ids.map((id) => {
      const mod = MODULES[id];
      const missing = guild.members.me.permissions.missing(new PermissionsBitField(mod.permissions));
      const warning = missing.length
        ? `\n⚠️ Permission manquante : ${missing.map((p) => PERMISSION_NAMES[p] ?? p).join(', ')}`
        : '';
      return {
        name: `${mod.emoji} ${mod.label} — ${settings.modules[id] ? '🟢 En ligne' : '🔴 Hors ligne'}`,
        value: mod.description + warning,
      };
    }))
    .addFields({
      name: '📋 Logs',
      value: settings.logChannelId ? `<#${settings.logChannelId}>` : 'Aucun salon défini — utilise `/logs`',
    })
    .setFooter({ text: 'Clique sur un bouton pour mettre en ligne / hors ligne' })
    .setTimestamp();

  // Le bouton contient l'état voulu : un vieux panneau ne peut pas inverser un réglage par erreur.
  const toggles = ids.map((id) => {
    const on = settings.modules[id];
    return new ButtonBuilder()
      .setCustomId(`set:${id}:${on ? 'off' : 'on'}`)
      .setLabel(MODULES[id].label)
      .setEmoji(on ? '🟢' : '🔴')
      .setStyle(on ? ButtonStyle.Success : ButtonStyle.Danger);
  });
  const globals = [
    new ButtonBuilder().setCustomId('set:all:on').setLabel('Tout en ligne').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('set:all:off').setLabel('Tout hors ligne').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('refresh').setLabel('Actualiser').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
  ];
  return {
    embeds: [embed],
    components: [
      new ActionRowBuilder().addComponents(toggles),
      new ActionRowBuilder().addComponents(globals),
    ],
  };
}
