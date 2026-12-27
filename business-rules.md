# Business Rules

These are the rules the agent must follow. Numbers marked **(setting)** can be changed by an admin on the Settings page; the values here are the defaults.

## 1. When a delivery is delayed

Code decides this, not Claude. An active shipment is delayed when either is true:

| Rule | Condition |
|---|---|
| Late ETA | The carrier's latest ETA is after the promised date |
| Silent parcel | No carrier scan for 48 hours **(setting)** |

- **Never delayed:** shipments that are delivered, cancelled or returned.
- **Not yet shipped:** the silent parcel rule starts at the first carrier scan.
- **Promised date passed:** if the parcel is not delivered by then, it counts as late, even with no ETA or an old one.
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

**Shared incident:** 5 or more delayed parcels **(setting)** with the same carrier, location and cause within 24 hours are investigated once. More parcels can join while the incident is open, and it closes with its last case. Only weather, carrier backlog and customs holds are grouped, because address problems, failed attempts and damage belong to one parcel.

## 3. Approval

| Situation | Action |
|---|---|
| Clear cause of a kind switched on for automatic sending **(setting)**, and none of the rows below | Send automatically |
| That kind of delay is not switched on | Staff approve |
| Today's limit of automatic delay updates is reached: 5 **(setting)** | Staff approve |
| Order total is £50 or more **(setting)** | Staff approve |
| A refund or compensation is involved | Staff approve |
| Cause is not clear | Staff approve |
| Pilot mode is on **(setting)** | Staff approve every delay update |

- **Switching on gradually:** no kind of delay is automatic at first. After the pilot, an admin ticks one kind at a time: weather, carrier backlog, customs hold, failed attempt or address problem. The Settings page shows how staff have decided each kind, and whether 100 messages have been decided with 95% approved unchanged. Ending the pilot before that gives a warning but is not blocked.
- **Automatic stop:** if 3 automatic messages go wrong within 24 hours, pilot mode comes back on and staff are alerted. Wrong means the email did not arrive, was marked as spam, or failed the last check before sending.
- An automatic message that has not gone out yet, for example in quiet hours, is checked against these rules again. If it now needs approval, staff are asked.
- "Back on track" and "delivered" messages have fixed wording and are sent without approval, also during the pilot. They go only to customers who were already told about the delay.
- If staff do not respond within 1 hour **(setting)**, the holding message is sent and the approval stays open. This is off at first **(setting)** and always off during the pilot.
- If the parcel changes while a message waits for approval, that approval is withdrawn and the agent prepares a new message.
- Staff may edit a message, but it must keep the order number, give the carrier's date if there is one and no other, and mention no refund.
- If staff reject a message, they take over the case and the agent sends nothing more on it.
- The agent never promises or issues a refund.
- All amounts are in British pounds (GBP).
- The high-value amount stays at £50 during the pilot. After the pilot, an admin raises it to £150 if staff approved at least 95% of 100 or more messages unchanged. It never changes automatically.

## 4. Contacting customers

- **Channel:** email, sent through Resend. Each ticket has its own private reply address, so an answer always reaches the right ticket.
- **Quiet hours:** 9pm to 8am **(setting)**, in the customer's time zone. Messages wait until 8am and are checked again before sending.
- **Limit:** 3 messages per delivery **(setting)**. The final "delivered" message does not count. At the limit, a further delay is not announced.
- **Preferences:** if a customer has opted out of updates, the ticket is still created for staff but no message is sent. Any staff member can stop or start a customer's updates on their page, which shows who did it and when. Stopping them also withdraws a message waiting for approval. Staff can still reply to the customer.
- **Corrected details:** staff can correct a customer's name, email, language and time zone. A new email address also applies to their existing tickets. Messages already written are not changed.
- **Language:** the customer's saved language, or English if there is none or no checked translation.
- **Off switch:** when on, no customer messages are sent. Investigation and private notes continue, and staff can still answer customers themselves.
- **Email that does not arrive, or is marked as spam:** staff take over the case. If nothing else reached the customer, they no longer count as told.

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

### Other languages

Supported besides English: French (`fr`), Igbo (`ig`), Hausa (`ha`) and Yoruba (`yo`). Fluent speakers have confirmed the wording below. After a change, a fluent speaker must check each language before it is used with real customers. Until then, and for any other language, customers get English. An admin records a checked language in the `checkedLanguages` setting. A fluent speaker checked the Igbo wording on 26 December 2026 and chose "ngwaahịa", not "ngwongwo", for the goods.

