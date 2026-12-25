# AI Delivery Delay Agent

An AI agent that notices when a delivery is late, investigates why, opens a support ticket and updates the customer before they need to complain.

**Status:** phases 1 (rules), 2 (setup), 3 (models and sample data), 4 (security), 5 (core API), 6 (detection), 7 (AI agent), 8 (safe sending), 9 (tickets and customer email), 10 (dashboard) and 11 (testing) of 13 are done. Phase 12 (pilot) has started: real parcels can be tracked through 17TRACK, and admins can add orders from a spreadsheet. For now every email goes to one test address, so no real customer is contacted.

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

## Documents

- [project-scope.md](project-scope.md): goal, architecture and phases
- [business-rules.md](business-rules.md): what counts as a delay, when staff approve, and what customers are told
