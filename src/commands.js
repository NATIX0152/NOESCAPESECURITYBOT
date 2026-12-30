import {
  ChannelType, InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder,
} from 'discord.js';
import { MODULES } from './config.js';
import { normalize } from './detection.js';
import { buildPanel } from './panel.js';
import { sendLog } from './utils.js';

const command = (name, description) => new SlashCommandBuilder()
  .setName(name)
  .setDescription(description)
  .setContexts(InteractionContextType.Guild)
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

const userOption = (o) => o.setName('membre').setDescription('Le membre').setRequired(true);
const wordOption = (o) => o.setName('mot').setDescription('Mot ou expression').setRequired(true).setMaxLength(50);

export const commands = [
  command('panel', "Voir l'état des protections et les mettre en ligne ou hors ligne"),
  command('logs', 'Choisir le salon où le bot envoie ses alertes')
    .addChannelOption((o) => o.setName('salon').setDescription('Salon textuel')
      .addChannelTypes(ChannelType.GuildText).setRequired(true)),
  command('whitelist', 'Membres de confiance, ignorés par toutes les protections')
    .addSubcommand((s) => s.setName('ajouter').setDescription('Ajouter un membre').addUserOption(userOption))
    .addSubcommand((s) => s.setName('retirer').setDescription('Retirer un membre').addUserOption(userOption))
    .addSubcommand((s) => s.setName('liste').setDescription('Voir la liste')),
  command('insulte', "Mots supplémentaires bloqués par l'anti-insulte")
    .addSubcommand((s) => s.setName('ajouter').setDescription('Bloquer un mot').addStringOption(wordOption))
    .addSubcommand((s) => s.setName('retirer').setDescription('Débloquer un mot ajouté').addStringOption(wordOption))
    .addSubcommand((s) => s.setName('liste').setDescription('Voir les mots ajoutés')),
].map((c) => c.toJSON());

export class InteractionHandler {
  constructor(store, antiRaid) {
    this.store = store;
    this.antiRaid = antiRaid;
  }

  panel(guild) {
    return buildPanel(guild, this.store.get(guild.id), {
      raidActive: this.antiRaid.isLocked(guild.id), saveFailed: this.store.saveFailed,
    });
  }

  async handle(interaction) {
    if (!interaction.inCachedGuild()) return;
    if (!interaction.isButton() && !interaction.isChatInputCommand()) return;
    const isOwner = interaction.user.id === interaction.guild.ownerId;
    if (!isOwner && !interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
      await this.reply(interaction, '❌ Réservé aux administrateurs.');
      return;
    }
    if (interaction.isButton()) await this.onButton(interaction);
    else if (interaction.commandName === 'panel') await interaction.reply(this.panel(interaction.guild));
    else if (interaction.commandName === 'logs') await this.logs(interaction);
    else if (interaction.commandName === 'whitelist') await this.whitelist(interaction, isOwner);
    else if (interaction.commandName === 'insulte') await this.insulte(interaction);
  }

  reply(interaction, content) {
    return interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  }

  async onButton(interaction) {
    const { guild, user, customId } = interaction;
    const [action, target, state] = customId.split(':');
    if (action === 'set') {
      const ids = target === 'all' ? Object.keys(MODULES) : [target];
      // Sinon un admin malveillant couperait l'anti-nuke avant d'attaquer.
      if (ids.includes('antinuke') && !this.store.isTrusted(guild, user.id)) {
        await this.reply(interaction, "❌ Seuls le propriétaire et la whitelist peuvent changer l'anti-nuke.");
        return;
      }
      const on = state === 'on';
      this.store.update(guild.id, (s) => ids.forEach((id) => { s.modules[id] = on; }));
      if (!on && ids.includes('antiraid')) this.antiRaid.reset(guild.id);
      await interaction.update(this.panel(guild));
      await sendLog(
        this.store, guild, '⚙️ Protections modifiées',
        `${ids.map((id) => MODULES[id].label).join(', ')} : ${on ? '🟢 En ligne' : '🔴 Hors ligne'}\nPar <@${user.id}>`,
        on ? 0x2ecc71 : 0x95a5a6,
      );
    } else if (action === 'refresh') {
      await interaction.update(this.panel(guild));
    }
  }

  async logs(interaction) {
    const channel = interaction.options.getChannel('salon', true);
    const me = interaction.guild.members.me;
    const needed = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks];
    if (!channel.permissionsFor(me).has(needed)) {
      await this.reply(interaction, `❌ Je ne peux pas écrire dans ${channel}.`);
      return;
    }
    this.store.update(interaction.guildId, (s) => { s.logChannelId = channel.id; });
    await this.reply(interaction, `✅ Les alertes seront envoyées dans ${channel}.`);
  }

  async whitelist(interaction, isOwner) {
    const sub = interaction.options.getSubcommand();
    if (sub === 'liste') {
      const ids = this.store.get(interaction.guildId).whitelist;
      await this.reply(interaction, ids.length ? ids.map((id) => `• <@${id}>`).join('\n').slice(0, 2000) : 'La whitelist est vide.');
      return;
    }
    if (!isOwner) {
      await this.reply(interaction, '❌ Seul le propriétaire du serveur peut modifier la whitelist.');
      return;
    }
    const { id } = interaction.options.getUser('membre', true);
    this.store.update(interaction.guildId, (s) => {
      s.whitelist = s.whitelist.filter((x) => x !== id);
      if (sub === 'ajouter') s.whitelist.push(id);
    });
    await this.reply(interaction, `✅ <@${id}> ${sub === 'ajouter' ? 'ajouté à' : 'retiré de'} la whitelist.`);
  }

  async insulte(interaction) {
    const sub = interaction.options.getSubcommand();
    const words = this.store.get(interaction.guildId).insults;
    if (sub === 'liste') {
      await this.reply(interaction, words.length ? words.map((w) => `• ${w}`).join('\n').slice(0, 2000) : 'Aucun mot ajouté.');
      return;
    }
    const word = normalize(interaction.options.getString('mot', true));
    if (word.length < 2) {
      await this.reply(interaction, '❌ Il faut au moins 2 lettres.');
      return;
    }
    if (sub === 'retirer' && !words.includes(word)) {
      await this.reply(interaction, `❌ « ${word} » n'est pas dans les mots ajoutés.`);
      return;
    }
    this.store.update(interaction.guildId, (s) => {
      s.insults = s.insults.filter((w) => w !== word);
      if (sub === 'ajouter') s.insults.push(word);
    });
    await this.reply(interaction, `✅ « ${word} » ${sub === 'ajouter' ? 'bloqué' : 'débloqué'}.`);
  }
}
