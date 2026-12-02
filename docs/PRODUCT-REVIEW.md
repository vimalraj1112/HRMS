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
3. ~~**The system never sends email.**~~ **Done:** admins can now choose SMTP or Brevo in Settings. Alerts are emailed and employees can reset their own password (see the roadmap).

Fixing these three would move it from "good internal tool" to "credible product".

## What exists today

| Module | What it does | Usefulness | Market comparison |
|---|---|---|---|
| Employees, departments, designations | Directory, profiles, reporting manager, status, bulk import | Essential | **On par** for basics. Missing: custom fields, org chart |
| Attendance | Server-timed clock-in/out, shifts with grace periods, night shifts, overtime and weekly offs; HR records and corrects any day | Essential | **On par** for core needs. Still missing: geo/IP rules, rotating rosters and biometric device sync |
| Timesheets | Weekly timesheet per employee, team view | Useful for project firms | **Basic.** No projects/clients, billable hours or approval workflow |
| Leave | Types, balances, hours or days, manager → HR approval, holidays, monthly accrual, pro-rating, probation, comp-off, carry-forward and encashment | Essential | **On par.** Missing: sandwich rule and comp-off expiry |
| Payroll | Salary structures, monthly runs, loss-of-pay from absences, statutory engine (PF, ESI, PT, TDS), leave encashment, printable and PDF payslips, bank / register / ECR / ESI exports, annual TDS statement | Essential | **On par** for monthly payroll. Still missing: Form 16 PDFs, reimbursements, arrears and full-and-final settlement |
| Recruitment | Jobs, candidates, interviews with recommendations, offers | Useful | **Fair** as a basic tracker. Missing: careers page, résumé parsing, offer letter templates, e-signature |
| Performance | Goals, KPIs, quarterly/half-yearly/annual reviews | Useful | **Basic.** Missing: 360° feedback, self-appraisal cycles, rating calibration, pay-revision link |
| Documents | Upload, verify, download (Aadhaar, PAN, certificates…) | Essential | **On par.** Missing: expiry reminders, generated letters |
| Assets | IT inventory, assignments, "My assets" | Useful | **Ahead of** several SMB tools that lack this |
| Announcements and notifications | Targeted announcements, read tracking, in-app bell, email copies of alerts | Useful | **Closer.** Email done; push and Slack/Teams delivery still missing |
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
   - *Also done:* attendance correction requests. An employee asks to fix a missed or wrong clock-in or clock-out (last 30 days), their manager or HR approves, and the day is recalculated. *Still to do:* an IP allow-list or geofence.
