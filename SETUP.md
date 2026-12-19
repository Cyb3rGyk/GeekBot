# 🚀 GeekBot — Full Setup & Go-Live Guide

This guide takes you from zero to a **fully working, public GeekBot**:
the Discord bot (leveling, automod, moderation, in-server support tickets,
reaction roles, custom commands, notifications, giveaways, polls, starboard,
birthdays, logging, music), the public website (showcase + live stats +
"Add to Server" + support form), and the admin dashboard — all running from
one program
with one command: `npm start`.

A polished PDF version of these instructions is in `INSTRUCTIONS.pdf` (same folder).

Follow the parts in order:

- **Part 1** — Create the bot in Discord's Developer Portal
- **Part 2** — Configure and run it on your own computer (test everything)
- **Part 3** — Put it on the internet so anyone can use it (domain + HTTPS)
- **Part 4** — Keep it running 24/7, updates, and backups
- **Part 5** — Troubleshooting

> **How it fits together:** one Node.js program serves everything on one port.
> `/` is the public website, `/dashboard` is the admin dashboard,
> `/admin/tickets` is your website support-ticket inbox (bot owner only).
> In-server tickets are separate: private Discord channels your staff roles
> handle. You only ever run one thing.

---

## Part 1 — Create your Discord application (10 minutes)

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications)
   and log in with your Discord account.
2. Click **New Application**, name it `GeekBot` (you can rename the bot later
   in the dashboard), agree to the terms, and click **Create**.
3. On the **General Information** page, copy the **Application ID**.
   This is your `CLIENT_ID`. (Application ID and Client ID are the same number.)
   - Optional: upload an **App Icon** and write a description — this is what
     people see on the "Add to Server" screen.
4. Click **Bot** in the left menu:
   - Click **Reset Token**, confirm, and copy the token. This is your
     `DISCORD_TOKEN`. ⚠️ **Never share it.** Anyone with the token controls
     your bot. If it ever leaks, reset it here immediately.
   - Scroll to **Privileged Gateway Intents** and turn **ON**:
     - ✅ **Server Members Intent** (welcome messages, leveling, member counts)
     - ✅ **Message Content Intent** (AutoMod, custom commands, XP)
   - Click **Save Changes**.
   - Leave **Public Bot** ON if you want anyone to be able to add your bot
     from the website. Turn it OFF if it's only for your own servers.
