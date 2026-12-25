# Haze website — Phase 1

A staff web app for Haze shops built from plain **HTML, CSS and JavaScript**. Every setting, account and record is stored in **one Google Spreadsheet called "Website Settings"**. A small Google Apps Script attached to that sheet acts as the server.

It costs nothing to run. The site can be hosted on GitHub Pages and the data lives in Google Sheets.

```
haze/
├── index.html              the page (loads everything below)
├── manifest.json, sw.js    let phones install it as an app
├── icons/                  home-screen icons
├── css/style.css           all styling
├── js/config.js            ← the ONLY file you edit per copy of the site (API_URL)
├── js/app.js               core: login, menus, notifications, users, settings, kiosk
├── js/modules/
│   ├── transfer.js         MODULE: product transfer
│   └── schedule.js         MODULE: schedule & attendance
├── backend/Code.js         the server — paste into Apps Script as Code.gs
└── demo/                   demo mode only (runs without a spreadsheet)
```

---

## 1. Try the demo first

Open `index.html` while `API_URL` in `js/config.js` is empty. The app then runs in **demo mode**: the backend runs inside your browser with sample data.

| Login | Password | Role |
|---|---|---|
| Maya | 1234 | owner, all stores |
| Lee | 1234 | manager, Haze Maple Ridge only |
| Sam | 1234 | supervisor, Haze Abbotsford |
| Priya, Jordan, Alex, Nora | 1234 | staff |

The demo runs in multi-store mode.

For the shared tablet, use key `demo` with PINs 1111 (Maya), 2222 (Sam), 3333 (Priya), 4444 (Jordan) and 5555 (Alex).

---

## 2. Go live (about 15 minutes)

### Step 1 — Spreadsheet + backend
1. Create a Google Sheet and name it **Website Settings**.
2. Open **Extensions → Apps Script**. Delete what is in `Code.gs`, then paste the whole of `backend/Code.js`. Save.
3. Choose the **setup** function in the toolbar and click **Run**. Allow the permissions when Google asks.
   This creates all the tabs, the default settings, the store list, and a first manager account: **admin / admin123**.
4. Click **Deploy → New deployment → type: Web app**.
   - Execute as: **Me**
   - Who has access: **Anyone**
   Click **Deploy**, then copy the **Web app URL** (it ends in `/exec`).

### Step 2 — Connect the site
Open `js/config.js` and paste the URL:
```js
window.HAZE_CONFIG = { API_URL: 'https://script.google.com/macros/s/XXXX/exec', APP_NAME: 'Haze' };
```

### Step 3 — Host it (free) on GitHub Pages
1. Create a GitHub repository, for example `haze-app`, and upload every file in this folder.
2. Go to **Settings → Pages → Branch: main / root → Save**.
3. The site appears at `https://<your-username>.github.io/haze-app/` after about a minute.

### Step 4 — First login
Log in as **admin / admin123**. Then:
- **My Account → change the password.**
- **Users & PINs**: add staff, their roles and their clock-in PINs.
- **Settings**: set the time zone, WhatsApp number, attendance rules and so on.

> **When you change Code.gs later:** use **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. This keeps the same URL. Afterwards, run `setup` again so any new settings are added. It never deletes data.

---

## 3. Add to the home screen (iPhone & Android)

- **iPhone (Safari):** open the site, tap **Share**, then **Add to Home Screen**.
- **Android (Chrome):** tap **⋮**, then **Install app** (or **Add to Home screen**).

The app opens full-screen with the Haze icon. It is an installable web app (PWA): `manifest.json` provides the icon and name, and `sw.js` makes it load fast.

---

## 4. The spreadsheet (one sheet, many tabs)

