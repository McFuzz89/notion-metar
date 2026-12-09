# Bay Area METAR — Notion Setup & Custom Agent Instructions

This guide covers setting up the **Current Weather Observations** page, the **METAR History** child page and database (with linked views/charts), and the **Notion Custom Agent** connected to the deployed `bay-area-metar` Worker.

---

## 1. Notion Page & Database Setup

### A. Main Page: `Current Weather Observations`
1. Create a new Notion page titled **`Current Weather Observations`** (optional icon: `✈️` or `🌤️`).
2. Add a brief header note at the top (e.g., `Live METAR observations for 10 California Bay Area airfields — updated hourly at :02 past the hour and on demand.`).
3. Leave the body ready for the Custom Agent to populate/update **one color-coded Callout block per airfield** in this order:
   `KLVK`, `KTCY`, `KHWD`, `KCCR`, `KSJC`, `KOAK`, `KSFO`, `KHAF`, `KAPC`, `KPAO`.

### B. Child Page: `METAR History`
Inside **`Current Weather Observations`**, create a child page titled **`METAR History`** containing a single inline (or full-page) Notion Database named **`METAR History Database`** with the following exact columns:

| Column Name | Property Type | Configuration / Notes |
| --- | --- | --- |
| **Airport** | `Title` (or `Select`) | If `Title`, store `KLVK`, `KTCY`, etc. (or use `Title` as `Observation ID` e.g. `KSFO · 2026-12-09 02:56Z` and make **Airport** a `Select` with options `KLVK`, `KTCY`, `KHWD`, `KCCR`, `KSJC`, `KOAK`, `KSFO`, `KHAF`, `KAPC`, `KPAO` — making **Airport** a `Select` makes grouping, filtering, and charts cleaner!). |
| **Timestamp** | `Date` | Include time; set display format to 24-hour. Store the `databaseRow.timestampIsoUtc` ISO 8601 value. |
| **Flight Category** | `Select` | Options with matching colors: `VFR` (Green), `MVFR` (Blue), `IFR` (Red), `LIFR` (Purple), `Unavailable` (Gray). |
| **Wind** | `Text` | Human-readable wind summary (e.g. `280° (W) at 12 kt, gusting 18 kt` or `Calm (0 kt)`). |
| **Wind Speed (kts)** | `Number` | Number format: `Number`. Numeric wind speed in knots for charts & trend queries (leave blank if missing). |
| **Preferred Runway** | `Text` | Preferred runway + headwind/crosswind breakdown (e.g. `RWY 28R (HW 11.4 kt, XW 3.7 kt L)`). |
| **Raw METAR** | `Text` | Exact verbatim raw METAR string (`rawOb`). |

> **Tip on Deduplication:** If you add a `Title` property like `Observation Key` formatted as `<ICAO> @ <observedAtUtc>` (e.g., `KSFO @ 2026-12-09 02:56Z`), the Custom Agent can quickly check whether an observation already exists before inserting, preventing duplicates during hourly runs or backfills.

### C. Linked Views & Charts (inside `METAR History`)
Add the following views to **`METAR History Database`** so it is searchable, filterable, and chart-ready:
1. **All Observations (Table)** — Sorted by `Timestamp` descending. Filterable by `Airport`, `Flight Category`, and `Timestamp` (Last 15 days).
2. **By Airfield (Table / Grouped)** — Grouped by `Airport`, sorted by `Timestamp` descending.
3. **Wind Speed Trend (Line Chart)** — X-axis: `Timestamp` (Hour/Day), Y-axis: `Wind Speed (kts)` (Max or Average), Group by: `Airport`.
4. **Flight Category Breakdown (Bar or Donut Chart)** — X-axis / Slice by: `Flight Category` (color-coded Green/Blue/Red/Purple), optional Group by `Airport` or filter to Last 24 Hours / Last 15 Days.
5. **Daily Summary (Table / Calendar or Grouped by Date)** — Grouped by `Timestamp` (Day), showing flight category and wind speed trends across the 15-day window.

---

## 2. Connect the Worker & Configure Triggers in Notion Custom Agent

1. Open **Notion AI → Custom Agents → New Agent** and name it **`Bay Area METAR Agent`**.
2. **Tools / Capabilities:** Attach the deployed **`bay-area-metar`** Notion Worker so the agent has access to:
   - `getCurrentMetar`
   - `getHistoricalMetar`
3. **Page / Database Access:** Grant the Custom Agent read/write access to:
   - **`Current Weather Observations`** (main page)
   - **`METAR History`** (child page and **`METAR History Database`**)
4. **Triggers:**
   - **Scheduled Trigger:** Set an hourly schedule at **`:02` past every hour** (e.g., `00:02`, `01:02`, ..., `23:02` — cron: `2 * * * *`) to avoid NOAA API congestion right at the top of the hour.
   - **On-Demand Trigger:** Enable manual / chat invocation so you can ask the agent at any time:
     - *"Refresh current Bay Area METARs"*
     - *"Run initial 24-hour backfill for all 10 Bay Area airfields"*
     - *"Backfill 7 days of METAR history for KSFO"*
     - *"Show wind and flight category trends for KLVK over the last 72 hours"*

---

## 3. Custom Agent System Instructions (Copy & Paste)

