export interface BarSegment {
	value: number;
	tone: string;
}

export interface BarColumn {
	key: number;
	label: string;
	valueLabel: string;
	segments: BarSegment[];
	isToday: boolean;
}

interface BarChartProps {
	columns: BarColumn[];
	todayMarker: string;
}

export function BarChart({ columns, todayMarker }: BarChartProps) {
	const maxTotal = Math.max(
		1e-9,
		...columns.map((column) =>
			column.segments.reduce((sum, segment) => sum + segment.value, 0),
		),
	);

	return (
		<ol className="bar-chart">
			{columns.map((column) => (
				<li
					key={column.key}
					className="bar-column"
					data-today={column.isToday || undefined}
				>
					<span className="bar-value tabular">{column.valueLabel}</span>
					<span className="bar-track">
						<span className="bar-stack">
							{column.segments
								.filter((segment) => segment.value > 0)
								.map((segment) => (
									<span
										key={segment.tone}
										className="bar-segment"
										data-tone={segment.tone}
										style={{ height: `${(segment.value / maxTotal) * 100}%` }}
									/>
								))}
						</span>
					</span>
					<span className="bar-label">
						{column.label}
						{column.isToday && (
							<span className="visually-hidden"> ({todayMarker})</span>
						)}
					</span>
				</li>
			))}
		</ol>
	);
}
