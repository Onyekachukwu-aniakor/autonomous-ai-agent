# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

Phases 1 (rules), 2 (setup), 3 (models, sample data, fake carrier and Zendesk), 4 (security), 5 (core API, first deployment), 6 (detection) and 7 (AI agent) are done. The server has `/api/health`, `/api/auth` (login, logout, me), and staff routes for cases, approvals, incidents, settings, orders and users. Approval decisions are recorded, and a rejection hands the case to staff; phase 8 makes them resume the agent. The carrier webhook and the `check-shipments` job detect late parcels and open or close cases. The Zendesk webhook checks signatures, then answers 501 until phase 9. The `investigate-case` job then finds the cause and saves a draft message on the case, which waits at stage `investigated` for phase 8. Nothing is sent to customers yet. The client has one status page and no login page yet (phase 10). Empty folders hold a `.gitkeep` until their phase; the approval policy, send gate and outbox described below are planned, not built.

- [project-scope.md](project-scope.md) is the source of truth for scope, phases and open decisions.
- [business-rules.md](business-rules.md) is the source of truth for delay, approval, contact and message rules.

Read both before starting a phase.

## Commands

`client/` and `server/` are separate npm projects with their own lockfiles. There is no root `package.json`; run commands inside each folder.

| Task | `server/` | `client/` |
|---|---|---|
| Run locally | `npm run dev` (port 5050) | `npm run dev` (port 5173) |
| Lint | `npm run lint` | `npm run lint` |
| Test | `npm test` | none yet |
| Build | not needed | `npm run build` |
| Load sample data | `npm run seed` (writes to the database in `.env`) | - |
| Run the parcel check now | `npm run check-now` (uses the server in `SERVER_URL`) | - |
| Act as the carrier | `npm run simulate -- FAKE1001GB late` (or `delivered`, `cancelled`) | - |
| Set the 30-minute schedule | `npm run schedule -- https://delivery-delay-agent-server.vercel.app` | - |
| Add a staff login | `npm run create-user` (interactive; needs a real terminal) | - |

