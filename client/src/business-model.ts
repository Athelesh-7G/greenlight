// guide-heroes-open (DEC-406): the home page's business-model ESTIMATES. Every figure below is an assumption or is
// derived from one by the functions here; none is a result, a user count or a pilot. Sources and reasoning:
// docs/BUSINESS-MODEL.md. The one measured input is the speech cost of one complete case: 217 paise estimated by the
// server's spend guard over 16 provider calls (results/b10-live-usage.json).

/** Speech cost of one approval (one complete case), paise: results/b10-live-usage.json est_paise_total. */
export const MEASURED_PAISE_PER_APPROVAL = 217;
export const MEASURED_CALLS = 16;

export interface Wedge {
  readonly id: 'garage' | 'ro' | 'trades';
  readonly name: string;
  /** Subscription price, rupees per month (assumption). */
  readonly pricePerMonth: number;
  /** Approvals per month per subscriber (assumption). */
  readonly approvalsPerMonth: number;
  /** Subscribers assumed (assumption) and where the number comes from. */
  readonly base: number;
  readonly baseNote: string;
}

export const WEDGES: readonly Wedge[] = [
  { id: 'garage', name: 'Garage', pricePerMonth: 499, approvalsPerMonth: 100, base: 500_000, baseNote: '5 lakh workshops (assumed)' },
  { id: 'ro', name: 'RO service team', pricePerMonth: 999, approvalsPerMonth: 250, base: 31_700, baseNote: '1 team per 1,000 of about 3.17 crore water purifiers (assumed)' },
  { id: 'trades', name: 'Electrician / plumber', pricePerMonth: 199, approvalsPerMonth: 40, base: 1_000_000, baseNote: '10 lakh (assumed)' },
];

/** Speech cost per subscriber per month, rupees (approvals x measured cost per approval), rounded. */
export const costPerMonth = (w: Wedge): number => Math.round((w.approvalsPerMonth * MEASURED_PAISE_PER_APPROVAL) / 100);
/** Gross margin after speech cost, percent, one decimal. */
export const marginPct = (w: Wedge): number => Math.round(((w.pricePerMonth - costPerMonth(w)) / w.pricePerMonth) * 1000) / 10;
/** Revenue per year at the assumed base, rupees. */
export const revenuePerYear = (w: Wedge, share = 1): number => w.pricePerMonth * 12 * w.base * share;
/** Rupees -> crore, one decimal. */
export const crore = (rupees: number): number => Math.round(rupees / 1e6) / 10;

export const totalCrore = (): number => crore(WEDGES.reduce((s, w) => s + revenuePerYear(w), 0));
/** 1% of the assumed garages, crore per year. */
export const onePercentGaragesCrore = (): number => crore(revenuePerYear(WEDGES[0]!, 0.01));

/** Later revenue line (assumption): about Rs 5 per approval from OEMs, marketplaces or insurers. */
export const LATER_PER_APPROVAL = 5;

/** Scale hooks (sources in docs/BUSINESS-MODEL.md). */
export const SCALE = {
  /** Registered vehicles, 2020 Road Transport Year Book, crore. */
  vehiclesCrore: 32.63,
  /** Two-wheeler share assumed for the estimate below. */
  twoWheelerShare: 0.75,
  /** Two-wheelers registered in 2025 (Vahan, as reported by Autocar India), crore. */
  registered2025Crore: 2.02,
} as const;
export const twoWheelersCrore = (): number => Math.round(SCALE.vehiclesCrore * SCALE.twoWheelerShare);
