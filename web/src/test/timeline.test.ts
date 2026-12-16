import { describe, expect, it } from "vitest";
import { buildEventsPath } from "../lib/api";
import { startOfDay } from "../lib/time";
import {
	appendOlder,
	getActiveEvents,
	groupByDay,
	isPendingId,
	mergeFreshWindow,
	PENDING_ID_PREFIX,
	removeEvent,
	sortNewestFirst,
	upsertEvent,
} from "../lib/timeline";
import { makeEvent } from "./factories";

const day = (dayOfMonth: number, hour = 12) =>
	new Date(2025, 5, dayOfMonth, hour).getTime();

describe("sorting and upserting", () => {
	it("orders newest first", () => {
		const older = makeEvent({ startedAt: day(1) });
		const newer = makeEvent({ startedAt: day(2) });
		expect(sortNewestFirst([older, newer])).toEqual([newer, older]);
	});

	it("replaces an existing event instead of duplicating it", () => {
		const original = makeEvent({ startedAt: day(1) });
		const edited = { ...original, note: "edited" };
		const result = upsertEvent([original], edited);
		expect(result).toEqual([edited]);
	});

	it("removes by id", () => {
		const keep = makeEvent();
		const drop = makeEvent();
		expect(removeEvent([keep, drop], drop.id)).toEqual([keep]);
	});
});

describe("tie-break", () => {
	it("orders identical start times by id descending like the server", () => {
		const startedAt = day(3);
		const low = makeEvent({ id: "aaa", startedAt });
		const high = makeEvent({ id: "zzz", startedAt });
		expect(sortNewestFirst([low, high])).toEqual([high, low]);
	});
});

describe("groupByDay", () => {
	it("groups consecutive events of the same local day, newest day first", () => {
		const morning = makeEvent({ startedAt: day(2, 8) });
		const evening = makeEvent({ startedAt: day(2, 20) });
		const previous = makeEvent({ startedAt: day(1, 23) });
		const groups = groupByDay([morning, previous, evening], startOfDay);
		expect(groups.map((group) => group.events)).toEqual([
			[evening, morning],
			[previous],
		]);
		expect(groups[0]?.dayStart).toBe(startOfDay(day(2)));
	});
});

describe("mergeFreshWindow", () => {
	it("keeps older loaded pages when the fresh page is full", () => {
		const fresh = makeEvent({ startedAt: day(5) });
		const loadedOlder = makeEvent({ startedAt: day(1) });
		const result = mergeFreshWindow([fresh, loadedOlder], {
			page: [fresh],
			pageLimit: 1,
			active: [],
		});
		expect(result).toContainEqual(loadedOlder);
	});

	it("drops events missing from a complete fresh page but keeps pending ones", () => {
		const gone = makeEvent({ startedAt: day(3) });
		const pending = makeEvent({
			id: `${PENDING_ID_PREFIX}1`,
			startedAt: day(4),
		});
		const fresh = makeEvent({ startedAt: day(5) });
		const result = mergeFreshWindow([gone, pending], {
			page: [fresh],
			pageLimit: 100,
			active: [],
		});
		expect(result.map((event) => event.id)).toEqual([fresh.id, pending.id]);
	});

	it("includes active timers even when they started before the page", () => {
		const active = makeEvent({
			kind: "sleep",
			startedAt: day(1),
			endedAt: null,
		});
		const fresh = makeEvent({ startedAt: day(5) });
		const result = mergeFreshWindow([], {
			page: [fresh],
			pageLimit: 100,
			active: [active],
		});
		expect(getActiveEvents(result)).toEqual([active]);
	});
});

describe("misc helpers", () => {
	it("appends older pages without duplicates", () => {
		const first = makeEvent({ startedAt: day(3) });
		const second = makeEvent({ startedAt: day(2) });
		expect(appendOlder([first], [first, second])).toEqual([first, second]);
	});

	it("recognises pending ids", () => {
		expect(isPendingId(`${PENDING_ID_PREFIX}7`)).toBe(true);
		expect(isPendingId("abc")).toBe(false);
	});
});

describe("buildEventsPath", () => {
	it("omits undefined parameters and includes the pagination tie-breaker", () => {
		expect(buildEventsPath({})).toBe("/api/events");
		expect(buildEventsPath({ before: 10, beforeId: "e1", limit: 50 })).toBe(
			"/api/events?before=10&beforeId=e1&limit=50",
		);
		expect(buildEventsPath({ from: 1, to: undefined })).toBe(
			"/api/events?from=1",
		);
	});
});
