import { describe, expect, it } from "vitest";
import {
	EMPTY_FIELDS,
	fieldsFromEvent,
	parseEventData,
	parseNumber,
} from "../lib/eventData";
import { makeEvent } from "./factories";

const withFields = (fields: Partial<typeof EMPTY_FIELDS>) => ({
	...EMPTY_FIELDS,
	...fields,
});

describe("parseNumber", () => {
	it("accepts comma decimals and blank input", () => {
		expect(parseNumber("37,5")).toBe(37.5);
		expect(parseNumber("  ")).toBeUndefined();
	});
});

describe("parseEventData", () => {
	it("requires a bottle amount within range", () => {
		expect(parseEventData("feed", "bottle", EMPTY_FIELDS, "")).toEqual({
			ok: false,
			errorKey: "validation.amountRange",
		});
		expect(
			parseEventData("feed", "bottle", withFields({ amountMl: "1500" }), ""),
		).toMatchObject({ ok: false });
		expect(
			parseEventData("feed", "bottle", withFields({ amountMl: "90" }), ""),
		).toEqual({
			ok: true,
			data: { amountMl: 90 },
		});
	});

	it("keeps solids food optional", () => {
		expect(parseEventData("feed", "solids", EMPTY_FIELDS, "")).toEqual({
			ok: true,
			data: {},
		});
		expect(
			parseEventData("feed", "solids", withFields({ food: " pear " }), ""),
		).toEqual({
			ok: true,
			data: { food: "pear" },
		});
	});

	it("validates temperature between 30 and 45", () => {
		expect(
			parseEventData("temperature", null, withFields({ celsius: "29" }), ""),
		).toMatchObject({ ok: false });
		expect(
			parseEventData("temperature", null, withFields({ celsius: "37,5" }), ""),
		).toEqual({
			ok: true,
			data: { celsius: 37.5 },
		});
	});

	it("requires a medicine name and trims the dose", () => {
		expect(parseEventData("medicine", null, EMPTY_FIELDS, "")).toEqual({
			ok: false,
			errorKey: "validation.medicineNameRequired",
		});
		expect(
			parseEventData(
				"medicine",
				null,
				withFields({ name: "Vitamin D", dose: " 2 drops " }),
				"",
			),
		).toEqual({ ok: true, data: { name: "Vitamin D", dose: "2 drops" } });
	});

	it("requires at least one positive growth measurement", () => {
		expect(parseEventData("growth", null, EMPTY_FIELDS, "")).toEqual({
			ok: false,
			errorKey: "validation.growthAtLeastOne",
		});
		expect(
			parseEventData("growth", null, withFields({ weightGrams: "100" }), ""),
		).toEqual({
			ok: false,
			errorKey: "validation.growthRange",
		});
		expect(
			parseEventData(
				"growth",
				null,
				withFields({ weightGrams: "3500", headMm: "350" }),
				"",
			),
		).toEqual({
			ok: true,
			data: { weightGrams: 3500, headMm: 350 },
		});
	});

	it("requires text for milestones and notes", () => {
		expect(parseEventData("milestone", null, EMPTY_FIELDS, "  ")).toMatchObject(
			{ ok: false },
		);
		expect(parseEventData("note", null, EMPTY_FIELDS, "first smile")).toEqual({
			ok: true,
			data: {},
		});
	});

	it("allows pumping without an amount", () => {
		expect(parseEventData("pumping", "left", EMPTY_FIELDS, "")).toEqual({
			ok: true,
			data: {},
		});
	});
});

describe("fieldsFromEvent", () => {
	it("stringifies numeric data for form inputs", () => {
		const event = makeEvent({ kind: "temperature", data: { celsius: 37.2 } });
		expect(fieldsFromEvent(event)).toMatchObject({ celsius: "37.2", name: "" });
	});
});
