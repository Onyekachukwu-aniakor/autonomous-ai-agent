# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

Phases 1 (rules), 2 (setup), 3 (models, sample data, fake carrier), 4 (security), 5 (core API, first deployment), 6 (detection), 7 (AI agent), 8 (safe sending), 9 (tickets and email), 10 (dashboard) and 11 (testing) are done. Phase 12 (pilot) has started: 17TRACK tracking and spreadsheet upload are built, and the remaining steps are in project-scope.md. Phase 13 (automation) is built but switched off: staff still approve every delay update. The server has `/api/health`, `/api/auth` (login, logout, me), and staff routes for cases, parcels (`shipments`), approvals, customers, incidents, tickets, settings, metrics, orders and users. The carrier webhook and the `check-shipments` job detect late parcels and open or close cases. Resend's webhook brings customers' emails, which hand cases to staff. The `investigate-case` job then finds the cause and saves a draft on the case, which is then sent or waits for staff approval. Email is real. On the live site `EMAIL_TEST_TO` was removed on 27 December 2026, so approved messages go to the address on the order. The client opens on a dashboard and has pages for approvals, tickets, parcels, late parcels (cases), adding orders (admins), customers, incidents, results, settings, staff, status and your own account.

- [project-scope.md](project-scope.md) is the source of truth for scope, phases and open decisions.
- [business-rules.md](business-rules.md) is the source of truth for delay, approval, contact and message rules.

Read both before starting a phase.

## Commands

`client/` and `server/` are separate npm projects with their own lockfiles. There is no root `package.json`; run commands inside each folder.

| Task | `server/` | `client/` |
|---|---|---|
| Run locally | `npm run dev` (port 5050) | `npm run dev` (port 5173) |
| Lint | `npm run lint` | `npm run lint` |
| Test | `npm test` | `npm test` |
| Mark the agent's work | `npm run evaluate -- --pretend` (free) or `--real report.md` (**costs money, ask the user first**) | - |
| Build | not needed | `npm run build` |
| Load sample data | `npm run seed` (writes to the database in `.env`) | - |
| Run the parcel check now | `npm run check-now` (uses the server in `SERVER_URL`) | - |
| Act as the carrier | `npm run simulate -- FAKE1001GB late` (or `delivered`, `cancelled`) | - |
| Act as a customer writing in | `npm run simulate-ticket -- DEMO-1006 reply` (or `email`) | - |
| Set up Resend's webhook | `npm run connect-resend -- https://delivery-delay-agent-server.vercel.app` | - |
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

Add any new required setting from `config/env.js` to the server project before pushing, or the live server will not start. Vercel has its own secrets, different from `server/.env`, and its own Atlas database (see below). Settings exist for Production only, so preview deployments of the server fail. In Git Bash, set `MSYS_NO_PATHCONV=1` before `vercel api /...`.

### Separate live database

Real customers get their own Atlas cluster (free for now, so without backups; Flex later, for its daily backups), in its own Atlas project. `npm run setup-live` prepares the one in `LIVE_MONGODB_URI`: indexes, settings, active admin logins and `Settings.liveData`. The live server has used it since 27 December 2026, through `MONGODB_URI` in the Vercel server project; `server/.env` keeps the test database. `npm run backup` saves the live one to this computer, which the Windows task `Delivery Agent daily backup` does at 7 pm through `scripts/daily-backup.cmd`, and `npm run restore-backup -- FILE` fills an empty database, with the off switch on. Any script that makes up data must call `refuseOnLive()` first.

## What this is

An agent that detects delayed deliveries, investigates the cause, opens a ticket and updates the customer before they complain. React/Vite client (Tailwind CSS v4, React Router v7, Axios), Express MVC server, MongoDB/Mongoose, LangGraph with Claude, deployed on Vercel. JavaScript, not TypeScript.

## Architecture