- One test file: `npx vitest run tests/server.test.js`
- One test by name: `npx vitest run -t "returns 503"`
- If every file fails with "Vitest failed to find the runner", the terminal opened the folder as `c:\`. Change to the same path with a capital `C:\`.

The server will not start unless every setting in `config/env.js` is valid; `.env.example` lists them. Tests override them in `vitest.config.js` so they never reach the real database or use real secrets; add new settings there too. Tests that need MongoDB call `useDatabase()` from `tests/helpers/`, which uses a temporary in-memory server. Its version is pinned in `package.json` to a copy cached outside OneDrive. Port 5000 is taken by Windows on this machine, which is why the server uses 5050. The Vite proxy must match.

## Deployment

Two Vercel projects build from this repo, and **every push to `main` deploys both to production** once the GitHub Actions checks in `.github/workflows/checks.yml` pass. Vercel matches them by job name (`Server checks`, `Client checks`), so renaming a job blocks deployments until the Vercel checks are changed too:

- `delivery-delay-agent-server` (root `server/`): https://delivery-delay-agent-server.vercel.app
- `delivery-delay-agent-client` (root `client/`): https://delivery-delay-agent-client.vercel.app

Add any new required setting from `config/env.js` to the server project before pushing, or the live server will not start. Vercel has its own secrets, different from `server/.env`, but both use the same Atlas database. Settings exist for Production only, so preview deployments of the server fail. In Git Bash, set `MSYS_NO_PATHCONV=1` before `vercel api /...`.

## What this is

An agent that detects delayed deliveries, investigates the cause, opens a Zendesk ticket and updates the customer before they complain. React/Vite client (Tailwind CSS v4, React Router v7, Axios), Express MVC server, MongoDB/Mongoose, LangGraph with Claude, deployed on Vercel. JavaScript, not TypeScript.

## Architecture

Flow: carrier webhook or QStash schedule → delay rules in code → one `DelayCase` per shipment → QStash job → LangGraph run → Zendesk ticket → approval policy → send gate → outbox → public reply on the ticket.

- **`server/controllers/` is an umbrella folder by the user's choice.** It contains `handlers/`, `services/`, `policies/`, `integrations/` and `agent/`. Do not move these to the top level of `server/`. `routes/` and `middleware/` stay separate from it.
- **Only `handlers/` touches `req`/`res`.** Handlers call the other subfolders, never the reverse, because QStash jobs and the agent reuse the same logic.
- **Code decides, Claude investigates and drafts.** Delay detection, approval, recipient choice and the send gate are deterministic code. Agent investigation tools are read-only.
- **Every customer message passes through the send gate and outbox**, including holding messages, backup templates and follow-ups. Nothing else may post a public Zendesk reply.
- **Zendesk owns tickets and conversations; MongoDB owns everything else.** There is no `Ticket` model: `DelayCase` stores the Zendesk ticket ID. Zendesk sends the customer emails, so there is no separate email service.
- **Carrier and Zendesk integrations have fake versions** for local development and tests. Zendesk stays fake until phase 9.

## Detection

- **`checkShipment()` in `delay.service.js` is the only way cases open or close automatically.** The webhook and the schedule both call it. It can run at any time, repeatedly or at once, so keep it that way.
- **A webhook is only a prompt to look.** The check fetches current tracking from the carrier, so late or out-of-order webhooks do no harm.
- **`causeRules.js` is a wording-based first guess** used for incident grouping. The agent confirms it. Only weather, backlog and customs can form an incident.
- **A told customer's case stays open** when the parcel is delivered or back on time, until phase 9 sends the final message.
- **Locally, `publishJob()` calls the server itself**, because QStash cannot reach localhost. Nothing is retried and there is no schedule locally.

## The agent

Graph (`controllers/agent/graph.js`): `load_case` → `investigate` ↔ `use_tools` → `write_draft` (two tries) → `save`, with `cause_from_rules` and `backup_template` for when Claude cannot be used.

- **`queueInvestigations()` starts runs and `investigateCase()` does one.** Both are safe to repeat. The 30-minute check queues every case still waiting, so a lost job recovers by itself.
- **`factsKey` on the case identifies what a run is based on** (ETA version, delay reason, problem event). If it changes, a result in progress is dropped and an investigated case goes back to `detected`. Add anything else that should trigger a new look to `makeFactsKey()`.
- **Claude never sees names, emails, order numbers or tracking numbers.** It writes `{firstName}`, `{orderNumber}` and `{newEta}`, and code fills them in. That is also why `factCheck.js` can reject any digit in a draft.
- **Tools take no input**, so Claude can only read the case being investigated.
- **`confirmCause()` has the last word on the cause:** no supporting carrier event, or carrier wording that disagrees, means `unknown`.
- **A shared incident is investigated once,** through its oldest waiting case. The others are queued when that finishes and reuse `incident.summary`.
- **Any Claude failure is a `ClaudeUnavailable` error**, which leads to the backup template. The reason is saved in `AgentRun.error` even though the run completes, so check there if templates appear unexpectedly.
- **Limits per run:** 5 investigation calls, 2 drafts, $0.50, 200 seconds. After 3 failed attempts Claude is skipped.
- Tests replace `claude.invoke`; they never call the real API.

## Data conventions

- **Money is whole pence** (`totalPence`, `highValuePence`), always GBP.
- **Promised dates and ETAs are `YYYY-MM-DD` text**, not `Date`, so they compare as strings and never shift between time zones. Scan times are real `Date` values.
- **Unique indexes enforce the idempotency rules.** Create the record and handle error code 11000; do not check first and then create.
- **A new model must be imported in `models/index.js`**, or `buildIndexes()` will miss it.
- **Read settings with `Settings.load()`**, never hard-code a limit from `business-rules.md`.
- **Import integrations from their `index.js`**, never the fake directly (seeding and tests excepted). The fake Zendesk allows duplicate tickets on purpose, as the real one does.
- **`scripts/sampleData.js` gives each parcel an `expected` delay result**, for checking the phase 6 delay rules.

## Security conventions

- **Staff routes** are mounted in `server.js` behind `staffOnly`; add `requireRole('admin')` in the route file where needed. Lists use `paginate()`, and Zod schemas are strict so misspelled filters fail. `requireAuth` loads the user on every request, so removing someone takes effect at once.
- **Validate with `validate({ body, params, query })`** and read `req.valid`, never `req.body`. This also blocks MongoDB operators in input.
- **Signature-checked routes** run `rawBody`, a `verify*` check, then `parseVerifiedJson`, in that order. All job routes inherit this from `routes/job.routes.js`.
- **QStash signs the full URL**, so `SERVER_URL` must match the address it calls. Never build that URL from the Host header.
- **Throw `AppError(status, message)`** from `config/errors.js` for messages the caller may see. Any other error is logged and hidden.
- **There is no sign-up route.** The first admin comes from `npm run create-user`; admins manage the rest through `/api/users`.
- **Never delete a user.** Set `active: false`, so approvals keep their history. Raising `sessionVersion` ends a person's existing logins.

## Constraints that are easy to break

- **No in-process workers, timers or in-memory state on the server.** Vercel functions are short-lived (300s on the free plan). Use QStash for background, delayed and scheduled work, and MongoDB for state.
- **The server runs in Vercel's Dublin region** (`server/vercel.json`), beside the Atlas database in AWS eu-west-1. Move both together.
- **`server/server.js` is the only entry file.** Vercel also detects `app.js`, `index.js` and their `src/` equivalents, so do not add those.
- **Signature-checked routes need the raw body.** Keep the carrier, Zendesk and QStash routes above `express.json()` in `server.js`.
- **The client calls `/api/*` on its own domain**, which `client/vercel.json` forwards to the server. This keeps the JWT cookie first-party. Locally, the Vite dev proxy does the same job. All requests go through the shared Axios instance in `client/src/api/` with `baseURL: "/api"`, never a hard-coded server URL.
- **Tailwind is v4:** use the `@tailwindcss/vite` plugin, `@import "tailwindcss"` and `@theme` in `index.css`. Do not add `tailwind.config.js`, a PostCSS config or `@tailwind` directives from v3 guides.
- **React Router is pinned to v7:** install `react-router@7`, because a plain install gets v8, which needs Node 22.22 and this machine has 22.19. Import from `react-router`, not `react-router-dom`, so a later move to v8 is easier.
- **LangGraph reruns a node from its start after `interrupt()`.** Keep side effects out of any node that pauses, or place them after the interrupt.
- **Retries are normal.** Webhooks and QStash can deliver more than once, so every side effect needs the idempotency key listed in `project-scope.md`.
- **Ignore Zendesk webhooks caused by the agent's own user**, or updates will loop.

## Claude API settings

- Always pass the model explicitly (`claude-opus-5-6`): `@langchain/anthropic` defaults to an older Sonnet.
- Opus 5.6 rejects `temperature`, `top_p`, `top_k`, thinking budgets, disabled thinking and forced `tool_choice`. Control depth with `effort`, starting at `medium`.
- Only append to message history; editing earlier messages can cause a 400.
- Check `stop_reason` before running tools or saving output. Refusals and cut-off responses go to the backup template or to staff.

## Environment

The project folder is inside OneDrive. If `npm install` is slow or fails on locked files, sync is the likely cause.
