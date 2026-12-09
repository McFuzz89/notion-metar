# Bay Area METAR — Notion Worker

A Notion Worker and Custom Agent setup that pulls live and historical aviation weather (METAR) data for 10 California Bay Area airfields using the free NOAA Aviation Weather Center API (`aviationweather.gov`) and publishes it into Notion.

## Airfields Covered

`KLVK` (Livermore) · `KTCY` (Tracy) · `KHWD` (Hayward) · `KCCR` (Concord) · `KSJC` (San Jose) · `KOAK` (Oakland) · `KSFO` (San Francisco) · `KHAF` (Half Moon Bay) · `KAPC` (Napa) · `KPAO` (Palo Alto)

## What It Does

All weather parsing, math, and asset selection is handled deterministically in the Worker (TypeScript) so the Notion Custom Agent doesn't have to guess or hallucinate numbers:

- **`getCurrentMetar`** — Pulls the latest METAR for all 10 airfields (or a specific subset) and returns:
  - Human-readable weather summary with matching weather emoji and 24-hour local (Pacific) + UTC timestamps
  - Raw METAR string
  - Flight category (`VFR`, `MVFR`, `IFR`, `LIFR`) mapped to Notion callout colors (Green, Blue, Red, Purple)
  - Wind direction, speed, and gusts with **preferred runway** calculation (headwind/crosswind components based on each airfield's actual runway headings)
  - Matching compass rose PNG and directional animated windsock GIF URLs from `assets/`
- **`getHistoricalMetar`** — Accepts an ICAO code and lookback window (default `24` hours, up to `360` hours / 15 days) for backfilling a Notion `METAR History` database or answering trend queries.
- **Resiliency & Data Integrity** — Retries failed NOAA API calls up to 3 times with backoff, and explicitly reports missing/unavailable fields rather than interpolating or fabricating data.

## Project Structure

```text
├── src/
│   ├── index.ts        # Notion Worker entry point (getCurrentMetar, getHistoricalMetar)
│   ├── airfields.ts    # Bay Area airfield metadata and runway headings
│   └── metar.ts        # NOAA AWC API client, retries, METAR parser, runway math & asset mapping
├── assets/
│   ├── compass/        # 18 compass rose PNGs (16 directions + CALM + VRB)
│   └── windsock/       # Directional (_left / _right) animated windsock GIFs & static PNGs
└── NOTION_SETUP_AND_AGENT_INSTRUCTIONS.md  # Notion page, database, chart & Custom Agent setup guide
```

> **Note on Visual Assets in Notion:** Because Notion's Custom Agent page editor canonicalizes external image URLs back to plain links, the Custom Agent formats the compass rose and animated windsock URLs as clean inline links inside each airfield's callout block.

## Setup & Deployment

Requires Node.js and the Notion CLI (`ntn`):

```bash
# Install dependencies
npm install

# Authenticate with your Notion workspace
ntn login

# Deploy the Worker
ntn workers deploy
```

For Notion page layout, database views/charts, and Custom Agent system instructions, see [NOTION_SETUP_AND_AGENT_INSTRUCTIONS.md](./NOTION_SETUP_AND_AGENT_INSTRUCTIONS.md).

---

*Scaffolded from Notion's `workers-default` template (MIT).*
