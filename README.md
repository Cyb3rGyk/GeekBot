# 🤖 GeekBot

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green.svg)](https://nodejs.org)
[![discord.js v14](https://img.shields.io/badge/discord.js-v14-5865F2.svg)](https://discord.js.org)

A free, self-hosted Discord bot with a **public website** and a **web admin
dashboard**. Features included: leveling/XP, welcome & goodbye messages,
automod, moderation, in-server support tickets (private ticket channels with
staff roles, claim/close, and transcripts), reaction roles, custom commands,
giveaways, polls, starboard, birthdays, server logging, music, TikTok Live /
Twitch / YouTube / Kick notifications, live website stats, and website support
tickets — **you own it and
everything is free**. One program (`npm start`) runs the bot, the website,
and the dashboard together.

- 🌐 **Website** (`/`) — showcase page with live stats (servers, users, commands
  run), an **Add to Server** button, easy setup steps for server owners, and a
  **support ticket** form.
- 🎛️ **Dashboard** (`/dashboard`) — mods/admins log in with Discord and toggle
  features per server.
- 🎫 **Ticket inbox** (`/admin/tickets`) — read/close/delete support tickets
  from the website. **Bot owner only** (the `BOT_OWNER_ID` account); the
  dashboard's Support Tickets card shows the open-ticket count. If
  `BOT_OWNER_ID` isn't set, ticket access is locked for everyone until it is.
- 🎟️ **In-server tickets** — MEE6-style private ticket channels inside Discord:
  members click a panel button or use `/ticket open`; only the opener and your
  chosen staff roles can see the channel. Staff claim/close with buttons, and a
  transcript can be logged and DM'd on close. (Separate from the website
  support form above.)

> 📖 **New here? Read `INSTRUCTIONS.pdf`** (in this folder) — the complete,
> plain-English, step-by-step guide from creating the Discord app to going
> public with your own domain + HTTPS. [SETUP.md](SETUP.md) is the same guide
> in text form. The short version is below.

**Features:** leveling/XP with role rewards • welcome & goodbye messages • AutoMod
(bad words, invite links, spam, caps, mass mentions) • moderation commands with mod-log •
in-server support tickets (panel button, private channels, staff roles, claim/close,
transcripts) • reaction roles • custom commands • Twitch / YouTube / TikTok Live /
Kick notifications • giveaways • polls • starboard • birthdays • server logging •
reminders • experimental music.

Your server's mods and admins log in to the dashboard with their own Discord accounts
(they need **Administrator** or **Manage Server** permission) and can turn features
on/off and change settings. Changes apply immediately — no restarts.

The bot's default name is **GeekBot**, and you can rename it any time in the dashboard.

---

## 📸 Preview

> Screenshots below show the website and dashboard with sample stats.
> Your live site shows your bot's real numbers, updated automatically.

### Public website — hero, live stats, Add to Server
![GeekBot website home](docs/previews/website-home.png)

### Feature showcase
![GeekBot features](docs/previews/website-features.png)

### Commands
![GeekBot commands](docs/previews/website-commands.png)

### Easy setup steps for server owners
![GeekBot setup steps](docs/previews/website-setup.png)


### Admin dashboard login
![GeekBot dashboard](docs/previews/dashboard.png)


---

## Setup — short version (full guide: [SETUP.md](SETUP.md))

### Step 1 — Install Node.js

Download and install the **LTS** version (20 or newer; 22+ recommended) from
<https://nodejs.org>. Accept the defaults.

To check it worked, open a terminal (Command Prompt / PowerShell on Windows,
Terminal on Mac/Linux) and type:

```
node -v
```

You should see a version number like `v22.x.x`.

### Step 2 — Create your Discord application

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
   and click **New Application**. Name it `GeekBot` (you can rename it later).
2. On the **General Information** page, copy the **Application ID**.
   This is your `CLIENT_ID`.
3. Go to **Bot** in the left menu → **Reset Token** → copy the token.
   This is your `DISCORD_TOKEN`. **Never share it with anyone** — anyone with the
   token controls your bot.
4. Still on the **Bot** page, scroll to **Privileged Gateway Intents** and turn ON:
   - ✅ **Server Members Intent**
   - ✅ **Message Content Intent**

   Then click **Save Changes**. (Without these, welcome messages, leveling and
   AutoMod will not work, and the bot may refuse to log in.)
5. Go to **OAuth2** in the left menu. Copy the **Client Secret**
   (click Reset Secret if needed). This is your `CLIENT_SECRET`.
6. Still on the **OAuth2** page, under **Redirects**, click **Add Redirect** and enter:

   ```
   http://localhost:3000/auth/callback
   ```

   Then **Save Changes**. (If you host the dashboard on a real domain later, add
   `https://yourdomain.com/auth/callback` instead and set `BASE_URL` to match —
   they must match *exactly*.)

### Step 3 — Configure GeekBot

1. Unzip the project somewhere, e.g. `Documents/geekbot`.
2. In the project folder, copy `.env.example` to a new file named exactly `.env`.
   - Windows: right-click → Copy, paste, rename to `.env`
     (if Windows hides extensions, turn on *View → File name extensions*).
   - Mac/Linux terminal: `cp .env.example .env`
3. Open `.env` in Notepad / TextEdit / VS Code and fill in:
   - `DISCORD_TOKEN` — from Step 2.3
   - `CLIENT_ID` — from Step 2.2
   - `CLIENT_SECRET` — from Step 2.5
   - `SESSION_SECRET` — make up a long random string (mash the keyboard)
   - `BOT_OWNER_ID` — your own Discord user ID (recommended). To get it:
     Discord → Settings → Advanced → turn on **Developer Mode**, then right-click
     your name anywhere → **Copy User ID**. Only this person can rename the bot
     in the dashboard.
   - Leave `PORT` and `BASE_URL` as-is for running on your own PC.

### Step 4 — Install and start

Open a terminal in the project folder:

- Windows: open the folder in Explorer, click the address bar, type `cmd`, Enter.
- Mac: right-click the folder → *New Terminal at Folder* (or `cd` to it).

Then run:

```
npm install
npm start
```

`npm install` downloads the libraries (first time only, takes a minute).
`npm start` runs the bot + dashboard. Leave this window open — closing it stops the bot.
You should see:

```
[GeekBot] Website + dashboard running at http://localhost:3000 (port 3000)
[GeekBot] Bot logged in as GeekBot#1234
```

### Step 5 — Invite the bot to your server

Easiest: open your website (<http://localhost:3000>) and click **Add to
Server** — the invite link is built automatically from your `CLIENT_ID`
with a scoped permission set (send messages, manage roles/messages,
kick/ban/timeout, music voice, etc. — deliberately **not** Administrator,
so a compromised bot account can't take over a server). The dashboard's
server picker also has an **Invite bot** button.

**Important:** in Discord, go to Server Settings → Roles and drag the bot's role
**above** the roles it needs to manage (for role rewards, reaction roles, timeouts…).
Discord doesn't let a bot manage roles higher than its own.

### Step 6 — Open the dashboard

Go to <http://localhost:3000/dashboard>, click **Log in with Discord**, authorize, and pick
your server. (The root address <http://localhost:3000> is the public website.) Every feature has an on/off switch and settings. Click **Save** on a
section and it takes effect instantly.

**To rename the bot:** open any server you manage → **Bot identity** card at the top →
type the new name → **Save bot identity**. You can also change the avatar (image URL
or upload) and the status text there.
⚠️ Discord only allows about **2 username changes per hour**. If saving fails with a
rate-limit error, wait an hour and try again.

---

## Feature guide

| Feature | What it does | Dashboard section |
|---|---|---|
| Leveling | XP per message (with cooldown), level-up announcements, role rewards, ignored channels/roles, `/rank`, `/leaderboard`, XP reset | Leveling / XP |
| Welcome / Goodbye | Join/leave messages with `{user} {server} {membercount}` placeholders, optional welcome DM, auto-role on join | Welcome / Goodbye |
| AutoMod | Blocked words, invite-link blocking, link blocking, spam, excessive caps, mass mentions; delete / warn / timeout | AutoMod |
| Moderation | `/kick /ban /unban /timeout /warn /warnings /clearwarnings /clear /slowmode` + mod-log channel | Moderation |
| Tickets (in-server) | Panel button + `/ticket open/claim/close/panel`; private channels for opener + staff roles, per-member open limit, transcripts to a log channel and/or DM | Tickets (in-server) |
| Reaction roles | Post panels; react for a role, un-react to remove it | Reaction roles |
| Custom commands | `!trigger` → your response, with placeholders | Custom commands |
| Notifications | Twitch live, YouTube uploads, TikTok Live and Kick stream announcements | Stream & upload notifications |
| Giveaways | `/giveaway start/end/reroll`, 🎉 reaction entry, auto winner picking | Giveaways |
| Polls | `/poll` with button voting and live results | Polls |
| Starboard | Showcase messages that earn enough ⭐ reactions | Starboard |
| Birthdays | `/birthday set` + daily announcement | Birthdays |
| Logging | Deleted/edited messages, joins/leaves, role changes → log channel | Server logging |
| Utility | `/ping /userinfo /serverinfo /avatar /remind` | always on |
| Music | `/play /skip /stop /queue` (experimental, off by default) | Music |

### Slash commands

| Command | What it does | Who can use it |
|---|---|---|
| `/rank` | Your level and XP | Everyone |
| `/leaderboard` | Top 10 members by XP | Everyone |
| `/poll` | Start a button poll with live results | Everyone |
| `/giveaway start` / `end` / `reroll` | Run timed giveaways | Manage Server |
| `/birthday set` / `remove` | Save/remove your birthday | Everyone |
| `/remind` | Set a reminder | Everyone |
| `/custom` | List this server's custom commands | Everyone |
| `/kick` / `/ban` / `/unban` | Remove or ban members | Moderators |
| `/timeout` | Temporarily mute a member | Moderators |
| `/warn` / `/warnings` / `/clearwarnings` | Warning system | Moderators |
| `/clear` | Bulk-delete messages | Moderators |
| `/slowmode` | Slow down a busy channel | Moderators |
| `/ping` | Check the bot is alive | Everyone |
| `/userinfo` / `/serverinfo` / `/avatar` | Info lookups | Everyone |
| `/play` / `/skip` / `/stop` / `/queue` | Music (experimental, off by default) | Everyone |
| `/ticket open` | Open a private ticket channel | Everyone |
| `/ticket claim` / `/ticket close` | Claim / close the ticket you're in | Staff (close: opener or staff) |
| `/ticket panel` | Post/refresh the ticket panel | Manage Server |

Custom commands you create in the dashboard also work with a `!trigger` prefix.

### Configuration summary (`.env`)

Copy [`.env.example`](.env.example) to `.env` and fill in. Every variable is
explained in that file and in [SETUP.md](SETUP.md).

| Variable | Required? | What it's for |
|---|---|---|
| `DISCORD_TOKEN` | ✅ | Bot token from the Developer Portal |
| `CLIENT_ID` | ✅ | Application ID (invite link + dashboard login) |
| `CLIENT_SECRET` | ✅ | OAuth2 secret for dashboard login |
| `SESSION_SECRET` | ✅ | Long random string you make up |
| `PORT` | default `3000` | Website/dashboard port |
| `BASE_URL` | default `http://localhost:3000` | Public address; OAuth redirect must match |
| `BOT_OWNER_ID` | strongly recommended | Your Discord user ID — locks bot identity and the support-ticket inbox to you only (tickets are locked for everyone until this is set) |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | optional | Enables Twitch notifications |
| `SUPPORT_WEBHOOK_URL` | optional | Discord webhook ping on new support tickets |
| `TRUST_PROXY` | optional | Set when behind Caddy/nginx for correct IPs |

### In-server tickets setup

1. Dashboard → your server → **🎫 Tickets (in-server)** → turn it **on**.
2. Pick a **panel channel** (where members click to open a ticket), write the
   panel title/description/button label, and choose your **staff roles** —
   only the ticket opener, those roles, server admins, and the bot can see
   ticket channels.
3. Optional: pick a **category** for ticket channels, a **transcript/log
   channel** (make it staff-only), the channel-name format
   (`ticket-{number}` or `help-{username}`), max open tickets per member, and
   whether to DM the member a transcript on close.
4. Click **Save Tickets (in-server)**, then **Post / refresh ticket panel**
   (or run `/ticket panel` in Discord).
5. Members click the panel button or use `/ticket open`. Staff use the
   **Claim** / **Close ticket** buttons in the channel (or `/ticket claim`,
   `/ticket close`). Closing saves a `.txt` transcript to the log channel
   (if set), optionally DMs it to the opener, and deletes the channel.

The bot needs **Manage Channels** permission for tickets (already included in
the invite link). Discord allows 50 channels per category, so close old
tickets if a category fills up.

> Two kinds of tickets: **in-server tickets** (above) are per-server and read
> by your staff roles. **Website support tickets** (the form on the public
> website) are read **only by the bot owner** in `/admin/tickets`.

### Notifications setup

- **YouTube** — no keys needed. In the dashboard, add one channel per line as
  `UCxxxxxxxxxxxxxxxxxxxxxx | Channel Name`. The channel ID starts with `UC`
  (visible in the channel's URL on desktop, or YouTube Studio → Settings → Channel).
  New uploads are announced within a few minutes.
- **Twitch** — needs free API credentials: go to <https://dev.twitch.tv/console>,
  register an application (OAuth Redirect URL can be `http://localhost`), then put
  its Client ID/Secret in `.env` as `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET`
  and restart. Without them, Twitch notifications simply stay off.
- **TikTok Live** — add usernames (without the `@`) in the dashboard. When that
  account goes live, the bot posts one announcement with a link to
  `https://www.tiktok.com/@username/live`, and won't repeat it until they go
  offline and live again.
  ⚠️ **Unofficial / best-effort:** TikTok offers no public API for this, so GeekBot
  polls a public endpoint TikTok's website uses, every ~3 minutes. It may break or
  be blocked if TikTok changes things. If that happens it fails quietly (a warning
  in the terminal) and everything else keeps working. Detection can lag a few
  minutes after a stream starts.
- **Kick** — add usernames (as in `kick.com/username`) in the dashboard. When that
  channel goes live, the bot posts one announcement with a link to
  `https://kick.com/username`, and won't repeat it until they go offline and
  live again.
  ⚠️ **Unofficial / best-effort:** Kick's official API needs app approval/keys, so
  GeekBot polls the public channel endpoint Kick's website uses, every ~3 minutes.
  It may break or be blocked if Kick changes things. If that happens it fails
  quietly (a warning in the terminal) and everything else keeps working.
  Detection can lag a few minutes after a stream starts.

### Music (experimental)

Music is **off by default** — enable it per-server in the dashboard. It uses optional
packages installed with the bot and streams from YouTube. YouTube changes things
often, so music may stop working at times; when it does, `/play` will say so and
nothing else is affected. If `npm install` skipped the optional music packages on
your system, music commands will report that they're unavailable.

---

## Keeping the bot online (hosting)

The bot only works while the program is running. For the full go-public
walkthrough (VPS vs home server, domain, Caddy HTTPS, pm2, backups), see
**[SETUP.md](SETUP.md) Parts 3–4**.

- **Your PC:** fine for testing. It stops when you close the terminal or shut down.
- **A cheap VPS** (a small rented Linux server, ~$5/month): install Node, copy the
  project over, set `BASE_URL` to your domain/IP, and add the matching OAuth2
  redirect in the Developer Portal. Put it behind HTTPS (e.g. Caddy or nginx +
  Let's Encrypt) if mods will log in from the internet.
- **Process manager:** so it restarts on crashes/reboots, use
  [pm2](https://pm2.keymetrics.io/): `npm install -g pm2`, then
  `pm2 start src/index.js --name geekbot` and `pm2 save`.

Your data (settings, XP, warnings, ticket records…) lives in `data/geekbot.db` — back that file up
if you move servers.

---

## Troubleshooting

**"Bot login failed" / bot shows offline in the dashboard**
- Token wrong or reset since you copied it → Developer Portal → Bot → Reset Token,
  paste the new one into `.env`, restart.
- **Server Members** and **Message Content** intents not enabled (Step 2.4).

**Dashboard login fails / "Invalid OAuth2 redirect_uri"**
- The redirect in Developer Portal → OAuth2 must match `BASE_URL` + `/auth/callback`
  *exactly* (http vs https, port, no trailing slash). Default:
  `http://localhost:3000/auth/callback`.

**My server doesn't show up / "Invite bot"**
- You need Administrator or Manage Server permission in that server.
- Just invited the bot? Refresh the dashboard page.
- Bot offline? It can't see servers until it logs in — fix the token/intents first.

**Slash commands don't appear**
- They register per-server when the bot starts/joins. Restart the bot, then wait a
  minute and re-open Discord's command picker. Make sure the invite included the
  `applications.commands` scope (the link in Step 5 does).

**Role rewards / reaction roles / timeouts don't work**
- Drag the bot's role above the roles it manages (Server Settings → Roles), and
  make sure it has Manage Roles / Moderate Members permission.

**Username change fails**
- Discord rate-limits bot username changes to ~2 per hour. Wait and retry.

**Ticket panel / channels don't work**
- Tickets are off by default — enable **Tickets (in-server)** in the dashboard,
  save, then click **Post / refresh ticket panel**.
- The bot needs **Manage Channels** permission (included in the invite link;
  re-invite if it was unticked) and View/Send in the panel channel.
- Category full? Discord caps categories at 50 channels — close old tickets.

**Welcome messages don't post**
- Welcome is off by default — enable it and pick a channel in the dashboard.
- Server Members intent must be on (Step 2.4).

**Port 3000 already in use**
- Change `PORT` in `.env` (and `BASE_URL` + the OAuth2 redirect to match).

---

## Project layout

```
geekbot/
  .env.example      <- copy to .env and fill in
  src/
    index.js        <- starts everything
    config.js       <- reads .env
    defaults.js     <- default per-server settings
    db.js           <- SQLite storage (built into Node, no compiling)
    bot.js          <- Discord client + slash command registration
    commands.js     <- slash commands
    tickets.js      <- in-server ticket channels (panel, claim/close, transcripts)
    events.js       <- leveling, AutoMod, welcome, logging, starboard, reaction roles
    tasks.js        <- giveaways, reminders, birthdays, Twitch/YouTube/TikTok/Kick checks
    music.js        <- optional/experimental music
    dashboard.js    <- Express server: website, dashboard, OAuth login, APIs, tickets
  public/           <- website + dashboard + ticket inbox pages (HTML/CSS/JS, no build step)
  SETUP.md          <- full setup & go-live guide (text)
  INSTRUCTIONS.pdf  <- same guide as a polished PDF
  data/             <- created on first run; your database lives here
```

## Security notes

- Never share your `.env` file or bot token. If the token leaks, reset it in the
  Developer Portal immediately.
- Dashboard login uses Discord OAuth; only people with Administrator or
  Manage Server permission in a server can change that server's settings, and only
  `BOT_OWNER_ID` can change the bot's name/avatar. Support tickets are
  visible to `BOT_OWNER_ID` **only** — no roles, no other admins. **Set
  `BOT_OWNER_ID`** before going public — without it, ticket access is locked
  for everyone (including you) until it is set and GeekBot is restarted.
- The public support form is rate-limited (3 tickets/hour per connection)
  with a honeypot field; ticket text is stored as-is and escaped when shown
  in the inbox.
- If you expose the dashboard to the internet, use HTTPS (set `BASE_URL` to your
  https address) so login cookies stay secure.

---

## Contributing

Bug reports and feature ideas are welcome — open an issue. If you'd like to
send code, fork the repo, make your change, test it (`npm start` with a test
bot), and open a pull request describing what you changed and why. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

GeekBot is released under the [MIT License](LICENSE) — free to use, copy,
modify, and share. Just keep the copyright notice.

> GeekBot is an independent project and is not affiliated with Discord Inc.
> or MEE6. "Discord" is a trademark of Discord Inc.
