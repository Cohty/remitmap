export const SITE_URL = "https://remitmap.com";
export const SITE_NAME = "RemitMap";

export function canonicalUrl(pathname: string): string {
  if (!pathname || pathname === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}
