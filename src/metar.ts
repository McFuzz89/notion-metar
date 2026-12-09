import { AIRFIELD_BY_ICAO, type AirfieldConfig, type RunwayEnd } from "./airfields.js"

const NOAA_METAR_BASE_URL = "https://aviationweather.gov/api/data/metar"
const ASSETS_BASE_URL =
	"https://raw.githubusercontent.com/McFuzz89/notion-metar/main/assets"
const RETRY_DELAYS_MS = [2000, 4000, 6000] as const
const REQUEST_TIMEOUT_MS = 15_000

const COMPASS_16 = [
	"N",
	"NNE",
	"NE",
	"ENE",
	"E",
	"ESE",
	"SE",
	"SSE",
	"S",
	"SSW",
	"SW",
	"WSW",
	"W",
	"WNW",
	"NW",
	"NNW",
] as const

export interface NoaaCloudLayer {
	cover?: string | null
	base?: number | null
}

export interface NoaaMetarRaw {
	icaoId?: string
	obsTime?: number | null
	reportTime?: string | null
	temp?: number | null
	dewp?: number | null
	wdir?: number | string | null
	wspd?: number | null
	wgst?: number | null
	wgust?: number | null
	visib?: number | string | null
	altim?: number | null
	slp?: number | null
	wxString?: string | null
	cover?: string | null
	clouds?: NoaaCloudLayer[] | null
	fltCat?: string | null
	rawOb?: string | null
	name?: string | null
}

export type FlightCategory = "VFR" | "MVFR" | "IFR" | "LIFR"
export type NotionCalloutColor =
	| "green_background"
	| "blue_background"
	| "red_background"
	| "purple_background"
	| "gray_background"

export type PreferredRunwayResult = {
	designator: string | null
	trueHeadingDeg: number | null
	headwindKt: number | null
	crosswindKt: number | null
	crosswindSide: "left" | "right" | "none" | null
	gustHeadwindKt: number | null
	gustCrosswindKt: number | null
	summary: string
}

export type FormattedMetar = {
	icao: string
	airportName: string
	status: "ok" | "missing"
	observedAtUtc: string | null
	observedAtLocal: string | null
	observedAtIsoUtc: string | null
	weatherEmoji: string
	weatherSummary: string
	flightCategory: FlightCategory | null
	flightCategoryLabel: string
	notionCalloutColor: NotionCalloutColor
	windDirectionDeg: number | null
	windDirectionText: string | null
	windSpeedKt: number | null
	windGustKt: number | null
	windSummary: string
	preferredRunway: PreferredRunwayResult
	compassRoseUrl: string | null
	windsockGifUrl: string | null
	rawMetar: string | null
	missingFields: string[]
	databaseRow: {
		airport: string
		timestampIsoUtc: string | null
		flightCategory: string
		wind: string
		windSpeedKt: number | null
		preferredRunway: string
		rawMetar: string
	}
}

export interface FetchSuccess {
	ok: true
	attempts: number
	data: NoaaMetarRaw[]
}

export interface FetchFailure {
	ok: false
	attempts: number
	error: string
	retryNote: string
}

export type FetchMetarResult = FetchSuccess | FetchFailure

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Fetches METAR JSON from the NOAA Aviation Weather API with up to 3 retries
 * using backoff delays of 2s, 4s, and 6s.
 */
export async function fetchNoaaMetarWithRetry(
	params: Record<string, string>,
): Promise<FetchMetarResult> {
	const url = new URL(NOAA_METAR_BASE_URL)
	for (const [key, value] of Object.entries(params)) {
		url.searchParams.set(key, value)
	}
	url.searchParams.set("format", "json")

	let lastError = "Unknown error"
	const maxAttempts = 1 + RETRY_DELAYS_MS.length

	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		try {
			const response = await fetch(url.toString(), {
				headers: {
					Accept: "application/json",
					"User-Agent": "NotionBayAreaMetarWorker/1.0",
				},
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			})

			if (response.status === 204) {
				return { ok: true, attempts: attempt, data: [] }
			}

			if (!response.ok) {
				throw new Error(
					`NOAA API returned HTTP ${response.status} (${response.statusText})`,
				)
			}

			const text = await response.text()
			if (!text.trim()) {
				return { ok: true, attempts: attempt, data: [] }
			}

			const parsed: unknown = JSON.parse(text)
			if (!Array.isArray(parsed)) {
				throw new Error("NOAA API returned unexpected non-array JSON payload")
			}

			return {
				ok: true,
				attempts: attempt,
				data: parsed as NoaaMetarRaw[],
			}
		} catch (err) {
			lastError = err instanceof Error ? err.message : String(err)
			if (attempt <= RETRY_DELAYS_MS.length) {
				const delayMs = RETRY_DELAYS_MS[attempt - 1]
				await sleep(delayMs)
			}
		}
	}

	return {
		ok: false,
		attempts: maxAttempts,
		error: `Failed to retrieve METAR data from NOAA Aviation Weather API after ${maxAttempts} attempts (retries at 2s, 4s, 6s): ${lastError}`,
		retryNote:
			"A fresh retrieval attempt will run automatically at the next scheduled hourly run (:02 past the hour), or you can trigger an on-demand pull.",
	}
}

