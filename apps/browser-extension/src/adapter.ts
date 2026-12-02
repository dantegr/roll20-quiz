/** Roll20's browser UI is not a public API. Keep all selectors and DOM dispatch here. */
export function roll20Campaign(url: string) {
  const page = new URL(url);
  if (page.origin !== "https://app.roll20.net" || !page.pathname.startsWith("/editor/")) return null;
  const id = page.searchParams.get("campaignid") ?? page.pathname.match(/^\/editor\/setcampaign\/(\d+)/)?.[1];
  return id && /^\d{1,20}$/.test(id) ? id : null;
}
export class Roll20Chat {
  private composer() {
    const text = document.querySelector<HTMLTextAreaElement>("#textchat-input textarea");
    const button = document.querySelector<HTMLButtonElement>("#textchat-input button.btn, #textchat-input button[type=submit]");
    if (!text || !button || !text.getClientRects().length) throw new Error("Open Roll20 text chat to connect");
    return { text, button };
  }
  send(command: string) {
    if (!/^!quiz (?:bridge|control|import) [A-Za-z0-9_% .~*-]+$/.test(command)) throw new Error("Rejected invalid chat command");
    const { text, button } = this.composer();
    if (text.value.trim()) throw new Error("Finish the current Roll20 chat draft to synchronize");
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
    if (!setter) throw new Error("Roll20 chat composer is unavailable");
    setter.call(text, command);
    text.dispatchEvent(new Event("input", { bubbles: true }));
    button.click();
    if (text.value === command) {
      setter.call(text, "");
      text.dispatchEvent(new Event("input", { bubbles: true }));
      throw new Error("Roll20 chat did not accept the command. Use manual import and export.");
    }
  }
  observe(handle: (message: string) => void) {
    const chat = document.querySelector("#textchat");
    if (!chat) throw new Error("Roll20 chat log is unavailable");
    const observer = new MutationObserver(records => {
      const messages = new Set<Element>();
      for (const record of records) {
        const parent = record.target instanceof Element ? record.target : record.target.parentElement;
        const row = parent?.closest(".message");
        if (row && chat.contains(row)) messages.add(row);
        for (const added of record.addedNodes) if (added instanceof Element) {
          if (added.matches(".message")) messages.add(added);
          for (const item of added.querySelectorAll(".message")) messages.add(item);
        }
      }
      for (const message of messages) {
        // Only GM whispers are protocol candidates. Replies also require a random correlation ID.
        if (!message.matches(".whisper, .message.whispered")) continue;
        const text = message.textContent || "";
        const prefix = text.indexOf("POPQUIZ1 ");
        if (prefix !== -1) handle(text.slice(prefix).trim());
      }
    });
    observer.observe(chat, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }
}
