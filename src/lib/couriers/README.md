# Courier integrations

One courier is handled by a person today: someone hands over the parcels,
writes the tracking number on the shipment screen, and updates the status
from what the courier says. `manual.ts` is that, written down.

An automated courier is a second implementation of `CourierAdapter` in
`types.ts` and nothing else. Register it in `index.ts`, then switch
`apiEnabled` on for that provider — until someone does, the provider stays
manual, which is the safe default.

## The rule that does not bend

A courier reports what it observed. **We** decide what it means.

`COURIER_CANNOT_ASSERT` holds `DELIVERED`, `RETURNED` and `CANCELLED`. A feed
may never set those, and `mapStatus` must return `null` for any code it does
not recognise rather than guessing a near match. DELIVERED makes commission
accrue and money expected from the courier; RETURNED reverses it. Moving
money because of a string we do not understand is the one failure that cannot
be undone with an apology, so both stay a human decision taken against the
courier's own statement.

In-transit statuses (`SHIPPED`, `OUT_FOR_DELIVERY`, `FAILED_DELIVERY`) move no
money and may be applied automatically — through the normal transition
machine in `shipping-workflow.ts`, never by writing the column directly.

## LogesTechs — built

`logestechs.ts`, against their API documentation (v. 9-6-2026).
Base `https://apisv2.logestechs.com/api`. Authentication is the account email
and password in each request body, not a token, so we have to be able to send
them back: they are stored in `DeliveryProvider.apiCredentials`, encrypted at
rest (AES-256-GCM, key `APP_ENCRYPTION_KEY` from the environment only), written
through `/api/delivery-providers/[id]/credentials` and never returned by any
endpoint. Without the key, saving is refused rather than stored in the clear.

| What | Their endpoint |
|---|---|
| Create shipment | `POST /ship/request/by-email` |
| City id for an address | `GET /addresses/cities?search=` |
| One package's status | `GET /guests/packages/status?barcode=` |
| AWB labels | `POST /guests/{companyId}/packages/pdf` |
| Cancel | `PUT /guests/{companyId}/packages/cancel?barcode=` |

Two details of their contract worth keeping in mind: their `cod` is the
amount **including** delivery, which is exactly our COD; and their
`invoiceNumber` is the merchant's own order number, so our `merchantRef`
goes there — it is the key their statement comes back with, and the key
matching reads.

### Status mapping

`LOGESTECHS_STATUS` maps their codes only where the meaning is unambiguous.
Their driver-assignment, shelf and partner-transfer codes say where the
parcel is inside *their* operation, not what has happened to it from our
side, so they map to `null` and nothing is applied. `DELIVERED_TO_RECIPIENT`
and `RETURNED_BY_RECIPIENT` do map, but `COURIER_CANNOT_ASSERT` still refuses
to apply them automatically: those two decide whether money is owed, and a
person confirms them against the statement.

`PARTIALLY_DELIVERED` is deliberately `null` until Stage 9 — a partial
delivery needs the amount actually collected, and guessing it would settle
the wrong figure.

### Turning it on

The adapter registers itself only when every required variable is set;
otherwise the provider stays manual rather than failing at the first call.

```
LOGESTECHS_EMAIL=
LOGESTECHS_PASSWORD=
LOGESTECHS_COMPANY_ID=
LOGESTECHS_SENDER_NAME=
LOGESTECHS_SENDER_PHONE=
LOGESTECHS_SENDER_BUSINESS=      # optional
LOGESTECHS_ORIGIN_ADDRESS=
LOGESTECHS_ORIGIN_ADDRESS2=      # optional
LOGESTECHS_ORIGIN_CITY_ID=       # from GET /addresses/cities
LOGESTECHS_SERVICE_TYPE_ID=      # optional, as their account was set up
LOGESTECHS_VEHICLE_TYPE_ID=      # optional
LOGESTECHS_PARCEL_TYPE_ID=       # optional
LOGESTECHS_BASE_URL=             # optional override
```

Then set the provider's `code` to `LOGESTECHS` and turn `apiEnabled` on for
it. Until someone does both, it is handled manually.

