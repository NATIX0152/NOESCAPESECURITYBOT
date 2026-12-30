import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { AuditLogEvent, Collection, PermissionsBitField } from 'discord.js';
import { commands, InteractionHandler } from '../src/commands.js';
import { RAID, SPAM } from '../src/config.js';
import { hasInsult, hasLink } from '../src/detection.js';
import { AntiNuke } from '../src/modules/antinuke.js';
import { AntiRaid } from '../src/modules/antiraid.js';
import { MessageGuard } from '../src/modules/messages.js';
import { FileBackend, PostgresBackend, Store } from '../src/store.js';
import { startKeepAlive, startWebServer } from '../src/web.js';

console.log = () => {};

function setup(...on) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bot-')), 'data', 'g.json');
  const store = new Store(new FileBackend(file), {});
  store.update('g', (s) => on.forEach((id) => { s.modules[id] = true; }));
  const calls = [];
  const members = {};
  const guild = {
    id: 'g', name: 'G', ownerId: 'owner', client: { user: { id: 'bot' } },
    channels: { cache: new Map() },
    members: {
      me: { permissions: new PermissionsBitField(PermissionsBitField.All) },
      fetch: async (id) => members[id],
      kick: async (id) => calls.push(`kick ${id}`),
    },
  };
  const member = (id, { bot = false, perms = [] } = {}) => (members[id] = {
    id, guild, user: { id, bot }, permissions: new PermissionsBitField(perms),
    roles: {
      cache: new Collection([['g', { id: 'g', editable: true }], ['r', { id: 'r', editable: true }], ['top', { id: 'top', editable: false }]]),
      remove: async (roles) => calls.push(`remove ${[...roles.keys()]}`),
    },
    kick: async () => calls.push(`kick ${id}`),
    timeout: async () => calls.push(`timeout ${id}`),
  });
  const channel = {
    id: 'c',
    send: async () => ({ delete: async () => {} }),
    bulkDelete: async (list) => calls.push(`bulk ${list.length}`),
  };
  const message = (m, content, mentions = 0) => ({
    guild, author: m.user, member: m, content, channel,
    mentions: { users: { size: mentions }, roles: { size: 0 } },
    delete: async () => calls.push('delete'),
  });
  return { store, file, calls, guild, member, message };
}

test('insultes détectées, y compris déguisées', () => {
  for (const t of ['Connard', 'conNNNard !', 'p.u.t.e', 'p u t e', 'enculé', 'ÉNCULÉS', 'c0nn4rd', 'pute!', 'pu\u200bte', "l'enculé", 'fils   de pute', 'n1gger']) {
    assert.ok(hasInsult(t), t);
  }
});

test('messages normaux non bloqués', () => {
  for (const t of ['', 'bonjour à tous', 'le Niger est un pays', 'on se dispute', 'député', 'computer', 'je suis content', '15 contre 13', 'rdv à 14h30', 'il y a 5 a 7 personnes']) {
    assert.ok(!hasInsult(t), t);
  }
  assert.ok(hasInsult('espèce de Patate', ['patate']));
});

test('liens', () => {
  for (const t of ['https://evil.com', 'discord.gg/abc', 'va sur discord.com/invite/abc', 'www.site.fr', 'site.com/x', '[x](https://a.b)', 'https://tenor.com@evil.com/', 'https://tenor.com.evil.ru', 'https://tenor.com/a evil.com']) {
    assert.ok(hasLink(t), t);
  }
  for (const t of ['salut', 'ok...merci', 'https://tenor.com/view/a.com', 'https://media.giphy.com/x', 'version 1.2.3', 'index.js', 'moi@mail.com', 'super.ca marche', 'il.me dit']) {
    assert.ok(!hasLink(t), t);
  }
});

test('état conservé après redémarrage', async () => {
  const { store, file } = setup('antispam');
  assert.equal(store.isOn('g', 'antispam'), true);
  await store.close();
  const again = await Store.open(new FileBackend(file));
  assert.equal(again.isOn('g', 'antispam'), true);
  assert.equal(again.isOn('g', 'antiraid'), false);
});

test('anti-raid : expulse toute la vague, puis les suivants', async () => {
  const { store, calls, member } = setup('antiraid');
  const raid = new AntiRaid(store);
  for (let i = 1; i < RAID.joins; i++) await raid.onJoin(member(`u${i}`));
  assert.equal(calls.length, 0);
  await raid.onJoin(member('last'));
  assert.equal(calls.length, RAID.joins);
  await raid.onJoin(member('late'));
  assert.equal(calls.length, RAID.joins + 1);
  raid.reset('g');
  await raid.onJoin(member('ok'));
  assert.equal(calls.length, RAID.joins + 1);
});

test('anti-nuke : 3 suppressions neutralisent, propriétaire ignoré', async () => {
  const { store, calls, guild, member } = setup('antinuke');
  const nuke = new AntiNuke(store);
  member('bad'); member('evilbot', { bot: true });
  const del = (executorId) => nuke.onAuditEntry({ executorId, action: AuditLogEvent.ChannelDelete }, guild);
  for (let i = 0; i < 9; i++) await del('owner');
  await del('bad'); await del('bad');
  assert.deepEqual(calls, []);
  await del('bad');
  assert.deepEqual(calls, ['remove r', 'timeout bad']);
  for (let i = 0; i < 3; i++) await del('evilbot');
  assert.equal(calls.at(-1), 'kick evilbot');
  await nuke.onAuditEntry({ executorId: 'bad', targetId: 'newbot', action: AuditLogEvent.BotAdd }, guild);
  assert.equal(calls.at(-1), 'kick newbot');
});

