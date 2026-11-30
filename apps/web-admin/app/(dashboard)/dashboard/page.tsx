"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import { fetchApi } from "../../../lib/api";
import { 
  Truck, 
  DollarSign, 
  TrendingUp, 
  TrendingDown,
  CheckCircle2, 
  Clock, 
  MapPin, 
  FileText, 
  PieChart, 
  AlertTriangle, 
  ArrowUpRight, 
  ArrowDownRight,
  Receipt, 
  ShieldCheck, 
  ArrowRight, 
  RefreshCw, 
  SlidersHorizontal, 
  Layers, 
  Send, 
  Calendar,
  ExternalLink,
  ChevronRight,
  ChevronDown,
  AlertCircle,
  Plus,
  Users,
  Search,
  Filter,
  CheckCircle,
  HelpCircle,
  Navigation,
  Building2,
  Wrench,
  Activity,
  Compass
} from "lucide-react";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area,
  Legend
} from 'recharts';
import Link from 'next/link';

interface BranchOption {
  id: number;
  name: string;
  code?: string;
  isHeadOffice?: boolean;
}

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<any>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<number | null>(null);
  const [selectedDateRange, setSelectedDateRange] = useState<string>("month");
  const [customStartDate, setCustomStartDate] = useState<string>("");
  const [customEndDate, setCustomEndDate] = useState<string>("");
  const [showCustomPicker, setShowCustomPicker] = useState<boolean>(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [movementSearch, setMovementSearch] = useState<string>("");
  const [movementStatusFilter, setMovementStatusFilter] = useState<string>("ALL");
  const [quickActionsOpen, setQuickActionsOpen] = useState<boolean>(false);
  const quickActionsRef = useRef<HTMLDivElement>(null);

  // Read authenticated user on mount
  useEffect(() => {
    try {
      const userStr = localStorage.getItem("user");
      if (userStr) {
        const u = JSON.parse(userStr);
        setCurrentUser(u);
        // If user is restricted to a specific branch, default to their branch
        const isGlobalAdmin = u.role === "Tenant Admin" || u.role === "Admin" || u.role === "Super Admin" || u.role === "Director/Operations Head" || u.role === "Platform Admin";
        if (!isGlobalAdmin && u.branchId) {
          setSelectedBranchId(Number(u.branchId));
        }
      }
    } catch {}
  }, []);

  // Close quick actions dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (quickActionsRef.current && !quickActionsRef.current.contains(event.target as Node)) {
        setQuickActionsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch branches once
  useEffect(() => {
    async function loadBranches() {
      try {
        const res = await fetchApi("/Branches");
        if (Array.isArray(res)) {
          setBranches(res.map((b: any) => ({
            id: b.id,
            name: b.name,
            code: b.code,
            isHeadOffice: b.isHeadOffice || b.code === "HO" || (b.name && b.name.includes("Head Office"))
          })));
        }
      } catch (err) {
        console.warn("Could not load branches list", err);
      }
    }
    loadBranches();
  }, []);

  // Fetch Dashboard Stats from Backend V2 API
  const loadDashboardData = async (force: boolean = false) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedBranchId !== null && selectedBranchId > 0) {
        params.set("branchId", selectedBranchId.toString());
      }
      params.set("dateRange", selectedDateRange);
      if (selectedDateRange === "custom" && customStartDate && customEndDate) {
        params.set("startDate", new Date(customStartDate).toISOString());
        params.set("endDate", new Date(customEndDate).toISOString());
      }

      const queryString = params.toString() ? `?${params.toString()}` : "";
      const statsRes = await fetchApi(`/Dashboard/stats${queryString}`, { forceRefresh: force });

      if (statsRes) {
        setData(statsRes);
        setLastRefreshed(new Date());
      }
    } catch (e) {
      console.error("Failed to load dashboard stats", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [selectedBranchId, selectedDateRange]);

  const handleCustomDateSubmit = () => {
    if (customStartDate && customEndDate) {
      setSelectedDateRange("custom");
      setShowCustomPicker(false);
      loadDashboardData();
    }
  };

  // Safe metrics extraction with robust defaults
  const financials = data?.financials || {
    grossRevenue: 0,
    previousPeriodGrossRevenue: 0,
    revenueGrowthPercent: 0,
    totalCosts: 0,
    netGrossProfit: 0,
    previousPeriodGrossProfit: 0,
    profitGrowthPercent: 0,
    grossMarginPercent: 0,
    bookedVolumeTons: 0,
    invoicedRevenue: 0,
    collectedRevenue: 0,
    pendingBillingValue: 0,
    pendingBillingTripsCount: 0,
    outstandingReceivables: 0,
    unpaidInvoicesCount: 0,
    overdueReceivablesAmount: 0,
    overdueInvoicesCount: 0
  };

  const pipeline = data?.pipeline || {
    newIndentsCount: 0,
    salesReadyCount: 0,
    assignmentCount: 0,
    inTransitCount: 0,
    deliveredCount: 0,
    completedCount: 0,
    totalTripsCount: 0
  };

  const exceptions = data?.exceptions?.items || [];
  const analytics = data?.analytics || {
    revenueTrend: [],
    weeklyVelocity: [],
    totalDispatched: 0,
    totalCompleted: 0,
    completionRatePercent: 0
  };

  const fleet = data?.fleet || {
    totalVehicles: 0,
    activeVehicles: 0,
    availableVehicles: 0,
    maintenanceVehicles: 0,
    utilizationPercent: 0
  };

  const customerProfitability = data?.customerProfitability || [];
  const routeProfitability = data?.routeProfitability || [];
  const recentActivity = data?.recentActivity || [];
  const activeMovements = data?.activeMovements || [];

  // Filter Active Freight Movements table
  const filteredMovements = useMemo(() => {
    return activeMovements.filter((t: any) => {
      // Status filter
      if (movementStatusFilter !== "ALL") {
        if (movementStatusFilter === "IN_TRANSIT" && !["InTransit", "Started", "Assigned"].includes(t.status)) return false;
        if (movementStatusFilter === "PENDING_ASSIGNMENT" && t.status !== "Pending Assignment") return false;
        if (movementStatusFilter === "DELIVERED" && t.status !== "Delivered") return false;
        if (movementStatusFilter === "COMPLETED" && !["Closed", "Completed"].includes(t.status)) return false;
      }
      // Search filter
      if (movementSearch.trim()) {
        const q = movementSearch.toLowerCase().trim();
        const tripIdMatch = (t.tripId || "").toLowerCase().includes(q);
        const custMatch = (t.customerName || "").toLowerCase().includes(q);
        const routeMatch = `${t.source || ""} ${t.destination || ""}`.toLowerCase().includes(q);
        const vehMatch = (t.vehicleNumber || "").toLowerCase().includes(q);
        const driverMatch = (t.driverName || "").toLowerCase().includes(q);
        return tripIdMatch || custMatch || routeMatch || vehMatch || driverMatch;
      }
      return true;
    });
  }, [activeMovements, movementSearch, movementStatusFilter]);

  const isGlobalUser = !currentUser?.role || [
    "Tenant Admin", 
    "Admin", 
    "Super Admin", 
    "Director/Operations Head", 
    "Platform Admin"
  ].includes(currentUser?.role);

  return (
    <div className="space-y-6 pb-14 animate-in fade-in slide-in-from-bottom-2 duration-300">
      
      {/* =========================================================================
          SECTION 4: DASHBOARD HEADER & GLOBAL FILTER BAR
          ========================================================================= */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 shadow-2xs">
        
        {/* Left: User Welcome & Branch Badge */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
              <span>Logistics Operations & Financial Command Center</span>
            </h1>
          </div>
          <p className="text-xs text-slate-500 font-medium">
            Welcome back, <strong className="text-slate-700">{currentUser?.name || "Operations Team"}</strong> ({currentUser?.role || "Admin"}) • 
            {selectedBranchId ? (
              <span className="ml-1 text-blue-600 font-semibold">
                Branch: {branches.find(b => b.id === selectedBranchId)?.name || `ID #${selectedBranchId}`}
              </span>
            ) : (
              <span className="ml-1 text-slate-600 font-semibold">All Branches (Global Network)</span>
            )}
          </p>
        </div>

        {/* Right: Date Presets, Branch Dropdown, & Refresh Button */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          
          {/* Branch Filter Dropdown */}
          <div className="relative">
            <select
              value={selectedBranchId ?? ""}
              onChange={(e) => setSelectedBranchId(e.target.value ? Number(e.target.value) : null)}
              disabled={!isGlobalUser && Boolean(currentUser?.branchId)}
              className="bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold py-2 pl-3 pr-8 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {isGlobalUser && <option value="">All Branches (Global Fleet)</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} {b.isHeadOffice ? "(Head Office)" : b.code ? `(${b.code})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Date Range Presets */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
            {[
              { id: "today", label: "Today" },
              { id: "week", label: "Week" },
              { id: "month", label: "Month" },
              { id: "quarter", label: "Quarter" },
              { id: "year", label: "Year" }
            ].map((range) => (
              <button
                key={range.id}
                onClick={() => {
                  setSelectedDateRange(range.id);
                  setShowCustomPicker(false);
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all ${
                  selectedDateRange === range.id
                    ? "bg-white text-blue-600 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {range.label}
              </button>
            ))}

            <button
              onClick={() => setShowCustomPicker(prev => !prev)}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-all flex items-center gap-1 ${
                selectedDateRange === "custom" || showCustomPicker
                  ? "bg-white text-blue-600 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              title="Select custom date range"
            >
              <Calendar className="w-3 h-3" />
              <span>Custom</span>
            </button>
          </div>

          {/* Sync / Refresh Button */}
          <button
            onClick={() => loadDashboardData(true)}
            disabled={loading}
            className="flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 transition-all active:scale-95 disabled:opacity-50"
            title="Refresh live metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-blue-600" : ""}`} />
            <span className="hidden sm:inline">Sync</span>
          </button>
        </div>
      </div>

      {/* Custom Date Range Popover */}
      {showCustomPicker && (
        <div className="bg-white p-4 rounded-2xl border border-blue-200 shadow-lg flex flex-wrap items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600">From:</span>
            <input 
              type="date" 
              value={customStartDate} 
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="text-xs font-medium border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-blue-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-600">To:</span>
            <input 
              type="date" 
              value={customEndDate} 
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="text-xs font-medium border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-blue-500"
            />
          </div>
          <button
            onClick={handleCustomDateSubmit}
            disabled={!customStartDate || !customEndDate}
            className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-1.5 rounded-lg disabled:opacity-50 transition-colors"
          >
            Apply Range
          </button>
          <button
            onClick={() => setShowCustomPicker(false)}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800"
          >
            Cancel
          </button>
        </div>
      )}

      {/* =========================================================================
          SECTION 5: OPERATIONS COMMAND CENTER (HERO BANNER)
          ========================================================================= */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 p-4 sm:p-6 md:p-7 rounded-2xl sm:rounded-3xl text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-12 w-64 h-64 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10">
          <div className="flex items-center gap-2.5 mb-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live Operations Control Center
            </span>
            <span className="text-[11px] text-slate-400 font-medium">
              Last synced {lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            LogiPulse Logistics & Financial Terminal
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm mt-1 max-w-2xl font-medium leading-relaxed">
            Real-time command of freight margins, multi-leg dispatches, live fleet tracking, and customer billing milestones.
          </p>
        </div>

        {/* Quick Action Navigation Buttons */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Link
            href="/trips/indents"
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl shadow-md shadow-blue-900/30 transition-all hover:translate-y-[-1px] active:scale-95"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Indent</span>
          </Link>

          <Link
            href="/payments/invoices"
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl shadow-md shadow-emerald-900/30 transition-all hover:translate-y-[-1px] active:scale-95"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Raise Invoice</span>
          </Link>

          {/* Centralized Quick Actions Dropdown */}
          <div className="relative" ref={quickActionsRef}>
            <button
              onClick={() => setQuickActionsOpen(prev => !prev)}
              className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl border border-white/15 transition-all active:scale-95"
            >
              <span>Quick Actions</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {quickActionsOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-slate-900/95 backdrop-blur-xl border border-slate-700/80 rounded-2xl shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="text-[10px] uppercase font-bold text-slate-400 px-3 py-1.5 border-b border-slate-800">
                  Operations & Fleet
                </div>
                <Link
                  href="/trips/indents"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-blue-400" /> Create Indent
                </Link>
                <Link
                  href="/trips/assignment"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Truck className="w-3.5 h-3.5 text-amber-400" /> Assign Vehicle & Driver
                </Link>
                <Link
                  href="/map"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Compass className="w-3.5 h-3.5 text-emerald-400" /> Live Fleet Radar
                </Link>

                <div className="text-[10px] uppercase font-bold text-slate-400 px-3 py-1.5 border-b border-slate-800 mt-1">
                  Finance & Settlements
                </div>
                <Link
                  href="/payments/invoices"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Receipt className="w-3.5 h-3.5 text-emerald-400" /> Create Customer Invoice
                </Link>
                <Link
                  href="/payments/settlements"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <DollarSign className="w-3.5 h-3.5 text-purple-400" /> Settle Vendor Payouts
                </Link>

                <div className="text-[10px] uppercase font-bold text-slate-400 px-3 py-1.5 border-b border-slate-800 mt-1">
                  Master Records
                </div>
                <Link
                  href="/customers"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Users className="w-3.5 h-3.5 text-slate-300" /> Add Customer
                </Link>
                <Link
                  href="/fleet"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Building2 className="w-3.5 h-3.5 text-slate-300" /> Add Vendor Partner
                </Link>
                <Link
                  href="/vehicles"
                  onClick={() => setQuickActionsOpen(false)}
                  className="flex items-center gap-2 text-xs text-slate-200 hover:bg-blue-600/30 hover:text-white px-3 py-2 rounded-xl transition-colors"
                >
                  <Truck className="w-3.5 h-3.5 text-slate-300" /> Add Vehicle
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =========================================================================
          SECTION 6: FINANCIAL KPI CARDS (THE 4 PILLARS)
          ========================================================================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
        
        {/* Pillar 1: Gross Freight Revenue */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all duration-200 group">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Gross Freight Revenue</span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 group-hover:scale-105 transition-transform">
              <DollarSign className="w-4 h-4 font-bold" />
            </div>
          </div>
          <div className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            ₹{Number(financials.grossRevenue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            {financials.revenueGrowthPercent !== 0 ? (
              <span className={`inline-flex items-center gap-0.5 font-bold px-1.5 py-0.5 rounded-md ${
                financials.revenueGrowthPercent > 0 ? "text-emerald-700 bg-emerald-50" : "text-rose-700 bg-rose-50"
              }`}>
                {financials.revenueGrowthPercent > 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {financials.revenueGrowthPercent > 0 ? `+${financials.revenueGrowthPercent}%` : `${financials.revenueGrowthPercent}%`}
              </span>
            ) : (
              <span className="text-slate-400 font-medium">Filtered Period</span>
            )}
            <span className="text-slate-500 text-[11px]">vs prev {selectedDateRange}</span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Booked Volume</span>
            <span className="text-blue-600 font-bold">{Number(financials.bookedVolumeTons || 0).toLocaleString()} Tons</span>
          </div>
        </div>

        {/* Pillar 2: Gross Profit & Margin % */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md transition-all duration-200 group">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Gross Profit & Margin</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 group-hover:scale-105 transition-transform">
              <TrendingUp className="w-4 h-4 font-bold" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl md:text-3xl font-black text-emerald-700 tracking-tight">
              +₹{Number(financials.netGrossProfit || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 text-xs">
              +{financials.grossMarginPercent}% Margin
            </span>
            <span className="text-slate-500 text-[11px]">Gross = Rev - Direct Costs</span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Direct Trip Costs</span>
            <span className="text-slate-700 font-bold">₹{Number(financials.totalCosts || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        </div>

        {/* Pillar 3: Pending Customer Billing */}
        <Link 
          href="/payments/invoices"
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-amber-300 transition-all duration-200 group block"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Pending Customer Billing</span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 group-hover:scale-105 transition-transform">
              <Receipt className="w-4 h-4 font-bold" />
            </div>
          </div>
          <div className="text-2xl md:text-3xl font-black text-amber-600 tracking-tight">
            ₹{Number(financials.pendingBillingValue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-amber-700 font-semibold">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{financials.pendingBillingTripsCount} Trips Delivered Awaiting Invoice</span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Billing Milestones</span>
            <span className="text-amber-600 font-bold flex items-center gap-0.5 group-hover:underline">
              Generate Invoices <ChevronRight className="w-3 h-3" />
            </span>
          </div>
        </Link>

        {/* Pillar 4: Outstanding Receivables */}
        <Link
          href="/payments/invoices"
          className="bg-white p-5 rounded-2xl border border-slate-200/90 shadow-2xs hover:shadow-md hover:border-purple-300 transition-all duration-200 group block"
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Outstanding Receivables</span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 group-hover:scale-105 transition-transform">
              <ShieldCheck className="w-4 h-4 font-bold" />
            </div>
          </div>
          <div className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            ₹{Number(financials.outstandingReceivables || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-xs text-purple-700 font-semibold">
            <span>{financials.unpaidInvoicesCount} Unpaid Invoices</span>
            {financials.overdueInvoicesCount > 0 && (
              <span className="text-rose-600 font-bold bg-rose-50 px-1.5 py-0.5 rounded text-[10px]">
                ({financials.overdueInvoicesCount} Overdue)
              </span>
            )}
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-semibold text-slate-500">
            <span>Overdue Amount</span>
            <span className="text-rose-600 font-bold">₹{Number(financials.overdueReceivablesAmount || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </div>
        </Link>

      </div>

      {/* =========================================================================
          SECTION 7: LIVE TRIP OPERATIONS PIPELINE (6 STAGES)
          ========================================================================= */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/90 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              Live Trip Operations Pipeline
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">End-to-end supply chain velocity across active freight orders</p>
          </div>
          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full w-fit">
            {pipeline.totalTripsCount} Total Trips in System
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          
          {/* Stage 1: New Indents */}
          <Link 
            href="/trips/indents" 
            className="p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 hover:border-blue-300 transition-all group"
          >
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">1. New Indents</div>
            <div className="text-2xl font-black text-slate-800 group-hover:text-blue-600 transition-colors">
              {pipeline.newIndentsCount}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold mt-1">Pending Commercial / RFQ</div>
          </Link>

          {/* Stage 2: Sales Ready */}
          <Link 
            href="/trips/sales" 
            className="p-4 rounded-2xl bg-slate-50 hover:bg-indigo-50/60 border border-slate-200/80 hover:border-indigo-300 transition-all group"
          >
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">2. Sales Ready</div>
            <div className="text-2xl font-black text-slate-800 group-hover:text-indigo-600 transition-colors">
              {pipeline.salesReadyCount}
            </div>
            <div className="text-[10px] text-slate-500 font-semibold mt-1">Approved SQ & PO</div>
          </Link>

          {/* Stage 3: Vehicle Assignment */}
          <Link 
            href="/trips/assignment" 
            className="p-4 rounded-2xl bg-slate-50 hover:bg-amber-50/60 border border-slate-200/80 hover:border-amber-300 transition-all group"
          >
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">3. Assignment</div>
            <div className="text-2xl font-black text-slate-800 group-hover:text-amber-600 transition-colors">
              {pipeline.assignmentCount}
            </div>
            <div className="text-[10px] text-amber-700 font-semibold mt-1">Truck / Driver Needed</div>
          </Link>

          {/* Stage 4: In-Transit */}
          <Link 
            href="/map" 
            className="p-4 rounded-2xl bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 transition-all group"
          >
            <div className="text-[11px] font-bold text-blue-700 uppercase tracking-wider mb-1 flex items-center justify-between">
              <span>4. In-Transit</span>
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping" />
            </div>
            <div className="text-2xl font-black text-blue-900">
              {pipeline.inTransitCount}
            </div>
            <div className="text-[10px] text-blue-700 font-semibold mt-1">Active Vehicles on Road</div>
          </Link>

          {/* Stage 5: Delivered */}
          <Link 
            href="/trips/pod" 
            className="p-4 rounded-2xl bg-slate-50 hover:bg-orange-50/60 border border-slate-200/80 hover:border-orange-300 transition-all group"
          >
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">5. Delivered</div>
            <div className="text-2xl font-black text-slate-800 group-hover:text-orange-600 transition-colors">
              {pipeline.deliveredCount}
            </div>
            <div className="text-[10px] text-orange-700 font-semibold mt-1">Awaiting POD Review</div>
          </Link>

          {/* Stage 6: Completed */}
          <Link 
            href="/payments/invoices" 
            className="p-4 rounded-2xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-200 transition-all group"
          >
            <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider mb-1">6. Completed</div>
            <div className="text-2xl font-black text-emerald-900">
              {pipeline.completedCount}
            </div>
            <div className="text-[10px] text-emerald-700 font-semibold mt-1">Invoiced & Settled</div>
          </Link>

        </div>
      </div>

      {/* =========================================================================
          SECTION 8: PRIORITY ATTENTION / OPERATIONAL EXCEPTION CENTER
          ========================================================================= */}
      {exceptions.length > 0 ? (
        <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent border border-amber-200/90 p-5 rounded-3xl">
          <div className="flex items-center justify-between mb-3 text-amber-900 font-bold text-sm">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Priority Attention & Operational Exceptions ({exceptions.length} Categories)</span>
            </div>
            <span className="text-[11px] text-amber-700 font-semibold hidden sm:inline">
              Requires supervisor action today
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {exceptions.map((ex: any) => {
              const isCrit = ex.severity === "critical";
              return (
                <Link
                  key={ex.id}
                  href={ex.actionLink || "#"}
                  className={`p-3.5 rounded-2xl border transition-all hover:scale-[1.01] active:scale-95 group flex flex-col justify-between ${
                    isCrit 
                      ? "bg-rose-50/90 border-rose-200 hover:border-rose-400" 
                      : "bg-white border-amber-200 hover:border-amber-400 shadow-2xs"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                        isCrit ? "bg-rose-200 text-rose-800" : "bg-amber-100 text-amber-800"
                      }`}>
                        {ex.category}
                      </span>
                      <span className={`text-xs font-black px-1.5 py-0.5 rounded-full ${
                        isCrit ? "bg-rose-600 text-white" : "bg-amber-600 text-white"
                      }`}>
                        {ex.count}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                      {ex.title}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      {ex.description}
                    </p>
                  </div>
                  <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-blue-600 group-hover:underline">
                    <span>{ex.actionText}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50 border border-emerald-200/90 p-4 rounded-2xl flex items-center gap-3">
          <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <div className="text-xs font-bold text-emerald-900">All Operations Clear</div>
            <div className="text-[11px] text-emerald-700">No overdue trips, unassigned loads, or invoice bottlenecks for the current filter.</div>
          </div>
        </div>
      )}

      {/* =========================================================================
          SECTION 9 & 10: ANALYTICS & VELOCITY CHARTS
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left (2 cols): Revenue & Gross Margin Trend */}
        <div className="lg:col-span-2 bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90 hover:shadow-md transition-all duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                Freight Revenue & Net Margin Trend
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Calculated freight revenue vs direct trip expenses and gross profit</p>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> Revenue
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-400" /> Direct Costs
              </span>
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Gross Profit
              </span>
            </div>
          </div>

          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.revenueTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563eb" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} dy={8} />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{fill: '#94a3b8', fontSize: 11}} 
                  tickFormatter={(val) => `₹${val >= 100000 ? (val/100000).toFixed(1) + 'L' : val >= 1000 ? (val/1000).toFixed(0) + 'K' : val}`} 
                />
                <Tooltip 
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}
                  formatter={(value: any, name: any) => [
                    `₹${Number(value).toLocaleString('en-IN')}`, 
                    name === 'revenue' ? 'Revenue' : name === 'cost' ? 'Direct Costs' : 'Gross Profit'
                  ]}
                />
                <Area type="monotone" dataKey="revenue" stroke="#2563eb" strokeWidth={2.5} fillOpacity={1} fill="url(#colorRev)" />
                <Area type="monotone" dataKey="profit" stroke="#10b981" strokeWidth={2.5} fillOpacity={1} fill="url(#colorProfit)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right (1 col): Weekly Trip Velocity */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90 hover:shadow-md transition-all duration-300 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Weekly Trip Velocity</h3>
                <p className="text-xs text-slate-500 mt-0.5">Dispatched vs Delivered loads</p>
              </div>
              <span className="text-[11px] font-bold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-lg border border-blue-100">
                {analytics.completionRatePercent}% Completion
              </span>
            </div>

            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.weeklyVelocity} margin={{ top: 10, right: 0, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 11}} />
                  <Tooltip 
                    cursor={{fill: '#f8fafc'}} 
                    contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }} 
                  />
                  <Bar dataKey="dispatched" name="Dispatched" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={16} />
                  <Bar dataKey="completed" name="Delivered" fill="#10b981" radius={[4, 4, 0, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Fleet in Motion: <strong className="text-slate-800">{fleet.activeVehicles} Trucks</strong></span>
            <Link href="/map" className="text-blue-600 font-bold hover:underline flex items-center gap-1">
              Live Fleet Map <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </div>

      </div>

      {/* =========================================================================
          SECTION 13, 14, 15: FLEET UTILIZATION, CUSTOMER & ROUTE PROFITABILITY
          ========================================================================= */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        
        {/* Widget 1: Fleet Utilization */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-blue-600" />
                  Fleet Utilization
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Vehicle availability & operational status</p>
              </div>
              <span className="text-xs font-black text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-100">
                {fleet.utilizationPercent}% Active
              </span>
            </div>

            {/* Visual Progress Bar */}
            <div className="w-full bg-slate-100 rounded-full h-3 mb-4 overflow-hidden flex">
              <div 
                className="bg-blue-600 h-full" 
                style={{ width: `${Math.min(100, fleet.utilizationPercent)}%` }} 
                title={`Active: ${fleet.activeVehicles}`}
              />
              <div 
                className="bg-emerald-500 h-full" 
                style={{ width: `${Math.max(0, 100 - fleet.utilizationPercent - (fleet.maintenanceVehicles > 0 ? 10 : 0))}%` }} 
                title={`Available: ${fleet.availableVehicles}`}
              />
              {fleet.maintenanceVehicles > 0 && (
                <div 
                  className="bg-rose-500 h-full" 
                  style={{ width: `${(fleet.maintenanceVehicles / (fleet.totalVehicles || 1)) * 100}%` }} 
                  title={`Maintenance: ${fleet.maintenanceVehicles}`}
                />
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <span className="w-2 h-2 rounded-full bg-blue-600" /> Active in Transit
                </span>
                <span className="font-bold text-slate-900">{fleet.activeVehicles} Trucks</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> Available / Idle
                </span>
                <span className="font-bold text-slate-900">{fleet.availableVehicles} Trucks</span>
              </div>
              <div className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-100">
                <span className="flex items-center gap-2 font-semibold text-slate-700">
                  <span className="w-2 h-2 rounded-full bg-rose-500" /> Under Maintenance
                </span>
                <span className="font-bold text-slate-900">{fleet.maintenanceVehicles} Trucks</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 mt-4 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-semibold">Total Fleet: {fleet.totalVehicles}</span>
            <Link href="/vehicles/own" className="text-blue-600 font-bold hover:underline flex items-center gap-0.5">
              Manage Fleet <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Widget 2: Customer Profitability (Top 5) */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600" />
                  Top Customers by Revenue
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Customer freight volume & receivables</p>
              </div>
              <Link href="/customers" className="text-xs font-bold text-blue-600 hover:underline">
                View All
              </Link>
            </div>

            <div className="space-y-2 mt-2">
              {customerProfitability.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 font-medium">
                  No customer trips recorded for this filter.
                </div>
              ) : (
                customerProfitability.map((c: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between text-xs hover:bg-slate-100/60 transition-colors">
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-slate-800 truncate">{c.name}</div>
                      <div className="text-[10px] text-slate-400 font-medium">{c.tripCount} Trips • {c.marginPercent}% Margin</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-slate-900">₹{Number(c.revenue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
                      {c.outstandingBalance > 0 && (
                        <div className="text-[10px] text-purple-700 font-semibold">
                          ₹{Number(c.outstandingBalance).toLocaleString('en-IN', { maximumFractionDigits: 0 })} due
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 mt-3 text-[11px] text-slate-500 font-semibold text-center">
            Ranked by gross freight revenue contribution
          </div>
        </div>

        {/* Widget 3: Route Corridors Profitability (Top 5) */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Navigation className="w-4 h-4 text-purple-600" />
                  Top Freight Corridors
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Highest yielding logistics lanes</p>
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Volume / Rev
              </span>
            </div>

            <div className="space-y-2 mt-2">
              {routeProfitability.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 font-medium">
                  No route movements found for this filter.
                </div>
              ) : (
                routeProfitability.map((r: any, idx: number) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between text-xs hover:bg-slate-100/60 transition-colors">
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-slate-800 flex items-center gap-1 truncate">
                        <span>{r.source}</span>
                        <span className="text-slate-400">→</span>
                        <span>{r.destination}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium">
                        {r.tripCount} Trips • Avg ₹{Number(r.avgFreight || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold text-slate-900">₹{Number(r.revenue || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</div>
                      <span className="text-[10px] text-emerald-700 font-bold bg-emerald-50 px-1 rounded">
                        +{r.marginPercent}% Net
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 mt-3 text-[11px] text-slate-500 font-semibold text-center">
            Corridors sorted by overall freight turnover
          </div>
        </div>

      </div>

      {/* =========================================================================
          SECTION 11 & 12: ACTIVE FREIGHT MOVEMENTS TABLE & LIVE MAP TEASER
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Recent Active Trips Table (2 cols) */}
        <div className="lg:col-span-2 bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">Active Freight Movements</h3>
              <p className="text-xs text-slate-500 mt-0.5">Live dispatches, fleet allocations, and shipment values</p>
            </div>
            <Link 
              href="/trips" 
              className="text-xs font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 hover:underline"
            >
              View All Trips <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Interactive Filters: Search Bar & Status Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text"
                placeholder="Search trip, customer, truck, driver, route..."
                value={movementSearch}
                onChange={(e) => setMovementSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-800"
              />
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200/80 text-[11px]">
              {[
                { id: "ALL", label: "All" },
                { id: "IN_TRANSIT", label: "In Transit" },
                { id: "PENDING_ASSIGNMENT", label: "Pending" },
                { id: "DELIVERED", label: "Delivered" },
                { id: "COMPLETED", label: "Completed" }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setMovementStatusFilter(tab.id)}
                  className={`px-2 py-1 rounded-lg font-bold transition-all ${
                    movementStatusFilter === tab.id
                      ? "bg-white text-blue-600 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto custom-table-scroll touch-scroll">
            <table className="w-full text-left text-xs min-w-[620px]">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold">
                  <th className="pb-3 pl-1">Trip ID / Indent</th>
                  <th className="pb-3">Route & Material</th>
                  <th className="pb-3">Vehicle & Driver</th>
                  <th className="pb-3">Status</th>
                  <th className="pb-3 text-right pr-1">Freight Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400 font-medium">
                      No freight movements match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((t: any) => {
                    const statusColor: Record<string, string> = {
                      "Pending Assignment": "bg-amber-50 text-amber-700 border-amber-200",
                      "Assigned": "bg-blue-50 text-blue-700 border-blue-200",
                      "Started": "bg-indigo-50 text-indigo-700 border-indigo-200",
                      "InTransit": "bg-blue-50 text-blue-700 border-blue-200",
                      "Delivered": "bg-orange-50 text-orange-700 border-orange-200",
                      "Closed": "bg-emerald-50 text-emerald-700 border-emerald-200",
                      "Completed": "bg-emerald-50 text-emerald-700 border-emerald-200"
                    };

                    return (
                      <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pl-1 font-bold text-slate-800">
                          <Link href={t.trackingUrl || `/trips/${t.id}/tracking`} className="hover:text-blue-600 hover:underline">
                            {t.tripId}
                          </Link>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {t.customerName}
                          </div>
                        </td>
                        <td className="py-3 font-medium text-slate-600">
                          <div className="flex items-center gap-1 font-semibold text-slate-800">
                            <span>{t.source}</span>
                            <span className="text-slate-300">→</span>
                            <span>{t.destination}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 font-normal">
                            {t.material} • {t.weight} Tons
                          </div>
                        </td>
                        <td className="py-3 text-slate-600">
                          <div className="flex items-center gap-1.5">
                            {t.isVehicleAssigned ? (
                              <span className="font-semibold text-slate-800">{t.vehicleNumber}</span>
                            ) : (
                              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                                Vehicle Unassigned
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {t.isDriverAssigned ? (
                              t.driverName
                            ) : (
                              <span className="text-rose-600 font-medium">Driver Unassigned</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusColor[t.status] || "bg-slate-100 text-slate-600 border-slate-200"}`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="py-3 text-right pr-1 font-bold text-slate-900">
                          {t.freightValue > 0 ? `₹${Number(t.freightValue).toLocaleString('en-IN')}` : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live GPS Fleet Map Teaser Card (1 col) */}
        <Link 
          href="/map" 
          className="bg-slate-900 rounded-3xl overflow-hidden shadow-md relative group cursor-pointer transition-all hover:shadow-xl flex flex-col justify-between p-6 border border-slate-800"
        >
          <div className="absolute inset-0 opacity-25 bg-[url('https://maps.wikimedia.org/osm-intl/6/45/28.png')] bg-cover bg-center mix-blend-luminosity group-hover:opacity-35 transition-all duration-700 pointer-events-none" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/90 to-transparent pointer-events-none" />

          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <span className="inline-flex items-center gap-1.5 bg-blue-500/20 text-blue-300 text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border border-blue-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-ping" />
                Live Fleet Radar
              </span>
              <span className="text-xs font-bold text-slate-400">
                {fleet.activeVehicles} Trucks on Road
              </span>
            </div>
            <h3 className="text-xl font-bold text-white mb-1.5">Interactive Fleet Map</h3>
            <p className="text-slate-400 text-xs leading-relaxed">
              Real-time GPS telematics with dynamic Indian PIN-code geocoding, prolonged halt alerts, and speed checkpoint analytics.
            </p>
          </div>

          <div className="relative z-10 pt-6">
            <div className="bg-white/10 group-hover:bg-blue-600 text-white rounded-xl py-2.5 px-4 text-xs font-bold flex items-center justify-center gap-2 transition-colors">
              <span>Open Fleet Map Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </Link>

      </div>

      {/* =========================================================================
          SECTION 18: RECENT ACTIVITY TIMELINE FEED
          ========================================================================= */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xs border border-slate-200/90">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-600" />
              Live Operations Activity Feed
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">Real-time audit log of operational and financial milestones</p>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            Last 10 System Events
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {recentActivity.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 font-medium">
              No recent operational events logged.
            </div>
          ) : (
            recentActivity.map((act: any) => (
              <div key={act.id} className="py-3 flex items-start justify-between gap-3 text-xs hover:bg-slate-50/50 px-2 rounded-xl transition-colors">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-2 h-2 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800">
                      <Link href={act.link || "#"} className="hover:text-blue-600 hover:underline">
                        {act.title}
                      </Link>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {act.description}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">
                    {act.timeAgo}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}
