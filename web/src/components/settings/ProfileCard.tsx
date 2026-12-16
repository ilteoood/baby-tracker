import { type SyntheticEvent, useState } from "react";
import { api } from "../../lib/api";
import { useI18n } from "../../state/I18nProvider";
import { useAuthenticatedSession } from "../../state/SessionProvider";
import { useToast } from "../../state/ToastProvider";
import { Field } from "../Field";

export function ProfileCard() {
	const { t } = useI18n();
	const toast = useToast();
	const { me, applyUser } = useAuthenticatedSession();
	const [name, setName] = useState(me.user.name);
	const [saving, setSaving] = useState(false);

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setSaving(true);
		try {
			const { user } = await api.updateMe(name.trim());
			applyUser(user);
			toast.push({ message: t("settings.profileSaved") });
		} catch {
			toast.push({ message: t("toast.errorSave"), tone: "error" });
		} finally {
			setSaving(false);
		}
	};

	return (
		<form className="card settings-card" onSubmit={submit}>
			<h2 className="card-title">{t("settings.profileTitle")}</h2>
			<Field label={t("settings.yourName")}>
				{(id) => (
					<input
						id={id}
						className="input"
						autoComplete="off"
						placeholder={t("onboarding.yourNamePlaceholder")}
						value={name}
						onChange={(event) => setName(event.target.value)}
					/>
				)}
			</Field>
			<button type="submit" className="button button-primary" disabled={saving}>
				{saving ? t("common.saving") : t("common.save")}
			</button>
		</form>
	);
}
