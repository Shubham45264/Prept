# DevSecOps CI/CD Pipeline Guide — Prept

This document describes the end-to-end DevSecOps CI/CD pipeline implemented for **Prept** (Next.js 16 + Prisma + PostgreSQL + Clerk + GetStream + Gemini + Arcjet + Resend).

---

## 1. Pipeline Architecture

```mermaid
flowchart LR
  P["Push to master / main<br/>(or manual dispatch)"] --> CQ["1. Code Quality"]
  P --> SS["2. Secret Scanning (Gitleaks)"]
  P --> DS["3. Dependency Scan (npm audit + Trivy FS)"]
  P --> DK["4. Docker Scan (Build + Trivy Image)"]
  P --> SQ["5. SonarQube Scan + Quality Gate"]
  P --> CT["6. Code Testing (node --test + LCOV)"]

  CQ --> DP["7. Docker Image Build & Push"]
  SS --> DP
  DS --> DP
  DK --> DP
  SQ --> DP
  CT --> DP

  DP --> CD["8. Continuous Deployment + /api/health"]
  CD --> ZAP["9. OWASP ZAP Baseline DAST"]
```

### Project Build & Runtime Specifics
- **Runtime**: Node.js 22 (`"type": "module"`), Next.js `16.1.7`, React `19.2.4`, TypeScript `5.9.3`.
- **Containerization**: Multi-stage [Dockerfile](Dockerfile) using `output: "standalone"` in [next.config.mjs](next.config.mjs) and `npx next build --webpack` (required on Next.js 16.1.7 to avoid Turbopack's `next/font/google` import-map error).
- **Health Check Endpoint**: [app/api/health/route.js](app/api/health/route.js) (`GET /api/health` → `200 OK`), exempted from Arcjet bot blocking in [proxy.js](proxy.js).

---

## 2. CI/CD Execution Flow & Workflows

| Workflow File | Trigger | Purpose |
| --- | --- | --- |
| [.github/workflows/devsecops.yml](.github/workflows/devsecops.yml) | `push` (`master`, `main`), `workflow_dispatch` | Main orchestrator calling all reusable workflows with `concurrency` and least-privilege `GITHUB_TOKEN`. |
| [.github/workflows/code-quality.yml](.github/workflows/code-quality.yml) | `workflow_call` | Runs `npm ci`, ESLint (`npm run lint`), Prettier check (`npm run format:check`), Prisma + Next typegen, and `tsc --noEmit`. |
| [.github/workflows/secret-scanning.yml](.github/workflows/secret-scanning.yml) | `workflow_call` | Full-history Gitleaks scan for committed API keys, tokens, and passwords. |
| [.github/workflows/dependency-scan.yml](.github/workflows/dependency-scan.yml) | `workflow_call` | Runs `npm audit --omit=dev` and Trivy filesystem scan (`library`), uploading JSON reports and failing on `CRITICAL,HIGH`. |
| [.github/workflows/docker-scan.yml](.github/workflows/docker-scan.yml) | `workflow_call` | Builds local Docker image and scans OS + Node libraries via Trivy; fails on `CRITICAL,HIGH` (unfixed ignored by default). |
| [.github/workflows/sonar-scan.yml](.github/workflows/sonar-scan.yml) | `workflow_call` | Generates `coverage/lcov.info`, runs SonarQube scan using [sonar-project.properties](sonar-project.properties), and enforces Quality Gate. |
| [.github/workflows/code-test.yml](.github/workflows/code-test.yml) | `workflow_call` | Runs `tests/*.test.mjs` via `node --test`, producing JUnit XML (`test-results/junit.xml`) and LCOV (`coverage/lcov.info`). |
| [.github/workflows/docker-push.yml](.github/workflows/docker-push.yml) | `workflow_call` | Runs only after all 6 CI jobs pass; builds and pushes `<dockerhub_user>/<image>:<sha>` and `:latest` to Docker Hub. |
| [.github/workflows/cd.yml](.github/workflows/cd.yml) | `workflow_call` | Deploys to target GitHub Environment (`production`/`staging`/`development`) via deploy webhook or SSH Docker host, verifies `/api/health`, and supports rollback. |
| [.github/workflows/dast.yml](.github/workflows/dast.yml) | `workflow_call` | Runs OWASP ZAP Baseline scan against the live deployed URL after `deploy` succeeds and archives the ZAP report artifact. |

---

## 3. Required GitHub Secrets & Variables

Configure these in **GitHub Repository → Settings → Secrets and variables → Actions** (or per GitHub **Environment** such as `production` / `staging`).

### Repository / Environment Secrets
| Secret | Required By | Purpose |
| --- | --- | --- |
| `DOCKERHUB_USERNAME` | `docker-push` | Docker Hub account username |
| `DOCKERHUB_TOKEN` | `docker-push` | Docker Hub Personal Access Token (Read & Write) |
| `SONAR_TOKEN` | `sonar-scan` | SonarQube / SonarCloud authentication token |
| `SONAR_HOST_URL` | `sonar-scan` | SonarQube server URL (e.g. `https://sonarcloud.io` or self-hosted URL) |
| `GITLEAKS_LICENSE` | `secret-scanning` | Optional (required only for GitHub Organization repositories) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `docker-scan`, `docker-push` | Baked into client bundle during `next build` |
| `NEXT_PUBLIC_STREAM_API_KEY` | `docker-scan`, `docker-push` | Baked into client bundle during `next build` |
| `NEXT_PUBLIC_APP_URL` | `docker-scan`, `docker-push` | Public app URL baked into client bundle |
| `NEXT_PUBLIC_CLERK_BILLING_ENABLED` | `docker-scan`, `docker-push` | Optional (`true` / `false`, defaults to `true` in `Dockerfile`) |
| `DEPLOY_WEBHOOK_URL` | `cd` | **Option A:** Platform deploy hook URL (Render, Railway, Coolify, Dokploy, Portainer, etc.) |
| `DEPLOY_WEBHOOK_TOKEN` | `cd` | Optional Bearer token for `DEPLOY_WEBHOOK_URL` |
| `DEPLOY_HOST` | `cd` | **Option B:** Target Docker server IP/hostname for SSH deploy |
| `DEPLOY_USER` | `cd` | **Option B:** SSH username on target Docker server |
| `DEPLOY_SSH_KEY` | `cd` | **Option B:** SSH private key for `DEPLOY_USER` |
| `DEPLOY_PORT` | `cd` | Optional SSH port (defaults to `22`) |
| `DEPLOY_ENV_FILE` | `cd` | Optional runtime `.env` path on target host (defaults to `/opt/prept/.env`) |
| `DAST_TARGET_URL` | `dast` | Optional secret override for OWASP ZAP target URL |

### Repository Variables (`Settings → Secrets and variables → Actions → Variables`)
| Variable | Default | Purpose |
| --- | --- | --- |
| `DOCKERHUB_IMAGE_NAME` | `prept` | Docker Hub repository name (`<DOCKERHUB_USERNAME>/<DOCKERHUB_IMAGE_NAME>`) |
| `DEPENDENCY_SEVERITY_THRESHOLD` | `CRITICAL,HIGH` | Trivy FS severity threshold |
| `NPM_AUDIT_LEVEL` | `high` | `npm audit --audit-level` threshold |
| `DOCKER_SEVERITY_THRESHOLD` | `CRITICAL,HIGH` | Trivy container image severity threshold |
| `DEPLOY_URL` | *(required for CD)* | Public HTTPS URL of the deployed app (used for `/api/health` check and default DAST target) |
| `DAST_TARGET_URL` | *(falls back to `DEPLOY_URL`)* | Optional variable override for OWASP ZAP target URL |

> **Runtime Application Secrets on the Deployment Target**: Ensure your deployment server's runtime `.env` (e.g., `/opt/prept/.env` for SSH Docker or platform environment settings) contains `CLERK_SECRET_KEY`, `DATABASE_URL` (with `sslmode=verify-full`), `DIRECT_URL`, `ARCJET_KEY`, `STREAM_SECRET_KEY`, `GEMINI_API_KEY`, `RESEND_API_KEY`, `ADMIN_PAYOUT_PASSWORD`, and all `NEXT_PUBLIC_*` keys.

---

## 4. Tool Configuration Guides

### A. Docker Hub
1. Log in to Docker Hub → **Account Settings → Security → New Access Token** with **Read & Write** permissions.
2. Add `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` to GitHub Secrets.
3. Optionally set `DOCKERHUB_IMAGE_NAME` in GitHub Variables (defaults to `prept`).

### B. SonarQube / SonarCloud
1. Create a project in SonarQube/SonarCloud with key `prept` (matching [sonar-project.properties](sonar-project.properties)).
2. Generate a project or user token (`SONAR_TOKEN`) and note the server URL (`SONAR_HOST_URL`).
3. Add both as GitHub Secrets.
4. Ensure **Automatic Analysis** is disabled if using SonarCloud so CI-based analysis (`sonarqube-scan-action`) runs without conflict.

### C. Trivy, Gitleaks, and OWASP ZAP
- **Trivy**: Configured via [dependency-scan.yml](.github/workflows/dependency-scan.yml) and [docker-scan.yml](.github/workflows/docker-scan.yml). Adjust `DEPENDENCY_SEVERITY_THRESHOLD` or `DOCKER_SEVERITY_THRESHOLD` variables (`LOW,MEDIUM,HIGH,CRITICAL`) without editing YAML.
- **Gitleaks**: Runs on full git history (`fetch-depth: 0`). For personal GitHub repos no license is required; for organization repos add `GITLEAKS_LICENSE`.
- **OWASP ZAP**: Runs baseline passive scan against `DAST_TARGET_URL` (or `DEPLOY_URL`). Set `fail_on_alerts: true` in [devsecops.yml](.github/workflows/devsecops.yml) once baseline headers/rules are tuned.

### D. Deployment & Rollback
Because this repository has no pre-existing cloud provider configuration, [cd.yml](.github/workflows/cd.yml) supports two cloud-agnostic container deployment modes:
1. **Webhook Deploy (PaaS / Container Manager)**: Set `DEPLOY_WEBHOOK_URL` (and optional `DEPLOY_WEBHOOK_TOKEN`) + `DEPLOY_URL`.
2. **SSH Docker Host**: Set `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY` (and optional `DEPLOY_PORT`, `DEPLOY_ENV_FILE`) + `DEPLOY_URL`. On the host, place your production `.env` at `/opt/prept/.env` (or `DEPLOY_ENV_FILE`) and run `npx prisma db push` during schema updates.
   - **Automatic Rollback**: `cd.yml` records the previous running image (`PREV_IMAGE`) before replacing the `prept` container; if container startup or `/api/health` verification fails, it automatically rolls back to `PREV_IMAGE`.
   - **Manual Rollback**: Re-run a previous green workflow on GitHub Actions or run `docker pull <DOCKERHUB_USERNAME>/prept:<previous-sha>` and restart the container.

---

## 5. Executing, Debugging & Troubleshooting

- **Triggering**: Push to `main` or `master`, or trigger manually via **Actions → DevSecOps CI/CD Pipeline → Run workflow**.
- **Artifacts**: Inspect downloadable reports on each workflow run (`dependency-vulnerability-reports`, `trivy-docker-scan-report`, `test-and-coverage-reports`, `zap-dast-report`, `gitleaks-secret-report`).

### Common Errors & Fixes
| Issue | Cause | Resolution |
| --- | --- | --- |
| `code-quality` fails on `components/animate-ui/` | Pre-existing React 19 ESLint rules (`set-state-in-effect` / `static-components`) and Prettier formatting in vendor UI files | Run `npm run format` and resolve or scope ESLint rules in `eslint.config.mjs` if vendor files shouldn't be modified |
| `docker-scan` / `docker-push` fails during `next build` | Missing `NEXT_PUBLIC_*` build arguments | Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_STREAM_API_KEY`, and `NEXT_PUBLIC_APP_URL` in GitHub Secrets |
| `cd` fails with `No deployment target configured` | Neither `DEPLOY_WEBHOOK_URL` nor SSH secrets (`DEPLOY_HOST`/`DEPLOY_USER`/`DEPLOY_SSH_KEY`) are set | Configure one deployment target plus `DEPLOY_URL` in GitHub Environment Secrets/Variables |
| `dast` fails with connection refused / timeout | Deployed app is not publicly reachable over HTTPS or `DEPLOY_URL` is missing | Verify `DEPLOY_URL` is accessible from GitHub-hosted runners and `/api/health` returns `200` |
| `sonar-scan` Quality Gate times out | SonarQube webhook or project key mismatch | Verify `sonar.projectKey` in [sonar-project.properties](sonar-project.properties) matches your SonarQube project |
