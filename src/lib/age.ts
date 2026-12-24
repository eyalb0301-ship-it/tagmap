/**
 * Minimum age for online play, by country (ISO 3166-1 alpha-2). Allowed range: 13–18.
 *
 * The defaults follow each country's age of digital consent as commonly published. They are a starting point for your
 * legal review, not legal advice: edit this table to change the rules everywhere (the server uses the same one).
 */
export const DEFAULT_MIN_AGE = 13;

export const MIN_AGE: Record<string, number> = {
  AT: 14, BG: 14, CN: 14, CY: 14, ES: 14, IT: 14, KR: 14, LT: 14,
  CZ: 15, FR: 15, GR: 15, SI: 15,
  DE: 16, HR: 16, HU: 16, IE: 16, LU: 16, NL: 16, PL: 16, RO: 16, SK: 16,
  IN: 18,
};

export const minAgeFor = (country: string) => Math.min(18, Math.max(13, MIN_AGE[country] ?? DEFAULT_MIN_AGE));

/** Full years on `today`. Returns null for dates that do not exist or lie in the future. */
export function ageOn(dob: string, today = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || date > today || y < 1900) return null;
  const before = today.getMonth() + 1 < mo || (today.getMonth() + 1 === mo && today.getDate() < d);
  return today.getFullYear() - y - (before ? 1 : 0);
}

export const COUNTRIES =
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(' ');
