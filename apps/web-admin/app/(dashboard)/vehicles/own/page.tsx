"use client";

import { useEffect, useState, useMemo } from "react";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td } from "@/components/PrototypeUI";
import { Search, Grid, List, Plus, CreditCard, X, Activity, AlertTriangle, CheckCircle2, Wrench, Truck, RefreshCw, ShieldAlert } from "lucide-react";

function getVehicleCompliance(v: { insuranceExpiry?: string; permitExpiry?: string; fitnessExpiry?: string }) {
  const docs = [
    { label: "Insurance", date: v.insuranceExpiry },
    { label: "Permit", date: v.permitExpiry },
    { label: "Fitness", date: v.fitnessExpiry },
  ].filter(d => Boolean(d.date));

  if (docs.length === 0) {
    return { status: "untracked" as const, alerts: [] as string[], minDays: null as number | null };
  }

  const now = Date.now();
  const expired: string[] = [];
  const expiringSoon: string[] = [];
  let minDays = Infinity;

  docs.forEach(d => {
    const ms = new Date(d.date!).getTime() - now;
    const days = Math.ceil(ms / (1000 * 60 * 60 * 24));
    if (days < minDays) minDays = days;
    if (days < 0) expired.push(`${d.label} expired`);
    else if (days <= 30) expiringSoon.push(`${d.label} (${days}d)`);
  });

  if (expired.length > 0) {
    return { status: "expired" as const, alerts: [...expired, ...expiringSoon], minDays };
  }
  if (expiringSoon.length > 0) {
    return { status: "expiring" as const, alerts: expiringSoon, minDays };
  }
  return { status: "valid" as const, alerts: [] as string[], minDays };
}

interface Vehicle {
  id: number;
  vehicleNumber: string;
  code: string;
  type: string;
  capacity: number;
  ownerName: string;
  rcNumber: string;
  insuranceExpiry: string;
  permitExpiry: string;
  fitnessExpiry: string;
  vendorId: number;
  vendor?: { name: string };
  status: string;
}

interface Vendor {
  id: number;
  name: string;
}

const DEFAULT_FORM = {
  id: 0,
  vehicleNumber: "",
  code: "",
  type: "",
  capacity: "",
  ownerName: "",
  rcNumber: "",
  insuranceExpiry: "",
  permitExpiry: "",
  fitnessExpiry: "",
  vendorId: null as number | null,
  status: "Active"
};

