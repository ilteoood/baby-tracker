import { Droplets, Milk, Moon } from "lucide-react";
import { useMemo } from "react";
import { buildDailyStats, poopCount } from "../lib/stats";
import { formatDuration } from "../lib/time";
import type { BabyEvent } from "../lib/types";
import { useI18n } from "../state/I18nProvider";

interface SummaryCardProps {
	events: BabyEvent[];
	now: number;
}

export function SummaryCard({ events, now }: SummaryCardProps) {
	const { t, tp } = useI18n();
	const today = useMemo(
		() => buildDailyStats(events, now, 1)[0],
		[events, now],
	);
	if (!today) return null;

	return (
		<section className="card summary-card" aria-labelledby="summary-title">
			<h2 id="summary-title" className="card-title">
				{t("today.summaryTitle")}
			</h2>
			<dl className="summary-grid">
				<div className="summary-item" data-tone="sleep">
					<Moon size={20} strokeWidth={2.2} aria-hidden="true" />
					<dt>{t("today.summarySleep")}</dt>
					<dd>{today.sleepMs > 0 ? formatDuration(today.sleepMs) : "–"}</dd>
				</div>
				<div className="summary-item" data-tone="feed">
					<Milk size={20} strokeWidth={2.2} aria-hidden="true" />
					<dt>{t("today.summaryFeeds")}</dt>
					<dd>{today.feeds}</dd>
				</div>
				<div className="summary-item" data-tone="pee">
					<Droplets size={20} strokeWidth={2.2} aria-hidden="true" />
					<dt>{t("today.summaryDiapers")}</dt>
					<dd>
						{today.diapers}
						{poopCount(today) > 0 && (
							<span className="summary-sub">
								{tp("today.summaryPoopCount", poopCount(today))}
							</span>
						)}
					</dd>
				</div>
			</dl>
		</section>
	);
}
