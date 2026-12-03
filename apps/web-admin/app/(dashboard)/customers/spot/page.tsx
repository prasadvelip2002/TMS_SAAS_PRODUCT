"use client";

import { useEffect, useState } from "react";
import { fetchApi } from "@/lib/api";
import { ProtoTable, Td, ProtoButton } from "@/components/PrototypeUI";
import { Search, Grid, List, Plus, Users, UserPlus, X, Activity } from "lucide-react";

interface Customer {
  id: number;
  name: string;
  gstin: string;
  address: string;
  contactPerson: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  pan: string;
  creditLimit: number;
  paymentTerms: string;
  code: string;
  rateContract: string;
  status: string;
  createdAt: string;
}

const DEFAULT_FORM = {
  id: 0,
  name: "",
  gstin: "",
  phone: "",
  email: "",
  address: "",
  city: "",
  state: "",
  pan: "",
  creditLimit: 0,
  paymentTerms: "Advance",
  contactPerson: "",
  code: "",
  rateContract: "",
  status: "Active",
  customerType: "Spot"
};

export default function SpotCustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState(DEFAULT_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  const filteredCustomers = customers.filter(c => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      c.name?.toLowerCase().includes(q) ||
      c.code?.toLowerCase().includes(q) ||
      c.gstin?.toLowerCase().includes(q) ||
      c.pan?.toLowerCase().includes(q) ||
      c.phone?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      c.city?.toLowerCase().includes(q) ||
      c.state?.toLowerCase().includes(q) ||
      c.contactPerson?.toLowerCase().includes(q) ||
      c.paymentTerms?.toLowerCase().includes(q) ||
      c.status?.toLowerCase().includes(q)
    );
  });

  const loadCustomers = async () => {
    try {
      const data = await fetchApi("/Customers?customerType=Spot");
      setCustomers(data);
    } catch (error) {
      console.error("Failed to fetch customers:", error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, []);

  const openAddForm = async () => {
    const localMax = customers.reduce((max, c) => {
      const m = (c.code || "").trim().match(/^CUST\s*-?\s*(\d+)$/i);
      const n = m ? parseInt(m[1], 10) : 0;
      return Math.max(max, n, c.id || 0);
    }, 0);
    const optimisticCode = `CUST-${String(localMax + 1).padStart(4, "0")}`;
    setFormData({ ...DEFAULT_FORM, code: optimisticCode });
    setIsFormOpen(true);
    try {
      const res: any = await fetchApi("/Customers/next-code");
      if (res?.code) {
        setFormData(prev => (prev.id === 0 ? { ...prev, code: res.code } : prev));
      }
    } catch { /* keep optimistic code */ }
  };

  const handleGstinChange = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/\s+/g, "");
    setFormData((prev) => {
      const prevAutoPan = prev.gstin.length === 15 ? prev.gstin.slice(2, 12) : "";
      const shouldAutoFillPan =
        cleaned.length === 15 && (!prev.pan || prev.pan === prevAutoPan);
      return {
        ...prev,
        gstin: cleaned,
        pan: shouldAutoFillPan ? cleaned.slice(2, 12) : prev.pan,
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    const payload = {
      ...formData,
      name: formData.name.trim(),
      gstin: formData.gstin.trim().toUpperCase(),
      pan: formData.pan.trim().toUpperCase(),
      email: formData.email.trim(),
      phone: formData.phone.trim(),
      contactPerson: formData.contactPerson.trim(),
      city: formData.city.trim(),
      state: formData.state.trim(),
      address: formData.address.trim(),
      paymentTerms: formData.paymentTerms || "Advance",
    };
    try {
      if (formData.id > 0) {
        // Edit
        await fetchApi(`/Customers/${formData.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        // Create
        await fetchApi("/Customers", {
          method: "POST",
          body: JSON.stringify({ ...payload, id: undefined }), // Let backend assign ID
        });
      }
      setFormData(DEFAULT_FORM);
      setIsFormOpen(false);
      loadCustomers();
    } catch (error: any) {
      console.error(error);
      alert(error?.message || "Failed to save customer");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (c: Customer) => {
    setFormData({
      id: c.id,
      name: c.name || "",
      gstin: c.gstin || "",
      phone: c.phone || "",
      email: c.email || "",
      address: c.address || "",
      city: c.city || "",
      state: c.state || "",
      pan: c.pan || "",
      creditLimit: c.creditLimit || 0,
      paymentTerms: c.paymentTerms || "Advance",
      contactPerson: c.contactPerson || "",
      code: c.code || "",
      rateContract: c.rateContract || "",
      status: c.status || "Active",
      customerType: "Spot"
    });
    setIsFormOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to delete this customer?")) return;
    try {
      await fetchApi(`/Customers/${id}`, { method: "DELETE" });
      loadCustomers();
    } catch (error) {
      alert("Failed to delete customer");
    }
  };

  const getStatusBadge = (status: string) => {
    if (status === "Active") return <span className="px-[8px] py-[3px] bg-[#dcfce7] text-[#166534] rounded-[6px] text-[11px] font-medium border border-[#bbf7d0]">Active</span>;
    if (status === "Pending KYC") return <span className="px-[8px] py-[3px] bg-[#fef9c3] text-[#a16207] rounded-[6px] text-[11px] font-medium border border-[#fef08a]">Pending KYC</span>;
    if (status === "On Hold") return <span className="px-[8px] py-[3px] bg-[#fee2e2] text-[#991b1b] rounded-[6px] text-[11px] font-medium border border-[#fecaca]">On Hold</span>;
    return <span className="px-[8px] py-[3px] bg-gray-100 text-gray-700 rounded-[6px] text-[11px] font-medium border border-gray-200">{status || 'Draft'}</span>;
  };

  return (
    <div className="max-w-[1600px] mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Spot Customers (One-off)</h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-1">Manage one-off shipment customers and brokers.</p>
        </div>
        <button 
          onClick={openAddForm}
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center gap-2 text-sm sm:text-base self-start sm:self-auto"
        >
          <Plus className="w-5 h-5" />
          Add Customer
        </button>
      </div>

      {/* Search & Toolbar */}
      <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 p-2 mb-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center px-3 sm:px-4 gap-3 flex-1 min-w-0">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input 
            type="text" 
            placeholder="Search customers by name, phone, email, code, city, GSTIN..." 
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
      ) : filteredCustomers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-20 flex flex-col items-center justify-center text-center mt-2">
           <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mb-6">
             <Users className="w-8 h-8" />
           </div>
           <h3 className="text-xl font-bold text-slate-900 mb-2">
             {searchQuery ? "No matching customers found" : "No customers found"}
           </h3>
           <p className="text-slate-500 text-[14.5px] mb-8 max-w-sm">
             {searchQuery 
               ? `No customers matched "${searchQuery}". Try another search keyword.` 
               : "You haven't added any customers to the system yet."}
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
               onClick={openAddForm}
               className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center gap-2"
             >
               <UserPlus className="w-5 h-5" />
               Add First Customer
             </button>
           )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="bg-white rounded-2xl shadow-sm ring-1 ring-slate-200/50 overflow-hidden">
          <ProtoTable headers={["CODE", "CUSTOMER", "CONTACT", "GSTIN / PAN", "TERMS", "STATUS", "ACTIONS"]}>
            {filteredCustomers.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50 transition-colors cursor-pointer group" onClick={() => handleEdit(c)}>
                <Td className="font-mono text-[12px] whitespace-nowrap">{c.code || "—"}</Td>
                <Td>
                  <div className="font-semibold text-slate-900">{c.name}</div>
                  {(c.city || c.state) && (
                    <div className="text-[11px] text-slate-500">{[c.city, c.state].filter(Boolean).join(", ")}</div>
                  )}
                </Td>
                <Td>
                  <div className="text-[12.5px] font-medium text-slate-700 whitespace-nowrap">{c.phone || "—"}</div>
                  {c.email && <div className="text-[11px] text-slate-500 truncate max-w-[180px]">{c.email}</div>}
                </Td>
                <Td className="font-mono text-[12px]">
                  <div className="text-slate-700">{c.gstin || "Unregistered"}</div>
                  {c.pan && <div className="text-[11px] text-slate-400">PAN: {c.pan}</div>}
                </Td>
                <Td className="text-[12px] text-slate-600 font-medium whitespace-nowrap">{c.paymentTerms || "Advance"}</Td>
                <Td>{getStatusBadge(c.status)}</Td>
                <Td>
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
                    className="text-muted-text hover:text-alert text-[12px] font-medium opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    Delete
                  </button>
                </Td>
              </tr>
            ))}
          </ProtoTable>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredCustomers.map((c) => (
            <div key={c.id} onClick={() => handleEdit(c)} className="bg-white border border-slate-200 rounded-2xl p-6 hover:shadow-lg transition-all cursor-pointer group relative flex flex-col h-full overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-blue-400 opacity-0 group-hover:opacity-100 transition-opacity" />
              
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-bold text-slate-900 text-lg line-clamp-1">{c.name}</h3>
                  <p className="text-xs font-mono text-slate-500 mt-1">{c.code || "NO-CODE"}</p>
                </div>
                {getStatusBadge(c.status)}
              </div>
              
              <div className="flex-1 space-y-3 mb-6 mt-2">
                <div className="flex items-center text-sm text-slate-600">
                  <div className="w-6 h-6 rounded-full bg-slate-50 flex items-center justify-center mr-3 border border-slate-100"><span className="text-[10px]">🏢</span></div>
                  <span className="truncate">{c.city ? `${c.city}, ${c.state}` : 'No Address Info'}</span>
                </div>
                <div className="flex items-center text-sm text-slate-600">
                  <div className="w-6 h-6 rounded-full bg-slate-50 flex items-center justify-center mr-3 border border-slate-100"><span className="text-[10px]">📞</span></div>
                  <span>{c.phone || 'No Phone'}</span>
                </div>
                <div className="flex items-center text-sm text-slate-600">
                  <div className="w-6 h-6 rounded-full bg-slate-50 flex items-center justify-center mr-3 border border-slate-100"><span className="text-[10px]">✉️</span></div>
                  <span className="truncate">{c.email || 'No Email'}</span>
                </div>
              </div>
              
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between mt-auto">
                <div>
                  <div className="text-[10px] uppercase font-bold tracking-wider text-slate-400">GSTIN</div>
                  <div className="text-xs font-mono font-medium text-slate-700">{c.gstin || 'N/A'}</div>
                </div>
                <button 
                  onClick={(e) => { e.stopPropagation(); handleDelete(c.id); }}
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
          <div className="relative w-full sm:max-w-lg bg-white h-full shadow-2xl flex flex-col transform transition-transform duration-300 ease-in-out border-l border-slate-200">
             {/* Form Header */}
             <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
               <div>
                 <h3 className="font-bold text-base sm:text-lg text-slate-900 tracking-tight">{formData.id > 0 ? "Edit Spot Customer" : "New Spot Customer"}</h3>
                 <p className="text-[12px] sm:text-[13px] font-medium text-slate-500 mt-0.5">{formData.id > 0 ? "Update one-off customer KYC & billing details" : "Add one-off customer profile for spot bookings & billing"}</p>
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
               <form id="customerForm" onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Customer Name *</label>
                    <input required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. ABC Cement Ltd" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Code (Auto if blank)</label>
                      <input value={formData.code} onChange={e => setFormData({...formData, code: e.target.value.toUpperCase()})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm font-mono uppercase" placeholder="Auto (e.g. CUST-0001)" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Status</label>
                      <select value={formData.status} onChange={e => setFormData({...formData, status: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="Active">Active</option>
                        <option value="Pending KYC">Pending KYC</option>
                        <option value="On Hold">On Hold</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">GSTIN (Optional)</label>
                      <input maxLength={15} value={formData.gstin} onChange={e => handleGstinChange(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm font-mono uppercase" placeholder="Leave blank if unregistered" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">PAN</label>
                      <input maxLength={10} value={formData.pan} onChange={e => setFormData({...formData, pan: e.target.value.toUpperCase()})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm font-mono uppercase" placeholder="Auto from GSTIN or manual" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 -mt-2">Leave GSTIN blank for unregistered B2C shippers. Entering a 15-digit GSTIN auto-fills PAN.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Phone *</label>
                      <input required type="tel" value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="Phone number" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Email</label>
                      <input type="email" value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="accounts@company.com" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Contact Person</label>
                      <input value={formData.contactPerson} onChange={e => setFormData({...formData, contactPerson: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. Ramesh" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Payment Terms</label>
                      <select value={formData.paymentTerms} onChange={e => setFormData({...formData, paymentTerms: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm">
                        <option value="Advance">100% Advance</option>
                        <option value="Immediate">Immediate</option>
                        <option value="On Delivery">On Delivery (POD)</option>
                        <option value="Net 7">Net 7</option>
                        <option value="Net 15">Net 15</option>
                        <option value="Net 30">Net 30</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">City</label>
                      <input value={formData.city} onChange={e => setFormData({...formData, city: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. Bangalore" />
                    </div>
                    <div>
                      <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">State</label>
                      <input value={formData.state} onChange={e => setFormData({...formData, state: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm" placeholder="e.g. Karnataka" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11.5px] font-bold text-slate-500 mb-1.5 uppercase tracking-wider">Billing Address</label>
                    <textarea value={formData.address} onChange={e => setFormData({...formData, address: e.target.value})} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-[14px] bg-slate-50 hover:bg-slate-100 focus:bg-white text-slate-800 font-medium outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 transition-all shadow-sm min-h-[100px] resize-y" placeholder="Full address" />
                  </div>

               </form>
             </div>
             
             {/* Form Footer */}
             <div className="p-6 border-t border-slate-100 bg-white">
               <button 
                 type="submit" 
                 form="customerForm" 
                 disabled={isSubmitting}
                 className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow-[0_4px_14px_rgba(37,99,235,0.25)] transition-all flex items-center justify-center disabled:opacity-70 disabled:cursor-not-allowed"
               >
                 {isSubmitting ? (
                   <><Activity className="w-5 h-5 mr-2 animate-spin" /> Saving...</>
                 ) : (
                   formData.id > 0 ? "Update Customer" : "Save Customer"
                 )}
               </button>
             </div>
          </div>
        </div>
      )}
    </div>
  );
}
