import { type DataFields, MAX_LENGTHS } from "../lib/eventData";
import type { EventKind } from "../lib/types";
import { useI18n } from "../state/I18nProvider";
import { Field } from "./Field";

const TEMPERATURE_CHIPS = ["36.5", "37", "37.5", "38"] as const;

interface KindFieldsProps {
	kind: EventKind;
	subtype: string | null;
	fields: DataFields;
	onChange: (patch: Partial<DataFields>) => void;
}

interface NumberFieldProps {
	label: string;
	value: string;
	onChange: (value: string) => void;
}

function NumberField({ label, value, onChange }: NumberFieldProps) {
	return (
		<Field label={label}>
			{(id) => (
				<input
					id={id}
					className="input"
					type="text"
					inputMode="decimal"
					autoComplete="off"
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</Field>
	);
}

export function KindFields({
	kind,
	subtype,
	fields,
	onChange,
}: KindFieldsProps) {
	const { t } = useI18n();

	if (kind === "feed" && subtype === "bottle") {
		return (
			<NumberField
				label={t("field.amountMl")}
				value={fields.amountMl}
				onChange={(amountMl) => onChange({ amountMl })}
			/>
		);
	}

	if (kind === "feed" && subtype === "solids") {
		return (
			<Field label={t("field.food")}>
				{(id) => (
					<input
						id={id}
						className="input"
						type="text"
						maxLength={MAX_LENGTHS.food}
						value={fields.food}
						onChange={(event) => onChange({ food: event.target.value })}
					/>
				)}
			</Field>
		);
	}

	if (kind === "medicine") {
		return (
			<>
				<Field label={t("field.medicineName")}>
					{(id) => (
						<input
							id={id}
							className="input"
							type="text"
							maxLength={MAX_LENGTHS.medicineName}
							value={fields.name}
							onChange={(event) => onChange({ name: event.target.value })}
						/>
					)}
				</Field>
				<Field label={t("field.medicineDose")}>
					{(id) => (
						<input
							id={id}
							className="input"
							type="text"
							maxLength={MAX_LENGTHS.medicineDose}
							placeholder={t("field.medicineDosePlaceholder")}
							value={fields.dose}
							onChange={(event) => onChange({ dose: event.target.value })}
						/>
					)}
				</Field>
			</>
		);
	}

	if (kind === "temperature") {
		return (
			<>
				<div className="chip-row">
					{TEMPERATURE_CHIPS.map((celsius) => (
						<button
							key={celsius}
							type="button"
							className="chip"
							aria-pressed={fields.celsius === celsius}
							onClick={() => onChange({ celsius })}
						>
							{celsius}
						</button>
					))}
				</div>
				<NumberField
					label={t("field.celsius")}
					value={fields.celsius}
					onChange={(celsius) => onChange({ celsius })}
				/>
			</>
		);
	}

	if (kind === "growth") {
		return (
			<>
				<NumberField
					label={t("field.weightGrams")}
					value={fields.weightGrams}
					onChange={(weightGrams) => onChange({ weightGrams })}
				/>
				<NumberField
					label={t("field.heightMm")}
					value={fields.heightMm}
					onChange={(heightMm) => onChange({ heightMm })}
				/>
				<NumberField
					label={t("field.headMm")}
					value={fields.headMm}
					onChange={(headMm) => onChange({ headMm })}
				/>
			</>
		);
	}

	if (kind === "pumping") {
		return (
			<NumberField
				label={t("field.amountMl")}
				value={fields.amountMl}
				onChange={(amountMl) => onChange({ amountMl })}
			/>
		);
	}

	return null;
}
