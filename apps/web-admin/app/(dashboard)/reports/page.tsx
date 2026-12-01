"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td, Badge } from "@/components/PrototypeUI";
import { 
  BarChart2, 
  TrendingUp, 
  FileSpreadsheet, 
  Download, 
  Loader2, 
  Search, 
  X, 
  Filter, 
  Calendar, 
  DollarSign, 
  Users, 
  Truck, 
  CheckCircle2, 
  Receipt,
  RotateCcw,
  ArrowUpRight,
  FileText,
  Eye,
  Info,
  MapPin,
  RefreshCw,
  Building2
} from "lucide-react";
import Link from "next/link";

function PremiumKpiCard({ title, value, subtext, trend, icon: Icon, colorClass }: any) {
  return (
    <div className="bg-white rounded-2xl p-5 shadow-xs border border-slate-200/80 relative overflow-hidden group hover:shadow-md transition-all">
      <div className={`absolute top-0 right-0 w-28 h-28 bg-gradient-to-br ${colorClass} opacity-10 rounded-full blur-2xl -mr-8 -mt-8 pointer-events-none transition-transform group-hover:scale-125`} />
      <div className="flex justify-between items-start mb-3 relative z-10">
        <div className={`p-2.5 rounded-xl bg-gradient-to-br ${colorClass} text-white shadow-xs`}>
          <Icon className="w-5 h-5" />
        </div>
        <div className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${trend === 'up' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : trend === 'down' ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-600'}`}>
          {subtext}
        </div>
      </div>
      <div className="relative z-10">
        <div className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">{value}</div>
        <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mt-1">{title}</div>
      </div>
    </div>
  );
}

export default function ReportsPage() {
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'trips' | 'customers' | 'vendors' | 'routes'>('trips');
  
  // Expenses Modal
  const [selectedTripForExpenses, setSelectedTripForExpenses] = useState<any | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("all"); // all, this_month, last_month, last_30, last_90
  const [statusFilter, setStatusFilter] = useState("all");
  const [billingFilter, setBillingFilter] = useState("all"); // all, billed, unbilled
  const [fleetFilter, setFleetFilter] = useState("all"); // all, own, vendor
  const [branchFilter, setBranchFilter] = useState("all");

  const loadReports = () => {
    setLoading(true);
    fetchApi("/Reports/trips")
      .then(data => setReports(Array.isArray(data) ? data : []))
      .catch(err => console.error("Failed to load reports", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadReports();
  }, []);

  const availableBranches = useMemo(() => {
    const names = new Set<string>();
    reports.forEach(r => {
      if (r.branchName) names.add(r.branchName);
    });
    return Array.from(names).sort();
  }, [reports]);

  // Filter Logic
  const filteredReports = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    return reports.filter(r => {
      // 1. Text Search Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesSearch = (
          r.tripId?.toString().toLowerCase().includes(q) ||
          r.customerName?.toLowerCase().includes(q) ||
          r.source?.toLowerCase().includes(q) ||
          r.destination?.toLowerCase().includes(q) ||
          r.warehouseLocation?.toLowerCase().includes(q) ||
          r.vendorName?.toLowerCase().includes(q) ||
          r.vehicle?.toLowerCase().includes(q) ||
          r.material?.toLowerCase().includes(q) ||
          r.invoiceNumber?.toLowerCase().includes(q) ||
          r.status?.toLowerCase().includes(q)
        );
        if (!matchesSearch) return false;
      }

      // 2. Status Filter
      if (statusFilter !== "all") {
        if (statusFilter === "completed" && !["Delivered", "Completed", "Closed"].includes(r.status)) return false;
        if (statusFilter === "transit" && !["Started", "InTransit", "Assigned"].includes(r.status)) return false;
        if (statusFilter === "pending" && !["Pending Assignment", "Draft"].includes(r.status)) return false;
      }

      // 3. Billing Filter
      if (billingFilter !== "all") {
        if (billingFilter === "billed" && !r.isBilled) return false;
        if (billingFilter === "unbilled" && r.isBilled) return false;
      }

      // 3b. Fleet Type Filter
      if (fleetFilter !== "all") {
        if (fleetFilter === "own" && !r.isOwnFleet) return false;
        if (fleetFilter === "vendor" && r.isOwnFleet) return false;
      }

      // 3c. Branch Filter
      if (branchFilter !== "all") {
        if ((r.branchName || "Head Office") !== branchFilter) return false;
      }

      // 4. Date Range Filter
      if (dateFilter !== "all") {
        const tripDate = new Date(r.date);
        if (dateFilter === "this_month") {
          if (tripDate.getMonth() !== currentMonth || tripDate.getFullYear() !== currentYear) return false;
        } else if (dateFilter === "last_month") {
          const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
          const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;
          if (tripDate.getMonth() !== prevMonth || tripDate.getFullYear() !== prevYear) return false;
        } else if (dateFilter === "last_30") {
          const past30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          if (tripDate < past30) return false;
        } else if (dateFilter === "last_90") {
          const past90 = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
          if (tripDate < past90) return false;
        }
      }

      return true;
    });
  }, [reports, searchQuery, statusFilter, billingFilter, fleetFilter, branchFilter, dateFilter]);

  // Aggregate Totals
  const totals = useMemo(() => {
    const revenue = filteredReports.reduce((acc, curr) => acc + (Number(curr.customerRate) || 0), 0);
    const cost = filteredReports.reduce((acc, curr) => acc + (Number(curr.totalCost) || 0), 0);
    const margin = filteredReports.reduce((acc, curr) => acc + (Number(curr.margin) || 0), 0);
    const avgMarginPercent = revenue > 0 ? ((margin / revenue) * 100).toFixed(1) : "0.0";

    return {
      revenue,
      cost,
      margin,
      avgMarginPercent
    };
  }, [filteredReports]);

  // Customer Grouped Summary
  const customerSummary = useMemo(() => {
    const map: Record<string, any> = {};
    filteredReports.forEach(r => {
      const cust = r.customerName || "Unknown Customer";
      if (!map[cust]) {
        map[cust] = {
          customerId: r.customerId || null,
          name: cust,
          tripCount: 0,
          revenue: 0,
          cost: 0,
          margin: 0,
          billedCount: 0,
          unbilledCount: 0
        };
      }
      map[cust].tripCount += 1;
      map[cust].revenue += Number(r.customerRate) || 0;
      map[cust].cost += Number(r.totalCost) || 0;
      map[cust].margin += Number(r.margin) || 0;
      if (r.isBilled) {
        map[cust].billedCount += 1;
      } else {
        map[cust].unbilledCount += 1;
      }
    });

    return Object.values(map).sort((a: any, b: any) => b.revenue - a.revenue);
  }, [filteredReports]);

  // Vendor Grouped Summary
  const vendorSummary = useMemo(() => {
    const map: Record<string, any> = {};
    filteredReports.forEach(r => {
      const vendor = r.vendorName || "Market / Unassigned";
      if (!map[vendor]) {
        map[vendor] = {
          name: vendor,
          tripCount: 0,
          totalCost: 0,
          fuelTolls: 0,
          settledCount: 0,
          pendingSettlementCount: 0
        };
      }
      map[vendor].tripCount += 1;
      map[vendor].totalCost += Number(r.totalCost) || 0;
      map[vendor].fuelTolls += (Number(r.fuelAdvance) || 0) + (Number(r.tollCharges) || 0);
      if (r.isVendorSettled) {
        map[vendor].settledCount += 1;
      } else {
        map[vendor].pendingSettlementCount += 1;
      }
    });

    return Object.values(map).sort((a: any, b: any) => b.totalCost - a.totalCost);
  }, [filteredReports]);

  // Route Corridors P&L Summary
  const routeSummary = useMemo(() => {
    const map: Record<string, any> = {};
    filteredReports.forEach(r => {
      const src = (r.source || "Unknown").trim();
      const dst = (r.destination || "Unknown").trim();
      const laneKey = `${src} → ${dst}`;
      if (!map[laneKey]) {
        map[laneKey] = {
          lane: laneKey,
          source: src,
          destination: dst,
          tripCount: 0,
          revenue: 0,
          cost: 0,
          margin: 0,
          totalWeight: 0,
        };
      }
      map[laneKey].tripCount += 1;
      map[laneKey].revenue += Number(r.customerRate) || 0;
      map[laneKey].cost += Number(r.totalCost) || 0;
      map[laneKey].margin += Number(r.margin) || 0;
      map[laneKey].totalWeight += Number(r.weight) || 0;
    });

    return Object.values(map).sort((a: any, b: any) => b.margin - a.margin);
  }, [filteredReports]);

  // CSV Export - Now accurately downloads filtered selection
  const downloadCSV = () => {
    if (activeTab === 'trips') {
      const headers = ["Trip ID", "Date", "Branch", "Customer", "Pricing Model", "Route", "Material", "Weight (Tons)", "Carrier / Vendor", "Fleet Type", "Vehicle", "Status", "Billed", "Invoice #", "Customer Selling Price (₹)", "Supplier Cost (₹)", "Fuel (₹)", "Toll (₹)", "Extra & Operating Expenses (₹)", "Total Direct Cost (₹)", "Net Gross Margin (₹)", "Margin %", "Sales Agreed Margin (₹)"];
      const rows = filteredReports.map(r => {
        const routeStr = r.warehouseLocation 
          ? `${r.source} -> ${r.warehouseLocation} (Hub) -> ${r.destination}`
          : `${r.source} to ${r.destination}`;
        const marginPct = r.customerRate > 0 ? ((r.margin / r.customerRate) * 100).toFixed(1) + "%" : "0%";
        return [
          r.tripId,
          new Date(r.date).toLocaleDateString(),
          `"${(r.branchName || 'Head Office').replace(/"/g, '""')}"`,
          `"${(r.customerName || '').replace(/"/g, '""')}"`,
          r.pricingModel || "Spot",
          `"${routeStr.replace(/"/g, '""')}"`,
          `"${(r.material || '').replace(/"/g, '""')}"`,
          r.weight || 0,
          `"${(r.vendorName || '').replace(/"/g, '""')}"`,
          r.isOwnFleet ? "Own Fleet" : "3rd Party Vendor",
          `"${(r.vehicle || '').replace(/"/g, '""')}"`,
          r.status,
          r.isBilled ? "Yes" : "No",
          r.invoiceNumber || "Unbilled",
          r.customerRate || 0,
          r.supplierRate || 0,
          r.fuelAdvance || 0,
          r.tollCharges || 0,
          r.extraCharges || 0,
          r.totalCost || 0,
          r.margin || 0,
          marginPct,
          r.salesMargin || 0
        ].join(",");
      });

      const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `trip_profitability_report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (activeTab === 'customers') {
      const headers = ["Customer Name", "Total Trips", "Gross Freight Revenue (₹)", "Total Direct Costs (₹)", "Net Gross Margin (₹)", "Margin %", "Invoiced Trips", "Unbilled Trips"];
      const rows = customerSummary.map((c: any) => {
        const marginPct = c.revenue > 0 ? ((c.margin / c.revenue) * 100).toFixed(1) + "%" : "0%";
        return [
          `"${(c.name || '').replace(/"/g, '""')}"`,
          c.tripCount,
          c.revenue,
          c.cost,
          c.margin,
          marginPct,
          c.billedCount,
          c.unbilledCount
        ].join(",");
      });

      const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `customer_revenue_report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (activeTab === 'routes') {
      const headers = ["Route Corridor", "Total Trips", "Total Weight (Tons)", "Gross Revenue (₹)", "Direct Costs (₹)", "Net Margin (₹)", "Margin %"];
      const rows = routeSummary.map((rt: any) => {
        const marginPct = rt.revenue > 0 ? ((rt.margin / rt.revenue) * 100).toFixed(1) + "%" : "0%";
        return [
          `"${(rt.lane || '').replace(/"/g, '""')}"`,
          rt.tripCount,
          rt.totalWeight,
          rt.revenue,
          rt.cost,
          rt.margin,
          marginPct
        ].join(",");
      });

      const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `route_corridor_pnl_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      const headers = ["Vendor / Fleet Name", "Trips Handled", "Total Freight Cost (₹)", "Fuel & Toll Expenses (₹)", "Settled Trips", "Pending Settlement"];
      const rows = vendorSummary.map((v: any) => [
        `"${(v.name || '').replace(/"/g, '""')}"`,
        v.tripCount,
        v.totalCost,
        v.fuelTolls,
        v.settledCount,
        v.pendingSettlementCount
      ].join(","));

      const csvContent = "data:text/csv;charset=utf-8," + headers.join(",") + "\n" + rows.join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `vendor_settlement_report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const hasActiveFilters = searchQuery !== "" || dateFilter !== "all" || statusFilter !== "all" || billingFilter !== "all" || fleetFilter !== "all" || branchFilter !== "all";

  const clearFilters = () => {
    setSearchQuery("");
    setDateFilter("all");
    setStatusFilter("all");
    setBillingFilter("all");
    setFleetFilter("all");
    setBranchFilter("all");
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in slide-in-from-bottom-3 duration-500">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            Financial & Operations Reports
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">
            Real-time trip profitability, customer revenue breakdown, and vendor settlement reports.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={loadReports}
            title="Refresh Reports"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
          </button>

          <button 
            onClick={downloadCSV}
            disabled={filteredReports.length === 0}
            className="w-full sm:w-auto justify-center bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 rounded-xl transition-all text-xs flex items-center gap-2 shadow-sm disabled:opacity-50"
          >
            <Download className="w-4 h-4 shrink-0" /> 
            <span className="truncate">Export Filtered CSV ({activeTab === 'trips' ? filteredReports.length : activeTab === 'customers' ? customerSummary.length : activeTab === 'routes' ? routeSummary.length : vendorSummary.length})</span>
          </button>
        </div>
      </div>

      {/* 4 Dynamic Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5">
        <PremiumKpiCard 
          title="Filtered Trips" 
          value={loading ? "..." : filteredReports.length.toString()} 
          subtext={`${reports.length} Total in DB`}
          trend="neutral"
          icon={BarChart2}
          colorClass="from-blue-500 to-indigo-600"
        />
        <PremiumKpiCard 
          title="Gross Freight Revenue" 
          value={loading ? "..." : `₹${totals.revenue.toLocaleString('en-IN')}`} 
          subtext="Customer Booked Value"
          trend="up"
          icon={TrendingUp}
          colorClass="from-blue-600 to-blue-800"
        />
        <PremiumKpiCard 
          title="Direct Operating Costs" 
          value={loading ? "..." : `₹${totals.cost.toLocaleString('en-IN')}`} 
          subtext="Supplier + Fuel + Tolls"
          trend="down"
          icon={DollarSign}
          colorClass="from-amber-500 to-orange-600"
        />
        <PremiumKpiCard 
          title="Net Gross Margin" 
          value={loading ? "..." : `${totals.margin >= 0 ? '+' : ''}₹${totals.margin.toLocaleString('en-IN')}`} 
          subtext={`${Number(totals.avgMarginPercent) >= 0 ? '+' : ''}${totals.avgMarginPercent}% Net Rate`}
          trend={totals.margin >= 0 ? "up" : "down"}
          icon={Receipt}
          colorClass={totals.margin >= 0 ? "from-emerald-500 to-emerald-700" : "from-rose-500 to-rose-700"}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto whitespace-nowrap scrollbar-hide -mx-1 px-1 gap-2">
        <button
          onClick={() => setActiveTab('trips')}
          className={`pb-3 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 shrink-0 transition-all ${
            activeTab === 'trips'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-4 h-4 shrink-0" /> Trip Profitability ({filteredReports.length})
        </button>
        <button
          onClick={() => setActiveTab('customers')}
          className={`pb-3 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 shrink-0 transition-all ${
            activeTab === 'customers'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" /> Customer Billing ({customerSummary.length})
        </button>
        <button
          onClick={() => setActiveTab('vendors')}
          className={`pb-3 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 shrink-0 transition-all ${
            activeTab === 'vendors'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Truck className="w-4 h-4 shrink-0" /> Vendor Settlements ({vendorSummary.length})
        </button>
        <button
          onClick={() => setActiveTab('routes')}
          className={`pb-3 px-3 sm:px-4 text-xs sm:text-sm font-bold border-b-2 flex items-center gap-2 shrink-0 transition-all ${
            activeTab === 'routes'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <MapPin className="w-4 h-4 shrink-0" /> Route Corridors P&L ({routeSummary.length})
        </button>
      </div>

      {/* Multi-Filter Bar */}
      <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-2.5 sm:gap-3">
        {/* Search */}
        <div className="relative w-full sm:flex-1 sm:min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Search trip, customer, route, vendor, vehicle..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 flex-1 sm:flex-initial min-w-[130px]">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select 
            value={dateFilter} 
            onChange={(e) => setDateFilter(e.target.value)}
            className="bg-transparent outline-none cursor-pointer text-slate-700 w-full"
          >
            <option value="all">All Dates</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="last_30">Last 30 Days</option>
            <option value="last_90">Last 90 Days</option>
          </select>
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 flex-1 sm:flex-initial min-w-[140px]">
          <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-transparent outline-none cursor-pointer text-slate-700 w-full"
          >
            <option value="all">All Trip Statuses</option>
            <option value="completed">Delivered / Closed</option>
            <option value="transit">In-Transit / Started</option>
            <option value="pending">Pending Assignment</option>
          </select>
        </div>

        {/* Billing Filter */}
        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 flex-1 sm:flex-initial min-w-[130px]">
          <Receipt className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select 
            value={billingFilter} 
            onChange={(e) => setBillingFilter(e.target.value)}
            className="bg-transparent outline-none cursor-pointer text-slate-700 w-full"
          >
            <option value="all">All Billing</option>
            <option value="billed">Invoiced to Customer</option>
            <option value="unbilled">Unbilled Backlog</option>
          </select>
        </div>

        {/* Fleet Type Filter */}
        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 flex-1 sm:flex-initial min-w-[130px]">
          <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <select 
            value={fleetFilter} 
            onChange={(e) => setFleetFilter(e.target.value)}
            className="bg-transparent outline-none cursor-pointer text-slate-700 w-full"
          >
            <option value="all">All Fleets</option>
            <option value="own">Own Fleet</option>
            <option value="vendor">3rd Party Vendor</option>
          </select>
        </div>

        {/* Branch Filter */}
        {availableBranches.length > 1 && (
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 flex-1 sm:flex-initial min-w-[130px]">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select 
              value={branchFilter} 
              onChange={(e) => setBranchFilter(e.target.value)}
              className="bg-transparent outline-none cursor-pointer text-slate-700 w-full"
            >
              <option value="all">All Branches</option>
              {availableBranches.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
        )}

        {/* Clear Filters */}
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            className="flex items-center gap-1 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-xl transition-colors shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        )}
      </div>

      {/* TAB 1: TRIP PROFITABILITY REPORT */}
      {activeTab === 'trips' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto custom-table-scroll touch-scroll">
            <ProtoTable headers={[
              "TRIP ID & DATE", 
              "CUSTOMER & MATERIAL", 
              "ROUTE JOURNEY", 
              "CARRIER & VEHICLE", 
              "CUSTOMER RATE", 
              "DIRECT COSTS BREAKDOWN", 
              "GROSS MARGIN", 
              "STATUS / BILLING"
            ]}>
              {loading ? (
                <tr>
                  <Td colSpan={8} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <Loader2 className="w-8 h-8 mb-3 animate-spin text-blue-600" />
                      <span className="text-sm font-bold">Compiling Trip Profitability Report...</span>
                    </div>
                  </Td>
                </tr>
              ) : filteredReports.length === 0 ? (
                <tr>
                  <Td colSpan={8} className="text-center py-16">
                    <div className="flex flex-col items-center justify-center">
                      <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-3 border border-slate-200">
                        <FileSpreadsheet className="w-7 h-7" />
                      </div>
                      <h3 className="text-base font-bold text-slate-800 mb-1">
                        No report records found
                      </h3>
                      <p className="text-xs text-slate-500 max-w-sm mb-3">
                        {hasActiveFilters ? "Try resetting the filters or searching with different keywords." : "No trip records are available to display."}
                      </p>
                      {hasActiveFilters && (
                        <button
                          onClick={clearFilters}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-3.5 py-1.5 rounded-lg transition-all"
                        >
                          Clear All Filters
                        </button>
                      )}
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredReports.map((r, idx) => {
                  const marginPct = r.customerRate > 0 ? ((r.margin / r.customerRate) * 100).toFixed(1) : "0";
                  const isProfitable = r.margin >= 0;

                  return (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0 text-xs">
                      {/* Trip ID & Date */}
                      <Td>
                        {r.id ? (
                          <Link href={`/trips/${r.id}/lr`} className="font-mono font-bold text-blue-700 hover:underline">
                            {r.tripId}
                          </Link>
                        ) : (
                          <div className="font-mono font-bold text-slate-900">{r.tripId}</div>
                        )}
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {new Date(r.date).toLocaleDateString()} {r.branchName ? `• ${r.branchName}` : ''}
                        </div>
                      </Td>

                      {/* Customer & Material */}
                      <Td>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-800 max-w-[130px] truncate" title={r.customerName}>
                            {r.customerName}
                          </span>
                          <span className={`text-[9.5px] font-black uppercase px-1.5 py-0.2 rounded border tracking-wide ${
                            r.pricingModel === 'Contract' 
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200' 
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          }`}>
                            {r.pricingModel || 'Spot'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {r.material || "General Freight"} • {r.weight || 0}t
                        </div>
                      </Td>

                      {/* Route Journey */}
                      <Td>
                        <div className="min-w-[180px] max-w-[220px]">
                          <div className="flex items-center gap-1 font-semibold text-slate-800 truncate">
                            <span>{r.source}</span>
                            <span className="text-slate-300">→</span>
                            <span>{r.destination}</span>
                          </div>
                          {r.warehouseLocation && (
                            <div className="mt-0.5">
                              <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                                Hub: {r.warehouseLocation}
                              </span>
                            </div>
                          )}
                        </div>
                      </Td>

                      {/* Carrier & Vehicle */}
                      <Td>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-800 max-w-[120px] truncate" title={r.vendorName}>
                            {r.vendorName}
                          </span>
                          {r.isOwnFleet && (
                            <span className="text-[9px] font-bold uppercase bg-purple-100 text-purple-800 px-1.5 py-0.2 rounded">
                              Fleet
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {r.vehicle}
                        </div>
                      </Td>

                      {/* Customer Rate */}
                      <Td>
                        <div>
                          <span className="font-bold text-blue-700 text-sm block">
                            ₹{(r.customerRate || 0).toLocaleString('en-IN')}
                          </span>
                          <span className="text-[10px] text-slate-400 font-medium">Customer Price</span>
                        </div>
                      </Td>

                      {/* Direct Costs Breakdown */}
                      <Td>
                        {r.isOwnFleet ? (
                          <div className="space-y-1 min-w-[165px]">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.2 rounded">
                                Own Fleet Ops
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[11px] text-slate-700">
                              <span className="font-semibold">Operating & Extra:</span>
                              <span className="font-bold text-slate-900">₹{(r.extraCharges || 0).toLocaleString('en-IN')}</span>
                            </div>
                            {/* Small button to view itemised expenses */}
                            {r.extraChargesBreakdown && r.extraChargesBreakdown.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedTripForExpenses(r)}
                                className="w-full mt-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 hover:border-blue-300 rounded-lg py-1 px-2 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-all shadow-2xs group"
                              >
                                <Eye className="w-3 h-3 text-blue-600 group-hover:scale-110 transition-transform" />
                                <span>View Breakdown ({r.extraChargesBreakdown.length})</span>
                              </button>
                            )}
                            <div className="flex justify-between text-[11px] font-black pt-1 border-t border-slate-100 text-slate-900">
                              <span>Total Cost:</span>
                              <span>₹{(r.totalCost || 0).toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-0.5 min-w-[165px]">
                            <div className="flex justify-between text-[11px] text-slate-500">
                              <span>Supplier Rate:</span>
                              <span className="font-semibold text-slate-800">₹{(r.supplierRate || 0).toLocaleString('en-IN')}</span>
                            </div>
                            {r.fuelAdvance > 0 && (
                              <div className="flex justify-between text-[11px] text-slate-500">
                                <span>Fuel Advance:</span>
                                <span>₹{(r.fuelAdvance || 0).toLocaleString('en-IN')}</span>
                              </div>
                            )}
                            {r.tollCharges > 0 && (
                              <div className="flex justify-between text-[11px] text-slate-500">
                                <span>Toll:</span>
                                <span>₹{(r.tollCharges || 0).toLocaleString('en-IN')}</span>
                              </div>
                            )}
                            {r.extraCharges > 0 && (
                              <div className="flex justify-between text-[11px] text-amber-700 bg-amber-50/60 px-1 py-0.5 rounded font-semibold">
                                <span>Extra Charges:</span>
                                <span className="font-bold">₹{(r.extraCharges || 0).toLocaleString('en-IN')}</span>
                              </div>
                            )}
                            {/* Small button if extra charges exist */}
                            {r.extraChargesBreakdown && r.extraChargesBreakdown.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setSelectedTripForExpenses(r)}
                                className="w-full mt-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 hover:border-amber-300 rounded-lg py-1 px-2 text-[10.5px] font-bold flex items-center justify-center gap-1 transition-all shadow-2xs group"
                              >
                                <Eye className="w-3 h-3 text-amber-600 group-hover:scale-110 transition-transform" />
                                <span>View Extra ({r.extraChargesBreakdown.length})</span>
                              </button>
                            )}
                            <div className="flex justify-between text-[11px] font-black pt-1 border-t border-slate-100 text-slate-900">
                              <span>Total Cost:</span>
                              <span>₹{(r.totalCost || 0).toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                        )}
                      </Td>

                      {/* Gross Margin */}
                      <Td>
                        <div>
                          <span className={`font-black text-sm block ${isProfitable ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {isProfitable ? '+' : ''}₹{(r.margin || 0).toLocaleString('en-IN')}
                          </span>
                          <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                            <span className={`text-[10px] font-bold inline-block px-1.5 py-0.2 rounded border ${isProfitable ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                              {marginPct}% margin
                            </span>
                            {r.salesMargin > 0 && r.salesMargin !== r.margin && (
                              <span className="text-[10px] text-slate-400 font-medium" title={`Sales agreed margin was ₹${r.salesMargin.toLocaleString('en-IN')}`}>
                                (Sales: ₹{r.salesMargin.toLocaleString('en-IN')})
                              </span>
                            )}
                          </div>
                        </div>
                      </Td>

                      {/* Status / Billing */}
                      <Td>
                        <div className="space-y-1">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            r.status === "Closed" || r.status === "Delivered" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                            r.status === "Assigned" || r.status === "InTransit" ? "bg-blue-50 text-blue-700 border-blue-200" :
                            "bg-slate-100 text-slate-600 border-slate-200"
                          }`}>
                            {r.status}
                          </span>

                          <div>
                            {r.isBilled ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-200">
                                <Receipt className="w-2.5 h-2.5" /> {r.invoiceNumber || "Invoiced"}
                              </span>
                            ) : (
                              <span className="inline-flex items-center text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200">
                                Unbilled
                              </span>
                            )}
                          </div>
                        </div>
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>

          {/* Table Summary Footer */}
          {filteredReports.length > 0 && (
            <div className="bg-slate-50 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-bold text-slate-700">
              <div className="flex flex-wrap items-center gap-2 sm:gap-4">
                <span>Filtered Results: <strong className="text-slate-900">{filteredReports.length} Trips</strong></span>
                <span className="text-slate-300">|</span>
                <span>Avg Margin: <strong className="text-emerald-700">+{totals.avgMarginPercent}%</strong></span>
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:gap-6">
                <div>
                  <span className="text-slate-500 font-medium mr-1">Total Revenue:</span>
                  <span className="text-blue-700 font-black text-sm">₹{totals.revenue.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium mr-1">Total Cost:</span>
                  <span className="text-slate-900 font-black text-sm">₹{totals.cost.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="text-slate-500 font-medium mr-1">Net Margin:</span>
                  <span className="text-emerald-700 font-black text-sm">+₹{totals.margin.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CUSTOMER BILLING SUMMARY */}
      {activeTab === 'customers' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto custom-table-scroll touch-scroll">
            <ProtoTable headers={[
              "CUSTOMER NAME", 
              "TOTAL TRIPS", 
              "GROSS FREIGHT REVENUE", 
              "DIRECT TRIP COSTS", 
              "NET PROFIT MARGIN", 
              "AVERAGE MARGIN %", 
              "BILLING STATUS"
            ]}>
              {customerSummary.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-16 text-slate-400">
                    No customer data found for this filter.
                  </Td>
                </tr>
              ) : (
                customerSummary.map((c: any, idx: number) => {
                  const marginPct = c.revenue > 0 ? ((c.margin / c.revenue) * 100).toFixed(1) : "0";
                  return (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0 text-xs">
                      <Td className="font-bold text-slate-800 text-sm">
                        {c.name}
                      </Td>
                      <Td className="font-bold text-slate-700">
                        {c.tripCount} Trips
                      </Td>
                      <Td className="font-bold text-blue-700 text-sm">
                        ₹{c.revenue.toLocaleString('en-IN')}
                      </Td>
                      <Td className="font-semibold text-slate-700">
                        ₹{c.cost.toLocaleString('en-IN')}
                      </Td>
                      <Td className="font-black text-emerald-700 text-sm">
                        +₹{c.margin.toLocaleString('en-IN')}
                      </Td>
                      <Td>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-xs bg-emerald-50 text-emerald-700 border border-emerald-200">
                          +{marginPct}%
                        </span>
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                            {c.billedCount} Invoiced
                          </span>
                          {c.unbilledCount > 0 && (
                            c.customerId ? (
                              <Link
                                href={`/payments/invoices?customerId=${c.customerId}`}
                                className="text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded border border-amber-200 transition-colors"
                              >
                                {c.unbilledCount} Unbilled →
                              </Link>
                            ) : (
                              <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                                {c.unbilledCount} Unbilled
                              </span>
                            )
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>
        </div>
      )}

      {/* TAB 3: VENDOR SETTLEMENT SUMMARY */}
      {activeTab === 'vendors' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto custom-table-scroll touch-scroll">
            <ProtoTable headers={[
              "VENDOR / CARRIER NAME", 
              "TOTAL TRIPS HANDLED", 
              "TOTAL FREIGHT PAYABLES", 
              "FUEL & TOLL EXPENSES", 
              "SETTLED TRIPS", 
              "PENDING SETTLEMENT"
            ]}>
              {vendorSummary.length === 0 ? (
                <tr>
                  <Td colSpan={6} className="text-center py-16 text-slate-400">
                    No vendor data found for this filter.
                  </Td>
                </tr>
              ) : (
                vendorSummary.map((v: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0 text-xs">
                    <Td className="font-bold text-slate-800 text-sm">
                      {v.name}
                    </Td>
                    <Td className="font-bold text-slate-700">
                      {v.tripCount} Trips
                    </Td>
                    <Td className="font-bold text-slate-900 text-sm">
                      ₹{v.totalCost.toLocaleString('en-IN')}
                    </Td>
                    <Td className="font-semibold text-slate-600">
                      ₹{v.fuelTolls.toLocaleString('en-IN')}
                    </Td>
                    <Td>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-xs bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {v.settledCount} Settled
                      </span>
                    </Td>
                    <Td>
                      {v.pendingSettlementCount > 0 ? (
                        <Link
                          href="/payments/settlements"
                          className="inline-flex items-center px-2 py-0.5 rounded-md font-bold text-xs bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 transition-colors"
                        >
                          {v.pendingSettlementCount} Pending →
                        </Link>
                      ) : (
                        <span className="text-slate-400 font-semibold text-xs">All Clear</span>
                      )}
                    </Td>
                  </tr>
                ))
              )}
            </ProtoTable>
          </div>
        </div>
      )}

      {/* TAB 4: ROUTE CORRIDORS P&L */}
      {activeTab === 'routes' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto custom-table-scroll touch-scroll">
            <ProtoTable headers={[
              "ROUTE CORRIDOR",
              "TRIP VOLUME",
              "TONNAGE",
              "GROSS REVENUE",
              "DIRECT COSTS",
              "NET PROFIT MARGIN",
              "AVG MARGIN %"
            ]}>
              {routeSummary.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="text-center py-16 text-slate-400">
                    No route corridor data found for this filter.
                  </Td>
                </tr>
              ) : (
                routeSummary.map((rt: any, idx: number) => {
                  const marginPct = rt.revenue > 0 ? ((rt.margin / rt.revenue) * 100).toFixed(1) : "0";
                  const isProfitable = rt.margin >= 0;
                  return (
                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0 text-xs">
                      <Td className="font-bold text-slate-800 text-sm">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          <span>{rt.source}</span>
                          <span className="text-slate-300">→</span>
                          <span>{rt.destination}</span>
                        </div>
                      </Td>
                      <Td className="font-bold text-slate-700">
                        {rt.tripCount} Trips
                      </Td>
                      <Td className="font-medium text-slate-600">
                        {rt.totalWeight.toLocaleString('en-IN')} Tons
                      </Td>
                      <Td className="font-bold text-blue-700 text-sm">
                        ₹{rt.revenue.toLocaleString('en-IN')}
                      </Td>
                      <Td className="font-semibold text-slate-700">
                        ₹{rt.cost.toLocaleString('en-IN')}
                      </Td>
                      <Td className={`font-black text-sm ${isProfitable ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {isProfitable ? '+' : ''}₹{rt.margin.toLocaleString('en-IN')}
                      </Td>
                      <Td>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-md font-bold text-xs border ${
                          isProfitable
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          {isProfitable ? '+' : ''}{marginPct}%
                        </span>
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>
        </div>
      )}

      {/* MODAL: ITEMISED EXTRA & OPERATING EXPENSES BREAKDOWN */}
      {selectedTripForExpenses && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-4 sm:py-5 border-b border-slate-200 flex items-start justify-between bg-slate-50/80">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {selectedTripForExpenses.tripId}
                  </span>
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                    selectedTripForExpenses.isOwnFleet 
                      ? 'bg-purple-50 text-purple-700 border-purple-200' 
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}>
                    {selectedTripForExpenses.isOwnFleet ? 'Own Fleet Direct Asset' : '3rd Party Vendor Trip'}
                  </span>
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${
                    selectedTripForExpenses.pricingModel === 'Contract'
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}>
                    {selectedTripForExpenses.pricingModel || 'Spot'} Pricing
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 mt-2">
                  Itemised Direct Operating & Extra Expenses
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Customer: <strong className="text-slate-800">{selectedTripForExpenses.customerName}</strong> • Route: <strong className="text-slate-800">{selectedTripForExpenses.source} → {selectedTripForExpenses.destination}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripForExpenses(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors shrink-0 ml-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Financial Summary Strip */}
            <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[10.5px]">Selling Price (Rev):</span>
                <span className="font-bold text-white text-sm">₹{(selectedTripForExpenses.customerRate || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10.5px]">{selectedTripForExpenses.isOwnFleet ? 'Vehicle Buy Cost:' : 'Supplier Freight:'}</span>
                <span className="font-bold text-slate-200 text-sm">₹{(selectedTripForExpenses.supplierRate || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10.5px]">Total Extra / Ops:</span>
                <span className="font-bold text-amber-400 text-sm">₹{(selectedTripForExpenses.extraCharges || 0).toLocaleString('en-IN')}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10.5px]">Realized Gross Margin:</span>
                <span className={`font-black text-sm ${(selectedTripForExpenses.margin || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {(selectedTripForExpenses.margin || 0) >= 0 ? '+' : ''}₹{(selectedTripForExpenses.margin || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Expenses Table */}
            <div className="p-4 sm:p-6 overflow-y-auto max-h-[50vh]">
              {(!selectedTripForExpenses.extraChargesBreakdown || selectedTripForExpenses.extraChargesBreakdown.length === 0) ? (
                <div className="text-center py-10 text-slate-400 text-xs font-semibold">
                  No itemised extra expenses were recorded for this trip.
                </div>
              ) : (
                <div className="overflow-x-auto custom-table-scroll touch-scroll">
                  <table className="w-full text-xs text-left min-w-[500px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400 uppercase tracking-wider text-[10px] font-bold">
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">Expense Head</th>
                        <th className="py-2.5 px-3">Category / Source</th>
                        <th className="py-2.5 px-3">Remarks / Description</th>
                        <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedTripForExpenses.extraChargesBreakdown.map((item: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-3 font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="py-3 px-3 font-bold text-slate-800">{item.title}</td>
                          <td className="py-3 px-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-extrabold ${
                              item.source === 'Sales Cost Sheet' 
                                ? 'bg-blue-50 text-blue-700 border border-blue-200' 
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}>
                              {item.source}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-500 max-w-[200px] truncate" title={item.description || ''}>
                            {item.description || '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-black text-slate-900">
                            ₹{Number(item.amount || 0).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 font-bold text-slate-900 bg-slate-50/60">
                        <td colSpan={4} className="py-3 px-3 text-right uppercase tracking-wider text-[11px]">
                          Total Extra Operating Expenses:
                        </td>
                        <td className="py-3 px-3 text-right font-black text-blue-700 text-sm">
                          ₹{(selectedTripForExpenses.extraCharges || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="text-[11px] text-slate-500 text-center sm:text-left">
                {selectedTripForExpenses.isOwnFleet 
                  ? "✓ Gross Margin is calculated as Customer Selling Price minus Total Operating Expenses."
                  : "✓ Realized margin equals Sales Quotation agreed margin minus any on-road route charges."}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTripForExpenses(null)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-bold py-2 px-5 rounded-xl text-xs transition-colors shadow-xs w-full sm:w-auto"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