2. **Statutory payroll engine.** ✅ *Done.*
   - PF: 12% of earned basic capped at the ₹15,000 ceiling, with an employer EPF/EPS split and a per-employee opt-out.
   - ESI: 0.75% / 3.25% up to ₹21,000 gross.
   - Professional tax slabs for KA, MH (separate women's slabs), TS, AP, WB and GJ, chosen from the employee's state.
   - TDS under the new regime: projected for the year, 87A rebate with marginal relief, surcharge and cess, spread over the remaining months.
   - Payroll calculates on earned (after loss-of-pay) wages. Payslips store employer contributions and the full working, and salary structures preview it live.
   - *Still to do:* the old regime with investment declarations, income from a previous employer, PF ECR and ESI return files, Form 16, and rates editable in Settings (they are in code today).
3. **Email delivery.** ✅ *Done.*
   - Admins choose Off, SMTP or Brevo under Settings → Email delivery, with a test send and a delivery log. Secrets are encrypted at rest.
   - Every in-app alert (leave, payslip-ready, attendance corrections and so on) can also be emailed.
   - A self-service "Forgot password" flow uses single-use, 30-minute links, with a confirmation email afterwards.
   - Failed emails are retried 3 times, and queued emails survive a restart.
   - *Still to do:* attaching the payslip PDF, per-user email preferences, and calendar invitations for interviews.
4. **Shifts and work schedules.** ✅ *Done.*
   - HR defines shifts (start and end, night shifts, break, grace period, half-day threshold, weekly offs) and assigns people from a date. Assignments are effective-dated, so history is kept.
   - Clock-in marks Late against the person's own shift. Clock-out records Half day and overtime, and night shifts are clocked out the next morning.
   - Payroll and payslips use each person's weekly offs, so six-day weeks are not charged loss of pay.
   - *Still to do:* rotating rosters, shift swap requests and overtime pay rules. (Leave-day counting and timesheets now follow each person's shift too.)
5. **Bulk import.** ✅ *Done.*
   - Support → Import data covers employees (with optional accounts and emailed invites), opening leave balances, attendance (for example, biometric exports) and salary structures.
   - Each import has an Excel template, accepts headings under common alternative names, and understands Indian date formats. Every row is checked in a preview before anything is saved, and each import is logged once in the audit trail.
   - *Still to do:* updating existing employees from a sheet, scheduled or automatic biometric sync, and imports of documents or assets.

### Priority 2: expected by most buyers

6. **Leave policy rules.** ✅ *Done.*
   - Each leave type can be granted upfront or earned monthly, with quotas pro-rated for joiners and balances created automatically for anyone without one.
   - A probation period ("usable after N months") can be set per type.
   - Comp-off is credited automatically for work on holidays and weekly offs, and stays in step with attendance corrections.
   - At year end, unused leave above the carry-forward cap can be encashed. It is paid in the next payroll at basic ÷ 30 per day and shows on the payslip.
   - *Still to do:* the sandwich rule, comp-off expiry within N days, and a choice of encashment formula.
7. **Onboarding and exit workflows.** ✅ *Done.*
   - Editable templates with steps for HR, IT/Admin, the manager, Finance and the employee, each with a due date.
   - Onboarding starts automatically for every new employee.
   - An exit puts the employee on notice, adds a return task for each asset they hold (ticking it checks the asset in), and shows a settlement estimate.
   - "My tasks" and a dashboard card show each person their own steps.
   - *Still to do:* turning the settlement estimate into a final payslip, and generated letters.
8. **Payroll outputs.** ✅ *Mostly done.*
   - Each processed run has an Exports dialog showing who is left out of each file and why.
   - Files: a NEFT bulk bank file (CSV), a payroll register in Excel with totals, the EPFO ECR 2.0 file and the ESIC monthly contribution file.
   - An annual TDS statement per financial year supports Form 16 Part B and the 24Q return.
   - *Still to do:* bank-specific file layouts, Form 16 PDFs, Form 12BA, and salary revisions with arrears.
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
- **Dark mode:** not available.

## Summary

| Area | Rating | Why |
|---|---|---|
| Core HR records | ★★★★☆ | Complete and well-structured |
| Attendance | ★★★★☆ | Clock-in and shifts done; no geo rules or regularisation yet |
| Leave | ★★★★★ | Workflow plus accrual, comp-off and encashment |
| Payroll (India) | ★★★★☆ | Statutory deductions and filing files automated; old regime and Form 16 PDFs not yet |
| Recruitment | ★★★☆☆ | Good tracker; no careers page or letters |
| Performance | ★★★☆☆ | Goals and reviews; no 360° |
| Security and audit | ★★★★☆ | Strong base; add SSO/2FA |
| UX and help | ★★★★☆ | Clean, consistent, role-aware help |
| Integrations and notifications | ★★☆☆☆ | In-app and email (SMTP or Brevo); no Slack, Teams or calendar yet |

**Recommendation:** Priority 1 items 1–3 (self clock-in, statutory payroll, email) are done. All Priority 1 items are done. Next comes Priority 2: leave policy rules (accrual and carry-forward), onboarding and exit workflows, and payroll outputs (bank file, Form 16).
