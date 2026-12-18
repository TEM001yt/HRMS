-- Restaurant HRMS schema for Supabase/PostgreSQL.
-- Apply to a Supabase project. Review policies and local labour compliance before production.

create extension if not exists pgcrypto;

do $$ begin create type public.hr_role as enum ('owner','admin','hr','manager','employee');
exception when duplicate_object then null; end $$;
do $$ begin create type public.attendance_status as enum ('present','absent','half_day','paid_leave','unpaid_leave','weekly_off','holiday');
exception when duplicate_object then null; end $$;
do $$ begin create type public.payroll_state as enum ('draft','pending_approval','approved','locked','cancelled');
exception when duplicate_object then null; end $$;

create table if not exists public.branches (
 id uuid primary key default gen_random_uuid(), branch_code text not null unique,
 name text not null, address text, timezone text not null default 'Asia/Kolkata',
 is_active boolean not null default true, created_at timestamptz not null default now()
);
create table if not exists public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 full_name text not null, role public.hr_role not null default 'employee',
 branch_id uuid references public.branches(id), is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.employees (
 id uuid primary key default gen_random_uuid(), branch_id uuid references public.branches(id),
 employee_code text not null unique, first_name text not null, last_name text,
 phone text, email text, department text, designation text,
 date_of_joining date not null, date_of_exit date,
 status text not null default 'active' check(status in ('active','inactive','terminated')),
 monthly_gross numeric(12,2) not null default 0 check(monthly_gross>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.salary_structures (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 effective_from date not null, effective_to date,
 basic_salary numeric(12,2) not null default 0, hra numeric(12,2) not null default 0,
 special_allowance numeric(12,2) not null default 0, other_allowance numeric(12,2) not null default 0,
 created_at timestamptz not null default now(),
 check(effective_to is null or effective_to>=effective_from)
);
create table if not exists public.attendance_records (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 employee_code text, employee_name text, work_date date not null,
 status public.attendance_status not null,
 morning_status public.attendance_status, evening_status public.attendance_status,
 check_in time, check_out time,
 evening_check_in time, evening_check_out time,
 notes text, entered_by uuid references public.profiles(id), approved_by uuid references public.profiles(id),
 approved_at timestamptz, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(employee_id,work_date),
 check(check_out is null or check_in is null or check_out>=check_in)
);
alter table public.attendance_records
 add column if not exists morning_status public.attendance_status,
 add column if not exists evening_status public.attendance_status,
 add column if not exists evening_check_in time,
 add column if not exists evening_check_out time;
do $$ begin
 if not exists (
  select 1 from pg_constraint
  where conname='attendance_evening_time_order'
   and conrelid='public.attendance_records'::regclass
 ) then
  alter table public.attendance_records
   add constraint attendance_evening_time_order
   check(evening_check_out is null or evening_check_in is null or evening_check_out>=evening_check_in);
 end if;
end $$;
create table if not exists public.leave_records (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 employee_code text, employee_name text, leave_type text not null, start_date date not null,
 end_date date not null, day_count numeric(5,2) not null check(day_count>0),
 paid boolean not null default false, reason text,
 status text not null default 'pending' check(status in ('pending','approved','rejected','cancelled')),
 requested_at timestamptz not null default now(), reviewed_by uuid references public.profiles(id),
 reviewed_at timestamptz, check(end_date>=start_date)
);
create table if not exists public.employee_advances (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 employee_code text, employee_name text not null, amount numeric(12,2) not null check(amount>0),
 issue_date date not null, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.advance_repayments (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 employee_code text, employee_name text not null, payroll_month date not null,
 amount numeric(12,2) not null check(amount>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(employee_id,payroll_month),
 check(payroll_month=date_trunc('month',payroll_month)::date)
);
create table if not exists public.overtime_records (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 work_date date not null, hours numeric(6,2) not null check(hours>0),
 amount numeric(12,2) not null default 0, status text not null default 'pending'
 check(status in ('pending','approved','rejected')), approved_by uuid references public.profiles(id)
);
create table if not exists public.payroll_periods (
 id uuid primary key default gen_random_uuid(), branch_id uuid references public.branches(id),
 period_start date not null, period_end date not null,
 status public.payroll_state not null default 'draft',
 created_by uuid references public.profiles(id), approved_by uuid references public.profiles(id),
 approved_at timestamptz, locked_at timestamptz, created_at timestamptz not null default now(),
 unique(branch_id,period_start,period_end),
 check(period_start=date_trunc('month',period_start)::date),
 check(period_end=(date_trunc('month',period_start)+interval '1 month - 1 day')::date)
);
create table if not exists public.payroll_records (
 id uuid primary key default gen_random_uuid(), payroll_period_id uuid not null references public.payroll_periods(id),
 employee_id uuid not null references public.employees(id), salary_structure_id uuid references public.salary_structures(id),
 calendar_days integer not null check(calendar_days between 28 and 31),
 monthly_gross numeric(12,2) not null default 0, unpaid_days numeric(6,2) not null default 0,
 lop_deduction numeric(12,2) not null default 0, overtime_earnings numeric(12,2) not null default 0,
 bonus_earnings numeric(12,2) not null default 0, other_earnings numeric(12,2) not null default 0,
 advance_recovery numeric(12,2) not null default 0, statutory_deductions numeric(12,2) not null default 0,
 other_deductions numeric(12,2) not null default 0, net_pay numeric(12,2) not null default 0,
 payment_status text not null default 'unpaid' check(payment_status in ('unpaid','partially_paid','paid')),
 calculation_snapshot jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(payroll_period_id,employee_id)
);
create table if not exists public.payroll_history (
 id uuid primary key default gen_random_uuid(), employee_id uuid not null references public.employees(id),
 employee_code text, employee_name text not null, payroll_month date not null,
 gross_earnings numeric(12,2) not null check(gross_earnings>=0),
 lop_deduction numeric(12,2) not null default 0 check(lop_deduction>=0),
 advance_recovery numeric(12,2) not null default 0 check(advance_recovery>=0),
 other_deductions numeric(12,2) not null default 0 check(other_deductions>=0),
 net_pay numeric(12,2) not null check(net_pay>=0), payment_date date, notes text,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(employee_id,payroll_month),
 check(payroll_month=date_trunc('month',payroll_month)::date)
);
create table if not exists public.payroll_adjustments (
 id uuid primary key default gen_random_uuid(), payroll_record_id uuid not null references public.payroll_records(id),
 adjustment_type text not null check(adjustment_type in ('earning','deduction')),
 description text not null, amount numeric(12,2) not null check(amount>=0),
 authorised_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.payroll_payments (
 id uuid primary key default gen_random_uuid(), payroll_record_id uuid not null references public.payroll_records(id),
 payment_date date not null, payment_mode text not null,
 transaction_reference text, amount numeric(12,2) not null check(amount>0),
 recorded_by uuid references public.profiles(id), created_at timestamptz not null default now()
);
create table if not exists public.audit_logs (
 id uuid primary key default gen_random_uuid(), actor_id uuid references public.profiles(id),
 entity_type text not null, entity_id uuid, action text not null,
 branch_id uuid references public.branches(id),
 before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);
alter table public.audit_logs
 add column if not exists branch_id uuid references public.branches(id);

create index if not exists idx_employees_status on public.employees(status);
create index if not exists idx_attendance_date on public.attendance_records(work_date);
create index if not exists idx_attendance_employee on public.attendance_records(employee_id,work_date);
create index if not exists idx_employee_advances_employee_date on public.employee_advances(employee_id,issue_date);
create index if not exists idx_advance_repayments_employee_month on public.advance_repayments(employee_id,payroll_month);
create index if not exists idx_payroll_period on public.payroll_records(payroll_period_id);
create index if not exists idx_payroll_history_month on public.payroll_history(payroll_month);

create or replace function public.has_branch_role(
 target_branch_id uuid, allowed_roles public.hr_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select exists (
  select 1 from public.profiles p
  join public.branches b on b.id = p.branch_id and b.is_active
  where p.id = auth.uid() and p.is_active
   and p.branch_id = target_branch_id and p.role = any(allowed_roles)
 );
$$;

create or replace function public.can_access_employee(
 target_employee_id uuid, allowed_roles public.hr_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select exists (
  select 1
  from public.employees e
  join public.profiles p on p.branch_id = e.branch_id
  join public.branches b on b.id = e.branch_id and b.is_active
  where e.id = target_employee_id and p.id = auth.uid()
   and p.is_active and p.role = any(allowed_roles)
 );
$$;

create or replace function public.can_access_payroll_period(
 target_period_id uuid, allowed_roles public.hr_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select exists (
  select 1
  from public.payroll_periods pp
  join public.profiles p on p.branch_id = pp.branch_id
  join public.branches b on b.id = pp.branch_id and b.is_active
  where pp.id = target_period_id and p.id = auth.uid()
   and p.is_active and p.role = any(allowed_roles)
 );
$$;

create or replace function public.can_access_payroll_record(
 target_record_id uuid, allowed_roles public.hr_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
 select exists (
  select 1
  from public.payroll_records pr
  join public.payroll_periods pp on pp.id = pr.payroll_period_id
  join public.employees e on e.id = pr.employee_id and e.branch_id = pp.branch_id
  join public.profiles p on p.branch_id = pp.branch_id
  join public.branches b on b.id = pp.branch_id and b.is_active
  where pr.id = target_record_id and p.id = auth.uid()
   and p.is_active and p.role = any(allowed_roles)
 );
$$;

revoke all on function public.has_branch_role(uuid, public.hr_role[]) from public, anon;
revoke all on function public.can_access_employee(uuid, public.hr_role[]) from public, anon;
revoke all on function public.can_access_payroll_period(uuid, public.hr_role[]) from public, anon;
revoke all on function public.can_access_payroll_record(uuid, public.hr_role[]) from public, anon;
grant execute on function public.has_branch_role(uuid, public.hr_role[]) to authenticated;
grant execute on function public.can_access_employee(uuid, public.hr_role[]) to authenticated;
grant execute on function public.can_access_payroll_period(uuid, public.hr_role[]) to authenticated;
grant execute on function public.can_access_payroll_record(uuid, public.hr_role[]) to authenticated;

create or replace view public.employee_directory
with (security_barrier = true)
as
select e.id, e.employee_code, e.first_name, e.last_name, e.phone, e.email,
 e.department, e.designation, e.date_of_joining, e.date_of_exit, e.status,
 e.created_at, e.updated_at
from public.employees e
where public.has_branch_role(e.branch_id, array['manager']::public.hr_role[]);
revoke all on public.employee_directory from public, anon;
revoke all on public.employee_directory from authenticated;
grant select on public.employee_directory to authenticated;

-- RLS scopes every row to the authenticated user's active profile and branch.
alter table public.branches enable row level security;
alter table public.profiles enable row level security;
alter table public.employees enable row level security;
alter table public.salary_structures enable row level security;
alter table public.attendance_records enable row level security;
alter table public.leave_records enable row level security;
alter table public.employee_advances enable row level security;
alter table public.advance_repayments enable row level security;
alter table public.overtime_records enable row level security;
alter table public.payroll_periods enable row level security;
alter table public.payroll_records enable row level security;
alter table public.payroll_history enable row level security;
alter table public.payroll_adjustments enable row level security;
alter table public.payroll_payments enable row level security;
alter table public.audit_logs enable row level security;

drop policy if exists branches_select_assigned on public.branches;
drop policy if exists profiles_select_self on public.profiles;
drop policy if exists employees_read_hr on public.employees;
drop policy if exists employees_insert_hr on public.employees;
drop policy if exists employees_update_hr on public.employees;
drop policy if exists salary_structures_read_hr on public.salary_structures;
drop policy if exists salary_structures_insert_hr on public.salary_structures;
drop policy if exists salary_structures_update_hr on public.salary_structures;
drop policy if exists attendance_records_branch_read on public.attendance_records;
drop policy if exists attendance_records_branch_insert on public.attendance_records;
drop policy if exists attendance_records_branch_update on public.attendance_records;
drop policy if exists leave_records_branch_read on public.leave_records;
drop policy if exists leave_records_branch_insert on public.leave_records;
drop policy if exists leave_records_branch_update on public.leave_records;
drop policy if exists employee_advances_read_hr on public.employee_advances;
drop policy if exists employee_advances_insert_hr on public.employee_advances;
drop policy if exists employee_advances_update_hr on public.employee_advances;
drop policy if exists advance_repayments_read_hr on public.advance_repayments;
drop policy if exists advance_repayments_insert_hr on public.advance_repayments;
drop policy if exists advance_repayments_update_hr on public.advance_repayments;
drop policy if exists overtime_records_read_hr on public.overtime_records;
drop policy if exists overtime_records_insert_hr on public.overtime_records;
drop policy if exists overtime_records_update_hr on public.overtime_records;
drop policy if exists payroll_periods_read_hr on public.payroll_periods;
drop policy if exists payroll_periods_insert_hr on public.payroll_periods;
drop policy if exists payroll_periods_update_hr on public.payroll_periods;
drop policy if exists payroll_records_read_hr on public.payroll_records;
drop policy if exists payroll_records_insert_hr on public.payroll_records;
drop policy if exists payroll_records_update_hr on public.payroll_records;
drop policy if exists payroll_history_read_hr on public.payroll_history;
drop policy if exists payroll_history_insert_hr on public.payroll_history;
drop policy if exists payroll_history_update_hr on public.payroll_history;
drop policy if exists payroll_adjustments_read_hr on public.payroll_adjustments;
drop policy if exists payroll_adjustments_insert_hr on public.payroll_adjustments;
drop policy if exists payroll_adjustments_update_hr on public.payroll_adjustments;
drop policy if exists payroll_payments_read_hr on public.payroll_payments;
drop policy if exists payroll_payments_insert_hr on public.payroll_payments;
drop policy if exists payroll_payments_update_hr on public.payroll_payments;
drop policy if exists audit_logs_branch_hr_read on public.audit_logs;

drop policy if exists branches_select_assigned on public.branches;
create policy branches_select_assigned on public.branches
 for select to authenticated
 using (public.has_branch_role(id, array['owner','admin','hr','manager','employee']::public.hr_role[]));

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
 for select to authenticated
 using (id = auth.uid());

drop policy if exists employees_read_hr on public.employees;
create policy employees_read_hr on public.employees
 for select to authenticated
 using (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));
drop policy if exists employees_insert_hr on public.employees;
create policy employees_insert_hr on public.employees
 for insert to authenticated
 with check (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));
drop policy if exists employees_update_hr on public.employees;
create policy employees_update_hr on public.employees
 for update to authenticated
 using (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists salary_structures_branch_hr on public.salary_structures;
drop policy if exists salary_structures_read_hr on public.salary_structures;
create policy salary_structures_read_hr on public.salary_structures
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy salary_structures_insert_hr on public.salary_structures
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy salary_structures_update_hr on public.salary_structures
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists attendance_records_branch_read on public.attendance_records;
create policy attendance_records_branch_read on public.attendance_records
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));
drop policy if exists attendance_records_branch_insert on public.attendance_records;
create policy attendance_records_branch_insert on public.attendance_records
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));
drop policy if exists attendance_records_branch_update on public.attendance_records;
create policy attendance_records_branch_update on public.attendance_records
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));

drop policy if exists leave_records_branch_read on public.leave_records;
create policy leave_records_branch_read on public.leave_records
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));
drop policy if exists leave_records_branch_insert on public.leave_records;
create policy leave_records_branch_insert on public.leave_records
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));
drop policy if exists leave_records_branch_update on public.leave_records;
create policy leave_records_branch_update on public.leave_records
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr','manager']::public.hr_role[]));