function formatUtcTimestamp(date: Date): string {
	const yyyy = date.getUTCFullYear()
	const mm = String(date.getUTCMonth() + 1).padStart(2, "0")
	const dd = String(date.getUTCDate()).padStart(2, "0")
	const hh = String(date.getUTCHours()).padStart(2, "0")
	const min = String(date.getUTCMinutes()).padStart(2, "0")
	return `${yyyy}-${mm}-${dd} ${hh}:${min}Z`
}

function formatLocalPacificTimestamp(date: Date): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "America/Los_Angeles",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		timeZoneName: "short",
	}).formatToParts(date)

	const get = (type: Intl.DateTimeFormatPartTypes): string =>
		parts.find((p) => p.type === type)?.value ?? ""

	return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")} ${get("timeZoneName")}`
}

function parseObservationDate(raw: NoaaMetarRaw): Date | null {
	if (typeof raw.obsTime === "number" && Number.isFinite(raw.obsTime)) {
		const d = new Date(raw.obsTime * 1000)
		if (!Number.isNaN(d.getTime())) return d
	}
	if (typeof raw.reportTime === "string" && raw.reportTime.trim().length > 0) {
		const d = new Date(raw.reportTime)
		if (!Number.isNaN(d.getTime())) return d
	}
	return null
}

function mapFlightCategory(rawCat: string | null | undefined): {
	category: FlightCategory | null
	label: string
	color: NotionCalloutColor
} {
	const normalized = rawCat?.trim().toUpperCase()
	switch (normalized) {
		case "VFR":
			return {
				category: "VFR",
				label: "VFR",
				color: "green_background",
			}
		case "MVFR":
			return {
				category: "MVFR",
				label: "MVFR",
				color: "blue_background",
			}
		case "IFR":
			return {
				category: "IFR",
				label: "IFR",
				color: "red_background",
			}
		case "LIFR":
			return {
				category: "LIFR",
				label: "LIFR",
				color: "purple_background",
			}
		default:
			return {
				category: null,
				label: "Unavailable (not reported)",
				color: "gray_background",
			}
	}
}

function describeWeatherAndEmoji(
	wxString: string | null | undefined,
	cover: string | null | undefined,
	clouds: NoaaCloudLayer[] | null | undefined,
): { emoji: string; conditionText: string | null } {
	const wx = wxString?.trim().toUpperCase() ?? ""
	const sky = cover?.trim().toUpperCase() ?? ""

	if (wx) {
		if (wx.includes("TS")) {
			return { emoji: "⛈️", conditionText: `Thunderstorm (${wx})` }
		}
		if (/(SN|SG|PL|GR|GS|IC)/.test(wx)) {
			return { emoji: "❄️", conditionText: `Wintry precipitation (${wx})` }
		}
		if (/(RA|DZ|SH)/.test(wx)) {
			const label = wx.includes("DZ")
				? "Drizzle"
				: wx.includes("SH")
					? "Rain showers"
					: "Rain"
			return { emoji: "🌧️", conditionText: `${label} (${wx})` }
		}
		if (wx.includes("FG")) {
			return { emoji: "🌫️", conditionText: `Fog (${wx})` }
		}
		if (/(BR|HZ|FU|DU|SA|VA)/.test(wx)) {
			const label = wx.includes("BR")
				? "Mist"
				: wx.includes("HZ")
					? "Haze"
					: wx.includes("FU")
						? "Smoke"
						: "Reduced visibility"
			return { emoji: "🌫️", conditionText: `${label} (${wx})` }
		}
	}

	const effectiveCover =
		sky ||
		(Array.isArray(clouds) && clouds.length > 0
			? (clouds[clouds.length - 1]?.cover?.trim().toUpperCase() ?? "")
			: "")

	switch (effectiveCover) {
		case "CLR":
		case "SKC":
		case "CAVOK":
		case "NSC":
			return { emoji: "☀️", conditionText: "Clear skies" }
		case "FEW":
			return { emoji: "🌤️", conditionText: "Few clouds" }
		case "SCT":
			return { emoji: "🌤️", conditionText: "Partly cloudy (scattered)" }
		case "BKN":
			return { emoji: "⛅", conditionText: "Mostly cloudy (broken)" }
		case "OVC":
		case "OVX":
		case "VV":
			return { emoji: "☁️", conditionText: "Overcast" }
		default:
			if (wx) {
				return { emoji: "🌦️", conditionText: `Weather phenomenon (${wx})` }
			}
			return { emoji: "❓", conditionText: null }
	}
}

