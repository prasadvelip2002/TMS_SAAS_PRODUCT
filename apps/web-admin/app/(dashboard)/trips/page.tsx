"use client";

import { useEffect, useMemo, useState } from "react";
import { getIndents, getTrips, fetchApi, notifyTripDriverWhatsApp } from "@/lib/api";
import { ProtoTable, Td, Badge, RouteTrack } from "@/components/PrototypeUI";
import { IndentForm } from "@/components/IndentForm";
import { TripAssignmentForm } from "@/components/TripAssignmentForm";
import { BreakdownTransferModal } from "@/components/BreakdownTransferModal";
import {
  MapPin, X, Activity, FileText, Truck, Grid, List, Plus, Search,
  Smartphone, RefreshCw, Printer, CheckCircle2, Clock, Navigation,
  Package, MessageSquare, Building2, ArrowRight, Wallet, Receipt, AlertTriangle
} from "lucide-react";
import Link from "next/link";
import { formatTime12H } from "@/lib/utils";

function SlideOver({ isOpen, onClose, title, subtitle, children }: any) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div
        className="absolute inset-0 bg-slate-900/25 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />
      <div className="relative w-full max-w-full sm:max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
        <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70 shrink-0">
          <div className="min-w-0">
            <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight truncate">{title}</h3>
            {subtitle && <p className="text-xs sm:text-[13px] font-medium text-slate-500 mt-0.5 truncate">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-xl transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 scrollbar-hide touch-scroll">
          {children}
        </div>
      </div>
    </div>
  );
}

const TRIP_STAGES = ['Indent', 'Confirmed', 'Assigned', 'In Transit', 'Delivered', 'POD', 'Approved', 'Closed'];

type TripStatusFilter = 'ALL' | 'PENDING_ASSIGNMENT' | 'ASSIGNED' | 'IN_TRANSIT' | 'DELIVERED' | 'CLOSED';

