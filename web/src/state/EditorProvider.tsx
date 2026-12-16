import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";
import { EditSheet } from "../components/EditSheet";

interface EditorValue {
	openEditor: (eventId: string) => void;
}

const EditorContext = createContext<EditorValue | null>(null);

export function EditorProvider({ children }: { children: ReactNode }) {
	const [editedEventId, setEditedEventId] = useState<string | null>(null);
	const closeEditor = useCallback(() => setEditedEventId(null), []);
	const value = useMemo(() => ({ openEditor: setEditedEventId }), []);

	return (
		<EditorContext.Provider value={value}>
			{children}
			{editedEventId && (
				<EditSheet eventId={editedEventId} onClose={closeEditor} />
			)}
		</EditorContext.Provider>
	);
}

export function useEditor(): EditorValue {
	const value = useContext(EditorContext);
	if (!value) throw new Error("useEditor must be used inside EditorProvider");
	return value;
}
