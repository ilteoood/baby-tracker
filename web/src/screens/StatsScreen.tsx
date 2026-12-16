import { useMemo } from "react";
import { BarChart, type BarColumn } from "../components/BarChart";
import {
	averageOverActiveDays,
	buildDailyStats,
	type DayStats,
	dayHasData,
} from "../lib/stats";
import {
	formatDuration,
	formatWeekdayShort,
	HOUR_MS,
	startOfDay,
} from "../lib/time";
import { useI18n } from "../state/I18nProvider";
import { STATS_DAY_COUNT, useWeekEvents } from "./useWeekEvents";

interface ChartCardProps {
	title: string;
	average: string;
	columns: BarColumn[];
	todayMarker: string;
	averageLabel: string;
	legend?: { tone: string; label: string }[];
}

function ChartCard({
	title,
	average,
	columns,
	todayMarker,
	averageLabel,
	legend,
}: ChartCardProps) {
	return (
		<section className="card chart-card">
			<div className="chart-card-head">
				<h2 className="card-title">{title}</h2>
				<p className="chart-average">
					<span className="tabular">{average}</span>
					<span className="chart-average-label">{averageLabel}</span>
				</p>
			</div>
			<BarChart columns={columns} todayMarker={todayMarker} />
			{legend && (
				<ul className="legend">
					{legend.map((entry) => (
						<li key={entry.tone} data-tone={entry.tone}>
							{entry.label}
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

export function StatsScreen() {
	const { t, locale } = useI18n();
	const { events, status, reload } = useWeekEvents();
	const days = useMemo(
		() => buildDailyStats(events, Date.now(), STATS_DAY_COUNT),
		[events],
	);

	const number = useMemo(
		() => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
		[locale],
	);
	const todayStart = startOfDay(Date.now());

	const buildColumns = (
		pickSegments: (day: DayStats) => { value: number; tone: string }[],
		formatValue: (day: DayStats) => string,
	): BarColumn[] =>
		days.map((day) => ({
			key: day.dayStart,
			label: formatWeekdayShort(day.dayStart, locale),
			valueLabel: dayHasData(day) ? formatValue(day) : "",
			segments: pickSegments(day),
			isToday: day.dayStart === todayStart,
		}));

	const hasAnyData = days.some(dayHasData);
	const averageLabel = t("stats.averagePerDay");
	const todayMarker = t("stats.todayMarker");

	return (
		<main className="screen">
			<h1 className="screen-title">{t("stats.title")}</h1>

			{status === "loading" && (
				<p className="muted-note">{t("common.loading")}</p>
			)}
			{status === "error" && (
				<div className="card notice">
					<p>{t("stats.loadError")}</p>
					<button
						type="button"
						className="button button-secondary"
						onClick={() => void reload()}
					>
						{t("common.retry")}
					</button>
				</div>
			)}
			{status === "ready" && !hasAnyData && (
				<p className="empty-note">{t("stats.empty")}</p>
			)}

			{status === "ready" && hasAnyData && (
				<>
					<ChartCard
						title={t("stats.sleepTitle")}
						average={formatDuration(
							averageOverActiveDays(days, (day) => day.sleepMs),
						)}
						averageLabel={averageLabel}
						todayMarker={todayMarker}
						columns={buildColumns(
							(day) => [{ value: day.sleepMs / HOUR_MS, tone: "sleep" }],
							(day) =>
								t("stats.hours", {
									hours: number.format(day.sleepMs / HOUR_MS),
								}),
						)}
					/>
					<ChartCard
						title={t("stats.feedsTitle")}
						average={number.format(
							averageOverActiveDays(days, (day) => day.feeds),
						)}
						averageLabel={averageLabel}
						todayMarker={todayMarker}
						columns={buildColumns(
							(day) => [{ value: day.feeds, tone: "feed" }],
							(day) => String(day.feeds),
						)}
					/>
					<ChartCard
						title={t("stats.diapersTitle")}
						average={number.format(
							averageOverActiveDays(days, (day) => day.diapers),
						)}
						averageLabel={averageLabel}
						todayMarker={todayMarker}
						columns={buildColumns(
							(day) => [
								{ value: day.pee, tone: "pee" },
								{ value: day.poop, tone: "poop" },
								{ value: day.mixed, tone: "mixed" },
							],
							(day) => String(day.diapers),
						)}
						legend={[
							{ tone: "pee", label: t("stats.legendPee") },
							{ tone: "poop", label: t("stats.legendPoop") },
							{ tone: "mixed", label: t("stats.legendMixed") },
						]}
					/>
					{days.some((day) => day.bottleMl > 0) && (
						<ChartCard
							title={t("stats.bottleTitle")}
							average={t("stats.totalMl", {
								amount: Math.round(
									averageOverActiveDays(days, (day) => day.bottleMl),
								),
							})}
							averageLabel={averageLabel}
							todayMarker={todayMarker}
							columns={buildColumns(
								(day) => [{ value: day.bottleMl, tone: "feed" }],
								(day) => (day.bottleMl > 0 ? String(day.bottleMl) : ""),
							)}
						/>
					)}
				</>
			)}
		</main>
	);
}