function getCeilingFt(clouds: NoaaCloudLayer[] | null | undefined): number | null {
	if (!Array.isArray(clouds) || clouds.length === 0) return null
	let lowest: number | null = null
	for (const layer of clouds) {
		const cov = layer.cover?.trim().toUpperCase()
		if (
			(cov === "BKN" || cov === "OVC" || cov === "VV") &&
			typeof layer.base === "number" &&
			Number.isFinite(layer.base)
		) {
			if (lowest === null || layer.base < lowest) {
				lowest = layer.base
			}
		}
	}
	return lowest
}

function parseWind(raw: NoaaMetarRaw): {
	isCalm: boolean
	isVariable: boolean
	dirDeg: number | null
	speedKt: number | null
	gustKt: number | null
	dirText: string | null
	summary: string
} {
	const speedKt =
		typeof raw.wspd === "number" && Number.isFinite(raw.wspd) ? raw.wspd : null
	const rawGust = raw.wgst ?? raw.wgust
	const gustKt =
		typeof rawGust === "number" && Number.isFinite(rawGust) && rawGust > 0
			? rawGust
			: null

	let isVariable = false
	let dirDeg: number | null = null

	if (typeof raw.wdir === "string") {
		const upper = raw.wdir.trim().toUpperCase()
		if (upper === "VRB") {
			isVariable = true
		} else if (upper !== "" && Number.isFinite(Number(upper))) {
			dirDeg = Number(upper)
		}
	} else if (typeof raw.wdir === "number" && Number.isFinite(raw.wdir)) {
		dirDeg = raw.wdir
	}

	if (speedKt === null) {
		return {
			isCalm: false,
			isVariable,
			dirDeg,
			speedKt: null,
			gustKt,
			dirText: isVariable
				? "VRB"
				: dirDeg !== null
					? `${String(dirDeg).padStart(3, "0")}°`
					: null,
			summary: "Unavailable (missing wind data)",
		}
	}

	if (speedKt === 0) {
		return {
			isCalm: true,
			isVariable: false,
			dirDeg: 0,
			speedKt: 0,
			gustKt: null,
			dirText: "Calm",
			summary: "Calm (0 kt)",
		}
	}

	if (isVariable) {
		const gustPart = gustKt !== null ? `, gusting ${gustKt} kt` : ""
		return {
			isCalm: false,
			isVariable: true,
			dirDeg: null,
			speedKt,
			gustKt,
			dirText: "VRB",
			summary: `Variable at ${speedKt} kt${gustPart}`,
		}
	}

	if (dirDeg === null) {
		const gustPart = gustKt !== null ? `, gusting ${gustKt} kt` : ""
		return {
			isCalm: false,
			isVariable: false,
			dirDeg: null,
			speedKt,
			gustKt,
			dirText: null,
			summary: `Direction missing, ${speedKt} kt${gustPart}`,
		}
	}

	const normalizedDir = dirDeg === 0 ? 360 : ((dirDeg % 360) + 360) % 360
	const dirPadded = `${String(normalizedDir).padStart(3, "0")}°`
	const compass = COMPASS_16[Math.round((normalizedDir % 360) / 22.5) % 16]
	const gustPart = gustKt !== null ? `, gusting ${gustKt} kt` : ""

	return {
		isCalm: false,
		isVariable: false,
		dirDeg: normalizedDir,
		speedKt,
		gustKt,
		dirText: `${dirPadded} (${compass})`,
		summary: `${dirPadded} (${compass}) at ${speedKt} kt${gustPart}`,
	}
}

