import { Worker } from "@notionhq/workers"
import { j } from "@notionhq/workers/schema-builder"
import { BAY_AREA_ICAO_LIST } from "./airfields.js"
import {
	buildMissingAirfieldObservation,
	fetchNoaaMetarWithRetry,
	formatMetarObservation,
	type FormattedMetar,
} from "./metar.js"

const worker = new Worker()
export default worker

const MAX_HISTORY_HOURS = 360
const DEFAULT_HISTORY_HOURS = 24

/**
 * Function A: Fetch the latest METAR observations for the 10 Bay Area airfields
 * (KLVK, KTCY, KHWD, KCCR, KSJC, KOAK, KSFO, KHAF, KAPC, KPAO).
 */
worker.tool("getCurrentMetar", {
	title: "Get Current Bay Area METARs",
	description:
		"Deterministically fetches and parses the latest NOAA METAR aviation weather observations for the 10 California Bay Area airfields (KLVK, KTCY, KHWD, KCCR, KSJC, KOAK, KSFO, KHAF, KAPC, KPAO). Returns human-readable weather summaries, matching weather emojis, local (America/Los_Angeles) and UTC 24-hour timestamps, flight categories with Notion callout colors, wind components with preferred runway calculations, compass rose PNG and animated windsock GIF URLs, raw METAR strings, and explicit missing-field reporting.",
	schema: j.object({
		airfields: j
			.array(j.string())
			.describe(
				"Optional subset of ICAO codes to fetch. Defaults to all 10 Bay Area airfields: KLVK, KTCY, KHWD, KCCR, KSJC, KOAK, KSFO, KHAF, KAPC, KPAO.",
			)
			.nullable(),
	}),
	execute: async ({ airfields }) => {
		const requestedIcaos =
			airfields && airfields.length > 0
				? airfields.map((code) => code.trim().toUpperCase()).filter(Boolean)
				: [...BAY_AREA_ICAO_LIST]

		const retrievedAt = new Date()
		const fetchResult = await fetchNoaaMetarWithRetry({
			ids: requestedIcaos.join(","),
		})

		if (!fetchResult.ok) {
			return {
				status: "error",
				retrievedAtIsoUtc: retrievedAt.toISOString(),
				attempts: fetchResult.attempts,
				totalRequested: requestedIcaos.length,
				totalReturned: 0,
				missingAirfields: requestedIcaos,
				error: fetchResult.error,
				retryNote: fetchResult.retryNote,
				note: fetchResult.error,
				airfields: [] as FormattedMetar[],
			}
		}

		// Index latest observation per ICAO (NOAA returns newest first)
		const byIcao = new Map<string, FormattedMetar>()
		for (const raw of fetchResult.data) {
			const icao = raw.icaoId?.trim().toUpperCase()
			if (icao && !byIcao.has(icao)) {
				byIcao.set(icao, formatMetarObservation(raw, icao))
			}
		}

		const results: FormattedMetar[] = []
		const missingAirfields: string[] = []

		for (const icao of requestedIcaos) {
			const found = byIcao.get(icao)
			if (found) {
				results.push(found)
			} else {
				missingAirfields.push(icao)
				results.push(buildMissingAirfieldObservation(icao))
			}
		}

		return {
			status: missingAirfields.length > 0 ? "partial" : "ok",
			retrievedAtIsoUtc: retrievedAt.toISOString(),
			attempts: fetchResult.attempts,
			totalRequested: requestedIcaos.length,
			totalReturned: requestedIcaos.length - missingAirfields.length,
			missingAirfields,
			error: null,
			retryNote: null,
			note:
				missingAirfields.length > 0
					? `No valid METAR response was returned for: ${missingAirfields.join(", ")}. Missing values are explicitly marked and not interpolated.`
					: "All requested airfields returned valid METAR observations.",
			airfields: results,
		}
	},
})

/**
 * Function B: Fetch historical hourly METAR observations for a single airfield
 * over the past N hours (default 24, max 360 / 15 days).
 */
