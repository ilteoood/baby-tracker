import { useState } from "react";
import { ActionGrid } from "../components/ActionGrid";
import { AuroraMark } from "../components/AuroraMark";
import { ExtrasSheet } from "../components/ExtrasSheet";
import { FeedSheet } from "../components/FeedSheet";
import { SummaryCard } from "../components/SummaryCard";
import { Timeline } from "../components/Timeline";
import { TimerBanner } from "../components/TimerBanner";
import type { PluralBase } from "../lib/i18n";
import { computeAge } from "../lib/time";
import { useNow } from "../lib/useNow";
import { useEvents } from "../state/EventsProvider";
import { useI18n } from "../state/I18nProvider";
import { useAuthenticatedSession } from "../state/SessionProvider";

type OpenSheet = "feed" | "extras" | null;

export function TodayScreen() {
	const { t, tp } = useI18n();
	const { me } = useAuthenticatedSession();
	const {
		events,
		activeEvents,
		status,
		hasMore,
		loadingMore,
		loadMore,
		refresh,
	} = useEvents();
	const [openSheet, setOpenSheet] = useState<OpenSheet>(null);
	const now = useNow(30_000);
	const closeSheet = () => setOpenSheet(null);

	const { babyName, birthDate } = me.family;
	const age = birthDate ? computeAge(birthDate, now) : null;

	return (
		<main className="screen">
			<header className="today-header">
				<AuroraMark size={48} />
				<div>
					<h1>{babyName || t("today.babyFallback")}</h1>
					{age && (
						<p className="today-age">
							{tp(`age.${age.unit}` as PluralBase, age.count)}
						</p>
					)}
				</div>
			</header>

			{activeEvents.map((event) => (
				<TimerBanner key={event.id} event={event} />
			))}

			<ActionGrid
				onOpenFeed={() => setOpenSheet("feed")}
				onOpenExtras={() => setOpenSheet("extras")}
			/>

			<SummaryCard events={events} now={now} />

			<section className="timeline-section" aria-labelledby="timeline-title">
				<h2 id="timeline-title" className="section-title">
					{t("today.timelineTitle")}
				</h2>
				{status === "loading" && (
					<p className="muted-note">{t("common.loading")}</p>
				)}
				{status === "error" && (
					<div className="card notice">
						<p>{t("today.loadError")}</p>
						<button
							type="button"
							className="button button-secondary"
							onClick={() => void refresh()}
						>
							{t("common.retry")}
						</button>
					</div>
				)}
				{status === "ready" && events.length === 0 && (
					<p className="empty-note">{t("today.timelineEmpty")}</p>
				)}
				<Timeline events={events} now={now} />
				{status === "ready" &&
					events.length > 0 &&
					(hasMore ? (
						<button
							type="button"
							className="button button-secondary"
							onClick={() => void loadMore()}
							disabled={loadingMore}
						>
							{loadingMore ? t("today.loadingMore") : t("today.loadMore")}
						</button>
					) : (
						<p className="muted-note centered">{t("today.allLoaded")}</p>
					))}
			</section>

			{openSheet === "feed" && <FeedSheet onClose={closeSheet} />}
			{openSheet === "extras" && <ExtrasSheet onClose={closeSheet} />}
		</main>
	);
}
