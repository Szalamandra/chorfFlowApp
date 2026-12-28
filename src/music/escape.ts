const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Makes text safe inside HTML and SVG. */
export const escapeXml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

const SIGNS = new Map(Object.entries(ESCAPES).map(([sign, escaped]) => [escaped, sign]));

/** The opposite, for text inside an SVG picture. */
export const unescapeXml = (text: string) => text.replace(/&(?:amp|lt|gt|quot|#39);/g, (escaped) => SIGNS.get(escaped) ?? escaped);