export default function TripsPage() {
  const [indents, setIndents] = useState<any[]>([]);
  const [trips, setTrips] = useState<any[]>([]);
  const [isIndentModalOpen, setIsIndentModalOpen] = useState(false);
  const [assigningIndent, setAssigningIndent] = useState<any | null>(null);
  const [selectedTrip, setSelectedTrip] = useState<any | null>(null);
  const [breakdownTrip, setBreakdownTrip] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<'indents' | 'trips'>('indents');
  const [statusFilter, setStatusFilter] = useState<TripStatusFilter>('ALL');
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [searchQuery, setSearchQuery] = useState("");
  const [sendingWaTripId, setSendingWaTripId] = useState<number | null>(null);

  const loadData = async (manual = false) => {
    if (manual) setIsRefreshing(true);
    try {
      const [ind, trp] = await Promise.all([getIndents(), getTrips()]);
      setIndents(Array.isArray(ind) ? ind : []);
      setTrips(Array.isArray(trp) ? trp : []);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const isFleetAssigned = (trip: any) => Boolean(trip.vehicleId && trip.driverId);

  const normalizeTripCategory = (trip: any): Exclude<TripStatusFilter, 'ALL'> => {
    if (trip.invoice?.status === 'Paid' || trip.status === 'Closed' || trip.status === 'Approved') return 'CLOSED';
    if (trip.status === 'POD_Uploaded' || trip.status === 'Delivered') return 'DELIVERED';
    if (!isFleetAssigned(trip) && (trip.status === 'Pending Assignment' || trip.status === 'Assigned')) return 'PENDING_ASSIGNMENT';
    if (['In_Transit', 'InTransit', 'Started', 'Active'].includes(trip.status)) return 'IN_TRANSIT';
    return 'ASSIGNED';
  };

  const getDisplayStatus = (trip: any): string => {
    if (trip.invoice?.status === 'Paid') return 'Paid';
    if (!isFleetAssigned(trip) && (trip.status === 'Pending Assignment' || trip.status === 'Assigned')) {
      return 'Pending Assignment';
    }
    const map: Record<string, string> = {
      'In_Transit': 'In Transit',
      'InTransit': 'In Transit',
      'Started': 'In Transit',
      'Active': 'In Transit',
      'POD_Uploaded': 'POD Uploaded',
    };
    return map[trip.status] || trip.status || 'Assigned';
  };

  const getStageIdx = (trip: any) => {
    if (trip.invoice?.status === 'Paid' || trip.status === 'Closed') return 7;
    if (trip.status === 'Approved') return 6;
    if (trip.status === 'POD_Uploaded' || (trip.podUploadedDate && trip.status === 'Delivered')) return 5;
    if (trip.status === 'Delivered') return 4;
    if (!isFleetAssigned(trip) || trip.status === 'Pending Assignment') return 1;
    if (['In_Transit', 'InTransit', 'Started', 'Active'].includes(trip.status)) return 3;
    if (trip.status === 'Assigned') return 2;
    return 2;
  };

  const getBadgeColor = (statusLabel: string): 'blue' | 'orange' | 'green' | 'red' | 'grey' | 'purple' => {
    switch (statusLabel) {
      case 'Pending Assignment': return 'orange';
      case 'Assigned': return 'blue';
      case 'In Transit': return 'blue';
      case 'Delivered': return 'orange';
      case 'POD Uploaded': return 'purple';
      case 'Approved':
      case 'Closed':
      case 'Paid': return 'green';
      default: return 'grey';
    }
  };

  const getLegBadge = (legType?: string, serviceScope?: string) => {
    if (legType === "RescueLeg") {
      return <span className="inline-flex items-center px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Rescue Leg</span>;
    }
    if (legType === "BreakdownLeg1") {
      return <span className="inline-flex items-center px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Breakdown Leg 1</span>;
    }
    if (legType === "InboundLeg1" || serviceScope === "SourceToHub") {
      return <span className="inline-flex items-center px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Leg 1</span>;
    }
    if (legType === "OutboundLeg2") {
      return <span className="inline-flex items-center px-2 py-0.5 bg-purple-50 text-purple-700 border border-purple-200 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Leg 2</span>;
    }
    if (legType === "EntireRoute" || serviceScope === "EntireRoute") {
      return <span className="inline-flex items-center px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Full Route</span>;
    }
    return <span className="inline-flex items-center px-2 py-0.5 bg-slate-100 text-slate-600 border border-slate-200 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap">Direct</span>;
  };

  const canAddOutboundLeg = (trip: any) => {
    if (!trip.indent?.warehouseLocation) return false;
    if (trip.legType === "OutboundLeg2" || trip.legType === "EntireRoute" || trip.serviceScope === "EntireRoute") return false;
    const hasOutbound = trips.some(t => t.parentTripId === trip.id || (t.indentId === trip.indentId && t.legType === "OutboundLeg2"));
    if (hasOutbound) return false;
    return trip.legType === "InboundLeg1" || trip.serviceScope === "SourceToHub";
  };

  const availableBranches = useMemo(() => {
    const names = new Set<string>();
    indents.forEach(i => { if (i.branch?.name) names.add(i.branch.name); });
    trips.forEach(t => {
      if (t.branch?.name) names.add(t.branch.name);
      else if (t.indent?.branch?.name) names.add(t.indent.branch.name);
    });
    return Array.from(names);
  }, [indents, trips]);

  const pendingIndents = useMemo(
    () => indents.filter(i => i.status !== 'Assigned' && i.status !== 'Closed' && i.status !== 'Cancelled'),
    [indents]
  );

  const kpis = useMemo(() => {
    return {
      pendingIndents: pendingIndents.length,
      pendingAssignment: trips.filter(t => normalizeTripCategory(t) === 'PENDING_ASSIGNMENT').length,
      inTransit: trips.filter(t => normalizeTripCategory(t) === 'IN_TRANSIT').length,
      delivered: trips.filter(t => normalizeTripCategory(t) === 'DELIVERED').length,
      closed: trips.filter(t => normalizeTripCategory(t) === 'CLOSED').length,
      assigned: trips.filter(t => normalizeTripCategory(t) === 'ASSIGNED').length,
    };
  }, [pendingIndents, trips]);

  const filteredPendingIndents = useMemo(() => {
    return pendingIndents.filter(i => {
      if (branchFilter !== 'ALL' && i.branch?.name !== branchFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        `ind-${1000 + i.id}`.toLowerCase().includes(q) ||
        i.id.toString().includes(q) ||
        i.customer?.name?.toLowerCase().includes(q) ||
        i.source?.toLowerCase().includes(q) ||
        i.destination?.toLowerCase().includes(q) ||
        i.warehouseLocation?.toLowerCase().includes(q) ||
        i.material?.toLowerCase().includes(q) ||
        i.vehicleType?.toLowerCase().includes(q) ||
        i.status?.toLowerCase().includes(q)
      );
    });
  }, [pendingIndents, branchFilter, searchQuery]);

  const filteredTrips = useMemo(() => {
    return trips.filter(t => {
      const cat = normalizeTripCategory(t);
      if (statusFilter !== 'ALL' && cat !== statusFilter) return false;
      const bName = t.branch?.name || t.indent?.branch?.name;
      if (branchFilter !== 'ALL' && bName !== branchFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        `trp-${1000 + t.id}`.toLowerCase().includes(q) ||
        t.id.toString().includes(q) ||
        t.indent?.customer?.name?.toLowerCase().includes(q) ||
        t.indent?.source?.toLowerCase().includes(q) ||
        t.indent?.destination?.toLowerCase().includes(q) ||
        t.indent?.warehouseLocation?.toLowerCase().includes(q) ||
        t.vehicle?.vehicleNumber?.toLowerCase().includes(q) ||
        t.driver?.name?.toLowerCase().includes(q) ||
        getDisplayStatus(t).toLowerCase().includes(q) ||
        t.lrNumber?.toLowerCase().includes(q) ||
        t.vendor?.name?.toLowerCase().includes(q)
      );
    });
  }, [trips, statusFilter, branchFilter, searchQuery]);

  const handleCreateOutboundLeg = async (tripId: number) => {
    if (!confirm("Generate a next leg for this Trip?")) return;
    try {
      await fetchApi(`/Trips/${tripId}/create-outbound-leg`, { method: "POST" });
      loadData(true);
    } catch (e) {
      console.error(e);
      alert("Failed to create outbound leg");
    }
  };

  const handleUpdateStatus = async (tripId: number, newStatus: string) => {
    if (!confirm(`Confirm updating Trip #${1000 + tripId} to ${newStatus}?`)) return;
    try {
      await fetchApi(`/Trips/${tripId}/Status`, {
        method: "POST",
        body: JSON.stringify({ status: newStatus })
      });
      loadData(true);
    } catch (e: any) {
      console.error(e);
      alert(e.message || "Failed to update status");
    }
  };

  const handleGenerateLR = async (tripId: number) => {
    if (!confirm("Generate a new Lorry Receipt (LR) for this trip?")) return;
    try {
      await fetchApi(`/Trips/${tripId}/generate-lr`, { method: "POST" });
      loadData(true);
    } catch (e: any) {
      console.error(e);
      alert(e?.message || "Failed to generate LR");
    }
  };

  const handleSendDriverWhatsApp = async (trip: any) => {
    setSendingWaTripId(trip.id);
    try {
      const res: any = await notifyTripDriverWhatsApp(trip.id);
      if (res?.success) {
        alert(`✅ Trip & GPS link dispatched via WhatsApp Business API to ${trip.driver?.name || 'Driver'}!`);
      } else {
        alert(res?.errorMessage || "WhatsApp dispatch could not be completed.");
      }
    } catch (err: any) {
      alert(err?.message || "Failed to send WhatsApp notification.");
    } finally {
      setSendingWaTripId(null);
    }
  };

  const renderPrimaryTripAction = (trip: any) => {
    const isTransit = ['Started', 'In_Transit', 'InTransit', 'Active'].includes(trip.status);
    if (!isFleetAssigned(trip)) {
      return (
        <Link href="/trips/assignment" onClick={(e) => e.stopPropagation()}>
          <button className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap">
            Assign Fleet
          </button>
        </Link>
      );
    }
    if (trip.status === "Assigned" && !trip.lrNumber) {
      return (
        <button
          onClick={(e) => { e.stopPropagation(); handleGenerateLR(trip.id); }}
          className="bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap"
        >
          Generate LR
        </button>
      );
    }
    if (trip.status === "Assigned" && trip.lrNumber) {
      return (
        <button
          onClick={(e) => { e.stopPropagation(); handleUpdateStatus(trip.id, "Started"); }}
          className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap"
        >
          Start Trip
        </button>
      );
    }
    if (isTransit) {
      return (
        <button
          onClick={(e) => { e.stopPropagation(); handleUpdateStatus(trip.id, "Delivered"); }}
          className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap"
        >
          Mark Delivered
        </button>
      );
    }
    if (trip.status === "Delivered" || trip.status === "POD_Uploaded") {
      return (
        <Link href="/trips/pod" onClick={(e) => e.stopPropagation()}>
          <button className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wide transition-colors whitespace-nowrap">
            Review POD
          </button>
        </Link>
      );
    }
    return null;
  };

  return (
    <div className="max-w-[1600px] mx-auto pb-8 flex flex-col w-full space-y-5">

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Trip &amp; Indent Control Tower</h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Monitor open indents, vehicle dispatch, live transit milestones, LR &amp; POD lifecycle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {availableBranches.length > 1 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-[40px] bg-white border border-slate-200 rounded-xl px-3 text-xs font-bold text-slate-700 outline-none focus:border-blue-500 shadow-2xs"
            >
              <option value="ALL">All Branches</option>
              {availableBranches.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          )}

          <div className="relative flex-1 sm:flex-initial sm:w-[250px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={activeTab === 'indents' ? "Search indents, customer, route..." : "Search TRP, customer, vehicle, LR..."}
              className="w-full h-[40px] bg-white border border-slate-200 rounded-xl pl-9 pr-8 text-xs font-medium outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 transition-all shadow-2xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            title="Refresh Data"
            className="h-[40px] px-3 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-2xs flex items-center gap-1.5 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-blue-600' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <div className="flex items-center gap-1 bg-white rounded-xl shadow-2xs ring-1 ring-slate-200/80 p-1">
            <button
              onClick={() => setViewMode('grid')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${viewMode === 'grid' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <Grid className="w-3.5 h-3.5" /> Grid
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${viewMode === 'list' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-50'}`}
            >
              <List className="w-3.5 h-3.5" /> Table
            </button>
          </div>

          <button
            onClick={() => setIsIndentModalOpen(true)}
            className="h-[40px] bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 rounded-xl shadow-sm transition-all flex items-center gap-1.5 text-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Create Indent</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('indents')}
          className={`text-left rounded-2xl border p-4 transition-all shadow-2xs ${activeTab === 'indents' ? 'bg-blue-50/70 border-blue-300 ring-2 ring-blue-500/10' : 'bg-white border-slate-200 hover:border-blue-200'
            }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Pending Indents</span>
            <FileText className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">{kpis.pendingIndents}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Open client requests</div>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('trips'); setStatusFilter(statusFilter === 'PENDING_ASSIGNMENT' ? 'ALL' : 'PENDING_ASSIGNMENT'); }}
          className={`text-left rounded-2xl border p-4 transition-all shadow-2xs ${activeTab === 'trips' && statusFilter === 'PENDING_ASSIGNMENT' ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-500/15' : 'bg-white border-slate-200 hover:border-amber-200'
            }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Awaiting Fleet</span>
            <Clock className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{kpis.pendingAssignment}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Need vehicle &amp; driver</div>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('trips'); setStatusFilter(statusFilter === 'IN_TRANSIT' ? 'ALL' : 'IN_TRANSIT'); }}
          className={`text-left rounded-2xl border p-4 transition-all shadow-2xs ${activeTab === 'trips' && statusFilter === 'IN_TRANSIT' ? 'bg-sky-50 border-sky-300 ring-2 ring-sky-500/15' : 'bg-white border-slate-200 hover:border-sky-200'
            }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>In Transit</span>
            <Navigation className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-sky-700 mt-1">{kpis.inTransit}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Currently on road</div>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('trips'); setStatusFilter(statusFilter === 'DELIVERED' ? 'ALL' : 'DELIVERED'); }}
          className={`text-left rounded-2xl border p-4 transition-all shadow-2xs ${activeTab === 'trips' && statusFilter === 'DELIVERED' ? 'bg-purple-50 border-purple-300 ring-2 ring-purple-500/15' : 'bg-white border-slate-200 hover:border-purple-200'
            }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>POD / Delivered</span>
            <Package className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-black text-purple-700 mt-1">{kpis.delivered}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Pending POD verification</div>
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('trips'); setStatusFilter(statusFilter === 'CLOSED' ? 'ALL' : 'CLOSED'); }}
          className={`text-left rounded-2xl border p-4 transition-all shadow-2xs col-span-2 sm:col-span-1 ${activeTab === 'trips' && statusFilter === 'CLOSED' ? 'bg-emerald-50 border-emerald-300 ring-2 ring-emerald-500/15' : 'bg-white border-slate-200 hover:border-emerald-200'
            }`}
        >
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Closed &amp; Billed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{kpis.closed}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Completed trips</div>
        </button>
      </div>

      {/* Tabs + Status Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-1">
        <div className="flex gap-6 overflow-x-auto scrollbar-hide">
          <button
            onClick={() => setActiveTab('indents')}
            className={`font-semibold text-sm pb-2.5 border-b-2 transition-colors shrink-0 ${activeTab === 'indents' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            Pending Indents
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold ${activeTab === 'indents' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
              {pendingIndents.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('trips')}
            className={`font-semibold text-sm pb-2.5 border-b-2 transition-colors shrink-0 ${activeTab === 'trips' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            Active &amp; Past Trips
            <span className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold ${activeTab === 'trips' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
              {trips.length}
            </span>
          </button>
        </div>

        {activeTab === 'trips' && (
          <div className="flex flex-wrap items-center gap-1.5 pb-2">
            {[
              { id: 'ALL', label: `All (${trips.length})` },
              { id: 'PENDING_ASSIGNMENT', label: `Pending (${kpis.pendingAssignment})` },
              { id: 'ASSIGNED', label: `Assigned (${kpis.assigned})` },
              { id: 'IN_TRANSIT', label: `In Transit (${kpis.inTransit})` },
              { id: 'DELIVERED', label: `Delivered (${kpis.delivered})` },
              { id: 'CLOSED', label: `Closed (${kpis.closed})` },
            ].map((chip) => (
              <button
                key={chip.id}
                onClick={() => setStatusFilter(chip.id as TripStatusFilter)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${statusFilter === chip.id
                  ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main View */}
      {isLoading ? (
        <div className="flex justify-center p-16">
          <Activity className="animate-spin text-blue-600 w-8 h-8" />
        </div>
      ) : activeTab === 'indents' ? (
        viewMode === 'list' ? (
          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
            <ProtoTable headers={["INDENT #", "CUSTOMER", "ROUTE", "CARGO & TRUCK", "SCHEDULED DATE", "STATUS", "ACTIONS"]}>
              {filteredPendingIndents.length === 0 ? (
                <tr>
                  <Td colSpan={7} className="p-0 hover:bg-transparent">
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                      <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4">
                        <FileText className="w-7 h-7" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mb-1">
                        {searchQuery ? "No matching indents found" : "No pending indents"}
                      </h3>
                      <p className="text-slate-500 text-xs max-w-sm">
                        {searchQuery ? `No indents matched "${searchQuery}".` : "All open indents have been assigned to trips."}
                      </p>
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredPendingIndents.map(indent => (
                  <tr key={indent.id} className="hover:bg-slate-50 transition-colors">
                    <Td className="font-mono font-bold text-[12.5px] whitespace-nowrap">
                      IND-{1000 + indent.id}
                      {indent.branch?.name && (
                        <div className="text-[10.5px] font-sans font-medium text-slate-400 mt-0.5">{indent.branch.name}</div>
                      )}
                    </Td>
                    <Td>
                      <div className="font-semibold text-slate-900">{indent.customer?.name || "—"}</div>
                      {indent.customer?.phone && <div className="text-[11px] text-slate-400">{indent.customer.phone}</div>}
                    </Td>
                    <Td className="text-[12.5px]">
                      {indent.warehouseLocation ? (
                        <div className="flex items-center gap-1.5 flex-wrap font-medium text-slate-800">
                          <span>{indent.source}</span>
                          <span className="text-slate-300">→</span>
                          <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 whitespace-nowrap">
                            {indent.warehouseLocation} (Hub)
                          </span>
                          <span className="text-slate-300">→</span>
                          <span>{indent.destination}</span>
                        </div>
                      ) : (
                        <span className="font-medium text-slate-800">{indent.source} &rarr; {indent.destination}</span>
                      )}
                    </Td>
                    <Td className="text-[12px]">
                      <div className="font-medium text-slate-800">{indent.material} ({indent.weight}T)</div>
                      <div className="text-[11px] text-slate-400">{indent.vehicleType || "—"}</div>
                    </Td>
                    <Td className="text-[12px] whitespace-nowrap">
                      {new Date(indent.loadingDate).toLocaleDateString()}
                      {indent.loadingTime ? ` @ ${formatTime12H(indent.loadingTime)}` : ''}
                    </Td>
                    <Td><Badge color="orange">{indent.status}</Badge></Td>
                    <Td className="whitespace-nowrap">
                      <button
                        onClick={() => setAssigningIndent(indent)}
                        className="bg-blue-50 border border-blue-200 hover:bg-blue-600 hover:text-white text-blue-700 font-bold px-3 py-1.5 rounded-lg transition-all text-[12px]"
                      >
                        Assign Trip
                      </button>
                    </Td>
                  </tr>
                ))
              )}
            </ProtoTable>
          </div>
        ) : (
          filteredPendingIndents.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 flex flex-col items-center justify-center text-center">
              <FileText className="w-10 h-10 text-slate-300 mb-3" />
              <h3 className="text-lg font-bold text-slate-900">No pending indents</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredPendingIndents.map(indent => (
                <div key={indent.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col">
                  <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <div className="bg-blue-100 text-blue-700 p-1.5 rounded-lg">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-mono font-bold text-slate-900 text-sm">IND-{1000 + indent.id}</div>
                        <div className="text-[11px] text-slate-500 font-medium">{indent.customer?.name}</div>
                      </div>
                    </div>
                    <Badge color="orange">{indent.status}</Badge>
                  </div>
                  <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/30 space-y-2 text-xs">
                    <div className="font-bold text-slate-800">
                      {indent.source} {indent.warehouseLocation ? `→ ${indent.warehouseLocation} (Hub)` : ""} → {indent.destination}
                    </div>
                    <div className="text-slate-500">
                      {indent.material} ({indent.weight}T) · {indent.vehicleType} · {new Date(indent.loadingDate).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="p-4 bg-white mt-auto">
                    <button
                      onClick={() => setAssigningIndent(indent)}
                      className="w-full bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 font-bold py-2.5 rounded-xl transition-all text-sm flex items-center justify-center gap-2"
                    >
                      <Truck className="w-4 h-4" /> Assign Trip
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )
      ) : (
        viewMode === 'list' ? (
          <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
            <ProtoTable headers={["TRIP #", "CUSTOMER & ROUTE", "VEHICLE & DRIVER", "PROGRESS", "STATUS", "ACTIONS"]} minWidth="920px">
              {filteredTrips.length === 0 ? (
                <tr>
                  <Td colSpan={6} className="p-0 hover:bg-transparent">
                    <div className="p-16 flex flex-col items-center justify-center text-center">
                      <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-4">
                        <Truck className="w-7 h-7" />
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 mb-1">
                        {searchQuery || statusFilter !== 'ALL' ? "No matching trips found" : "No trips found"}
                      </h3>
                      <p className="text-slate-500 text-xs max-w-sm">
                        {searchQuery || statusFilter !== 'ALL'
                          ? "Try clearing your search or status filter."
                          : "There are no trips recorded in the system yet."}
                      </p>
                    </div>
                  </Td>
                </tr>
              ) : (
                filteredTrips.map(trip => {
                  const statusLabel = getDisplayStatus(trip);
                  const assigned = isFleetAssigned(trip);
                  return (
                    <tr
                      key={trip.id}
                      onClick={() => setSelectedTrip(trip)}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                    >
                      <Td className="whitespace-nowrap">
                        <div className="font-mono font-bold text-[12.5px] text-slate-900">TRP-{1000 + trip.id}</div>
                        <div className="mt-1 flex items-center gap-1">
                          {getLegBadge(trip.legType, trip.serviceScope)}
                        </div>
                      </Td>

                      <Td>
                        <div className="font-bold text-slate-900 text-[12.5px]">
                          {trip.indent?.customer?.name || "Walk-in / Customer"}
                        </div>
                        {trip.indent?.warehouseLocation ? (
                          <div className="flex items-center gap-1 flex-wrap text-[11.5px] text-slate-600 mt-0.5">
                            <span>{trip.indent?.source}</span>
                            <span className="text-slate-300">→</span>
                            <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0 rounded text-[10px]">
                              {trip.indent?.warehouseLocation} (Hub)
                            </span>
                            <span className="text-slate-300">→</span>
                            <span>{trip.indent?.destination}</span>
                          </div>
                        ) : (
                          <div className="text-[12px] text-slate-600 font-medium mt-0.5">
                            {trip.indent?.source || "—"} <span className="text-slate-300">→</span> {trip.indent?.destination || "—"}
                          </div>
                        )}
                        {(trip.indent?.material || trip.lrNumber || trip.ewayBillNumber) && (
                          <div className="text-[10.5px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            {trip.indent?.material && <span>{trip.indent.material} ({trip.indent.weight}T)</span>}
                            {trip.lrNumber && <span>· LR: {trip.lrNumber}</span>}
                            {trip.ewayBillNumber && (
                              <span className={`px-1.5 py-0.2 rounded font-mono font-semibold border ${
                                trip.ewayBillValidUntil && new Date(trip.ewayBillValidUntil).getTime() < Date.now() && !['Delivered','Completed','Closed'].includes(trip.status)
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}>
                                EWB: {trip.ewayBillNumber}
                              </span>
                            )}
                          </div>
                        )}
                      </Td>

                      <Td className="whitespace-nowrap">
                        <div className="font-mono font-bold text-[12px] text-slate-800">
                          {trip.vehicle?.vehicleNumber || "Unassigned"}
                        </div>
                        {trip.previousVehicleNumber && (
                          <div className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded inline-block mt-0.5">
                            Rescued from {trip.previousVehicleNumber}
                          </div>
                        )}
                        <div className="text-[11.5px] text-slate-500 mt-0.5">
                          {trip.driver?.name || "No Driver"}
                          {trip.driver?.phone ? ` · ${trip.driver.phone}` : ""}
                        </div>
                      </Td>

                      <Td className="w-[210px]">
                        <RouteTrack stages={TRIP_STAGES} currentIdx={getStageIdx(trip)} />
                      </Td>

                      <Td className="whitespace-nowrap">
                        <Badge color={getBadgeColor(statusLabel)}>
                          {statusLabel}
                        </Badge>
                      </Td>

                      <Td className="whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {renderPrimaryTripAction(trip)}

                          {canAddOutboundLeg(trip) && (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleCreateOutboundLeg(trip.id); }}
                              className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap"
                            >
                              + Leg 2
                            </button>
                          )}

                          {assigned && (
                            <>
                              <Link href={`/trips/${trip.id}/tracking`} onClick={(e) => e.stopPropagation()}>
                                <button
                                  title="Live GPS Tracking"
                                  className="p-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 rounded-lg transition-colors"
                                >
                                  <MapPin className="w-3.5 h-3.5" />
                                </button>
                              </Link>
                              <a
                                href={`/driver/trip/${trip.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                title="Open Driver Smartphone Console"
                                className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg transition-colors"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                              </a>
                              {trip.driver?.phone && (
                                <button
                                  type="button"
                                  disabled={sendingWaTripId === trip.id}
                                  onClick={(e) => { e.stopPropagation(); handleSendDriverWhatsApp(trip); }}
                                  title={`Send Tracking Link directly to ${trip.driver.name} via WhatsApp API`}
                                  className="p-1.5 bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 rounded-lg transition-colors disabled:opacity-50"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {['Assigned', 'In_Transit', 'InTransit', 'Started', 'Active'].includes(trip.status) && (
                                <button
                                  type="button"
                                  onClick={(e) => { e.stopPropagation(); setBreakdownTrip(trip); }}
                                  title="Report Breakdown & Transfer Goods to Rescue Truck"
                                  className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg transition-colors"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}

                          {trip.lrNumber && (
                            <a
                              href={`/trips/${trip.id}/lr`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              title="Print Lorry Receipt"
                              className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })
              )}
            </ProtoTable>
          </div>
        ) : (
          filteredTrips.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-16 flex flex-col items-center justify-center text-center">
              <Truck className="w-10 h-10 text-slate-300 mb-3" />
              <h3 className="text-lg font-bold text-slate-900">No matching trips</h3>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredTrips.map(trip => {
                const statusLabel = getDisplayStatus(trip);
                const assigned = isFleetAssigned(trip);
                return (
                  <div
                    key={trip.id}
                    onClick={() => setSelectedTrip(trip)}
                    className="bg-white rounded-2xl shadow-sm border border-slate-200 hover:border-blue-300 overflow-hidden flex flex-col cursor-pointer transition-all"
                  >
                    <div className="bg-slate-50/80 p-4 border-b border-slate-100 flex justify-between items-center gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="bg-blue-100 text-blue-700 p-2 rounded-xl shrink-0">
                          <Truck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 text-sm">TRP-{1000 + trip.id}</span>
                            {getLegBadge(trip.legType, trip.serviceScope)}
                          </div>
                          <div className="text-xs text-slate-500 font-medium truncate mt-0.5">
                            {trip.indent?.customer?.name || "Customer"} · {trip.vehicle?.vehicleNumber || 'Unassigned'} · {trip.driver?.name || 'No Driver'}
                          </div>
                        </div>
                      </div>
                      <Badge color={getBadgeColor(statusLabel)}>{statusLabel}</Badge>
                    </div>

                    <div className="px-5 py-4 border-b border-slate-100">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                        <span className="truncate">{trip.indent?.source || '—'}</span>
                        <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 mx-2" />
                        {trip.indent?.warehouseLocation && (
                          <>
                            <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[10px] shrink-0">
                              {trip.indent.warehouseLocation} (Hub)
                            </span>
                            <ArrowRight className="w-4 h-4 text-slate-300 shrink-0 mx-2" />
                          </>
                        )}
                        <span className="truncate">{trip.indent?.destination || '—'}</span>
                      </div>
                    </div>

                    <div className="px-5 py-3 bg-slate-50/50">
                      <RouteTrack stages={TRIP_STAGES} currentIdx={getStageIdx(trip)} />
                    </div>

                    <div className="p-4 bg-white border-t border-slate-100 flex gap-2 items-center flex-wrap mt-auto">
                      {renderPrimaryTripAction(trip)}
                      {assigned && (
                        <>
                          <Link href={`/trips/${trip.id}/tracking`} onClick={(e) => e.stopPropagation()} className="px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" /> Track
                          </Link>
                          <a href={`/driver/trip/${trip.id}`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1">
                            <Smartphone className="w-3.5 h-3.5" /> Driver App
                          </a>
                        </>
                      )}
                      {trip.lrNumber && (
                        <a href={`/trips/${trip.id}/lr`} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold flex items-center gap-1 ml-auto">
                          <Printer className="w-3.5 h-3.5" /> Print LR
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )
      )}

      {/* Slide-over: Create Indent */}
      <SlideOver
        isOpen={isIndentModalOpen}
        onClose={() => setIsIndentModalOpen(false)}
        title="Create New Indent"
        subtitle="Log a new customer transport request"
      >
        <IndentForm onSuccess={() => { setIsIndentModalOpen(false); loadData(true); }} />
      </SlideOver>

      {/* Slide-over: Assign Trip */}
      <SlideOver
        isOpen={!!assigningIndent}
        onClose={() => setAssigningIndent(null)}
        title="Assign Fleet & Driver"
        subtitle={`Indent #IND-${assigningIndent ? 1000 + assigningIndent.id : ''}`}
      >
        {assigningIndent && (
          <TripAssignmentForm indent={assigningIndent} onSuccess={() => { setAssigningIndent(null); loadData(true); }} />
        )}
      </SlideOver>

      {/* Slide-over: Trip Quick Details */}
      <SlideOver
        isOpen={!!selectedTrip}
        onClose={() => setSelectedTrip(null)}
        title={selectedTrip ? `TRP-${1000 + selectedTrip.id}` : "Trip Details"}
        subtitle={selectedTrip?.indent?.customer?.name || "Consignment Summary"}
      >
        {selectedTrip && (
          <div className="space-y-5 text-xs">
            <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Current Status</div>
                <div className="mt-1 flex items-center gap-2">
                  <Badge color={getBadgeColor(getDisplayStatus(selectedTrip))}>{getDisplayStatus(selectedTrip)}</Badge>
                  {getLegBadge(selectedTrip.legType, selectedTrip.serviceScope)}
                </div>
              </div>
              {selectedTrip.lrNumber && (
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">LR Number</div>
                  <div className="font-mono font-bold text-slate-900 mt-1">{selectedTrip.lrNumber}</div>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Route &amp; Cargo</div>
              <div className="text-sm font-bold text-slate-900">
                {selectedTrip.indent?.source} {selectedTrip.indent?.warehouseLocation ? `→ ${selectedTrip.indent.warehouseLocation} (Hub)` : ""} → {selectedTrip.indent?.destination}
              </div>
              <div className="text-slate-500">
                {selectedTrip.indent?.material || "Cargo"} · {selectedTrip.indent?.weight || 0} Tons · {selectedTrip.indent?.vehicleType || "—"}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Vehicle &amp; Vendor</div>
                <div className="font-mono font-bold text-slate-900 text-sm mt-1">{selectedTrip.vehicle?.vehicleNumber || "Unassigned"}</div>
                <div className="text-slate-500 mt-0.5">{selectedTrip.vendor?.name || "Own Fleet"}</div>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">Driver</div>
                <div className="font-bold text-slate-900 text-sm mt-1">{selectedTrip.driver?.name || "Unassigned"}</div>
                <div className="text-slate-500 mt-0.5">{selectedTrip.driver?.phone || "No Phone"}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-blue-50/70 border border-blue-200/70 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-blue-600">Customer Rate</div>
                <div className="font-bold text-slate-900 text-sm mt-1">₹{Number(selectedTrip.customerRate || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Supplier Rate</div>
                <div className="font-bold text-slate-900 text-sm mt-1">₹{Number(selectedTrip.supplierRate || selectedTrip.freightCharges || 0).toLocaleString('en-IN')}</div>
              </div>
              <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-3">
                <div className="text-[10px] font-bold uppercase text-amber-700">Advance Paid</div>
                <div className="font-bold text-slate-900 text-sm mt-1">₹{Number(selectedTrip.advanceAmount || 0).toLocaleString('en-IN')}</div>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
              <RouteTrack stages={TRIP_STAGES} currentIdx={getStageIdx(selectedTrip)} />
            </div>

            {(selectedTrip.isBreakdown || selectedTrip.previousVehicleNumber) && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-1 text-xs text-rose-900">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600" />
                  Breakdown &amp; Rescue Transshipment Recorded
                </div>
                {selectedTrip.previousVehicleNumber && (
                  <div>
                    Transferred From: <strong className="font-mono">{selectedTrip.previousVehicleNumber}</strong> → <strong className="font-mono">{selectedTrip.vehicle?.vehicleNumber}</strong>
                  </div>
                )}
                {selectedTrip.breakdownLocation && (
                  <div>Spot: <strong>{selectedTrip.breakdownLocation}</strong></div>
                )}
                {selectedTrip.breakdownReason && (
                  <div>Reason: {selectedTrip.breakdownReason}</div>
                )}
              </div>
            )}

            {/* E-Way Bill Compliance Strip */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">GST E-Way Bill</div>
                <div className="font-mono font-bold text-slate-900 text-xs mt-0.5">
                  {selectedTrip.ewayBillNumber || "Not Attached"}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {selectedTrip.ewayBillValidUntil
                    ? `Valid till ${new Date(selectedTrip.ewayBillValidUntil).toLocaleString('en-IN')}`
                    : (selectedTrip.ewayBillConsignmentValue > 50000 ? "Mandatory (> ₹50,000)" : "Manage Part-B / Validity")}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Link
                  href={`/trips/eway-bills?tripId=${selectedTrip.id}`}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 border border-blue-200 font-bold text-[11px] transition-colors"
                >
                  {selectedTrip.ewayBillNumber ? "Manage EWB" : "+ Add EWB"}
                </Link>
                {selectedTrip.ewayBillNumber && (
                  <a
                    href={`/trips/${selectedTrip.id}/eway-bill`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-[11px]"
                  >
                    Print
                  </a>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              {isFleetAssigned(selectedTrip) && (
                <>
                  <Link href={`/trips/${selectedTrip.id}/tracking`} className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold flex items-center justify-center gap-1.5">
                    <MapPin className="w-4 h-4" /> Live GPS Radar
                  </Link>
                  <a href={`/driver/trip/${selectedTrip.id}`} target="_blank" rel="noopener noreferrer" className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5">
                    <Smartphone className="w-4 h-4" /> Driver Console
                  </a>
                  {['Assigned', 'In_Transit', 'InTransit', 'Started', 'Active'].includes(selectedTrip.status) && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedTrip;
                        setSelectedTrip(null);
                        setBreakdownTrip(target);
                      }}
                      className="col-span-2 py-2.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-600 hover:text-white text-rose-700 border border-rose-200 font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <AlertTriangle className="w-4 h-4" /> Report Breakdown &amp; Transfer to Rescue Truck
                    </button>
                  )}
                </>
              )}
              <Link href="/trips/charges" className="py-2.5 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold flex items-center justify-center gap-1.5">
                <Receipt className="w-4 h-4 text-amber-600" /> Extra Charges
              </Link>
              <Link href="/payments/settlements" className="py-2.5 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold flex items-center justify-center gap-1.5">
                <Wallet className="w-4 h-4 text-blue-600" /> Settlements
              </Link>
            </div>
          </div>
        )}
      </SlideOver>

      {/* Slide-over: Breakdown & Rescue Truck Transfer */}
      <BreakdownTransferModal
        trip={breakdownTrip}
        onClose={() => setBreakdownTrip(null)}
        onSuccess={() => {
          setBreakdownTrip(null);
          loadData(true);
        }}
      />
    </div>
  );
}
