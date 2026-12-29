import { useEffect, useState } from "react";
export { invoke, isTauri } from "@tauri-apps/api/core";
export { listen } from "@tauri-apps/api/event";
export function isMobileClient(agent: string, touchPoints: number) {
	return (
		/Android|iPhone|iPad|iPod/i.test(agent) ||
		(/Macintosh/i.test(agent) && touchPoints > 1)
	);
}
export const mobile = isMobileClient(
	navigator.userAgent,
	navigator.maxTouchPoints,
);
export const NARROW_QUERY = "(max-width: 820px)";
declare global {
	interface Window {
		ferroBack?: () => void;
	}
}
export function isNarrowViewport() {
	if (typeof window === "undefined" || typeof window.matchMedia !== "function")
		return false;
	return window.matchMedia(NARROW_QUERY).matches;
}
export function useNarrow() {
	const [narrow, setNarrow] = useState(isNarrowViewport);
	useEffect(() => {
		if (
			typeof window === "undefined" ||
			typeof window.matchMedia !== "function"
		)
			return;
		const mq = window.matchMedia(NARROW_QUERY);
		const update = () => setNarrow(mq.matches);
		update();
		mq.addEventListener("change", update);
		return () => mq.removeEventListener("change", update);
	}, []);
	return narrow;
}
if (mobile) document.documentElement.classList.add("no-window-controls");
