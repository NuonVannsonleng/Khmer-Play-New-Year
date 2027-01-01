/** Where the site lives under its domain: empty at the root, "/Khmer-Play-New-Year" on GitHub Pages. Set at build time. */
const ROOT = process.env.NEXT_PUBLIC_ROOT ?? '';
/** Address of a file in public/. */
export const asset = (path: `/${string}`) => `${ROOT}${path}`;
