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
- Local browser persistence and offline change queue
- PWA manifest and service worker shell caching
- Supabase authentication hook and PostgreSQL schema

## Run the application
Requirements: Node.js 20+ and npm.

1. Extract the ZIP.
2. Open terminal in the project directory.
3. Run `npm install`.
4. Copy `.env.example` to `.env`.
5. To use local preview only, leave Supabase values blank.
6. Run `npm run dev`.
7. Open the local URL shown by Vite.

Run the automated workflow tests with `npm test` and verify a production build with `npm run build`.

The Excel export uses the official SheetJS 0.20.3 package from SheetJS's CDN because the npm registry's `xlsx` package is outdated and affected by reported advisories.

## Enable cloud login and database
1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Add your Supabase URL and anon key to `.env`.
4. Create a branch row, then create an authentication user and a matching profile with that branch ID.
5. Assign any existing employee rows to the same branch ID before signing in. New employee records receive the signed-in profile's branch ID.

The schema installs branch-scoped RLS policies. If you already ran an earlier version of the schema, run the updated script again before signing in. Owners, admins, and HR can access their branch's HR and payroll records. Managers can access the employee directory, attendance, and leave, but not salary, advances, or payroll. The employee role is denied HR data until self-service is explicitly linked to an employee record. The app loads branch records after login and only syncs queued writes belonging to that authenticated user. Never expose the Supabase service-role key in the frontend.

The cloud app needs an internet connection to load branch records after a page reload. Changes made while offline during an active session are queued per user and checked against RLS when synced; they are not an encrypted offline database.

Local Preview data is not automatically copied to Supabase. Export or otherwise back up existing local records before switching accounts to cloud mode; migrate them into the correct branch deliberately.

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
- Account provisioning and verification of branch-scoped RLS permissions
- Server-side validated writes and payroll generation
- Attendance/leave conflict handling and manager approval
- Salary history and mid-month proration
- Indian statutory payroll rules as applicable (PF, ESI, Professional Tax, TDS etc.)
- Payroll approval, locking, correction workflow and audit enforcement
- Payment register and reconciliation
- PDF payslips
- Automated server-side Excel file storage/synchronisation
- Offline sync conflict resolution and reliable retry/idempotency
- Backup, monitoring, security review and deployment

Local preview data is stored in the browser and is not shared between devices. Cloud records are shared through authenticated Supabase access and branch-scoped RLS. Service worker caching only caches the application shell; it does not make all employee records available offline automatically.