function getCompassRoseUrl(
	isCalm: boolean,
	isVariable: boolean,
	dirDeg: number | null,
): string | null {
	if (isCalm) {
		return `${ASSETS_BASE_URL}/compass/compass_CALM.png`
	}
	if (isVariable) {
		return `${ASSETS_BASE_URL}/compass/compass_VRB.png`
	}
	if (dirDeg === null) {
		return null
	}
	const idx = Math.round(((dirDeg % 360) + 360) % 360 / 22.5) % 16
	const label = COMPASS_16[idx]
	return `${ASSETS_BASE_URL}/compass/compass_${label}.png`
}

/**
 * Selects the animated windsock GIF from assets/windsock/:
 * - Easterly winds (001-179 deg): _left.gif
 * - Westerly winds (180-360 deg), calm, or VRB: _right.gif
 * - Intensity: gusty (if gusts present), calm (0 kt), light (1-7 kt),
 *   moderate (8-14 kt), strong (15+ kt).
 */
function getWindsockGifUrl(
	isCalm: boolean,
	dirDeg: number | null,
	speedKt: number | null,
	gustKt: number | null,
): string | null {
	if (speedKt === null) {
		return null
	}

	const isEasterly =
		!isCalm && dirDeg !== null && dirDeg >= 1 && dirDeg <= 179
	const side = isEasterly ? "left" : "right"

	let intensity: "calm" | "light" | "moderate" | "strong" | "gusty"
	if (gustKt !== null && gustKt > 0) {
		intensity = "gusty"
	} else if (isCalm || speedKt === 0) {
		intensity = "calm"
	} else if (speedKt <= 7) {
		intensity = "light"
	} else if (speedKt <= 14) {
		intensity = "moderate"
	} else {
		intensity = "strong"
	}

	return `${ASSETS_BASE_URL}/windsock/windsock_${intensity}_${side}.gif`
}

function round1(value: number): number {
	return Math.round(value * 10) / 10
}

function computePreferredRunway(
	airfield: AirfieldConfig | undefined,
	isCalm: boolean,
	isVariable: boolean,
	dirDeg: number | null,
	speedKt: number | null,
	gustKt: number | null,
): PreferredRunwayResult {
	if (!airfield || airfield.runways.length === 0) {
		return {
			designator: null,
			trueHeadingDeg: null,
			headwindKt: null,
			crosswindKt: null,
			crosswindSide: null,
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: "Unavailable (runway headings not configured for airfield)",
		}
	}

	if (speedKt === null) {
		return {
			designator: null,
			trueHeadingDeg: null,
			headwindKt: null,
			crosswindKt: null,
			crosswindSide: null,
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: "Unavailable (missing wind data)",
		}
	}

	if (isCalm) {
		const primary = [...airfield.runways].sort(
			(a, b) => b.lengthFt - a.lengthFt,
		)[0]
		return {
			designator: primary.designator,
			trueHeadingDeg: primary.trueHeading,
			headwindKt: 0,
			crosswindKt: 0,
			crosswindSide: "none",
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: `RWY ${primary.designator} (Calm — 0 kt HW, 0 kt XW)`,
		}
	}

	if (isVariable || dirDeg === null) {
		return {
			designator: null,
			trueHeadingDeg: null,
			headwindKt: null,
			crosswindKt: null,
			crosswindSide: null,
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: isVariable
				? `Variable winds (${speedKt} kt) — no fixed direction for runway calculation`
				: "Unavailable (missing wind direction)",
		}
	}

	let best: {
		runway: RunwayEnd
		hw: number
		xwAbs: number
		xwSigned: number
	} | null = null

	for (const runway of airfield.runways) {
		// Signed angle from runway heading to wind direction in [-180, 180]
		let diff = ((dirDeg - runway.trueHeading + 540) % 360) - 180
		if (diff === -180) diff = 180
		const rad = (diff * Math.PI) / 180
		const hw = speedKt * Math.cos(rad)
		const xwSigned = speedKt * Math.sin(rad)
		const xwAbs = Math.abs(xwSigned)

		if (
			best === null ||
			hw > best.hw + 0.05 ||
			(Math.abs(hw - best.hw) <= 0.05 && xwAbs < best.xwAbs - 0.05) ||
			(Math.abs(hw - best.hw) <= 0.05 &&
				Math.abs(xwAbs - best.xwAbs) <= 0.05 &&
				runway.lengthFt > best.runway.lengthFt)
		) {
			best = { runway, hw, xwAbs, xwSigned }
		}
	}

	if (!best) {
		return {
			designator: null,
			trueHeadingDeg: null,
			headwindKt: null,
			crosswindKt: null,
			crosswindSide: null,
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: "Unavailable",
		}
	}

	const hwRounded = round1(best.hw)
	const xwRounded = round1(best.xwAbs)
	const side: "left" | "right" | "none" =
		xwRounded < 0.5 ? "none" : best.xwSigned > 0 ? "right" : "left"
	const sideLabel =
		side === "right" ? " R" : side === "left" ? " L" : ""

	let gustHw: number | null = null
	let gustXw: number | null = null
	if (gustKt !== null) {
		let diff = ((dirDeg - best.runway.trueHeading + 540) % 360) - 180
		if (diff === -180) diff = 180
		const rad = (diff * Math.PI) / 180
		gustHw = round1(gustKt * Math.cos(rad))
		gustXw = round1(Math.abs(gustKt * Math.sin(rad)))
	}

	const gustPart =
		gustHw !== null && gustXw !== null
			? ` | Gusts: ${gustHw} kt HW, ${gustXw} kt XW${sideLabel}`
			: ""

	return {
		designator: best.runway.designator,
		trueHeadingDeg: best.runway.trueHeading,
		headwindKt: hwRounded,
		crosswindKt: xwRounded,
		crosswindSide: side,
		gustHeadwindKt: gustHw,
		gustCrosswindKt: gustXw,
		summary: `RWY ${best.runway.designator} (HW ${hwRounded} kt, XW ${xwRounded} kt${sideLabel}${gustPart})`,
	}
}