Flow: carrier webhook or QStash schedule → delay rules in code → one `DelayCase` per shipment → QStash job → LangGraph run → ticket → approval policy → send gate → outbox → public reply on the ticket.

- **`server/controllers/` is an umbrella folder by the user's choice.** It contains `handlers/`, `services/`, `policies/`, `integrations/` and `agent/`. Do not move these to the top level of `server/`. `routes/` and `middleware/` stay separate from it.
- **Only `handlers/` touches `req`/`res`.** Handlers call the other subfolders, never the reverse, because QStash jobs and the agent reuse the same logic.
- **Code decides, Claude investigates and drafts.** Delay detection, approval, recipient choice and the send gate are deterministic code. Agent investigation tools are read-only.
- **Every customer message passes through the send gate and outbox**, including holding messages, backup templates and follow-ups. Nothing else may post a public reply, except staff through `desk.service.js`.
- **Tickets live in our own database** (`Ticket`), and staff work on them in the dashboard. Resend only carries email.
- **Carrier and email have fake versions** for local development and tests. 17TRACK is used for new parcels as soon as `TRACK17_API_KEY` is set. Resend is used as soon as `RESEND_SENDER_EMAIL` is set.

## Orders and tracking

- **`carrierOf(shipment)` picks the tracker a parcel was added with**, so sample parcels stay on the fake carrier. `carrier` is the one for new parcels.
- **Registering a number uses one of the plan's parcels for good** (200 free, once). Asking again is free. Never register made-up numbers with the real key; tests stand in for its API.
- **`getTracking()` registers a number 17TRACK does not know**, so an upload cut off halfway repairs itself. Calls made together share one request, because it allows 3 a second.
- **Only the courier's own ETA is used** (`source: "Official"`). 17TRACK's guesses change daily, and each change would look like a new delay.
- **17TRACK signs webhooks with the API key** (`verify17track.js`) and gives events no ID, so the signature is the idempotency key. Only the tracking number is stored.
- **`uploadOrders()` in `orderUpload.service.js` checks a spreadsheet and, with `save`, adds the good rows** through `addOrder()`. The client only turns the file into text (`readOrders.js`); all rules are on the server.
- **`client/public/order-template.xlsx` has every cell formatted as Text**, so Excel does not shorten tracking numbers. A new column goes there, in `COLUMNS` and in `orderUploadBody`.

## Detection

- **`checkShipment()` in `delay.service.js` is the only way cases open or close automatically.** The webhook and the schedule both call it. It can run at any time, repeatedly or at once, so keep it that way.
- **A webhook is only a prompt to look.** The check fetches current tracking from the carrier, so late or out-of-order webhooks do no harm.
- **`causeRules.js` is a wording-based first guess** used for incident grouping. The agent confirms it. Only weather, backlog and customs can form an incident.
- **A told customer's case stays open** when the parcel is delivered or back on time, until the final message is sent. Sending it closes the case.
- **Locally, `publishJob()` calls the server itself**, because QStash cannot reach localhost. Nothing is retried and there is no schedule locally.

## The agent

Graph (`controllers/agent/graph.js`): `load_case` → `investigate` ↔ `use_tools` → `write_draft` (two tries) → `save`, with `cause_from_rules` and `backup_template` for when Claude cannot be used.

