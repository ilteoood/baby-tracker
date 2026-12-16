import type { LucideIcon } from "lucide-react";
import {
	ArrowLeft,
	Bath,
	FlaskConical,
	Pill,
	Ruler,
	Star,
	StickyNote,
	Thermometer,
} from "lucide-react";
import { useState } from "react";
import {
	type DataFields,
	EMPTY_FIELDS,
	parseEventData,
} from "../lib/eventData";
import type { EventKind } from "../lib/types";
import type { TranslationKey } from "../locales/it";
import { useI18n } from "../state/I18nProvider";
import { useEventActions } from "../state/useEventActions";
import { KindFields } from "./KindFields";
import { NoteField } from "./NoteField";
import { Segmented } from "./Segmented";
import { Sheet } from "./Sheet";

type ExtraKind = Extract<
	EventKind,
	| "medicine"
	| "temperature"
	| "growth"
	| "pumping"
	| "bath"
	| "milestone"
	| "note"
>;

const EXTRAS: { kind: ExtraKind; icon: LucideIcon }[] = [
	{ kind: "medicine", icon: Pill },
	{ kind: "temperature", icon: Thermometer },
	{ kind: "growth", icon: Ruler },
	{ kind: "pumping", icon: FlaskConical },
	{ kind: "bath", icon: Bath },
	{ kind: "milestone", icon: Star },
	{ kind: "note", icon: StickyNote },
];

const PUMPING_SIDES = ["left", "right", "both"] as const;

interface ExtrasSheetProps {
	onClose: () => void;
}

export function ExtrasSheet({ onClose }: ExtrasSheetProps) {
	const { t } = useI18n();
	const [selected, setSelected] = useState<ExtraKind | null>(null);

	if (!selected) {
		return (
			<Sheet title={t("extras.title")} onClose={onClose}>
				<div className="two-column">
					{EXTRAS.map(({ kind, icon: Icon }) => (
						<button
							key={kind}
							type="button"
							className="big-choice"
							onClick={() => setSelected(kind)}
						>
							<span
								className="kind-icon"
								data-tone="neutral"
								aria-hidden="true"
							>
								<Icon size={22} strokeWidth={2.2} />
							</span>
							<span>{t(`extras.${kind}`)}</span>
						</button>
					))}
				</div>
			</Sheet>
		);
	}

	return (
		<ExtraForm
			kind={selected}
			onBack={() => setSelected(null)}
			onClose={onClose}
		/>
	);
}

interface ExtraFormProps {
	kind: ExtraKind;
	onBack: () => void;
	onClose: () => void;
}

function ExtraForm({ kind, onBack, onClose }: ExtraFormProps) {
	const { t } = useI18n();
	const { logMoment, startTimer } = useEventActions();
	const [fields, setFields] = useState<DataFields>(EMPTY_FIELDS);
	const [note, setNote] = useState("");
	const [pumpingSide, setPumpingSide] =
		useState<(typeof PUMPING_SIDES)[number]>("left");
	const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
	const subtype = kind === "pumping" ? pumpingSide : null;

	const submit = (mode: "save" | "timer") => {
		const parsed = parseEventData(kind, subtype, fields, note);
		if (!parsed.ok) return setErrorKey(parsed.errorKey);
		const payload = {
			kind,
			...(subtype ? { subtype } : {}),
			data: parsed.data,
			note: note.trim(),
		};
		if (mode === "timer") startTimer(payload);
		else logMoment(payload);
		onClose();
	};

	return (
		<Sheet
			title={t(`extras.${kind}`)}
			onClose={onClose}
			leading={
				<button
					type="button"
					className="icon-button"
					onClick={onBack}
					aria-label={t("extras.back")}
				>
					<ArrowLeft size={22} strokeWidth={2.4} />
				</button>
			}
		>
			<form
				className="stack"
				onSubmit={(event) => {
					event.preventDefault();
					submit("save");
				}}
			>
				{kind === "pumping" && (
					<Segmented
						label={t("field.pumpingSide")}
						value={pumpingSide}
						options={PUMPING_SIDES.map((value) => ({
							value,
							label: t(`subtype.${value}`),
						}))}
						onChange={setPumpingSide}
					/>
				)}
				<KindFields
					kind={kind}
					subtype={subtype}
					fields={fields}
					onChange={(patch) => {
						setErrorKey(null);
						setFields((current) => ({ ...current, ...patch }));
					}}
				/>
				<NoteField
					kind={kind}
					value={note}
					onChange={(value) => {
						setErrorKey(null);
						setNote(value);
					}}
				/>
				{errorKey && (
					<p className="form-error" role="alert">
						{t(errorKey)}
					</p>
				)}
				<button type="submit" className="button button-primary">
					{kind === "pumping" ? t("extras.saveWithoutTimer") : t("common.save")}
				</button>
				{kind === "pumping" && (
					<button
						type="button"
						className="button button-secondary"
						onClick={() => submit("timer")}
					>
						{t("extras.startTimer")}
					</button>
				)}
			</form>
		</Sheet>
	);
}
