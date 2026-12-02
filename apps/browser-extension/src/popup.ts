import { extension, serverOrigin, type Config } from "./types";
const server = document.querySelector<HTMLInputElement>("#server")!;
const token = document.querySelector<HTMLInputElement>("#token")!;
const enabled = document.querySelector<HTMLInputElement>("#enabled")!;
const status = document.querySelector<HTMLParagraphElement>("#status")!;
void extension.storage.local.get("config").then(saved => {
  const config = saved.config as Config | undefined;
  server.value = config?.server ?? "";
  token.value = config?.token ?? "";
  enabled.checked = config?.enabled ?? false;
});
async function show() {
  const saved = await extension.storage.local.get("status");
  if (typeof saved.status === "string") status.textContent = saved.status;
}
void show();
extension.storage.onChanged.addListener(changes => { if (changes.status) void show(); });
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