worker.tool("getHistoricalMetar", {
	title: "Get Historical Airfield METARs",
	description:
		"Deterministically fetches historical hourly NOAA METAR observations for a single airfield ICAO code over a lookback window (default 24 hours, max 360 hours / 15 days) for database backfilling or weather trend queries.",
	schema: j.object({
		icao: j
			.string()
			.describe(
				"4-letter ICAO airfield code (e.g. KSFO, KLVK, KOAK, KSJC, KTCY, KHWD, KCCR, KHAF, KAPC, KPAO).",
			),
		hours: j
			.number()
			.describe(
				"Number of hours of historical METAR data to retrieve (default 24, minimum 1, maximum 360 / 15 days).",
			)
			.nullable(),
	}),
	execute: async ({ icao, hours }) => {
		const retrievedAt = new Date()
		const normalizedIcao = icao.trim().toUpperCase()
		if (!/^[A-Z0-9]{3,4}$/.test(normalizedIcao)) {
			return {
				status: "error",
				icao: normalizedIcao,
				hoursRequested: hours ?? DEFAULT_HISTORY_HOURS,
				retrievedAtIsoUtc: retrievedAt.toISOString(),
				attempts: 0,
				recordCount: 0,
				newestObservationUtc: null,
				oldestObservationUtc: null,
				flightCategoryCounts: null,
				windStats: null,
				error: `Invalid ICAO code "${icao}". Expected a 3–4 character alphanumeric airfield identifier (e.g. KSFO).`,
				retryNote: "Provide a valid ICAO code and try again.",
				note: `Invalid ICAO code "${icao}".`,
				observations: [] as FormattedMetar[],
			}
		}

		const rawHours =
			typeof hours === "number" && Number.isFinite(hours)
				? Math.round(hours)
				: DEFAULT_HISTORY_HOURS
		const clampedHours = Math.min(Math.max(rawHours, 1), MAX_HISTORY_HOURS)
		const wasClamped = clampedHours !== rawHours

		const fetchResult = await fetchNoaaMetarWithRetry({
			ids: normalizedIcao,
			hours: String(clampedHours),
		})

		if (!fetchResult.ok) {
			return {
				status: "error",
				icao: normalizedIcao,
				hoursRequested: clampedHours,
				retrievedAtIsoUtc: retrievedAt.toISOString(),
				attempts: fetchResult.attempts,
				recordCount: 0,
				newestObservationUtc: null,
				oldestObservationUtc: null,
				flightCategoryCounts: null,
				windStats: null,
				error: fetchResult.error,
				retryNote: fetchResult.retryNote,
				note: fetchResult.error,
				observations: [] as FormattedMetar[],
			}
		}

		const observations = fetchResult.data.map((raw) =>
			formatMetarObservation(raw, normalizedIcao),
		)

		const flightCategoryCounts: Record<string, number> = {
			VFR: 0,
			MVFR: 0,
			IFR: 0,
			LIFR: 0,
			Unavailable: 0,
		}
		const windSpeeds: number[] = []

		for (const obs of observations) {
			const key = obs.flightCategory ?? "Unavailable"
			flightCategoryCounts[key] = (flightCategoryCounts[key] ?? 0) + 1
			if (obs.windSpeedKt !== null) {
				windSpeeds.push(obs.windSpeedKt)
			}
		}

		const windStats =
			windSpeeds.length > 0
				? {
						minKt: Math.min(...windSpeeds),
						maxKt: Math.max(...windSpeeds),
						avgKt:
							Math.round(
								(windSpeeds.reduce((a, b) => a + b, 0) / windSpeeds.length) *
									10,
							) / 10,
						samplesWithWind: windSpeeds.length,
					}
				: null

		return {
			status: observations.length > 0 ? "ok" : "empty",
			icao: normalizedIcao,
			hoursRequested: clampedHours,
			retrievedAtIsoUtc: retrievedAt.toISOString(),
			attempts: fetchResult.attempts,
			recordCount: observations.length,
			newestObservationUtc: observations[0]?.observedAtUtc ?? null,
			oldestObservationUtc:
				observations[observations.length - 1]?.observedAtUtc ?? null,
			flightCategoryCounts,
			windStats,
			error: null,
			retryNote: null,
			note:
				observations.length === 0
					? `NOAA Aviation Weather API returned no historical METAR records for ${normalizedIcao} in the past ${clampedHours} hours.`
					: wasClamped
						? `Requested hours (${rawHours}) was clamped to allowed range 1–${MAX_HISTORY_HOURS} hours (${clampedHours}h used).`
						: `Retrieved ${observations.length} historical METAR observations for ${normalizedIcao} covering up to ${clampedHours} hours.`,
			observations,
		}
	},
})
