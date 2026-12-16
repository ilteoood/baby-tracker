import { addDays, startOfDay } from "./time";
import type { BabyEvent } from "./types";

export interface DayStats {
	dayStart: number;
	sleepMs: number;
	feeds: number;
	pee: number;
	poop: number;
	mixed: number;
	diapers: number;
	bottleMl: number;
}

const emptyDay = (dayStart: number): DayStats => ({
	dayStart,
	sleepMs: 0,
	feeds: 0,
	pee: 0,
	poop: 0,
	mixed: 0,
	diapers: 0,
	bottleMl: 0,
});

const overlapMs = (
	start: number,
	end: number,
	windowStart: number,
	windowEnd: number,
): number =>
	Math.max(0, Math.min(end, windowEnd) - Math.max(start, windowStart));

export const buildDailyStats = (
	events: BabyEvent[],
	now: number,
	dayCount = 7,
): DayStats[] => {
	const todayStart = startOfDay(now);
	const days = Array.from({ length: dayCount }, (_, index) =>
		emptyDay(startOfDay(addDays(todayStart, index - (dayCount - 1)))),
	);

	for (const event of events) {
		if (event.kind === "sleep") {
			const end = event.endedAt ?? now;
			for (const day of days) {
				day.sleepMs += overlapMs(
					event.startedAt,
					end,
					day.dayStart,
					addDays(day.dayStart, 1),
				);
			}
			continue;
		}

		const day = days.find(
			(candidate) => candidate.dayStart === startOfDay(event.startedAt),
		);
		if (!day) continue;

		if (event.kind === "feed") {
			day.feeds += 1;
			if (event.subtype === "bottle") day.bottleMl += event.data.amountMl ?? 0;
		} else if (event.kind === "diaper") {
			day.diapers += 1;
			if (event.subtype === "pee") day.pee += 1;
			else if (event.subtype === "poop") day.poop += 1;
			else if (event.subtype === "mixed") day.mixed += 1;
		}
	}

	return days;
};

export const dayHasData = (day: DayStats): boolean =>
	day.sleepMs > 0 || day.feeds > 0 || day.diapers > 0;

export const averageOverActiveDays = (
	days: DayStats[],
	pick: (day: DayStats) => number,
): number => {
	const activeDays = days.filter(dayHasData);
	if (activeDays.length === 0) return 0;
	return (
		activeDays.reduce((total, day) => total + pick(day), 0) / activeDays.length
	);
};

export const poopCount = (day: DayStats): number => day.poop + day.mixed;
