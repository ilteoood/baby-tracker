import { describe, expect, it } from "vitest";
import { buildEditPatch, type EditFormState } from "../lib/editPatch";
import { EMPTY_FIELDS, fieldsFromEvent } from "../lib/eventData";
import { MINUTE_MS, toDatetimeLocalValue } from "../lib/time";
import { makeEvent } from "./factories";

const now = new Date(2025, 5, 15, 12, 0, 30).getTime();

const formFor = (
	event: ReturnType<typeof makeEvent>,
	overrides: Partial<EditFormState> = {},
): EditFormState => ({
	subtype: event.subtype,
	startedAt: toDatetimeLocalValue(event.startedAt),
	endedAt: toDatetimeLocalValue(event.endedAt ?? now),
	running: event.endedAt === null,
	hasDuration: event.kind === "sleep",
	fields: fieldsFromEvent(event),
	note: event.note,
	...overrides,
});

describe("buildEditPatch", () => {
	it("sends an empty patch when nothing changed, keeping a running timer open", () => {
		const running = makeEvent({
			kind: "sleep",
			startedAt: now - 30 * MINUTE_MS - 17_000,
			endedAt: null,
		});
		expect(buildEditPatch(running, formFor(running), now)).toEqual({
			ok: true,
			patch: {},
		});
	});

	it("does not truncate seconds of untouched timestamps", () => {
		const finished = makeEvent({
			kind: "sleep",
			startedAt: now - 90 * MINUTE_MS - 12_345,
			endedAt: now - 30 * MINUTE_MS - 6_789,
		});
		const result = buildEditPatch(
			finished,
			formFor(finished, { note: "slept well" }),
			now,
		);
		expect(result).toEqual({ ok: true, patch: { note: "slept well" } });
	});

	it("sends only the end when a running timer is stopped", () => {
		const running = makeEvent({
			kind: "sleep",
			startedAt: now - 60 * MINUTE_MS,
			endedAt: null,
		});
		const result = buildEditPatch(
			running,
			formFor(running, { running: false, endedAt: toDatetimeLocalValue(now) }),
			now,
		);
		expect(result.ok && Object.keys(result.patch)).toEqual(["endedAt"]);
	});

	it("keeps endedAt equal to startedAt for instant events", () => {
		const diaper = makeEvent({
			kind: "diaper",
			subtype: "pee",
			startedAt: now - 60 * MINUTE_MS,
			endedAt: now - 60 * MINUTE_MS,
		});
		const result = buildEditPatch(
			diaper,
			formFor(diaper, {
				startedAt: toDatetimeLocalValue(now - 30 * MINUTE_MS),
			}),
			now,
		);
		expect(result).toMatchObject({ ok: true });
		if (!result.ok) return;
		expect(result.patch.startedAt).toBe(result.patch.endedAt);
	});

	it("rejects dates beyond the future tolerance and inverted ranges", () => {
		const finished = makeEvent({
			kind: "sleep",
			startedAt: now - 60 * MINUTE_MS,
			endedAt: now - 30 * MINUTE_MS,
		});
		expect(
			buildEditPatch(
				finished,
				formFor(finished, {
					startedAt: toDatetimeLocalValue(now + 30 * MINUTE_MS),
				}),
				now,
			),
		).toEqual({ ok: false, errorKey: "validation.dateFuture" });
		expect(
			buildEditPatch(
				finished,
				formFor(finished, {
					endedAt: toDatetimeLocalValue(now - 90 * MINUTE_MS),
				}),
				now,
			),
		).toEqual({ ok: false, errorKey: "validation.endBeforeStart" });
	});

	it("sends data only when the form data changed", () => {
		const bottle = makeEvent({
			kind: "feed",
			subtype: "bottle",
			startedAt: now - 10 * MINUTE_MS,
			endedAt: now - 10 * MINUTE_MS,
			data: { amountMl: 90 },
		});
		const result = buildEditPatch(
			bottle,
			formFor(bottle, { fields: { ...EMPTY_FIELDS, amountMl: "120" } }),
			now,
		);
		expect(result).toEqual({ ok: true, patch: { data: { amountMl: 120 } } });
	});
});