export function formatMetarObservation(
	raw: NoaaMetarRaw,
	fallbackIcao?: string,
): FormattedMetar {
	const icao = (raw.icaoId ?? fallbackIcao ?? "UNKNOWN").trim().toUpperCase()
	const airfield = AIRFIELD_BY_ICAO.get(icao)
	const airportName = airfield?.name ?? raw.name ?? icao

	const missingFields: string[] = []

	const obsDate = parseObservationDate(raw)
	const observedAtUtc = obsDate ? formatUtcTimestamp(obsDate) : null
	const observedAtLocal = obsDate ? formatLocalPacificTimestamp(obsDate) : null
	const observedAtIsoUtc = obsDate ? obsDate.toISOString() : null
	if (!obsDate) missingFields.push("timestamp")

	const flt = mapFlightCategory(raw.fltCat)
	if (flt.category === null) missingFields.push("flightCategory")

	const wx = describeWeatherAndEmoji(raw.wxString, raw.cover, raw.clouds)
	if (wx.conditionText === null) missingFields.push("skyCondition")

	const wind = parseWind(raw)
	if (wind.speedKt === null) missingFields.push("windSpeed")
	if (!wind.isCalm && !wind.isVariable && wind.dirDeg === null) {
		missingFields.push("windDirection")
	}

	const preferredRunway = computePreferredRunway(
		airfield,
		wind.isCalm,
		wind.isVariable,
		wind.dirDeg,
		wind.speedKt,
		wind.gustKt,
	)

	const compassRoseUrl = getCompassRoseUrl(
		wind.isCalm,
		wind.isVariable,
		wind.dirDeg,
	)
	const windsockGifUrl = getWindsockGifUrl(
		wind.isCalm,
		wind.dirDeg,
		wind.speedKt,
		wind.gustKt,
	)

	const summaryParts: string[] = []
	if (wx.conditionText) {
		summaryParts.push(wx.conditionText)
	} else {
		summaryParts.push("Sky condition not reported")
	}

	const ceilingFt = getCeilingFt(raw.clouds)
	if (ceilingFt !== null) {
		summaryParts.push(`Ceiling ${ceilingFt.toLocaleString("en-US")} ft AGL`)
	}

	if (raw.visib !== null && raw.visib !== undefined && String(raw.visib).trim() !== "") {
		summaryParts.push(`Visibility ${raw.visib} SM`)
	} else {
		missingFields.push("visibility")
	}

	if (typeof raw.temp === "number" && Number.isFinite(raw.temp)) {
		const tempF = Math.round((raw.temp * 9) / 5 + 32)
		const tempC = round1(raw.temp)
		if (typeof raw.dewp === "number" && Number.isFinite(raw.dewp)) {
			const dewpF = Math.round((raw.dewp * 9) / 5 + 32)
			const dewpC = round1(raw.dewp)
			summaryParts.push(
				`Temp ${tempC}°C (${tempF}°F), Dewpoint ${dewpC}°C (${dewpF}°F)`,
			)
		} else {
			missingFields.push("dewpoint")
			summaryParts.push(`Temp ${tempC}°C (${tempF}°F)`)
		}
	} else {
		missingFields.push("temperature")
		if (typeof raw.dewp !== "number" || !Number.isFinite(raw.dewp)) {
			missingFields.push("dewpoint")
		}
	}

	if (typeof raw.altim === "number" && Number.isFinite(raw.altim)) {
		// NOAA JSON altim is in hPa (mb); convert to inHg for US aviation readability
		const inHg = (raw.altim * 0.0295299830714).toFixed(2)
		summaryParts.push(`Altimeter ${inHg} inHg`)
	} else {
		missingFields.push("altimeter")
	}

	summaryParts.push(`Wind ${wind.summary}`)

	const timeLabel =
		observedAtLocal && observedAtUtc
			? `Observed ${observedAtLocal} (${observedAtUtc})`
			: "Observation time unavailable"

	const missingNote =
		missingFields.length > 0
			? ` [Missing from station report: ${missingFields.join(", ")}]`
			: ""

	const weatherSummary = `${summaryParts.join(" · ")}. ${timeLabel}.${missingNote}`
	const rawMetar =
		typeof raw.rawOb === "string" && raw.rawOb.trim().length > 0
			? raw.rawOb.trim()
			: null
	if (!rawMetar) missingFields.push("rawMetar")

	return {
		icao,
		airportName,
		status: "ok",
		observedAtUtc,
		observedAtLocal,
		observedAtIsoUtc,
		weatherEmoji: wx.emoji,
		weatherSummary,
		flightCategory: flt.category,
		flightCategoryLabel: flt.label,
		notionCalloutColor: flt.color,
		windDirectionDeg: wind.dirDeg,
		windDirectionText: wind.dirText,
		windSpeedKt: wind.speedKt,
		windGustKt: wind.gustKt,
		windSummary: wind.summary,
		preferredRunway,
		compassRoseUrl,
		windsockGifUrl,
		rawMetar,
		missingFields,
		databaseRow: {
			airport: icao,
			timestampIsoUtc: observedAtIsoUtc,
			flightCategory: flt.category ?? "Unavailable",
			wind: wind.summary,
			windSpeedKt: wind.speedKt,
			preferredRunway: preferredRunway.summary,
			rawMetar: rawMetar ?? "Unavailable (no raw METAR reported)",
		},
	}
}