### Statuses: the API, not a webhook

There is no webhook. The owner cancelled it on 2/11 («الغي الويب هوك»): the
worker polls `GET /guests/packages/status` per barcode
(`jobs/definitions/sync-courier-status.ts`) and every word goes through
`apply-event.ts`. `/api/webhooks/couriers/[token]` stays only to answer 410
to a courier that was given the old link; the card that minted it, its route
and its token are gone. The three `DeliveryProvider.webhook*` columns are still
in the schema (no migration with the cancellation) and nothing reads them.

### The courier's city id for a governorate

Their API field is `cityId`, and Basha works at region level
(«دمشق - دمشق - دمشق» is intended). The number sent for a parcel is, in this
order (`city-id.ts`, used by the press, the warning before it and the Excel
file alike):

1. the number **typed** on the fees screen («رمزها عند الشركة») — it wins, except
   a number their list holds as a Region Id and as no city's (3003 for السويداء,
   `places.ts` `isRegionIdOnly`): that is not a place a parcel can go to, so it
   counts as not typed and the box says the system ignores it, naming the city
   used INSTEAD — the default of the box's own row, whichever Region Id was
   typed. A number the list does not know at all, and any number for a courier
   we hold no list for, still wins. To take a typed number back, empty the box
   and press «تحديث»: the screen then sends `courierCityId: null`, which clears
   it (a row that never held a number sends nothing);
2. else the courier's **own list** (`reference/couriers/basha-villages.json`,
   read by `places.ts`): within their region of the same name, the city named
   like the governorate («السويداء» 445153, not «مدينة السويداء» 566117), else
   «مدينة <governorate>» (دير الزور: the one built as a placeholder, 949546),
   else the governorate's only city — spelling folded (إدلب = ادلب), exact
   equality, never a guess;
3. else nothing, and the press refuses the parcel by name (`NO_COURIER_CITY`).

Which courier the list belongs to is decided in one place,
`places.ts` `courierListKey`: the courier whose code is `BASHA`, **or** whose
platform (`adapterCode`, else `code`, as `adapterFor` reads it) is LogesTechs.
The code alone is not enough — on production the Basha row was named by the
legacy import: code `LEG-1`, adapter LogesTechs (settings shows «LEG-1 ·
LogesTechs»). The other legacy rows (LEG-2, LEG-3, manual ones) get no list.
Every caller passes the courier's code and adapter code together.

## Bosta (Egypt) — built

`bosta.ts`, against their published API reference (docs.bosta.co, `api.yaml`, read 26/12/2026).
Base `https://app.bosta.co/api/v2`. Authentication is an API key sent **raw** in the
`Authorization` header (no «Bearer»). The key is entered on the courier's own account
screen (`/settings/couriers` → «إدخال الحساب»), stored encrypted in
`DeliveryProvider.apiCredentials` as `{ platform: 'BOSTA', apiKey, businessLocationId?, baseUrl? }`
and never returned. There is **no environment fallback**. `baseUrl` is accepted only as
https on a `bosta.co` host (`bostaBase`): the key and the customer's address go wherever it points.

| What | Their endpoint |
|---|---|
| Create a parcel (type 10 = Send) | `POST /deliveries?apiVersion=1` |
| One parcel's state | `GET /deliveries/business/{trackingNumber}` |
| Cancel | `DELETE /deliveries/business/{trackingNumber}/terminate` (needs a «Full Access» key) |
| Account test (read-only) | `GET /pickup-locations` |

Their `cod` is what the driver collects — our COD as the order says it. `businessReference`
is our order number.

### A write that may have been done

