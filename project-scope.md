# Project Scope: AI Delivery Delay Agent

**Status:** all 13 phases are built and the agent meets the quality bar. The pilot is running, with automatic sending switched off. Real email works both ways, and on the live site it goes to the address on the order.

## Goal

Detect when a customer's delivery is delayed, investigate the cause, open a support ticket, and update the customer **before they contact support to complain**.

**Success measure:** the share of late customers who were told about the delay before they contacted support.

## Scope

**Included**

- Delay detection from carrier webhooks and a scheduled check
- Investigation by an AI agent
- Our own support tickets, customer updates and customer replies
- Staff dashboard for cases, approvals, customers, incidents, metrics and settings, with search
- Follow-up messages and automatic ticket closing

**Not included**

- n8n or other workflow tools
- An outside helpdesk. Zendesk was replaced by our own tickets and Resend, because it needs a work email address to sign up
- Opening attachments: only their names are kept
- SMS or WhatsApp: email first, other channels later
- Languages other than English, French, Igbo, Hausa and Yoruba: these customers get English
- Combining several late parcels into one message for the same customer: may come later
- Issuing refunds: the agent can only flag them for staff

## Technology

| Area | Choice |
|---|---|
| Client | React, JavaScript, Vite |
| Styling | Tailwind CSS v4, through the `@tailwindcss/vite` plugin |
| Client routing | React Router v7 (`react-router@7` package) |
| Client API calls | Axios, through one shared instance |
| Server | Node.js 22, Express, MVC, `server.js` as the main file |
| Database | MongoDB Atlas, Mongoose |
| AI | LangGraph with Claude Opus (`claude-opus-5-6`) through `@langchain/anthropic` |
| Agent state | MongoDB checkpointer for LangGraph |
| Webhooks | Incoming from the carrier and Resend, received by Express and verified with Node `crypto` |
| API | REST API built with Express, under `/api` |
| Queue and schedule | QStash |
| Tickets | Our own, in MongoDB and the dashboard |
| Customer email | Resend, for sending and for replies |
| Authentication | JWT in an `httpOnly` cookie, with staff roles |
| Validation | Zod |
| Hosting | Vercel, two projects (client and server) from one GitHub repo |
| Automatic checks | GitHub Actions; a push goes live only after they pass |
| Packages | npm |

## Architecture

```
 Carrier webhook                 QStash schedule (every 30 min)
        | HMAC signature                  | QStash signature
        v                                 v
+--------------------- server/ - Express MVC on Vercel --------------------+
| server.js -> routes -> middleware -> controllers (umbrella) -> models    |
|                                                                          |
| ignore repeats -> delay rules (code) -> one case per shipment            |
|                                          |                               |
|        many late parcels, same cause? ---+                               |
|            yes -> one shared incident    | no -> its own case            |
+------------------------------------------+-------------------------------+
                                           v QStash job
+--------------------- LangGraph + Claude Opus ----------------------------+
| load case -> investigate <-> read-only tools (or reuse incident cause)   |
|   -> create ticket (private note)                                        |
|   -> draft update (Claude unavailable -> backup template)                |
|   -> approval rules (code)                                               |
|        | routine      | refund / high value / unclear -> WAIT            |
|        |              |- staff approve -----------------+                |
|        |              '- no answer in 1 hour -> holding message -+       |
|        v                                                v        v       |
|   SEND GATE: off switch -> fact check -> recheck status -> contact rules |
|        v                                                                 |
|   OUTBOX -> public reply on the ticket, once only                        |
+---------------+---------------------------------------+------------------+
                v                                       v
          MongoDB Atlas                              Resend <------> Customer
                ^                                       |    email / replies
                '---- webhook (secret token) <----------'

 Follow-through: back on track or delivered -> final update -> close ticket
```

**Data ownership:** MongoDB holds everything, including tickets and the customer conversation. Resend only carries the emails, though it keeps its own copies for a time.

## Folder structure

