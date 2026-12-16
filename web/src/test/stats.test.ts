import { describe, expect, it } from "vitest";
import {
	averageOverActiveDays,
	buildDailyStats,
	dayHasData,
	poopCount,
} from "../lib/stats";
import { addDays, HOUR_MS, startOfDay } from "../lib/time";
import { makeEvent } from "./factories";

const now = new Date(2025, 5, 15, 14, 0, 0).getTime();
const todayStart = startOfDay(now);
const at = (daysAgo: number, hour: number) =>
	addDays(todayStart, -daysAgo) + hour * HOUR_MS;

describe("buildDailyStats", () => {
	it("returns seven days ordered oldest to newest", () => {
		const days = buildDailyStats([], now);
		expect(days).toHaveLength(7);
		expect(days.at(-1)?.dayStart).toBe(todayStart);
		expect(days[0]?.dayStart).toBe(startOfDay(addDays(todayStart, -6)));
	});

	it("counts feeds, bottle volume and diaper kinds per day", () => {
		const events = [
			makeEvent({
				kind: "feed",
				subtype: "bottle",
				startedAt: at(0, 8),
				data: { amountMl: 90 },
			}),
			makeEvent({
				kind: "feed",
				subtype: "bottle",
				startedAt: at(0, 11),
				data: { amountMl: 60 },
			}),
			makeEvent({ kind: "feed", subtype: "breast_left", startedAt: at(1, 9) }),
			makeEvent({ kind: "diaper", subtype: "pee", startedAt: at(0, 9) }),
			makeEvent({ kind: "diaper", subtype: "poop", startedAt: at(0, 10) }),
			makeEvent({ kind: "diaper", subtype: "mixed", startedAt: at(0, 12) }),
		];
		const [today, yesterday] = buildDailyStats(events, now).reverse();
		expect(today).toMatchObject({
			feeds: 2,
			bottleMl: 150,
			diapers: 3,
			pee: 1,
			poop: 1,
			mixed: 1,
		});
		expect(today && poopCount(today)).toBe(2);
		expect(yesterday).toMatchObject({ feeds: 1, bottleMl: 0, diapers: 0 });
	});

	it("splits sleep across midnight and counts a running sleep up to now", () => {
		const events = [
			makeEvent({ kind: "sleep", startedAt: at(1, 22), endedAt: at(0, 2) }),
			makeEvent({ kind: "sleep", startedAt: at(0, 12), endedAt: null }),
		];
		const [today, yesterday] = buildDailyStats(events, now).reverse();
		expect(yesterday?.sleepMs).toBe(2 * HOUR_MS);
		expect(today?.sleepMs).toBe(2 * HOUR_MS + 2 * HOUR_MS);
	});

	it("ignores events outside the window", () => {
		const events = [makeEvent({ kind: "feed", startedAt: at(10, 9) })];
		expect(buildDailyStats(events, now).every((day) => day.feeds === 0)).toBe(
			true,
		);
	});
});

describe("averageOverActiveDays", () => {
	it("averages only days that have data", () => {
		const events = [
			makeEvent({ kind: "feed", startedAt: at(0, 8) }),
			makeEvent({ kind: "feed", startedAt: at(0, 9) }),
			makeEvent({ kind: "feed", startedAt: at(2, 9) }),
			makeEvent({ kind: "feed", startedAt: at(2, 10) }),
			makeEvent({ kind: "feed", startedAt: at(2, 11) }),
			makeEvent({ kind: "feed", startedAt: at(2, 12) }),
		];
		const days = buildDailyStats(events, now);
		expect(days.filter(dayHasData)).toHaveLength(2);
		expect(averageOverActiveDays(days, (day) => day.feeds)).toBe(3);
	});

	it("returns zero without data", () => {
		expect(
			averageOverActiveDays(buildDailyStats([], now), (day) => day.feeds),
		).toBe(0);
	});
});