Only a clear no (a 4xx, or their envelope's `success: false`) releases the press's claim. A
timeout, a connection dropped after the request left, a 5xx (their CDN answers 502/504), a 200
we cannot read and a 200 with no tracking number are all marked «outcome unknown», so nobody
presses the order into a second parcel. «No address» / «connection refused» never left this
machine and are a plain failure.

### Addressed by district, not governorate

Bosta refuses a parcel without one of **their** districts (`dropOffAddress.districtId`).
So an Egyptian order's «المنطقة» is picked from their list on the confirmation screen
(`delivery-area.ts`, country `EG`), the order keeps `bosta:<districtId>` in
`deliveryAreaRef`, and the press sends that id (`bosta-places.ts`). An order whose area
was typed free is refused before any claim or call (`NO_COURIER_AREA`).

The list is `reference/couriers/bosta-districts.json`, a snapshot of their **public**
`GET /api/v2/cities/getAllDistricts` (no key), kept to districts with
`dropOffAvailability`. Their «الساحل الشمالي» (EG-03) is offered under «مطروح»; their
«شمال سيناء» has no district they deliver to. To refresh: fetch that endpoint and rebuild
the file in the same shape (`{id, code, name, nameAr, districts:[{id, name, nameAr, zoneAr}]}`).

### Status mapping

`BOSTA_STATUS` reads their `state.code` only on a parcel they name as a **Send** (type 10).
The same number means something else on a parcel coming back (41 is «out for return» on a
return), so any other type — or a missing one — is stored prefixed (`T20-41`, `T?-41`) and
maps to null. 45/46/48/49 (delivered, returned, terminated, cancelled) map, but
`COURIER_CANNOT_ASSERT` still refuses to apply them automatically. 47 «Exception» is
FAILED_DELIVERY.

### Not built yet

Reading their statement / cash-cycle export FILE (a dashboard export, no API — matching reads LogesTechs' file words only), their
own AWB PDF (`POST /deliveries/mass-awb` — we print ours), and webhooks (the poll asks
every two minutes, as for LogesTechs).


## A missing statement in the sequence — checked (item هـ, 27/12)

The owner's board: «كشف ناقص بالتسلسل — افحص أول إذا ربط الشركة بيعطي قائمة الكشوفات. إذا نعم: نزّلها لحالها
كمسودة، والاعتماد بيضل لشخص. إذا لا: اكتب هالشي بالطلب واكتفي بتنبيه «كشف ناقص؟».»

**Answer: no.** Nothing in our links can ask a courier for its statements, so nothing is downloaded and no draft is made.
`CourierAdapter` (`types.ts`) is `createShipment`, `fetchEvents`, `cancelShipment` and `mapStatus` only, and the
registered platforms are LogesTechs, Bosta and manual (`index.ts`):

| Courier | What our link asks | A list of statements? |
|---|---|---|
| LogesTechs | create a shipment, a city id, one package's status, AWB labels, cancel (the endpoints we built from, in the table above) | **No** endpoint we use or know of. A statement reaches us as the file they send, imported by a person. To be confirmed with them (BACKLOG MS-1). |
| Bosta (مصر) | create a parcel, one parcel's state, terminate, the account test (`pickup-locations`) | **No.** Their cash cycle is a dashboard export (a file) and their e-wallet; no public API for it was found. |
| Manual couriers (أبو طلال…) | nothing — no link | No. |

So a missing statement is caught the way the board allows: the «كشف ناقص؟» kind of the «الفروقات» box
(`differences-box.ts`, item د) lists the delivered orders no statement names after the owner's number of days, counts
them on the home page and in the daily alert, and its button marks «طالِب الشركة به» on the order (a mark only —
nothing is sent to the courier). Its limits, as shipped:

- **off until the owner turns it on**: the box's switch and the days number in «قواعد المال ← صندوق «الفروقات»»
  (an empty number keeps this kind off; the 7 on the card is a hint, not a default);
- only couriers that already sent this store at least one statement — a courier whose FIRST statement never comes is
  not flagged (BACKLOG MS-2);
- at most 500 orders per read, oldest first (the box says when it stopped short);
- it names orders, never which statement is missing.

A statement's number is typed by a person (`reference`, free text), and the import form sends no period, so a gap in
the numbers or the dates is not a signal we can read reliably.

If a courier later gives a statement-list endpoint, the board's «إذا نعم» path is a job that downloads each new one
AS A DRAFT — a new method on `CourierAdapter`, behind a switch that ships off. A draft must name no order (today
`namedOnAStatement` and the box read every statement whatever its status) and settle nothing (the clean-line
settlement must skip it) until a person approves it.
