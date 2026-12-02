# SuperLink HRMS — Product review against the market

*Reviewed: 2 December 2026, at commit `2813088` on `main`.*

## Verdict

SuperLink HRMS is a **solid, well-built core HR system**. It is not yet on a par with commercial products for the Indian SMB market, such as Keka, greytHR, Zoho People and Darwinbox.

The foundations are better than most in-house HRMS projects:

- **Breadth:** 22 server modules covering the employee lifecycle from hiring to payslip.
- **Access and auditing:** proper role-based access for 7 roles, plus an audit log.
- **Approvals and security:** two-stage leave approval, refresh-token security, rate limiting and automated tests.

Three gaps keep it from being "market-ready":

1. ~~**Attendance relies on typed-in times.**~~ Employees could mark today themselves, but they typed their own check-in time, so it worked on trust. **Done:** server-timed self clock-in/out shipped after this review (see the roadmap).
2. ~~**Payroll does not calculate statutory deductions.**~~ **Done:** a statutory engine now calculates PF, ESI, professional tax and TDS (new regime) by rule (see the roadmap).
3. **The system never sends email.** SMTP settings exist in `server/src/config/env.ts`, but nothing uses them. So there are no emailed payslips, approval alerts or password reset.

Fixing these three would move it from "good internal tool" to "credible product".

## What exists today

| Module | What it does | Usefulness | Market comparison |
|---|---|---|---|
| Employees, departments, designations | Directory, profiles, reporting manager, status | Essential | **On par** for basics. Missing: custom fields, org chart, bulk import |
| Attendance | Server-timed employee clock-in/out with automatic Late and Half day; HR records and corrects any day | Essential | **Closer.** Clock-in now done. Still missing: shifts, geo/IP rules, regularisation requests and biometric device sync |
| Timesheets | Weekly timesheet per employee, team view | Useful for project firms | **Basic.** No projects/clients, billable hours or approval workflow |
| Leave | Types, balances, hours or days, manager → HR approval, holidays | Essential | **Mostly on par.** Missing: accrual and carry-forward rules, comp-off, sandwich rule, leave encashment |
| Payroll | Salary structures, monthly runs, loss-of-pay from absences, statutory engine (PF, ESI, PT, TDS), printable and PDF payslips | Essential | **Closer.** Deductions are now calculated by rule. Still missing: bank transfer file, Form 16, PF ECR and ESI returns, reimbursements, arrears and full-and-final settlement |
| Recruitment | Jobs, candidates, interviews with recommendations, offers | Useful | **Fair** as a basic tracker. Missing: careers page, résumé parsing, offer letter templates, e-signature |
| Performance | Goals, KPIs, quarterly/half-yearly/annual reviews | Useful | **Basic.** Missing: 360° feedback, self-appraisal cycles, rating calibration, pay-revision link |
| Documents | Upload, verify, download (Aadhaar, PAN, certificates…) | Essential | **On par.** Missing: expiry reminders, generated letters |
| Assets | IT inventory, assignments, "My assets" | Useful | **Ahead of** several SMB tools that lack this |
| Announcements and notifications | Targeted announcements, read tracking, in-app bell | Useful | **Behind** without email, push or Slack/Teams delivery |
| Reports | Overview, headcount, attendance, leave, payroll; CSV export | Essential | **Fair.** No custom report builder, scheduled reports or Excel export (although `exceljs` is already a dependency) |
| Users, roles, audit, settings | 7 fixed roles, audit trail, branding/settings | Essential | **Good** audit trail. Roles are fixed; the market offers custom roles |
| Help Center | Role-aware FAQs and workflow guides, Ctrl+K search | Nice to have | **Ahead of** most in-house tools |

## Enhancement roadmap

The roadmap is ordered by business value per unit of effort.

### Priority 1: needed to compete

1. **Employee self clock-in/out.** ✅ *Done.*
   - Clock in/out buttons on the dashboard and My attendance, using server time in the office time zone.
   - Automatic Late (after the office start time plus a grace period) and Half day (short days).
   - Work-from location, the IP address is stored, and a reminder appears for a missed clock-out.
   - Configured with `ATTENDANCE_TIMEZONE`, `OFFICE_START_TIME`, `LATE_GRACE_MINUTES` and `HALF_DAY_MINUTES`.
   - *Still to do:* IP allow-list or geofence, and a "regularise" request so employees can fix a missed punch themselves.
