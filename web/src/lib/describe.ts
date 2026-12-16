import type { Translate } from "../state/I18nProvider";
import { formatDuration } from "./time";
import type { BabyEvent } from "./types";

export interface EventDescription {
	title: string;
	detail: string;
}

const joinParts = (parts: (string | false | undefined)[]): string =>
	parts.filter(Boolean).join(" · ");

const durationOf = (event: BabyEvent): string | undefined =>
	event.endedAt !== null && event.endedAt > event.startedAt
		? formatDuration(event.endedAt - event.startedAt)
		: undefined;

const amountOf = (event: BabyEvent, t: Translate): string | undefined =>
	event.data.amountMl === undefined
		? undefined
		: t("detail.ml", { amount: event.data.amountMl });

const describeFeed = (event: BabyEvent, t: Translate): EventDescription => {
	const subtype = event.subtype ?? "bottle";
	const title = t(`subtype.${subtype}` as "subtype.bottle");
	if (subtype === "bottle") return { title, detail: amountOf(event, t) ?? "" };
	if (subtype === "solids") return { title, detail: event.data.food ?? "" };
	return { title, detail: durationOf(event) ?? "" };
};

const describeGrowth = (event: BabyEvent, t: Translate): string =>
	joinParts([
		event.data.weightGrams !== undefined &&
			t("detail.weight", { value: event.data.weightGrams }),
		event.data.heightMm !== undefined &&
			t("detail.height", { value: event.data.heightMm }),
		event.data.headMm !== undefined &&
			t("detail.head", { value: event.data.headMm }),
	]);

export const describeEvent = (
	event: BabyEvent,
	t: Translate,
): EventDescription => {
	switch (event.kind) {
		case "feed":
			return describeFeed(event, t);
		case "diaper":
			return {
				title: t(`subtype.${event.subtype ?? "pee"}` as "subtype.pee"),
				detail: "",
			};
		case "sleep":
			return { title: t("kind.sleep"), detail: durationOf(event) ?? "" };
		case "medicine":
			return {
				title: t("kind.medicine"),
				detail: joinParts([event.data.name, event.data.dose]),
			};
		case "temperature":
			return {
				title: t("kind.temperature"),
				detail: t("detail.celsius", { value: event.data.celsius ?? "" }),
			};
		case "growth":
			return { title: t("kind.growth"), detail: describeGrowth(event, t) };
		case "pumping":
			return {
				title: t("kind.pumping"),
				detail: joinParts([
					event.subtype
						? t(`subtype.${event.subtype}` as "subtype.left")
						: undefined,
					amountOf(event, t),
					durationOf(event),
				]),
			};
		default:
			return { title: t(`kind.${event.kind}` as "kind.bath"), detail: "" };
	}
};

export const summarizeEvent = (event: BabyEvent, t: Translate): string => {
	const { title, detail } = describeEvent(event, t);
	return joinParts([title, detail]);
};

export const isTimerEvent = (
	event: Pick<BabyEvent, "kind" | "subtype">,
): boolean =>
	event.kind === "sleep" ||
	event.kind === "pumping" ||
	(event.kind === "feed" &&
		(event.subtype === "breast_left" || event.subtype === "breast_right"));
