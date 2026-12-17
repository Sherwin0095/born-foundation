# BORN CARE Attendance Workspace Rule

- Verify `git rev-parse --show-toplevel` points to `born-care-attendance` before staging, committing, or pushing attendance changes.
- Never touch or push to the sibling `born-foundation` website repository from attendance workflows.
- Keep `.private/`, `.env.local`, real beneficiary data, and private photos out of Git.
- Apply `.agents/skills/no-ai-slop/SKILL.md` to all copy, labels, and documentation in British English.
- Run `npm run type-check`, `npm run lint`, `npm run test`, and `npm run build` after substantive changes.
