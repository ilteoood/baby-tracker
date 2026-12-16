interface AuroraMarkProps {
	size?: number;
}

export function AuroraMark({ size = 44 }: AuroraMarkProps) {
	return (
		<svg
			className="aurora-mark"
			width={size}
			height={size}
			viewBox="0 0 64 64"
			aria-hidden="true"
			focusable="false"
		>
			<rect width="64" height="64" rx="20" className="aurora-mark-bg" />
			<g className="aurora-mark-arcs">
				<path d="M16 41A16 16 0 0 1 48 41" />
				<path d="M10 41A22 22 0 0 1 54 41" opacity=".5" />
			</g>
			<circle cx="32" cy="42" r="10" className="aurora-mark-sun" />
			<path
				d="M0 44C10 40 20 43 32 46S54 45 64 41V64H0Z"
				className="aurora-mark-hill"
			/>
		</svg>
	);
}

export function AuroraScene() {
	return (
		<svg
			className="aurora-scene"
			viewBox="0 0 320 200"
			aria-hidden="true"
			focusable="false"
		>
			<g
				className="aurora-scene-arcs"
				fill="none"
				strokeLinecap="round"
				strokeWidth="9"
			>
				<path className="arc arc-1" d="M104 140A56 56 0 0 1 216 140" />
				<path className="arc arc-2" d="M80 140A80 80 0 0 1 240 140" />
				<path className="arc arc-3" d="M56 140A104 104 0 0 1 264 140" />
			</g>
			<path
				className="aurora-scene-hill-back"
				d="M0 150C60 126 110 146 170 156S280 146 320 132V200H0Z"
			/>
			<circle className="aurora-scene-sun" cx="160" cy="146" r="40" />
			<path
				className="aurora-scene-hill-front"
				d="M0 178C70 156 120 176 190 182S290 172 320 164V200H0Z"
			/>
		</svg>
	);
}
