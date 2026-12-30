import { ALLOWED_DOMAINS, INSULTS } from './config.js';

const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };

/** Minuscules, sans accents, sans caractères invisibles, « p.u.t.e » → « pute ». */
export function normalize(text) {
  return text
    .replace(/<(?:@[!&]?|#|a?:\w+:)\d+>/g, ' ') // mentions et émojis
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase()
    .replace(/[013457@$]/g, (c) => LEET[c])
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/(?<![^ ])[^ ](?: [^ ]){2,}(?![^ ])/gu, (run) => run.replaceAll(' ', ''));
}

/** « connard » → c+on{2,}a+r+d+ : tolère les lettres répétées, avec pluriel. */
function toPattern(insult) {
  return normalize(insult).replace(/([^ ])\1*/gu, (run, c) => `${c}{${[...run].length},}`);
}

function compile(insults) {
  return new RegExp(`(?<![^ ])(?:${insults.map(toPattern).join('|')})[sx]*(?![^ ])`, 'u');
}

const baseRegex = compile(INSULTS);

export function hasInsult(text, extra = []) {
  const clean = normalize(text);
  return baseRegex.test(clean) || (extra.length > 0 && compile(extra).test(clean));
}

const INVITE = /(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg|discord\.me)\/+[\w-]+/i;
const URL_RE = /https?:\/\/[^\s<>]+/gi;
const BARE = /(?<![\w@.-])(?:[a-z0-9-]+\.)+(?:com|net|org|fr|gg|io|xyz|ru|tk|be|ch|eu|co|tv|info|link|site|online|shop|store|club|app|dev|top|gift|gifts|ly)(?![\w-]|\.\w)/gi;

function isAllowed(host) {
  const h = host.toLowerCase();
  return ALLOWED_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

export function hasLink(text) {
  const clean = text.replace(/\p{Cf}/gu, '');
  if (INVITE.test(clean)) return true;
  for (const [url] of clean.matchAll(URL_RE)) {
    if (!URL.canParse(url)) continue;
    if (!isAllowed(new URL(url).hostname)) return true;
  }
  return [...clean.replace(URL_RE, ' ').matchAll(BARE)].some(([host]) => !isAllowed(host));
}
