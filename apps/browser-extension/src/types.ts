// Bundle against the promise-based MV3 subset shared by Chromium and modern Firefox.
export const extension: typeof chrome = globalThis.chrome;
export interface Config { server: string; token: string; enabled: boolean }
export function serverOrigin(input: string) {
  const url = new URL(input);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
    throw new Error("Use an HTTPS origin or an HTTP localhost origin, without a path");
  }
  return url.origin;
}
