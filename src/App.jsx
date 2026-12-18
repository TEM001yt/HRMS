import React, { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, Users, CalendarCheck, Wallet, CalendarDays, FileSpreadsheet,
  Settings, Search, Bell, Download, Plus, Clock3, Menu, X, ChevronDown,
  CheckCircle2, AlertCircle, LogOut, RefreshCw, Cloud, WifiOff, Trash2,
  Pencil, Save, UserPlus, ClipboardList, FileText
} from "lucide-react";
import { supabase, cloudEnabled } from "./supabase";
import { createId, readLocal, writeLocal, queueOffline, getQueue } from "./storage";
import { fetchAllRows, mergePendingChanges, permittedSyncTables, syncPendingChanges } from "./cloudSync";
import { advanceLedgerForMonth, availableAdvanceBalance } from "./advances";
import { calculatePayroll, unpaidDaysFromAttendance } from "./payroll";

const restaurant = import.meta.env.VITE_RESTAURANT_NAME || "Your Restaurant";
const menu = [
  ["Overview", LayoutDashboard], ["Employees", Users], ["Attendance", CalendarCheck],
  ["Leave", CalendarDays], ["Advances", Wallet], ["Payroll", Wallet], ["Reports & Excel", FileSpreadsheet]
];
const departments = [
  "Management", "Kitchen", "Service", "Front Office", "Bar", "Housekeeping",
  "Accounts", "Human Resources", "Security", "Maintenance", "Delivery"
];
const designations = [
  "Restaurant Manager", "Assistant Manager", "Head Chef", "Sous Chef",
  "Chef de Partie", "Commis Chef", "Kitchen Helper", "Captain", "Steward",
  "Server", "Cashier", "Bartender", "Host / Hostess", "Housekeeping Attendant",
  "HR Executive", "Accountant", "Security Guard", "Maintenance Technician",
  "Delivery Executive"
];
const demo = {
  employees: [
    {id:"demo-1",employee_code:"EMP001",first_name:"Aarav",last_name:"Sharma",phone:"",email:"",department:"Kitchen",designation:"Head Chef",date_of_joining:"2024-01-15",status:"active",monthly_gross:32000},
    {id:"demo-2",employee_code:"EMP002",first_name:"Priya",last_name:"Nair",phone:"",email:"",department:"Management",designation:"Restaurant Manager",date_of_joining:"2023-10-01",status:"active",monthly_gross:38000},
    {id:"demo-3",employee_code:"EMP003",first_name:"Rahul",last_name:"Kumar",phone:"",email:"",department:"Service",designation:"Steward",date_of_joining:"2024-04-10",status:"active",monthly_gross:19000},
    {id:"demo-4",employee_code:"EMP004",first_name:"Meera",last_name:"Das",phone:"",email:"",department:"Front Office",designation:"Cashier",date_of_joining:"2024-06-01",status:"active",monthly_gross:22000}
  ],
  attendance: [],
  leaves: []
};
const today = () => new Date().toISOString().slice(0,10);
const currentMonth = () => new Date().toISOString().slice(0,7);
const previousMonth = () => {
  const [year,month] = currentMonth().split("-").map(Number);
  return new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
};
const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(n||0));
const initials = e => `${e.first_name?.[0]||""}${e.last_name?.[0]||""}`.toUpperCase();