Staff see an English version beside every message in another language, so they can approve what they understand. Ticket notes are always in English.

### Email subject

English:

> Your order {orderNumber}

French:

> Votre commande : {orderNumber}

Igbo:

> Ngwaahịa ị zụrụ: {orderNumber}

Hausa:

> Odarku: {orderNumber}

Yoruba:

> Ọjà tí ẹ rà: {orderNumber}

The French, Hausa and Yoruba subjects follow the Igbo pattern, with words from the confirmed messages below. Their speakers have not seen the subjects themselves.

### French

**Delay with a new ETA**

> Bonjour {firstName}, votre commande {orderNumber} a pris du retard. Le transporteur prévoit maintenant de la livrer le {newEta}. Nous sommes désolés pour cette attente. Nous suivons la situation et vous préviendrons en cas de changement. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.

**Delay without an ETA, also used as the holding message**

> Bonjour {firstName}, votre commande {orderNumber} a pris du retard et nous cherchons à en savoir plus. Nous sommes désolés pour cette attente. Nous vous donnerons des nouvelles dès que possible. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.

**Back on track**

> Bonjour {firstName}, bonne nouvelle : votre commande {orderNumber} est de nouveau en route et devrait arriver le {newEta}. Merci de votre patience.

**Delivered**

> Bonjour {firstName}, le transporteur indique que votre commande {orderNumber} a été livrée. Nous sommes désolés qu'elle soit arrivée plus tard que prévu. Si vous ne l'avez pas reçue, répondez à cet e-mail et nous vous aiderons.

### Igbo

**Delay with a new ETA**

> Ndewo {firstName}, ngwaahịa ị zụrụ (nọmba {orderNumber}) na-egbu oge. Ụlọ ọrụ na-ebu ya na-atụ anya ugbu a iwetara gị ya na {newEta}. Ndo maka ichere a. Anyị na-eleba ya anya, anyị ga-agwakwa gị ma ọ bụrụ na ihe ọ bụla agbanwee. Ị nwere ike ịza email a ma ọ bụrụ na ị chọrọ enyemaka.

**Delay without an ETA, also used as the holding message**

> Ndewo {firstName}, ngwaahịa ị zụrụ (nọmba {orderNumber}) na-egbu oge, anyị na-achọpụtakwa ihe kpatara ya. Ndo maka ichere a. Anyị ga-agwa gị ozugbo anyị matakwuru. Ị nwere ike ịza email a ma ọ bụrụ na ị chọrọ enyemaka.

**Back on track**

> Ndewo {firstName}, ozi ọma: ngwaahịa ị zụrụ (nọmba {orderNumber}) amalitela ịga ije ọzọ, a na-atụkwa anya na ọ ga-abịarute na {newEta}. Daalụ maka ndidi gị.

**Delivered**

> Ndewo {firstName}, ụlọ ọrụ na-ebu ngwaahịa kwuru na e wetarala gị ngwaahịa ị zụrụ (nọmba {orderNumber}). Ndo na ọ bịarutere mgbe oge a tụrụ anya ya gachara. Ọ bụrụ na i nwetaghị ya, zaa email a, anyị ga-enyere gị aka.

### Hausa

**Delay with a new ETA**

> Sannu {firstName}, odarku mai lamba {orderNumber} ta yi jinkiri. Kamfanin jigilar kaya yanzu yana sa ran kawo ta a ranar {newEta}. Muna ba ku haƙuri saboda jiran. Muna bibiyar lamarin kuma za mu sanar da ku idan wani abu ya canza. Kuna iya amsa wannan imel idan kuna buƙatar taimako.

**Delay without an ETA, also used as the holding message**

> Sannu {firstName}, odarku mai lamba {orderNumber} ta yi jinkiri kuma muna bincike kan lamarin. Muna ba ku haƙuri saboda jiran. Za mu sanar da ku da zarar mun sami ƙarin bayani. Kuna iya amsa wannan imel idan kuna buƙatar taimako.

**Back on track**

> Sannu {firstName}, albishir: odarku mai lamba {orderNumber} ta ci gaba da tafiya kuma ana sa ran isowarta a ranar {newEta}. Mun gode da haƙurinku.

**Delivered**

