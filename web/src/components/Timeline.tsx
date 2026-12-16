import { describeEvent } from "../lib/describe";
import {
	classifyDay,
	formatClockTime,
	formatLongDate,
	startOfDay,
} from "../lib/time";
import { groupByDay, isPendingId } from "../lib/timeline";
import type { BabyEvent } from "../lib/types";
import { useEditor } from "../state/EditorProvider";
import { useI18n } from "../state/I18nProvider";
import { KindIcon } from "./KindIcon";

interface TimelineProps {
	events: BabyEvent[];
	now: number;
}

export function Timeline({ events, now }: TimelineProps) {
	const { t, locale } = useI18n();
	const { openEditor } = useEditor();
	const groups = groupByDay(events, startOfDay);

	const headingFor = (dayStart: number): string => {
		const relation = classifyDay(dayStart, now);
		if (relation === "today") return t("day.today");
		if (relation === "yesterday") return t("day.yesterday");
		return formatLongDate(dayStart, locale);
	};

	return (
		<div className="timeline">
			{groups.map((group) => (
				<section key={group.dayStart} className="timeline-day">
					<h3 className="timeline-day-title">{headingFor(group.dayStart)}</h3>
					<ul className="timeline-list">
						{group.events.map((event) => {
							const { title, detail } = describeEvent(event, t);
							return (
								<li key={event.id}>
									<button
										type="button"
										className="timeline-row"
										disabled={isPendingId(event.id)}
										onClick={() => openEditor(event.id)}
									>
										<KindIcon kind={event.kind} subtype={event.subtype} />
										<span className="timeline-row-main">
											<span className="timeline-row-title">
												{title}
												{detail && (
													<span className="timeline-row-detail">
														{" "}
														· {detail}
													</span>
												)}
												{event.endedAt === null && (
													<span className="running-badge">
														{t("timer.running")}
													</span>
												)}
											</span>
											{event.note && (
												<span className="timeline-row-note">{event.note}</span>
											)}
											{event.authorName && (
												<span className="timeline-row-author">
													{t("detail.by", { name: event.authorName })}
												</span>
											)}
										</span>
										<span className="timeline-row-time tabular">
											{formatClockTime(event.startedAt, locale)}
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</section>
			))}
		</div>
	);
}