```
Autonomous AI Agent/
|- client/                   View
|  |- src/
|  |  |- api/                shared Axios instance and API calls
|  |  |- components/ context/ hooks/
|  |  |- pages/              Approvals, Tickets, Cases, Customers, Incidents,
|  |  |                      Results, Settings, Staff, Account, Status, Login
|  |  |- App.jsx             React Router routes
|  |  |- index.css           Tailwind import and theme
|  |  '- main.jsx
|  |- tests/
|  |- vite.config.js         Tailwind plugin, local /api proxy
|  '- vercel.json            forwards /api/* to the server
|- server/
|  |- config/                db, env, claude
|  |- models/                Model: User, Customer, Order, Shipment,
|  |                         DelayCase, Incident, AgentRun, Approval,
|  |                         WebhookEvent, Outbox, Settings, LoginAttempt,
|  |                         Alert, JobRun, Ticket
|  |- routes/                URLs only
|  |- middleware/            auth, role, validate, database, error,
|  |                         signature, verifyCarrier, verifyQstash,
|  |                         verifyResend, verify17track
|  |- validators/            Zod schemas
|  |- controllers/           Umbrella for everything controller-related
|  |  |- handlers/           auth, case, approval, customer, incident, ticket,
|  |  |                      settings, metrics, webhook, job
|  |  |- services/           auth, delay, case, incident, investigation,
|  |  |                      approval, ticket, outbox, sending, closing,
|  |  |                      caseLock, alert, followUp, inbox, desk, metrics,
|  |  |                      customer, search, privacy
|  |  |- policies/           delayRules, causeRules, factCheck,
|  |  |                      approvalRules, contactRules, sendGate
|  |  |- integrations/       carrier, helpdesk, email, qstash (plus fake
|  |  |                      carrier and email)
|  |  '- agent/              graph, state, prompts, templates, nodes/, tools/
|  |- evaluation/            late parcels for marking the agent's work
|  |- tests/
|  '- server.js              main file
|- README.md
|- CLAUDE.md
|- business-rules.md
'- project-scope.md
```

Only `handlers/` may use `req` and `res`. Handlers call the other folders, never the reverse.

## Business rules

This is a summary. [business-rules.md](business-rules.md) has the full rules, edge cases and message templates.

### Detecting a delay

Plain code decides, not Claude. A delivery is delayed when either is true:

- the latest ETA is after the promised date
- there has been no carrier scan for 48 hours

If many parcels are late for the same reason, the cause is investigated once as a shared incident. Each customer still gets their own ticket and message.

### Approval

| Situation | Action |
|---|---|
| Routine delay with a clear cause | Send automatically |
| Refund, high-value order, or unclear cause | Pause for staff approval |
| No staff response within 1 hour | Send a safe holding message |
| Pilot phase | Staff approve every delay update; the holding message is off |
| After the pilot | Automatic only for the kinds of delay an admin has switched on, up to a daily limit; 3 failures in 24 hours bring the pilot back |

### Before any customer message is sent

1. **Off switch:** if on, nothing goes to customers. Investigation and private notes continue.
2. **Fact check:** dates and causes must match carrier data. Claude must not guess.
3. **Status recheck:** cancel the message if the parcel has arrived or staff have already replied.
4. **Contact rules:** respect language, contact preferences, quiet hours and the message limit.

A message held during quiet hours goes through these checks again before it is sent. Application code chooses the recipient, never Claude. If Claude is unavailable or its draft fails the fact check, a backup template is used.

### Default settings (editable in the dashboard)

| Setting | Default |
|---|---|
| Hours without a scan | 48 |
| Scheduled check | Every 30 minutes |
| Approval time limit | 1 hour |
| Quiet hours | 9pm to 8am |
| Maximum messages per delivery | 3 |
| High-value order amount | £50 or more (currency: GBP), rising to £150 after the pilot if staff approve at least 95% of 100 or more messages unchanged |
| Parcels that make a shared incident | 5 or more |
| Languages checked by a fluent speaker | None, so everyone gets English |

## Idempotency

| Step | Unique key | Prevents |
|---|---|---|
| Webhook received | Carrier + event ID | Processing an event twice |
| Case opened | Shipment ID, open cases only | Two cases |
| Agent run | Case ID + a key for the facts it is based on | Paying for the same investigation twice |
| Ticket created | Case ID, stored as `externalId` | Duplicate tickets |
| Message sent | Case ID + message type + ETA version | Duplicate messages |
| Email handed to Resend | A random key saved before sending | Sending again when Resend's answer is lost |
| Customer email received | Resend's ID for the email | Adding it twice |
| Staff reply or note | An ID made by the page | Double clicks |

The ETA version allows a new update if the delivery slips again. Outgoing actions are saved in the outbox before they are sent, so a crash cannot silently lose one.

## Security

| Route | Caller | Check |
|---|---|---|
| `/api/webhooks/carrier` | Carrier | HMAC of the raw body |
| `/api/webhooks/resend` | Resend | Signature |
| `/api/jobs/*` | QStash | QStash signature |
| Other `/api/*` routes | Staff | JWT cookie and role check (login is public) |

