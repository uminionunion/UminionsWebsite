// README 22.034 (Salem C, 2026-12-17): the WordPress numbers in the Traffic window (page 1 Traffic, Databases/Servers,
// Store + email) come from /?rest_route=/uminion/v1/traffic-viewer&part=…, which answers every admin with the Traffic button
// (the top admin and user id 10 "uA"). If that route is missing (an old WordPress copy), it falls back to the old top-admin route.
export type WpPart = 'traffic' | 'health' | 'store-health';

export const OLD_WP_ROUTE: Record<WpPart, string> = {
  traffic: '/?rest_route=/uminion/v1/traffic',
  health: '/?rest_route=/uminion/v1/health',
  'store-health': '/?rest_route=/uminion/v1/store-health',
};
export const viewerRoute = (part: WpPart) => `/?rest_route=/uminion/v1/traffic-viewer&part=${part}`;

export async function fetchWpStats(part: WpPart): Promise<Response> {
  const response = await fetch(viewerRoute(part), { credentials: 'include', cache: 'no-store' });
  if (response.status !== 404) return response;
  return fetch(OLD_WP_ROUTE[part], { credentials: 'include', cache: 'no-store' });
}

export const NOT_ALLOWED_TEXT = 'Only the admins with the Traffic button can see this. Try logging out and in again.';