2. **Statutory payroll engine.** ✅ *Done.*
   - PF: 12% of earned basic capped at the ₹15,000 ceiling, with an employer EPF/EPS split and a per-employee opt-out.
   - ESI: 0.75% / 3.25% up to ₹21,000 gross.
   - Professional tax slabs for KA, MH (separate women's slabs), TS, AP, WB and GJ, chosen from the employee's state.
   - TDS under the new regime: projected for the year, 87A rebate with marginal relief, surcharge and cess, spread over the remaining months.
   - Payroll calculates on earned (after loss-of-pay) wages. Payslips store employer contributions and the full working, and salary structures preview it live.
   - *Still to do:* the old regime with investment declarations, income from a previous employer, PF ECR and ESI return files, Form 16, and rates editable in Settings (they are in code today).
3. **Email delivery:** wire up the existing SMTP config with a job queue. Redis (`ioredis`) is already a dependency. Use it for:
   - leave and approval alerts
   - payslip-ready notices with the PDF attached
   - interview invitations
   - a **self-service "Forgot password"** flow (today only an admin can reset passwords)
4. **Shifts and work schedules:** shift timings, grace period, automatic "Late" and "Half day" from clock times, weekly-off patterns per team.
5. **Bulk import:** Excel/CSV import for employees, opening leave balances and attendance (biometric exports). Onboarding a real company without this means typing every record by hand.

### Priority 2: expected by most buyers

6. **Leave policy rules:** monthly accrual, carry-forward caps, encashment, comp-off for holiday work, probation restrictions.
7. **Onboarding and exit workflows:** checklists covering documents, assets to issue, accounts and induction, plus exit with clearance, asset return and full-and-final settlement.
8. **Payroll outputs:** bank transfer file (NEFT bulk format), payroll register in Excel, PF ECR file, Form 16 / Form 12BA, salary revision with arrears.
9. **Reimbursements and expenses:** claims with receipts, approval, and payout through payroll.
10. **Letter generation:** offer, appointment, experience and relieving letters from templates with merge fields, downloadable as PDF.
11. **Org chart:** a visual hierarchy built from reporting managers.
12. **Mobile experience:** a responsive or installable web app (PWA) for clock-in, leave and payslips. Most employees only touch an HRMS from their phone.

### Priority 3: differentiators

13. **Custom roles and permissions** in place of the 7 fixed roles.
14. **SSO** (Google Workspace / Microsoft 365) and **two-factor authentication** for admin roles.
15. **Integrations:** Slack/Teams notifications and approvals, Google/Outlook calendar for leave and interviews, biometric device sync.
16. **Employee engagement:** pulse surveys, kudos, birthdays and work anniversaries. The employee model would need date of birth exposed to the list API.
17. **People analytics:** attrition rate, absenteeism trend, cost per hire, salary bands by department.
18. **Self-service profile changes** with HR approval (bank details, address, emergency contact).

## Smaller fixes noticed during review

- **Unfinished page:** `/leaves` still renders a placeholder page (`client/src/App.tsx:471`).
- **Excel export:** reports export only CSV/JSON. `exceljs` is installed and could provide `.xlsx`.
- **Attendance source labels:** these show as raw codes (`MANUAL`, `SYSTEM`) rather than readable labels.
- **Password reset:** the login page says "contact HR Admin" because there is no email reset.
- **Dark mode:** not available.

## Summary

| Area | Rating | Why |
|---|---|---|
| Core HR records | ★★★★☆ | Complete and well-structured |
| Attendance | ★★★☆☆ | Clock-in done; no shifts or geo rules yet |
| Leave | ★★★★☆ | Good workflow; needs policy rules |
| Payroll (India) | ★★★☆☆ | Statutory deductions automated; filings and old regime not yet |
| Recruitment | ★★★☆☆ | Good tracker; no careers page or letters |
| Performance | ★★★☆☆ | Goals and reviews; no 360° |
| Security and audit | ★★★★☆ | Strong base; add SSO/2FA |
| UX and help | ★★★★☆ | Clean, consistent, role-aware help |
| Integrations and notifications | ★☆☆☆☆ | In-app only |

**Recommendation:** with self clock-in and statutory payroll done, build email delivery (Priority 1, item 3) next. They are the features a buyer checks first in a demo, and the data model already supports most of the work.
