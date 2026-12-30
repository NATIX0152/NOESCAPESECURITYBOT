import { PermissionFlagsBits as P } from 'discord.js';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Les modules affichés dans le panneau, avec les permissions dont le bot a besoin. */
export const MODULES = {
  antiraid: {
    label: 'Anti-raid',
    emoji: '🛡️',
    description: "Expulse les arrivants quand trop de comptes rejoignent d'un coup.",
    permissions: [P.KickMembers],
  },
  antinuke: {
    label: 'Anti-nuke',
    emoji: '💣',
    description: 'Neutralise qui supprime/crée des salons ou rôles, ou bannit en masse. Bloque les bots ajoutés sans autorisation.',
    permissions: [P.ViewAuditLog, P.ManageRoles, P.ModerateMembers, P.KickMembers],
  },
  antispam: {
    label: 'Anti-spam',
    emoji: '💬',
    description: 'Supprime le flood et les mentions de masse, puis exclut temporairement.',
    permissions: [P.ManageMessages, P.ModerateMembers],
  },
  antilink: {
    label: 'Anti-lien',
    emoji: '🔗',
    description: 'Supprime les liens et les invitations Discord.',
    permissions: [P.ManageMessages, P.ModerateMembers],
  },
  antiinsulte: {
    label: 'Anti-insulte',
    emoji: '🤬',
    description: 'Supprime les messages contenant des insultes.',
    permissions: [P.ManageMessages, P.ModerateMembers],
  },
};

export const RAID = {
  joins: 8, // nombre d'arrivées...
  windowMs: 10 * SECOND, // ...dans ce délai pour déclencher le mode raid
  lockdownMs: 5 * MINUTE, // durée pendant laquelle tout nouvel arrivant est expulsé
};

export const NUKE = {
  // Chaque action ajoute des points ; à `limit` points dans le délai, sanction.
  // Une suppression/ban/kick vaut 2, une création vaut 1 (voir modules/antinuke.js).
  limit: 6,
  windowMs: 10 * SECOND,
  timeoutMs: 24 * 60 * MINUTE,
};

export const SPAM = {
  messages: 6,
  windowMs: 5 * SECOND,
  mentions: 6, // mentions différentes dans un seul message
  timeoutMs: 10 * MINUTE,
};

/** Liens et insultes : exclusion temporaire après plusieurs infractions. */
export const STRIKES = {
  limit: 3,
  windowMs: 10 * MINUTE,
  timeoutMs: 10 * MINUTE,
};

/** Domaines toujours autorisés (GIF du sélecteur Discord). Sous-domaines inclus. */
export const ALLOWED_DOMAINS = ['tenor.com', 'giphy.com', 'klipy.com'];

/** Liste de base ; /insulte permet d'en ajouter d'autres par serveur. */
export const INSULTS = [
  'connard', 'conard', 'connasse', 'conasse', 'gros con', 'sale con', 'pauvre con',
  'pute', 'fils de pute', 'fdp', 'salope', 'salaud', 'batard', 'encule', 'enculer',
  'enfoire', 'abruti', 'debile', 'cretin', 'trou du cul', 'trouduc',
  'ta gueule', 'tg', 'ferme ta gueule', 'ntm', 'nique ta mere', 'nique ta race',
  'va te faire foutre', 'pd', 'pede', 'tapette', 'gouine', 'negre', 'negro',
  'bougnoule', 'bicot', 'youpin', 'bamboula',
  'bitch', 'motherfucker', 'asshole', 'fuck you', 'nigger', 'nigga', 'faggot', 'whore',
];