5. Click **OAuth2** in the left menu:
   - Copy the **Client Secret** (click **Reset Secret** first if it's hidden).
     This is your `CLIENT_SECRET` — used for dashboard login. Also secret.
   - Under **Redirects**, click **Add Redirect** and enter exactly:

     ```
     http://localhost:3000/auth/callback
     ```

   - Click **Save Changes**. (When you go public in Part 3, you'll add your
     real domain here too.)

That's everything Discord needs. Keep the Application ID, token, and client
secret handy for Part 2.

---

## Part 2 — Run it on your computer and test everything

### 2.1 Install Node.js

Download the **LTS** version (**22 or newer** — GeekBot needs it) from
<https://nodejs.org> and install with the defaults.

Check it worked — open a terminal (Command Prompt / PowerShell on Windows,
Terminal on Mac/Linux) and type:

```
node -v
```

You should see something like `v22.x.x` or higher.

### 2.2 Get the project ready

1. Unzip GeekBot somewhere, e.g. `Documents/geekbot`.
2. In the project folder, copy `.env.example` to a new file named exactly `.env`:
   - **Windows:** right-click `.env.example` → Copy → Paste → rename the copy
     to `.env`. (If Windows hides file extensions, turn on
     *View → File name extensions* in Explorer first, or the file will
     secretly be named `.env.txt` and nothing will work.)
   - **Mac/Linux:** `cp .env.example .env`

### 2.3 Fill in `.env`

Open `.env` in Notepad / TextEdit / VS Code. Every variable explained:

| Variable | Required? | What to put |
|---|---|---|
| `DISCORD_TOKEN` | ✅ Yes | Bot token from Part 1, step 4 |
| `CLIENT_ID` | ✅ Yes | Application ID from Part 1, step 3 (numbers only) |
| `CLIENT_SECRET` | ✅ Yes | Client Secret from Part 1, step 5 |
| `SESSION_SECRET` | ✅ Yes | A long random string you make up (40+ characters, mash the keyboard). Signs dashboard login cookies — never share it. |
| `PORT` | Default fine | Port the website/dashboard listen on. Default `3000`. |
| `BASE_URL` | Default fine locally | Public web address, **no trailing slash**. On your PC: `http://localhost:3000`. In production: `https://bot.yourdomain.com` (Part 3). Must match the OAuth2 redirect you added in Part 1 (`BASE_URL` + `/auth/callback`). |
| `BOT_OWNER_ID` | ⭐ Strongly recommended | **Your** Discord user ID. Only you can then rename the bot; support tickets are visible to you only (locked for everyone until this is set). Get it: Discord → Settings → Advanced → turn on **Developer Mode**, then right-click your name anywhere → **Copy User ID**. |
| `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` | Optional | Only for Twitch live alerts. Free at <https://dev.twitch.tv/console> (register an application; OAuth Redirect URL can be `http://localhost`). YouTube, TikTok and Kick alerts need no keys. |
| `SUPPORT_WEBHOOK_URL` | Optional | A Discord webhook URL that gets pinged when someone submits a support ticket on the website. Create one: your server → Server Settings → Integrations → Webhooks → New Webhook → Copy Webhook URL. |
| `TRUST_PROXY` | Production only | Set to `1` **only** when running behind Caddy/nginx (Part 3), so the support form's spam limit sees visitors' real IPs. Leave blank locally. |

Example `.env` for local testing (with fake values):

```
DISCORD_TOKEN=<redacted>
CLIENT_ID=123456789012345678
CLIENT_SECRET=<redacted>
SESSION_SECRET=<redacted>
PORT=3000
BASE_URL=http://localhost:3000
BOT_OWNER_ID=234567890123456789
TWITCH_CLIENT_ID=
TWITCH_CLIENT_SECRET=
SUPPORT_WEBHOOK_URL=
TRUST_PROXY=
```

### 2.4 Install and start

Open a terminal **in the project folder**:

- **Windows:** open the folder in Explorer, click the address bar, type `cmd`, press Enter.
- **Mac:** right-click the folder → *New Terminal at Folder* (or `cd` to it).
- **Linux:** `cd ~/geekbot` (or wherever you put it).

Then run:

```
npm install
npm start
```

- `npm install` downloads the libraries (first time only, about a minute).
- `npm start` runs the bot + website + dashboard together. **Leave this
  window open** — closing it stops everything. Press `Ctrl+C` to stop.

You should see:

```
[GeekBot] Website + dashboard running at http://localhost:3000 (port 3000)
[GeekBot]   Website:   http://localhost:3000/
[GeekBot]   Dashboard: http://localhost:3000/dashboard
[GeekBot] Bot logged in as GeekBot#1234 — in 0 server(s).
```

### 2.5 Test checklist (do all of these)

1. **Website:** open <http://localhost:3000> — you should see the showcase
   page with the bot's name/avatar and live stats (servers/users will be 0
   until the bot joins a server).
2. **Add to Server:** click the button, pick your server, authorize.
   - The invite asks for a **scoped permission set** (send messages, manage
     roles/messages, kick/ban/timeout, connect/speak for music, etc.) —
     **not** Administrator. That's deliberate: if the bot account were ever
     compromised, the damage is limited. Server owners can untick permissions
     on the invite screen, but the matching features then won't work.
   - After inviting, in Discord go to **Server Settings → Roles** and drag
     the bot's role **above** the roles it should manage. Discord never lets
     a bot manage roles higher than its own — this is the #1 cause of
     "reaction roles don't work."
3. **Stats:** refresh the website — Servers should now say 1 and Users your
   member count. (The page also refreshes stats by itself every minute.)
4. **Dashboard:** go to <http://localhost:3000/dashboard>, click
   **Log in with Discord**, authorize, pick your server, turn a feature on
   (try Welcome or Leveling), click **Save**, and test it in Discord.
5. **Rename the bot (optional):** dashboard → your server → **Bot identity**
   card → new name/avatar/status → Save. ⚠️ Discord allows only about
   **2 username changes per hour**.
