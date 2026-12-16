import { Minus, Plus, Square } from "lucide-react";
import { useState } from "react";
import {
	EMPTY_FIELDS,
	MAX_LENGTHS,
	parseEventData,
	parseNumber,
} from "../lib/eventData";
import { formatClock } from "../lib/time";
import { useNow } from "../lib/useNow";
import type { TranslationKey } from "../locales/it";
import { useEvents } from "../state/EventsProvider";
import { useI18n } from "../state/I18nProvider";
import { useEventActions } from "../state/useEventActions";
import { Field } from "./Field";
import { KindIcon } from "./KindIcon";
import { Sheet } from "./Sheet";

const BREAST_SIDES = ["breast_left", "breast_right"] as const;
const BOTTLE_PRESETS_ML = [60, 90, 120] as const;
const DEFAULT_CUSTOM_ML = 90;
const STEP_ML = 10;
const MIN_STEP_ML = 10;

interface FeedSheetProps {
	onClose: () => void;
}

export function FeedSheet({ onClose }: FeedSheetProps) {
	const { t } = useI18n();
	const { activeEvents } = useEvents();
	const { logMoment, startTimer, stopActive } = useEventActions();
	const [customMl, setCustomMl] = useState(String(DEFAULT_CUSTOM_ML));
	const [food, setFood] = useState("");
	const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
	const activeBreast = activeEvents.filter(
		(event) =>
			event.kind === "feed" &&
			BREAST_SIDES.some((side) => side === event.subtype),
	);
	const now = useNow(1000, activeBreast.length > 0);

	const toggleBreast = (side: (typeof BREAST_SIDES)[number]) => {
		const running = activeBreast.find((event) => event.subtype === side);
		if (running) void stopActive(running);
		else startTimer({ kind: "feed", subtype: side });
		onClose();
	};

	const logBottle = (amountMl: number) => {
		logMoment({ kind: "feed", subtype: "bottle", data: { amountMl } });
		onClose();
	};

	const saveCustomBottle = () => {
		const parsed = parseEventData(
			"feed",
			"bottle",
			{ ...EMPTY_FIELDS, amountMl: customMl },
			"",
		);
		if (!parsed.ok) return setErrorKey(parsed.errorKey);
		logBottle(parsed.data.amountMl ?? DEFAULT_CUSTOM_ML);
	};

	const stepCustom = (delta: number) => {
		const current = parseNumber(customMl) || 0;
		setErrorKey(null);
		setCustomMl(String(Math.max(MIN_STEP_ML, current + delta)));
	};

	const saveSolids = () => {
		const trimmedFood = food.trim();
		logMoment({
			kind: "feed",
			subtype: "solids",
			data: trimmedFood ? { food: trimmedFood } : {},
		});
		onClose();
	};

	return (
		<Sheet title={t("feedSheet.title")} onClose={onClose}>
			<div className="stack">
				<section className="stack-tight" aria-label={t("feedSheet.breast")}>
					<h3 className="sheet-section-title">{t("feedSheet.breast")}</h3>
					<div className="two-column">
						{BREAST_SIDES.map((side) => {
							const running = activeBreast.find(
								(event) => event.subtype === side,
							);
							return (
								<button
									key={side}
									type="button"
									className="big-choice"
									data-running={running ? "true" : undefined}
									onClick={() => toggleBreast(side)}
								>
									{running ? (
										<Square size={22} strokeWidth={2.6} fill="currentColor" />
									) : (
										<KindIcon kind="feed" subtype={side} />
									)}
									<span>{t(`subtype.${side}`)}</span>
									{running && (
										<span className="big-choice-clock tabular">
											{formatClock(now - running.startedAt)}
										</span>
									)}
								</button>
							);
						})}
					</div>
				</section>

				<section className="stack-tight" aria-label={t("feedSheet.bottle")}>
					<h3 className="sheet-section-title">{t("feedSheet.bottle")}</h3>
					<div className="three-column">
						{BOTTLE_PRESETS_ML.map((amountMl) => (
							<button
								key={amountMl}
								type="button"
								className="big-choice big-choice-compact"
								onClick={() => logBottle(amountMl)}
							>
								{t("detail.ml", { amount: amountMl })}
							</button>
						))}
					</div>
					<Field label={t("feedSheet.bottleCustom")}>
						{(id) => (
							<div className="stepper">
								<button
									type="button"
									className="icon-button icon-button-large"
									onClick={() => stepCustom(-STEP_ML)}
									aria-label={t("feedSheet.decrease")}
								>
									<Minus size={22} strokeWidth={2.6} />
								</button>
								<input
									id={id}
									className="input stepper-input tabular"
									type="text"
									inputMode="numeric"
									value={customMl}
									onChange={(event) => {
										setErrorKey(null);
										setCustomMl(event.target.value);
									}}
								/>
								<button
									type="button"
									className="icon-button icon-button-large"
									onClick={() => stepCustom(STEP_ML)}
									aria-label={t("feedSheet.increase")}
								>
									<Plus size={22} strokeWidth={2.6} />
								</button>
							</div>
						)}
					</Field>
					{errorKey && (
						<p className="form-error" role="alert">
							{t(errorKey)}
						</p>
					)}
					<button
						type="button"
						className="button button-primary"
						onClick={saveCustomBottle}
					>
						{t("feedSheet.bottleSave", { amount: parseNumber(customMl) || 0 })}
					</button>
				</section>

				<section className="stack-tight" aria-label={t("feedSheet.solids")}>
					<h3 className="sheet-section-title">{t("feedSheet.solids")}</h3>
					<input
						className="input"
						type="text"
						aria-label={t("field.food")}
						maxLength={MAX_LENGTHS.food}
						placeholder={t("feedSheet.foodPlaceholder")}
						value={food}
						onChange={(event) => setFood(event.target.value)}
					/>
					<button
						type="button"
						className="button button-secondary"
						onClick={saveSolids}
					>
						{t("feedSheet.solidsSave")}
					</button>
				</section>
			</div>
		</Sheet>
	);
}
