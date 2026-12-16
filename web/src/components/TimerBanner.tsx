import { Square } from "lucide-react";
import { summarizeEvent } from "../lib/describe";
import { formatClock, formatClockTime } from "../lib/time";
import type { BabyEvent } from "../lib/types";
import { useNow } from "../lib/useNow";
import { useI18n } from "../state/I18nProvider";
import { useEventActions } from "../state/useEventActions";
import { KindIcon } from "./KindIcon";

interface TimerBannerProps {
	event: BabyEvent;
}

export function TimerBanner({ event }: TimerBannerProps) {
	const { t, locale } = useI18n();
	const now = useNow(1000);
	const { stopActive } = useEventActions();

	return (
		<section className="timer-banner" aria-label={t("timer.running")}>
			<div className="timer-banner-info">
				<KindIcon kind={event.kind} subtype={event.subtype} size={26} />
				<div>
					<h2 className="timer-banner-title">{summarizeEvent(event, t)}</h2>
					<p className="timer-banner-since">
						{t("timer.since", {
							time: formatClockTime(event.startedAt, locale),
						})}
					</p>
				</div>
			</div>
			<p className="timer-banner-clock tabular" aria-hidden="true">
				{formatClock(now - event.startedAt)}
			</p>
			<button
				type="button"
				className="button button-stop"
				onClick={() => void stopActive(event)}
			>
				<Square size={20} strokeWidth={2.6} fill="currentColor" />
				{t("timer.stop")}
			</button>
		</section>
	);
}