6. **Support ticket:** on the website, scroll to **Support**, submit a test
   ticket. You should get a confirmation with a ticket number. Then open
   <http://localhost:3000/admin/tickets> (logged in as the bot owner) and
   confirm it arrived; mark it closed. Only you (the `BOT_OWNER_ID`
   account) can see tickets — the dashboard's **Support Tickets** card shows
   the open count and links to the inbox.
7. **In-server tickets:** dashboard → your server → **🎫 Tickets
   (in-server)** → turn on, pick a panel channel + your staff roles, **Save**,
   then **Post / refresh ticket panel**. Click the panel button as a test —
   a private `ticket-1` channel should appear that only you and staff roles
   can see. Try **Claim**, then **Close ticket**. (The bot needs **Manage
   Channels**, already in the invite permissions.)
8. **Commands:** in your server, type `/` and try `/ping`, `/rank`, `/poll`,
   `/ticket open`.
9. **Stream alerts (optional):** dashboard → your server → **🔔 Stream &
   upload notifications** → turn on, pick the announcement channel, and add
   the Twitch / YouTube / TikTok / Kick names you want to watch. TikTok and
   Kick alerts are best-effort and can lag a few minutes.

If all nine work, you're fully working locally. 🎉

---

### 2.6 Set up in-server tickets (like MEE6)

Two kinds of tickets — don't mix them up:

- **Website support tickets** (the form on your public website) → read
  **only by you**, the bot owner, at `/admin/tickets`.
- **In-server tickets** (this section) → private Discord channels in each
  server, read by that server's **staff roles** you choose.

To set up in-server tickets for a server:

1. Dashboard → pick the server → **🎫 Tickets (in-server)** → switch it **on**.
2. **Panel channel:** where the "Open a ticket" message will live
   (e.g. `#support`). Edit the panel title/description/button label if you like.
3. **Staff roles:** tick every role that should see and handle tickets
   (e.g. Mod, Admin, Support Team). Server admins can always see tickets.
4. Optional but recommended:
   - **Ticket category:** a Discord category to create ticket channels under
     (keeps the channel list tidy; Discord caps a category at 50 channels).
   - **Transcript / log channel:** a staff-only channel where a summary +
     `.txt` transcript is posted every time a ticket closes.
   - **Channel name format:** `ticket-{number}` or `help-{username}`.
   - **Max open tickets per member:** stops one person opening 20 tickets.
   - **DM on close:** sends the member their transcript by DM.
5. Click **Save Tickets (in-server)**, then **Post / refresh ticket panel**
   (or run `/ticket panel` in Discord).
6. Members click the panel button or use `/ticket open`. A private channel
   appears that only they, your staff roles, admins, and the bot can see.
7. Staff click **Claim** to take ownership, chat with the member, then
   **Close ticket** (or `/ticket close`). The transcript is saved, the member
   is DM'd (if enabled), and the channel is deleted a few seconds later.

The bot needs the **Manage Channels** permission to create/delete ticket
channels — it's already in the invite link's permission set. If someone
unticked it on the invite screen, re-invite the bot or grant it in
Server Settings → Roles.

---

## Part 3 — Put it on the internet (go public)

Locally, only you can see the website. To let anyone visit the site, add the
bot, and use the dashboard, GeekBot needs to run on a machine that's always
on, reachable at a public address, over **HTTPS**.

**Why HTTPS is required:** Discord OAuth login (dashboard) needs a secure
redirect in production, login cookies should only travel encrypted, and
browsers warn visitors away from plain-HTTP sites. The good news: with
Caddy (below), HTTPS certificates are automatic and free.

Pick **one** of these two hosting options:

### Option A — A VPS (recommended, ~$5/month)

A VPS is a small rented Linux server that's always on. Any provider works
(Hetzner, DigitalOcean, Vultr, Linode…). The smallest plan (1 CPU / 1–2 GB
RAM) is plenty.

1. Create the VPS with **Ubuntu 24.04** (or similar) and log in via SSH
   (the provider gives you the address and password/key).
2. Install Node.js 22+:
   ```
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt-get install -y nodejs
   node -v
   ```