| Tab | What it holds |
|---|---|
| **Settings** | `key / value / description`. Module on/off switches and every rule. Editable in the sheet or in the app. |
| **Users** | Accounts: name, password, PIN, role (`staff`, `supervisor`, `manager`), active, phone |
| **Sessions** | Login tokens (logins expire after `session.hours`) |
| **Stores** | Store list used by the transfer module |
| **Transfers** | Product transfers and their codes |
| **Shifts** | Schedule (`draft`, `published`, `cancelled`) |
| **Punches** | Every punch in and punch out. Corrections void the old row and add a new one. Rows older than 6 months move to the archive spreadsheet. |
| **Requests** | Swaps, offers, open-shift pick-ups, time off, availability, missed-punch and correction requests, supervisor flags |
| **Notifications** | In-app notifications |
| **Posts** | Announcements, shift instructions, handover notes, incident reports |
| **Audit** | Who did what, when and why |

**Adding people straight in the sheet is fine.** Type a name, a password, a role and `TRUE` for active, and leave `id` blank. The app fills in the id and replaces the plain password with a hash the first time it is used. The same happens for PINs.

---

## 5. Modules (turn systems on and off)

Each system is a module with a switch in the **Settings** tab:

| Setting | Module |
|---|---|
| `module.transfer` | Product transfer |
| `module.schedule` | Schedule & attendance |

Set a module to `FALSE` and it disappears for everyone, and its server actions are refused. Set it back to `TRUE` to bring it back. No data is lost.

---

## 6. Features

### Product transfer (`module.transfer`)
- Choose the From and To stores, add products with **cartons** and **singles**, plus notes.
- Get a transfer code such as `HZ-7K2PQ` and tap **Send code on WhatsApp**. This opens WhatsApp with the full message ready, addressed to `whatsapp.number`.
- The receiving store opens **Find / Receive Transfer**, types the code, and taps **Mark as received**. The sender is notified.
- View history and filter by status. Export to CSV. The sender or a manager can cancel a transfer before it is received.

> **About WhatsApp:** Sending a WhatsApp message automatically with no tap needs the paid WhatsApp Business API (for example Meta Cloud API or Twilio). Phase 1 uses free `wa.me` links: the message opens pre-written and the person taps Send.

### Schedule & attendance (`module.schedule`)

**Staff**
- **Time Clock:** punch in and out (with the GPS lock), see the current status and next shift, and use **Report a missed or wrong punch**. Duplicate punch-ins and punch-outs without a punch-in are blocked.
- **Time Off:** request time off and see the status of each request.
- **Notifications:** published or changed schedules, time-off and correction decisions. Upcoming-shift reminders for the next 24 hours.

**Supervisor**
- **Team Schedule:** coverage, open shifts and conflicts. Supervisors can assign shifts only if `supervisor.canAssignShifts` is TRUE.
- **Requests & Approvals:** add recommendations on time-off and punch-correction requests (managers decide).
- **Attendance Review:** the team's exceptions for the week, per-person punches, and **Flag a problem** (managers are notified).
- The **Team Board** (announcements, shift instructions, handover notes, incident reports).
- **Restrictions:** supervisors cannot change any attendance record (including their own), cannot review requests about themselves, cannot see or change settings or wages, and cannot delete records. Nobody can delete records.

**Manager**
- **Schedule Management:** add and edit shifts, repeat weekly for up to 12 weeks, copy last week (as a template), publish the week (staff are notified), and cancel shifts. Conflict warnings cover time off, availability, shop hours and overlaps (overlaps are blocked). Shows hours per person.
- **Employee Attendance:** add, edit or void punches. A reason is always required. The original stays on record, crossed out, and every change appears in **Change history**.
- **Requests & Approvals:** handle every request type.
- **Attendance Reports:** daily, weekly, working hours, late and absence, and scheduled vs actual. Each exports to CSV, which opens in Excel. Reports cover the last 6 months (older attendance is archived).
- **Settings:** shop hours, grace period, early and late punch rules, supervisor permissions, phone clock-in on/off, the kiosk key, transfer emails, and how many months to keep before archiving.
- **Users & PINs:** add people, change roles, reset passwords and PINs, and turn accounts off.

