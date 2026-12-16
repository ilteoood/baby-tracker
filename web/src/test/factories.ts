import type { BabyEvent } from "../lib/types";

let sequence = 0;

export const makeEvent = (overrides: Partial<BabyEvent> = {}): BabyEvent => {
	sequence += 1;
	const startedAt = overrides.startedAt ?? 1_700_000_000_000;
	return {
		id: `event-${sequence}`,
		kind: "note",
		subtype: null,
		startedAt,
		endedAt: startedAt,
		data: {},
		note: "",
		authorName: "",
		createdAt: startedAt,
		updatedAt: startedAt,
		...overrides,
	};
};