drop policy if exists employee_advances_branch_hr on public.employee_advances;
drop policy if exists employee_advances_read_hr on public.employee_advances;
create policy employee_advances_read_hr on public.employee_advances
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy employee_advances_insert_hr on public.employee_advances
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy employee_advances_update_hr on public.employee_advances
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists advance_repayments_branch_hr on public.advance_repayments;
drop policy if exists advance_repayments_read_hr on public.advance_repayments;
create policy advance_repayments_read_hr on public.advance_repayments
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy advance_repayments_insert_hr on public.advance_repayments
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy advance_repayments_update_hr on public.advance_repayments
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists overtime_records_branch_hr on public.overtime_records;
drop policy if exists overtime_records_read_hr on public.overtime_records;
create policy overtime_records_read_hr on public.overtime_records
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy overtime_records_insert_hr on public.overtime_records
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy overtime_records_update_hr on public.overtime_records
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists payroll_periods_branch_hr on public.payroll_periods;
drop policy if exists payroll_periods_read_hr on public.payroll_periods;
create policy payroll_periods_read_hr on public.payroll_periods
 for select to authenticated
 using (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_periods_insert_hr on public.payroll_periods
 for insert to authenticated
 with check (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_periods_update_hr on public.payroll_periods
 for update to authenticated
 using (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists payroll_records_branch_hr on public.payroll_records;
drop policy if exists payroll_records_read_hr on public.payroll_records;
create policy payroll_records_read_hr on public.payroll_records
 for select to authenticated
 using (public.can_access_payroll_period(payroll_period_id, array['owner','admin','hr']::public.hr_role[])
  and public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_records_insert_hr on public.payroll_records
 for insert to authenticated
 with check (public.can_access_payroll_period(payroll_period_id, array['owner','admin','hr']::public.hr_role[])
  and public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_records_update_hr on public.payroll_records
 for update to authenticated
 using (public.can_access_payroll_period(payroll_period_id, array['owner','admin','hr']::public.hr_role[])
  and public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_payroll_period(payroll_period_id, array['owner','admin','hr']::public.hr_role[])
  and public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists payroll_history_branch_hr on public.payroll_history;
drop policy if exists payroll_history_read_hr on public.payroll_history;
create policy payroll_history_read_hr on public.payroll_history
 for select to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_history_insert_hr on public.payroll_history
 for insert to authenticated
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_history_update_hr on public.payroll_history
 for update to authenticated
 using (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_employee(employee_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists payroll_adjustments_branch_hr on public.payroll_adjustments;
drop policy if exists payroll_adjustments_read_hr on public.payroll_adjustments;
create policy payroll_adjustments_read_hr on public.payroll_adjustments
 for select to authenticated
 using (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_adjustments_insert_hr on public.payroll_adjustments
 for insert to authenticated
 with check (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_adjustments_update_hr on public.payroll_adjustments
 for update to authenticated
 using (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists payroll_payments_branch_hr on public.payroll_payments;
drop policy if exists payroll_payments_read_hr on public.payroll_payments;
create policy payroll_payments_read_hr on public.payroll_payments
 for select to authenticated
 using (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_payments_insert_hr on public.payroll_payments
 for insert to authenticated
 with check (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));
create policy payroll_payments_update_hr on public.payroll_payments
 for update to authenticated
 using (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]))
 with check (public.can_access_payroll_record(payroll_record_id, array['owner','admin','hr']::public.hr_role[]));

drop policy if exists audit_logs_branch_hr_read on public.audit_logs;
create policy audit_logs_branch_hr_read on public.audit_logs
 for select to authenticated
 using (public.has_branch_role(branch_id, array['owner','admin','hr']::public.hr_role[]));

grant usage on schema public, auth to authenticated;
grant execute on function auth.uid() to authenticated;
revoke all on table
 public.branches, public.profiles, public.employees, public.salary_structures,
 public.attendance_records, public.leave_records, public.employee_advances,
 public.advance_repayments, public.overtime_records, public.payroll_periods,
 public.payroll_records, public.payroll_history, public.payroll_adjustments,
 public.payroll_payments, public.audit_logs
from public, anon, authenticated;
grant select on table
 public.branches, public.profiles, public.employees, public.salary_structures,
 public.attendance_records, public.leave_records, public.employee_advances,
 public.advance_repayments, public.overtime_records, public.payroll_periods,
 public.payroll_records, public.payroll_history, public.payroll_adjustments,
 public.payroll_payments, public.audit_logs
to authenticated;
grant insert, update on table
 public.employees, public.salary_structures, public.attendance_records,
 public.leave_records, public.employee_advances, public.advance_repayments,
 public.overtime_records, public.payroll_periods, public.payroll_records,
 public.payroll_history, public.payroll_adjustments, public.payroll_payments
to authenticated;

-- Bootstrap guidance:
-- 1. Create a branch and an auth user in Supabase Authentication.
-- 2. Insert the user's profile with role and branch_id; assign employee roles only after self-service linkage exists.
-- 3. Never expose the service-role key in frontend code.
