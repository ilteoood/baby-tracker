import { useCallback } from "react";
import { describeEvent, summarizeEvent } from "../lib/describe";
import type { BabyEvent, EventData, EventKind } from "../lib/types";
import { useEditor } from "./EditorProvider";
import { type LoggedEvent, useEvents } from "./EventsProvider";
import { useI18n } from "./I18nProvider";
import { useToast } from "./ToastProvider";

export interface MomentInput {
	kind: EventKind;
	subtype?: string;
	data?: EventData;
	note?: string;
	startedAt?: number;
}

export interface TimerInput {
	kind: EventKind;
	subtype?: string;
	data?: EventData;
	note?: string;
}

export interface LogOptions {
	withNowSuffix?: boolean;
}

export function useEventActions() {
	const { t } = useI18n();
	const toast = useToast();
	const { openEditor } = useEditor();
	const { logEvent, stopTimer, deleteEvent } = useEvents();

	const announce = useCallback(
		(logged: LoggedEvent, message: string) => {
			const undo = async () => {
				const created = await logged.result;
				if (created) await deleteEvent(created.id);
			};
			const edit = async () => {
				const created = await logged.result;
				if (created) openEditor(created.id);
			};
			toast.push({
				message,
				actions: [
					{ label: t("toast.undo"), onAction: () => void undo() },
					{ label: t("toast.edit"), onAction: () => void edit() },
				],
			});
		},
		[deleteEvent, openEditor, t, toast],
	);

	const logMoment = useCallback(
		(input: MomentInput, options: LogOptions = {}) => {
			const startedAt = input.startedAt ?? Date.now();
			const logged = logEvent({ ...input, startedAt, endedAt: startedAt });
			const message = options.withNowSuffix
				? t("toast.savedNow", {
						what: describeEvent(logged.optimistic, t).title,
					})
				: t("toast.saved", { what: summarizeEvent(logged.optimistic, t) });
			announce(logged, message);
			return logged;
		},
		[announce, logEvent, t],
	);

	const startTimer = useCallback(
		(input: TimerInput) => {
			const logged = logEvent({
				...input,
				startedAt: Date.now(),
				endedAt: null,
			});
			announce(
				logged,
				t("toast.timerStarted", { what: summarizeEvent(logged.optimistic, t) }),
			);
			return logged;
		},
		[announce, logEvent, t],
	);

	const stopActive = useCallback(
		async (event: BabyEvent) => {
			const stopped = await stopTimer(event.id);
			if (!stopped) return;
			const duration = describeEvent(stopped, t).detail;
			toast.push({
				message: t("toast.timerStopped", {
					what: describeEvent(stopped, t).title,
					duration,
				}),
				actions: [
					{ label: t("toast.edit"), onAction: () => openEditor(stopped.id) },
				],
			});
		},
		[openEditor, stopTimer, t, toast],
	);

	return { logMoment, startTimer, stopActive };
}
