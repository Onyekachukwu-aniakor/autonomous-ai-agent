# Autonomous Delivery Delay Agent

An AI agent that notices when a delivery is late, investigates why, opens a support ticket and updates the customer before they need to complain.

**Status:** phases 1 (rules), 2 (setup), 3 (models and sample data), 4 (security), 5 (core API), 6 (detection), 7 (AI agent) and 8 (safe sending) of 13 are done. Phase 9 (tickets and customer email) is built and waiting to be tested with a real Resend account. Until then emails are only saved, so no real customer is contacted.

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
4. Optional: add a staff login with `npm run create-user`. It asks for a name, email, role and password. You need it to open the tickets page.
5. Optional: try the detection. With the server running, `npm run check-now` opens a case for each late sample parcel and has Claude investigate it (about $0.02 to $0.04 per case), and `npm run simulate -- FAKE1001GB late` makes the fake carrier report a delay.
6. In a second terminal, start the client:

   ```bash
   cd client
   npm install
   npm run dev
   ```

7. Open http://localhost:5173 and log in to see the tickets. The Status page shows whether the server and database are connected.

To send real email, add the `RESEND_` settings described in `server/.env.example`, then run `npm run connect-resend` with the server's public address. Set `EMAIL_TEST_TO` first, so that test emails come only to you.

## Documents

- [project-scope.md](project-scope.md): goal, architecture and phases
- [business-rules.md](business-rules.md): what counts as a delay, when staff approve, and what customers are told
