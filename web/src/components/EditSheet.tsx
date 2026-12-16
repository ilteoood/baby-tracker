import { Trash2 } from "lucide-react";
import { useState } from "react";
import { isTimerEvent } from "../lib/describe";
import { buildEditPatch } from "../lib/editPatch";
import { type DataFields, fieldsFromEvent } from "../lib/eventData";
import { subtypesFor } from "../lib/subtypes";
import { MINUTE_MS, toDatetimeLocalValue } from "../lib/time";
import type { BabyEvent } from "../lib/types";
import type { TranslationKey } from "../locales/it";
import { useEvents } from "../state/EventsProvider";
import { useI18n } from "../state/I18nProvider";
import { useToast } from "../state/ToastProvider";
import { Field } from "./Field";
import { KindFields } from "./KindFields";
import { NoteField } from "./NoteField";
import { Segmented } from "./Segmented";
import { Sheet } from "./Sheet";

const BACK_CHIP_MINUTES = [15, 30, 60] as const;

interface EditSheetProps {
	eventId: string;
	onClose: () => void;
}

export function EditSheet({ eventId, onClose }: EditSheetProps) {
	const { events } = useEvents();
	const event = events.find((candidate) => candidate.id === eventId);
	if (!event) return null;
	return <EditForm event={event} onClose={onClose} />;
}

interface EditFormProps {
	event: BabyEvent;
	onClose: () => void;
}

function EditForm({ event, onClose }: EditFormProps) {
	const { t } = useI18n();
	const toast = useToast();
	const { updateEvent, deleteEvent } = useEvents();
	const [subtype, setSubtype] = useState<string | null>(event.subtype);
	const [startedAt, setStartedAt] = useState(
		toDatetimeLocalValue(event.startedAt),
	);
	const [endedAt, setEndedAt] = useState(
		toDatetimeLocalValue(event.endedAt ?? Date.now()),
	);
	const [running, setRunning] = useState(event.endedAt === null);
	const [fields, setFields] = useState<DataFields>(() =>
		fieldsFromEvent(event),
	);
	const [note, setNote] = useState(event.note);
	const [errorKey, setErrorKey] = useState<TranslationKey | null>(null);
	const [saving, setSaving] = useState(false);
	const [confirmingDelete, setConfirmingDelete] = useState(false);

	const hasDuration = isTimerEvent({ kind: event.kind, subtype });
	const subtypeOptions = subtypesFor(event.kind);

	const save = async () => {
		const result = buildEditPatch(
			event,
			{ subtype, startedAt, endedAt, running, hasDuration, fields, note },
			Date.now(),
		);
		if (!result.ok) return setErrorKey(result.errorKey);
		if (Object.keys(result.patch).length === 0) return onClose();

		setErrorKey(null);
		setSaving(true);
		const saved = await updateEvent(event.id, result.patch, setErrorKey);
		setSaving(false);
		if (!saved) return;
		toast.push({ message: t("toast.updated") });
		onClose();
	};

	const remove = async () => {
		onClose();
		const deleted = await deleteEvent(event.id);
		if (deleted) toast.push({ message: t("toast.deleted") });
	};

	return (
		<Sheet title={t(`kind.${event.kind}`)} onClose={onClose}>
			<form
				className="stack"
				onSubmit={(submitEvent) => {
					submitEvent.preventDefault();
					void save();
				}}
			>
				{subtypeOptions.length > 0 && (
					<Segmented
						label={t("field.subtype")}
						value={subtype}
						options={subtypeOptions.map((value) => ({
							value,
							label: t(`subtype.${value}` as TranslationKey),
						}))}
						onChange={setSubtype}
					/>
				)}

				<Field label={t("field.startedAt")}>
					{(id) => (
						<input
							id={id}
							className="input"
							type="datetime-local"
							value={startedAt}
							onChange={(changeEvent) => setStartedAt(changeEvent.target.value)}
						/>
					)}
				</Field>
				<fieldset className="chip-row">
					<legend className="visually-hidden">{t("field.quickBack")}</legend>
					{BACK_CHIP_MINUTES.map((minutes) => (
						<button
							key={minutes}
							type="button"
							className="chip"
							onClick={() =>
								setStartedAt(
									toDatetimeLocalValue(Date.now() - minutes * MINUTE_MS),
								)
							}
						>
							{t("field.minusMinutes", { minutes })}
						</button>
					))}
					<button
						type="button"
						className="chip"
						onClick={() => setStartedAt(toDatetimeLocalValue(Date.now()))}
					>
						{t("common.now")}
					</button>
				</fieldset>

				{hasDuration &&
					(running ? (
						<div className="running-row">
							<p>{t("field.stillRunning")}</p>
							<button
								type="button"
								className="button button-secondary"
								onClick={() => {
									setEndedAt(toDatetimeLocalValue(Date.now()));
									setRunning(false);
								}}
							>
								{t("field.stopNow")}
							</button>
						</div>
					) : (
						<Field label={t("field.endedAt")}>
							{(id) => (
								<input
									id={id}
									className="input"
									type="datetime-local"
									value={endedAt}
									onChange={(changeEvent) =>
										setEndedAt(changeEvent.target.value)
									}
								/>
							)}
						</Field>
					))}

				<KindFields
					kind={event.kind}
					subtype={subtype}
					fields={fields}
					onChange={(patch) =>
						setFields((current) => ({ ...current, ...patch }))
					}
				/>
				<NoteField kind={event.kind} value={note} onChange={setNote} />

				{errorKey && (
					<p className="form-error" role="alert">
						{t(errorKey)}
					</p>
				)}

				<button
					type="submit"
					className="button button-primary"
					disabled={saving}
				>
					{saving ? t("common.saving") : t("common.save")}
				</button>

				{confirmingDelete ? (
					<div className="confirm-row" role="alert">
						<p>{t("editSheet.deleteConfirm")}</p>
						<div className="button-pair">
							<button
								type="button"
								className="button button-secondary"
								onClick={() => setConfirmingDelete(false)}
							>
								{t("editSheet.deleteNo")}
							</button>
							<button
								type="button"
								className="button button-danger"
								onClick={() => void remove()}
							>
								{t("editSheet.deleteYes")}
							</button>
						</div>
					</div>
				) : (
					<button
						type="button"
						className="button button-ghost-danger"
						onClick={() => setConfirmingDelete(true)}
					>
						<Trash2 size={20} strokeWidth={2.2} />
						{t("editSheet.delete")}
					</button>
				)}
			</form>
		</Sheet>
	);
}
