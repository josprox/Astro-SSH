const startup = document.getElementById("startup")!;
const message = document.getElementById("startup-message")!;
const root = document.getElementById("root")!;
const timeout = window.setTimeout(() => {
	message.textContent =
		"La interfaz tarda en responder. Puedes volver a intentarlo.";
}, 12000);

const observer = new MutationObserver(() => {
	if (root.childElementCount) {
		startup.hidden = true;
		window.clearTimeout(timeout);
		observer.disconnect();
	}
});
observer.observe(root, { childList: true });
function fail(error: unknown) {
	window.clearTimeout(timeout);
	startup.hidden = false;
	message.textContent = "No se pudo iniciar AstroSSH. " + String(error);
}
window.addEventListener("error", (e) => {
	if (!root.childElementCount) fail(e.message);
});
import("./main").catch(fail);
export {};