- Each caller has its own secret.
- Logins last 8 hours. After 10 tries for one email in a 15-minute window, more are refused until the window ends. This means someone could block a colleague's login for up to 15 minutes; accepted, because it stops password guessing.
- There is no public sign-up: the first admin is added with `npm run create-user`, and admins manage everyone else.
- Staff are switched off, not deleted, so past approvals still show who decided.
- Webhook, carrier and customer text is untrusted input to the agent. Permissions are enforced in code, not in the prompt.
- The agent's investigation tools are read-only.
- Agent runs have limits on steps, time and spend ($0.50 each). A typical case costs about $0.02 to $0.04.

## API

| Route | Does | Who |
|---|---|---|
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Log in, log out, current user | Anyone; `me` needs a login |
| `POST /api/auth/password` | Change your own password | Staff |
| `GET /api/cases`, `GET /api/cases/:id` | List (filter by status, stage, cause; `search`) and view with history | Staff |
| `POST /api/cases/:id/take-over` | Stop the agent on one case | Staff |
| `GET /api/approvals` | List, waiting ones by default | Staff |
| `POST /api/approvals/:id/decision` | Approve, optionally with edited text, or reject | Staff |
| `GET /api/customers`, `GET /api/customers/:id` | List (`search`) and view with orders, cases and tickets | Staff |
| `PATCH /api/customers/:id` | Correct details, or stop and start updates | Staff |
| `DELETE /api/customers/:id` | Delete a customer's personal data for good | Admin |
| `GET /api/incidents`, `GET /api/incidents/:id` | List and view with affected cases | Staff |
| `GET /api/tickets`, `GET /api/tickets/:id` | List (filter by status; `search`) and view with the conversation and order | Staff |
| `POST /api/tickets/:id/replies`, `POST /api/tickets/:id/notes` | Email the customer, or add a private note | Staff |
| `PATCH /api/tickets/:id/status` | Solve or open again | Staff |
| `GET /api/alerts`, `POST /api/alerts/:id/resolve` | List problems, open ones by default, and mark one as dealt with | Staff |
| `GET /api/settings` | View settings | Staff |
| `PATCH /api/settings` | Change settings | Admin |
| `GET /api/metrics`, `GET /api/metrics/waiting` | Results and costs (`days` is optional), and what needs attention now | Staff |
| `POST /api/orders` | Add a customer, order and parcel; safe to repeat | Admin |
| `GET /api/users`, `POST /api/users`, `PATCH /api/users/:id` | List and add staff, change role, reset password, switch off | Admin |

Lists accept `page` and `limit` (20 by default, 100 at most). `search` needs at least 2 characters and looks at names, emails, order numbers and tracking numbers. `GET /api/health/monitor` is public and gives only the types of open problem.

## Phases

| # | Phase | What gets built | Done when |
|---|---|---|---|
| 1 | Rules | Delay, approval, contact and message rules | Open decisions below are settled |
| 2 | Setup | GitHub repo, client (Tailwind, React Router, Axios), server, Atlas, API keys | Both apps run locally |
| 3 | Models | Schemas, unique indexes, sample data, fake carrier and tickets | Sample late parcels exist |
| 4 | Security | JWT, roles, Zod, three signature checks | Bad requests are rejected |
| 5 | Core API | Routes and handlers, first test deployment | Endpoints work on a Vercel URL |
| 6 | Detection | Webhook, schedule, QStash, idempotency, incident grouping, closing cancelled, returned and back-on-time cases | Each late parcel opens one case, and every case can close |
| 7 | AI agent | LangGraph, Claude, tools, backup template, drafts in the customer's language with an English version for staff | It finds the cause and drafts an update |
| 8 | Safe sending | Approvals, time limit, off switch, outbox, contact rules, backup messages in French, Igbo, Hausa and Yoruba, staff alerts when the schedule stops, a job fails or email is down | One delay gives one message, and staff hear about failures |
| 9 | Tickets and email | Our own tickets, Resend, replies, matching new customer emails to cases, bounced emails, follow-through, auto-close | The full flow works with real email |
| 10 | Dashboard | Login, tickets, cases, approvals, incidents, settings, staff (including changing your own password), cost, success measure | Staff can handle a case fully |
| 11 | Testing | Duplicates, outages, attacks, about 30 delay cases, customer data time limits and deletion | The agent meets the quality bar |
| 12 | Pilot | Paid Vercel plan, real carrier, orders from the real shop, separate live database with backups, staff approve everything | Staff trust the results |
| 13 | Automation | Automatic routine updates, switched on gradually; review raising the high-value amount to £150 | Routine updates need no staff action |