export default function OwnFleetVehiclesPage() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'MAINTENANCE' | 'DOCS_ALERT'>('ALL');

  const metrics = useMemo(() => {
    let active = 0;
    let maintenance = 0;
    let docsAlert = 0;
    vehicles.forEach(v => {
      if (v.status === 'Active') active++;
      if (v.status === 'Maintenance') maintenance++;
      const comp = getVehicleCompliance(v);
      if (comp.status === 'expired' || comp.status === 'expiring') docsAlert++;
    });
    return { total: vehicles.length, active, maintenance, docsAlert };
  }, [vehicles]);

  const filteredVehicles = useMemo(() => {
    return vehicles.filter(v => {
      if (statusFilter === 'ACTIVE' && v.status !== 'Active') return false;
      if (statusFilter === 'MAINTENANCE' && v.status !== 'Maintenance') return false;
      if (statusFilter === 'DOCS_ALERT') {
        const comp = getVehicleCompliance(v);
        if (comp.status !== 'expired' && comp.status !== 'expiring') return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        v.vehicleNumber?.toLowerCase().includes(q) ||
        v.code?.toLowerCase().includes(q) ||
        v.type?.toLowerCase().includes(q) ||
        v.capacity?.toString().includes(q) ||
        v.ownerName?.toLowerCase().includes(q) ||
        v.rcNumber?.toLowerCase().includes(q) ||
        v.status?.toLowerCase().includes(q)
      );
    });
  }, [vehicles, statusFilter, searchQuery]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const vehData = await fetchApi("/Vehicles?isOwnFleet=true");
      setVehicles(Array.isArray(vehData) ? vehData : []);
    } catch (error) {
      console.error("Failed to fetch data:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const payload = {
        ...formData,
        capacity: parseFloat(formData.capacity),
        vendorId: null,
        insuranceExpiry: formData.insuranceExpiry || null,
        permitExpiry: formData.permitExpiry || null,
        fitnessExpiry: formData.fitnessExpiry || null,
      };

      if (formData.id > 0) {
        await fetchApi(`/Vehicles/${formData.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await fetchApi("/Vehicles", {
          method: "POST",
          body: JSON.stringify({ ...payload, id: undefined }),
        });
      }
      setFormData(DEFAULT_FORM);
      setIsFormOpen(false);
      loadData();
    } catch (error) {
      console.error(error);
      alert("Failed to save vehicle");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (v: Vehicle) => {
    setFormData({
      id: v.id,
      vehicleNumber: v.vehicleNumber || "",
      code: v.code || "",
      type: v.type || "",
      capacity: v.capacity?.toString() || "",
      ownerName: v.ownerName || "",
      rcNumber: v.rcNumber || "",
      insuranceExpiry: v.insuranceExpiry ? v.insuranceExpiry.split('T')[0] : "",
      permitExpiry: v.permitExpiry ? v.permitExpiry.split('T')[0] : "",
      fitnessExpiry: v.fitnessExpiry ? v.fitnessExpiry.split('T')[0] : "",
      vendorId: null,
      status: v.status || "Active"
    });
    setIsFormOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this vehicle?")) return;
    try {
      await fetchApi(`/Vehicles/${id}`, { method: "DELETE" });
      loadData();
    } catch (error) {
      alert("Failed to delete vehicle");
    }
  };

  const getStatusBadge = (status: string) => {
    if (status === "Active") return <span className="px-[8px] py-[3px] bg-[#dcfce7] text-[#166534] rounded-[6px] text-[11px] font-medium border border-[#bbf7d0]">Active</span>;
    if (status === "Maintenance") return <span className="px-[8px] py-[3px] bg-[#fef9c3] text-[#a16207] rounded-[6px] text-[11px] font-medium border border-[#fef08a]">Maintenance</span>;
    return <span className="px-[8px] py-[3px] bg-gray-100 text-gray-700 rounded-[6px] text-[11px] font-medium border border-gray-200">{status || 'Draft'}</span>;
  };

  return (
    <div className="max-w-[1600px] mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Own Fleet Vehicles</h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">Manage company-owned fleet inventory, capacity, and compliance.</p>
        </div>
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <button
            onClick={loadData}
            title="Refresh Fleet"
            className="p-2.5 bg-white border border-slate-200 rounded-xl text-slate-600 hover:text-blue-600 hover:bg-slate-50 transition-colors shadow-xs"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-600' : ''}`} />
          </button>
          <button 
            onClick={() => { setFormData(DEFAULT_FORM); setIsFormOpen(true); }}
            className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center gap-2 text-sm sm:text-base"
          >
            <Plus className="w-5 h-5" />
            Add Vehicle
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Own Fleet</span>
            <Truck className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-black text-slate-900">{metrics.total}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Company owned trucks</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active & Ready</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-600">{metrics.active}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Available for dispatch</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Maintenance</span>
            <Wrench className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-amber-600">{metrics.maintenance}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">In workshop / service</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-slate-400 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Doc Compliance Alerts</span>
            <ShieldAlert className="w-4 h-4 text-rose-500" />
          </div>
          <div className="text-2xl font-black text-rose-600">{metrics.docsAlert}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Expired or expiring ≤ 30d</div>
        </div>
      </div>

      {/* Compliance & Status Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-3 scrollbar-none">
        {[
          { key: 'ALL', label: `All Fleet (${metrics.total})` },
          { key: 'ACTIVE', label: `Active (${metrics.active})` },
          { key: 'DOCS_ALERT', label: `Expiring / Expired Docs (${metrics.docsAlert})` },
          { key: 'MAINTENANCE', label: `Maintenance (${metrics.maintenance})` },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key as any)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
              statusFilter === tab.key
                ? tab.key === 'DOCS_ALERT'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-900 text-white shadow-xs'
                : tab.key === 'DOCS_ALERT' && metrics.docsAlert > 0
                  ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & Toolbar */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 p-2 mb-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center px-3 sm:px-4 gap-3 flex-1 min-w-0">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input 
            type="text" 
            placeholder="Search own vehicles by reg number, type, code, owner..." 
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
      ) : filteredVehicles.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
           <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-6">
             <CreditCard className="w-8 h-8" />
           </div>
           <h3 className="text-xl font-bold text-slate-900 mb-2">
             {searchQuery ? "No matching vehicles found" : "No vehicles found"}
           </h3>
           <p className="text-slate-500 text-[14.5px] mb-8 max-w-sm">
             {searchQuery 
               ? `No vehicles matched "${searchQuery}". Try another search keyword.` 
               : "You haven't added any vehicles to your fleet yet."}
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
               Add First Vehicle
             </button>
           )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
          <ProtoTable headers={["CODE", "REG. NUMBER", "TYPE & CAP", "DOC COMPLIANCE", "OWNER", "STATUS", "ACTIONS"]}>
            {filteredVehicles.map((v) => {
              const comp = getVehicleCompliance(v);
              return (
                <tr key={v.id} className="hover:bg-slate-50 transition-colors cursor-pointer group" onClick={() => handleEdit(v)}>
                  <Td className="font-mono text-[12px]">{v.code || "—"}</Td>
                  <Td>
                    <div className="font-mono font-bold text-slate-900">{v.vehicleNumber}</div>
                    {v.rcNumber && <div className="text-[10px] font-mono text-slate-400">RC: {v.rcNumber}</div>}
                  </Td>
                  <Td>
                    <div className="text-xs font-semibold text-slate-800">{v.type}</div>
                    <div className="text-[11px] text-slate-500">{v.capacity} Tons</div>
                  </Td>
                  <Td>
                    {comp.status === 'expired' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                        <AlertTriangle className="w-3 h-3" /> {comp.alerts[0]}
                      </span>
                    ) : comp.status === 'expiring' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <AlertTriangle className="w-3 h-3" /> {comp.alerts[0]}
                      </span>
                    ) : comp.status === 'valid' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" /> Compliant
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Dates not set</span>
                    )}
                  </Td>
                  <Td className="text-[12px]">{v.ownerName || "Own Fleet"}</Td>
                  <Td>{getStatusBadge(v.status)}</Td>
                  <Td>
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleDelete(v.id); }}
                      className="text-muted-text hover:text-red-500 text-[12px] font-medium opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      Delete
                    </button>
                  </Td>
                </tr>
              );
            })}
          </ProtoTable>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredVehicles.map((v) => (
            <div key={v.id} onClick={() => handleEdit(v)} className="bg-white border border-slate-200 rounded-2xl p-6 hover:shadow-lg transition-all cursor-pointer group relative flex flex-col h-full overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                    <span className="text-[16px]">🚛</span>
                  </div>
                  <div>
                    <h3 className="font-mono font-bold text-slate-900 text-lg uppercase tracking-wider">{v.vehicleNumber}</h3>
                    <p className="text-xs font-mono text-slate-500">{v.code || "NO-CODE"}</p>
                  </div>
                </div>
              </div>
              
              <div className="flex-1 space-y-3 mb-6 mt-2">
                <div className="flex items-center text-sm text-slate-600">
                  <span className="w-[80px] text-xs font-bold text-slate-400 uppercase tracking-wider">Type</span>
                  <span className="font-medium">{v.type}</span>
                </div>
                <div className="flex items-center text-sm text-slate-600">
                  <span className="w-[80px] text-xs font-bold text-slate-400 uppercase tracking-wider">Capacity</span>
                  <span className="font-medium">{v.capacity} Tons</span>
                </div>
                <div className="flex items-center text-sm text-slate-600">
                  <span className="w-[80px] text-xs font-bold text-slate-400 uppercase tracking-wider">Owner</span>
                  <span className="truncate">{v.ownerName || "Own Fleet"}</span>
                </div>
              </div>
              
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between mt-auto">
                <div>
                  {v.status === 'Active' ? <span className="px-2.5 py-1 bg-green-50 text-green-700 text-[10px] uppercase tracking-wider font-bold rounded border border-green-200">Active</span> : <span className="px-2.5 py-1 bg-slate-100 text-slate-700 text-[10px] uppercase tracking-wider font-bold rounded border border-slate-200">{v.status || "Draft"}</span>}
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleDelete(v.id); }}
                  className="text-slate-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors opacity-0 group-hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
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
                 <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">{formData.id > 0 ? "Edit Vehicle" : "New Vehicle"}</h3>
                 <p className="text-[12px] sm:text-[13px] font-medium text-slate-500 mt-0.5">{formData.id > 0 ? "Update details" : "Add a new vehicle to fleet"}</p>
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
               <form id="vehicleForm" onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Reg. Number</label>
                      <input required value={formData.vehicleNumber} onChange={e => setFormData({...formData, vehicleNumber: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm uppercase" placeholder="KA01AB1234" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Code</label>
                      <input value={formData.code} onChange={e => setFormData({...formData, code: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm uppercase" placeholder="VEH-001" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Type</label>
                      <select required value={formData.type} onChange={e => setFormData({...formData, type: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="">Select Type</option>
                        <optgroup label="Open Body">
                          <option value="14 ft Open Body">14 ft Open Body</option>
                          <option value="17 ft Open Body">17 ft Open Body</option>
                          <option value="19 ft Open Body">19 ft Open Body</option>
                          <option value="20 ft Open Body">20 ft Open Body</option>
                          <option value="22 ft Open Body">22 ft Open Body</option>
                          <option value="24 ft Open Body">24 ft Open Body</option>
                          <option value="32 ft Open Body">32 ft Open Body</option>
                          <option value="40 ft Open Body">40 ft Open Body</option>
                        </optgroup>
                        <optgroup label="Container">
                          <option value="14 ft Container">14 ft Container</option>
                          <option value="17 ft Container">17 ft Container</option>
                          <option value="19 ft Container">19 ft Container</option>
                          <option value="20 ft Container">20 ft Container</option>
                          <option value="22 ft Container">22 ft Container</option>
                          <option value="24 ft Container">24 ft Container</option>
                          <option value="32 ft Container">32 ft Container</option>
                          <option value="40 ft Container">40 ft Container</option>
                        </optgroup>
                        <optgroup label="Heavy">
                          <option value="40 ft Trailer">40 ft Trailer</option>
                        </optgroup>
                        <optgroup label="Other">
                          <option value="Pickup">Pickup</option>
                          <option value="Canter">Canter</option>
                        </optgroup>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Capacity (Tons)</label>
                      <input required type="number" step="0.5" value={formData.capacity} onChange={e => setFormData({...formData, capacity: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. 20" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Status</label>
                      <select value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="Active">Active</option>
                        <option value="Maintenance">Maintenance</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Owner Name</label>
                      <input value={formData.ownerName} onChange={e => setFormData({...formData, ownerName: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="Vehicle Owner" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">RC Number</label>
                      <input value={formData.rcNumber} onChange={e => setFormData({...formData, rcNumber: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="RC12345" />
                    </div>
                  </div>
                  <hr className="border-slate-200" />
                  <div className="grid grid-cols-1 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Insurance Expiry</label>
                      <input type="date" value={formData.insuranceExpiry} onChange={e => setFormData({...formData, insuranceExpiry: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Permit Expiry</label>
                      <input type="date" value={formData.permitExpiry} onChange={e => setFormData({...formData, permitExpiry: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Fitness Expiry</label>
                      <input type="date" value={formData.fitnessExpiry} onChange={e => setFormData({...formData, fitnessExpiry: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" />
                    </div>
                  </div>
               </form>
             </div>
             
             {/* Form Footer */}
             <div className="p-6 border-t border-slate-100 bg-white">
               <button 
                 type="submit" 
                 form="vehicleForm" 
                 disabled={isSubmitting}
                 className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed"
               >
                 {isSubmitting ? (
                   <><Activity className="w-5 h-5 mr-2 animate-spin" /> Saving...</>
                 ) : (
                   formData.id > 0 ? "Update Vehicle" : "Save Vehicle"
                 )}
               </button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}
