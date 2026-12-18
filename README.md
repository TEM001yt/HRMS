# Restaurant HRMS — Complete Development Starter

Dark charcoal + gold React application for a restaurant HR and payroll workflow.

## Included modules
- Overview dashboard
- Employee master: add, edit, search
- Roster-based attendance entry with separate morning (7:30 AM–11:00 AM) and evening (4:30 PM–9:00 PM) statuses, times and notes
- Leave register: create, approve, reject
- Employee advances: record advances, view outstanding balances, and enter monthly payroll recoveries
- Payroll preview using calendar days in the selected month
- Payroll history: enter and edit actual past payroll figures without recalculating the current preview
- Multi-sheet Excel export: employee master, attendance, leave, advances, recoveries, past payroll history and payroll preview
- PWA manifest and service worker shell caching
- Convex Auth and branch-scoped Convex HR data

## Run the application
Requirements: Node.js 20+ and npm.

1. Extract the ZIP.
2. Open terminal in the project directory.
3. Run `npm install`.
4. Run `npm run dev:convex` and follow the prompts to connect a Convex development deployment. The CLI writes its settings to the ignored `.env.local` file.
5. In a second terminal, run `npm run dev`.
6. Open the local URL shown by Vite.

Run the automated workflow tests with `npm test` and verify a production build with `npm run build`.
The Excel export uses the official SheetJS 0.20.3 package from SheetJS's CDN because the npm registry's `xlsx` package is outdated and affected by reported advisories.

## Convex accounts and branches
Convex Auth uses username/password accounts; the sign-up form accepts an email address as the username. New accounts do not receive HR access automatically. Verify a person's identity outside the app, then create a branch document and an `hrProfiles` document in the Convex dashboard:
- `branches`: `branch_code`, `name`, `timezone` (for example `Asia/Kolkata`), and `is_active: true`
- `hrProfiles`: `authUserId` (the account's document ID from `users`), `full_name`, `role`, `branch_id` (the branch document ID), and `is_active: true`

Create the first owner profile manually in the dashboard. Additional users can sign up and must also be assigned a branch and role manually in the dashboard; in-app account provisioning is not implemented. Unassigned, inactive, or employee-role accounts cannot access HR data. Owners, admins, and HR can access branch HR/payroll records; managers can access employees without salary, attendance, and leave.

The app now reads and writes HR data through Convex. It does not import Supabase or browser-local records automatically. Supabase data is left untouched; export and reconcile it before any deliberate migration. Supabase passwords cannot be transferred to Convex Auth, so users must create new accounts.

Convex data requires an internet connection; offline writes are not queued. Set `VITE_CONVEX_URL` in the hosting environment for a deployed frontend. Do not use real employee records until roles, branch access, payroll rules, backups, and account provisioning have been validated.

## Payroll rule
Daily rate = monthly gross salary / actual calendar days in selected month.
Loss of pay = daily rate × approved unpaid days.
Each absent or unpaid shift counts as 0.5 unpaid day; a half-day status within one shift counts as 0.25 day. Older full-day records retain their existing calculation.
Payroll net = gross + approved earnings - LOP - advance recoveries - authorised deductions.

Payroll shows each employee's total advance amount and outstanding balance alongside the monthly recovery. Advance recoveries are entered manually for each employee and payroll month. A saved recovery is included as a payroll deduction and reduces the advance register balance. The recovery cannot exceed the employee's outstanding advance balance or the preview's net pay before advance recovery.

Past payroll history is stored separately from the current payroll preview. Gross earnings, LOP, advance recovery, other deductions and actual net pay are entered as recorded; changing current attendance or salary does not recalculate those historical values.

The current payroll preview derives unpaid days from morning and evening attendance marked `absent`, `unpaid_leave`, or `half_day`. It does not yet apply paid leave approval reconciliation, weekly-off rosters, effective-dated mid-month salary changes, statutory calculations, or all legal edge cases. Review and approve payroll manually.

## Important limitations before production
This is a substantial runnable starter, not a certified production payroll product or a deployed service. Before using real employee records, complete:
- In-app account/branch provisioning and verified email or MFA; account-to-profile assignment is currently manual and usernames are not email-verified
- Pagination for branches exceeding the current 1,000-row workspace limit
- Attendance/leave conflict handling and a complete manager approval workflow
- Salary history and mid-month proration
- Indian statutory payroll rules as applicable (PF, ESI, Professional Tax, TDS etc.)
- Server-side payroll generation, approval, locking, correction workflow and audit enforcement
- Payment register and reconciliation
- PDF payslips
- Automated server-side Excel file storage/synchronisation
- Deliberate Supabase data export/import with reconciliation (existing data is not migrated)
- Backup, monitoring, security review and deployment

HR data is shared through authenticated Convex functions that enforce role and branch checks. The service worker only caches the application shell; it does not make employee records available offline.