**Shared tablet (kiosk)**
1. Set `kiosk.key` in Settings, for example `shop-tablet-7731`.
2. On the shop tablet, open the site, tap **Shared tablet clock-in (PIN)** and enter that key once.
3. Staff tap their PIN, then Punch in or Punch out.
   Changing `kiosk.key` turns off every tablet that used the old key.

**Business rules enforced by the server**
- One person cannot have two active shifts. Duplicate punch-ins are blocked.
- A punch-out without an active shift is blocked; it must go through a correction.
- **Hours worked** = time from punch in to punch out. (Breaks are not tracked.)
- Staff cannot edit attendance. Corrections need a reason and create an audit record, and the original punch is never overwritten.
- Only managers approve final attendance corrections.
- All times use `site.timezone`.
- An open shift older than `attendance.autoCloseHours` counts as a missed punch-out, so the next day's punch-in still works.

---

## 7. Duplicate the whole site (for another shop)

1. In Google Drive, right-click **Website Settings → Make a copy**. The script is copied with it.
2. Open the copy, then **Extensions → Apps Script → Deploy → New deployment → Web app** and copy the new URL.
3. In the copy's **Users** tab, delete the old rows and add the new shop's manager (name, password, `manager`, `TRUE`). Clear **Punches, Shifts, Requests, Notifications, Posts, Sessions, Audit** and **Transfers**, keeping the header rows.
4. Copy the website: on GitHub use **Use this template** or **Fork**, or upload the folder to a new repository.
5. Put the new URL in that copy's `js/config.js` and change `site.name` in the new Settings tab.

Each copy is fully separate: its own sheet, its own staff and its own link.

---

## 8. Adding a new system (module) — step by step

Example: a **"Cash count"** module.

### A. Backend (`backend/Code.js`, i.e. Code.gs)
1. **Add a tab and its columns** to `TABS`:
   ```js
   CashCounts: ['id', 'date', 'store', 'amount', 'userId', 'created'],
   ```
2. **Add an on/off switch** to `DEFAULT_SETTINGS`:
   ```js
   ['module.cash', 'TRUE', 'Cash count module on/off'],
   ```
3. **Write the handlers.** Each receives `(payload, user)` and returns plain data. Use the helpers:
   - `read_('CashCounts')` returns all rows as objects (each has `_row`).
   - `append_('CashCounts', obj)` adds a row. `update_('CashCounts', obj)` saves a changed row.
   - `nowLocal_()` gives the shop time, `id_('CC')` a new id, `err_('message')` a friendly error.
   - `audit_(user, 'cash.save', {...})` logs the action. `notify_(userId, text)` sends an in-app notification.
   ```js
   function cashSave_(p, u) {
     if (!(Number(p.amount) >= 0)) throw err_('Enter an amount.');
     var r = { id: id_('CC'), date: nowLocal_().slice(0, 10), store: p.store, amount: String(p.amount), userId: u.id, created: nowLocal_() };
     append_('CashCounts', r);
     audit_(u, 'cash.save', { id: r.id, amount: r.amount });
     return r;
   }
   function cashList_(p, u) { return read_('CashCounts').slice(-50).reverse(); }
   ```
4. **Register routes** in `ROUTES`. `role` is the minimum role, `module` links the routes to the switch, and `write: true` makes concurrent saves safe:
   ```js
   'cash.save': { fn: cashSave_, role: 'staff', module: 'cash', write: true },
   'cash.list': { fn: cashList_, role: 'supervisor', module: 'cash' },
   ```
5. Save, **Deploy → Manage deployments → New version**, then run `setup` once to create the tab and the setting.

