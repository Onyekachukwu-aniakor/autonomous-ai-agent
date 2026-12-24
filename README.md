# Autonomous Delivery Delay Agent

An AI agent that notices when a delivery is late, investigates why, opens a support ticket and updates the customer before they need to complain.

**Status:** phases 1 (rules) and 2 (setup) of 13 are done. The agent itself is not built yet.

**Built with:** React, Vite, Tailwind CSS, Express, MongoDB, LangGraph and Claude (LangGraph and Claude arrive in phase 7).

## Run it locally

You need Node.js 22.13 or newer and a MongoDB Atlas connection string.

1. Copy `server/.env.example` to `server/.env` and set `MONGODB_URI`.
2. Start the server:

   ```bash
   cd server
   npm install
   npm run dev
   ```

3. In a second terminal, start the client:

   ```bash
   cd client
   npm install
   npm run dev
   ```

4. Open http://localhost:5173. The page shows whether the server and database are connected.

## Documents

- [project-scope.md](project-scope.md): goal, architecture and phases
- [business-rules.md](business-rules.md): what counts as a delay, when staff approve, and what customers are told