> Sannu {firstName}, kamfanin jigilar kaya ya nuna cewa an kai muku odarku mai lamba {orderNumber}. Muna ba ku haƙuri saboda ta iso a makare. Idan ba ku same ta ba, ku amsa wannan imel kuma za mu taimaka muku.

### Yoruba

**Delay with a new ETA**

> Ẹ n lẹ́ {firstName}, ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń pẹ́. Ilé-iṣẹ́ tó ń gbé e ń retí báyìí láti gbé e dé ní {newEta}. Ẹ jọ̀ọ́, ẹ má bínú fún ìdúró yìí. A ń mójú tó o, a ó sì jẹ́ kí ẹ mọ̀ bí ohunkóhun bá yí padà. Ẹ lè fèsì sí ímeèlì yìí bí ẹ bá nílò ìrànlọ́wọ́.

**Delay without an ETA, also used as the holding message**

> Ẹ n lẹ́ {firstName}, ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń pẹ́, a sì ń wádìí ohun tó fà á. Ẹ jọ̀ọ́, ẹ má bínú fún ìdúró yìí. A ó jẹ́ kí ẹ mọ̀ ní kété tí a bá mọ̀ sí i. Ẹ lè fèsì sí ímeèlì yìí bí ẹ bá nílò ìrànlọ́wọ́.

**Back on track**

> Ẹ n lẹ́ {firstName}, ìròyìn ayọ̀: ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń bọ̀ lọ́nà padà, a sì ń retí pé yóò dé ní {newEta}. Ẹ ṣeun fún sùúrù yín.

**Delivered**

> Ẹ n lẹ́ {firstName}, ilé-iṣẹ́ tó ń gbé ọjà sọ pé wọ́n ti gbé ọjà tí ẹ rà (nọ́ńbà {orderNumber}) dé ọ̀dọ̀ yín. Ẹ jọ̀ọ́, ẹ má bínú pé ó pẹ́ ju bí a ti retí lọ. Bí ẹ kò bá tíì rí i gbà, ẹ fèsì sí ímeèlì yìí, a ó sì ràn yín lọ́wọ́.

## 6. Closing a case

- **Delivered:** send the delivered message, solve the ticket, and close the case.
- **Delivered before any message was sent:** close the case without contacting the customer.
- **Back on time:** if the latest ETA is no longer late, send the back on track message only if the customer was already told about the delay. Then solve the ticket and close the case. A later slip opens a new case. While the carrier gives no date, wait instead of sending this message.
- **Cancelled or returned:** close the case and send nothing. If a ticket exists, add a private note and solve it.
- **Customer replies, or writes a new email about the delay:** staff take over, and the agent sends nothing more on that case. Out-of-office answers do not count: they are kept as a note. New emails are matched by the customer's address, if written after the delay was found. Emails from anyone else become a ticket for staff. So does one whose address may be forged, with a warning, and it does not stop the agent. One email covers all of that customer's late parcels.
- **Staff reply to the customer, or press Take over on the case:** staff take over. A private note does not change anything.
- **Solved by staff in the dashboard:** close the case. It is not reopened for the same delay, only if the ETA changes again.

If staff have taken over a case, the agent still closes it when the parcel is delivered, cancelled or returned, but sends no message. It adds a private note and leaves the ticket for staff to solve. The ticket is also left open if the customer wrote last or an email did not arrive.

## 7. Customer data

The project owner confirmed these limits on 25 December 2026.

- **Closed cases:** 12 months after closing, the messages and ticket are deleted. The dates, cause and result stay for reporting.
- **Customers:** their name and email are removed once they have had no order, ticket or late parcel for 12 months. A customer who still orders keeps their record.
- **Emails from people who are not customers:** their ticket is deleted 12 months after it was solved.
- **Raw webhook data:** deleted after 30 days.
- **Deletion requests:** an admin can delete one customer's personal data from their page, at any time. This removes their name, email, tickets, messages, tracking numbers and the carrier's notes, and closes their open cases without a message. The parcel is deleted from 17TRACK too. It cannot be undone.
- **What stays after a deletion:** order numbers, what was ordered, amounts, dates and results, without a name, because the shop's accounts need them.
- **Resend's copies:** Resend deletes all emails after 30 days and offers no way to delete one sooner. If a customer wants that, ask its support team for a legal erasure, using the email IDs shown on the deleted customer's page.
- **Claude:** send only what the investigation needs, never the customer's name, email address, order number or tracking number. The system fills in the name and order number afterwards.