### B. Front end
1. Create `js/modules/cash.js`:
   ```js
   (function () {
     var A = window.App, esc = A.esc;
     A.module({ id: 'cash', title: 'Cash count' });          // id = the part after "module."
     A.page({
       id: 'cash', title: 'Cash Count', icon: '💵', group: 'Me', module: 'cash', role: 'staff',
       render: function (el) {
         el.innerHTML = '<form class="card" id="f"><label class="f">Amount<input name="amount" type="number" step="0.01" required></label>' +
                        '<button class="btn primary" id="b">Save</button></form>';
         A.$('#f', el).onsubmit = function (e) {
           e.preventDefault();
           A.busy(A.$('#b', el), function () { return A.api('cash.save', A.form(e.target)).then(function () { A.toast('Saved'); }); });
         };
       }
     });
   })();
   ```
   Page options: `group` is one of `Me`, `Team`, `Transfers`, `Admin` or `Account` (the section on the home screen). `role` is the minimum role. An optional `sub` adds a subtitle on the tile. An optional `homeCard(el)` on the module adds a card to the home screen.
2. Add it to `index.html` next to the other modules:
   ```html
   <script src="js/modules/cash.js"></script>
   ```
3. Add `'js/modules/cash.js'` to the `FILES` list in `sw.js`, and change `CACHE = 'haze-v1'` to `'haze-v2'` so phones pick up the update.
4. *(Demo mode only)* nothing else is needed. The demo runs the same `backend/Code.js`.

**Front-end helpers:** `A.api(action, payload)`, `A.toast(msg)`, `A.modal(title, html, onMount)`, `A.ask(title, text, opts)`, `A.form(el)`, `A.busy(button, fn)`, `A.table(head, rows)`, `A.csv(filename, rows)`, `A.weekNav(el, start, onChange)`, `A.can('manager')`, `A.fmtDay / fmtTime / hrs`, and `A.esc()`. Always escape text you insert.

---

## 9. Settings reference

| Key | Default | Meaning |
|---|---|---|
| site.name | Haze | App name |
| site.timezone | America/Vancouver | Shop time zone |
| module.transfer / module.schedule | TRUE | Module switches |
| whatsapp.number | (blank) | Receives transfer codes; digits with country code, e.g. 16045551234 |
| shop.open / shop.close | 09:00 / 22:00 | Used for schedule warnings |
| schedule.positions | Cashier,Stock,… | Position suggestions |
| attendance.graceMins | 5 | Late / early-leave grace |
| attendance.earlyPunchMins | 15 | Earliest punch-in before a shift |
| attendance.blockEarlyPunch | TRUE | Enforce the rule above |
| attendance.allowUnscheduled | TRUE | Allow punch-in with no shift |
| attendance.autoCloseHours | 16 | Open shift older than this counts as a missed punch-out |
| supervisor.canAssignShifts | FALSE | Supervisors may edit the schedule |
| clock.allowMobile | TRUE | Staff may punch in from their phone |
| kiosk.key | (blank) | Shared-tablet key (blank = kiosk off) |
| session.hours | 720 | Login length (30 days) |

---

## 10. Good to know

- **Security:** passwords and PINs are stored as salted SHA-256 hashes, and every action is checked on the server by role. Only share the spreadsheet with people who should see all the data, because anyone with edit access to the sheet can change anything.
- **Speed and size:** Apps Script answers in about 1–2 seconds. Google Sheets comfortably handles one shop's records for years. If a tab passes about 50,000 rows, archive old rows to another sheet.
- **Push notifications:** phase 1 has in-app notifications (bell icon and badge). Phone push notifications can be added later.
- **Mobile clock-in:** "authorised mobile clock-in" means a logged-in staff member on their own phone. Turn it off with `clock.allowMobile = FALSE` to force the shop tablet.

---

## 11. Multi-store mode (new in v1.1)

The same app can run **one shop** (as before) or **many shops** from one spreadsheet.

**Turn it on:** Settings → `multistore.enabled` = TRUE. Turn it off and everything behaves exactly like the single-store version.

### Stores
- **Admin → Stores** lists every store (the **Stores** tab in the sheet). For each store you set:
  **opening hours** (24 hours, 16 hours, 10 hours or any custom range; closing after midnight is fine), **phone**, **email**, **address**, and a **WhatsApp number for transfer codes**.
