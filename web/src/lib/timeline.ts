import type { BabyEvent } from "./types";

export const PENDING_ID_PREFIX = "pending-";

export const isPendingId = (id: string): boolean =>
	id.startsWith(PENDING_ID_PREFIX);

const compareIdsDescending = (a: string, b: string): number => {
	if (a === b) return 0;
	return a < b ? 1 : -1;
};

export const sortNewestFirst = (events: BabyEvent[]): BabyEvent[] =>
	[...events].sort(
		(a, b) => b.startedAt - a.startedAt || compareIdsDescending(a.id, b.id),
	);

export const upsertEvent = (
	events: BabyEvent[],
	event: BabyEvent,
): BabyEvent[] =>
	sortNewestFirst([
		...events.filter((existing) => existing.id !== event.id),
		event,
	]);

export const removeEvent = (events: BabyEvent[], id: string): BabyEvent[] =>
	events.filter((event) => event.id !== id);

export const unionById = (...lists: BabyEvent[][]): BabyEvent[] => {
	const byId = new Map<string, BabyEvent>();
	for (const event of lists.flat()) byId.set(event.id, event);
	return sortNewestFirst([...byId.values()]);
};

export interface FreshWindow {
	page: BabyEvent[];
	pageLimit: number;
	active: BabyEvent[];
}

export const mergeFreshWindow = (
	current: BabyEvent[],
	fresh: FreshWindow,
): BabyEvent[] => {
	const incoming = unionById(fresh.page, fresh.active);
	const activeIds = new Set(fresh.active.map((event) => event.id));
	const pageIsComplete = fresh.page.length < fresh.pageLimit;
	const oldestInPage = fresh.page.reduce(
		(oldest, event) => Math.min(oldest, event.startedAt),
		Number.POSITIVE_INFINITY,
	);
	const olderKept = pageIsComplete
		? []
		: current.filter(
				(event) =>
					event.startedAt < oldestInPage &&
					(event.endedAt !== null || activeIds.has(event.id)),
			);
	const pending = current.filter((event) => isPendingId(event.id));
	return unionById(incoming, olderKept, pending);
};

export const appendOlder = (
	current: BabyEvent[],
	older: BabyEvent[],
): BabyEvent[] => unionById(current, older);

export const getActiveEvents = (events: BabyEvent[]): BabyEvent[] =>
	events.filter((event) => event.endedAt === null);

export interface DayGroup {
	dayStart: number;
	events: BabyEvent[];
}

export const groupByDay = (
	events: BabyEvent[],
	startOfDayOf: (timestamp: number) => number,
): DayGroup[] => {
	const groups: DayGroup[] = [];
	for (const event of sortNewestFirst(events)) {
		const dayStart = startOfDayOf(event.startedAt);
		const last = groups[groups.length - 1];
		if (last && last.dayStart === dayStart) last.events.push(event);
		else groups.push({ dayStart, events: [event] });
	}
	return groups;
};
