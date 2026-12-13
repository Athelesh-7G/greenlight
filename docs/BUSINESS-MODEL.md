# Business model: estimates, not results

Everything here is an assumption or follows from one. Greenlight claims no users, pilots or revenue. The home page shows these figures from `client/src/business-model.ts`, and the arithmetic is tested in `client/src/home.test.tsx`.

## The one measured input
Speech cost of one complete case is about **Rs 2.17**: 217 paise, estimated by the server's spend guard over 16 provider calls (Saaras 3, Mayura 10, Bulbul 3) in one measured run (`results/b10-live-usage.json`). The model assumes one approval per case.

## Assumptions per wedge
| Wedge | Price / month | Approvals / month | Speech cost / month | Margin after speech | Assumed customers | Revenue / year |
|---|---|---|---|---|---|---|
| Garage | Rs 499 | ~100 | ~Rs 217 | ~56.5% | 5 lakh workshops | ~Rs 299 crore |
| RO service team | Rs 999 | ~250 | ~Rs 543 | ~45.6% | 31,700 teams (1 per 1,000 of about 3.17 crore water purifiers) | ~Rs 38 crore |
| Electrician / plumber | Rs 199 | ~40 | ~Rs 87 | ~56.3% | 10 lakh | ~Rs 239 crore |

- Total: about Rs 576 crore a year at these assumptions.
- At 1% of the assumed garages: about Rs 3 crore a year.
- Later: about Rs 5 per approval from OEMs, marketplaces or insurers (assumption).
- Margin counts speech cost only (no hosting, support or sales).

## Scale
- About 24 crore two-wheelers. This is an estimate: about 75% of the 32.63 crore registered vehicles in the 2020 Road Transport Year Book (MoRTH).
- 2.02 crore two-wheelers were registered in 2025 (Vahan data, as reported by Autocar India).
- These are registered vehicles, not market size.
