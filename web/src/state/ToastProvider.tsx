import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useRef,
	useState,
} from "react";

export interface ToastAction {
	label: string;
	onAction: () => void;
}

export interface ToastInput {
	message: string;
	tone?: "info" | "error";
	actions?: ToastAction[];
	durationMs?: number;
}

export interface ToastItem extends ToastInput {
	id: number;
}

interface ToastValue {
	toasts: ToastItem[];
	push: (toast: ToastInput) => number;
	dismiss: (id: number) => void;
}

const DEFAULT_DURATION_MS = 6000;

const ToastContext = createContext<ToastValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
	const [toasts, setToasts] = useState<ToastItem[]>([]);
	const nextId = useRef(1);

	const dismiss = useCallback((id: number) => {
		setToasts((current) => current.filter((toast) => toast.id !== id));
	}, []);

	const push = useCallback(
		(toast: ToastInput) => {
			const id = nextId.current++;
			setToasts((current) => [...current.slice(-2), { ...toast, id }]);
			window.setTimeout(
				() => dismiss(id),
				toast.durationMs ?? DEFAULT_DURATION_MS,
			);
			return id;
		},
		[dismiss],
	);

	const value = useMemo(
		() => ({ toasts, push, dismiss }),
		[toasts, push, dismiss],
	);

	return (
		<ToastContext.Provider value={value}>{children}</ToastContext.Provider>
	);
}

export function useToast(): ToastValue {
	const value = useContext(ToastContext);
	if (!value) throw new Error("useToast must be used inside ToastProvider");
	return value;
}