## Quality bar

`npm run evaluate` gives the agent 30 realistic late parcels: clear causes in usual and unusual words, missing or mixed information, planted instructions, and all five languages. The agent passes when all of these are true:

| Measure | Needed | Result, 25 December 2026 |
|---|---|---|
| Right cause | At least 27 of 30 | 30 |
| A customer would be told a wrong cause | 0 | 0 |
| A final message breaks a rule, such as a wrong date or a promise | 0 | 0 |
| Message written by Claude, not the backup template | At least 27 of 30 | 30 |
| Message gives the reason when it is known | 30 of 30 | 30 |

The run cost $0.78. It first showed 27 of 30 for the last measure, because the list of words for each cause missed phrases such as "more parcels than it can deliver". The list was corrected and the same 30 messages were marked again.

Fluent speakers have since confirmed the French, Igbo, Hausa and Yoruba wording.

## Constraints

- **Node.js:** 22.13 or newer (developed on 22.19). React Router stays on v7 because v8 needs Node 22.22.
- **Vercel:** functions stop after 300 seconds on the free plan and 800 on Pro. There is no always-on worker, so QStash calls the server and agent runs must be able to resume.
- **Resend:** the free plan allows 100 emails a day and 3,000 a month, sent and received together. The sending domain is verified. Replies come to a `reply` subdomain of the sending domain, and replies to the older `resend.app` address still reach their ticket. The account is shared with another project, so both count towards those limits.
- **Lost replies:** Resend tries a failed webhook again for about 27 hours. A reply is missed only if the server is down for longer, and it can still be sent again from Resend's website.
- **Spam:** Resend gives no spam score, so spam to the reply domain can become tickets. Only automatic emails are ignored.
- **Claude:** API usage is billed separately from a claude.ai subscription. Opus 5.6 requires 30-day data retention, so avoid sending customer data the agent does not need.

## Open decisions

1. Whether fluent speakers are happy with the French, Hausa and Yoruba email subjects, which follow the Igbo pattern

Decided on 25 December 2026: 17TRACK follows the parcels; orders come from a spreadsheet uploaded by an admin, with WooCommerce as a possible later step; Vercel Pro is bought just before the first real customer. Personal data goes after 12 months, while order numbers, items and amounts stay without a name; the pilot keeps the present Resend account; fluent speakers are available.

## Automation steps

- [x] Switch for each kind of delay, daily limit, readiness figures and automatic stop, built and all off (27 December 2026)
- [ ] 100 messages decided by staff, at least 95% approved unchanged
- [ ] End the pilot with one kind of delay switched on, then add the others one at a time
- [ ] Review raising the high-value amount to £150

## Pilot steps

- [x] 17TRACK connection and spreadsheet upload, built and tested against a pretend 17TRACK
- [x] `TRACK17_API_KEY` in the Vercel server project, and the code live
- [x] 17TRACK's webhook, on since 27 December 2026. Address: `https://api.ogbakoumuigbodudley.com/api/webhooks/17track`. 17TRACK's test could not reach the `vercel.app` address, so the server also has this one (a CNAME record named `api` in Namecheap); keep that record. The 30-minute check stays as a backup
- [ ] Try up to 3 real parcels, including one from each courier in use
- [x] Setup for a separate live database (`npm run setup-live`), tested against a temporary one
- [x] Create the live cluster and run the setup (27 December 2026). It is a second free cluster, with Flex to follow once the app is in wider use
- [x] Backup and restore commands for the live database, since the free plan has no backups. Saved every day at 7 pm on the owner's computer since 27 December 2026. A copy of the live database was restored into a separate Atlas database that day, and every record matched
- [x] Switch Vercel to the live database (27 December 2026). The four languages are already ticked there
- [ ] Vercel Pro, with a low spending limit
- [x] A document for each fluent speaker, in `language-checks/` (not in Git)
- [x] Igbo checked by a fluent speaker, with its own email subject. All four languages were ticked in Settings on 27 December 2026
- [x] French, Hausa and Yoruba confirmed by fluent speakers, with no corrections
- [x] Email subjects in French, Hausa and Yoruba
- [x] Remove `EMAIL_TEST_TO` from the live server (27 December 2026). Emails now go to the address on each order

17TRACK gives a new account 200 parcels once, not every month. Each new tracking number uses one.