test('anti-spam : flood et mentions', async () => {
  const { store, calls, member, message } = setup('antispam');
  const guard = new MessageGuard(store);
  const u = member('u');
  for (let i = 0; i < SPAM.messages; i++) await guard.onMessage(message(u, 'a'));
  assert.deepEqual(calls, ['timeout u', `bulk ${SPAM.messages}`]);
  await guard.onMessage(message(member('v'), 'x', SPAM.mentions));
  assert.equal(calls[2], 'timeout v');
});

test('anti-lien / anti-insulte : suppression, exclusion à la 3e, modérateurs exemptés, module coupé inactif', async () => {
  const { store, calls, member, message } = setup('antilink', 'antiinsulte');
  const guard = new MessageGuard(store);
  await guard.onMessage(message(member('mod', { perms: ['ManageMessages'] }), 'https://a.com'));
  assert.deepEqual(calls, []);
  const u = member('u');
  await guard.onMessage(message(u, 'https://a.com'));
  await guard.onMessage(message(u, 'connard'));
  await guard.onMessage(message(u, 'https://a.com'), { edited: true });
  assert.deepEqual(calls, ['delete', 'delete', 'delete', 'timeout u']);
  store.update('g', (s) => { s.modules.antilink = false; });
  await guard.onMessage(message(u, 'https://a.com'));
  assert.equal(calls.length, 4);
});

test('panneau : affiche et change l’état, avec contrôle des droits', async () => {
  const { store, guild } = setup();
  const handler = new InteractionHandler(store, new AntiRaid(store));
  const click = async (userId, customId, perms = ['Administrator']) => {
    const result = {};
    await handler.handle({
      guild, guildId: 'g', user: { id: userId }, customId,
      memberPermissions: new PermissionsBitField(perms),
      inCachedGuild: () => true, isButton: () => true, isChatInputCommand: () => false,
      update: async (p) => { result.panel = JSON.parse(JSON.stringify(p)); },
      reply: async (p) => { result.reply = p.content; },
    });
    return result;
  };
  const { panel } = await click('admin', 'set:antispam:on');
  assert.match(panel.embeds[0].fields[2].name, /Anti-spam — 🟢 En ligne/);
  assert.match(panel.embeds[0].fields[0].name, /🔴 Hors ligne/);
  assert.equal(panel.components[0].components[2].custom_id, 'set:antispam:off');

  assert.match((await click('user', 'set:antispam:off', [])).reply, /administrateurs/);
  assert.match((await click('admin', 'set:all:on')).reply, /propriétaire/);
  assert.equal(store.isOn('g', 'antinuke'), false);
  await click('owner', 'set:all:on');
  assert.ok(Object.values(store.get('g').modules).every(Boolean));
  assert.equal(commands.length, 4);
});

test('PostgreSQL : état conservé après redémarrage', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const open = () => Store.open(new PostgresBackend(process.env.TEST_DATABASE_URL));
  const id = `test-${Date.now()}`;
  const first = await open();
  first.update(id, (s) => { s.modules.antispam = true; });
  first.update(id, (s) => { s.whitelist.push('42'); });
  await first.close();
  const second = await open();
  assert.equal(second.isOn(id, 'antispam'), true);
  assert.deepEqual(second.get(id).whitelist, ['42']);
  await second.backend.pool.query('DELETE FROM guild_settings WHERE guild_id = $1', [id]);
  await second.close();
});

test('sauvegarde en échec : réglage appliqué, puis enregistré au nouvel essai', async (t) => {
  t.mock.method(console, 'error', () => {});
  let down = true;
  const saved = {};
  const store = new Store({
    save: async (id, s) => { if (down) throw new Error('panne'); saved[id] = s; },
    close: async () => {},
  }, {});
  store.update('g', (s) => { s.modules.antilink = true; });
  await store.flush();
  assert.equal(store.isOn('g', 'antilink'), true);
  assert.equal(store.saveFailed, true);
  down = false;
  await store.close();
  assert.equal(saved.g.modules.antilink, true);
  assert.equal(store.saveFailed, false);
});

test('page web : 503 si déconnecté, 200 si connecté', async () => {
  let connected = false;
  const server = startWebServer(0, () => connected);
  await new Promise((resolve) => { server.once('listening', resolve); });
  const status = async (url) => (await fetch(`http://127.0.0.1:${server.address().port}${url}`)).status;
  assert.equal(await status('/'), 503);
  assert.equal(await status('/healthz'), 200);
  connected = true;
  assert.equal(await status('/'), 200);
  server.close();
});

test('anti-veille : visite régulièrement la page, même après une erreur', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const visited = [];
  await new Promise((resolve) => {
    t.mock.method(globalThis, 'fetch', async (url) => {
      visited.push(String(url));
      if (visited.length === 1) throw new Error('panne');
      resolve();
      return new Response('ok');
    });
    const timer = startKeepAlive('https://bot.onrender.com', 10).ref();
    t.after(() => clearInterval(timer));
  });
  assert.deepEqual(visited.slice(0, 2), Array(2).fill('https://bot.onrender.com/healthz'));
});