3. Copy the GeekBot folder to the server. Easiest options:
   - From your PC: `scp -r geekbot user@YOUR_SERVER_IP:~/` (Mac/Linux/Windows
     PowerShell all have `scp`), or
   - Upload the zip and unzip it on the server: `unzip geekbot.zip`
   - ⚠️ Don't copy your local `node_modules` or `data` folder unless you
     *want* to bring your settings/XP with you (copying `data/geekbot.db`
     does exactly that — see Backups in Part 4).
4. On the server: `cd ~/geekbot && npm install`
5. Create/edit `.env` on the server (`nano .env`) — same values as local,
   except `BASE_URL` and `TRUST_PROXY` change in step 7 below.

### Option B — Your own PC / home server (free, more fiddly)

Works if the computer stays on 24/7 and your internet provider allows it:

1. Give the computer a fixed local IP (router DHCP reservation), and set up
   **port forwarding** in your router: forward port **80** and **443** to
   that computer (Caddy needs both for HTTPS certificates).
2. Your home IP address probably changes occasionally, so use a **dynamic
   DNS** service (e.g. DuckDNS, No-IP — both have free tiers) to get a
   hostname that always points at your house, and run their updater.
3. ⚠️ Some ISPs block incoming ports or put you behind CGNAT, in which case
   this simply won't work — a VPS (Option A) avoids all of it.

### 3.1 Point a domain at it

You need a domain or subdomain, e.g. `bot.yourdomain.com`:

1. Buy a domain from any registrar (~$10/year), or use a free dynamic-DNS
   hostname from Option B.
2. In the registrar's DNS settings, add an **A record**:
   - Name/Host: `bot` (or `@` for the bare domain)
   - Value: your server's public IP address
   - TTL: default / 300
3. Wait a few minutes for DNS to spread. Check with `ping bot.yourdomain.com`
   — it should resolve to your server's IP.

### 3.2 HTTPS with Caddy (automatic certificates)

