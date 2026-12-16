import { type SyntheticEvent, useState } from "react";
import { api } from "../../lib/api";
import { useI18n } from "../../state/I18nProvider";
import { useAuthenticatedSession } from "../../state/SessionProvider";
import { useToast } from "../../state/ToastProvider";
import { Field } from "../Field";

export function BabyCard() {
	const { t } = useI18n();
	const toast = useToast();
	const { me, applyFamily } = useAuthenticatedSession();
	const [name, setName] = useState(me.family.babyName);
	const [birthDate, setBirthDate] = useState(me.family.birthDate ?? "");
	const [saving, setSaving] = useState(false);

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setSaving(true);
		try {
			const { family } = await api.updateBaby(name.trim(), birthDate || null);
			applyFamily(family);
			toast.push({ message: t("settings.babySaved") });
		} catch {
			toast.push({ message: t("toast.errorSave"), tone: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="card settings-card" onSubmit={submit}>
			<h2 className="card-title">{t("settings.babyTitle")}</h2>
			<Field label={t("settings.babyName")}>
				{(id) => (
					<input
						id={id}
						className="input"
						required
						value={name}
						onChange={(event) => setName(event.target.value)}
					/>
				)}
			</Field>
			<Field label={t("settings.birthDate")}>
				{(id) => (
					<input
						id={id}
						className="input"
						type="date"
						value={birthDate}
						onChange={(event) => setBirthDate(event.target.value)}
					/>
				)}
			</Field>
			<button
				type="submit"
				className="button button-primary"
				disabled={saving || !name.trim()}
			>
				{saving ? t("common.saving") : t("settings.saveBaby")}
			</button>
		</form>
	);
}
