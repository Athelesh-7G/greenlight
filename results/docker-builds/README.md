# B6b Docker build investigation (logs kept in this folder)

The earlier failure, B6 Task 8, 29 Nov 2026: `docker compose build --no-cache` ended with `failed to solve: process "/bin/sh -c npm ci --omit=dev && npm cache clean --force" did not complete successfully: exit code: 1` after 84 s (typical: 10–15 s). Only that final line was captured. The npm output that would show the cause was lost, and the immediate re-run passed.

| Run set | Dockerfile | Builds | Passed | Install retries used | Network errors in logs | Logs |
|---|---|---|---|---|---|---|
| before | unhardened (B6) | 8 | 8 | n/a | 0 | before-hardening-1..8.log, summary-before.txt |
| after | hardened (B6b) | 8 | 8 | 0 | 0 | after-hardening-1..8.log, summary-after*.txt |

- `npm ci` for 246 (build) and 101 (runtime) packages took 2–9 s in every log.
- Environment: environment.txt (10 CPUs, about 7.7 GiB for the Docker VM). No out-of-memory or "killed" line in any log.

**Classification: (c) not reproduced in 16 no-cache builds (8 before, 8 after hardening).** The cause cannot be confirmed. The 84 s duration fits a slow or failing fetch from the npm registry, but there is no log line to prove it.

**Hardening:**
- npm fetch retries 5, with 10–120 s back-off.
- The whole `npm ci` is retried at most 3 times.
- No audit, fund or update-notifier calls.
- Runtime `--ignore-scripts`: no production dependency has an install script or native build.

retry-loop-proof.log shows the loop with an unreachable registry: three attempts, then the build fails (exit 1), as intended.

**The only install script:** esbuild's postinstall (a dev dependency in the build stage; npm 11 lists it under "install-scripts"). The only network dependency is registry.npmjs.org, which every package in package-lock.json resolves from.
