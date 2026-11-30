# Home headline options (B9, A2)

Three directions were rendered at 1470×730, 100% zoom, light, with the same eyebrow, supporting copy and visual. Screenshots:
- `docs/screens/b9-headline-option-1-1470x730.png`
- `docs/screens/b9-headline-option-2-1470x730.png`
- `docs/screens/b9-headline-option-3-1470x730.png`

| # | Headline | Lines at 1470 | Verdict |
|---|---|---|---|
| 1 | India runs on two wheels. Repair conversations need to work both ways. | 4 | **Chosen.** It is grounded in India's two-wheeler context, says the product is two-sided, and leaves the CTAs and the visual in the first screen. |
| 2 | When the mechanic and the rider don't share a language, approval is a guess. Greenlight makes it a decision. | 5 | Strong problem statement but too long: it pushes the supporting copy down and competes with the visual. |
| 3 | Say it in Tamil. Hear it in Hindi. Approve it only by tapping. | 3 | Reads as a translation and tap app (A2 says to avoid this). Its concrete idea is kept as the line above the visual: "Selvam speaks Tamil. Deepak hears Hindi. Only Deepak's tap approves." |

Only one headline appears in the UI: option 1, the constant `HEADLINE` in `client/src/Home.tsx`.