- **`queueInvestigations()` starts runs and `investigateCase()` does one.** Both are safe to repeat. The 30-minute check queues every case still waiting, so a lost job recovers by itself.
- **`factsKey` on the case identifies what a run is based on** (ETA version, delay reason, problem event). If it changes, a result in progress is dropped and an investigated case goes back to `detected`. Add anything else that should trigger a new look to `makeFactsKey()`.
- **Claude never sees names, emails, order numbers or tracking numbers.** It writes `{firstName}`, `{orderNumber}` and `{newEta}`, and code fills them in. That is also why `factCheck.js` can reject any digit in a draft.
- **Tools take no input**, so Claude can only read the case being investigated.
- **`factCheck.js` also rejects drafts about payments, bank or card details, passwords or phone calls**, in case text planted in a carrier note fools Claude.
- **`confirmCause()` has the last word on the cause:** no supporting carrier event, or carrier wording that disagrees, means `unknown`.
- **A shared incident is investigated once,** through its oldest waiting case. The others are queued when that finishes and reuse `incident.summary`.
- **The graph ends when the draft is saved; approval does not pause it.** Waiting for staff is a stage on the case, so nothing has to be resumed.
- **Any Claude failure is a `ClaudeUnavailable` error**, which leads to the backup template. The reason is saved in `AgentRun.error` even though the run completes, so check there if templates appear unexpectedly. If Claude never answered, staff also get a `claude_unavailable` alert.
- **Limits per run:** 5 investigation calls, 2 drafts, $0.50, 200 seconds. After 3 failed attempts Claude is skipped.
- Tests replace `claude.invoke`; they never call the real API.

## Sending

Stages: `investigated` → (`awaiting_approval`) → `ready_to_send` → `notified`. `with_staff` means the agent sends nothing more.

- **`decideNextStep()` in `approval.service.js` routes a finished investigation**, and `sendMessage()` in `sending.service.js` is the only code that posts a public reply. Both are safe to repeat.
- **`sendMessage()` asks the carrier again, then runs `checkMessage()` in `sendGate.js`**, a plain function that answers `send`, `wait`, `hold` or `cancel`. Put new sending rules there.
- **One piece of ticket or email work at a time per case**, through `withCaseLock()`. Before posting, it looks for the same text on the ticket, in case an earlier try was cut off after posting.
- **The holding message is saved in the outbox when an approval opens**, dated for the time limit. The gate cancels it if staff answer first. It is never created in pilot mode.
- **A parcel that changes withdraws its pending approval** and goes back to the agent. After `notified`, only a new ETA version does this.
- **The 30-minute check also finishes whatever a crash or lost job left behind** (`continueCases()`, `sendDueMessages()`), so a delayed job is for punctuality only.
- **Customers get English unless their language is in the `checkedLanguages` setting.** `templateText.js` is copied from `business-rules.md`, and a test compares them.
- **Edited messages are checked by `checkFinalText()`** when staff approve them and again in the gate.

## Automatic sending (phase 13)

Built, and off until an admin ends the pilot and ticks a kind of delay (`autoCauses`). `approvalReasons()` holds the rules.

- **`takeSlot()` in `automation.service.js` counts a message towards the daily limit** in one atomic update. Do not count first and then save.
- **`automatic` on an outbox message means nobody approved it.** The gate runs `approvalReasons()` on such a delay update again, so a setting changed overnight still counts.
- **`recordFailure()` turns pilot mode back on after 3 failures in 24 hours**, counted from `automationSince`, and raises `automation_stopped`. An admin clears it by hand or by ending the pilot again.
- Tests that need automatic sending use `AUTOMATIC` from `tests/helpers/lateCase.js`.

## Tickets and email

