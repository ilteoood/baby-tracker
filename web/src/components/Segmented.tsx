import { useId } from "react";

interface SegmentedOption<Value extends string> {
	value: Value;
	label: string;
}

interface SegmentedProps<Value extends string> {
	label: string;
	value: Value | null;
	options: SegmentedOption<Value>[];
	onChange: (value: Value) => void;
}

export function Segmented<Value extends string>({
	label,
	value,
	options,
	onChange,
}: SegmentedProps<Value>) {
	const groupName = useId();
	return (
		<div className="segmented" role="radiogroup" aria-label={label}>
			{options.map((option) => (
				<label key={option.value} className="segmented-option">
					<input
						type="radio"
						name={groupName}
						checked={option.value === value}
						onChange={() => onChange(option.value)}
					/>
					<span>{option.label}</span>
				</label>
			))}
		</div>
	);
}
