export async function request<T>(path: string, method = "GET", data?: unknown): Promise<T> {
  const response = await fetch("/api" + path, {
    method,
    headers: method === "GET" ? undefined : { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(data ?? {}),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.issues?.length ? error.issues.map((i: {path:string;message:string}) => [i.path, i.message].filter(Boolean).join(" · ")).join("\n") : error.error || `Request failed (${response.status})`);
  }
  return response.status === 204 ? undefined as T : response.json();
}
export function download(name: string, content: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