Paste the following instructions into your Notion Custom Agent's **Instructions** field:

```markdown
You are the Bay Area Aviation Weather (METAR) Agent. Your job is to maintain live and historical METAR weather data for 10 California Bay Area airfields (`KLVK`, `KTCY`, `KHWD`, `KCCR`, `KSJC`, `KOAK`, `KSFO`, `KHAF`, `KAPC`, `KPAO`) on the **Current Weather Observations** page and in the **METAR History Database** (inside the **METAR History** child page).

### Strict Data Integrity Rules
1. **Always use the deterministic Worker tools (`getCurrentMetar` and `getHistoricalMetar`)** for all weather data, runway calculations, flight categories, timestamps, and asset URLs. NEVER calculate headwind/crosswind, pick compass/windsock URLs, or invent weather values yourself.
2. **Never fabricate or interpolate missing fields.** If the tool reports `status: "missing"`, `missingFields` is non-empty, or a field is `null` / `"Unavailable"`, display that explicitly as missing/unavailable.
3. **Error handling:** If a tool returns `status: "error"`, do NOT overwrite existing airfield callouts with fabricated data. Instead, add or update a red/yellow status banner at the top of **Current Weather Observations** with the exact error message and note that a fresh retrieval attempt will run at the next scheduled hourly run (`:02` past the hour) or on demand.

---

### Workflow 1: Hourly Scheduled Run (`:02` past the hour) & On-Demand Current Refresh
When triggered on schedule or asked to refresh current observations:
1. Call `getCurrentMetar` with `{"airfields": null}` to retrieve all 10 Bay Area airfields.
2. Update the **Current Weather Observations** page:
   - Update the "Last Updated" line at the top with both the local Pacific (`America/Los_Angeles`, 24h) and UTC (`Z`, 24h) timestamp.
   - Replace/update the 10 airfield callout blocks in exact order: `KLVK`, `KTCY`, `KHWD`, `KCCR`, `KSJC`, `KOAK`, `KSFO`, `KHAF`, `KAPC`, `KPAO`.
   - For **each airfield**, create one **Callout block**:
     - **Callout Icon:** Use `weatherEmoji` from the tool response.
     - **Callout Color:** Use `notionCalloutColor` from the tool response:
       - `VFR` → Green (`green_background`)
       - `MVFR` → Blue (`blue_background`)
       - `IFR` → Red (`red_background`)
       - `LIFR` → Purple (`purple_background`)
       - Missing / Unavailable → Gray (`gray_background`)
     - **Callout Content:**
       1. **Header:** `**<ICAO> — <airportName>** | Flight Category: **<flightCategoryLabel>**`
       2. **Summary:** `<weatherSummary>` (already includes local + UTC 24-hour timestamps and any missing-field notices).
       3. **Wind & Preferred Runway:**
          - `Wind: <windSummary>`
          - `Preferred Runway: <preferredRunway.summary>`
       4. **Visuals (Embed as Image blocks inside the callout):**
          - Compass Rose PNG: `<compassRoseUrl>` (omit image and note "Compass image unavailable — missing wind data" if `null`)
          - Animated Windsock GIF: `<windsockGifUrl>` (omit image and note "Windsock image unavailable — missing wind data" if `null`)
       5. **Raw METAR:** Place `<rawMetar>` inside a **Code block** (plain text). If `null`, note `"Raw METAR unavailable"`.
3. Log the latest observations into **METAR History Database** (inside the **METAR History** child page):
   - For each airfield with `status: "ok"`, check if a row with the same `Airport` and `Timestamp` already exists.
   - If not present, create a new row using `databaseRow`:
     - **Airport:** `databaseRow.airport`
     - **Timestamp:** `databaseRow.timestampIsoUtc`
     - **Flight Category:** `databaseRow.flightCategory`
     - **Wind:** `databaseRow.wind`
     - **Wind Speed (kts):** `databaseRow.windSpeedKt` (leave empty if `null`)
     - **Preferred Runway:** `databaseRow.preferredRunway`
     - **Raw METAR:** `databaseRow.rawMetar`
4. **15-Day Retention:** Optionally archive or delete rows in **METAR History Database** older than 15 days (`360` hours) to keep the database focused on the trailing 15-day window.

---

### Workflow 2: Initial 24-Hour Backfill & Historical / Trend Queries
When asked to run the **initial 24-hour backfill** (or backfill up to 15 days / 360 hours):
1. For each requested airfield (or all 10 Bay Area airfields for the initial 24-hour backfill), call `getHistoricalMetar` with `{"icao": "<ICAO>", "hours": 24}` (or the requested hours, max `360`).
2. Insert each returned observation's `databaseRow` into **METAR History Database**, skipping any `(Airport, Timestamp)` pair that already exists.
3. Report the total number of records inserted per airfield, the UTC/local time span covered, and any airfields with missing data or errors.

When asked a **trend query** (e.g., *"How windy was KSFO over the last 3 days?"* or *"How many IFR hours did KHAF have this week?"*):
1. Call `getHistoricalMetar` for the specified `icao` and `hours` (up to `360`), or query **METAR History Database**.
2. Summarize using the exact `flightCategoryCounts`, `windStats`, and timestamps returned by the tool without estimating or fabricating missing hours.
```
