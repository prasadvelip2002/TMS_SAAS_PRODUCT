"use client";

import { useState, useEffect } from "react";
import { Building2, Users, Plus, LayoutDashboard, Activity, Search, X, RefreshCw, ShieldAlert } from "lucide-react";
import { fetchApi } from "@/lib/api";

export default function SaaSAdminPage() {
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredTenants = tenants.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      t.name?.toLowerCase().includes(q) ||
      t.companyName?.toLowerCase().includes(q) ||
      t.id?.toString().includes(q)
    );
  });

  // New Tenant Form State
  const [showModal, setShowModal] = useState(false);
  const [newTenant, setNewTenant] = useState({
    TenantName: "",
    CompanyName: "",
    AdminEmail: "",
    AdminPassword: ""
  });
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    fetchTenants();
  }, []);

  const fetchTenants = async (manual = false) => {
    if (manual) setIsRefreshing(true);
    setAccessError(null);
    try {
      const data = await fetchApi("/Tenants");
      setTenants(Array.isArray(data) ? data : []);
    } catch (e: any) {
      console.error(e);
      setAccessError(e?.message || "Platform Admin privileges are required to view tenant provisioning.");
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleCreateTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await fetchApi("/Tenants", {
        method: "POST",
        body: JSON.stringify(newTenant)
      });
      setShowModal(false);
      setNewTenant({ TenantName: "", CompanyName: "", AdminEmail: "", AdminPassword: "" });
      fetchTenants(true);
    } catch (e: any) {
      console.error(e);
      alert(e?.message || "Failed to create tenant");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return <div className="p-8 flex justify-center"><Activity className="animate-spin text-blue-600 w-8 h-8" /></div>;
  }

  const totalCompanies = tenants.reduce((acc, t) => acc + (t.companyCount || 0), 0);
  const totalUsers = tenants.reduce((acc, t) => acc + (t.userCount || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800">SaaS Administration</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">Manage platform tenants, companies, and isolated workspaces.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            onClick={() => fetchTenants(true)}
            disabled={isRefreshing}
            className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-3.5 py-2.5 rounded-xl font-semibold flex items-center gap-2 text-xs sm:text-sm transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button 
            onClick={() => setShowModal(true)}
            disabled={!!accessError}
            className="flex-1 sm:flex-initial justify-center bg-blue-700 hover:bg-blue-800 text-white px-4 sm:px-5 py-2.5 rounded-xl font-medium flex items-center gap-2 transition-colors shadow-lg shadow-blue-600/20 text-xs sm:text-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span>Provision New Tenant</span>
          </button>
        </div>
      </div>

      {accessError && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex items-start gap-3 text-amber-900">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-bold">Platform Admin Access Required</h3>
            <p className="text-xs text-amber-800 mt-0.5">{accessError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
              <LayoutDashboard className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-medium text-slate-500">Active Tenants</p>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-800">{tenants.length}</h3>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-medium text-slate-500">Total Companies</p>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-800">{totalCompanies}</h3>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 sm:p-6 rounded-2xl shadow-sm border border-slate-100 sm:col-span-2 lg:col-span-1">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center shrink-0">
              <Users className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-medium text-slate-500">Total Platform Users</p>
              <h3 className="text-xl sm:text-2xl font-bold text-slate-800">{totalUsers}</h3>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
          <h2 className="text-base sm:text-lg font-bold text-slate-800">Tenant Directory</h2>
          <div className="flex items-center px-3.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 mr-2 flex-shrink-0" />
            <input
              type="text"
              placeholder="Search tenants..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent border-none text-xs sm:text-sm focus:outline-none w-full text-slate-700 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery("")} className="text-slate-400 hover:text-slate-600 p-0.5">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="overflow-x-auto custom-table-scroll touch-scroll">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500 uppercase font-medium text-xs">
              <tr>
                <th className="px-6 py-4">Tenant Name</th>
                <th className="px-6 py-4">Created Date</th>
                <th className="px-6 py-4 text-center">Companies</th>
                <th className="px-6 py-4 text-center">Users</th>
                <th className="px-6 py-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTenants.map((t, idx) => (
                <tr key={idx} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4 font-medium text-slate-800">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                        <Building2 className="w-4 h-4" />
                      </div>
                      {t.name}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-slate-500">
                    {new Date(t.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                      {t.companyCount || 1}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                      {t.userCount || 1}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-600 text-xs font-medium">
                      <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      Active
                    </span>
                  </td>
                </tr>
              ))}
              {filteredTenants.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-slate-500">
                    {searchQuery ? `No tenants matched "${searchQuery}".` : "No tenants found."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-6 border-b border-slate-100">
              <h2 className="text-lg sm:text-xl font-bold text-slate-800">Provision New Tenant</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">This will create a new isolated workspace.</p>
            </div>
            <form onSubmit={handleCreateTenant} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Tenant Name (e.g. Acme Corp)</label>
                <input required type="text" className="w-full border border-slate-200 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm focus:ring-blue-600 focus:border-blue-600 outline-none" value={newTenant.TenantName} onChange={e => setNewTenant({...newTenant, TenantName: e.target.value})} />
              </div>
              <div>
                <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Primary Company Name</label>
                <input required type="text" className="w-full border border-slate-200 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm focus:ring-blue-600 focus:border-blue-600 outline-none" value={newTenant.CompanyName} onChange={e => setNewTenant({...newTenant, CompanyName: e.target.value})} />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Admin Email</label>
                  <input required type="email" className="w-full border border-slate-200 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm focus:ring-blue-600 focus:border-blue-600 outline-none" value={newTenant.AdminEmail} onChange={e => setNewTenant({...newTenant, AdminEmail: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-1">Admin Password</label>
                  <input required type="text" className="w-full border border-slate-200 rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm focus:ring-blue-600 focus:border-blue-600 outline-none" value={newTenant.AdminPassword} onChange={e => setNewTenant({...newTenant, AdminPassword: e.target.value})} />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3 sm:pt-4">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 sm:px-5 py-2 sm:py-2.5 text-slate-600 hover:bg-slate-100 rounded-xl text-xs sm:text-sm font-medium transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="bg-blue-700 hover:bg-blue-800 text-white px-5 sm:px-6 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors shadow-lg shadow-blue-600/20 disabled:opacity-50">
                  {creating ? "Provisioning..." : "Create Tenant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
