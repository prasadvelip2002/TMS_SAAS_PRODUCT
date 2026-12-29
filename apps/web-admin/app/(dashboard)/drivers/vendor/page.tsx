"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import { Search, Grid, List, Plus, Users, User, X, Activity, Smartphone, Radio, AlertTriangle, CheckCircle2, MessageCircle, RefreshCw, ShieldAlert } from "lucide-react";

function getLicenseCompliance(licenseExpiry?: string) {
  if (!licenseExpiry) return { status: "untracked" as const, days: null as number | null };
  const days = Math.ceil((new Date(licenseExpiry).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (days < 0) return { status: "expired" as const, days };
  if (days <= 30) return { status: "expiring" as const, days };
  return { status: "valid" as const, days };
}

interface Driver {
  id: number;
  name: string;
  phone: string;
  licenseNumber: string;
  licenseExpiry: string;
  aadhaar: string;
  experienceYears: number | null;
  vendorId: number | null;
  vendor?: { name: string };
  currentStatus: string;
  trackingType?: string;
  trackingProvider?: string;
}

interface Vendor {
  id: number;
  name: string;
}

const DEFAULT_FORM = {
  id: 0,
  name: "",
  phone: "",
  licenseNumber: "",
  licenseExpiry: "",
  aadhaar: "",
  experienceYears: "",
  vendorId: "",
  currentStatus: "Available",
  trackingType: "MOBILE_GPS",
  trackingProvider: "MOBILE"
};

export default function VendorFleetDriversPage() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'ON_TRIP' | 'DL_ALERT'>('ALL');

  const metrics = useMemo(() => {
    let available = 0;
    let onTrip = 0;
    let dlAlert = 0;
    drivers.forEach(d => {
      if (d.currentStatus === 'Available') available++;
      if (d.currentStatus === 'On Trip') onTrip++;
      const comp = getLicenseCompliance(d.licenseExpiry);
      if (comp.status === 'expired' || comp.status === 'expiring') dlAlert++;
    });
    return { total: drivers.length, available, onTrip, dlAlert };
  }, [drivers]);

  const filteredDrivers = useMemo(() => {
    return drivers.filter(d => {
      if (statusFilter === 'AVAILABLE' && d.currentStatus !== 'Available') return false;
      if (statusFilter === 'ON_TRIP' && d.currentStatus !== 'On Trip') return false;
      if (statusFilter === 'DL_ALERT') {
        const comp = getLicenseCompliance(d.licenseExpiry);
        if (comp.status !== 'expired' && comp.status !== 'expiring') return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        d.name?.toLowerCase().includes(q) ||
        d.phone?.toLowerCase().includes(q) ||
        d.licenseNumber?.toLowerCase().includes(q) ||
        d.aadhaar?.toLowerCase().includes(q) ||
        d.currentStatus?.toLowerCase().includes(q) ||
        d.vendor?.name?.toLowerCase().includes(q)
      );
    });
  }, [drivers, statusFilter, searchQuery]);

  const loadDrivers = async () => {
    setIsLoading(true);
    try {
      const [drData, venData] = await Promise.all([
        fetchApi("/Drivers?isOwnFleet=false"),
        fetchApi("/Vendors")
      ]);
      setDrivers(Array.isArray(drData) ? drData : []);
      setVendors(Array.isArray(venData) ? venData : []);
    } catch (error) {
      console.error("Failed to fetch drivers:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDrivers();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        ...formData,
        experienceYears: formData.experienceYears ? parseInt(formData.experienceYears) : null,
        vendorId: formData.vendorId ? parseInt(formData.vendorId) : null,
        licenseExpiry: formData.licenseExpiry || null,
      };

      if (formData.id > 0) {
        await fetchApi(`/Drivers/${formData.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await fetchApi("/Drivers", {
          method: "POST",
          body: JSON.stringify({ ...payload, id: undefined }),
        });
      }
      setFormData(DEFAULT_FORM);
      setIsFormOpen(false);
      loadDrivers();
    } catch (error) {
      console.error(error);
      alert("Failed to save driver");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (d: Driver) => {
    setFormData({
      id: d.id,
      name: d.name || "",
      phone: d.phone || "",
      licenseNumber: d.licenseNumber || "",
      licenseExpiry: d.licenseExpiry ? d.licenseExpiry.split('T')[0] : "",
      aadhaar: d.aadhaar || "",
      experienceYears: d.experienceYears?.toString() || "",
      vendorId: d.vendorId?.toString() || "",
      currentStatus: d.currentStatus || "Available",
      trackingType: d.trackingType || "MOBILE_GPS",
      trackingProvider: d.trackingProvider || "MOBILE"
    });
    setIsFormOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this driver?")) return;
    try {
      await fetchApi(`/Drivers/${id}`, { method: "DELETE" });
      loadDrivers();
    } catch (error) {
      alert("Failed to delete driver");
    }
  };

  const getStatusBadge = (status: string) => {
    if (status === "Available") return <span className="px-[8px] py-[3px] bg-[#dcfce7] text-[#166534] rounded-[6px] text-[11px] font-medium border border-[#bbf7d0]">Available</span>;
    if (status === "On Trip") return <span className="px-[8px] py-[3px] bg-[#e0e7ff] text-[#3730a3] rounded-[6px] text-[11px] font-medium border border-[#c7d2fe]">On Trip</span>;
    if (status === "On Leave") return <span className="px-[8px] py-[3px] bg-[#fee2e2] text-[#991b1b] rounded-[6px] text-[11px] font-medium border border-[#fecaca]">On Leave</span>;
    return <span className="px-[8px] py-[3px] bg-slate-100 text-slate-700 rounded-[6px] text-[11px] font-medium border border-slate-200">{status}</span>;
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200/60 shadow-sm">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-blue-600"></span>
            <span className="text-[12px] font-bold tracking-wider text-slate-500 uppercase">Vendor Logistics</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Market & Vendor Drivers</h1>
          <p className="text-slate-500 text-sm mt-0.5">Manage third-party vendor drivers, mobile numbers & GPS / SIM tracking mode</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={loadDrivers}
            title="Refresh Drivers"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
          <button 
            onClick={() => { setFormData(DEFAULT_FORM); setIsFormOpen(true); }}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center gap-2 text-sm shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add Vendor Driver
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Vendor Drivers</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{metrics.total}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">3rd party carrier drivers</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Available Now</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600">{metrics.available}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Ready for dispatch</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">On Active Trip</span>
            <Smartphone className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-black text-indigo-600">{metrics.onTrip}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Dispatched on route</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">DL Compliance Alerts</span>
            <ShieldAlert className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600">{metrics.dlAlert}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Expired or expiring ≤ 30d</div>
        </div>
      </div>

      {/* Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {[
          { key: 'ALL', label: `All Drivers (${metrics.total})` },
          { key: 'AVAILABLE', label: `Available (${metrics.available})` },
          { key: 'ON_TRIP', label: `On Trip (${metrics.onTrip})` },
          { key: 'DL_ALERT', label: `Expiring / Expired DL (${metrics.dlAlert})` },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              statusFilter === tab.key
                ? tab.key === 'DL_ALERT'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-900 text-white shadow-xs'
                : tab.key === 'DL_ALERT' && metrics.dlAlert > 0
                  ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter & View Mode Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-4 bg-white p-2.5 rounded-2xl border border-slate-200/60 shadow-sm">
        <div className="flex items-center gap-2.5 px-3 flex-1 bg-slate-50/60 rounded-xl border border-slate-200/40">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input 
            type="text"
            placeholder="Search driver by name, phone, license, vendor..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent border-none focus:outline-none text-sm text-slate-700 font-medium placeholder:text-slate-400 py-2 sm:py-2.5 min-w-0"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery("")}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-full hover:bg-slate-100 transition-colors shrink-0"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 px-2 sm:pr-2 justify-end shrink-0">
          <button onClick={() => setViewMode('grid')} className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${viewMode === 'grid' ? 'bg-blue-50 text-blue-700 border-blue-100' : 'text-slate-500 border-transparent hover:bg-slate-50'}`}>
            <Grid className="w-4 h-4" /> Grid
          </button>
          <button onClick={() => setViewMode('list')} className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${viewMode === 'list' ? 'bg-blue-50 text-blue-700 border-blue-100' : 'text-slate-500 border-transparent hover:bg-slate-50'}`}>
            <List className="w-4 h-4" /> Table
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {isLoading ? (
        <div className="flex justify-center p-16">
          <Activity className="animate-spin text-blue-600 w-8 h-8" />
        </div>
      ) : filteredDrivers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
           <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-6">
             <User className="w-8 h-8" />
           </div>
           <h3 className="text-xl font-bold text-slate-900 mb-2">
             {searchQuery ? "No matching drivers found" : "No drivers found"}
           </h3>
           <p className="text-slate-500 text-[14.5px] mb-8 max-w-sm">
             {searchQuery 
               ? `No drivers matched "${searchQuery}". Try another search keyword.` 
               : "You haven't added any drivers to the system yet."}
           </p>
           {searchQuery ? (
             <button
               onClick={() => setSearchQuery("")}
               className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-5 py-2.5 rounded-xl transition-all"
             >
               Clear Search Filter
             </button>
           ) : (
             <button 
               onClick={() => { setFormData(DEFAULT_FORM); setIsFormOpen(true); }}
               className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center gap-2"
             >
               <Plus className="w-5 h-5" />
               Add First Driver
             </button>
           )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
          <ProtoTable headers={["DRIVER NAME", "PHONE", "TRACKING MODE", "LICENSE", "EXPIRY", "STATUS", "ACTIONS"]}>
            {filteredDrivers.map((d) => {
              const dlComp = getLicenseCompliance(d.licenseExpiry);
              return (
              <tr key={d.id} className="hover:bg-slate-50 transition-colors cursor-pointer group" onClick={() => handleEdit(d)}>
                <Td className="font-medium text-ink">
                  <div>
                    <span className="font-bold block">{d.name}</span>
                    {d.vendor && <span className="text-[11px] text-slate-400 block">{d.vendor.name}</span>}
                  </div>
                </Td>
                <Td className="font-mono text-[12px]">{d.phone}</Td>
                <Td>
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full inline-flex items-center gap-1.5 ${
                    d.trackingType === 'SIM_TRACKING' 
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}>
                    {d.trackingType === 'SIM_TRACKING' ? <Radio className="w-3 h-3 text-emerald-600" /> : <Smartphone className="w-3 h-3 text-blue-600" />}
                    {d.trackingType === 'SIM_TRACKING' ? 'Keypad SIM' : 'Smartphone GPS'}
                  </span>
                </Td>
                <Td className="font-mono text-[12px]">{d.licenseNumber}</Td>
                <Td className="text-[12px]">
                  {d.licenseExpiry ? (
                    <div className="flex flex-col gap-0.5">
                      <span>{new Date(d.licenseExpiry).toLocaleDateString()}</span>
                      {dlComp.status === 'expired' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded border border-rose-200 w-max">
                          <AlertTriangle className="w-2.5 h-2.5" /> Expired
                        </span>
                      )}
                      {dlComp.status === 'expiring' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.2 rounded border border-amber-200 w-max">
                          Expiring in {dlComp.days}d
                        </span>
                      )}
                    </div>
                  ) : "—"}
                </Td>
                <Td>{getStatusBadge(d.currentStatus)}</Td>
                <Td>
                  <div className="flex items-center gap-2">
                    {d.phone && (
                      <a
                        href={`https://wa.me/91${d.phone.replace(/\D/g, '').slice(-10)}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Message Driver on WhatsApp"
                        className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg border border-transparent hover:border-emerald-200 transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDelete(d.id); }}
                      className="text-muted-text hover:text-red-500 text-[12px] font-medium opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      Delete
                    </button>
                  </div>
                </Td>
              </tr>
              );
            })}
          </ProtoTable>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredDrivers.map((d) => {
            const isExpiring = d.licenseExpiry && new Date(d.licenseExpiry).getTime() < Date.now() + 30 * 24 * 60 * 60 * 1000;
            return (
              <div 
                key={d.id} 
                onClick={() => handleEdit(d)}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 hover:border-blue-500/50 hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold text-sm">
                      {d.name ? d.name.slice(0, 2).toUpperCase() : "DR"}
                    </div>
                    {getStatusBadge(d.currentStatus)}
                  </div>
                  <h4 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors">{d.name}</h4>
                  <p className="text-xs text-slate-500 mt-0.5">{d.vendor?.name || "Independent Driver"}</p>
                  
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Phone:</span>
                      <span className="font-mono text-slate-700 font-semibold">{d.phone}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Tracking:</span>
                      <span className="font-bold text-blue-600 flex items-center gap-1">
                        {d.trackingType === 'SIM_TRACKING' ? <Radio className="w-3 h-3 text-emerald-600" /> : <Smartphone className="w-3 h-3 text-blue-600" />}
                        {d.trackingType === 'SIM_TRACKING' ? 'Dotmove SIM' : 'Mobile GPS'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">License:</span>
                      <span className="font-mono text-slate-700">{d.licenseNumber}</span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 mt-4 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">{d.experienceYears ? `${d.experienceYears} yrs exp` : "Exp: N/A"}</span>
                  <span className="text-blue-600 text-xs font-semibold group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
                    Edit &rarr;
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Form Panel */}
      {isFormOpen && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          {/* Backdrop */}
          <div 
            className="absolute inset-0 bg-slate-900/20 backdrop-blur-sm transition-opacity" 
            onClick={() => setIsFormOpen(false)} 
          />
          
          {/* Slide-over Panel */}
          <div className="relative w-full sm:max-w-md bg-white h-full shadow-2xl flex flex-col transform transition-transform duration-300 ease-in-out border-l border-slate-200">
             {/* Form Header */}
             <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
               <div>
                 <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">{formData.id > 0 ? "Edit Driver" : "New Driver"}</h3>
                 <p className="text-[12px] sm:text-[13px] font-medium text-slate-500 mt-0.5">{formData.id > 0 ? "Update details & tracking setup" : "Register a new driver & configure tracking"}</p>
               </div>
               <button 
                 onClick={() => setIsFormOpen(false)} 
                 className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
               >
                 <X className="w-5 h-5" />
               </button>
             </div>
             
             {/* Form Body - Scrollable */}
             <div className="flex-1 overflow-y-auto p-4 sm:p-6 touch-scroll custom-table-scroll">
               <form id="driverForm" onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Driver Name</label>
                    <input required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. Ramesh Kumar" />
                  </div>

                  {/* Tracking Mode Selector Cards */}
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">
                      Trip Tracking Method
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div
                        onClick={() => setFormData({ ...formData, trackingType: "MOBILE_GPS", trackingProvider: "MOBILE" })}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          formData.trackingType === "MOBILE_GPS"
                            ? "border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20"
                            : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-xs text-blue-900">
                          <Smartphone className="w-4 h-4 text-blue-600" />
                          <span>Smartphone GPS</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                          Driver opens WhatsApp link. Satellite GPS, free & high accuracy.
                        </p>
                      </div>

                      <div
                        onClick={() => setFormData({ ...formData, trackingType: "SIM_TRACKING", trackingProvider: "DOTMOVE" })}
                        className={`p-3 rounded-xl border cursor-pointer transition-all ${
                          formData.trackingType === "SIM_TRACKING"
                            ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                            : "border-slate-200 bg-slate-50 hover:bg-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-900">
                          <Radio className="w-4 h-4 text-emerald-600" />
                          <span>Keypad SIM</span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                          For basic Nokia phones. Dotmove cell tower LBS, no internet needed.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Mobile Number</label>
                      <input required value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="10-digit mobile" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Vendor</label>
                      <select required value={formData.vendorId} onChange={e => setFormData({...formData, vendorId: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="">Select Vendor</option>
                        {vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Current Status</label>
                      <select value={formData.currentStatus} onChange={e => setFormData({...formData, currentStatus: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="Available">Available</option>
                        <option value="On Trip">On Trip</option>
                        <option value="On Leave">On Leave</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">License Number</label>
                      <input required value={formData.licenseNumber} onChange={e => setFormData({...formData, licenseNumber: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm uppercase" placeholder="DL12345" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">License Expiry</label>
                      <input type="date" value={formData.licenseExpiry} onChange={e => setFormData({...formData, licenseExpiry: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Aadhaar Number</label>
                      <input value={formData.aadhaar} onChange={e => setFormData({...formData, aadhaar: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="12-digit Aadhaar" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Experience (Yrs)</label>
                      <input type="number" value={formData.experienceYears} onChange={e => setFormData({...formData, experienceYears: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. 5" />
                    </div>
                  </div>
               </form>
             </div>
             
             {/* Form Footer */}
             <div className="p-6 border-t border-slate-100 bg-white">
               <button 
                 type="submit" 
                 form="driverForm" 
                 disabled={isSubmitting}
                 className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed"
               >
                 {isSubmitting ? (
                   <><Activity className="w-5 h-5 mr-2 animate-spin" /> Saving...</>
                 ) : (
                   formData.id > 0 ? "Update Driver" : "Save Driver"
                 )}
               </button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}