- Only an **all-stores manager** can add stores. A store manager can edit their own store's details.
- Store names can't be changed after creation, because old records use the name. To replace a store, turn it off and add a new one.

### Staff per store
- In **Users & PINs**, tick the stores each person works at, or **All stores** for an owner or area manager. Someone can belong to two or more stores.
- The **Users** tab stores this in the `stores` column (blank or `ALL` = all stores; otherwise a comma list such as `Haze Abbotsford, Haze Maple Ridge`).

### Who sees what
| Person | Sees |
|---|---|
| Owner / area manager (All stores) | Every store, with a switcher at the top (one store, or all at once). Can change Settings and add stores. |
| Manager of Abbotsford only | Only Abbotsford: schedule, staff, attendance, approvals, reports. |
| Manager of two stores | Both stores, with a switcher to look at one or both. |
| Supervisor | Their store(s), with the same limits as before. |
| Staff | Their own shifts at every store they work at, plus open shifts at their stores. |

- Shifts belong to a store. People can only be booked at stores they are assigned to.
- When staff punch in, the app records **which store** they are at: from their shift, their only store, or a store picker on the Time Clock. A shared tablet is set to one store during kiosk setup.
- One person still can't have two active shifts, even at different stores.
- Each store's **opening hours** are checked on the schedule: shifts outside them get a warning.
- The Working hours report for a single store shows each person's total hours plus an "At this store" column.
- Team Board posts go to the selected store, or to all stores for an owner.

### Transfers (shared by all shops)
- The full transfer history (one list for all shops, filter by status and store) is **for managers only**. Staff open a single transfer by typing its code.
- **Email:** when a transfer is created, the **receiving store gets an email** with the code and product list. When it's received, the **sending store gets an email**. This uses each store's email on the Stores page; turn it off with `transfer.emailStores` = FALSE. Emails are sent from the Google account that owns the script, for free, up to about 100 a day on a normal Gmail account (more on Google Workspace).
  After updating `Code.gs`, run `setup` once so Google asks for the new **send email** permission.
- **WhatsApp:** the code goes to the receiving store's WhatsApp number if it has one, otherwise to `whatsapp.number`.
- **Export:** Transfers → **Export** gives three choices: **Download CSV**, **Share / save to Files** (best for phones and the home-screen app on iPhone), or **Copy as table** to paste into Excel or Google Sheets. The export includes every matching transfer, one row per product, with Cartons and Singles columns.

### Upgrading from v1.0
Paste the new `Code.gs`, deploy a new version, and run `setup`. New columns are added to the existing tabs automatically, and no data is lost. Then upload the new website files, and in Settings turn on `multistore.enabled` and assign stores to people.

### No pay or payroll features (v1.1)
The app tracks **hours worked** only: time from punch in to punch out. There are no timesheets, pay periods, overtime flags or break tracking. Old rows for those settings in an existing sheet are ignored and hidden, and an old **Timesheets** tab can be deleted.

---

## 12. Version 1.2: built for 15 shops

### Removed
- **Breaks.** Staff only punch in and out. Old break punches in an existing sheet still display, but no new ones can be made.
- **The Live Attendance page.** Managers use **Employee Attendance** instead, which shows "not in yet", late and missed punches for the week.

### Nightly archive (keeps the sheet small and fast)
Every night at about 3 AM, rows older than **archive.months** (default **6**) move out of the main sheet:

| Tab | What happens to rows older than 6 months |
|---|---|
| Punches, Requests, Posts, Notifications, Audit (logs) | Moved to an archive spreadsheet (pending requests always stay) |
| Sessions (logins) | Expired logins are deleted |
| **Shifts, Transfers, Users, Stores, Settings** | **Always stay in the main sheet** |

- Archive files are created automatically in the script owner's Google Drive, one per year, named **"Haze Archive 2027"** and so on, with the same tabs and columns. Nothing is lost.
- The Settings row **archive.lastRun** shows when the last archive ran and how many rows moved.
- Attendance screens and reports cover the last 6 months. Older dates show a message pointing to the archive.
- `setup` installs the nightly schedule automatically. You can also run `nightlyArchive` by hand from the Apps Script editor at any time.
- To check the schedule, open Apps Script → **Triggers** (the clock icon). There should be one daily trigger for `nightlyArchive`.

