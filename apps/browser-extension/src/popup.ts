import { extension, serverOrigin, type Config } from "./types";
const server = document.querySelector<HTMLInputElement>("#server")!;
const token = document.querySelector<HTMLInputElement>("#token")!;
const enabled = document.querySelector<HTMLInputElement>("#enabled")!;
const handoutNotice = document.querySelector<HTMLParagraphElement>("#handout-notice")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
void extension.storage.local.get("config").then(saved => {
  const config = saved.config as Config | undefined;
  server.value = config?.server ?? "";
  token.value = config?.token ?? "";
  enabled.checked = config?.enabled ?? false;
});
async function show() {
  const saved = await extension.storage.local.get(["status","handoutNotice"]);
  if (typeof saved.status === "string") status.textContent = saved.status;
  if (typeof saved.handoutNotice === "string") handoutNotice.textContent = saved.handoutNotice;
}
void show();
extension.storage.onChanged.addListener(changes => { if (changes.status || changes.handoutNotice) void show(); });
document.querySelector("form")!.addEventListener("submit", async event => {
  event.preventDefault();
  try {
    const origin = serverOrigin(server.value);
    const url = new URL(origin);
    if (enabled.checked && !await extension.permissions.request({ origins: [url.protocol + "//" + url.hostname + "/*"] })) {
      throw new Error("Permission denied for the PopQuiz server");
    }
    await extension.storage.local.set({ config: { server: origin, token: token.value, enabled: enabled.checked },
      status: enabled.checked ? "Waiting for Roll20 text chat" : "Bridge disabled" });
    await show();
  } catch (error) { status.textContent = (error as Error).message; }
});


for (const button of document.querySelectorAll<HTMLButtonElement>("[data-handout-action]")) {
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const [tab] = await extension.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("Open your Roll20 game as GM.");
      const result = await extension.tabs.sendMessage(tab.id, { handoutAction: button.dataset.handoutAction });
      handoutNotice.textContent = result?.notice ?? result?.error ?? "Open and reload your Roll20 game as GM.";
    } catch {
      handoutNotice.textContent = "Open and reload your Roll20 game as GM, then try again.";
    } finally { button.disabled = false; }
  });
}