- **`closeCase()` and `takeOver()` in `closing.service.js` are the only ways to close a case or give it to staff.**
- **`ticketDue` on a case means its ticket needs work.** The `update-ticket` job opens the ticket, adds a note or solves it, and the 30-minute check queues any that were missed.
- **`syncTicket()` reads the ticket fresh and applies it to the case**, so order and repeats do not matter. The 30-minute check and `sendMessage()` do the same, in case an event was lost.
- **`ownDesk.js` stores tickets and sends their emails.** A public comment is saved as `sending` before Resend is called. If the answer is lost, `settle()` looks for that key among the emails Resend has sent. Comments that did not go out are hidden from the agent's rules.
- **`refused` on a Resend error means certainly not sent.** Anything else, such as a timeout or a 409, means we do not know. The same key is safe to send again for 24 hours.
- **Each ticket has a secret reply address** (`replyKey`), which is how a reply finds its ticket. Never show it to staff pages or log it.
- **`inbox.service.js` handles what Resend tells us:** customers' emails, and emails that bounced or were marked as spam. The webhook has no text, so `getReceivedEmail()` fetches each email. A new email that fails its DMARC check is not linked to a customer, because the address may be forged.
- **Resend signs webhooks with Svix**, checked in `verifyResend.js`. `connect-resend` creates the webhook and saves its secret in `server/.env`.
- **`RESEND_REPLY_DOMAIN` must have no other inboxes**, because the agent reads everything sent to it. The user's main domain has real mailboxes elsewhere, so never turn on receiving for it.
- **`desk.service.js` is what staff do.** A reply takes the case over before it is sent. The page makes a `requestId` for each message, so a double click sends one email.
- **`EMAIL_TEST_TO` sends every email to one address.** Use it whenever Resend is connected and the data is not from real customers who expect it. It is not set on the live server, so never add sample data with other people's addresses there.
- **Resend's free plan** allows 100 emails a day and 3,000 a month, sent and received together, and one webhook. Sending, replies, repeats and the lookup were tried with a real account; bounces and spam complaints were not. The account is shared with another project of the user's.
- The case closes before its ticket is solved. That is how a ticket solved by staff is told apart from one solved by the agent.

## Dashboard

- **The first page is `pages/Dashboard.jsx`.** Its numbers come from `getDashboard()` in `dashboard.service.js`. Days are UK calendar days.
- **`lateFilter()` in `delayRules.js` repeats `findDelay()` as a database filter**, so a list can show late parcels that have no open case. Change both together; `dashboard.test.js` compares them.
- **Three looks (white, sunset, dark; dark is the default)** are sets of CSS variables in `index.css`, chosen in `theme.js`. Use the names in its `@theme` block (`bg-card`, `text-muted`, `border-line`, `text-link`), never fixed colours such as `bg-white` or `text-slate-600`, and use `Pill` for states.
- **The "Add a parcel" form sends one row to `/api/orders/upload`**, so it follows the same rules as a spreadsheet. `COURIERS` in `labels.js` must match the server's names.
- **`useList()` keeps a list's filters and page in the address**, and `useLoad()` refreshes every 30 seconds. Call its `reload()`, and `useWaiting().reload()` for the menu counts, after changing something.
- **`labels.js` turns server codes into words.** Add a label there when adding a code to `models/constants.js`.
- **The settings form sends only the boxes that were changed**, so two admins do not undo each other.
- **`search.service.js` builds the filter for every list with a search box.** It escapes the text, so symbols are not patterns.
- **`updateCustomer()` in `customer.service.js`** also withdraws approvals when updates are stopped, decides the next step again when they start, and puts a new email address on the customer's tickets, because tickets keep their own copy.
- **Success measure (`metrics.service.js`):** each case is put in one group by comparing `firstNotifiedAt` with `customerContactedAt`. A staff reply counts as telling the customer. Open cases with neither, and cancelled or returned parcels, are left out of the percentage.
- **Changing your own password ends your other logins** and gives this one a new cookie. A wrong current password answers 400, because the client treats 401 as logged out.
- **Client tests** open the whole app with `open()` from `tests/server.jsx`, which stands in for the server. To try pages without the real database, start the server with `mongodb-memory-server` and empty `RESEND_` settings.

## Customer data

- **`privacy.service.js` is the only place personal data is removed**, by an admin's request (`eraseCustomer()`) or after 12 months (`removeOldData()`, part of the 30-minute check). `business-rules.md` section 7 says what goes and what stays.
- **When you store a new piece of personal data or message text, remove it there too.** `privacy.test.js` searches the whole database for what should be gone.
- **The customer record is changed last**, so a removal that was cut off can be repeated. Cases closed this way have the reason `data_deleted` and are left out of the results.
- **Resend has no way to delete one email.** It deletes everything after 30 days; `erasedEmailIds` is what its support team needs to do it sooner.

