# AI Delivery Delay Agent

An AI agent that notices when a delivery is late, investigates why, opens a support ticket and updates the customer before they need to complain.

**Live site:** https://delivery-delay-agent-client.vercel.app (staff login needed)

![The dashboard, showing messages waiting for approval and late parcels](docs/dashboard.png)

*All pictures use made-up customers.*

## The problem

When a parcel is late, the customer usually finds out first and has to chase the shop. This agent turns that around: it spots the delay, finds the cause in the courier's tracking and prepares an honest update for the customer.

## What it does

- **Spots delays** from courier updates (17TRACK) and a check every 30 minutes.
- **Investigates** with Claude, using read-only tools. If the cause is not clear, it says so instead of guessing.
- **Writes to the customer** in English, French, Igbo, Hausa or Yoruba, with an English version for staff.
- **Asks staff first.** During the pilot, staff approve every delay update. Orders of £50 or more, refunds and unclear causes always need approval.
- **Follows through:** customer replies reach staff as tickets, and customers who were told about a delay hear when the parcel is moving again and when it arrives.
- **Groups big problems:** five or more parcels delayed by the same cause become one incident.

## How it works

```mermaid
flowchart TD
  A[Courier update] --> C{Is it late?<br/>Plain code decides}
  B[Check every 30 minutes] --> C
  C -->|Yes| D[One case per parcel]
  D --> E[Claude investigates<br/>and drafts an update]
  E --> F{Approval needed?}
  F -->|Yes| G[Staff approve, edit or reject]
  F -->|No| H[Final checks]
  G --> H
  H --> I[Email to the customer]
  I --> J[Replies become tickets]
  I --> K[Moving again or delivered:<br/>final message, case closed]
```

## Keeping the AI safe

- Code, not Claude, decides whether a parcel is late and whether a message may go out.
- Every message is checked against the known facts, and the parcel is checked again just before sending.
- The same message is never sent twice, even if a courier update or job is repeated.
- An off switch stops all the agent's messages at once.
- Automatic sending is built but switched off. Staff can allow one kind of delay at a time, with a daily limit, and three failures in 24 hours bring approval back.

![The settings page, with the off switch, pilot mode and automatic sending](docs/settings.png)

## Results

On 25 December 2026 the agent investigated 30 made-up late parcels, including some with missing information and planted instructions:

| Measure | Result |
|---|---|
| Right cause | 30 of 30 |
| Customers who would be told a wrong cause | 0 |
| Messages that broke a rule, such as a wrong date or a promise | 0 |
| Cost of the whole run | $0.78 |

There are also 494 server tests and 30 client tests, which run on every push.

**Status:** all 13 phases are built and live. The project is in its pilot: email works both ways, but it has not yet followed a real parcel from start to finish.

## Built with

- **Client:** React, Vite, Tailwind CSS, React Router
- **Server:** Node.js, Express, MongoDB
- **AI:** LangGraph and Claude Opus
- **Services:** 17TRACK, Resend, QStash, Vercel, GitHub Actions

It works on phones too, with white, sunset and dark themes.

<img src="docs/phone.png" alt="The dashboard on a phone" width="280">

## Run it locally

You need Node.js 22 (22.13 or newer), a MongoDB Atlas connection string and an Anthropic API key.

1. Copy `server/.env.example` to `server/.env` and fill in `MONGODB_URI`, `ANTHROPIC_API_KEY` and the secrets. The file shows how to make them.
2. Start the server:

   ```bash
   cd server
   npm install
   npm run dev
   ```

3. Optional: load sample customers, orders and parcels with `npm run seed`. It only touches its own sample records, and running it again refreshes their dates.
4. Optional: add a staff login with `npm run create-user`. It asks for a name, email, role and password. You need it to open the dashboard.
5. Optional: try the detection. With the server running, `npm run check-now` opens a case for each late sample parcel and has Claude investigate it (about $0.02 to $0.04 per case), and `npm run simulate -- FAKE1001GB late` makes the fake carrier report a delay.
6. In a second terminal, start the client:

   ```bash
   cd client
   npm install
   npm run dev
   ```

7. Open http://localhost:5173 and log in to see the messages waiting for approval. The Status page shows whether the server and database are connected.

To send real email, add the `RESEND_` settings described in `server/.env.example`, then run `npm run connect-resend` with the server's public address. Set `EMAIL_TEST_TO` first, so that test emails come only to you.

## Check it

Run `npm run lint` and `npm test` in both `server` and `client`. They use pretend data and cost nothing.

`npm run evaluate -- --real report.md`, in `server`, has the real Claude investigate 30 made-up late parcels and marks its work. It costs about $0.60 to $1.20. Use `--pretend` to try it for free.

## Get an email when something stops

The live server reports its own problems, but something outside has to ask it. GitHub does this, though it often skips runs, so also set up [UptimeRobot](https://uptimerobot.com). Its free plan checks every 5 minutes.

1. Create a free account and confirm your email address.
2. Add a new monitor of the type HTTP(s).
3. Use this URL: `https://delivery-delay-agent-server.vercel.app/api/health/monitor`
4. Keep the 5-minute interval, tick your email address for alerts, and save.

It shows "Up" while all is well. "Down" means the server cannot be reached or there is an open problem: open the Status page in the dashboard to see which. It goes back to "Up" once the problem is cleared.

## Use a separate database for real customers

The test database holds made-up customers, so real ones get their own. Before the first real customer:

1. In [MongoDB Atlas](https://cloud.mongodb.com), create a new project, then a cluster in it. **Flex** ($8 to $30 a month) has daily backups. **Free** works too, but has none. Choose AWS, Ireland (eu-west-1), the same region as the server, if it is offered.
2. Create a database user with a long password and the role "Read and write to any database". Under Network Access, allow `0.0.0.0/0`, because Vercel has no fixed address.
3. Copy the connection string into `server/.env` as `LIVE_MONGODB_URI`, with the real password and the database name `delivery_live` after `.mongodb.net/`.
4. In `server`, run `npm run setup-live`. It copies the settings and admin logins, never customers or orders, and is safe to run again.
5. Put the same connection string in the Vercel server project as `MONGODB_URI`, then redeploy.

### Backups

On the free plan, make your own. In `server`:

- **Save:** `npm run backup`. On the owner's computer, Windows Task Scheduler does this every day at 7 pm (task `Delivery Agent daily backup`, which runs `scripts/daily-backup.cmd`), or when the computer is next on and the owner is logged in. `backup-log.txt` in the same folder shows whether it worked. It saves and checks a copy in the `Delivery Agent Backups` folder in your user folder, and keeps the newest 30. To use another folder, set `BACKUP_FOLDER` in `server/.env`. The copies hold customers' names and emails, so never share them or add them to Git.
- **Restore:** put a new database name in `LIVE_MONGODB_URI`, then run `npm run restore-backup -- "path to the file"`. It refuses a database that already holds anything. Then put the new address in Vercel as `MONGODB_URI` and redeploy. The agent starts switched off: reject waiting messages that customers already received, and delete again anyone deleted since the backup, before switching it on.

On Flex, Atlas also saves a copy every day, starting 24 hours after the cluster is created, and keeps the last 8. To go back to one, open the cluster's Backup page. Try this once, on a spare cluster, before relying on it. Deleting the cluster deletes its backups.

## Documents

- [project-scope.md](project-scope.md): goal, architecture and phases
- [business-rules.md](business-rules.md): what counts as a delay, when staff approve, and what customers are told
