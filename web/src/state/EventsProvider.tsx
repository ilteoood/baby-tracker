import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { ApiError, api } from "../lib/api";
import { SECOND_MS } from "../lib/time";
import {
	appendOlder,
	getActiveEvents,
	isPendingId,
	mergeFreshWindow,
	PENDING_ID_PREFIX,
	removeEvent,
	upsertEvent,
} from "../lib/timeline";
import type { BabyEvent, EventPatch, NewEvent } from "../lib/types";
import type { TranslationKey } from "../locales/it";
import { useI18n } from "./I18nProvider";
import { useAuthenticatedSession } from "./SessionProvider";
import { useToast } from "./ToastProvider";

export type LoadStatus = "loading" | "ready" | "error";

export interface LoggedEvent {
	optimistic: BabyEvent;
	result: Promise<BabyEvent | null>;
}

interface EventsValue {
	events: BabyEvent[];
	activeEvents: BabyEvent[];
	status: LoadStatus;
	hasMore: boolean;
	loadingMore: boolean;
	refresh: () => Promise<void>;
	loadMore: () => Promise<void>;
	logEvent: (input: NewEvent) => LoggedEvent;
	updateEvent: (
		id: string,
		patch: EventPatch,
		onFailure?: (errorKey: TranslationKey) => void,
	) => Promise<BabyEvent | null>;
	stopTimer: (id: string) => Promise<BabyEvent | null>;
	deleteEvent: (id: string) => Promise<boolean>;
}

const FIRST_PAGE_LIMIT = 100;
const OLDER_PAGE_LIMIT = 60;
const BACKGROUND_REFRESH_MS = 30 * SECOND_MS;
const MIN_FOCUS_REFRESH_GAP_MS = 10 * SECOND_MS;

const updateFailureKey = (error: unknown): TranslationKey => {
	if (!(error instanceof ApiError)) return "toast.errorUpdate";
	if (error.status === 409) return "toast.errorConflict";
	return error.isNetworkFailure ? "toast.errorNetwork" : "toast.errorUpdate";
};

const EventsContext = createContext<EventsValue | null>(null);

