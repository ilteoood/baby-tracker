import { type SyntheticEvent, useState } from "react";
import { api } from "../../lib/api";
import { useI18n } from "../../state/I18nProvider";
import { useAuthenticatedSession } from "../../state/SessionProvider";
import { Field } from "../Field";

export function FamilyCard() {
	const { t } = useI18n();
	const { me, reload } = useAuthenticatedSession();
	const [email, setEmail] = useState("");
	const [sending, setSending] = useState(false);
	const [sentTo, setSentTo] = useState<string | null>(null);
	const [devLink, setDevLink] = useState<string | null>(null);
	const [failed, setFailed] = useState(false);

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		const invitedEmail = email.trim();
		setSending(true);
		setFailed(false);
		try {
			const response = await api.inviteParent(invitedEmail);
			setSentTo(invitedEmail);
			setDevLink(response.devLink ?? null);
			setEmail("");
			await reload();
		} catch {
			setFailed(true);
			setSentTo(null);
			setDevLink(null);
		} finally {
			setSending(false);
		}
	};

	const otherMembers = me.family.members.filter(
		(member) => member.id !== me.user.id,
	);

	return (
		<section className="card settings-card">
			<h2 className="card-title">{t("settings.familyTitle")}</h2>
			<ul className="member-list">
				<li>
					<span>{me.user.name || me.user.email}</span>
					<span className="member-tag">{t("settings.you")}</span>
				</li>
				{otherMembers.map((member) => (
					<li key={member.id}>
						<span>{member.name || member.email}</span>
						{member.name && <span className="member-tag">{member.email}</span>}
					</li>
				))}
				{me.family.invites.map((invitedEmail) => (
					<li key={invitedEmail}>
						<span>{invitedEmail}</span>
						<span className="member-tag">{t("settings.pendingInvite")}</span>
					</li>
				))}
			</ul>
			{otherMembers.length === 0 && me.family.invites.length === 0 && (
				<p className="muted-note">{t("settings.noMembers")}</p>
			)}
			<form className="stack" onSubmit={submit}>
				<Field
					label={t("settings.inviteLabel")}
					hint={t("settings.inviteHint")}
				>
					{(id) => (
						<input
							id={id}
							className="input"
							type="email"
							inputMode="email"
							autoComplete="off"
							required
							value={email}
							onChange={(event) => setEmail(event.target.value)}
						/>
					)}
				</Field>
				{failed && (
					<p className="form-error" role="alert">
						{t("settings.inviteError")}
					</p>
				)}
				{sentTo && (
					<p className="form-success" role="status">
						{t("settings.inviteSent", { email: sentTo })}
					</p>
				)}
				{devLink && (
					<a className="button button-secondary" href={devLink}>
						{t("settings.inviteDevLink")}
					</a>
				)}
				<button
					type="submit"
					className="button button-primary"
					disabled={sending || !email.trim()}
				>
					{sending ? t("common.saving") : t("settings.inviteSubmit")}
				</button>
			</form>
		</section>
	);
}