export default function App() {
  const [page,setPage] = useState("Overview");
  const [employees,setEmployees] = useState(() => cloudEnabled ? [] : readLocal("employees", demo.employees));
  const [attendance,setAttendance] = useState(() => cloudEnabled ? [] : readLocal("attendance", demo.attendance));
  const [leaves,setLeaves] = useState(() => cloudEnabled ? [] : readLocal("leaves", demo.leaves));
  const [advances,setAdvances] = useState(() => cloudEnabled ? [] : readLocal("advances", []));
  const [advanceRecoveries,setAdvanceRecoveries] = useState(() => cloudEnabled ? [] : readLocal("advanceRecoveries", []));
  const [historicalPayroll,setHistoricalPayroll] = useState(() => cloudEnabled ? [] : readLocal("historicalPayroll", []));
  const [month,setMonth] = useState(currentMonth());
  const [historyMonthFilter,setHistoryMonthFilter] = useState("");
  const [recoveryDrafts,setRecoveryDrafts] = useState({});
  const [date,setDate] = useState(today());
  const [search,setSearch] = useState("");
  const [modal,setModal] = useState("");
  const [editing,setEditing] = useState(null);
  const [editingHistory,setEditingHistory] = useState(null);
  const [notice,setNotice] = useState("");
  const [online,setOnline] = useState(navigator.onLine);
  const [busy,setBusy] = useState(false);
  const [user,setUser] = useState(null);
  const [cloudProfile,setCloudProfile] = useState(null);
  const [branchName,setBranchName] = useState("");
  const [cloudLoading,setCloudLoading] = useState(cloudEnabled);
  const [cloudLoadError,setCloudLoadError] = useState("");
  const [cloudLoadedUserId,setCloudLoadedUserId] = useState(null);
  const [cloudReload,setCloudReload] = useState(0);
  const [login,setLogin] = useState({email:"",password:""});
  const [authReady,setAuthReady] = useState(!cloudEnabled);
  const [mobileNav,setMobileNav] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online",on); window.addEventListener("offline",off);
    return () => {window.removeEventListener("online",on);window.removeEventListener("offline",off);};
  }, []);
  useEffect(() => {
    if (cloudEnabled) return;
    writeLocal("employees",employees); writeLocal("attendance",attendance); writeLocal("leaves",leaves);
    writeLocal("advances",advances); writeLocal("advanceRecoveries",advanceRecoveries);
    writeLocal("historicalPayroll",historicalPayroll);
  }, [employees,attendance,leaves,advances,advanceRecoveries,historicalPayroll]);
  useEffect(() => {
    if (!cloudEnabled || !supabase) return;
    let active = true;
    supabase.auth.getSession().then(({data,error}) => {
      if (!active) return;
      if (error) setNotice(`Could not restore sign-in: ${error.message}`);
      setUser(data?.session?.user||null);
      setAuthReady(true);
    }).catch(error => {
      if (!active) return;
      setNotice(`Could not restore sign-in: ${error.message}`);
      setAuthReady(true);
    });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,session)=>setUser(session?.user||null));
    return () => {active = false;subscription.unsubscribe();};
  }, []);
  useEffect(() => {
    if (!cloudEnabled) return;
    setPage("Overview");
    setModal("");
    setEditing(null);
    setEditingHistory(null);
    setNotice("");
    setCloudProfile(null);
    setBranchName("");
    setCloudLoadError("");
    setCloudLoadedUserId(null);
  }, [user?.id]);

  useEffect(() => {
    if (!cloudEnabled || !supabase || !user) {
      setCloudLoading(false);
      setBusy(false);
      return;
    }
    if (!online) {
      if (cloudLoadedUserId === user.id) {
        setCloudLoading(false);
        return;
      }
      setCloudLoadError("Connect to the internet to load this account's branch data.");
      setCloudLoading(false);
      return;
    }

    let cancelled = false;
    setCloudLoading(true);
    setCloudLoadError("");
    setBusy(true);
    (async () => {
      try {
        const {data:profile,error:profileError} = await supabase
          .from("profiles")
          .select("id,full_name,role,branch_id,is_active")
          .eq("id",user.id)
          .maybeSingle();
        if (profileError) throw new Error(`Could not load your profile: ${profileError.message}`);
        if (!profile || !profile.is_active || !profile.branch_id) {
          throw new Error("Your account needs an active profile with an assigned branch. Ask your administrator to configure it.");
        }

        const {data:branch,error:branchError} = await supabase
          .from("branches")
          .select("id,name")
          .eq("id",profile.branch_id)
          .maybeSingle();
        if (branchError) throw new Error(`Could not load your branch: ${branchError.message}`);
        if (!branch) throw new Error("Your assigned branch is unavailable. Ask your administrator to check its access settings.");

        if (profile.role === "employee") {
          if (cancelled) return;
          setCloudProfile(profile);
          setBranchName(branch.name);
          setCloudLoadedUserId(user.id);
          setCloudLoading(false);
          return;
        }

        const allowedTables = permittedSyncTables(profile.role);
        let syncError = "";
        try {
          await syncPendingChanges(supabase,user.id,allowedTables);
        } catch (error) {
          syncError = error.message;
        }

        const [employeeRows,attendanceRows,leaveRows,advanceRows,recoveryRows,historyRows] = await Promise.all([
          fetchAllRows(supabase,profile.role==="manager"?"employee_directory":"employees"),
          fetchAllRows(supabase,"attendance_records"),
          fetchAllRows(supabase,"leave_records"),
          profile.role==="manager"?Promise.resolve([]):fetchAllRows(supabase,"employee_advances"),
          profile.role==="manager"?Promise.resolve([]):fetchAllRows(supabase,"advance_repayments"),
          profile.role==="manager"?Promise.resolve([]):fetchAllRows(supabase,"payroll_history")
        ]);
        if (cancelled) return;

        const pending = getQueue(user.id);
        const permittedPending = pending.filter(change=>allowedTables.includes(change.table));
        const snapshot = mergePendingChanges({
          employees:employeeRows,
          attendance:attendanceRows,
          leaves:leaveRows,
          advances:advanceRows,
          advanceRecoveries:recoveryRows,
          historicalPayroll:historyRows
        },permittedPending);
        setEmployees(snapshot.employees);
        setAttendance(snapshot.attendance);
        setLeaves(snapshot.leaves);
        setAdvances(snapshot.advances);
        setAdvanceRecoveries(snapshot.advanceRecoveries);
        setHistoricalPayroll(snapshot.historicalPayroll);
        setCloudProfile(profile);
        setBranchName(branch.name);
        setCloudLoadedUserId(user.id);
        if (syncError) setNotice(`Cloud data loaded. Pending changes need attention: ${syncError}`);
        else if (pending.length>permittedPending.length) setNotice("Some queued changes are unavailable to this account's role and were not synced.");
        setCloudLoading(false);
      } catch (error) {
        if (cancelled) return;
        setCloudLoadError(error.message);
        setCloudLoading(false);
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {cancelled = true;};
  },[user?.id,online,cloudReload]);

  async function syncQueue() {
    if (!cloudEnabled || !supabase || !user) return;
    if (!online) {
      setNotice("Connect to the internet before syncing queued changes.");
      return;
    }
    setBusy(true);
    try {
      const allowedTables = permittedSyncTables(cloudProfile?.role);
      const pending = getQueue(user.id);
      const deferredCount = pending.filter(change=>!allowedTables.includes(change.table)).length;
      const count = await syncPendingChanges(supabase,user.id,allowedTables);
      if (count) setNotice(`${count} queued change${count===1?"":"s"} synchronised to the cloud.`);
      else if (deferredCount) setNotice("Some queued changes are unavailable to this account's role and were not synced.");
      else setNotice("There are no queued changes for this account.");
      if (count) setCloudReload(value=>value+1);
    } catch (error) {
      setNotice(`Sync needs attention: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }
  async function signIn(e) {
    e.preventDefault();
    if (!supabase) {
      setNotice("Cloud login is not configured.");
      return;
    }
    setBusy(true);
    try {
      const {error} = await supabase.auth.signInWithPassword(login);
      if (error) setNotice(error.message);
    } catch (error) {
      setNotice(`Could not sign in: ${error.message}`);
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    if (!supabase) return;
    try {
      const {error} = await supabase.auth.signOut();
      if (error) {
        setNotice(`Could not sign out: ${error.message}`);
        return;
      }
      setUser(null);
    } catch (error) {
      setNotice(`Could not sign out: ${error.message}`);
    }
  }

  const attendanceToday = attendance.filter(a=>a.work_date===date);
  const morningStats=shiftAttendanceStats(attendanceToday,employees.length,"morning");
  const eveningStats=shiftAttendanceStats(attendanceToday,employees.length,"evening");
  const morningAttendanceCount=morningStats.recorded;
  const eveningAttendanceCount=eveningStats.recorded;
  const filteredEmployees = employees.filter(e => `${e.employee_code} ${e.first_name} ${e.last_name||""} ${e.department||""} ${e.designation||""}`.toLowerCase().includes(search.toLowerCase()));
  const [yearNum,monthNum] = month.split("-").map(Number);
  const monthStart=`${month}-01`;
  const advanceLedger=useMemo(()=>advanceLedgerForMonth(advances,advanceRecoveries,month),[advances,advanceRecoveries,month]);
  const payroll = useMemo(() => employees.filter(e=>e.status==="active").map(e=>{
    const records = attendance.filter(a=>a.employee_id===e.id && a.work_date?.startsWith(month));
    const unpaid = unpaidDaysFromAttendance(records);
    const payrollInput={monthlyGross:Number(e.monthly_gross||0),year:yearNum,monthZeroBased:monthNum-1,unpaidDays:unpaid};
    const baseCalc=calculatePayroll(payrollInput);
    const advanceRecovery=Number(advanceRecoveries.find(recovery=>recovery.employee_id===e.id&&recovery.payroll_month===monthStart)?.amount||0);
    const maxAdvanceRecovery=Math.min(availableAdvanceBalance(e.id,month,advances,advanceRecoveries),baseCalc.netPay);
    const employeeAdvances=advanceLedger.filter(advance=>advance.employee_id===e.id);
    const advanceAmount=employeeAdvances.reduce((total,advance)=>total+Number(advance.amount||0),0);
    const advanceOutstanding=employeeAdvances.reduce((total,advance)=>total+Number(advance.balance||0),0);
    const calc=calculatePayroll({...payrollInput,advanceRecovery});
    return {...e,...calc,employee_name:`${e.first_name} ${e.last_name||""}`.trim(),monthlyGross:Number(e.monthly_gross||0),advanceAmount,advanceOutstanding,advanceRecovery,maxAdvanceRecovery,overtime:0,bonus:0,otherDeductions:0,status:"Draft"};
  }),[employees,attendance,advanceRecoveries,advances,advanceLedger,month,monthStart,yearNum,monthNum]);
  const totalAdvances=advanceLedger.reduce((total,advance)=>total+Number(advance.amount||0),0);
  const totalAdvanceRecovered=advanceLedger.reduce((total,advance)=>total+Number(advance.recovered||0),0);
  const totalAdvanceBalance=advanceLedger.reduce((total,advance)=>total+Number(advance.balance||0),0);
  const filteredPayrollHistory=useMemo(()=>historicalPayroll
    .filter(record=>!historyMonthFilter||record.payroll_month?.startsWith(historyMonthFilter))
    .slice()
    .sort((a,b)=>b.payroll_month.localeCompare(a.payroll_month)||a.employee_name.localeCompare(b.employee_name)),
  [historicalPayroll,historyMonthFilter]);
  const isManager = cloudEnabled && cloudProfile?.role === "manager";
  const visibleMenu = isManager ? menu.filter(([label])=>["Overview","Employees","Attendance","Leave"].includes(label)) : menu;
  const queuedChangeCount = cloudEnabled && user ? getQueue(user.id).length : 0;

  async function persist(table, payload) {
    if (!cloudEnabled) {
      setNotice("Saved in this browser. Configure Supabase to share records across devices.");
      return;
    }
    if (!supabase || !user) {
      setNotice("Sign in before saving shared HR records.");
      return;
    }

    const queueForRetry = error => {
      const errorMessage = error?.message || String(error);
      try {
        queueOffline(table,"upsert",payload,user.id);
        setNotice(`Cloud save pending: ${errorMessage}. Use Sync now when connected.`);
      } catch (queueError) {
        setNotice(`Cloud save failed: ${errorMessage}. Offline queue failed: ${queueError.message}`);
      }
    };
    if (!online) {
      queueForRetry(new Error("No internet connection"));
      return;
    }

    try {
      const {error} = await supabase.from(table).upsert(payload);
      if (!error) return;
      if (error.status && error.status < 500) {
        setNotice(`Cloud rejected the save: ${error.message}`);
        setCloudReload(value=>value+1);
        return;
      }
      queueForRetry(error);
    } catch (error) {
      queueForRetry(error);
    }
  }
  async function saveEmployee(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const data = {
      id: editing?.id || createId(),
      employee_code: f.get("employee_code") || `EMP${String(employees.length+1).padStart(3,"0")}`,
      first_name:f.get("first_name"),last_name:f.get("last_name"),phone:f.get("phone"),
      email:f.get("email"),department:f.get("department"),designation:f.get("designation"),
      date_of_joining:f.get("date_of_joining"),status:f.get("status"),
      monthly_gross:Number(f.get("monthly_gross")||0),
      ...(cloudEnabled ? {branch_id:cloudProfile?.branch_id} : {})
    };
    setEmployees(old=>editing?old.map(x=>x.id===editing.id?data:x):[...old,data]);
    persist("employees",data); setModal("");setEditing(null);
    setNotice(editing?"Employee changes saved.":"Employee added.");
  }
  function saveAttendance(entries,workDate,shift) {
    const markedEmployees=employees.filter(employee=>entries[employee.id]?.[shift.status]);
    const records = markedEmployees.map(employee => {
      const existing = attendance.find(item=>item.employee_id===employee.id&&item.work_date===workDate);
      const entry = entries[employee.id];
      const legacyStatus=existing&&!existing.morning_status&&!existing.evening_status?existing.status:null;
      const morningStatus=shift.key==="morning"?entry.morning_status:existing?.morning_status||legacyStatus;
      const eveningStatus=shift.key==="evening"?entry.evening_status:existing?.evening_status||legacyStatus;
      const status=morningStatus&&eveningStatus?(morningStatus===eveningStatus?morningStatus:"half_day"):(morningStatus||eveningStatus);
      return {
        id:existing?.id||createId(),employee_id:employee.id,employee_code:employee.employee_code,
        employee_name:`${employee.first_name} ${employee.last_name||""}`.trim(),
        work_date:workDate,status,morning_status:morningStatus,evening_status:eveningStatus,
        check_in:shift.key==="morning"?entry.morning_check_in||null:existing?.check_in||null,
        check_out:shift.key==="morning"?entry.morning_check_out||null:existing?.check_out||null,
        evening_check_in:shift.key==="evening"?entry.evening_check_in||null:existing?.evening_check_in||null,
        evening_check_out:shift.key==="evening"?entry.evening_check_out||null:existing?.evening_check_out||null,
        notes:entry.notes||""
      };
    });
    const updatedKeys=new Set(records.map(record=>`${record.employee_id}:${record.work_date}`));
    setAttendance(old=>[...old.filter(item=>!updatedKeys.has(`${item.employee_id}:${item.work_date}`)),...records]);
    records.forEach(record=>persist("attendance_records",record));
    setDate(workDate);setModal("");setNotice(`${shift.label} attendance saved for ${records.length} employees.`);
  }
  function saveLeave(e) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    const employee = employees.find(x=>x.id===f.get("employee_id"));
    const data={id:createId(),employee_id:employee.id,employee_code:employee.employee_code,
      employee_name:`${employee.first_name} ${employee.last_name||""}`.trim(),leave_type:f.get("leave_type"),
      start_date:f.get("start_date"),end_date:f.get("end_date"),day_count:Number(f.get("day_count")),
      paid:f.get("paid")==="true",status:"pending",reason:f.get("reason")||""};
    setLeaves(old=>[data,...old]);persist("leave_records",data);setModal("");setNotice("Leave request recorded.");
  }
  function saveAdvance(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const employee = employees.find(item=>item.id===f.get("employee_id"));
    const amount = Number(f.get("amount"));
    if (!employee || !Number.isFinite(amount) || amount <= 0) {
      setNotice("Select an employee and enter an advance amount greater than zero.");
      return;
    }
    const data={
      id:createId(),employee_id:employee.id,employee_code:employee.employee_code,
      employee_name:`${employee.first_name} ${employee.last_name||""}`.trim(),
      amount,issue_date:f.get("issue_date"),notes:f.get("notes")||""
    };
    setAdvances(old=>[data,...old]);
    persist("employee_advances",data);
    setModal("");
    setNotice(`Advance of ${money(amount)} recorded for ${data.employee_name}.`);
  }
  function saveAdvanceRecoveries() {
    const changed=[];
    for (const employee of payroll) {
      if (!Object.prototype.hasOwnProperty.call(recoveryDrafts,employee.id)) continue;
      const existing=advanceRecoveries.find(recovery=>recovery.employee_id===employee.id&&recovery.payroll_month===monthStart);
      const amount=Number(recoveryDrafts[employee.id]||0);
      if (!Number.isFinite(amount)||amount<0) {
        setNotice(`Enter a valid recovery amount for ${employee.first_name} ${employee.last_name||""}.`);
        return;
      }
      if (amount>employee.maxAdvanceRecovery) {
        setNotice(`Recovery for ${employee.first_name} ${employee.last_name||""} cannot exceed ${money(employee.maxAdvanceRecovery)} for ${month}.`);
        return;
      }
      if (amount===0&&!existing) continue;
      if (existing&&Number(existing.amount)===amount) continue;
      changed.push({
        id:existing?.id||createId(),employee_id:employee.id,employee_code:employee.employee_code,
        employee_name:`${employee.first_name} ${employee.last_name||""}`.trim(),
        payroll_month:monthStart,amount
      });
    }
    if (!changed.length) {
      setRecoveryDrafts({});
      setNotice("There are no advance recovery changes to save.");
      return;
    }
    setAdvanceRecoveries(old=>[
      ...old.filter(recovery=>!changed.some(item=>item.employee_id===recovery.employee_id&&item.payroll_month===recovery.payroll_month)),
      ...changed
    ]);
    changed.forEach(recovery=>persist("advance_repayments",recovery));
    setRecoveryDrafts({});
    setNotice(`Advance recoveries for ${month} saved and included in the payroll preview.`);
  }
  function updateLeave(id,status) {
    const item=leaves.find(x=>x.id===id);if(!item)return;
    const updated={...item,status};setLeaves(old=>old.map(x=>x.id===id?updated:x));
    persist("leave_records",updated);
  }
  function saveHistoricalPayroll(e) {
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    const employee=employees.find(item=>item.id===f.get("employee_id"));
    const payrollMonth=f.get("payroll_month");
    if (!employee||!payrollMonth||payrollMonth>=currentMonth()) {
      setNotice("Select an employee and a payroll month before the current month.");
      return;
    }
    const amountFields=["gross_earnings","lop_deduction","advance_recovery","other_deductions","net_pay"];
    const amounts=Object.fromEntries(amountFields.map(field=>[field,Number(f.get(field))]));
    if (amountFields.some(field=>!Number.isFinite(amounts[field])||amounts[field]<0)) {
      setNotice("Enter valid non-negative amounts for all historical payroll fields.");
      return;
    }
    const duplicate=historicalPayroll.find(record=>
      record.employee_id===employee.id&&record.payroll_month===`${payrollMonth}-01`&&record.id!==editingHistory?.id
    );
    if (duplicate) {
      setNotice("A payroll history record already exists for this employee and month. Edit that record instead.");
      return;
    }
    const data={
      id:editingHistory?.id||createId(),employee_id:employee.id,employee_code:employee.employee_code,
      employee_name:`${employee.first_name} ${employee.last_name||""}`.trim(),
      payroll_month:`${payrollMonth}-01`,...amounts,
      payment_date:f.get("payment_date")||null,notes:f.get("notes")||""
    };
    setHistoricalPayroll(old=>editingHistory
      ?old.map(record=>record.id===editingHistory.id?data:record)
      :[data,...old]
    );
    persist("payroll_history",data);
    setModal("");
    setEditingHistory(null);
    setNotice(`Past payroll for ${data.employee_name} (${payrollMonth}) saved as entered.`);
  }
  async function downloadExcel() {
    try {
      const { exportWorkbook } = await import("./export.js");
      exportWorkbook({employees,attendance,leaves,advances,advanceRecoveries,historicalPayroll,payroll,month});
      setNotice("Excel workbook downloaded.");
    } catch (error) {
      setNotice(`Excel export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  function changePayrollMonth(value) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return;
    setMonth(value);
    setRecoveryDrafts({});
  }
  if (cloudEnabled && !authReady) return <div className="loading">Loading HRMS…</div>;
  if (cloudEnabled && !user) return <Login login={login} setLogin={setLogin} signIn={signIn} busy={busy} notice={notice} restaurant={restaurant}/>;
  if (cloudEnabled && user && cloudLoading) return <div className="loading">Loading your branch data…</div>;
  if (cloudEnabled && user && cloudLoadError) return <div className="loading" role="alert">
    <div><h2>Could not load shared HR data</h2><p>{cloudLoadError}</p>
      <button className="btn primary" onClick={()=>setCloudReload(value=>value+1)}>Try again</button>
      <button className="btn secondary" onClick={signOut}>Sign out</button>
    </div>
  </div>;
  if (cloudEnabled && user && cloudProfile?.role === "employee") return <div className="loading">
    <div><h2>Employee access is not enabled yet</h2><p>Your login is not linked to an employee record. Ask your administrator to configure employee self-service before using this account.</p>
      <button className="btn secondary" onClick={signOut}>Sign out</button>
    </div>
  </div>;

  return <div className="shell">
    <aside className={`sidebar ${mobileNav?"open":""}`}>
      <div className="brand"><div className="brand-mark">R</div><div><b>{restaurant.toUpperCase()}</b><small>PEOPLE MANAGEMENT</small></div><button className="mobile-close" onClick={()=>setMobileNav(false)}><X/></button></div>
      <div className="branch"><span className="live-dot"/><div><b>{branchName||"Local preview"}</b><small>{cloudProfile?`${cloudProfile.role} access`:"Primary branch"}</small></div><ChevronDown size={15}/></div>
      <div className="nav-caption">WORKSPACE</div>
      {visibleMenu.map(([label,Icon])=><button key={label} className={`nav-item ${page===label?"active":""}`} onClick={()=>{setPage(label);setMobileNav(false);}}><Icon size={18}/>{label}</button>)}
      <div className="side-bottom"><div className="connection"><span className={online?"online":"offline"}/>{online?"Internet connected":"Offline mode"}<small>{queuedChangeCount} queued changes</small></div>{cloudEnabled&&<><button className="nav-item" onClick={syncQueue} disabled={busy}><RefreshCw size={17}/>Sync now</button><button className="nav-item" onClick={signOut}><LogOut size={17}/>Sign out</button></>}<div className="profile"><div className="avatar">HR</div><div><b>{user?.email||"Local HR user"}</b><small>{cloudProfile?.role||"Local preview"}</small></div></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="menu-btn" onClick={()=>setMobileNav(true)}><Menu/></button><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div><div className="top-right"><span className="mode"><span className={online?"online":"offline"}/>{cloudEnabled&&user?"Cloud account": "Local preview"}</span><button className="bell"><Bell size={18}/></button><div className="avatar">HR</div></div></header>
      <div className="content">
        <div className="page-head"><div><div className="eyebrow">RESTAURANT OPERATIONS / {page.toUpperCase()}</div><h1>{page==="Overview"?"Workforce overview":page}</h1><p>{page==="Overview"?"Manage your people, attendance and payroll in one place.":`Manage ${page.toLowerCase()} records and workflows.`}</p></div><div className="head-actions">{!isManager&&<button className="btn secondary" onClick={downloadExcel}><Download size={16}/> Excel export</button>}{page==="Employees"&&!isManager&&<button className="btn primary" onClick={()=>{setEditing(null);setModal("employee");}}><Plus size={16}/> Add employee</button>}{page==="Attendance"&&<button className="btn primary" onClick={()=>setModal("attendance")}><Plus size={16}/> Enter attendance</button>}{page==="Leave"&&<button className="btn primary" onClick={()=>setModal("leave")}><Plus size={16}/> Add leave</button>}{page==="Advances"&&<button className="btn primary" onClick={()=>setModal("advance")}><Plus size={16}/> Give advance</button>}</div></div>
        {notice&&<div className="notice"><AlertCircle size={16}/><span>{notice}</span><button onClick={()=>setNotice("")}>×</button></div>}
        {page==="Overview"&&<><div className="stats">
          <Stat label="Active employees" value={employees.filter(e=>e.status==="active").length} icon={Users} foot="Employee register"/>
          <Stat label="Morning present" value={morningStats.present} icon={CalendarCheck} foot={`${date} attendance`}/>
          <Stat label="Evening present" value={eveningStats.present} icon={Clock3} foot={`${date} attendance`}/>
          {!isManager&&<Stat label="Monthly net payroll" value={money(payroll.reduce((s,p)=>s+p.netPay,0))} icon={Wallet} foot={month}/>}
        </div>
        <div className="shift-dashboard-controls"><div><div className="eyebrow">ATTENDANCE SNAPSHOT</div><h2>Shift attendance</h2><p>Separate daily summaries for morning and evening.</p></div><label className="field">Work date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>
        <div className="shift-dashboard-grid">
          <ShiftDashboardCard title="Morning shift" hours="7:30 AM–11:00 AM" stats={morningStats} onOpen={()=>setPage("Attendance")}/>
          <ShiftDashboardCard title="Evening shift" hours="4:30 PM–9:00 PM" stats={eveningStats} onOpen={()=>setPage("Attendance")}/>
        </div>
        {!isManager&&<section className="panel"><PanelHead title="Payroll preview" sub="Calendar-day salary calculation"/><div className="payroll-total">{money(payroll.reduce((s,p)=>s+p.netPay,0))}</div><p className="muted">Estimated net pay for {month}. Review approved attendance and deductions before approval.</p><button className="link-btn" onClick={()=>setPage("Payroll")}>Review payroll →</button></section>}
        <section className="panel"><PanelHead title="Employee directory" sub="Recently added employee records"/><EmployeeTable rows={employees.slice(0,5)} showSalary={!isManager} onEdit={isManager?undefined:e=>{setEditing(e);setModal("employee");}}/></section></>}
        {page==="Employees"&&<section className="panel"><PanelHead title="Employee master" sub={isManager?"Employee directory":"Employee profiles and monthly gross salary"}/><div className="table-tools"><div className="search"><Search size={16}/><input placeholder="Search name, ID, department…" value={search} onChange={e=>setSearch(e.target.value)}/></div><span>{filteredEmployees.length} employees</span></div><EmployeeTable rows={filteredEmployees} showSalary={!isManager} onEdit={isManager?undefined:e=>{setEditing(e);setModal("employee");}}/></section>}
        {page==="Attendance"&&<section className="panel"><PanelHead title="Daily attendance register" sub="Record attendance independently for the morning and evening shifts"/><div className="table-tools"><input type="date" value={date} onChange={e=>setDate(e.target.value)}/><span>Morning {morningAttendanceCount}/{employees.length} · Evening {eveningAttendanceCount}/{employees.length}</span></div><div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>MORNING STATUS</th><th>MORNING IN</th><th>MORNING OUT</th><th>EVENING STATUS</th><th>EVENING IN</th><th>EVENING OUT</th><th>NOTES</th><th></th></tr></thead><tbody>{employees.map(e=>{const a=attendance.find(x=>x.employee_id===e.id&&x.work_date===date);const hasShiftStatuses=Boolean(a?.morning_status||a?.evening_status);const morningStatus=a?.morning_status||(hasShiftStatuses?null:a?.status);const eveningStatus=a?.evening_status||(hasShiftStatuses?null:a?.status);return <tr key={e.id}><td><Person e={e}/></td><td><span className={`pill ${morningStatus||"pending"}`}>{morningStatus?.replace("_"," ")||"Not entered"}</span></td><td>{a?.check_in||"—"}</td><td>{a?.check_out||"—"}</td><td><span className={`pill ${eveningStatus||"pending"}`}>{eveningStatus?.replace("_"," ")||"Not entered"}</span></td><td>{a?.evening_check_in||"—"}</td><td>{a?.evening_check_out||"—"}</td><td>{a?.notes||"—"}</td><td><button className="edit-btn" onClick={()=>setModal("attendance")}>Edit</button></td></tr>})}</tbody></table></div></section>}
        {page==="Leave"&&<section className="panel"><PanelHead title="Leave register" sub="Review paid and unpaid leave requests"/><div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>TYPE</th><th>DATES</th><th>DAYS</th><th>PAID</th><th>STATUS / ACTION</th></tr></thead><tbody>{leaves.map(l=><tr key={l.id}><td>{l.employee_name}</td><td>{l.leave_type}</td><td>{l.start_date} – {l.end_date}</td><td>{l.day_count}</td><td>{l.paid?"Yes":"No"}</td><td>{l.status==="pending"?<div className="actions"><button className="tiny approve" onClick={()=>updateLeave(l.id,"approved")}>Approve</button><button className="tiny reject" onClick={()=>updateLeave(l.id,"rejected")}>Reject</button></div>:<span className={`pill ${l.status}`}>{l.status}</span>}</td></tr>)}</tbody></table>{!leaves.length&&<div className="empty">No leave records yet.</div>}</div></section>}
        {page==="Advances"&&<>
          <div className="table-tools advance-period"><label>Balance through <input type="month" value={month} onChange={e=>changePayrollMonth(e.target.value)}/></label><button className="btn secondary" onClick={()=>setPage("Payroll")}>Set payroll recovery →</button></div>
          <div className="stats advance-stats">
            <Stat label="Total advances" value={money(totalAdvances)} icon={Wallet} foot={`Issued through ${month}`}/>
            <Stat label="Recovered" value={money(totalAdvanceRecovered)} icon={CheckCircle2} foot={`Payroll recoveries through ${month}`}/>
            <Stat label="Outstanding" value={money(totalAdvanceBalance)} icon={ClipboardList} foot={`Balance through ${month}`}/>
          </div>
          <section className="panel"><PanelHead title="Employee advance register" sub="Recoveries saved in Payroll reduce each employee's outstanding balance."/><div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>ISSUE DATE</th><th>ADVANCE</th><th>RECOVERED</th><th>OUTSTANDING</th><th>NOTES</th></tr></thead><tbody>{advanceLedger.map(advance=><tr key={advance.id}><td>{advance.employee_name}</td><td>{advance.issue_date}</td><td>{money(advance.amount)}</td><td>{money(advance.recovered)}</td><td><b>{money(advance.balance)}</b></td><td>{advance.notes||"—"}</td></tr>)}</tbody></table>{!advanceLedger.length&&<div className="empty">No advances recorded through this month.</div>}</div></section>
        </>}
        {page==="Payroll"&&<>
          <section className="panel payroll-controls">
            <div><label>PAYROLL MONTH</label><input type="month" value={month} onChange={e=>changePayrollMonth(e.target.value)}/></div>
            <div className="formula-note"><CheckCircle2 size={16}/> Daily rate = monthly gross ÷ calendar days in month</div>
            <button className="btn secondary" onClick={saveAdvanceRecoveries}><Save size={15}/> Save recoveries</button>
            <button className="btn secondary" onClick={downloadExcel}><Download size={15}/> Export payroll</button>
          </section>
          <div className="stats"><Stat label="Gross earnings" value={money(payroll.reduce((s,p)=>s+p.grossEarnings,0))} icon={Wallet} foot="Before deductions"/><Stat label="LOP deductions" value={money(payroll.reduce((s,p)=>s+p.lopDeduction,0))} icon={ClipboardList} foot="Approved unpaid days only"/><Stat label="Net payable" value={money(payroll.reduce((s,p)=>s+p.netPay,0))} icon={CheckCircle2} foot="Draft calculation"/><Stat label="Employees" value={payroll.length} icon={Users} foot="Active employees"/></div>
          <section className="panel">
            <PanelHead title="Monthly payroll register" sub="Enter each employee's recovery and select Save recoveries to deduct it from this month's payroll preview."/>
            <div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>MONTHLY GROSS</th><th>CALENDAR DAYS</th><th>UNPAID DAYS</th><th>LOP DEDUCTION</th><th>ADVANCE AMOUNT</th><th>ADVANCE RECOVERY</th><th>NET PAY</th></tr></thead><tbody>{payroll.map(p=><tr key={p.id}><td><Person e={p}/></td><td>{money(p.monthlyGross)}</td><td>{p.calendarDays}</td><td>{p.unpaidDays}</td><td className="negative">{money(p.lopDeduction)}</td><td><div className="payroll-advance-amount"><b>{money(p.advanceAmount)}</b><small>Outstanding: {money(p.advanceOutstanding)}</small></div></td><td><label className="recovery-input"><input aria-label={`Advance recovery for ${p.first_name} ${p.last_name||""}`} type="number" min="0" max={p.maxAdvanceRecovery} step=".01" value={Object.prototype.hasOwnProperty.call(recoveryDrafts,p.id)?recoveryDrafts[p.id]:p.advanceRecovery} onChange={e=>setRecoveryDrafts(old=>({...old,[p.id]:e.target.value}))}/><small>Maximum this month: {money(p.maxAdvanceRecovery)}</small>{p.advanceRecovery>p.maxAdvanceRecovery&&<small className="negative">Saved amount exceeds current limit. Update and save.</small>}</label></td><td><b>{money(p.netPay)}</b></td></tr>)}</tbody></table></div>
            <div className="warning">Payroll is a draft preview. Recoveries are recorded per employee and month, but this starter does not finalize payroll, calculate statutory deductions, generate payslips, or execute payments.</div>
          </section>
          <section className="panel">
            <div className="history-panel-head">
              <div><h2>Past payroll history</h2><p>Store actual payroll figures for previous months.</p></div>
              <button className="btn primary" onClick={()=>{setEditingHistory(null);setModal("historical-payroll");}}><Plus size={15}/> Add past payroll</button>
            </div>
            <div className="table-tools history-filter"><label>Filter by month<input type="month" value={historyMonthFilter} onChange={e=>setHistoryMonthFilter(e.target.value)}/></label><span>Historical figures are saved as entered, not recalculated.</span></div>
            <div className="table-wrap">
              <table><thead><tr><th>EMPLOYEE</th><th>PAYROLL MONTH</th><th>GROSS EARNINGS</th><th>LOP DEDUCTION</th><th>ADVANCE RECOVERY</th><th>OTHER DEDUCTIONS</th><th>NET PAY</th><th>PAYMENT DATE</th><th>NOTES</th><th></th></tr></thead>
                <tbody>{filteredPayrollHistory.map(record=><tr key={record.id}><td>{record.employee_name}</td><td>{record.payroll_month.slice(0,7)}</td><td>{money(record.gross_earnings)}</td><td>{money(record.lop_deduction)}</td><td>{money(record.advance_recovery)}</td><td>{money(record.other_deductions)}</td><td><b>{money(record.net_pay)}</b></td><td>{record.payment_date||"—"}</td><td>{record.notes||"—"}</td><td><button className="edit-btn" aria-label={`Edit past payroll for ${record.employee_name} ${record.payroll_month.slice(0,7)}`} onClick={()=>{setEditingHistory(record);setModal("historical-payroll");}}><Pencil size={14}/></button></td></tr>)}</tbody>
              </table>
              {!filteredPayrollHistory.length&&<div className="empty">{historyMonthFilter?"No history for the selected month.":"No past payroll records entered yet."}</div>}
            </div>
          </section>
        </>}
        {page==="Reports & Excel"&&<section className="panel report-box"><div className="report-icon"><FileSpreadsheet size={30}/></div><h2>Excel reporting centre</h2><p>Download one workbook containing employee master, attendance, leave, advances, recoveries, past payroll history and the selected month's payroll preview.</p><input type="month" value={month} onChange={e=>changePayrollMonth(e.target.value)}/><button className="btn primary" onClick={downloadExcel}><Download size={16}/> Download Excel workbook</button><small>Export is generated in your browser. For automated shared Excel synchronisation, configure cloud database and scheduled server-side exports.</small></section>}
      </div>
    </main>
    {modal==="historical-payroll"&&<Modal title={editingHistory?"Edit past payroll":"Add past payroll"} close={()=>{setModal("");setEditingHistory(null);}}><form onSubmit={saveHistoricalPayroll} className="form-grid">
      <div className="warning history-warning">Enter the actual figures from the old payroll record. These values are stored as entered and do not recalculate the current payroll preview.</div>
      <Field label="Employee" required><select name="employee_id" required defaultValue={editingHistory?.employee_id||""}><option value="" disabled>Select employee</option>{employees.map(employee=><option value={employee.id} key={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name||""}</option>)}</select></Field>
      <Field label="Payroll month" required><input name="payroll_month" type="month" required max={previousMonth()} defaultValue={editingHistory?.payroll_month?.slice(0,7)||""}/></Field>
      <Field label="Gross earnings (₹)" required><input name="gross_earnings" type="number" min="0" step=".01" required defaultValue={editingHistory?.gross_earnings??""}/></Field>
      <Field label="LOP deduction (₹)" required><input name="lop_deduction" type="number" min="0" step=".01" required defaultValue={editingHistory?.lop_deduction??""}/></Field>
      <Field label="Advance recovery (₹)" required><input name="advance_recovery" type="number" min="0" step=".01" required defaultValue={editingHistory?.advance_recovery??""}/></Field>
      <Field label="Other deductions (₹)" required><input name="other_deductions" type="number" min="0" step=".01" required defaultValue={editingHistory?.other_deductions??""}/></Field>
      <Field label="Actual net pay (₹)" required><input name="net_pay" type="number" min="0" step=".01" required defaultValue={editingHistory?.net_pay??""}/></Field>
      <Field label="Payment date"><input name="payment_date" type="date" defaultValue={editingHistory?.payment_date||""}/></Field>
      <Field label="Notes"><input name="notes" defaultValue={editingHistory?.notes||""} placeholder="Optional"/></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={()=>{setModal("");setEditingHistory(null);}}>Cancel</button><button className="btn primary"><Save size={15}/> Save historical payroll</button></div>
    </form></Modal>}
    {modal==="advance"&&<Modal title="Give employee advance" close={()=>setModal("")}><form onSubmit={saveAdvance} className="form-grid">
      {employees.length?<>
        <Field label="Employee" required><select name="employee_id" required defaultValue=""><option value="" disabled>Select employee</option>{employees.map(employee=><option value={employee.id} key={employee.id}>{employee.employee_code} — {employee.first_name} {employee.last_name||""}</option>)}</select></Field>
        <Field label="Advance amount (₹)" required><input name="amount" type="number" min=".01" step=".01" required/></Field>
        <Field label="Date given" required><input name="issue_date" type="date" required defaultValue={today()}/></Field>
        <Field label="Notes"><input name="notes" placeholder="Optional reason or reference"/></Field>
        <div className="modal-actions"><button type="button" className="btn secondary" onClick={()=>setModal("")}>Cancel</button><button className="btn primary"><Save size={15}/> Save advance</button></div>
      </>:<><div className="empty">Add an employee before recording an advance.</div><div className="modal-actions"><button type="button" className="btn secondary" onClick={()=>setModal("")}>Close</button></div></>}
    </form></Modal>}
    {modal==="employee"&&<Modal title={editing?"Edit employee":"Add employee"} close={()=>{setModal("");setEditing(null);}}><form onSubmit={saveEmployee} className="form-grid">
      <Field label="Employee ID"><input name="employee_code" defaultValue={editing?.employee_code} placeholder="Auto-generated if blank"/></Field>
      <Field label="First name" required><input name="first_name" required defaultValue={editing?.first_name}/></Field>
      <Field label="Last name"><input name="last_name" defaultValue={editing?.last_name}/></Field>
      <Field label="Phone"><input name="phone" defaultValue={editing?.phone}/></Field>
      <Field label="Email"><input name="email" type="email" defaultValue={editing?.email}/></Field>
      <Field label="Department"><select name="department" defaultValue={editing?.department||""}><option value="">Select department</option>{editing?.department&&!departments.includes(editing.department)&&<option value={editing.department}>{editing.department}</option>}{departments.map(option=><option value={option} key={option}>{option}</option>)}</select></Field>
      <Field label="Designation"><select name="designation" defaultValue={editing?.designation||""}><option value="">Select designation</option>{editing?.designation&&!designations.includes(editing.designation)&&<option value={editing.designation}>{editing.designation}</option>}{designations.map(option=><option value={option} key={option}>{option}</option>)}</select></Field>
      <Field label="Joining date" required><input name="date_of_joining" type="date" required defaultValue={editing?.date_of_joining||today()}/></Field>
      <Field label="Monthly gross salary (₹)" required><input name="monthly_gross" type="number" min="0" step=".01" required defaultValue={editing?.monthly_gross}/></Field>
      <Field label="Employment status"><select name="status" defaultValue={editing?.status||"active"}><option value="active">Active</option><option value="inactive">Inactive</option><option value="terminated">Terminated</option></select></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={()=>setModal("")}>Cancel</button><button className="btn primary"><Save size={15}/> Save employee</button></div>
    </form></Modal>}
    {modal==="attendance"&&<Modal title="Enter attendance" className="attendance-modal" close={()=>setModal("")}>
      <AttendanceForm employees={employees} attendance={attendance} date={date} onSave={saveAttendance} onCancel={()=>setModal("")}/>
    </Modal>}
    {modal==="leave"&&<Modal title="Record leave" close={()=>setModal("")}><form onSubmit={saveLeave} className="form-grid">
      <Field label="Employee" required><select name="employee_id" required>{employees.map(e=><option value={e.id} key={e.id}>{e.employee_code} — {e.first_name} {e.last_name}</option>)}</select></Field>
      <Field label="Leave type"><select name="leave_type"><option>Casual</option><option>Sick</option><option>Emergency</option><option>Other</option></select></Field>
      <Field label="Start date" required><input name="start_date" type="date" required/></Field>
      <Field label="End date" required><input name="end_date" type="date" required/></Field>
      <Field label="Number of leave days" required><input name="day_count" type="number" min=".5" step=".5" required/></Field>
      <Field label="Paid or unpaid"><select name="paid"><option value="true">Paid leave</option><option value="false">Unpaid leave</option></select></Field>
      <Field label="Reason"><input name="reason"/></Field>
      <div className="modal-actions"><button type="button" className="btn secondary" onClick={()=>setModal("")}>Cancel</button><button className="btn primary"><Save size={15}/> Save leave</button></div>
    </form></Modal>}
  </div>;
}

function Login({login,setLogin,signIn,busy,notice,restaurant}){return <div className="login-page"><form className="login-card" onSubmit={signIn}><div className="brand-mark big">R</div><div className="eyebrow">RESTAURANT HRMS</div><h1>{restaurant}</h1><p>Sign in to your HR management workspace.</p>{notice&&<div className="warning">{notice}</div>}<label>Email address<input type="email" required value={login.email} onChange={e=>setLogin({...login,email:e.target.value})}/></label><label>Password<input type="password" required value={login.password} onChange={e=>setLogin({...login,password:e.target.value})}/></label><button className="btn primary full" disabled={busy}>{busy?"Signing in…":"Sign in"}</button><small>Authentication is provided by your configured Supabase project.</small></form></div>}
function Stat({label,value,icon:Icon,foot}){return <div className="stat"><div className="stat-head"><span>{label}</span><i><Icon size={18}/></i></div><strong>{value}</strong><small>{foot}</small></div>}
function shiftAttendanceStats(records,employeeCount,shift){
  const statusKey=`${shift}_status`;
  const statuses=records.map(record=>record[statusKey]||(!record.morning_status&&!record.evening_status?record.status:null)).filter(Boolean);
  const absent=statuses.filter(status=>status==="absent"||status==="unpaid_leave").length;
  return {
    present:statuses.filter(status=>status==="present").length,
    absent,
    other:statuses.length-absent-statuses.filter(status=>status==="present").length,
    recorded:statuses.length,
    notEntered:Math.max(0,employeeCount-statuses.length)
  };
}
function ShiftDashboardCard({title,hours,stats,onOpen}){
  return <section className="panel shift-dashboard-card">
    <div className="shift-dashboard-card-head"><div><h2>{title}</h2><p>{hours}</p></div><CalendarCheck size={18}/></div>
    <div className="mini-stats shift-dashboard-stats">
      <div><b>{stats.present}</b><small>Present</small></div>
      <div><b>{stats.absent}</b><small>Absent / unpaid</small></div>
      <div><b>{stats.other}</b><small>Leave / other</small></div>
      <div><b>{stats.notEntered}</b><small>Not entered</small></div>
    </div>
    <button className="link-btn" onClick={onOpen}>Open attendance →</button>
  </section>;
}
function PanelHead({title,sub}){return <div className="panel-head"><div><h2>{title}</h2><p>{sub}</p></div></div>}
function Person({e}){return <div className="person"><div className="avatar small">{initials(e)}</div><div><b>{e.first_name} {e.last_name}</b><small>{e.employee_code}</small></div></div>}
function EmployeeTable({rows,onEdit,showSalary=true}){return <div className="table-wrap"><table><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT</th><th>DESIGNATION</th>{showSalary&&<th>MONTHLY GROSS</th>}<th>STATUS</th>{onEdit&&<th></th>}</tr></thead><tbody>{rows.map(e=><tr key={e.id}><td><Person e={e}/></td><td>{e.department}</td><td>{e.designation}</td>{showSalary&&<td>{money(e.monthly_gross)}</td>}<td><span className={`pill ${e.status}`}>{e.status}</span></td>{onEdit&&<td><button className="edit-btn" onClick={()=>onEdit(e)}><Pencil size={14}/></button></td>}</tr>)}</tbody></table>{!rows.length&&<div className="empty">No employee records found.</div>}</div>}
function Modal({title,close,children,className=""}){return <div className="backdrop" onMouseDown={close}><div className={`modal ${className}`} onMouseDown={e=>e.stopPropagation()}><div className="modal-head"><h2>{title}</h2><button className="close-btn" onClick={close}><X/></button></div>{children}</div></div>}
function AttendanceForm({employees,attendance,date,onSave,onCancel}){
  const [workDate,setWorkDate]=useState(date);
  const buildEntries=selectedDate=>Object.fromEntries(employees.map(employee=>{
    const record=attendance.find(item=>item.employee_id===employee.id&&item.work_date===selectedDate);
    const legacyStatus=record&&!record.morning_status&&!record.evening_status?record.status||"":"";
    return [employee.id,{
      morning_status:record?.morning_status||legacyStatus,
      evening_status:record?.evening_status||legacyStatus,
      morning_check_in:record?.check_in||"07:30",
      morning_check_out:record?.check_out||"11:00",
      evening_check_in:record?.evening_check_in||"16:30",
      evening_check_out:record?.evening_check_out||"21:00",
      notes:record?.notes||""
    }];
  }));
  const [entries,setEntries]=useState(()=>buildEntries(date));
  const [error,setError]=useState("");
  function updateEntry(employeeId,field,value){
    setEntries(current=>({...current,[employeeId]:{...current[employeeId],[field]:value}}));
    setError("");
  }
  function saveShift(shift){
    if(!workDate){setError("Select a work date before saving attendance.");return;}
    const marked=employees.filter(employee=>entries[employee.id]?.[shift.status]);
    if(!marked.length){setError(`Select a status for at least one employee in the ${shift.label.toLowerCase()} before saving.`);return;}
    setError("");
    onSave(entries,workDate,shift);
  }
  const shifts=[
    {key:"morning",label:"Morning shift",hours:"7:30 AM–11:00 AM",status:"morning_status",checkIn:"morning_check_in",checkOut:"morning_check_out"},
    {key:"evening",label:"Evening shift",hours:"4:30 PM–9:00 PM",status:"evening_status",checkIn:"evening_check_in",checkOut:"evening_check_out"}
  ];
  return <div>
    <div className="attendance-controls">
      <label className="field">Work date<input type="date" value={workDate} onChange={e=>{setWorkDate(e.target.value);setEntries(buildEntries(e.target.value));setError("");}}/></label>
      <p>Set attendance separately for each shift. Default times: Morning 7:30 AM–11:00 AM; Evening 4:30 PM–9:00 PM.</p>
    </div>
    {employees.length?
      <>
        <div className="table-wrap attendance-entry-wrap">
          <table className="attendance-entry-table">
            <thead>
              <tr>
                <th rowSpan="2">Employee</th>
                {shifts.map(shift=><th key={shift.key} colSpan="3">{shift.label}<span>{shift.hours}</span></th>)}
                <th rowSpan="2">Daily notes</th>
              </tr>
              <tr>
                {shifts.map(shift=><React.Fragment key={shift.key}><th>Status</th><th>Check-in</th><th>Check-out</th></React.Fragment>)}
              </tr>
            </thead>
            <tbody>
          {employees.map(employee=>{
            const entry=entries[employee.id]||{};
            return <tr key={employee.id}>
              <td><Person e={employee}/></td>
                {shifts.map(shift=>{
                  const status=entry[shift.status]||"";
                  const otherStatus=["half_day","paid_leave","unpaid_leave","weekly_off","holiday"].includes(status)?status:"";
                  return <React.Fragment key={shift.key}>
                    <td>
                      <div className="attendance-status-controls">
                      <label className="attendance-choice"><input type="checkbox" aria-label={`Mark ${employee.first_name} ${employee.last_name||""} present for ${shift.label}`} checked={status==="present"} onChange={e=>updateEntry(employee.id,shift.status,e.target.checked?"present":"")}/><span>Present</span></label>
                      <label className="attendance-choice"><input type="checkbox" aria-label={`Mark ${employee.first_name} ${employee.last_name||""} absent for ${shift.label}`} checked={status==="absent"} onChange={e=>updateEntry(employee.id,shift.status,e.target.checked?"absent":"")}/><span>Absent</span></label>
                      <select aria-label={`Other status for ${employee.first_name} ${employee.last_name||""} in ${shift.label}`} value={otherStatus} onChange={e=>updateEntry(employee.id,shift.status,e.target.value)}><option value="">Other status</option><option value="half_day">Half day</option><option value="paid_leave">Paid leave</option><option value="unpaid_leave">Unpaid leave</option><option value="weekly_off">Weekly off</option><option value="holiday">Holiday</option></select>
                      </div>
                    </td>
                    <td><input type="time" aria-label={`${shift.label} check-in for ${employee.first_name} ${employee.last_name||""}`} value={entry[shift.checkIn]||""} onChange={e=>updateEntry(employee.id,shift.checkIn,e.target.value)}/></td>
                    <td><input type="time" aria-label={`${shift.label} check-out for ${employee.first_name} ${employee.last_name||""}`} value={entry[shift.checkOut]||""} onChange={e=>updateEntry(employee.id,shift.checkOut,e.target.value)}/></td>
                  </React.Fragment>;
                })}
              <td><input type="text" aria-label={`Attendance notes for ${employee.first_name} ${employee.last_name||""}`} placeholder="Optional" value={entry.notes||""} onChange={e=>updateEntry(employee.id,"notes",e.target.value)}/></td>
            </tr>;
          })}
            </tbody>
          </table>
        </div>
        {error&&<div className="warning" role="alert">{error}</div>}
        <p className="attendance-save-hint">Only employees with a selected status are saved. Unmarked employees remain unentered.</p>
        <div className="attendance-save-actions">
          {shifts.map(shift=>{
            const markedCount=employees.filter(employee=>entries[employee.id]?.[shift.status]).length;
            return <button type="button" className="btn primary" key={shift.key} onClick={()=>saveShift(shift)}><Save size={15}/> Save {shift.label} ({markedCount})</button>;
          })}
        </div>
      </>:<div className="empty">Add employees before entering attendance.</div>
    }
    <div className="modal-actions"><button type="button" className="btn secondary" onClick={onCancel}>Close</button></div>
  </div>;
}
function Field({label,required,children}){return <label className="field">{label}{required&&" *"}{children}</label>}