export function buildMissingAirfieldObservation(icao: string): FormattedMetar {
	const upper = icao.trim().toUpperCase()
	const airfield = AIRFIELD_BY_ICAO.get(upper)
	return {
		icao: upper,
		airportName: airfield?.name ?? upper,
		status: "missing",
		observedAtUtc: null,
		observedAtLocal: null,
		observedAtIsoUtc: null,
		weatherEmoji: "⚠️",
		weatherSummary: `No valid METAR observation returned by NOAA Aviation Weather API for ${upper}.`,
		flightCategory: null,
		flightCategoryLabel: "Unavailable (no API response)",
		notionCalloutColor: "gray_background",
		windDirectionDeg: null,
		windDirectionText: null,
		windSpeedKt: null,
		windGustKt: null,
		windSummary: "Unavailable (no API response)",
		preferredRunway: {
			designator: null,
			trueHeadingDeg: null,
			headwindKt: null,
			crosswindKt: null,
			crosswindSide: null,
			gustHeadwindKt: null,
			gustCrosswindKt: null,
			summary: "Unavailable (no API response)",
		},
		compassRoseUrl: null,
		windsockGifUrl: null,
		rawMetar: null,
		missingFields: ["all"],
		databaseRow: {
			airport: upper,
			timestampIsoUtc: null,
			flightCategory: "Unavailable",
			wind: "Unavailable (no API response)",
			windSpeedKt: null,
			preferredRunway: "Unavailable (no API response)",
			rawMetar: "Unavailable (no API response)",
		},
	}
}
