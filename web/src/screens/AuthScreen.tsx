import { Mail } from "lucide-react";
import { type SyntheticEvent, useState } from "react";
import { AuroraScene } from "../components/AuroraMark";
import { Field } from "../components/Field";
import { ApiError, api } from "../lib/api";
import type { TranslationKey } from "../locales/it";
import { useI18n } from "../state/I18nProvider";
import { useSession } from "../state/SessionProvider";

type RequestState = "idle" | "sending" | "sent" | "failed";

const LOGIN_FAILURE_KEYS: Record<string, TranslationKey> = {
	rate_limited: "auth.errorRateLimited",
	not_invited: "auth.errorNotInvited",
};

export function AuthScreen() {
	const { t } = useI18n();
	const { authError } = useSession();
	const [email, setEmail] = useState("");
	const [requestState, setRequestState] = useState<RequestState>("idle");
	const [failureKey, setFailureKey] =
		useState<TranslationKey>("auth.errorGeneric");
	const [devLink, setDevLink] = useState<string | null>(null);

	const submit = async (event: SyntheticEvent) => {
		event.preventDefault();
		setRequestState("sending");
		try {
			const response = await api.requestLogin(email.trim());
			setDevLink(response.devLink ?? null);
			setRequestState("sent");
		} catch (error) {
			setFailureKey(
				error instanceof ApiError
					? (LOGIN_FAILURE_KEYS[error.code] ?? "auth.errorGeneric")
					: "auth.errorGeneric",
			);
			setRequestState("failed");
		}
	};

	const resetForm = () => {
		setDevLink(null);
		setRequestState("idle");
	};

	const authErrorMessage =
		authError === "not_invited"
			? t("auth.errorNotInvited")
			: authError === "invalid"
				? t("auth.errorInvalid")
				: null;

	return (
		<main className="auth-screen">
			<AuroraScene />
			<h1 className="auth-brand">{t("app.name")}</h1>
			<p className="auth-tagline">{t("auth.tagline")}</p>

			{requestState === "sent" ? (
				<section className="card auth-card" aria-live="polite">
					<h2>{t("auth.sentTitle")}</h2>
					<p>{t("auth.sentBody")}</p>
					{devLink && (
						<a className="button button-primary" href={devLink}>
							{t("auth.devLogin")}
						</a>
					)}
					<button
						type="button"
						className="button button-secondary"
						onClick={resetForm}
					>
						{t("auth.useAnother")}
					</button>
				</section>
			) : (
				<form className="card auth-card" onSubmit={submit}>
					{authErrorMessage && requestState === "idle" && (
						<p className="form-error" role="alert">
							{authErrorMessage}
						</p>
					)}
					{requestState === "failed" && (
						<p className="form-error" role="alert">
							{t(failureKey)}
						</p>
					)}
					<Field label={t("auth.emailLabel")}>
						{(id) => (
							<input
								id={id}
								className="input"
								type="email"
								inputMode="email"
								autoComplete="email"
								required
								placeholder={t("auth.emailPlaceholder")}
								value={email}
								onChange={(event) => setEmail(event.target.value)}
							/>
						)}
					</Field>
					<button
						type="submit"
						className="button button-primary"
						disabled={requestState === "sending"}
					>
						<Mail size={22} strokeWidth={2.4} aria-hidden="true" />
						{requestState === "sending"
							? t("auth.submitting")
							: t("auth.submit")}
					</button>
				</form>
			)}
		</main>
	);
}
