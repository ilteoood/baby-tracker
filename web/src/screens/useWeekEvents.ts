import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { addDays, HOUR_MS, startOfDay } from "../lib/time";
import { unionById } from "../lib/timeline";
import type { BabyEvent } from "../lib/types";

export const STATS_DAY_COUNT = 7;
const PAGE_LIMIT = 200;
const SLEEP_LOOKBACK_MS = 12 * HOUR_MS;
const MAX_PAGES = 10;

export const fetchEventsSince = async (
	from: number,
	to: number,
): Promise<BabyEvent[]> => {
	let collected: BabyEvent[] = [];
	let cursor: BabyEvent | undefined;
	for (let page = 0; page < MAX_PAGES; page += 1) {
		const batch = await api.listEvents({
			from,
			to,
			before: cursor?.startedAt,
			beforeId: cursor?.id,
			limit: PAGE_LIMIT,
		});
		collected = unionById(collected, batch);
		cursor = batch.at(-1);
		if (batch.length < PAGE_LIMIT) break;
	}
	return collected;
};

export type WeekStatus = "loading" | "ready" | "error";

export function useWeekEvents() {
	const [events, setEvents] = useState<BabyEvent[]>([]);
	const [status, setStatus] = useState<WeekStatus>("loading");

	const load = useCallback(async () => {
		setStatus("loading");
		const now = Date.now();
		const from =
			startOfDay(addDays(now, -(STATS_DAY_COUNT - 1))) - SLEEP_LOOKBACK_MS;
		try {
			setEvents(await fetchEventsSince(from, addDays(startOfDay(now), 1)));
			setStatus("ready");
		} catch {
			setStatus("error");
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	return { events, status, reload: load };
}
