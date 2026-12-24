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
- If staff reject a message, they take over the case and the agent sends nothing more on it.
- The agent never promises or issues a refund.
- All amounts are in British pounds (GBP).
- The high-value amount stays at £50 during the pilot. After the pilot, an admin raises it to £150 if staff approved at least 95% of 100 or more messages unchanged. It never changes automatically.

## 4. Contacting customers

- **Channel:** email, sent through Zendesk.
- **Quiet hours:** 9pm to 8am **(setting)**, in the customer's time zone. Messages wait until 8am and are checked again before sending.
- **Limit:** 3 messages per delivery **(setting)**. The final "delivered" message does not count.
- **Preferences:** if a customer has opted out of updates, the ticket is still created for staff but no message is sent.
- **Language:** the customer's saved language, or English if there is none or no checked translation.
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

### French backup templates

A French speaker must check these before the pilot. Other languages use English until a checked translation is added.

**Delay with a new ETA**

> Bonjour {firstName}, votre commande {orderNumber} a pris du retard. Le transporteur prévoit maintenant de la livrer le {newEta}. Nous sommes désolés pour cette attente. Nous suivons la situation et vous préviendrons en cas de changement. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.

**Delay without an ETA, also used as the holding message**

> Bonjour {firstName}, votre commande {orderNumber} a pris du retard et nous cherchons à en savoir plus. Nous sommes désolés pour cette attente. Nous vous donnerons des nouvelles dès que possible. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.

**Back on track**

> Bonjour {firstName}, bonne nouvelle : votre commande {orderNumber} est de nouveau en route et devrait arriver le {newEta}. Merci de votre patience.

**Delivered**

> Bonjour {firstName}, le transporteur indique que votre commande {orderNumber} a été livrée. Nous sommes désolés qu'elle soit arrivée plus tard que prévu. Si vous ne l'avez pas reçue, répondez à cet e-mail et nous vous aiderons.

## 6. Closing a case

- **Delivered:** send the delivered message, solve the Zendesk ticket, and close the case.
- **Delivered before any message was sent:** close the case without contacting the customer.
- **Back on time:** if the latest ETA is no longer late, send the back on track message only if the customer was already told about the delay. Then solve the ticket and close the case. A later slip opens a new case.
- **Cancelled or returned:** close the case and send nothing. If a ticket exists, add a private note and solve it.
- **Customer replies, or writes a new email about the delay:** staff take over, and the agent sends nothing more on that case. New emails are matched by the customer's address.
- **Solved by staff in Zendesk:** close the case.

If staff have taken over a case, the agent still closes it when the parcel is delivered, cancelled or returned, but sends no message.

## 7. Customer data

These limits are starting points. The person responsible for data protection must confirm them before the pilot.

- **Closed cases:** 12 months after closing, remove the customer's name, email and message text. Keep the anonymous figures for reporting.
- **Raw webhook data:** delete after 30 days.
- **Deletion requests:** an admin can remove one customer's personal data. Their data in Zendesk must be deleted too.
- **Claude:** send only what the investigation needs, never the customer's email address.
