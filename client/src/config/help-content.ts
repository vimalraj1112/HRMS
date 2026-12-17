import {
  Banknote,
  BookOpen,
  Briefcase,
  CalendarCheck,
  CalendarDays,
  FileText,
  KeyRound,
  Megaphone,
  Package,
  Rocket,
  ShieldCheck,
  Target,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types/api';

/**
 * Help Center content. Every answer describes behaviour the API actually enforces,
 * so keep it in step with the server rules (see README "API conventions" sections).
 */

export type HelpCategoryId =
  | 'getting-started'
  | 'account'
  | 'attendance'
  | 'leave'
  | 'payroll'
  | 'documents'
  | 'assets'
  | 'recruitment'
  | 'performance'
  | 'communication'
  | 'admin';

export interface HelpCategory {
  id: HelpCategoryId;
  title: string;
  description: string;
  icon: LucideIcon;
}

export interface HelpLink {
  label: string;
  to: string;
}

export interface HelpFaq {
  id: string;
  category: HelpCategoryId;
  question: string;
  /** Paragraphs. A paragraph starting with "1." etc. is rendered as part of a numbered list. */
  answer: string[];
  /** Roles this answer is most relevant to. Omit for everyone. */
  roles?: Role[];
  links?: HelpLink[];
}

export interface WorkflowStep {
  actor: string;
  action: string;
  to?: string;
}

export interface HelpWorkflow {
  id: string;
  title: string;
  summary: string;
  icon: LucideIcon;
  roles?: Role[];
  steps: WorkflowStep[];
}

const HR: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const APPROVERS: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const FINANCE: Role[] = ['SUPER_ADMIN', 'FINANCE'];
const TALENT: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];

export const HELP_CATEGORIES: HelpCategory[] = [
  { id: 'getting-started', title: 'Getting started', description: 'First sign-in, navigation and roles.', icon: Rocket },
  { id: 'account', title: 'Account & security', description: 'Passwords, sessions and lockouts.', icon: KeyRound },
  { id: 'attendance', title: 'Attendance & timesheets', description: 'Marking days and weekly hours.', icon: CalendarCheck },
  { id: 'leave', title: 'Leave & holidays', description: 'Applying, approvals and balances.', icon: CalendarDays },
  { id: 'payroll', title: 'Payroll & payslips', description: 'Salary, monthly runs and payslips.', icon: Banknote },
  { id: 'documents', title: 'Profile & documents', description: 'Your details and uploaded records.', icon: FileText },
  { id: 'assets', title: 'Company assets', description: 'Equipment issued to employees.', icon: Package },
  { id: 'recruitment', title: 'Recruitment', description: 'Jobs, candidates, interviews and offers.', icon: Briefcase },
  { id: 'performance', title: 'Performance', description: 'Goals, KPIs and reviews.', icon: Target },
  { id: 'communication', title: 'Announcements & alerts', description: 'Company news and notifications.', icon: Megaphone },
  { id: 'admin', title: 'Administration', description: 'Users, reports, audit and settings.', icon: ShieldCheck },
];

