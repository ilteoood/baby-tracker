import type { TranslationKey } from "../locales/it";
import type { BabyEvent, EventData, EventKind } from "./types";

export interface DataFields {
	name: string;
	dose: string;
	food: string;
	celsius: string;
	amountMl: string;
	weightGrams: string;
	heightMm: string;
	headMm: string;
}

export const EMPTY_FIELDS: DataFields = {
	name: "",
	dose: "",
	food: "",
	celsius: "",
	amountMl: "",
	weightGrams: "",
	heightMm: "",
	headMm: "",
};

export type DataParseResult =
	{ ok: true; data: EventData } | { ok: false; errorKey: TranslationKey };

interface Range {
	min: number;
	max: number;
}

const CELSIUS_RANGE: Range = { min: 30, max: 45 };
const BOTTLE_ML_RANGE: Range = { min: 1, max: 1000 };
const PUMPING_ML_RANGE: Range = { min: 1, max: 2000 };
const GROWTH_RANGES = {
	weightGrams: { min: 200, max: 30_000 },
	heightMm: { min: 200, max: 1500 },
	headMm: { min: 200, max: 700 },
} as const;

export const MAX_LENGTHS = {
	note: 2000,
	milestone: 500,
	food: 120,
	medicineName: 100,
	medicineDose: 60,
} as const;

const isWithin = (value: number, range: Range): boolean =>
	Number.isFinite(value) && value >= range.min && value <= range.max;

const stringify = (value: number | undefined): string =>
	value === undefined ? "" : String(value);

export const fieldsFromEvent = (event: BabyEvent): DataFields => ({
	name: event.data.name ?? "",
	dose: event.data.dose ?? "",
	food: event.data.food ?? "",
	celsius: stringify(event.data.celsius),
	amountMl: stringify(event.data.amountMl),
	weightGrams: stringify(event.data.weightGrams),
	heightMm: stringify(event.data.heightMm),
	headMm: stringify(event.data.headMm),
});

export const parseNumber = (text: string): number | undefined => {
	const trimmed = text.trim();
	if (trimmed === "") return undefined;
	return Number(trimmed.replace(",", "."));
};

const parseAmount = (
	text: string,
	range: Range,
	errorKey: TranslationKey,
	required: boolean,
): DataParseResult => {
	const amount = parseNumber(text);
	if (amount === undefined) {
		return required ? { ok: false, errorKey } : { ok: true, data: {} };
	}
	if (!isWithin(amount, range)) return { ok: false, errorKey };
	return { ok: true, data: { amountMl: Math.round(amount) } };
};

const parseGrowth = (fields: DataFields): DataParseResult => {
	const measurements = {
		weightGrams: parseNumber(fields.weightGrams),
		heightMm: parseNumber(fields.heightMm),
		headMm: parseNumber(fields.headMm),
	};
	const entries = Object.entries(measurements).filter(
		([, value]) => value !== undefined,
	);
	if (entries.length === 0)
		return { ok: false, errorKey: "validation.growthAtLeastOne" };
	const data: EventData = {};
	for (const [name, value] of entries) {
		const measurement = name as keyof typeof GROWTH_RANGES;
		if (value === undefined || !isWithin(value, GROWTH_RANGES[measurement])) {
			return { ok: false, errorKey: "validation.growthRange" };
		}
		data[measurement] = Math.round(value);
	}
	return { ok: true, data };
};

const parseTemperature = (fields: DataFields): DataParseResult => {
	const celsius = parseNumber(fields.celsius);
	if (celsius === undefined || !isWithin(celsius, CELSIUS_RANGE)) {
		return { ok: false, errorKey: "validation.celsiusRange" };
	}
	return { ok: true, data: { celsius } };
};

const parseMedicine = (fields: DataFields): DataParseResult => {
	const name = fields.name.trim();
	if (!name) return { ok: false, errorKey: "validation.medicineNameRequired" };
	const dose = fields.dose.trim();
	return { ok: true, data: dose ? { name, dose } : { name } };
};

const parseFeed = (
	subtype: string | null,
	fields: DataFields,
): DataParseResult => {
	if (subtype === "bottle") {
		return parseAmount(
			fields.amountMl,
			BOTTLE_ML_RANGE,
			"validation.amountRange",
			true,
		);
	}
	if (subtype === "solids") {
		const food = fields.food.trim();
		return { ok: true, data: food ? { food } : {} };
	}
	return { ok: true, data: {} };
};

export const parseEventData = (
	kind: EventKind,
	subtype: string | null,
	fields: DataFields,
	note: string,
): DataParseResult => {
	switch (kind) {
		case "feed":
			return parseFeed(subtype, fields);
		case "medicine":
			return parseMedicine(fields);
		case "temperature":
			return parseTemperature(fields);
		case "growth":
			return parseGrowth(fields);
		case "pumping":
			return parseAmount(
				fields.amountMl,
				PUMPING_ML_RANGE,
				"validation.pumpingRange",
				false,
			);
		case "milestone":
		case "note":
			return note.trim()
				? { ok: true, data: {} }
				: { ok: false, errorKey: "validation.noteRequired" };
		default:
			return { ok: true, data: {} };
	}
};