## Testing the whole system

- **`storm.test.js`** delivers everything several times, in any order, while database, Claude and queue calls fail at random. Each customer must still get each email once. The order of events differs between runs, so treat an occasional failure as a real fault and look for its cause.
- **`attacks.test.js`** reads every route from the code, so a new route without a login check fails it.
- **`scripts/evaluate.js`** gives the real agent the late parcels in `evaluation/cases.js`, in a temporary database. The quality bar is in `project-scope.md`. Run it after changing the prompts, model, tools or fact check.

## Alerts

`raiseAlert()` keeps one open alert per key and counts repeats; most clear themselves when the problem goes away. `email_down` is separate from `helpdesk_down`, because tickets can be read while email fails. QStash reports jobs that failed every try to `/api/jobs/failed`. `/api/health/monitor` is public and names problem types only. Something outside must call it, because a stopped schedule cannot report itself. `.github/workflows/monitor.yml` asks for that twice an hour and GitHub emails the owner on failure, but GitHub skips many of those runs. UptimeRobot (steps in `README.md`) is the reliable one, once the user has set it up. Changes to the schedule itself need `npm run schedule` again.

## Data conventions

- **Money is whole pence** (`totalPence`, `highValuePence`), always GBP.
- **Promised dates and ETAs are `YYYY-MM-DD` text**, not `Date`, so they compare as strings and never shift between time zones. Scan times are real `Date` values.
- **Unique indexes enforce the idempotency rules.** Create the record and handle error code 11000; do not check first and then create.
- **A new model must be imported in `models/index.js`**, or `buildIndexes()` will miss it.
- **Read settings with `Settings.load()`**, never hard-code a limit from `business-rules.md`.
- **Import integrations from their `index.js`**, never the fake directly (seeding and tests excepted). 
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
- **Signature-checked routes need the raw body.** Keep the webhook and QStash routes above `express.json()` in `server.js`.
- **The client calls `/api/*` on its own domain**, which `client/vercel.json` forwards to the server. This keeps the JWT cookie first-party. Locally, the Vite dev proxy does the same job. All requests go through the shared Axios instance in `client/src/api/` with `baseURL: "/api"`, never a hard-coded server URL.
- **Every page must work from 320 px wide.** Below Tailwind's `lg` (1024 px) the side menu, with the account link and "Log out", slides in from the Menu button in `Layout.jsx`. The logo and title then show in the top bar, and below `sm` the look is a dropdown. Going to any page closes it. List rows stack below `sm`, a grid that holds long text needs `grid-cols-1`, and `main` wraps long text.
- **Tailwind is v4:** use the `@tailwindcss/vite` plugin, `@import "tailwindcss"` and `@theme` in `index.css`. Do not add `tailwind.config.js`, a PostCSS config or `@tailwind` directives from v3 guides.
- **React Router is pinned to v7:** install `react-router@7`, because a plain install gets v8, which needs Node 22.22 and this machine has 22.19. Import from `react-router`, not `react-router-dom`, so a later move to v8 is easier.
- **LangGraph reruns a node from its start after `interrupt()`.** Keep side effects out of any node that pauses, or place them after the interrupt.
- **Retries are normal.** Webhooks and QStash can deliver more than once, so every side effect needs the idempotency key listed in `project-scope.md`.

## Claude API settings

- Always pass the model explicitly (`claude-opus-5-6`): `@langchain/anthropic` defaults to an older Sonnet.
- Opus 5.6 rejects `temperature`, `top_p`, `top_k`, thinking budgets, disabled thinking and forced `tool_choice`. Control depth with `effort`, starting at `medium`.
- Only append to message history; editing earlier messages can cause a 400.
- Check `stop_reason` before running tools or saving output. Refusals and cut-off responses go to the backup template or to staff.

## Environment

The project folder is inside OneDrive. If `npm install` is slow or fails on locked files, sync is the likely cause.
