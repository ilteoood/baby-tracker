import { type ReactNode, useId } from "react";

interface FieldProps {
	label: string;
	children: (inputId: string) => ReactNode;
	hint?: string;
}

export function Field({ label, children, hint }: FieldProps) {
	const inputId = useId();
	return (
		<div className="field">
			<label htmlFor={inputId}>{label}</label>
			{children(inputId)}
			{hint && <p className="field-hint">{hint}</p>}
		</div>
	);
}
