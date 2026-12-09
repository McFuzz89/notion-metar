export interface RunwayEnd {
	/** Runway designator, e.g. "25R" */
	designator: string
	/** Exact FAA true heading in degrees (1–360) for matching METAR true wind direction */
	trueHeading: number
	/** Runway length in feet (used as tie-breaker for parallel runways or calm winds) */
	lengthFt: number
}

export interface AirfieldConfig {
	icao: string
	name: string
	city: string
	runways: RunwayEnd[]
}

/**
 * Official FAA runway data (from NOAA/FAA airport database) for the 10 Bay Area airfields.
 * True headings are used because METAR wind directions are reported in degrees True.
 * Reciprocal runway ends are +180 degrees from the lower-numbered end's true alignment.
 */
export const BAY_AREA_AIRFIELDS: readonly AirfieldConfig[] = [
	{
		icao: "KLVK",
		name: "Livermore Municipal Airport",
		city: "Livermore, CA",
		runways: [
			{ designator: "07L", trueHeading: 90, lengthFt: 5253 },
			{ designator: "25R", trueHeading: 270, lengthFt: 5253 },
			{ designator: "07R", trueHeading: 90, lengthFt: 2699 },
			{ designator: "25L", trueHeading: 270, lengthFt: 2699 },
		],
	},
	{
		icao: "KTCY",
		name: "Tracy Municipal Airport",
		city: "Tracy, CA",
		runways: [
			{ designator: "12", trueHeading: 132, lengthFt: 4001 },
			{ designator: "30", trueHeading: 312, lengthFt: 4001 },
			{ designator: "08", trueHeading: 90, lengthFt: 3438 },
			{ designator: "26", trueHeading: 270, lengthFt: 3438 },
		],
	},
	{
		icao: "KHWD",
		name: "Hayward Executive Airport",
		city: "Hayward, CA",
		runways: [
			{ designator: "10R", trueHeading: 120, lengthFt: 5694 },
			{ designator: "28L", trueHeading: 300, lengthFt: 5694 },
			{ designator: "10L", trueHeading: 120, lengthFt: 3108 },
			{ designator: "28R", trueHeading: 300, lengthFt: 3108 },
		],
	},
	{
		icao: "KCCR",
		name: "Buchanan Field Airport",
		city: "Concord, CA",
		runways: [
			{ designator: "01L", trueHeading: 24, lengthFt: 5001 },
			{ designator: "19R", trueHeading: 204, lengthFt: 5001 },
			{ designator: "14L", trueHeading: 154, lengthFt: 4602 },
			{ designator: "32R", trueHeading: 334, lengthFt: 4602 },
			{ designator: "14R", trueHeading: 154, lengthFt: 2798 },
			{ designator: "32L", trueHeading: 334, lengthFt: 2798 },
			{ designator: "01R", trueHeading: 24, lengthFt: 2770 },
			{ designator: "19L", trueHeading: 204, lengthFt: 2770 },
		],
	},
	{
		icao: "KSJC",
		name: "Norman Y. Mineta San Jose International Airport",
		city: "San Jose, CA",
		runways: [
			{ designator: "12R", trueHeading: 139, lengthFt: 11000 },
			{ designator: "30L", trueHeading: 319, lengthFt: 11000 },
			{ designator: "12L", trueHeading: 139, lengthFt: 11000 },
			{ designator: "30R", trueHeading: 319, lengthFt: 11000 },
		],
	},
	{
		icao: "KOAK",
		name: "Oakland San Francisco Bay Airport",
		city: "Oakland, CA",
		runways: [
			{ designator: "12", trueHeading: 130, lengthFt: 10520 },
			{ designator: "30", trueHeading: 310, lengthFt: 10520 },
			{ designator: "10R", trueHeading: 112, lengthFt: 6213 },
			{ designator: "28L", trueHeading: 292, lengthFt: 6213 },
			{ designator: "10L", trueHeading: 112, lengthFt: 5457 },
			{ designator: "28R", trueHeading: 292, lengthFt: 5457 },
			{ designator: "15", trueHeading: 164, lengthFt: 3376 },
			{ designator: "33", trueHeading: 344, lengthFt: 3376 },
		],
	},
	{
		icao: "KSFO",
		name: "San Francisco International Airport",
		city: "San Francisco, CA",
		runways: [
			{ designator: "10L", trueHeading: 118, lengthFt: 11870 },
			{ designator: "28R", trueHeading: 298, lengthFt: 11870 },
			{ designator: "10R", trueHeading: 118, lengthFt: 11381 },
			{ designator: "28L", trueHeading: 298, lengthFt: 11381 },
			{ designator: "01R", trueHeading: 28, lengthFt: 8650 },
			{ designator: "19L", trueHeading: 208, lengthFt: 8650 },
			{ designator: "01L", trueHeading: 28, lengthFt: 7650 },
			{ designator: "19R", trueHeading: 208, lengthFt: 7650 },
		],
	},
	{
		icao: "KHAF",
		name: "Half Moon Bay Airport",
		city: "Half Moon Bay, CA",
		runways: [
			{ designator: "12", trueHeading: 137, lengthFt: 5000 },
			{ designator: "30", trueHeading: 317, lengthFt: 5000 },
		],
	},
	{
		icao: "KAPC",
		name: "Napa County Airport",
		city: "Napa, CA",
		runways: [
			{ designator: "01L", trueHeading: 21, lengthFt: 5930 },
			{ designator: "19R", trueHeading: 201, lengthFt: 5930 },
			{ designator: "06", trueHeading: 77, lengthFt: 5008 },
			{ designator: "24", trueHeading: 257, lengthFt: 5008 },
			{ designator: "01R", trueHeading: 21, lengthFt: 2510 },
			{ designator: "19L", trueHeading: 201, lengthFt: 2510 },
		],
	},
	{
		icao: "KPAO",
		name: "Palo Alto Airport",
		city: "Palo Alto, CA",
		runways: [
			{ designator: "13", trueHeading: 142, lengthFt: 2441 },
			{ designator: "31", trueHeading: 322, lengthFt: 2441 },
		],
	},
] as const

export const BAY_AREA_ICAO_LIST: readonly string[] = BAY_AREA_AIRFIELDS.map(
	(a) => a.icao,
)

export const AIRFIELD_BY_ICAO: ReadonlyMap<string, AirfieldConfig> = new Map(
	BAY_AREA_AIRFIELDS.map((a) => [a.icao, a]),
)