export function EventsProvider({ children }: { children: ReactNode }) {
	const { t } = useI18n();
	const toast = useToast();
	const { me } = useAuthenticatedSession();
	const [events, setEvents] = useState<BabyEvent[]>([]);
	const [status, setStatus] = useState<LoadStatus>("loading");
	const [hasMore, setHasMore] = useState(false);
	const [loadingMore, setLoadingMore] = useState(false);
	const eventsRef = useRef<BabyEvent[]>([]);
	const refreshInFlight = useRef(false);
	const refreshRequested = useRef(false);
	const inFlightMutations = useRef(0);
	const mutationVersion = useRef(0);
	const pendingResults = useRef(new Map<string, Promise<BabyEvent | null>>());
	const lastRefreshAt = useRef(0);
	const pendingCounter = useRef(0);

	const commit = useCallback((next: (current: BabyEvent[]) => BabyEvent[]) => {
		eventsRef.current = next(eventsRef.current);
		setEvents(eventsRef.current);
	}, []);

	const reportFailure = useCallback(
		(error: unknown, fallbackKey: TranslationKey) => {
			const isNetwork = error instanceof ApiError && error.isNetworkFailure;
			toast.push({
				message: t(isNetwork ? "toast.errorNetwork" : fallbackKey),
				tone: "error",
			});
		},
		[t, toast],
	);

	const refresh = useCallback(async () => {
		if (refreshInFlight.current) {
			refreshRequested.current = true;
			return;
		}
		refreshInFlight.current = true;
		try {
			do {
				refreshRequested.current = false;
				const versionAtStart = mutationVersion.current;
				try {
					const [page, active] = await Promise.all([
						api.listEvents({ limit: FIRST_PAGE_LIMIT }),
						api.listActiveEvents(),
					]);
					const isStale =
						versionAtStart !== mutationVersion.current ||
						inFlightMutations.current > 0;
					if (isStale) {
						refreshRequested.current = true;
						continue;
					}
					commit((current) =>
						mergeFreshWindow(current, {
							page,
							pageLimit: FIRST_PAGE_LIMIT,
							active,
						}),
					);
					setHasMore(page.length >= FIRST_PAGE_LIMIT);
					setStatus("ready");
					lastRefreshAt.current = Date.now();
				} catch {
					setStatus((current) => (current === "loading" ? "error" : current));
				}
			} while (refreshRequested.current && inFlightMutations.current === 0);
		} finally {
			refreshInFlight.current = false;
		}
	}, [commit]);

	const trackMutation = useCallback(
		async <T,>(run: () => Promise<T>): Promise<T> => {
			inFlightMutations.current += 1;
			mutationVersion.current += 1;
			try {
				return await run();
			} finally {
				inFlightMutations.current -= 1;
				mutationVersion.current += 1;
				if (inFlightMutations.current === 0 && refreshRequested.current) {
					void refresh();
				}
			}
		},
		[refresh],
	);

	useEffect(() => {
		void refresh();
		const interval = window.setInterval(() => {
			if (document.visibilityState === "visible") void refresh();
		}, BACKGROUND_REFRESH_MS);
		const onVisible = () => {
			const isStale =
				Date.now() - lastRefreshAt.current > MIN_FOCUS_REFRESH_GAP_MS;
			if (document.visibilityState === "visible" && isStale) void refresh();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			window.clearInterval(interval);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [refresh]);

	const loadMore = useCallback(async () => {
		const cursor = eventsRef.current.findLast(
			(event) => event.endedAt !== null && !isPendingId(event.id),
		);
		if (!cursor) return;
		setLoadingMore(true);
		try {
			const older = await api.listEvents({
				before: cursor.startedAt,
				beforeId: cursor.id,
				limit: OLDER_PAGE_LIMIT,
			});
			commit((current) => appendOlder(current, older));
			setHasMore(older.length >= OLDER_PAGE_LIMIT);
		} catch (error) {
			reportFailure(error, "toast.errorGeneric");
		} finally {
			setLoadingMore(false);
		}
	}, [commit, reportFailure]);

	const logEvent = useCallback(
		(input: NewEvent): LoggedEvent => {
			pendingCounter.current += 1;
			const now = Date.now();
			const optimistic: BabyEvent = {
				id: `${PENDING_ID_PREFIX}${pendingCounter.current}`,
				kind: input.kind,
				subtype: input.subtype ?? null,
				startedAt: input.startedAt,
				endedAt: input.endedAt,
				data: input.data ?? {},
				note: input.note ?? "",
				authorName: me.user.name,
				createdAt: now,
				updatedAt: now,
			};
			const startsTimer = input.endedAt === null;
			commit((current) => {
				const closed = startsTimer
					? current.map((event) =>
							event.endedAt === null
								? { ...event, endedAt: input.startedAt }
								: event,
						)
					: current;
				return upsertEvent(closed, optimistic);
			});

			const result = trackMutation(() =>
				api
					.createEvent(input)
					.then((created) => {
						commit((current) =>
							upsertEvent(removeEvent(current, optimistic.id), created),
						);
						if (startsTimer) refreshRequested.current = true;
						return created;
					})
					.catch((error: unknown) => {
						commit((current) => removeEvent(current, optimistic.id));
						if (startsTimer) refreshRequested.current = true;
						reportFailure(error, "toast.errorSave");
						return null;
					}),
			).finally(() => pendingResults.current.delete(optimistic.id));
			pendingResults.current.set(optimistic.id, result);

			return { optimistic, result };
		},
		[commit, me.user.name, reportFailure, trackMutation],
	);

	const updateEvent = useCallback(
		async (
			id: string,
			patch: EventPatch,
			onFailure?: (errorKey: TranslationKey) => void,
		): Promise<BabyEvent | null> => {
			const previous = eventsRef.current.find((event) => event.id === id);
			if (!previous || isPendingId(id)) return null;
			return trackMutation(async () => {
				commit((current) =>
					upsertEvent(current, {
						...previous,
						...patch,
						subtype: patch.subtype ?? previous.subtype,
						data: patch.data ?? previous.data,
						note: patch.note ?? previous.note,
						endedAt:
							patch.endedAt === undefined ? previous.endedAt : patch.endedAt,
					}),
				);
				try {
					const saved = await api.updateEvent(id, patch);
					commit((current) => upsertEvent(current, saved));
					if (previous.endedAt !== null && saved.endedAt === null) {
						refreshRequested.current = true;
					}
					return saved;
				} catch (error) {
					commit((current) => upsertEvent(current, previous));
					const failureKey = updateFailureKey(error);
					if (failureKey === "toast.errorConflict") {
						refreshRequested.current = true;
					}
					if (onFailure) onFailure(failureKey);
					else toast.push({ message: t(failureKey), tone: "error" });
					return null;
				}
			});
		},
		[commit, t, toast, trackMutation],
	);

	const stopTimer = useCallback(
		async (id: string) => {
			const resolved = isPendingId(id)
				? ((await pendingResults.current.get(id))?.id ?? null)
				: id;
			if (!resolved) return null;
			const startedAt =
				eventsRef.current.find((event) => event.id === resolved)?.startedAt ??
				0;
			return updateEvent(resolved, {
				endedAt: Math.max(Date.now(), startedAt),
			});
		},
		[updateEvent],
	);

	const deleteEvent = useCallback(
		async (id: string): Promise<boolean> => {
			const previous = eventsRef.current.find((event) => event.id === id);
			if (!previous || isPendingId(id)) return false;
			return trackMutation(async () => {
				commit((current) => removeEvent(current, id));
				try {
					await api.deleteEvent(id);
					return true;
				} catch (error) {
					commit((current) => upsertEvent(current, previous));
					reportFailure(error, "toast.errorDelete");
					return false;
				}
			});
		},
		[commit, reportFailure, trackMutation],
	);

	const activeEvents = useMemo(() => getActiveEvents(events), [events]);

	const value = useMemo<EventsValue>(
		() => ({
			events,
			activeEvents,
			status,
			hasMore,
			loadingMore,
			refresh,
			loadMore,
			logEvent,
			updateEvent,
			stopTimer,
			deleteEvent,
		}),
		[
			events,
			activeEvents,
			status,
			hasMore,
			loadingMore,
			refresh,
			loadMore,
			logEvent,
			updateEvent,
			stopTimer,
			deleteEvent,
		],
	);

	return (
		<EventsContext.Provider value={value}>{children}</EventsContext.Provider>
	);
}

export function useEvents(): EventsValue {
	const value = useContext(EventsContext);
	if (!value) throw new Error("useEvents must be used inside EventsProvider");
	return value;
}