[Caddy](https://caddyserver.com) is a web server that gets free Let's
Encrypt HTTPS certificates automatically and forwards traffic to GeekBot.
This is the easiest production setup.

1. Install Caddy on the server — follow the official instructions for your
   OS at <https://caddyserver.com/docs/install> (Ubuntu/Debian has a package).
2. Create a file named `Caddyfile` (e.g. `/etc/caddy/Caddyfile`):

   ```
   bot.yourdomain.com {
       reverse_proxy localhost:3000
   }
   ```

   That's the whole config. Caddy will obtain and renew the HTTPS
   certificate by itself.
3. Start/reload Caddy:
   - Linux package install: `sudo systemctl reload caddy`
   - Manual run: `caddy run --config /etc/caddy/Caddyfile`
4. Make sure the firewall allows web traffic:
   ```
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw allow OpenSSH
   sudo ufw enable
   ```
   (On a VPS, also check the provider's own firewall/security-group page.)
   Port 3000 itself should **not** be opened to the internet — Caddy is the
   only public door.

> **Prefer nginx?** It works too: a `server` block with
> `proxy_pass http://localhost:3000;` plus Certbot for certificates.
> Caddy is recommended here purely because HTTPS is zero-config.

### 3.3 Update GeekBot + Discord for your public address

1. In `.env` on the server, set:
   ```
   BASE_URL=https://bot.yourdomain.com
   TRUST_PROXY=1
   PORT=3000
   ```
2. In the [Discord Developer Portal](https://discord.com/developers/applications)
   → your app → **OAuth2 → Redirects**, **add**:
   ```
   https://bot.yourdomain.com/auth/callback
   ```
   (Keep the localhost one too if you still test locally — multiple
   redirects are allowed. Each must match exactly: https, no trailing slash.)
3. Restart GeekBot (`Ctrl+C`, then `npm start`, or see pm2 in Part 4).
4. Test from your phone (not on your home Wi-Fi, to prove it's really public):
   - `https://bot.yourdomain.com` — website with stats ✅
   - **Add to Server** button works ✅
   - `https://bot.yourdomain.com/dashboard` — login works, no redirect error ✅
   - Submit a support ticket; check `/admin/tickets` ✅

🎉 You're live. Share your website link anywhere — people can add the bot
and manage their servers without you doing anything.

---

## Part 4 — Keep it running, update it, back it up

### Keep it running 24/7 with pm2

If GeekBot crashes or the server reboots, you want it to come back by itself.
[pm2](https://pm2.keymetrics.io) does that:

```
npm install -g pm2
cd ~/geekbot
pm2 start src/index.js --name geekbot
pm2 save
pm2 startup
```

`pm2 startup` prints one command — copy/paste and run it, so pm2 (and
GeekBot) start automatically after a reboot.

Handy pm2 commands:

| Command | What it does |
|---|---|
| `pm2 status` | Is GeekBot running? |
| `pm2 logs geekbot` | See the console output / errors |
| `pm2 restart geekbot` | Restart after changing `.env` |
| `pm2 stop geekbot` | Stop it |

**systemd alternative (Linux):** create `/etc/systemd/system/geekbot.service`:

```
[Unit]
Description=GeekBot Discord bot + website + dashboard
After=network.target

[Service]
WorkingDirectory=/home/youruser/geekbot
ExecStart=/usr/bin/node src/index.js
Restart=always
User=youruser

[Install]
WantedBy=multi-user.target
```

Then: `sudo systemctl daemon-reload && sudo systemctl enable --now geekbot`
(adjust the paths/user; check node's path with `which node`).

### Updating GeekBot later

1. Back up first (below).
2. Replace the project files with the new version — **keep your `.env` and
   your `data` folder**.
3. `npm install` (in case libraries changed).
4. `pm2 restart geekbot` (or stop/start however you run it).

### Backups

Everything GeekBot remembers — server settings, XP/levels, warnings, custom
commands, reaction panels, birthdays, **support tickets** — lives in one file:

```
data/geekbot.db
```

Copy that file somewhere safe now and then (and always before updating or
moving servers). To move to a new machine: install GeekBot there, copy your
`.env` and `data/geekbot.db` over, `npm install`, start. Done.

### Security checklist before sharing your link

- [ ] `BOT_OWNER_ID` is set to **your** Discord user ID (protects bot
      renaming; the ticket inbox is visible to that account only, and is
      locked for everyone until this is set).
- [ ] `SESSION_SECRET` is long and random, not the example value.
- [ ] `.env` is never shared, posted, or committed to GitHub.
- [ ] The site is on **HTTPS** (`BASE_URL` starts with `https://`).
- [ ] Only ports 80/443 (+ SSH) are open; port 3000 is not public.
- [ ] You know where the token reset button is (Developer Portal → Bot)
      in case it ever leaks.

---

## Part 5 — Troubleshooting

**"Bot login failed" / website stats show Offline / 0 servers**
- Token wrong or reset since you copied it → Developer Portal → Bot →
  Reset Token, paste the new one into `.env`, restart.
- **Server Members** and **Message Content** intents not enabled
  (Part 1, step 4) — the bot may refuse to log in without them.
- Stats showing 0 right after inviting? Give it a minute, or refresh —
  the page re-checks every 60 seconds.

**Dashboard login fails / "Invalid OAuth2 redirect_uri"**
- The redirect in Developer Portal → OAuth2 must match `BASE_URL` +
  `/auth/callback` **exactly** (http vs https, port, no trailing slash).
  Local: `http://localhost:3000/auth/callback`.
  Public: `https://bot.yourdomain.com/auth/callback`.
- Changed `BASE_URL`? Restart GeekBot after editing `.env`.

**Dashboard login loop (logs in, bounces back to login)**
- `BASE_URL` doesn't match the address in your browser (e.g. you visit the
  IP but `BASE_URL` is the domain), or you're mixing http/https.
- Behind Caddy/nginx, make sure `TRUST_PROXY=1` and `BASE_URL` is the
  public `https://` address.

**"Add to Server" button is greyed out / says setup needed**
- `CLIENT_ID` in `.env` is missing or still the placeholder text. It must
  be the numeric Application ID. Restart after fixing.

**My server doesn't show in the dashboard / "Invite bot"**
- You need **Administrator** or **Manage Server** permission in that server.
- Just invited the bot? Refresh the page.
- Bot offline? It can't see servers until it logs in — fix token/intents first.

**Slash commands don't appear in Discord**
- They register per-server when the bot starts/joins. Restart the bot, wait
  a minute, reopen Discord's command picker. Make sure the invite included
  the `applications.commands` scope (the website button does).

**Reaction roles / role rewards / timeouts don't work**
- Drag the bot's role **above** the roles it manages
  (Server Settings → Roles), and check it has Manage Roles / Moderate
  Members permission in that channel/server.

**Welcome messages don't post**
- Welcome is off by default — enable it and pick a channel in the dashboard.
- Server Members intent must be on (Part 1, step 4).

**Renaming the bot fails**
- Discord rate-limits bot username changes to ~2 per hour. Wait and retry.
- Only `BOT_OWNER_ID` can rename — log in with that Discord account.

**Support tickets: can't see the inbox**
- `/admin/tickets` is for the bot owner **only**. Log in with the Discord
  account whose ID is in `BOT_OWNER_ID`. If `BOT_OWNER_ID` is blank, ticket
  access is locked for everyone — set it to your Discord user ID (Part 2.3)
  and restart GeekBot.
- Not getting webhook pings? Check `SUPPORT_WEBHOOK_URL` is the full
  webhook URL and the webhook still exists in your server's Integrations.

**In-server ticket panel / channels don't work**
- Tickets are off by default: dashboard → **🎫 Tickets (in-server)** → on,
  pick a panel channel + staff roles, **Save**, then **Post / refresh ticket
  panel**.
- Bot needs **Manage Channels** (in the invite permissions) and View/Send
  Messages in the panel channel.
- "Category is full": Discord allows 50 channels per category — close old
  tickets.
- Member can't open another: they've hit **Max open tickets per member** —
  they must close/use their existing ticket first.
- Staff can't see ticket channels: check their role is ticked under
  **Staff roles** and saved. (Role changes apply to new tickets; existing
  channels keep the permissions they were created with.)

**Support form says "too many tickets"**
- Spam protection: max 3 tickets per connection per hour. Wait an hour.
  Behind a proxy without `TRUST_PROXY=1`, all visitors look like one
  connection — set it (Part 3.3).

**TikTok Live alerts don't fire**
- TikTok has no official API for this; GeekBot checks a public endpoint
  every ~3 minutes, so alerts can lag. Double-check the username (no `@`)
  and that notifications are enabled with a channel picked in the dashboard.
  If TikTok changes things, alerts may stop until GeekBot is updated —
  everything else keeps working.

**Kick alerts don't fire**
- Kick's official API needs app approval/keys; GeekBot checks a public
  endpoint every ~3 minutes, so alerts can lag. Double-check the username
  (exactly as in `kick.com/username`) and that notifications are enabled
  with a channel picked in the dashboard. If Kick changes things, alerts
  may stop until GeekBot is updated — everything else keeps working.

**Twitch alerts don't fire**
- Twitch needs `TWITCH_CLIENT_ID` / `TWITCH_CLIENT_SECRET` in `.env`
  (Part 2.3) and a restart. Without them, Twitch alerts silently stay off.

**Music doesn't play**
- Music is experimental and off by default — enable it per-server in the
  dashboard. YouTube sometimes blocks streaming; when it does, `/play`
  says so and nothing else is affected.

**"Port 3000 already in use"**
- Something else is using the port (maybe GeekBot is already running).
  Stop the other process, or change `PORT` in `.env` — and update
  `BASE_URL`, the OAuth2 redirect, and your Caddyfile to match.

**Website loads locally but not from the internet**
- DNS A record not set/propagated yet (`ping bot.yourdomain.com`).
- Firewall: ports 80/443 must be open on the server **and** in the VPS
  provider's firewall panel (or forwarded on your home router).
- Caddy not running, or the domain in the Caddyfile doesn't match DNS.
  Check `pm2 logs geekbot` and Caddy's logs (`journalctl -u caddy`).

---

## Quick reference

| Thing | Address |
|---|---|
| Public website | `BASE_URL/` |
| Admin dashboard | `BASE_URL/dashboard` |
| Website support ticket inbox (bot owner only) | `BASE_URL/admin/tickets` |
| In-server tickets | Dashboard → server → 🎫 Tickets (in-server); `/ticket open` in Discord |
| Setup steps for server owners | `BASE_URL/#setup` |
| Support form | `BASE_URL/#support` |
| Live stats JSON | `BASE_URL/api/stats` |
| Database (back this up) | `data/geekbot.db` |
| Config | `.env` |

Happy botting! 🤖