### Faster with many users
- **Users, Settings and Stores are remembered for 5 minutes** between requests, so most actions read less from the sheet. Changes made in the app apply straight away. Changes typed **directly into the sheet** can take up to 5 minutes to appear.
- Before changing a row, the app checks it is still the right record. If rows were moved by hand, it finds the record again instead of overwriting the wrong row.
- Phones check for new notifications every 5 minutes, and only while the app is open on screen.

### Transfer emails
- `transfer.emailStores` emails the receiving store when a transfer is created.
- `transfer.emailOnReceive` also emails the sending store when it's received. Turn this off to halve the number of emails.
- A free Gmail account can send about 100 emails a day; Google Workspace allows much more. For 15 shops, a Workspace account is recommended to own the sheet.

### Upgrading to v1.2
1. Paste the new `Code.gs`, save, and run **setup**. Allow the new permissions (Drive for archive files, and triggers). This also schedules the nightly archive.
2. **Deploy → Manage deployments → ✏️ → New version → Deploy.**
3. Upload the new website files (keep your `js/config.js`).

---

## 13. Version 1.3

### GPS lock for phone punches
- Each store can have a **location** (latitude and longitude) and an **allowed distance** (default 150 m) on the **Stores** page. Stand inside the store and tap **📍 Use my current location**, or paste the numbers from Google Maps.
- When `clock.requireLocation` is TRUE, punching **in or out from a phone** only works within that distance of the store. If it's farther, the app says how far away the person is.
- Staff must allow **location** for the app. If they refuse, they can't punch from their phone, but they can still use the shop tablet.
- Stores without a location aren't checked. The **shop tablet is never checked**: it sits in the store.
- The distance is saved with each punch and shown to managers in **Employee Attendance** ("🛰️ 35 m from store"). Location is only read at the moment of punching; staff are **not tracked** otherwise.
- GPS indoors can be off by 20–50 m. The app allows up to 50 m extra for that. A determined person could fake their location with special apps, so this stops casual cheating, not everything.

### Optional staff pages (switches, off by default)
These pages are **hidden, not deleted**. Turn each on in **Settings → Optional staff pages**:

| Setting | Page staff get |
|---|---|
| `staff.mySchedule` | **My Schedule:** their own weekly shifts and open shifts |
| `staff.myAttendance` | **My Hours:** their hours worked and punches, week by week |
| `staff.shiftRequests` | **Shift Requests:** swap, offer or pick up shifts (approved by a manager, or a supervisor if `supervisor.canApproveSwaps`) |
| `staff.availability` | **My Availability:** their usual or temporary available days and hours |

- **My Hours for one person only:** in **Users & PINs**, open the person and tick **Can see My Hours**. Use this when someone asks to see their hours, without showing it to everyone.
- While a page is off, the server also refuses its data, so it can't be reached by typing the link.
- With everything off, staff still see their **next shift** on the Time Clock, get shift reminders in Alerts, and can report a missed or wrong punch from the Time Clock.

### Transfers: code-only access for staff
- **Transfer History** (the full list and export) is **managers only**.
- Staff can still **create** transfers. To view, print or receive any transfer they type its **code** on **Find / Receive Transfer**. Without the code, nothing is shown. Every lookup is logged.

### Daily sales module (`module.sales`)
- **Sales Entry** (everyone): shop, date, shift, **cash**, **card**, total, and **notes**. One entry per shop, date and shift; saving again updates it, and changes are logged.
- Staff can enter or edit sales for today and yesterday (`sales.editDays`); managers can edit any day.
- **Daily Sales** (managers only): day, week or 4-week view, with totals for cash, card and overall, totals by shop, each entry with its notes, **missing entries** (shifts with no sales entered), edit, and **Export** to CSV.
- Shift names come from `sales.shifts` (default `Morning,Evening,Night`).
- Sales are stored in the **Sales** tab and are **never archived**.
- Turn the whole module on or off with `module.sales`.

