import { MAX_LENGTHS } from "../lib/eventData";
import type { EventKind } from "../lib/types";
import { useI18n } from "../state/I18nProvider";
import { Field } from "./Field";

interface NoteFieldProps {
	kind: EventKind;
	value: string;
	onChange: (value: string) => void;
}

export function NoteField({ kind, value, onChange }: NoteFieldProps) {
	const { t } = useI18n();
	const label =
		kind === "milestone"
			? t("field.milestoneText")
			: kind === "bath"
				? t("field.bathNote")
				: t("field.note");

	return (
		<Field label={label}>
			{(id) => (
				<textarea
					id={id}
					className="input input-multiline"
					rows={2}
					maxLength={
						kind === "milestone" ? MAX_LENGTHS.milestone : MAX_LENGTHS.note
					}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</Field>
	);
}
