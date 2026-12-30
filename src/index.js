import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits, Partials } from 'discord.js';
import { commands, InteractionHandler } from './commands.js';
import { AntiNuke } from './modules/antinuke.js';
import { AntiRaid } from './modules/antiraid.js';
import { MessageGuard } from './modules/messages.js';
import { FileBackend, PostgresBackend, Store } from './store.js';
import { startKeepAlive, startWebServer } from './web.js';

const root = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));

try {
  process.loadEnvFile(root('.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error; // pas de .env : variables d'environnement classiques
}
if (!process.env.DISCORD_TOKEN) {
  console.error('DISCORD_TOKEN manquant : copie .env.example en .env et mets-y le token du bot.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Message], // pour voir les modifications d'anciens messages
});

const { DATABASE_URL, PORT, RENDER_EXTERNAL_URL } = process.env;
if (PORT) startWebServer(Number(PORT), () => client.isReady());
// Adresse publique fournie automatiquement par Render aux Web Services.
if (PORT && RENDER_EXTERNAL_URL) startKeepAlive(RENDER_EXTERNAL_URL);

if (PORT && !DATABASE_URL) {
  console.warn('⚠️ DATABASE_URL absent : sur un hébergement gratuit, les réglages seront perdus à chaque redémarrage.');
}
let store;
try {
  store = await Store.open(DATABASE_URL ? new PostgresBackend(DATABASE_URL) : new FileBackend(root('data/guilds.json')));
} catch (error) {
  // Démarrer avec des réglages vides laisserait croire que tout est hors ligne.
  console.error('Lecture des réglages impossible (vérifie DATABASE_URL) :', error.message);
  process.exit(1);
}

const antiRaid = new AntiRaid(store);
const antiNuke = new AntiNuke(store);
const messages = new MessageGuard(store);
const interactions = new InteractionHandler(store, antiRaid);

/** Une erreur dans un événement ne doit jamais arrêter le bot. */
const on = (event, handler) => client.on(event, async (...args) => {
  try {
    await handler(...args);
  } catch (error) {
    console.error(`[${event}]`, error);
  }
});

on(Events.GuildMemberAdd, (member) => antiRaid.onJoin(member));
on(Events.GuildAuditLogEntryCreate, (entry, guild) => antiNuke.onAuditEntry(entry, guild));
on(Events.MessageCreate, (message) => messages.onMessage(message));
on(Events.MessageUpdate, async (_old, message) => {
  await messages.onMessage(message.partial ? await message.fetch() : message, { edited: true });
});
on(Events.InteractionCreate, (interaction) => interactions.handle(interaction));
on(Events.ClientReady, async () => {
  console.log(`Connecté : ${client.user.tag} (${client.guilds.cache.size} serveur(s))`);
  await client.application.commands.set(commands);
  console.log('Commandes enregistrées.');
});

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await client.destroy();
    await store.close();
    process.exit(0);
  });
}
client.on(Events.Error, (error) => console.error('[client]', error));

try {
  await client.login(process.env.DISCORD_TOKEN);
} catch (error) {
  console.error('Connexion impossible :', error.message);
  console.error('Vérifie le token, et que « Server Members Intent » et « Message Content Intent » sont activés dans le portail développeur.');
  process.exit(1);
}