### Upgrading to v1.3
Paste the new `Code.gs`, run **setup** (adds the Sales tab and new columns), deploy a **new version**, and upload the website files, including the new `js/modules/sales.js`. Keep your `js/config.js`.

---

## 14. Version 1.4: stop buddy punching

Both are switches in **Settings → Clock-in** and start **off**.

### One phone per account (`clock.deviceLock`)
- The first time someone punches from a phone, the app remembers that phone for their account. After that:
  - their account **only punches from that phone**, and
  - that phone **can't punch for anyone else**.
- **Users & PINs** shows each person's registered phone (for example "iPhone · home-screen app") with a **Reset phone** box for a new or lost phone. They register the new phone at their next punch.
- The shop tablet is not affected.
- Good to know:
  - On iPhone, Safari and the home-screen app count as **different phones**. Ask staff to install the app first and always punch from the home-screen icon.
  - Clearing the browser's data, or deleting and reinstalling the app, also needs a reset.

### Selfie at punch (`clock.photo`)
- When punching in or out (phone or shop tablet), the **front camera opens** and staff take a quick photo.
- The **punch is saved straight away**. The photo (about 50 KB) uploads a moment later in the background and retries if the signal is bad.
- Photos are stored privately in a Google Drive folder, **"Haze Punch Photos"**, one sub-folder per month, in the script owner's Drive.
- Managers and supervisors (for their own stores) tap **📷** next to a punch in **Employee Attendance** to see it. Staff can't see photos. Viewing is logged.
- A punch whose photo never arrived shows **"photo missing"**.
- Photos older than `clock.photoKeepMonths` (default 6) are deleted every night.
- Staff must allow the camera. If they refuse, they can't punch from their phone.
- Tell staff photos are taken at punch time for attendance only.

### Upgrading to v1.4
Paste the new `Code.gs`, run **setup**, and allow the new **Google Drive** permission (needed to save photos). Deploy a **new version** and upload the website files.

### Hidden pages (switches, off by default)
| Setting | What it shows when TRUE |
|---|---|
| `feature.scheduleManagement` | Schedule Management / Team Schedule for managers and supervisors |
| `feature.approvals` | Requests & Approvals, plus the staff "Report a missed or wrong punch" button. While off, managers fix punches directly in Employee Attendance. |
| `feature.punchRequests` (**on** by default) | A **Report Missed Punch** button on everyone's Home screen, and a **Punch Corrections** page for managers and supervisors to approve or reject them (used while Requests & Approvals is hidden) |
| `feature.timeOff` | The staff Time Off page |
| `transfer.whatsapp` | The "Send code on WhatsApp" button on transfers (email to the store still works) |

My Schedule stays controlled by `staff.mySchedule` (off by default). With the new backend, the server also refuses time-off and punch-correction requests while their switch is off.

## 15. Announcements (Alerts page)

Managers post promotions, new products and notices at the top of **Alerts** (🔔).

- **Who can post:** managers only. A manager with *All stores* (the owner) can send to **All stores** or pick stores; a store manager can send only to their own store(s).
- **Who sees it:** staff see posts for *All stores* plus their own shop. They never see other shops' names: a post sent to Abbotsford + Maple Ridge shows only "Haze Abbotsford" to Abbotsford staff.
- **Tags:** set the list in Settings → `ann.tags` (default: Promotion, New product, Price change, Event, Important). Staff can filter by tag.
- **Photos:** up to 3 per post, resized on the phone, saved in the Drive folder "Announcement Photos".
- **Editing:** only the person who posted can edit or remove it (change text, tags, stores, photos). Tick "Notify staff again" to re-alert people.
- **Show until:** optional end date; after it, staff no longer see the post (the author still does, greyed out).
- Data lives in the new **Announcements** tab (created automatically).
