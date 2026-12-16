import type { TranslationKey } from "../locales/it";
import { type DataFields, fieldsFromEvent, parseEventData } from "./eventData";
import {
	fromDatetimeLocalValue,
	MINUTE_MS,
	toDatetimeLocalValue,
} from "./time";
import type { BabyEvent, EventPatch } from "./types";

export const FUTURE_TOLERANCE_MS = 10 * MINUTE_MS;

export interface EditFormState {
	subtype: string | null;
	startedAt: string;
	endedAt: string;
	running: boolean;
	hasDuration: boolean;
	fields: DataFields;
	note: string;
}

export type EditPatchResult =
	{ ok: true; patch: EventPatch } | { ok: false; errorKey: TranslationKey };

const fail = (errorKey: TranslationKey): EditPatchResult => ({
	ok: false,
	errorKey,
});

const resolveEnd = (
	event: BabyEvent,
	form: EditFormState,
	effectiveStart: number,
	startChanged: boolean,
): number | null | undefined => {
	if (!form.hasDuration) return effectiveStart;
	const initialEndedAt =
		event.endedAt === null ? null : toDatetimeLocalValue(event.endedAt);
	if (!form.running && form.endedAt !== initialEndedAt) {
		return fromDatetimeLocalValue(form.endedAt) ?? undefined;
	}
	if (startChanged && event.endedAt === event.startedAt) return effectiveStart;
	return event.endedAt;
};

export const buildEditPatch = (
	event: BabyEvent,
	form: EditFormState,
	now: number,
): EditPatchResult => {
	const patch: EventPatch = {};
	const startedMs = fromDatetimeLocalValue(form.startedAt);
	if (startedMs === null) return fail("validation.dateInvalid");
	const startChanged = form.startedAt !== toDatetimeLocalValue(event.startedAt);
	const effectiveStart = startChanged ? startedMs : event.startedAt;
	if (startChanged) patch.startedAt = startedMs;

	const effectiveEnd = resolveEnd(event, form, effectiveStart, startChanged);
	if (effectiveEnd === undefined) return fail("validation.dateInvalid");
	if (effectiveEnd !== event.endedAt) patch.endedAt = effectiveEnd;

	const futureLimit = now + FUTURE_TOLERANCE_MS;
	if (effectiveStart > futureLimit) return fail("validation.dateFuture");
	if (effectiveEnd !== null) {
		if (effectiveEnd > futureLimit) return fail("validation.dateFuture");
		if (effectiveEnd < effectiveStart) return fail("validation.endBeforeStart");
	}

	const parsed = parseEventData(
		event.kind,
		form.subtype,
		form.fields,
		form.note,
	);
	if (!parsed.ok) return fail(parsed.errorKey);

	const subtypeChanged = form.subtype !== event.subtype;
	if (subtypeChanged && form.subtype !== null) patch.subtype = form.subtype;
	const fieldsChanged =
		JSON.stringify(form.fields) !== JSON.stringify(fieldsFromEvent(event));
	if (subtypeChanged || fieldsChanged) patch.data = parsed.data;
	if (form.note.trim() !== event.note) patch.note = form.note.trim();
	return { ok: true, patch };
};