export const HELP_FAQS: HelpFaq[] = [
  // ── Getting started ────────────────────────────────────────
  {
    id: 'what-can-i-see',
    category: 'getting-started',
    question: 'Why do I see different menu items from my colleague?',
    answer: [
      'The menu is built from your role. There are seven roles: Super Admin, HR Admin, HR Manager, Manager, Finance, Recruiter and Employee.',
      'Everyone gets the self-service pages (profile, attendance, timesheet, leave, payslips, documents, assets, goals, announcements). Managers additionally see their team, HR sees the whole organisation, Finance owns payroll, and Recruiters own hiring.',
      'Permissions are enforced by the server on every request, so hiding a menu item is only a convenience — you cannot reach data your role does not allow by typing a URL.',
    ],
  },
  {
    id: 'find-a-page',
    category: 'getting-started',
    question: 'What is the fastest way to find a page?',
    answer: [
      'Press Ctrl + K (⌘ + K on Mac) or click the search box at the top of any page. Type a few letters of a page name — for example "pay" or "leave" — and press Enter to jump there.',
      'The same search also finds questions from this Help Center.',
      'Sidebar groups can be collapsed by clicking their heading; your choice is remembered on this device.',
    ],
  },
  {
    id: 'first-sign-in',
    category: 'getting-started',
    question: 'I was asked to change my password right after signing in. Is that normal?',
    answer: [
      'Yes. Accounts created by an administrator, and accounts whose password was reset by an administrator, receive a one-time password. You must choose your own password before you can use the rest of the system.',
      'Your new password must meet the password policy shown on the form and must be entered twice.',
    ],
    links: [{ label: 'Change password', to: '/change-password' }],
  },
  {
    id: 'dashboard',
    category: 'getting-started',
    question: 'What does the dashboard show?',
    answer: [
      'The dashboard is shaped to your role. Employees see their own attendance, leave, documents and latest payslip. Managers and HR also see team and organisation figures, a "Needs attention" list (leave awaiting approval, documents awaiting verification or expiring soon), and — when permitted — payroll and recruitment summaries.',
    ],
    links: [{ label: 'Open dashboard', to: '/dashboard' }],
  },

  // ── Account & security ────────────────────────────────────
  {
    id: 'change-password',
    category: 'account',
    question: 'How do I change my password?',
    answer: [
      'Open the account menu (your initials, top right) and choose "Change password". Enter your current password, then the new one twice.',
      'For security, changing your password ends every session — including the current one — so you will sign in again with the new password.',
    ],
    links: [{ label: 'Change password', to: '/change-password' }],
  },
  {
    id: 'forgot-password',
    category: 'account',
    question: 'I forgot my password. What should I do?',
    answer: [
      'On the sign-in page, choose "Forgot password?", enter your work email and open the link we send you. The link works once and expires after 30 minutes. After you choose a new password you are signed out everywhere and receive a confirmation email.',
      'If the sign-in page only shows a note instead of a link, email delivery is not set up yet. Ask an HR Admin or Super Admin to reset it from Users & Roles; they will issue a one-time password and you will set your own on the next sign-in.',
    ],
    links: [{ label: 'Forgot password', to: '/forgot-password' }],
  },
  {
    id: 'onboarding-exit',
    category: 'admin',
    question: 'How do onboarding and exit checklists work?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE'],
    answer: [
      'Onboarding starts automatically when a new employee is added (by hand or import): the steps from the onboarding template are created with due dates counted from the joining day. HR can also start it for someone added earlier.',
      'For a leaver, HR chooses Management → Onboarding & exit → Start exit and enters the last working day. The employee is put on notice, the exit steps are created, and a "Return …" step is added for every asset they hold; ticking it checks the asset back in.',
      'Each step belongs to HR, IT / Admin, the manager, Finance or the employee, and only they (or HR) can tick it. "My tasks" lists everything waiting for you, and the dashboard shows it too. The last step completes the checklist.',
      'Exits show a settlement estimate for HR and Finance (final-month salary pro-rated by days plus encashable leave). If a resignation is withdrawn, cancel the exit and the employee becomes active again. HR edits the standard steps under Templates.',
    ],
    links: [{ label: 'Onboarding & exit', to: '/checklists' }],
  },
  {
    id: 'bulk-import',
    category: 'admin',
    question: 'How do I import employees, leave balances, attendance or salaries from a spreadsheet?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE', 'RECRUITER'],
    answer: [
      '1. Open Support → Import data and choose what to import. You only see the imports your role is allowed to run (salary structures are for Finance).',
      '2. Download the Excel template, or use your own sheet: headings are matched by name (including common alternatives like "Emp ID" or "DOJ") and extra columns are ignored.',
      '3. Upload the .xlsx or .csv file. Every row is checked first and shown as Add, Update, Skip or Error, with the reason. Nothing is saved yet.',
      '4. Fix any errors in your file and upload it again, or import the ready rows now; rows with errors are left out.',
      'Employees: departments and designations must exist first, and managers can be anyone already in the system or in the same file. With "Create sign-in accounts" on, each person gets an account; when email is set up they are emailed a link to set their password. Attendance: Late, Half day and overtime follow each person’s shift, and existing days are only replaced if you turn on "Replace existing records".',
    ],
    links: [{ label: 'Import data', to: '/imports' }],
  },
  {
    id: 'email-setup',
    category: 'admin',
    question: 'How do I set up email (SMTP or Brevo)?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN'],
    answer: [
      '1. Open Settings → Email delivery and choose SMTP server or Brevo.',
      '2. SMTP: enter the host, port and encryption (STARTTLS on 587 or SSL on 465), plus the username and password. For Google Workspace or Microsoft 365, create an app password. Brevo: paste an API key from SMTP & API → API keys, and use a sender address verified in Brevo.',
      '3. Enter the sender name and email, save, then use "Send test" to confirm delivery.',
      'Passwords and API keys are stored encrypted and are never shown again; leave the field blank when saving to keep the current one. "Email in-app alerts" also emails every notification. Recent emails shows what was delivered, and failed emails are retried automatically up to 3 times.',
    ],
    links: [{ label: 'Settings', to: '/settings' }],
  },
  {
    id: 'locked-out',
    category: 'account',
    question: 'My account says it is locked. Why?',
    answer: [
      'After several failed sign-in attempts in a row the account is locked for a short period (15 minutes by default) to protect it from guessing attacks. Wait and try again, or ask an administrator to reset your password.',
      'For security the sign-in page never says whether the email or the password was wrong.',
    ],
  },
  {
    id: 'session-expired',
    category: 'account',
    question: 'Why was I signed out?',
    answer: [
      'Sessions renew automatically while you work. You will be signed out if you choose "Sign out", if your password is changed or reset, or if your account is suspended. "Sign out of all devices" ends every session at once.',
    ],
  },

  // ── Attendance & timesheets ───────────────────────────────
  {
    id: 'mark-attendance',
    category: 'attendance',
    question: 'How do I clock in and out?',
    answer: [
      '1. Press Clock in on the Dashboard or on My Attendance when you start work. On My Attendance you can also say where you are working from (Office, Home or Client site).',
      '2. Press Clock out when you finish. Your hours worked are calculated automatically and appear on your timesheet.',
      'The time is taken from the server, not your device. Your shift decides the rules: clocking in after its start time plus the grace period marks the day Late, and clocking out before its half-day threshold marks it Half day (you are asked to confirm first). Time worked beyond the shift hours is recorded as overtime.',
      'On a night shift (for example 22:00–07:00), clock in in the evening and clock out the next morning. The clock card keeps last night’s shift open until you clock out.',
      'You can clock in once per day. If you are on approved leave, or HR has already recorded today, the clock is disabled. Ask HR to correct it instead.',
    ],
    links: [{ label: 'My Attendance', to: '/attendance/my' }],
  },
  {
    id: 'my-shift',
    category: 'attendance',
    question: 'What is my shift, and which days are my weekly offs?',
    answer: [
      'The clock card on My Attendance shows your shift and its hours, for example "General shift 09:30–18:30 · late after 09:45".',
      'Your weekly offs come from your shift. Payroll does not count them as working days, so you are not marked absent on them. If your shift or weekly offs look wrong, ask HR to change your shift.',
    ],
    links: [{ label: 'My Attendance', to: '/attendance/my' }],
  },
  {
    id: 'shift-setup',
    category: 'attendance',
    question: 'How do I set up shifts and assign people to them?',
    roles: HR,
    answer: [
      '1. Open Attendance → Shifts and choose "New shift". Set the start and end (an end earlier than the start makes a night shift), break, grace period, half-day threshold and weekly offs.',
      '2. In the Roster below, tick the people to move (or use "Change" on one row), choose the shift and the date it starts. Earlier days keep the shift they were worked under.',
      '3. Everyone without an assignment works the default shift. Use "Make default" to change which shift that is.',
      'Shifts that have been used cannot be deleted, only deactivated, so past attendance and payroll keep their history.',
    ],
    links: [{ label: 'Shifts', to: '/shifts' }],
  },
  {
    id: 'wrong-attendance',
    category: 'attendance',
    question: 'I forgot to clock in or out. How is it fixed?',
    answer: [
      'Ask for a correction yourself: on My Attendance choose "Request correction" (or "Fix" on the day), enter the right check-in and/or check-out time and say what happened. If you forgot to clock out, the reminder on the clock card takes you straight there. You can correct the last 30 days; ask HR for anything older.',
      'Your manager approves or declines it under Attendance → Corrections (HR can too, and handles anyone without a manager). On approval the day is updated and late, half day, overtime and comp-off are worked out again from your shift. You are notified either way, and can cancel a request while it is still waiting.',
      'HR can also correct any day directly from the Attendance page; every correction records who made it.',
    ],
    links: [{ label: 'My Attendance', to: '/attendance/my' }],
  },
  {
    id: 'timesheet-hours',
    category: 'attendance',
    question: 'How is my weekly timesheet calculated?',
    answer: [
      'My Timesheet runs Monday to Sunday and is built from attendance — there is nothing to fill in for it. (Hours on projects are logged separately on the Project timesheet.) Your standard hours and weekly offs come from your shift: on the General shift that is 8 hours Monday to Friday with Saturday and Sunday off (40 hours a week). Work on a weekly off counts as overtime.',
      'Hours come from check-in and check-out times. Approved leave and holidays are credited automatically. Days with no attendance show as unmarked.',
      'Managers, HR and Finance can view and print timesheets for the people they are responsible for.',
    ],
    links: [
      { label: 'My Timesheet', to: '/timesheets/my' },
      { label: 'All timesheets', to: '/timesheets' },
    ],
  },
  {
    id: 'project-timesheet',
    category: 'attendance',
    question: 'How do I log my hours on projects?',
    answer: [
      'Open Attendance → Project timesheet. Add a line for each project you worked on, choose Billable, Non-billable or Exceptional, and type your hours under each day (7.5 or 7:30 both work). The project sets the usual billing type; change it when a piece of work is different. Exceptional time — outside the normal rules, such as a weekend outage — needs a reason.',
      'Save a draft as you go and press Submit for approval at the end of the week. Each project’s lines go to that project’s manager; if you work on three projects, up to three managers approve them. The row under the grid compares your logged hours with your clock-in hours and flags days that differ.',
      'Submitted lines are locked. If a manager rejects a line you are notified with the reason; correct it and submit again. Approved lines stay locked for good.',
      'Only projects you are a member of are listed. Ask HR to add you to a project.',
    ],
    links: [{ label: 'Project timesheet', to: '/timesheets/projects' }],
  },
  {
    id: 'project-timesheet-approvals',
    category: 'attendance',
    question: 'How do I approve project time?',
    answer: [
      'If you manage a project, the Project timesheet page has an Approvals tab listing each person’s submitted time on your projects, week by week, split into billable, non-billable and exceptional hours. Exceptional lines are highlighted with their reason.',
      'Approve or reject one at a time or select several. A rejection needs a reason, which is sent to the employee. Your own hours on a project you manage go to HR, who can approve time on every project.',
    ],
    links: [{ label: 'Approvals', to: '/timesheets/projects?tab=approvals' }],
  },
  {
    id: 'projects-setup',
    category: 'attendance',
    question: 'How do I set up projects?',
    answer: [
      'HR creates projects under Employees → Projects. Each project has a unique code, belongs to one department and has a project manager, who approves the time logged to it. Set the default billing type and, optionally, the client and start and end dates.',
      'Use the members button to add the people who log time to it. Anyone from any department can be a member of any number of projects; their home department does not change.',
      'Only active projects take new time. Put a finished project on hold or archive it; a project with logged time cannot be deleted. The Project hours report (Reports) totals approved time by department, project and employee.',
    ],
    links: [
      { label: 'Projects', to: '/projects' },
      { label: 'Reports', to: '/reports' },
    ],
  },
  {
    id: 'team-attendance',
    category: 'attendance',
    question: 'Where do managers see their team’s attendance?',
    roles: APPROVERS,
    answer: ['Team Attendance lists your direct reports only. HR roles see every employee from the Attendance page and can filter by employee, date range and status.'],
    links: [{ label: 'Team Attendance', to: '/attendance/team' }],
  },

  // ── Leave & holidays ──────────────────────────────────────
  {
    id: 'apply-leave',
    category: 'leave',
    question: 'How do I apply for leave?',
    answer: [
      '1. Open My Leaves and choose "Apply for leave".',
      '2. Pick the leave type, start and end date, and add a reason.',
      '3. Submit. Your manager is notified straight away.',
      'Rules checked on submit: the leave must start in the future, stay inside one calendar year, respect the leave type’s minimum notice, and must not overlap another request. Weekends and company holidays are not counted as leave days.',
    ],
    links: [{ label: 'My Leaves', to: '/leaves/my' }],
  },
  {
    id: 'leave-approval-flow',
    category: 'leave',
    question: 'Who approves my leave, and in what order?',
    answer: [
      'Approval has two stages: first your reporting manager, then HR. HR can override the manager stage when needed. Nobody can approve their own request.',
      'When HR gives the final approval, the days move from "pending" to "used" in your balance and your attendance is marked On leave for those days. You are notified of every decision.',
    ],
    links: [{ label: 'Leave Requests', to: '/leaves/requests' }],
  },
  {
    id: 'approve-leave',
    category: 'leave',
    question: 'How do I approve or reject a leave request?',
    roles: APPROVERS,
    answer: [
      'Open Leave Requests. Requests waiting for your stage are listed for action. Open a request, review the dates and balance, and choose Approve or Reject (a reason is expected when rejecting).',
      'Managers act on their direct reports; HR acts on the second stage for everyone.',
    ],
    links: [{ label: 'Leave Requests', to: '/leaves/requests' }],
  },
  {
    id: 'leave-balance',
    category: 'leave',
    question: 'How is my available leave balance worked out?',
    answer: [
      'Available = earned + carried forward − used − pending.',
      'Most leave is granted in full on 1 January. Leave marked "earned monthly" (for example Earned Leave) adds 1/12 of the year’s quota at the start of each month, so you can only book what you will have earned by the month the leave starts.',
      'If you joined during the year, your quota is pro-rated by the months left (joining by the 15th counts that month). Some leave types can only be used after a few months; My Leaves shows the date.',
      'Pending days are reserved as soon as you apply, so you cannot double-book them. Rejecting or cancelling a request releases the reservation.',
    ],
    links: [{ label: 'My Leaves', to: '/leaves/my' }],
  },
  {
    id: 'comp-off',
    category: 'leave',
    question: 'How do I earn comp-off?',
    answer: [
      'Work on a company holiday or one of your weekly offs and comp-off is added automatically once your hours are recorded: a full day for a full shift, half a day for at least your shift’s half-day hours. You get a notification each time.',
      'Apply for it like any other leave under "Compensatory off". If HR later corrects that day’s attendance, the credit is adjusted to match.',
    ],
    links: [{ label: 'My Leaves', to: '/leaves/my' }],
  },
  {
    id: 'cancel-leave',
    category: 'leave',
    question: 'Can I cancel a leave request?',
    answer: ['Yes. Open the request from My Leaves and choose Cancel. HR can also cancel on your behalf; you will be notified if they do. Cancelling releases the reserved days back to your balance.'],
  },
  {
    id: 'leave-year-end',
    category: 'leave',
    question: 'What happens to unused leave at year end?',
    roles: HR,
    answer: [
      'HR runs the rollover from Leave Balances. It creates next year’s balance for every active employee and leave type and carries forward unused days up to each leave type’s carry-forward limit. For encashable types, the next unused days (up to the encashment limit) are paid out in the next payroll run at basic ÷ 30 per day and shown as "Leave encashment" on the payslip; anything beyond both limits lapses. Running it twice is safe — nothing is carried or paid twice.',
      'HR can also grant or correct an individual balance, as long as the new allocation still covers days already used or pending.',
    ],
    links: [{ label: 'Leave Balances', to: '/leaves/balances' }],
  },
  {
    id: 'holidays',
    category: 'leave',
    question: 'Where can I see company holidays?',
    answer: ['Open Holidays for this year’s and next year’s list. Active holidays are excluded from leave and payroll working-day counts automatically. HR maintains the list.'],
    links: [{ label: 'Holidays', to: '/holidays' }],
  },

  // ── Payroll ───────────────────────────────────────────────
  {
    id: 'download-payslip',
    category: 'payroll',
    question: 'How do I view or download my payslip?',
    answer: [
      'Open My Payslips, find the month, and choose Print or Download PDF. You only ever see your own payslips.',
      'A notification is sent to everyone when a month’s payroll has been processed.',
    ],
    links: [{ label: 'My Payslips', to: '/payroll/payslips' }],
  },
  {
    id: 'payslip-lop',
    category: 'payroll',
    question: 'Why is there a loss-of-pay deduction on my payslip?',
    answer: [
      'Payroll counts the working days in the month (weekends and holidays excluded). Approved leave is paid. Any working day that is absent or has no attendance record is loss of pay, calculated as gross salary ÷ working days for each such day.',
      'If a day is wrong, ask HR to correct your attendance before the month is locked.',
    ],
  },
  {
    id: 'run-payroll',
    category: 'payroll',
    question: 'How do I run payroll for a month?',
    roles: FINANCE,
    answer: [
      '1. Make sure every employee has an active salary structure (Salary Structures).',
      '2. Make sure attendance for the month is complete and corrected.',
      '3. Open Payroll Runs and process the month. Only a month that has already ended can be processed.',
      '4. Review the generated payslips. A run in Draft can be processed again, which regenerates every payslip for that month.',
      '5. Lock the run. Locking freezes the run and all of its payslips; it cannot be undone.',
    ],
    links: [
      { label: 'Salary Structures', to: '/payroll/salary' },
      { label: 'Payroll Runs', to: '/payroll' },
    ],
  },
  {
    id: 'payroll-exports',
    category: 'payroll',
    question: 'How do I get the bank transfer file, PF ECR and ESI file?',
    roles: FINANCE,
    answer: [
      'Open Payroll Runs and choose Exports on a processed month. The dialog shows the totals and, for each file, how many people it includes and who is left out and why (for example no bank account, an IFSC that looks wrong, PF deducted but no UAN, ESI deducted but no ESI number). Fix those on the employee record and download again.',
      'Bank transfer file: a CSV of name, account, IFSC and net pay for NEFT bulk upload; people paid by cheque or cash are left out. Payroll register: an Excel sheet with every earning, deduction and employer contribution, with totals. PF ECR: the EPFO ECR 2.0 text file. ESI contribution: the ESIC monthly upload with IP number, days paid and wages.',
      '"Annual TDS statement" on the same page gives each employee’s salary, tax under the new regime and TDS by month for a financial year: the working for Form 16 Part B and the 24Q return. Form 16 Part A itself comes from TRACES.',
    ],
    links: [{ label: 'Payroll Runs', to: '/payroll' }],
  },
  {
    id: 'salary-structure',
    category: 'payroll',
    question: 'How do salary structures and revisions work?',
    roles: ['SUPER_ADMIN', 'FINANCE', 'HR_ADMIN'],
    answer: [
      'A salary structure is a dated revision. Gross = basic + HRA + transport + medical + other allowance. Net = gross − PF − ESI − professional tax − TDS − other deductions, and deductions may not exceed gross.',
      'By default PF, ESI, professional tax and TDS are calculated by rule ("Calculate by rule") and the form previews them as you type. Switch a structure to "Enter manually" only for special cases; payroll then uses the typed amounts unchanged.',
      'Each employee has at most one open-ended structure: adding a new revision automatically closes the previous one the day before. A revision that has already taken effect or has payslips can only be deactivated, not edited.',
      'Finance owns compensation. HR Admin can read salaries and payslips but cannot change them.',
    ],
    links: [{ label: 'Salary Structures', to: '/payroll/salary' }],
  },
  {
    id: 'statutory-deductions',
    category: 'payroll',
    question: 'How are PF, ESI, professional tax and TDS calculated?',
    answer: [
      'PF: 12% of earned basic salary, on basic up to the ₹15,000 PF wage ceiling. Your employer contributes the same 12%, part of which goes to the pension scheme. Employees who have opted out of PF have nothing deducted.',
      'ESI: 0.75% of gross pay when your monthly gross is ₹21,000 or less (your employer adds 3.25%). Above that, ESI does not apply.',
      'Professional tax: the monthly slab for your state (from your address, otherwise the company default). Some states charge a higher amount in February.',
      'TDS: income tax under the new regime. Payroll projects your salary for the whole financial year (April to March), subtracts the ₹75,000 standard deduction, works out the annual tax with the ₹12 lakh rebate and 4% cess, then spreads whatever has not yet been deducted evenly over the remaining months.',
      'Open any payslip and expand "How deductions were calculated" to see the exact figures used.',
    ],
    links: [{ label: 'My Payslips', to: '/payroll/payslips' }],
  },

  // ── Profile & documents ───────────────────────────────────
  {
    id: 'update-profile',
    category: 'documents',
    question: 'How do I update my phone number or address?',
    answer: [
      'Open My Profile. You can edit your own contact details: phone, address, city, state, postal code, emergency contacts and profile photo.',
      'Employment details (department, designation, manager, salary, statutory IDs and bank details) are maintained by HR — contact them for changes.',
    ],
    links: [{ label: 'My Profile', to: '/profile' }],
  },
  {
    id: 'upload-document',
    category: 'documents',
    question: 'How do I upload a document such as my PAN or degree certificate?',
    answer: [
      '1. Open Documents and choose "Upload document".',
      '2. Select the document type, give it a title, and attach the file. Add an expiry date for documents like passports.',
      '3. Upload. HR is notified and will verify it; you are notified when it is verified.',
      'Accepted formats are PDF, JPG and PNG, up to 10 MB by default.',
    ],
    links: [{ label: 'Documents', to: '/documents' }],
  },
  {
    id: 'verify-documents',
    category: 'documents',
    question: 'How does HR verify documents?',
    roles: HR,
    answer: [
      'Open Documents and use the Verification and Expiring filters to find work. Open a document, check the file, and choose Verify. You can reopen a verified document if something changes; the employee is notified either way.',
      'Deleting a document removes the file immediately but keeps its audit history.',
    ],
    links: [{ label: 'Documents', to: '/documents' }],
  },

  // ── Assets ────────────────────────────────────────────────
  {
    id: 'my-assets',
    category: 'assets',
    question: 'Where can I see the laptop and equipment assigned to me?',
    answer: ['My Assets lists every item currently issued to you, plus the full hand-over history. Report damage or loss to HR or IT so the asset status can be updated.'],
    links: [{ label: 'My Assets', to: '/inventory/my' }],
  },
  {
    id: 'manage-assets',
    category: 'assets',
    question: 'How do I issue or take back company equipment?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'],
    answer: [
      'Open Assets. Add the item once (category, tag, serial number, purchase details). Use Assign to hand it to an employee and Return when it comes back.',
      'Statuses: Available, Assigned, In repair, Retired and Lost. Every assignment and return is kept in the asset’s history.',
    ],
    links: [{ label: 'Assets', to: '/inventory' }],
  },

  // ── Recruitment ───────────────────────────────────────────
  {
    id: 'hiring-pipeline',
    category: 'recruitment',
    question: 'What is the hiring workflow from job opening to new employee?',
    roles: TALENT,
    answer: [
      '1. Jobs — create the opening as Draft, then Open it. Jobs can be put On hold or Closed.',
      '2. Candidates — add applicants against the job and upload their resume. They move through Applied → Screening → Interview → Selected → Offered → Hired (or Rejected / Withdrawn).',
      '3. Interviews — schedule interviews in the future, then record the outcome and interviewer feedback.',
      '4. Offers — draft the offer, extend it, and record the candidate’s response.',
      '5. Hire — create the employee record and link it; hiring produces the employee instead of a duplicate.',
    ],
    links: [
      { label: 'Jobs', to: '/recruitment/jobs' },
      { label: 'Candidates', to: '/recruitment/candidates' },
    ],
  },
  {
    id: 'status-refused',
    category: 'recruitment',
    question: 'Why can’t I move a candidate or offer to a particular status?',
    roles: TALENT,
    answer: [
      'Jobs, candidates, interviews and offers follow fixed status flows, so only the next sensible steps are allowed (for example, an interview cannot be completed before it is scheduled). A rejection must include a reason.',
      'A job that still has candidates cannot be deleted, and the same candidate email cannot be added twice.',
    ],
  },
  {
    id: 'interview-feedback',
    category: 'recruitment',
    question: 'How is interview feedback recorded?',
    roles: TALENT,
    answer: [
      'Open Interviews, select the interview and add the feedback with a recommendation: Strong hire, Hire, No hire or Strong no hire. Mark the interview Completed (or Cancelled / No show) once it has happened.',
      'Interviews can only be scheduled for a future date and time.',
    ],
    links: [{ label: 'Interviews', to: '/recruitment/interviews' }],
  },

  // ── Performance ───────────────────────────────────────────
  {
    id: 'set-goals',
    category: 'performance',
    question: 'How do I set my goals and KPIs?',
    answer: [
      'Open Goals and add a goal (KPI, Development or Project) with a start and due date. Break it into KPIs with weights — the weights for one goal can add up to at most 100.',
      'Update progress and status (Not started, In progress, Completed, Cancelled) as you go. You only see your own goals; managers see their team’s.',
    ],
    links: [{ label: 'Goals', to: '/performance/goals' }],
  },
  {
    id: 'review-cycle',
    category: 'performance',
    question: 'How does a performance review work?',
    answer: [
      'A manager (or HR) creates a review for a period — quarterly, half-yearly or annual — as a Draft, adds the rating and comments, and Submits it. Submission requires a manager rating.',
      'The employee then opens Reviews and Acknowledges it. Once acknowledged, the review is locked against further edits.',
    ],
    links: [{ label: 'Reviews', to: '/performance/reviews' }],
  },

  // ── Communication ─────────────────────────────────────────
  {
    id: 'notifications',
    category: 'communication',
    question: 'What will I be notified about?',
    answer: [
      'The bell at the top right shows your notifications: leave decisions and cancellations, attendance corrections made by HR, document verification, payslips being ready, and — for managers — leave applications from your team.',
      'Open the bell to read them or mark them all as read.',
    ],
  },
  {
    id: 'announcements',
    category: 'communication',
    question: 'Who can see an announcement?',
    answer: [
      'Each announcement targets everyone, a role, a department, a designation or a single employee, and you only see the ones meant for you. Unread announcements show a badge in the menu until you open them.',
      'HR roles create and pin announcements from the Announcements page.',
    ],
    links: [{ label: 'Announcements', to: '/announcements' }],
  },

  // ── Administration ────────────────────────────────────────
  {
    id: 'add-employee',
    category: 'admin',
    question: 'How do I onboard a new employee?',
    roles: HR,
    answer: [
      '1. Make sure the department and designation exist (Departments, Designations).',
      '2. Open Employees → "Add employee" and fill in personal, employment and statutory details. An employee code is generated if you leave it blank.',
      '3. Create their sign-in from Users & Roles with the right role; they receive a one-time password.',
      '4. Finance adds their salary structure, and HR issues any equipment from Assets.',
    ],
    links: [
      { label: 'Employees', to: '/employees' },
      { label: 'Users & Roles', to: '/users' },
    ],
  },
  {
    id: 'offboard',
    category: 'admin',
    question: 'An employee is leaving. What should I do?',
    roles: HR,
    answer: [
      'Change the employee’s status to Resigned or Terminated. This also disables their sign-in and ends their sessions. Collect any assigned equipment with Return in Assets.',
      'Employees can only be deleted once resigned or terminated and only if they have no attendance, leave or payroll history — in practice, keep the record and change the status.',
    ],
  },
  {
    id: 'roles-management',
    category: 'admin',
    question: 'How do I change someone’s role or reset their password?',
    roles: HR,
    answer: [
      'Open Users & Roles, select the user, and change their role, suspend or reactivate them, or issue a one-time password.',
      'Safeguards: you cannot change your own role or deactivate yourself, and the last active Super Admin cannot be demoted.',
    ],
    links: [{ label: 'Users & Roles', to: '/users' }],
  },
  {
    id: 'reports',
    category: 'admin',
    question: 'Which reports are available, and can I export them?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'],
    answer: [
      'Reports offers Overview, Headcount, Attendance and Leave reports for HR, and a Payroll report for Finance. Each covers the last 30 days by default; change the From and To dates to adjust.',
      'Every report can be exported to CSV. You can only export the report types your role is allowed to view.',
    ],
    links: [{ label: 'Reports', to: '/reports' }],
  },
  {
    id: 'audit',
    category: 'admin',
    question: 'How can I see who changed something?',
    roles: ['SUPER_ADMIN'],
    answer: [
      'Audit Logs records sign-ins, password changes, user and employee changes, leave decisions, payroll runs, payslip and document downloads, settings changes, report exports and recruitment transitions — each with the user, IP address and time.',
      'Filter by action, entity, user or date range. Passwords, tokens and individual salary figures are never stored in the log.',
    ],
    links: [{ label: 'Audit Logs', to: '/audit-logs' }],
  },
  {
    id: 'settings',
    category: 'admin',
    question: 'Where do I change company-wide settings?',
    roles: ['SUPER_ADMIN', 'HR_ADMIN'],
    answer: ['Settings holds the company name, default currency, working days per week, weekend days and whether announcements are enabled. Every change is audited.'],
    links: [{ label: 'Settings', to: '/settings' }],
  },
];

