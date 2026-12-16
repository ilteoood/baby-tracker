import { type SyntheticEvent, useState } from "react";
import { api } from "../lib/api";
import { toDateInputValue } from "../lib/time";
import { useI18n } from "../state/I18nProvider";
import { useAuthenticatedSession } from "../state/SessionProvider";
import { Field } from "./Field";
import { Sheet } from "./Sheet";

const noop = () => undefined;

export function OnboardingSheet() {
	const { t } = useI18n();
	const { me, reload } = useAuthenticatedSession();
	const [babyName, setBabyName] = useState("");
	const [birthDate, setBirthDate] = useState("");
	const [yourName, setYourName] = useState(me.user.name);
	const [saving, setSaving] = useState(false);
	const [failed, setFailed] = useState(false);

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setSaving(true);
		setFailed(false);
		try {
			await api.updateBaby(babyName.trim(), birthDate || null);
			if (yourName.trim() && yourName.trim() !== me.user.name) {
				await api.updateMe(yourName.trim());
			}
			await reload();
		} catch {
			setFailed(true);
			setSaving(false);
		}
	};

	return (
		<Sheet title={t("onboarding.title")} onClose={noop} dismissible={false}>
			<form className="stack" onSubmit={submit}>
				<p className="muted-note">{t("onboarding.subtitle")}</p>
				<Field label={t("onboarding.babyName")}>
					{(id) => (
						<input
							id={id}
							className="input"
							required
							autoComplete="off"
							value={babyName}
							onChange={(event) => setBabyName(event.target.value)}
						/>
					)}
				</Field>
				<Field label={`${t("onboarding.birthDate")} (${t("common.optional")})`}>
					{(id) => (
						<input
							id={id}
							className="input"
							type="date"
							value={birthDate}
							max={toDateInputValue(Date.now())}
							onChange={(event) => setBirthDate(event.target.value)}
						/>
					)}
				</Field>
				<Field label={`${t("onboarding.yourName")} (${t("common.optional")})`}>
					{(id) => (
						<input
							id={id}
							className="input"
							autoComplete="off"
							placeholder={t("onboarding.yourNamePlaceholder")}
							value={yourName}
							onChange={(event) => setYourName(event.target.value)}
						/>
					)}
				</Field>
				{failed && (
					<p className="form-error" role="alert">
						{t("onboarding.error")}
					</p>
				)}
				<button
					type="submit"
					className="button button-primary"
					disabled={saving || !babyName.trim()}
				>
					{saving ? t("common.saving") : t("onboarding.submit")}
				</button>
			</form>
		</Sheet>
	);
}
