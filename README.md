# NOESCAPESECURITYBOT

Bot Discord de sécurité : anti-raid, anti-nuke, anti-spam, anti-lien et anti-insulte,
avec un panneau à boutons pour voir l'état de chaque protection et la mettre en ligne ou hors ligne.

## Installation

1. Sur le [portail développeur Discord](https://discord.com/developers/applications), crée une application, puis dans **Bot** :
   - clique sur **Reset Token** et copie le token (ne le partage jamais) ;
   - active **Server Members Intent** et **Message Content Intent**.
2. Dans **OAuth2 > URL Generator**, coche `bot` et `applications.commands`, puis les permissions :
   Voir les salons, Envoyer des messages, Intégrer des liens, Voir les logs du serveur, Gérer les rôles,
   Gérer les messages, Expulser des membres, Exclure temporairement des membres. Ouvre l'URL pour inviter le bot.
3. **Dans Paramètres du serveur > Rôles, place le rôle du bot tout en haut.** Discord l'empêche d'agir sur les
   membres dont le rôle est au-dessus du sien.
4. Installe [Node.js](https://nodejs.org) 20.12 ou plus, puis :

```bash
npm install
cp .env.example .env   # puis mets le token dans .env
npm start
```

Le bot ne protège le serveur que tant que ce programme tourne : pour du 24h/24, lance-le sur un hébergeur ou un VPS.

## Commandes (administrateurs)

| Commande | Effet |
| --- | --- |
| `/panel` | État 🟢 / 🔴 de chaque protection, boutons pour les changer, permissions manquantes |
| `/logs salon` | Salon des alertes |
| `/whitelist ajouter/retirer/liste` | Membres ignorés par toutes les protections (modifiable par le propriétaire seulement) |
| `/insulte ajouter/retirer/liste` | Mots bloqués en plus de la liste de base |

Au départ, tout est **hors ligne**. Les réglages sont gardés dans `data/guilds.json`, ou dans PostgreSQL si `DATABASE_URL` est défini.

## Protections

| Module | Déclenchement | Action |
| --- | --- | --- |
| Anti-raid | 8 arrivées en 10 s | Expulse la vague, puis tout nouvel arrivant pendant 5 min |
| Anti-nuke | En 10 s : 3 suppressions de salon/rôle, bans, kicks ou webhooks créés, ou 6 créations de salon/rôle | Retire les rôles + exclusion 24 h (bot : expulsion) |
| Anti-nuke | Bot ajouté par quelqu'un hors whitelist | Expulse le bot ajouté |
| Anti-spam | 6 messages en 5 s, ou 6 mentions dans un message | Supprime les messages + exclusion 10 min |
| Anti-lien | Lien ou invitation (GIF Tenor/Giphy/Klipy autorisés) | Supprime ; exclusion 10 min à la 3e infraction |
| Anti-insulte | Insulte, même déguisée (`p.u.t.e`, `c0nnard`) | Supprime ; exclusion 10 min à la 3e infraction |

- Le propriétaire et la whitelist ne sont jamais sanctionnés. Les membres pouvant gérer les messages sont exemptés de
  l'anti-spam, l'anti-lien et l'anti-insulte.
- Seuls le propriétaire et la whitelist peuvent changer l'état de l'anti-nuke.
- Ajoute à la whitelist tes bots de confiance (modération, tickets…), sinon l'anti-nuke peut les expulser.
- L'anti-nuke stoppe l'attaquant mais ne recrée pas les salons ou rôles déjà supprimés.

Les seuils, les domaines autorisés et la liste d'insultes de base se règlent dans `src/config.js`.

Tests : `npm test`

## Hébergement gratuit (Render + Neon)

1. Sur [Neon](https://neon.com), crée un projet et copie sa **connection string** (`postgresql://...`).
2. Sur Render : **New > Web Service**, instance **Free**, langage **Node**, build `npm install`, start `npm start`.
3. Variables d'environnement : `DISCORD_TOKEN` et `DATABASE_URL` (la connection string). Ne définis pas `PORT`, Render s'en charge.

Anti-veille : Render endort un service gratuit après 15 minutes sans visite, donc le bot visite sa propre page toutes
les 5 minutes. S'il est arrêté, il ne peut pas se réveiller lui-même : un moniteur [UptimeRobot](https://uptimerobot.com)
vers `https://....onrender.com/` est un complément utile.

La page `/` répond 200 si le bot est connecté à Discord, 503 sinon. Sans `DATABASE_URL`, les réglages sont gardés dans `data/guilds.json`.
Render offre 750 heures gratuites par mois, partagées entre les services gratuits du même espace : juste assez pour un seul bot 24h/24.
