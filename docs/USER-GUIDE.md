# SuperLink HRMS: User guide

This guide explains how to use SuperLink HRMS at **[http://72.61.236.52:2100](http://72.61.236.52:2100)**. Every "Open" link goes to that page in the app. Sign in first, or the app will send you to the sign-in page.

---

## Contents

- [Before you start](#before-you-start)
- [Signing in and your account](#signing-in-and-your-account)
  - [Sign in](#sign-in)
  - [Forgot or change your password](#forgot-or-change-your-password)
  - [Register a new company](#register-a-new-company)
  - [Accept an invitation](#accept-an-invitation)
- [Finding your way around](#finding-your-way-around)
  - [Roles and what each one sees](#roles-and-what-each-one-sees)
  - [Dashboard (Overview)](#dashboard-overview)
  - [Search, notifications and the account menu](#search-notifications-and-the-account-menu)
- [My profile](#my-profile)
- [Attendance and timesheets](#attendance-and-timesheets)
  - [Clock in and out](#clock-in-and-out)
  - [Request an attendance correction](#request-an-attendance-correction)
  - [My timesheet](#my-timesheet)
  - [Project timesheet](#project-timesheet)
  - [Team and all attendance](#team-and-all-attendance)
  - [Approve corrections](#approve-corrections)
  - [All timesheets](#all-timesheets)
  - [Shifts](#shifts)
- [Leave and holidays](#leave-and-holidays)
  - [Apply for leave](#apply-for-leave)
  - [Approve leave requests](#approve-leave-requests)
  - [Leave balances and year-end rollover](#leave-balances-and-year-end-rollover)
  - [Leave types](#leave-types)
  - [Holidays](#holidays)
- [Payroll](#payroll)
  - [My payslips](#my-payslips)
  - [Salary structures](#salary-structures)
  - [Payroll runs](#payroll-runs)
  - [Payroll exports](#payroll-exports)
- [Employees](#employees)
  - [Employee directory](#employee-directory)
  - [Add an employee](#add-an-employee)
  - [Org chart](#org-chart)
  - [Departments and designations](#departments-and-designations)
  - [Projects](#projects)
- [Recruitment](#recruitment)
- [Performance](#performance)
- [Onboarding and exit checklists](#onboarding-and-exit-checklists)
- [Documents](#documents)
- [Assets](#assets)
- [Announcements](#announcements)
- [Administration](#administration)
  - [Reports](#reports)
  - [Import data](#import-data)
  - [Users and roles](#users-and-roles)
  - [Invitations](#invitations)
  - [Audit logs](#audit-logs)
  - [Company profile](#company-profile)
  - [Settings and email delivery](#settings-and-email-delivery)
  - [Help center](#help-center)
- [Platform console](#platform-console)
- [Common workflows](#common-workflows)
- [Page index](#page-index)

---

## Before you start

1. Open **[http://72.61.236.52:2100](http://72.61.236.52:2100)** in your browser.
2. Sign in with the email and password your administrator gave you. If you received an invitation email, follow its link to set your password first (see [Accept an invitation](#accept-an-invitation)).
3. If you were given a one-time password, the app asks you to choose your own before you continue.

> The site uses plain `http`, not `https`. Don't reuse a password you use anywhere else.

[↑ Back to contents](#contents)

---

## Signing in and your account

### Sign in

**Open:** [http://72.61.236.52:2100/login](http://72.61.236.52:2100/login)

Enter your work email and password. After several wrong attempts in a row, the account is locked for about 15 minutes. The sign-in page never says whether the email or the password was wrong.

If an administrator created your account or reset your password, you get a one-time password. You must choose your own password before you can use anything else.

### Forgot or change your password

- **Forgot password:** [http://72.61.236.52:2100/forgot-password](http://72.61.236.52:2100/forgot-password). Enter your email and open the link you receive. It works once and expires after 30 minutes. If email delivery is not set up, ask an HR Admin or Super Admin to reset your password from [Users and roles](#users-and-roles).
- **Change password:** [http://72.61.236.52:2100/change-password](http://72.61.236.52:2100/change-password). You can also reach it from the account menu (your initials, top right). Changing your password signs you out of every session, including the current one.

### Register a new company

**Open:** [http://72.61.236.52:2100/register](http://72.61.236.52:2100/register)

1. Fill in **Company details**: the name your employees will see and that is printed on payslips.
2. Create **Your administrator account**. You become the company's Super Admin.
3. Confirm your email from the link sent to you. The link opens `/register/verify`.
4. A platform administrator approves the company in the [Platform console](#platform-console). After that, you can sign in.

### Accept an invitation

If someone invited you, open the link in your invitation. It goes to `http://72.61.236.52:2100/accept-invite?...`. Choose a password to activate your account. Invitations are sent from [Invitations](#invitations).

[↑ Back to contents](#contents)

---

## Finding your way around

### Roles and what each one sees

The menu is built from your role. The server checks permissions on every request, so typing a URL never shows data your role is not allowed to see. If you try, you get the **Forbidden** page.

| Role | Main areas |
|---|---|
| **Employee** | Self-service: attendance, timesheets, leave, payslips, profile, goals, documents, assets, announcements, help |
| **Manager** | Everything an employee has, plus their team: team attendance, corrections, leave approvals, reviews, org chart, projects, shifts |
| **HR Manager** | Organisation-wide HR: all attendance, leave balances and types, departments, designations, reports, users |
| **HR Admin** | Everything an HR Manager has, plus Settings, Company profile, Offers, Import data and adding employees |
| **Finance** | Payroll runs, salary structures, timesheets, projects, inventory, reports, import data |
| **Recruiter** | Jobs, candidates, interviews, offers, adding employees, import data |
| **Super Admin** | Everything in the company, including Audit logs |

The full page-by-role list is in the [Page index](#page-index).

### Dashboard (Overview)

**Open:** [http://72.61.236.52:2100/dashboard](http://72.61.236.52:2100/dashboard)

The dashboard depends on your role:

- **Employees** see their own attendance, a **Clock in / Clock out** button, leave, documents and their latest payslip.
- **Managers and HR** also see team and organisation figures, plus a **Needs attention** list: leave waiting for approval, and documents waiting for verification or expiring soon.
- **Finance and Recruiters** see payroll and recruitment summaries, where their role allows it.

### Search, notifications and the account menu

- **Search:** press **Ctrl + K** (or **⌘ + K** on Mac), or click the search box at the top. Type part of a page name, for example `pay` or `leave`, and press Enter. Search also finds Help center questions.
- **Notifications (bell icon):** leave decisions, attendance corrections, document verification, payslips ready, and, for managers, leave applications from the team.
- **Account menu (your initials, top right):** Change password, Sign out, and Sign out of all devices.
- **Sidebar groups** collapse when you click their heading. The browser remembers your choice.

[↑ Back to contents](#contents)

---

## My profile

**Open:** [http://72.61.236.52:2100/profile](http://72.61.236.52:2100/profile)

You can edit your own contact details: phone, address, city, state, postal code, emergency contacts and profile photo.

HR maintains your employment details: department, designation, manager, salary, statutory IDs and bank details. Ask HR to change any of these.

[↑ Back to contents](#contents)

---

## Attendance and timesheets

### Clock in and out

**Open:** [http://72.61.236.52:2100/attendance/my](http://72.61.236.52:2100/attendance/my)

1. Press **Clock in** when you start work. You can also choose where you are working from: Office, Home or Client site.
2. Press **Clock out** when you finish. The app works out your hours worked.

**Rules:**

- The time comes from the server, not your device.
- Your **shift** sets the rules:
  - Clocking in after the shift start plus the grace period marks the day **Late**.
  - Clocking out before the half-day threshold marks it **Half day**. The app asks you to confirm first.
  - Time past your shift hours counts as **overtime**.
- On a night shift, for example 22:00 to 07:00, clock in in the evening and clock out the next morning.
- You can clock in once per day. The clock is turned off when you are on approved leave or HR has already recorded the day.
- The clock card shows your shift and weekly offs.

### Request an attendance correction

On [My attendance](http://72.61.236.52:2100/attendance/my), choose **Request correction**, or **Fix** on a specific day.

1. Enter the correct check-in time, check-out time, or both.
2. Explain what happened.

You can correct the last 30 days. Your manager approves the request, and HR can too. You can cancel a request while it is still waiting.

### My timesheet

**Open:** [http://72.61.236.52:2100/timesheets/my](http://72.61.236.52:2100/timesheets/my)

Your weekly timesheet runs Monday to Sunday and is built from your attendance, so there is nothing to fill in.

- Approved leave and holidays are added automatically.
- Days with no attendance show as unmarked.
- Work on a weekly off counts as overtime.

### Project timesheet

**Open:** [http://72.61.236.52:2100/timesheets/projects](http://72.61.236.52:2100/timesheets/projects)

1. Add a line for each project you worked on.
2. Choose **Billable**, **Non-billable** or **Exceptional**. Exceptional time needs a reason.
3. Enter hours under each day. Both `7.5` and `7:30` work.
4. Press **Save draft** as you go, then **Submit for approval** at the end of the week.

Each project's lines go to that project's manager. Submitted lines are locked. If a manager rejects a line, fix it and submit it again. Only projects you are a member of are listed. Ask HR to add you to a project.

**Approving project time (project managers and HR):** open the **Approvals** tab at [http://72.61.236.52:2100/timesheets/projects?tab=approvals](http://72.61.236.52:2100/timesheets/projects?tab=approvals). You can approve or reject entries one at a time or several at once. A rejection needs a reason.

### Team and all attendance

- **Team attendance** (Managers, HR): [http://72.61.236.52:2100/attendance/team](http://72.61.236.52:2100/attendance/team). Shows your direct reports.
- **All attendance** (HR): [http://72.61.236.52:2100/attendance](http://72.61.236.52:2100/attendance). Shows every employee. You can filter by employee, date range and status, and correct any day directly.

### Approve corrections

**Open:** [http://72.61.236.52:2100/attendance/requests](http://72.61.236.52:2100/attendance/requests) (Managers, HR)

Approve or decline correction requests. When you approve one, Late, Half day, overtime and comp-off for that day are worked out again from the employee's shift.

### All timesheets

**Open:** [http://72.61.236.52:2100/timesheets](http://72.61.236.52:2100/timesheets) (Managers, HR, Finance)

View and print weekly timesheets for the people you are responsible for.

### Shifts

**Open:** [http://72.61.236.52:2100/shifts](http://72.61.236.52:2100/shifts) (Managers, HR)

1. Choose **New shift**. Set the start time, end time, break, grace period, half-day threshold and weekly offs. If the end time is earlier than the start time, it becomes a night shift.
2. In the **Roster**, tick the people to move, choose the shift and pick the date it starts.
3. Use **Make default** to choose the shift for everyone without an assignment.

A shift that has been used cannot be deleted. You can only deactivate it.

[↑ Back to contents](#contents)

---

## Leave and holidays

### Apply for leave

**Open:** [http://72.61.236.52:2100/leaves/my](http://72.61.236.52:2100/leaves/my)

1. Choose **Apply for leave**.
2. Pick the leave type, start date and end date, and add a reason.
3. Submit. Your manager is notified.

**Rules:**

- The leave must start in the future and stay within one calendar year.
- It must meet the leave type's minimum notice.
- It must not overlap another request.
- Weekends and holidays are not counted as leave days.
- The requested days are reserved as **pending** in your balance until the request is decided.

You can cancel a request from the same page.

**Your balance:** Available = earned + carried forward − used − pending.

**Comp-off:** working on a holiday or a weekly off adds compensatory off automatically.

### Approve leave requests

**Open:** [http://72.61.236.52:2100/leaves/requests](http://72.61.236.52:2100/leaves/requests) (Managers, HR)

Approval has two stages: first the reporting manager, then HR. HR can override the manager stage. Nobody can approve their own request. When HR gives final approval, the days move to **used** and attendance is marked **On leave**.

### Leave balances and year-end rollover

**Open:** [http://72.61.236.52:2100/leaves/balances](http://72.61.236.52:2100/leaves/balances) (HR)

- Grant or correct an individual employee's balance.
- Run the **year-end rollover**. It carries forward unused days up to each leave type's limit and sends encashable days to the next payroll run. Running it twice is safe; nothing is carried or paid twice.

### Leave types

**Open:** [http://72.61.236.52:2100/leaves/types](http://72.61.236.52:2100/leaves/types) (HR)

For each leave type, set the yearly quota, minimum notice, carry-forward limit, encashment limit and whether the leave is earned monthly.

### Holidays

**Open:** [http://72.61.236.52:2100/holidays](http://72.61.236.52:2100/holidays) (everyone; HR edits)

Shows this year's and next year's company holidays. Active holidays are left out of leave and payroll working-day counts.

[↑ Back to contents](#contents)

---

## Payroll

### My payslips

**Open:** [http://72.61.236.52:2100/payroll/payslips](http://72.61.236.52:2100/payroll/payslips)

Find the month and choose **Print** or **Download PDF**. On any payslip, expand **How deductions were calculated** to see the PF, ESI, professional tax and TDS figures. You only ever see your own payslips.

### Salary structures

**Open:** [http://72.61.236.52:2100/payroll/salary](http://72.61.236.52:2100/payroll/salary) (Super Admin, Finance, HR Admin read-only)

- Gross = basic + HRA + transport + medical + other allowance.
- Net = gross − PF − ESI − professional tax − TDS − other deductions.
- Deductions are **calculated by rule** by default, and the form previews them as you type. Switch to **Enter manually** only for special cases.
- Adding a new revision closes the previous one automatically.

### Payroll runs

**Open:** [http://72.61.236.52:2100/payroll](http://72.61.236.52:2100/payroll) (Super Admin, Finance)

1. Check that every employee has an active salary structure.
2. Check that attendance for the month is complete.
3. **Process** the month. Only a month that has ended can be processed.
4. Review the payslips. You can process a **Draft** run again to regenerate them.
5. **Lock** the run. Locking freezes the run and its payslips, and **cannot be undone**.

### Payroll exports

On [Payroll runs](http://72.61.236.52:2100/payroll), choose **Exports** on a processed month. The available files are:

- Bank transfer file (CSV for NEFT bulk upload)
- Payroll register (Excel)
- PF ECR (EPFO ECR 2.0 text file)
- ESI contribution file

For each file, the dialog lists anyone left out and the reason. **Annual TDS statement** gives the working for Form 16 Part B and the 24Q return.

[↑ Back to contents](#contents)

---

## Employees

### Employee directory

**Open:** [http://72.61.236.52:2100/employees](http://72.61.236.52:2100/employees) (Managers, HR)

Search and filter employees. Click an employee to open their record at `/employees/<id>`. To offboard someone, change their status to **Resigned** or **Terminated**. This also turns off their sign-in.

### Add an employee

**Open:** [http://72.61.236.52:2100/employees/new](http://72.61.236.52:2100/employees/new) (Super Admin, HR Admin, Recruiter)

1. Make sure the department and designation already exist.
2. Fill in personal, employment and statutory details. If you leave the employee code blank, one is generated.
3. Create the person's sign-in from [Users and roles](#users-and-roles), or send an [invitation](#invitations).

Adding an employee starts their [onboarding checklist](#onboarding-and-exit-checklists) automatically.

### Org chart

**Open:** [http://72.61.236.52:2100/org-chart](http://72.61.236.52:2100/org-chart) (Managers, HR)

Shows reporting lines across the company.

### Departments and designations

- **Departments:** [http://72.61.236.52:2100/departments](http://72.61.236.52:2100/departments) (HR)
- **Designations:** [http://72.61.236.52:2100/designations](http://72.61.236.52:2100/designations) (HR)

### Projects

**Open:** [http://72.61.236.52:2100/projects](http://72.61.236.52:2100/projects) (Managers, HR, Finance)

Each project has a unique code, a department, a project manager (who approves time logged to it) and a default billing type. Use the **members** button to add the people who log time. A project with logged time cannot be deleted; put it on hold or archive it instead.

[↑ Back to contents](#contents)

---

## Recruitment

Recruitment is open to Super Admin, HR Admin, HR Manager and Recruiter. Offers are not available to HR Manager.

| Step | Page | What you do |
|---|---|---|
| 1 | [Jobs](http://72.61.236.52:2100/recruitment/jobs) | Create the opening as **Draft**, then **Open** it. Later, put it **On hold** or **Close** it. |
| 2 | [Candidates](http://72.61.236.52:2100/recruitment/candidates) | Add applicants with their resume. Move them through Applied → Screening → Interview → Selected → Offered → Hired (or Rejected / Withdrawn). |
| 3 | [Interviews](http://72.61.236.52:2100/recruitment/interviews) | Schedule an interview (future dates only). Record feedback: Strong hire, Hire, No hire or Strong no hire. |
| 4 | [Offers](http://72.61.236.52:2100/recruitment/offers) | Draft the offer, extend it, and record the candidate's response. |
| 5 | [Add employee](http://72.61.236.52:2100/employees/new) | Create the employee record and link it to the candidate. |

Each item can only move to the next valid status, and a rejection needs a reason.

[↑ Back to contents](#contents)

---

## Performance

- **Goals** (everyone): [http://72.61.236.52:2100/performance/goals](http://72.61.236.52:2100/performance/goals). Add a goal (KPI, Development or Project) and split it into weighted KPIs. The weights for one goal can total at most 100. Update progress as you go.
- **Reviews**: [http://72.61.236.52:2100/performance/reviews](http://72.61.236.52:2100/performance/reviews). A manager or HR creates a quarterly, half-yearly or annual review, adds a rating and submits it. The employee then **acknowledges** it, and the review is locked.

[↑ Back to contents](#contents)

---

## Onboarding and exit checklists

**Open:** [http://72.61.236.52:2100/checklists](http://72.61.236.52:2100/checklists) (Managers, HR, Finance)

- **Onboarding** starts automatically when a new employee is added.
- **Exit:** choose **Start exit** and enter the last working day. The checklist includes a **Return …** step for every asset the person holds.
- Each step belongs to HR, IT / Admin, the manager, Finance or the employee. **My tasks** lists the steps waiting for you.
- Exit checklists show a settlement estimate. HR edits the standard steps under **Templates**.
- Open a single checklist to see all its steps (`/checklists/<id>`).

[↑ Back to contents](#contents)

---

## Documents

**Open:** [http://72.61.236.52:2100/documents](http://72.61.236.52:2100/documents)

1. Choose **Upload document**.
2. Pick the type, add a title and attach the file. Accepted formats are PDF, JPG and PNG, up to 10 MB by default.
3. Add an expiry date for documents such as passports.

HR uses the **Verification** and **Expiring** filters to find documents to verify. You are notified when your document is verified.

[↑ Back to contents](#contents)

---

## Assets

- **My assets** (everyone): [http://72.61.236.52:2100/inventory/my](http://72.61.236.52:2100/inventory/my). Shows the equipment issued to you and its hand-over history.
- **Inventory** (Super Admin, HR Admin, HR Manager, Finance): [http://72.61.236.52:2100/inventory](http://72.61.236.52:2100/inventory). Add items, **Assign** them to employees and record their **Return**. Statuses are Available, Assigned, In repair, Retired and Lost.

[↑ Back to contents](#contents)

---

## Announcements

**Open:** [http://72.61.236.52:2100/announcements](http://72.61.236.52:2100/announcements)

An announcement can target everyone, a role, a department, a designation or one employee. You only see the ones meant for you. Unread announcements show a badge in the menu. HR roles create and pin announcements.

[↑ Back to contents](#contents)

---

## Administration

### Reports

**Open:** [http://72.61.236.52:2100/reports](http://72.61.236.52:2100/reports) (Super Admin, HR Admin, HR Manager, Finance)

| Report | Who |
|---|---|
| Overview by department | HR |
| Headcount by status | HR |
| Attendance by day | HR |
| Leave by type | HR |
| Payroll by payslip | Finance |
| Project hours (billable / non-billable) | HR or Finance |

Each report covers the last 30 days by default; change **From** and **To** to adjust. Every report can be exported to CSV.

### Import data

**Open:** [http://72.61.236.52:2100/imports](http://72.61.236.52:2100/imports) (Super Admin, HR Admin, Finance, Recruiter)

1. Choose what to import: employees, leave balances, attendance or salary structures. Salary structures are for Finance only.
2. Download the Excel template, or use your own sheet. Column headings are matched by name.
3. Upload the `.xlsx` or `.csv` file. Every row is checked and marked **Add**, **Update**, **Skip** or **Error**. Nothing is saved yet.
4. Fix the errors and upload again, or import the ready rows now.

### Users and roles

**Open:** [http://72.61.236.52:2100/users](http://72.61.236.52:2100/users) (HR)

Change a user's role, suspend or reactivate them, or issue a one-time password. You cannot change your own role, and the last active Super Admin cannot be demoted.

### Invitations

**Open:** [http://72.61.236.52:2100/invitations](http://72.61.236.52:2100/invitations)

Invite someone by email, or copy the invitation link to share it yourself. Filter by **Pending**, **Accepted** or **Revoked**, and revoke an invitation that should no longer be used. Admins can invite people to any role; other roles can invite employees only.

### Audit logs

**Open:** [http://72.61.236.52:2100/audit-logs](http://72.61.236.52:2100/audit-logs) (Super Admin)

Records sign-ins, password changes, user and employee changes, leave decisions, payroll runs, downloads, settings changes, report exports and recruitment changes. Each entry shows the user, IP address and time. Filter by action, entity, user or date range.

### Company profile

**Open:** [http://72.61.236.52:2100/company](http://72.61.236.52:2100/company) (company admins)

Set the company name and contact details, and upload the logo shown in the header and on payslips.

### Settings and email delivery

**Open:** [http://72.61.236.52:2100/settings](http://72.61.236.52:2100/settings) (Super Admin, HR Admin)

- **Organisation:** company-wide defaults such as currency, working days and weekend days.
- **Email delivery:** choose **SMTP server** or **Brevo** and enter the details. Save, then use **Send test** to check delivery. **Recent emails** shows what was sent; failed emails are retried up to 3 times.

### Help center

**Open:** [http://72.61.236.52:2100/help](http://72.61.236.52:2100/help)

Questions, answers and step-by-step workflows, filtered to your role.

[↑ Back to contents](#contents)

---

## Platform console

For **platform administrators** only, not company users. The first platform admin account comes from `BOOTSTRAP_PLATFORM_ADMIN_EMAIL` and `BOOTSTRAP_PLATFORM_ADMIN_PASSWORD` in the server environment.

- **Overview:** [http://72.61.236.52:2100/platform](http://72.61.236.52:2100/platform). Lists the companies on the platform and the ones waiting for approval.
- **Companies:** [http://72.61.236.52:2100/platform/companies](http://72.61.236.52:2100/platform/companies). **Approve**, **Reject**, **Suspend** or **Reactivate** a company. Rejecting or suspending needs a reason. Filter by Awaiting approval, Awaiting email, Active, Suspended or Rejected.
- **Email sender:** [http://72.61.236.52:2100/platform/email](http://72.61.236.52:2100/platform/email). Sets up the email account used for platform emails, such as registration confirmations.

[↑ Back to contents](#contents)

---

## Common workflows

### Leave request to approval

1. **Employee** applies on [My leave](http://72.61.236.52:2100/leaves/my). The days are reserved as pending.
2. **Manager** approves or rejects on [Leave requests](http://72.61.236.52:2100/leaves/requests).
3. **HR** gives final approval on [Leave requests](http://72.61.236.52:2100/leaves/requests).
4. **System** moves the days to used, marks attendance On leave and notifies the employee.

To try it, sign in as an employee and apply for leave. Then sign in as that employee's manager in a private window to approve it.

### Month-end payroll

1. **HR** corrects any missing or wrong attendance on [All attendance](http://72.61.236.52:2100/attendance).
2. **Finance** checks [Salary structures](http://72.61.236.52:2100/payroll/salary).
3. **Finance** processes and reviews the month on [Payroll runs](http://72.61.236.52:2100/payroll).
4. **Finance** locks the run.
5. **Employees** are notified and download their payslips from [My payslips](http://72.61.236.52:2100/payroll/payslips).

### Hiring a new team member

[Jobs](http://72.61.236.52:2100/recruitment/jobs) → [Candidates](http://72.61.236.52:2100/recruitment/candidates) → [Interviews](http://72.61.236.52:2100/recruitment/interviews) → [Offers](http://72.61.236.52:2100/recruitment/offers) → [Add employee](http://72.61.236.52:2100/employees/new)

### Onboarding an employee

1. **HR** adds the employee on [Add employee](http://72.61.236.52:2100/employees/new).
2. **HR** creates their account on [Users and roles](http://72.61.236.52:2100/users), or invites them from [Invitations](http://72.61.236.52:2100/invitations).
3. **Finance** adds a [salary structure](http://72.61.236.52:2100/payroll/salary).
4. **HR** assigns equipment from [Inventory](http://72.61.236.52:2100/inventory).
5. **The new employee** signs in, sets a password and uploads [documents](http://72.61.236.52:2100/documents).

Everyone involved can track their steps on [Onboarding and exit](http://72.61.236.52:2100/checklists).

### Performance review cycle

1. **Employee** sets [goals](http://72.61.236.52:2100/performance/goals).
2. **Manager** drafts, rates and submits the [review](http://72.61.236.52:2100/performance/reviews).
3. **Employee** acknowledges the review, and it is locked.

[↑ Back to contents](#contents)

---

## Page index

Key: **All** = every role · **SA** Super Admin · **HRA** HR Admin · **HRM** HR Manager · **MGR** Manager · **FIN** Finance · **REC** Recruiter

| Page | Link | Who can open it |
|---|---|---|
| Sign in | [/login](http://72.61.236.52:2100/login) | Anyone |
| Forgot password | [/forgot-password](http://72.61.236.52:2100/forgot-password) | Anyone |
| Register company | [/register](http://72.61.236.52:2100/register) | Anyone |
| Change password | [/change-password](http://72.61.236.52:2100/change-password) | All |
| Overview (dashboard) | [/dashboard](http://72.61.236.52:2100/dashboard) | All |
| My profile | [/profile](http://72.61.236.52:2100/profile) | All |
| My attendance | [/attendance/my](http://72.61.236.52:2100/attendance/my) | All |
| My timesheet | [/timesheets/my](http://72.61.236.52:2100/timesheets/my) | All |
| Project timesheet | [/timesheets/projects](http://72.61.236.52:2100/timesheets/projects) | All |
| Team attendance | [/attendance/team](http://72.61.236.52:2100/attendance/team) | SA, HRA, HRM, MGR |
| All attendance | [/attendance](http://72.61.236.52:2100/attendance) | SA, HRA, HRM |
| Timesheets | [/timesheets](http://72.61.236.52:2100/timesheets) | SA, HRA, HRM, MGR, FIN |
| Corrections | [/attendance/requests](http://72.61.236.52:2100/attendance/requests) | SA, HRA, HRM, MGR |
| Shifts | [/shifts](http://72.61.236.52:2100/shifts) | SA, HRA, HRM, MGR |
| My leave | [/leaves/my](http://72.61.236.52:2100/leaves/my) | All |
| Leave requests | [/leaves/requests](http://72.61.236.52:2100/leaves/requests) | SA, HRA, HRM, MGR |
| Leave balances | [/leaves/balances](http://72.61.236.52:2100/leaves/balances) | SA, HRA, HRM |
| Leave types | [/leaves/types](http://72.61.236.52:2100/leaves/types) | SA, HRA, HRM |
| Holidays | [/holidays](http://72.61.236.52:2100/holidays) | All |
| My payslips | [/payroll/payslips](http://72.61.236.52:2100/payroll/payslips) | All |
| Payroll runs | [/payroll](http://72.61.236.52:2100/payroll) | SA, FIN |
| Salary structures | [/payroll/salary](http://72.61.236.52:2100/payroll/salary) | SA, FIN, HRA |
| Employee directory | [/employees](http://72.61.236.52:2100/employees) | SA, HRA, HRM, MGR |
| Add employee | [/employees/new](http://72.61.236.52:2100/employees/new) | SA, HRA, REC |
| Org chart | [/org-chart](http://72.61.236.52:2100/org-chart) | SA, HRA, HRM, MGR |
| Departments | [/departments](http://72.61.236.52:2100/departments) | SA, HRA, HRM |
| Designations | [/designations](http://72.61.236.52:2100/designations) | SA, HRA, HRM |
| Projects | [/projects](http://72.61.236.52:2100/projects) | SA, HRA, HRM, MGR, FIN |
| Jobs | [/recruitment/jobs](http://72.61.236.52:2100/recruitment/jobs) | SA, HRA, HRM, REC |
| Candidates | [/recruitment/candidates](http://72.61.236.52:2100/recruitment/candidates) | SA, HRA, HRM, REC |
| Interviews | [/recruitment/interviews](http://72.61.236.52:2100/recruitment/interviews) | SA, HRA, HRM, REC |
| Offers | [/recruitment/offers](http://72.61.236.52:2100/recruitment/offers) | SA, HRA, REC |
| Goals | [/performance/goals](http://72.61.236.52:2100/performance/goals) | All |
| Reviews | [/performance/reviews](http://72.61.236.52:2100/performance/reviews) | All (managers and HR create reviews) |
| Onboarding and exit | [/checklists](http://72.61.236.52:2100/checklists) | SA, HRA, HRM, MGR, FIN |
| Documents | [/documents](http://72.61.236.52:2100/documents) | All |
| My assets | [/inventory/my](http://72.61.236.52:2100/inventory/my) | All |
| Inventory | [/inventory](http://72.61.236.52:2100/inventory) | SA, HRA, HRM, FIN |
| Announcements | [/announcements](http://72.61.236.52:2100/announcements) | All |
| Reports | [/reports](http://72.61.236.52:2100/reports) | SA, HRA, HRM, FIN |
| Import data | [/imports](http://72.61.236.52:2100/imports) | SA, HRA, FIN, REC |
| Users and roles | [/users](http://72.61.236.52:2100/users) | SA, HRA, HRM |
| Invitations | [/invitations](http://72.61.236.52:2100/invitations) | Roles that can add employees |
| Audit logs | [/audit-logs](http://72.61.236.52:2100/audit-logs) | SA |
| Company profile | [/company](http://72.61.236.52:2100/company) | Company admins |
| Settings | [/settings](http://72.61.236.52:2100/settings) | SA, HRA |
| Help center | [/help](http://72.61.236.52:2100/help) | All |
| Platform overview | [/platform](http://72.61.236.52:2100/platform) | Platform admins |
| Platform companies | [/platform/companies](http://72.61.236.52:2100/platform/companies) | Platform admins |
| Platform email sender | [/platform/email](http://72.61.236.52:2100/platform/email) | Platform admins |

[↑ Back to contents](#contents)
