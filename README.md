# AI Delivery Delay Agent

An AI agent that notices when a delivery is late, investigates why, opens a support ticket and updates the customer before they need to complain.

**Status:** phases 1 (rules), 2 (setup), 3 (models and sample data), 4 (security), 5 (core API), 6 (detection), 7 (AI agent), 8 (safe sending), 9 (tickets and customer email), 10 (dashboard) and 11 (testing) of 13 are done. Phase 12 (pilot) has started: real parcels can be tracked through 17TRACK, and admins can add parcels one at a time on the dashboard or many at once from a spreadsheet. On the live site, approved emails go to the address on the order.

**Built with:** React, Vite, Tailwind CSS, Express, MongoDB, LangGraph, Claude and Resend.

**Live test version:** https://delivery-delay-agent-client.vercel.app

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
