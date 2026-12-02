const title = "PopQuiz — Live Quiz";
export const manualShow = "Open PopQuiz — Live Quiz from the Roll20 Journal and click Show to Players. If a player sees an older question, have them close and reopen it from the Journal.";

function label(element: Element) {
  return (element.getAttribute("aria-label") || element.textContent || element.getAttribute("title") || "").trim();
}
function visible(element: HTMLElement) {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible"
    && !element.closest("[hidden], [aria-hidden=true]");
}
async function waitFor<T>(find: () => T | undefined): Promise<T | undefined> {
  const cutoff = Date.now() + 2500;
  do {
    const found = find();
    if (found) return found;
    await new Promise(resolve => setTimeout(resolve, 100));
  } while (Date.now() < cutoff);
}
function itemId(element: HTMLElement) {
  return element.dataset.handoutid || element.dataset.itemid || element.dataset.id;
}
function nativeWindow(id: string) {
  const windows = [...document.querySelectorAll<HTMLElement>('.ui-dialog, [role="dialog"]')].filter(dialog =>
    visible(dialog) && [...dialog.querySelectorAll(".ui-dialog-title, [role=heading], h2, h3")].some(heading => label(heading) === title));
  if (windows.length !== 1) return;
  const dialog = windows[0];
  const boundId = itemId(dialog) ?? dialog.querySelector<HTMLElement>("[data-handoutid]")?.dataset.handoutid;
  if (boundId ? boundId === id : journalEntry(id)) return dialog;
}
function journalEntry(id: string) {
  const entries = [...document.querySelectorAll<HTMLElement>("#journal li, #journal [data-itemid], #journal [data-handoutid], #journal [data-id]")];
  const named = new Map<string, HTMLElement>();
  for (const entry of entries) {
    const key = itemId(entry);
    if (!key) continue;
    const candidates = [...entry.querySelectorAll<HTMLElement>("a, button, .name, [role=button], .journalitem"), entry];
    const target = candidates.find(item => visible(item) && label(item) === title);
    if (target) named.set(key, target);
  }
  if (named.size === 1) return named.get(id);
}
function findControl(root: ParentNode, name: string) {
  return [...root.querySelectorAll<HTMLElement>('button, a, [role="button"], input[type=button]')]
    .find(item => visible(item) && !item.matches(":disabled, [aria-disabled=true]") &&
      (label(item).toLowerCase() === name || (item instanceof HTMLInputElement && item.value.trim().toLowerCase() === name)));
}

export async function activateHandout(id: string, show: boolean) {
  let dialog = nativeWindow(id);
  if (!dialog) {
    if (!journalEntry(id)) {
      const tabs = [...document.querySelectorAll<HTMLElement>('a, button, [role="tab"]')];
      const tab = tabs.find(item => visible(item) && (item.getAttribute("href") === "#journal" ||
        /^(journal|show journal)$/i.test(item.getAttribute("aria-label") || item.getAttribute("title") || "")));
      tab?.click();
    }
    const entry = await waitFor(() => journalEntry(id));
    if (!entry) throw new Error(manualShow);
    entry.click();
    dialog = await waitFor(() => nativeWindow(id));
    if (!dialog) throw new Error(manualShow);
  }
  if (!show) return;
  const control = await waitFor(() => findControl(dialog!, "show to players"));
  if (!control) throw new Error(manualShow);
  // Roll20 can ask the GM to confirm. Leave any confirmation to the GM.
  control.click();
}
