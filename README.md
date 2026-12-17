# BORN CARE — Attendance Management System

Independent operational attendance and beneficiary management system for **BORN FOUNDATION** (`No. 6/2, Langford Road, 4th Cross, Shanthinagar, Bengaluru, Karnataka 560027`).

This repository (`born-care-attendance`) is maintained separately from the BORN FOUNDATION public website and CMS repository (`born-foundation`).

## Local Development

1. Copy `.env.example` to `.env.local` (keep `NEXT_PUBLIC_CARE_OFFLINE_MODE=true` for local SQLite persistence in `.private/born-care.sqlite`).
2. Install packages: `npm install`
3. Start development server on port `3001`: `npm run dev`
4. Open `http://localhost:3001/login`. Local bootstrap passwords are generated automatically in `.private/care-local-credentials.json` (excluded from Git).

## Verification Commands

- `npm run type-check`
- `npm run lint`
- `npm run test`
- `npm run build`
- `npm run test:e2e` (runs live production server API, RBAC, import/export, and headless browser checks; pass `-- --api-only` in restricted headless containers)

## Documentation

- [System Architecture & Schema](docs/architecture.md)
- [Security, Safeguarding & Permission Matrix](docs/security.md)
- [Deployment, Migration & Backup Procedures](docs/deployment-and-backup.md)
- [Administrator & Staff User Guide](docs/administrator-guide.md)
- [Implementation Status Register](docs/implementation-status.md)
- [Engineering & Safeguarding Rules](AGENTS.md)
