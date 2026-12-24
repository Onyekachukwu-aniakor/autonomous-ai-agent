# Business Rules

These are the rules the agent must follow. Numbers marked **(setting)** will be editable in the dashboard; the values here are the defaults.

## 1. When a delivery is delayed

Code decides this, not Claude. An active shipment is delayed when either is true:

| Rule | Condition |
|---|---|
| Late ETA | The carrier's latest ETA is after the promised date |
| Silent parcel | No carrier scan for 48 hours **(setting)** |

- **Never delayed:** shipments that are delivered, cancelled or returned.
- **Not yet shipped:** the silent parcel rule starts at the first carrier scan.
- **No ETA:** if the promised date has passed and the parcel is not delivered, it counts as late.
- **Promised date:** the delivery is on time until the end of that day, in the customer's time zone.
- **Slips again:** a later ETA updates the open case. It does not open a second one.

## 2. Causes

The agent must choose one cause, based on carrier data:

| Cause | Counts as clear? |
|---|---|
| Weather | Yes |
| Carrier backlog | Yes |
| Customs hold | Yes |
| Failed delivery attempt | Yes |
| Address problem | Yes |
| Lost or damaged | No, staff must review |
| Unknown | No, staff must review |

A cause is only clear when a carrier event supports it. Otherwise it is `Unknown`.

**Shared incident:** 5 or more delayed parcels **(setting)** with the same carrier, location and cause within 24 hours are investigated once.

## 3. Approval

| Situation | Action |
|---|---|
| Clear cause and none of the rows below | Send automatically |
| Order total is £50 or more **(setting)** | Staff approve |
| A refund or compensation is involved | Staff approve |
| Cause is not clear | Staff approve |
| Pilot mode is on **(setting)** | Staff approve everything |

- If staff do not respond within 1 hour **(setting)**, the holding message is sent. The approval stays open.
- The holding message is off during the pilot.
- The agent never promises or issues a refund.
- All amounts are in British pounds (GBP).
- The high-value amount stays at £50 during the pilot. After the pilot, an admin raises it to £150 if staff approved nearly all messages unchanged. It never changes automatically.

## 4. Contacting customers

- **Channel:** email, sent through Zendesk.
- **Quiet hours:** 9pm to 8am **(setting)**, in the customer's time zone. Messages wait until 8am and are checked again before sending.
- **Limit:** 3 messages per delivery **(setting)**. The final "delivered" message does not count.
- **Preferences:** if a customer has opted out of updates, the ticket is still created for staff but no message is sent.
- **Language:** the customer's saved language, or English if there is none.
- **Off switch:** when on, no customer messages are sent. Investigation and private notes continue.

## 5. Messages

**Tone:** friendly, honest and short, with one apology and no jargon. Aim for under 120 words.

**Always include:** the order number, what happened, the new ETA if the carrier has given one, and what happens next.

**Never include:** guessed dates or causes, blame, refund promises, internal notes, or other customers' details.

### Backup templates

Used when Claude is unavailable or its draft fails the fact check.

**Delay with a new ETA**

> Hi {firstName}, your order {orderNumber} is running late. The carrier now expects to deliver it on {newEta}. We're sorry for the wait. We're keeping an eye on it and will let you know if anything changes. You can reply to this email if you need help.

**Delay without an ETA, also used as the holding message**

> Hi {firstName}, your order {orderNumber} is running late and we're looking into it. We're sorry for the wait. We'll update you as soon as we know more. You can reply to this email if you need help.

**Back on track**

> Hi {firstName}, good news: your order {orderNumber} is moving again and is expected on {newEta}. Thank you for your patience.

**Delivered**

> Hi {firstName}, the carrier has marked your order {orderNumber} as delivered. We're sorry it arrived later than planned. If you don't have it, reply to this email and we'll help.

## 6. Closing a case

- **Delivered:** send the delivered message, solve the Zendesk ticket, and close the case.
- **Delivered before any message was sent:** close the case without contacting the customer.
- **Customer replies:** staff take over, and the agent sends nothing more on that case.
- **Solved by staff in Zendesk:** close the case.
