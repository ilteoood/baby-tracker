import { describe, expect, it } from "vitest";
import {
	addDays,
	classifyDay,
	computeAge,
	formatClock,
	formatDuration,
	fromDatetimeLocalValue,
	HOUR_MS,
	MINUTE_MS,
	startOfDay,
	toDateInputValue,
	toDatetimeLocalValue,
} from "../lib/time";

const localNoon = (year: number, month: number, day: number) =>
	new Date(year, month - 1, day, 12, 0, 0).getTime();

describe("formatDuration", () => {
	it("formats seconds, minutes and hours", () => {
		expect(formatDuration(45_000)).toBe("45s");
		expect(formatDuration(12 * MINUTE_MS)).toBe("12 min");
		expect(formatDuration(HOUR_MS)).toBe("1h");
		expect(formatDuration(HOUR_MS + 20 * MINUTE_MS)).toBe("1h 20m");
	});

	it("never goes negative", () => {
		expect(formatDuration(-5000)).toBe("0s");
	});
});

describe("formatClock", () => {
	it("pads hours, minutes and seconds", () => {
		expect(formatClock(0)).toBe("00:00:00");
		expect(formatClock(HOUR_MS + 2 * MINUTE_MS + 3000)).toBe("01:02:03");
	});
});

describe("datetime-local helpers", () => {
	it("round-trips a timestamp truncated to the minute", () => {
		const timestamp = new Date(2025, 2, 9, 7, 5, 0).getTime();
		const value = toDatetimeLocalValue(timestamp);
		expect(value).toBe("2025-03-09T07:05");
		expect(fromDatetimeLocalValue(value)).toBe(timestamp);
	});

	it("rejects invalid input", () => {
		expect(fromDatetimeLocalValue("not a date")).toBeNull();
	});

	it("formats date inputs in local time", () => {
		expect(toDateInputValue(localNoon(2025, 1, 5))).toBe("2025-01-05");
	});
});

describe("day helpers", () => {
	it("computes start of day and shifts by calendar days", () => {
		const noon = localNoon(2025, 3, 30);
		expect(new Date(startOfDay(noon)).getHours()).toBe(0);
		expect(toDateInputValue(addDays(noon, 1))).toBe("2025-03-31");
		expect(toDateInputValue(addDays(noon, -30))).toBe("2025-02-28");
	});

	it("classifies today, yesterday and older days", () => {
		const now = localNoon(2025, 6, 15);
		expect(classifyDay(startOfDay(now), now)).toBe("today");
		expect(classifyDay(startOfDay(addDays(now, -1)), now)).toBe("yesterday");
		expect(classifyDay(startOfDay(addDays(now, -2)), now)).toBe("other");
	});
});

describe("computeAge", () => {
	const now = localNoon(2025, 6, 15);

	it("returns days for the first two weeks", () => {
		expect(computeAge("2025-06-15", now)).toEqual({ unit: "days", count: 0 });
		expect(computeAge("2025-06-05", now)).toEqual({ unit: "days", count: 10 });
	});

	it("returns weeks until two months", () => {
		expect(computeAge("2025-06-01", now)).toEqual({ unit: "weeks", count: 2 });
		expect(computeAge("2025-04-20", now)).toEqual({ unit: "weeks", count: 8 });
	});

	it("returns months from two months on", () => {
		expect(computeAge("2025-04-15", now)).toEqual({ unit: "months", count: 2 });
		expect(computeAge("2024-12-14", now)).toEqual({ unit: "months", count: 6 });
	});

	it("ignores future and malformed dates", () => {
		expect(computeAge("2025-07-01", now)).toBeNull();
		expect(computeAge("yesterday", now)).toBeNull();
	});
});