export const HELP_WORKFLOWS: HelpWorkflow[] = [
  {
    id: 'leave',
    title: 'Leave request to approval',
    summary: 'Two-stage approval that updates balances and attendance automatically.',
    icon: CalendarDays,
    steps: [
      { actor: 'Employee', action: 'Applies from My Leaves; days are reserved as pending', to: '/leaves/my' },
      { actor: 'Manager', action: 'Approves or rejects the first stage in Leave Requests', to: '/leaves/requests' },
      { actor: 'HR', action: 'Gives final approval (or overrides the manager stage)', to: '/leaves/requests' },
      { actor: 'System', action: 'Moves days to used, marks attendance On leave, notifies the employee' },
    ],
  },
  {
    id: 'payroll',
    title: 'Month-end payroll',
    summary: 'From attendance to locked payslips.',
    icon: Banknote,
    roles: ['SUPER_ADMIN', 'FINANCE', 'HR_ADMIN', 'HR_MANAGER'],
    steps: [
      { actor: 'HR', action: 'Corrects any missing or wrong attendance for the month', to: '/attendance' },
      { actor: 'Finance', action: 'Confirms every employee has an active salary structure', to: '/payroll/salary' },
      { actor: 'Finance', action: 'Processes the finished month in Payroll Runs and reviews payslips', to: '/payroll' },
      { actor: 'Finance', action: 'Locks the run — payslips are frozen', to: '/payroll' },
      { actor: 'Employee', action: 'Is notified and downloads the payslip', to: '/payroll/payslips' },
    ],
  },
  {
    id: 'hiring',
    title: 'Hiring a new team member',
    summary: 'Job opening through to an employee record.',
    icon: Briefcase,
    roles: TALENT,
    steps: [
      { actor: 'Recruiter', action: 'Creates and opens the job', to: '/recruitment/jobs' },
      { actor: 'Recruiter', action: 'Adds candidates and uploads resumes', to: '/recruitment/candidates' },
      { actor: 'Recruiter', action: 'Schedules interviews and records feedback', to: '/recruitment/interviews' },
      { actor: 'Recruiter', action: 'Extends the offer and records the response', to: '/recruitment/offers' },
      { actor: 'HR', action: 'Creates the employee record and marks the candidate hired', to: '/employees' },
    ],
  },
  {
    id: 'onboarding',
    title: 'Onboarding an employee',
    summary: 'Everything a new joiner needs on day one.',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'],
    steps: [
      { actor: 'HR', action: 'Adds the employee with department, designation and manager', to: '/employees' },
      { actor: 'HR', action: 'Creates the user account and role; a one-time password is issued', to: '/users' },
      { actor: 'Finance', action: 'Adds the salary structure', to: '/payroll/salary' },
      { actor: 'HR', action: 'Assigns laptop and other equipment', to: '/inventory' },
      { actor: 'Employee', action: 'Signs in, sets a password and uploads documents', to: '/documents' },
    ],
  },
  {
    id: 'review',
    title: 'Performance review cycle',
    summary: 'Goals during the period, review at the end.',
    icon: Target,
    steps: [
      { actor: 'Employee', action: 'Sets goals and weighted KPIs, updates progress', to: '/performance/goals' },
      { actor: 'Manager', action: 'Drafts the review, rates and submits it', to: '/performance/reviews' },
      { actor: 'Employee', action: 'Reads and acknowledges the review — it is then locked', to: '/performance/reviews' },
    ],
  },
];

/** True when an item is meant for everyone or for this role. */
export function isForRole(roles: Role[] | undefined, role: Role | undefined): boolean {
  return !roles || (role !== undefined && roles.includes(role));
}
